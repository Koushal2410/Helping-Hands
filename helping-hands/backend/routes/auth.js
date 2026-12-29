const express = require('express');
const mongoose = require('mongoose');
const crypto = require('node:crypto');
const { promisify } = require('node:util');
const { recoveryMode, canSendTo, deliverReset } = require('../services/resetEmail');

const router = express.Router();
const scrypt = promisify(crypto.scrypt);
const hash = value => crypto.createHash('sha256').update(value).digest('hex');
const randomToken = () => crypto.randomBytes(32).toString('hex');
const emailOf = value => typeof value === 'string' ? value.trim().toLowerCase() : '';
const validEmail = value => value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
const validPassword = value => typeof value === 'string' && value.length >= 12 && value.length <= 128;
const roleOf = value => value === 'admin' ? 'admin' : value === 'volunteer' ? 'volunteer' : 'user';
const adminEmail = () => emailOf(process.env.ADMIN_EMAIL);
const secureCookie = () => process.env.NODE_ENV === 'production' || !!process.env.RENDER;
const cookieName = 'hh_session_v2';
const cookieOptions = () => ({ httpOnly: true, secure: secureCookie(), sameSite: 'strict', path: '/api', maxAge: 7 * 24 * 3600 * 1000 });
const resetMessage = 'If this email is registered, a password reset link will be sent. Check your inbox and spam folder.';

const accountSchema = new mongoose.Schema({
  email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 254 },
  name: { type: String, required: true, trim: true, maxlength: 120 },
  phone: { type: String, maxlength: 30, default: '' },
  role: { type: String, enum: ['user', 'volunteer', 'admin'], required: true },
  passwordHash: { type: String, select: false },
  emailVerified: { type: Boolean, default: false },
  sessionVersion: { type: Number, default: 0 },
  resetHash: { type: String, select: false },
  resetExpiry: { type: Date, select: false }
}, { timestamps: true });
accountSchema.index({ resetHash: 1 }, { sparse: true });
const sessionSchema = new mongoose.Schema({
  digest: { type: String, required: true, unique: true },
  accountId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
  version: Number,
  expiresAt: { type: Date, required: true, expires: 0 }
});
const rateSchema = new mongoose.Schema({
  key: { type: String, unique: true, required: true },
  count: { type: Number, default: 0 },
  expiresAt: { type: Date, required: true, expires: 0 }
});
const Account = mongoose.models.HHAccount || mongoose.model('HHAccount', accountSchema);
const Session = mongoose.models.HHSession || mongoose.model('HHSession', sessionSchema);
const Rate = mongoose.models.HHAuthRate || mongoose.model('HHAuthRate', rateSchema);

async function passwordHash(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const key = await scrypt(password, salt, 64);
  return salt + ':' + key.toString('hex');
}
async function matchesPassword(password, encoded) {
  if (typeof password !== 'string' || password.length > 128) return false;
  // Do equivalent work for unknown accounts and accounts awaiting activation.
  const [salt, digest] = (encoded || '00000000000000000000000000000000:' + '00'.repeat(64)).split(':');
  if (!/^[a-f0-9]{32}$/.test(salt) || !/^[a-f0-9]{128}$/.test(digest)) return false;
  const key = await scrypt(password, salt, 64);
  return !!encoded && crypto.timingSafeEqual(key, Buffer.from(digest, 'hex'));
}

async function initializeAuth() {
  await Promise.all([Account.init(), Session.init(), Rate.init()]);
  const email = adminEmail();
  if (!email) return;
  if (!validEmail(email)) throw new Error('ADMIN_EMAIL is invalid');
  const existing = await Account.findOne({ email }).select('+passwordHash');
  if (existing) {
    if (existing.role !== 'admin') throw new Error('Configured admin email belongs to a non-admin account');
    const initial = process.env.ADMIN_INITIAL_PASSWORD;
    if (initial && !existing.passwordHash) {
      if (!validPassword(initial)) throw new Error('ADMIN_INITIAL_PASSWORD must be 12–128 characters');
      await Account.updateOne({ _id: existing._id, passwordHash: { $exists: false } }, { $set: { passwordHash: await passwordHash(initial) } });
    }
    return; // Never overwrite a password which has already been set or reset.
  }
  const initial = process.env.ADMIN_INITIAL_PASSWORD;
  if (initial && !validPassword(initial)) throw new Error('ADMIN_INITIAL_PASSWORD must be 12–128 characters');
  const seed = { email, role: 'admin', name: 'Administrator', emailVerified: false, sessionVersion: 0 };
  if (initial) seed.passwordHash = await passwordHash(initial);
  await Account.updateOne({ email }, { $setOnInsert: seed }, { upsert: true });
}

