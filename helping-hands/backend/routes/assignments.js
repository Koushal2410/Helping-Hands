const express = require('express');
const mongoose = require('mongoose');
const { authenticated, adminOnly } = require('./auth');
const { Volunteer } = require('../models/records');
const { Assignment } = require('../models/assignment');
const { Event } = require('../models/event');
const router = express.Router();
const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const isId = x => typeof x === 'string' && /^[a-f0-9]{24}$/i.test(x);
const isUuid = x => typeof x === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(x);
const clean = (x, max) => typeof x === 'string' && x.trim() && x.trim().length <= max ? x.trim() : null;
const fail = (res, code, message) => res.status(code).json({ success: false, message });
const same = (a, b) => String(a) === String(b);
const view = (row, admin = false) => ({
  id: String(row._id), kind: row.kind, category: row.category, title: row.title,
  description: row.description, location: row.location, urgency: row.urgency,
  eventId: row.eventId ? String(row.eventId) : null, eventTitle: row.eventTitle,
  status: row.status, createdAt: row.createdAt, respondedAt: row.respondedAt,
  completedAt: row.completedAt, cancelledAt: row.cancelledAt,
  ...(admin ? { volunteerName: row.volunteerName, applicationId: String(row.applicationId) } : {})
});
const nonAdmin = (req, res, next) => req.account.role === 'admin' ? fail(res, 403, 'Volunteer account required.') : next();
router.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

router.get('/', authenticated, adminOnly, wrap(async (req, res) => {
  const rows = await Assignment.find().sort({ createdAt: -1 }).limit(100).lean();
  res.json({ success: true, assignments: rows.map(row => view(row, true)) });
}));

router.get('/eligible', authenticated, adminOnly, wrap(async (req, res) => {
  const term = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 80) : '';
  const filter = { status: 'approved', accountId: { $exists: true } };
  if (term) {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, 'i');
    filter.$or = [{ name: regex }, { location: regex }, { email: regex }];
  }
  const rows = await Volunteer.find(filter).select('name email location').sort({ name: 1 }).limit(100).lean();
  res.json({ success: true, volunteers: rows.map(row => ({ id: String(row._id), name: row.name, email: row.email, location: row.location })) });
}));

router.post('/', authenticated, adminOnly, wrap(async (req, res) => {
  const { applicationId, requestId, kind, category, urgency, eventId } = req.body || {};
  const title = clean(req.body?.title, 120), description = clean(req.body?.description, 1500), location = clean(req.body?.location, 300);
  if ((eventId && (!isId(eventId) || kind !== 'task')) || !isId(applicationId) || !isUuid(requestId) || !['task', 'emergency'].includes(kind) ||
    !['blood', 'food', 'clothes', 'other'].includes(category) || !['low', 'medium', 'high'].includes(urgency) || !title || !description || !location) {
    return fail(res, 400, 'Choose an approved volunteer, category, urgency, title, city/area, and description.');
  }
  const duplicate = await Assignment.findOne({ requestId });
  const matches = row => same(row.createdBy, req.account._id) && same(row.applicationId, applicationId) &&
    row.kind === kind && row.category === category && row.urgency === urgency && row.title === title &&
    row.description === description && row.location === location && String(row.eventId || '') === String(eventId || '');
  if (duplicate) return matches(duplicate) ? res.json({ success: true, assignment: view(duplicate, true) }) :
    fail(res, 409, 'This request identifier has already been used. Refresh and try again.');
  let event;
  if (eventId) {
    event = await Event.findOne({ _id:eventId,status:'published',endsAt:{$gt:new Date()} }).select('title').lean();
    if (!event) return fail(res,409,'This event is no longer available for new assignments.');
  }
  const candidate = await Volunteer.findOne({ _id: applicationId, status: 'approved', accountId: { $exists: true } }).lean();
  if (!candidate?.accountId) return fail(res, 409, 'This application is not approved and linked to an account.');
  const account = await mongoose.models.HHAccount.findById(candidate.accountId).select('role').lean();
  if (!account || account.role === 'admin') return fail(res, 409, 'Volunteer account unavailable.');
  try {
    const row = await Assignment.create({ requestId, applicationId: candidate._id, accountId: candidate.accountId,
      createdBy: req.account._id, volunteerName: candidate.name, ...(event ? {eventId:event._id,eventTitle:event.title} : {}), kind, category, urgency, title, description, location });
    // Recheck after write in case the event was cancelled concurrently.
    if (event) {
      const current = await Event.findById(event._id).select('status').lean();
      if (!current || current.status === 'cancelled') {
        const cancelled = await Assignment.findOneAndUpdate({_id:row._id,status:'pending'},{$set:{status:'cancelled',cancelledAt:new Date()}},{new:true});
        return res.status(201).json({success:true,assignment:view(cancelled||row,true)});
      }
    }
    res.status(201).json({ success: true, assignment: view(row, true) });
  } catch (error) {
    if (error.code !== 11000) throw error;
    const existing = await Assignment.findOne({ requestId });
    if (!existing || !matches(existing)) return fail(res, 409, 'Assignment conflict. Refresh and try again.');
    res.json({ success: true, assignment: view(existing, true) });
  }
}));

