const express = require('express');
const crypto = require('crypto');
const Donation = require('../models/Donation');

const router = express.Router();
const FOOD_CATALOG = {
  101: { name: 'Chicken Biryani', price: 250 },
  102: { name: 'Mutton Biryani', price: 350 },
  201: { name: 'Margherita Pizza', price: 199 },
  202: { name: 'Farmhouse Pizza', price: 299 },
  301: { name: 'Chicken Burger', price: 149 },
  302: { name: 'Zinger Burger', price: 199 }
};

const getRazorpay = () => {
  if (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET) {
    throw new Error('Razorpay is not configured. Real payments are disabled.');
  }
  const Razorpay = require('razorpay');
  return new Razorpay({ key_id: process.env.RAZORPAY_KEY_ID, key_secret: process.env.RAZORPAY_KEY_SECRET });
};

const safeHexEqual = (actual, expected) => {
  if (typeof actual !== 'string' || typeof expected !== 'string') return false;
  const a = Buffer.from(actual, 'hex');
  const b = Buffer.from(expected, 'hex');
  return a.length > 0 && a.length === b.length && crypto.timingSafeEqual(a, b);
};

const normalizeFoodItems = (items) => {
  if (!Array.isArray(items) || items.length < 1 || items.length > 30) throw new Error('Select valid food items');
  return items.map(({ itemId, quantity }) => {
    const product = FOOD_CATALOG[Number(itemId)];
    const qty = Number(quantity);
    if (!product || !Number.isInteger(qty) || qty < 1 || qty > 50) throw new Error('Invalid food item or quantity');
    return { itemId: Number(itemId), name: product.name, quantity: qty, unitPrice: product.price };
  });
};

const markPaid = async (orderId, paymentId) => {
  const current = await Donation.findOne({ razorpayOrderId: orderId });
  if (!current) return null;
  if (current.status === 'paid') return current.razorpayPaymentId === paymentId ? current : null;
  if (!['pending', 'cancelled', 'failed'].includes(current.status)) return null;
  return Donation.findOneAndUpdate(
    { _id: current._id, status: { $in: ['pending', 'cancelled', 'failed'] } },
    { $set: { status: 'paid', razorpayPaymentId: paymentId, paidAt: new Date() } },
    { new: true }
  );
};

router.post('/create-order', async (req, res) => {
  let donation;
  try {
    const type = String(req.body.donationType || '').trim();
    const donorName = String(req.body.donorName || '').trim();
    const donorEmail = String(req.body.donorEmail || '').trim().toLowerCase();
    if (!type || type.length > 80 || !donorName || donorName.length > 120) {
      return res.status(400).json({ success: false, message: 'Valid donation type and donor name are required' });
    }
    if (donorEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(donorEmail)) {
      return res.status(400).json({ success: false, message: 'Enter a valid email address' });
    }

    const isFood = type.toLowerCase() === 'food' || type.toLowerCase() === 'food donation';
    const hasFoodItems = isFood && req.body.items != null;
    const items = hasFoodItems ? normalizeFoodItems(req.body.items) : [];
    const amount = hasFoodItems
      ? items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0)
      : Number(req.body.amount);

    if (!Number.isSafeInteger(amount) || amount < 1 || amount > 1000000) {
      return res.status(400).json({ success: false, message: 'Donation amount must be a whole number between ₹1 and ₹10,00,000' });
    }

    const razorpay = getRazorpay();
    donation = await Donation.create({ type, amount, currency: 'INR', donorName, donorEmail: donorEmail || undefined, items });
    const order = await razorpay.orders.create({
      amount: amount * 100, currency: 'INR', receipt: donation.receiptId,
      notes: { donationId: donation._id.toString(), donationType: type, platform: 'HelpingHands' }
    });
    donation.razorpayOrderId = order.id;
    await donation.save();

    return res.status(201).json({
      success: true, donationId: donation._id.toString(),
      order: { id: order.id, amount: order.amount, currency: order.currency },
      key: process.env.RAZORPAY_KEY_ID
    });
  } catch (error) {
    if (donation) {
      await Donation.updateOne({ _id: donation._id, status: 'pending' }, {
        $set: { status: 'order_failed', failureReason: 'Unable to create payment order' }
      }).catch(() => {});
    }
    console.error('Payment order creation failed:', error.message);
    return res.status(error.message.includes('not configured') ? 503 : 400).json({
      success: false,
      message: error.message.includes('not configured') ? error.message : (error.message || 'Unable to create payment order')
    });
  }
});