const publicAccount = account => ({ id: String(account._id), name: account.name, email: account.email, phone: account.phone, role: account.role, emailVerified: account.emailVerified });
const getCookie = req => {
  const match = (req.headers.cookie || '').split(';').map(s => s.trim()).find(s => s.startsWith(cookieName + '='));
  const value = match && match.slice(cookieName.length + 1);
  return /^[a-f0-9]{64}$/.test(value || '') ? value : '';
};

async function issueSession(req, res, account) {
  const old = getCookie(req);
  if (old) await Session.deleteOne({ digest: hash(old) });
  const token = randomToken();
  await Session.create({ digest: hash(token), accountId: account._id, version: account.sessionVersion, expiresAt: new Date(Date.now() + 7 * 24 * 3600 * 1000) });
  res.cookie(cookieName, token, cookieOptions());
}
async function authenticated(req, res, next) {
  try {
    const token = getCookie(req);
    if (!token) return res.status(401).json({ success: false, message: 'Please sign in.' });
    const session = await Session.findOne({ digest: hash(token), expiresAt: { $gt: new Date() } });
    const account = session && await Account.findById(session.accountId);
    if (!account || account.sessionVersion !== session.version || (account.role === 'admin' && account.email !== adminEmail())) return res.status(401).json({ success: false, message: 'Session expired. Please sign in again.' });
    req.account = account;
    next();
  } catch (error) { next(error); }
}
function adminOnly(req, res, next) {
  if (req.account.role !== 'admin') return res.status(403).json({ success: false, message: 'Administrator access required.' });
  next();
}
const wrap = handler => (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);

async function rateLimit(scope, key, limit, minutes) {
  const window = minutes * 60000;
  const bucket = Math.floor(Date.now() / window);
  const digest = hash(scope + ':' + key + ':' + bucket);
  let entry;
  try {
    entry = await Rate.findOneAndUpdate({ key: digest }, { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date((bucket + 2) * window) } }, { upsert: true, new: true });
  } catch (err) {
    if (err.code !== 11000) throw err;
    entry = await Rate.findOneAndUpdate({ key: digest }, { $inc: { count: 1 } }, { new: true });
  }
  return entry.count > limit;
}
const limited = res => res.status(429).json({ success: false, message: 'Too many attempts. Please try again later.' });
// Require same-origin requests from browsers; non-browser requests still need authentication.
router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  const origin = req.get('origin');
  const allowed = new Set(['https://helping-hands-tawny.vercel.app', ...(process.env.FRONTEND_URL || '').split(',').map(x => x.trim()).filter(Boolean)]);
  if (!secureCookie()) allowed.add('http://localhost:5173');
  if (req.method !== 'GET' && origin && !allowed.has(origin)) return res.status(403).json({ success: false, message: 'Origin not allowed.' });
  next();
});

