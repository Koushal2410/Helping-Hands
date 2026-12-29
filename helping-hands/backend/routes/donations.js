const express = require('express');
const { Donation, Contact } = require('../models/records');
const { donationType, donorDetails, receipt } = require('../services/paymentIntegrity');
const { authenticated, adminOnly } = require('./auth');
const router = express.Router();
const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);

// This route only creates a non-monetary request, never a paid donation.
const createRequest = wrap(async (req, res) => {
  const body = req.body || {};
  const type = donationType(body.type);
  const donor = donorDetails(body);
  if (!['Blood', 'Clothes'].includes(type) || !donor || body.paymentId || (body.amount !== undefined && body.amount !== 0)) return res.status(400).json({ success: false, message: 'Submit a valid blood or clothes donation request. Monetary donations must use verified checkout.' });
  if (!donor.phone || !donor.address) return res.status(400).json({ success: false, message: 'Phone and city/area are required for collection.' });
  const row = await Donation.create({ ...donor, type, amount: 0, amountPaise: 0, status: 'requested' });
  res.status(201).json({ success: true, ...receipt(row) });
});
router.post('/record', createRequest);
router.post('/', createRequest);
router.get('/', authenticated, adminOnly, wrap(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const data = await Donation.find({ status: { $in: ['paid', 'test_paid', 'requested', 'pending', 'failed', 'cancelled', 'order_failed'] } })
    .sort({ createdAt: -1 }).limit(100).lean();
  res.json({ success: true, count: data.length, data: data.map(d => ({ ...receipt(d), status: !d.gatewayMode && d.status !== 'requested' ? 'legacy_unreconciled' : d.status, donorEmail: d.donorEmail, phone: d.phone, address: d.address })) });
}));
router.get('/messages', authenticated, adminOnly, wrap(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const data = await Contact.find().sort({ createdAt: -1 }).limit(100).lean();
  res.json({ success: true, data });
}));
module.exports = router;
