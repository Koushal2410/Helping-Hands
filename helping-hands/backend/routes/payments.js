const express = require('express');
const Razorpay = require('razorpay');
const crypto = require('node:crypto');
const { Donation, Volunteer } = require('../models/records');
const { Event } = require('../models/event');
const { amountPaise, donationType, donorDetails, validSignature, matchesPayment, receipt } = require('../services/paymentIntegrity');
const router = express.Router();
const mode = () => process.env.RAZORPAY_KEY_SECRET && /^rzp_(test|live)_[A-Za-z0-9]+$/.test(process.env.RAZORPAY_KEY_ID || '') ? process.env.RAZORPAY_KEY_ID.split('_')[1] : null;
const gateway = () => new Razorpay({ key_id: process.env.RAZORPAY_KEY_ID, key_secret: process.env.RAZORPAY_KEY_SECRET });
const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);
const fail = (res, code, message) => res.status(code).json({ success: false, message });
const orderIdOk = id => typeof id === 'string' && /^order_[A-Za-z0-9]+$/.test(id);
const paymentIdOk = id => typeof id === 'string' && /^pay_[A-Za-z0-9]+$/.test(id);

router.get('/mode', (req, res) => res.json({ success: true, mode: mode() || 'unconfigured' }));
router.get('/status', (req, res) => res.json({ success: true, configured: !!mode(), mode: mode(), webhookConfigured: !!process.env.RAZORPAY_WEBHOOK_SECRET }));
router.post('/create-order', wrap(async (req, res) => {
  const body = req.body || {};
  const paise = amountPaise(body.amount);
  const type = donationType(body.donationType);
  const donor = donorDetails(body);
  if (!paise || !['Money', 'Food'].includes(type) || !donor || (body.currency !== undefined && body.currency !== 'INR')) return fail(res, 400, 'Enter valid donor details and a donation of ₹1 to ₹10,00,000 (INR, up to two decimal places).');
  const gatewayMode = mode();
  if (!gatewayMode) return fail(res, 503, 'Online payments are temporarily unavailable. No payment has been taken.');
  const order = await gateway().orders.create({ amount: paise, currency: 'INR', receipt: 'hh_' + crypto.randomUUID().replace(/-/g, ''), notes: { donationType: type, platform: 'HelpingHands' } });
  if (!orderIdOk(order.id) || order.amount !== paise || order.currency !== 'INR') return fail(res, 502, 'Payment gateway returned an invalid order.');
  const savedOrder = await Donation.create({ ...donor, type, amount: paise / 100, amountPaise: paise, currency: 'INR', status: 'pending', gatewayMode, razorpayOrderId: order.id });
  res.status(201).json({ success: true, donationId: String(savedOrder._id), order: { id: order.id, amount: paise, currency: 'INR' }, key: process.env.RAZORPAY_KEY_ID, mode: gatewayMode });
}));