router.post('/signup', wrap(async (req, res) => {
  const { name, phone = '', password } = req.body || {};
  const email = emailOf(req.body?.email);
  const role = roleOf(req.body?.role);
  if (!validEmail(email) || !validPassword(password) || typeof name !== 'string' || !name.trim() || name.trim().length > 120 || typeof phone !== 'string' || phone.length > 30)
    return res.status(400).json({ success: false, message: 'Enter a valid name, email and password (12–128 characters).' });
  if (role === 'admin' || email === adminEmail()) return res.status(403).json({ success: false, message: 'This account cannot be registered here.' });
  if (await rateLimit('signup-ip', req.ip, 25, 15) || await rateLimit('signup-email', email, 5, 15)) return limited(res);
  if (await Account.exists({ email })) return res.status(409).json({ success: false, message: 'An account already exists. Sign in or reset your password.' });
  let account;
  try { account = await Account.create({ name: name.trim(), email, phone: phone.trim(), role, passwordHash: await passwordHash(password) }); }
  catch (err) {
    if (err.code === 11000) return res.status(409).json({ success: false, message: 'An account already exists. Sign in or reset your password.' });
    throw err;
  }
  await issueSession(req, res, account);
  res.status(201).json({ success: true, user: publicAccount(account) });
}));

router.post('/login', wrap(async (req, res) => {
  const email = emailOf(req.body?.email);
  const { password } = req.body || {};
  const requestedRole = roleOf(req.body?.role);
  if (!validEmail(email) || typeof password !== 'string' || !password || password.length > 128) return res.status(400).json({ success: false, message: 'Enter your email and password.' });
  if (await rateLimit('login-ip', req.ip, 150, 15) || await rateLimit('login-email', email, 12, 15)) return limited(res);
  const account = await Account.findOne({ email }).select('+passwordHash');
  const valid = await matchesPassword(password, account?.passwordHash);
  const roleAllowed = account && (requestedRole === 'admin' ? account.role === 'admin' && account.email === adminEmail() : account.role !== 'admin');
  if (!valid || !roleAllowed) return res.status(401).json({ success: false, message: 'Invalid email or password.' });
  await issueSession(req, res, account);
  res.json({ success: true, user: publicAccount(account) });
}));

router.get('/me', authenticated, (req, res) => res.json({ success: true, user: publicAccount(req.account) }));
router.get('/donation-history', authenticated, wrap(async (req, res) => {
  const ownership = [{ donorAccountId:req.account._id }];
  // Only independently verified mailboxes can retrieve historical guest records.
  if (req.account.emailVerified) ownership.push({ donorEmail:req.account.email, donorAccountId:{$exists:false} });
  const rows = await mongoose.connection.collection('donations').find({ $or:ownership, status: { $in: ['paid', 'test_paid', 'requested'] }, amountPaise: { $exists: true } }, {
    projection: { _id: 1, type: 1, amount: 1, status: 1, createdAt: 1, receiptId:1, fulfillmentStatus:1, scheduledFor:1, fulfillmentUpdatedAt:1, requestDetails:1 }
  }).sort({ createdAt: -1 }).limit(100).toArray();
  res.json({ success: true, verificationRequired:!req.account.emailVerified, donations: rows.map(row => ({
    id: String(row._id), receiptId:row.receiptId, type: row.type, amount: row.amount, status: row.status, createdAt: row.createdAt,
    ...(row.status==='requested'?{fulfillmentStatus:row.fulfillmentStatus||'pending',scheduledFor:row.scheduledFor,fulfillmentUpdatedAt:row.fulfillmentUpdatedAt,requestDetails:row.requestDetails}:{})
  })) });
}));
router.post('/logout', wrap(async (req, res) => {
  const token = getCookie(req);
  if (token) await Session.deleteOne({ digest: hash(token) });
  const { maxAge, ...options } = cookieOptions();
  res.clearCookie(cookieName, options);
  res.json({ success: true });
}));

router.get('/status', (req, res) => {
  const mode = recoveryMode();
  res.json({ success: true, passwordRecoveryConfigured: mode !== 'unconfigured', passwordRecoveryMode: mode });
});