router.post('/verify', async (req, res) => {
  try {
    const { donationId, razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: signature } = req.body;
    if (!donationId || !orderId || !paymentId || !signature) {
      return res.status(400).json({ success: false, message: 'Payment verification details are incomplete' });
    }
    const donation = await Donation.findById(donationId);
    if (!donation || donation.razorpayOrderId !== orderId) {
      return res.status(404).json({ success: false, message: 'Donation order not found' });
    }
    if (donation.status === 'paid') {
      return res.json({ success: donation.razorpayPaymentId === paymentId, status: 'paid', donationId, receiptId: donation.receiptId });
    }
    if (!['pending', 'cancelled', 'failed'].includes(donation.status)) {
      return res.status(409).json({ success: false, status: donation.status, message: 'Donation is no longer payable' });
    }

    const expected = crypto.createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
      .update(orderId + '|' + paymentId).digest('hex');
    if (!safeHexEqual(signature, expected)) {
      return res.status(400).json({ success: false, message: 'Payment signature verification failed' });
    }

    const payment = await getRazorpay().payments.fetch(paymentId);
    if (payment.order_id !== orderId || payment.amount !== donation.amount * 100 || payment.currency !== donation.currency) {
      return res.status(400).json({ success: false, message: 'Payment details do not match the donation' });
    }
    if (payment.status !== 'captured') {
      return res.status(409).json({ success: false, status: payment.status, message: 'Payment has not been captured yet' });
    }

    const updated = await markPaid(orderId, paymentId);
    if (!updated) {
      const latest = await Donation.findById(donationId);
      if (latest?.status === 'paid' && latest.razorpayPaymentId === paymentId) {
        return res.json({ success: true, status: 'paid', donationId, receiptId: latest.receiptId });
      }
      return res.status(409).json({ success: false, message: 'Donation status changed; contact support if money was deducted' });
    }
    return res.json({ success: true, status: 'paid', donationId, receiptId: updated.receiptId, paymentId });
  } catch (error) {
    console.error('Payment verification failed:', error.message);
    return res.status(500).json({ success: false, message: 'Unable to verify payment. Check payment status before retrying.' });
  }
});

router.post('/cancel', async (req, res) => {
  try {
    const { donationId } = req.body;
    if (!donationId) return res.status(400).json({ success: false, message: 'Donation reference is required' });
    const donation = await Donation.findOneAndUpdate(
      { _id: donationId, status: 'pending' },
      { $set: { status: 'cancelled', failureReason: 'Checkout was dismissed' } },
      { new: true }
    );
    return res.json({ success: true, status: donation?.status || 'unchanged' });
  } catch {
    return res.status(400).json({ success: false, message: 'Unable to update checkout status' });
  }
});

router.post('/webhook', async (req, res) => {
  try {
    const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
    const signature = req.get('x-razorpay-signature');
    if (!secret || !req.rawBody || !signature) return res.status(400).json({ success: false, message: 'Webhook configuration missing' });
    const expected = crypto.createHmac('sha256', secret).update(req.rawBody).digest('hex');
    if (!safeHexEqual(signature, expected)) return res.status(400).json({ success: false, message: 'Invalid webhook signature' });

    const event = req.body.event;
    const payment = req.body.payload?.payment?.entity;
    if (event === 'payment.captured' && payment) {
      const matched = await Donation.findOne({ razorpayOrderId: payment.order_id });
      if (!matched || payment.amount !== matched.amount * 100 || payment.currency !== matched.currency || payment.status !== 'captured') {
        console.warn('Captured payment webhook did not match expected order details');
        return res.status(400).json({ success: false, message: 'Payment mismatch' });
      }
      const result = await markPaid(payment.order_id, payment.id);
      if (!result) {
        const existing = await Donation.findOne({ razorpayOrderId: payment.order_id });
        if (!existing || existing.status !== 'paid' || existing.razorpayPaymentId !== payment.id) {
          console.warn('Captured payment could not be matched to a donation:', payment.order_id);
        }
      }
    } else if (event === 'payment.failed' && payment?.order_id) {
      // Razorpay orders can have multiple attempts. Keep the donation payable
      // until captured, explicitly cancelled, or reconciled by support.
      await Donation.updateOne({ razorpayOrderId: payment.order_id, status: { $in: ['pending', 'cancelled'] } }, {
        $set: { failureReason: String(payment.error_description || 'Payment attempt failed').slice(0, 500) }
      });
    }
    return res.json({ success: true, received: true });
  } catch (error) {
    console.error('Razorpay webhook error:', error.message);
    return res.status(500).json({ success: false, message: 'Webhook processing failed' });
  }
});

router.get('/mode', (req, res) => {
  const keyId = process.env.RAZORPAY_KEY_ID || '';
  const mode = keyId.startsWith('rzp_test_') ? 'test'
    : keyId.startsWith('rzp_live_') ? 'live' : 'unconfigured';
  return res.json({ success: true, mode });
});

router.get('/donations-stats', async (req, res) => {
  try {
    const [summary] = await Donation.aggregate([
      { $match: { status: 'paid' } },
      { $group: { _id: null, totalDonations: { $sum: 1 }, totalAmount: { $sum: '$amount' } } }
    ]);
    return res.json({ success: true, stats: {
      totalDonations: summary?.totalDonations || 0,
      totalAmount: summary?.totalAmount || 0
    } });
  } catch {
    return res.status(500).json({ success: false, message: 'Unable to load donation statistics' });
  }
});

module.exports = router;