router.get('/mine', authenticated, nonAdmin, wrap(async (req, res) => {
  const application = await Volunteer.findOne({ accountId: req.account._id }).select('status location').lean();
  const details = application ? { id: String(application._id), status: application.status, location: application.location } : null;
  if (application?.status !== 'approved') return res.json({ success: true, application: details, assignments: [], unread: 0 });
  const filter = { accountId: req.account._id, applicationId: application._id };
  const [rows, unread] = await Promise.all([
    Assignment.find(filter).sort({ createdAt: -1 }).limit(100).lean(),
    Assignment.countDocuments({ ...filter, status: 'pending' })
  ]);
  res.json({ success: true, application: details, assignments: rows.map(row => view(row)), unread });
}));

router.patch('/:id/respond', authenticated, nonAdmin, wrap(async (req, res) => {
  const { id } = req.params;
  const { action } = req.body || {};
  const transitions = {
    accept: { kind: 'task', from: 'pending', to: 'accepted', date: 'respondedAt' },
    decline: { kind: 'task', from: 'pending', to: 'declined', date: 'respondedAt' },
    complete: { kind: 'task', from: 'accepted', to: 'completed', date: 'completedAt' },
    acknowledge: { kind: 'emergency', from: 'pending', to: 'acknowledged', date: 'respondedAt' }
  };
  const rule = typeof action === 'string' && Object.hasOwn(transitions, action) ? transitions[action] : null;
  if (!isId(id) || !rule) return fail(res, 400, 'Invalid assignment response.');
  const application = await Volunteer.findOne({ accountId: req.account._id, status: 'approved' }).select('_id').lean();
  if (!application) return fail(res, 403, 'An approved volunteer application is required.');
  const current = await Assignment.findOne({ _id:id,accountId:req.account._id,applicationId:application._id });
  if (current?.eventId) {
    const event = await Event.findById(current.eventId).select('status endsAt').lean();
    if (!event || event.status==='cancelled' || (action==='accept' && (event.status!=='published' || new Date(event.endsAt)<=new Date()))) return fail(res,409,'The linked event is no longer accepting responses.');
  }
  const row = await Assignment.findOneAndUpdate({
    _id: id, accountId: req.account._id, applicationId: application._id, kind: rule.kind, status: rule.from
  }, { $set: { status: rule.to, [rule.date]: new Date() } }, { new: true, runValidators: true });
  if (!row) return fail(res, 409, 'Assignment unavailable or already updated. Refresh your dashboard.');
  res.json({ success: true, assignment: view(row) });
}));

router.patch('/:id/cancel', authenticated, adminOnly, wrap(async (req, res) => {
  if (!isId(req.params.id)) return fail(res, 400, 'Invalid assignment.');
  const row = await Assignment.findOneAndUpdate({
    _id: req.params.id, status: { $in: ['pending', 'accepted'] }
  }, { $set: { status: 'cancelled', cancelledAt: new Date() } }, { new: true, runValidators: true });
  if (!row) return fail(res, 409, 'Assignment is unavailable or already closed.');
  res.json({ success: true, assignment: view(row, true) });
}));

module.exports = router;
