const express = require('express');
const { authenticated, adminOnly } = require('./auth');
const { body, validationResult } = require('express-validator');
const { Volunteer } = require('../models/records');
const router = express.Router();
const nonAdmin = (req, res, next) => req.account.role === 'admin' ? res.status(403).json({ success: false, message: 'Use a regular or volunteer account for applications.' }) : next();
const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);
router.post('/register', authenticated, nonAdmin, [
  body('phone').isString().bail().trim().matches(/^[6-9]\d{9}$/),
  body('location').isString().bail().trim().isLength({ min: 1, max: 300 }),
  body('availability').isIn(['weekdays', 'weekends', 'both', 'flexible']),
  body('skills').optional().isArray({ max: 20 }),
  body('skills.*').isString().bail().trim().isLength({ min: 1, max: 80 }),
  body('message').optional().isString().bail().trim().isLength({ max: 2000 }),
], wrap(async (req, res) => {
  if (!validationResult(req).isEmpty()) return res.status(400).json({ success: false, message: 'Please check your volunteer registration details.' });
  const { phone, location, availability, skills = [], message = '' } = req.body;
  const { _id: accountId, email, name } = req.account;
  try {
    const volunteer = await Volunteer.create({ accountId, name, email, phone, location, availability, skills, message });
    res.status(201).json({ success: true, message: 'Volunteer application received.', volunteerId: String(volunteer._id) });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ success: false, message: 'An application already exists for this account or email. Check your dashboard or contact the team.' });
    throw error;
  }
}));
router.get('/me', authenticated, nonAdmin, wrap(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const row = await Volunteer.findOne({ accountId: req.account._id }).select('status location createdAt reviewedAt').lean();
  res.json({ success: true, application: row ? { id: String(row._id), status: row.status, location: row.location, createdAt: row.createdAt, reviewedAt: row.reviewedAt } : null });
}));
router.get('/count', wrap(async (req, res) => res.json({ success: true, count: await Volunteer.countDocuments({ status: 'approved' }) })));
router.get('/list', authenticated, adminOnly, wrap(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const [rows, total] = await Promise.all([Volunteer.find().sort({ createdAt: -1 }).limit(100).lean(), Volunteer.countDocuments()]);
  res.json({ success: true, volunteers: rows.map(v => ({ ...v, id: String(v._id) })), total });
}));
// Review an application exactly once. Registration is not approval or account verification.
router.patch('/:id/review', authenticated, adminOnly, wrap(async (req, res) => {
  const { id } = req.params;
  const status = req.body?.status;
  if (!/^[a-fA-F0-9]{24}$/.test(id) || !['approved', 'rejected'].includes(status)) {
    return res.status(400).json({ success: false, message: 'Choose a valid application and review decision.' });
  }
  const row = await Volunteer.findOneAndUpdate({ _id: id, status: 'pending' },
    { $set: { status, reviewedAt: new Date(), reviewedBy: req.account._id } },
    { new: true, runValidators: true });
  if (!row) return res.status(409).json({ success: false, message: 'Application not found or already reviewed. Refresh the list.' });
  res.json({ success: true, volunteer: { id: String(row._id), status: row.status, reviewedAt: row.reviewedAt } });
}));
module.exports = router;