router.post('/forgot-password', wrap(async (req, res) => {
  const email = emailOf(req.body?.email);
  if (!validEmail(email)) return res.status(400).json({ success: false, message: 'Enter a valid email address.' });
  if (recoveryMode() === 'unconfigured') return res.status(503).json({ success: false, message: 'Password recovery email is not configured yet. Please contact support.' });
  if (!canSendTo(email)) return res.status(503).json({ success: false, message: 'Password recovery is in limited test mode. Only the configured test mailbox can receive emails. Please contact support.' });
  if (await rateLimit('reset-ip', req.ip, 100, 15)) return limited(res);
  if (await rateLimit('reset-email', email, 3, 15)) return res.json({ success: true, message: resetMessage });
  const account = await Account.findOne({ email });
  if (account) {
    const token = randomToken();
    const digest = hash(token);
    await Account.updateOne({ _id: account._id }, { $set: { resetHash: digest, resetExpiry: new Date(Date.now() + 15 * 60000) } });
    // Reply generically before delivery to avoid exposing account existence through email latency.
    void deliverReset(account.email, token).then(id => console.log('Password reset email queued:', id)).catch(async error => {
      console.error('Password reset email delivery failed:', error.message);
      try { await Account.updateOne({ _id: account._id, resetHash: digest }, { $unset: { resetHash: 1, resetExpiry: 1 } }); }
      catch { console.error('Failed to clean up undelivered password reset'); }
    });
  }
  res.json({ success: true, message: resetMessage });
}));

router.post('/reset-password', wrap(async (req, res) => {
  const { token, password, confirmPassword } = req.body || {};
  if (!/^[a-f0-9]{64}$/.test(typeof token === 'string' ? token : '') || !validPassword(password) || password !== confirmPassword) return res.status(400).json({ success: false, message: 'Enter matching passwords of 12–128 characters and use a valid reset link.' });
  if (await rateLimit('reset-submit-ip', req.ip, 100, 15)) return limited(res);
  const digest = hash(token);
  const selector = { resetHash: digest, resetExpiry: { $gt: new Date() } };
  if (!await Account.exists(selector)) return res.status(400).json({ success: false, message: 'This reset link has expired or already been used. Request a new link.' });
  const encoded = await passwordHash(password);
  const account = await Account.findOneAndUpdate({ resetHash: digest, resetExpiry: { $gt: new Date() } }, {
    $set: { passwordHash: encoded, emailVerified: true }, $unset: { resetHash: 1, resetExpiry: 1 }, $inc: { sessionVersion: 1 }
  });
  if (!account) return res.status(400).json({ success: false, message: 'This reset link has expired or already been used.' });
  await Session.deleteMany({ accountId: account._id, version: { $lte: account.sessionVersion } });
  res.json({ success: true, message: 'Password updated. Sign in with your new password.' });
}));

router.post('/change-password', authenticated, wrap(async (req, res) => {
  const { currentPassword, password, confirmPassword } = req.body || {};
  if (!validPassword(password) || password !== confirmPassword || password === currentPassword) return res.status(400).json({ success: false, message: 'Choose a different password of 12–128 characters and confirm it.' });
  if (await rateLimit('change-password', String(req.account._id), 8, 15)) return limited(res);
  const account = await Account.findById(req.account._id).select('+passwordHash');
  if (!await matchesPassword(currentPassword, account?.passwordHash)) return res.status(401).json({ success: false, message: 'Current password is incorrect.' });
  const newHash = await passwordHash(password);
  const updated = await Account.findOneAndUpdate({ _id: account._id, sessionVersion: account.sessionVersion, passwordHash: account.passwordHash }, {
    $set: { passwordHash: newHash }, $unset: { resetHash: 1, resetExpiry: 1 }, $inc: { sessionVersion: 1 }
  }, { new: true });
  if (!updated) return res.status(409).json({ success: false, message: 'Password changed elsewhere. Sign in again.' });
  await Session.deleteMany({ accountId: account._id, version: { $lt: updated.sessionVersion } });
  await issueSession(req, res, updated);
  res.json({ success: true, message: 'Password updated.', user: publicAccount(updated) });
}));

router.use((error, req, res, next) => {
  console.error('Authentication request failed:', error.name);
  res.status(500).json({ success: false, message: 'Authentication is temporarily unavailable. Please try again.' });
});

module.exports = { router, initializeAuth, authenticated, adminOnly, passwordHash, matchesPassword, validPassword, emailOf };