// Exactly one transition on the stored order, regardless of callback/webhook races.
async function confirm(order, payment) {
  if (!matchesPayment(order, payment) || payment.status !== 'captured') return null;
  const currentMode = mode();
  if (!currentMode || (order.gatewayMode && order.gatewayMode !== currentMode)) return null;
  const status = currentMode === 'live' ? 'paid' : 'test_paid';
  const normalizedType = donationType(order.type);
  if (!['Money', 'Food'].includes(normalizedType)) return null;
  const legacy = !order.gatewayMode;
  const selector = legacy
    ? { _id: order._id, gatewayMode: { $exists: false }, razorpayOrderId: order.razorpayOrderId, status: { $in: ['pending','cancelled','failed','paid'] }, $or: [{ razorpayPaymentId: { $exists: false } }, { razorpayPaymentId: payment.id }] }
    : { _id: order._id, status: 'pending', gatewayMode: currentMode, razorpayOrderId: order.razorpayOrderId };
  const updated = await Donation.findOneAndUpdate(selector,
    { $set: { status, gatewayMode: currentMode, amountPaise: payment.amount, type: normalizedType, razorpayPaymentId: payment.id, confirmedAt: new Date() } },
    { new: true, runValidators: true }
  );
  if (updated) return updated;
  return Donation.findOne({ _id: order._id, status, gatewayMode: currentMode, razorpayPaymentId: payment.id });
}
async function findOrder(id) {
  const current = await Donation.findOne({ razorpayOrderId: id, gatewayMode: mode() });
  return current || Donation.findOne({ razorpayOrderId: id, gatewayMode: { $exists: false } });
}
router.post('/verify', wrap(async (req, res) => {
  const { razorpay_order_id: id, razorpay_payment_id: pid, razorpay_signature: sig } = req.body || {};
  if (!orderIdOk(id) || !paymentIdOk(pid)) return fail(res, 400, 'Invalid payment identifiers.');
  if (!mode()) return fail(res, 503, 'Payment verification is temporarily unavailable.');
  const order = await findOrder(id);
  if (!order || !validSignature(process.env.RAZORPAY_KEY_SECRET, order.razorpayOrderId + '|' + pid, sig)) return fail(res, 400, 'Payment verification failed.');
  if (order.gatewayMode && ['paid', 'test_paid'].includes(order.status) && order.razorpayPaymentId === pid) return res.json({ success: true, ...receipt(order) });
  const payment = await gateway().payments.fetch(pid);
  if (!matchesPayment(order, payment)) return fail(res, 400, 'Payment does not match the recorded order.');
  if (payment.status !== 'captured') {
    return res.status(202).json({ success: false, pending: true, message: 'Payment has not been confirmed by Razorpay yet. Do not pay again; retry verification.' });
  }
  const saved = await confirm(order, payment);
  if (!saved) return fail(res, 409, 'Payment conflicts with an existing record. Contact support.');
  res.json({ success: true, ...receipt(saved) });
}));

router.post('/webhook', wrap(async (req, res) => {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret || !mode()) return fail(res, 503, 'Webhook not configured.');
  if (!Buffer.isBuffer(req.rawBody) || !validSignature(secret, req.rawBody, req.get('x-razorpay-signature'))) return fail(res, 400, 'Invalid webhook signature.');
  if (!['payment.captured', 'order.paid'].includes(req.body?.event)) return res.json({ success: true });
  const payment = req.body?.payload?.payment?.entity;
  if (!payment || !orderIdOk(payment.order_id) || !paymentIdOk(payment.id)) return fail(res, 400, 'Invalid payment event.');
  const order = await findOrder(payment.order_id);
  if (!order) return res.json({ success: true, ignored: true });
  // Fetch from the configured account to prevent test/live confusion or stale event data.
  const current = await gateway().payments.fetch(payment.id);
  if (!matchesPayment(order, current) || current.status !== 'captured') return fail(res, 409, 'Payment is not currently captured.');
  if (!await confirm(order, current)) return fail(res, 409, 'Payment record conflict.');
  res.json({ success: true });
}));

router.get('/donations-stats', wrap(async (req, res) => {
  const [sum, requests, volunteers, upcomingEvents, completedEvents, completedCollections] = await Promise.all([
    Donation.aggregate([{ $match: { status: 'paid', gatewayMode: 'live' } }, { $group: { _id: null, totalDonations: { $sum: 1 }, totalPaise: { $sum: '$amountPaise' } } }]),
    Donation.countDocuments({ status: 'requested' }),
    Volunteer.countDocuments({ status: 'approved' }),
    Event.countDocuments({status:'published',startsAt:{$gt:new Date()}}),
    Event.countDocuments({status:'completed'}),
    Donation.countDocuments({status:'requested',fulfillmentStatus:'completed'})
  ]);
  res.json({ success: true, stats: { totalDonations: sum[0]?.totalDonations || 0, totalAmount: (sum[0]?.totalPaise || 0) / 100, requests, volunteers, upcomingEvents, completedEvents, completedCollections } });
}));
router.use((error, req, res, next) => {
  console.error('Payment request failed:', error.name, error.code || error.statusCode || '');
  if (!res.headersSent) fail(res, 503, 'Payment service temporarily unavailable. If you already paid, do not pay again; retry verification.');
});
module.exports = router;

