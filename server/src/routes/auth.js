const express = require('express');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const rateLimit = require('express-rate-limit');
const config = require('../config');
const User = require('../models/User');
const { requireAuth, readableBooks } = require('../middleware/auth');
const premium = require('../lib/premium');
const exams = require('../lib/exams');
const { logActivity } = require('../models/Activity');
const { unreadCount } = require('../models/Notification');

const router = express.Router();

// Slow down password guessing: 10 attempts per 15 minutes per IP.
const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false });

async function publicUser(user) {
  return {
    id: user._id,
    name: user.name,
    code: user.code || '',
    email: user.email,
    phone: user.phone || '',
    role: user.role,
    books: await readableBooks(user),
    avatar: user.avatar ? `/avatars/${user.avatar}` : null,
    exam: user.exam || '',
    premium: premium.status(user),
    offlineDays: config.offlineDays,
  };
}

function startSession(user, { deviceId, deviceName, platform }) {
  const sid = crypto.randomUUID();
  // Replacing activeSession signs out whichever device held the previous one.
  user.activeSession = { id: sid, deviceId, deviceName: deviceName || '', platform: platform || '' };
  const token = jwt.sign({ sub: String(user._id), sid }, config.jwtSecret, { expiresIn: config.jwtExpiresIn });
  return token;
}

router.post('/login', loginLimiter, async (req, res) => {
  const { email, password, deviceId, deviceName, platform } = req.body || {};
  if (!email || !password || !deviceId) {
    return res.status(400).json({ code: 'BAD_REQUEST', message: 'Email, password and device id are required.' });
  }
  const user = await User.findOne({ email: String(email).toLowerCase().trim() });
  const ok = user && (await bcrypt.compare(String(password), user.passwordHash));
  if (!ok) return res.status(401).json({ code: 'BAD_CREDENTIALS', message: 'Wrong email or password.' });
  if (user.disabled) return res.status(403).json({ code: 'ACCOUNT_DISABLED', message: 'This account is not active.' });

  const replacedOtherDevice = Boolean(user.activeSession && user.activeSession.deviceId !== deviceId);
  const token = startSession(user, { deviceId, deviceName, platform });
  await user.save();
  logActivity(user._id, 'login', { detail: [deviceName, platform].filter(Boolean).join(' · ') });
  res.json({ token, user: await publicUser(user), replacedOtherDevice });
});

// Admin panel login (browser). Uses its own session, so it doesn't sign the admin's phone out.
router.post('/admin-login', loginLimiter, async (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) return res.status(400).json({ code: 'BAD_REQUEST', message: 'Email and password are required.' });
  const user = await User.findOne({ email: String(email).toLowerCase().trim() });
  const ok = user && (await bcrypt.compare(String(password), user.passwordHash));
  if (!ok) return res.status(401).json({ code: 'BAD_CREDENTIALS', message: 'Wrong email or password.' });
  if (user.role !== 'admin' || user.disabled) {
    return res.status(403).json({ code: 'FORBIDDEN', message: 'This account cannot use the admin panel.' });
  }
  const sid = crypto.randomUUID();
  user.webSession = { id: sid, deviceId: 'admin-web', deviceName: String(req.get('user-agent') || '').slice(0, 120), platform: 'web' };
  await user.save();
  const token = jwt.sign({ sub: String(user._id), sid, web: true }, config.jwtSecret, { expiresIn: '7d' });
  res.json({ token, user: { id: user._id, name: user.name, email: user.email, role: user.role } });
});

// Sign-up from the app (free account). The admin can close it (Premium page → Sign-up).
const signupLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 8, standardHeaders: true, legacyHeaders: false });
router.post('/signup', signupLimiter, async (req, res) => {
  if (!premium.get().signupOpen && !config.allowSignup) {
    return res.status(403).json({ code: 'SIGNUP_CLOSED', message: 'New sign-ups are paused. Please try again later.' });
  }
  const b = req.body || {};
  const name = String(b.name || '').trim().replace(/\s+/g, ' ').slice(0, 80);
  const email = String(b.email || '').toLowerCase().trim();
  const phone = String(b.phone || '').replace(/\D/g, '').replace(/^(91|0)(?=\d{10}$)/, '');
  const password = String(b.password || '');
  if (name.length < 2) return res.status(400).json({ code: 'BAD_REQUEST', message: 'Please enter your full name.' });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 120) return res.status(400).json({ code: 'BAD_REQUEST', message: 'Please enter a valid email address.' });
  if (phone && !/^[6-9]\d{9}$/.test(phone)) return res.status(400).json({ code: 'BAD_REQUEST', message: 'Please enter a valid 10-digit mobile number, or leave it empty.' });
  if (password.length < 8) return res.status(400).json({ code: 'BAD_REQUEST', message: 'Choose a password of at least 8 characters.' });
  if (!b.deviceId) return res.status(400).json({ code: 'BAD_REQUEST', message: 'Device id is required.' });
  if (!b.agree) return res.status(400).json({ code: 'BAD_REQUEST', message: 'Please accept the terms to continue.' });
  if (await User.exists({ email })) return res.status(409).json({ code: 'EMAIL_TAKEN', message: 'An account with this email already exists. Log in instead.' });
  const user = new User({
    name,
    email,
    phone,
    exam: exams.byKey(b.exam) ? b.exam : '',
    source: 'app',
    passwordHash: await bcrypt.hash(password, 12),
  });
  const token = startSession(user, { deviceId: b.deviceId, deviceName: b.deviceName, platform: b.platform });
  try {
    await user.save();
  } catch (e) {
    if (e.code === 11000) return res.status(409).json({ code: 'EMAIL_TAKEN', message: 'An account with this email already exists. Log in instead.' });
    throw e;
  }
  logActivity(user._id, 'signup', { detail: [b.deviceName, b.platform].filter(Boolean).join(' · ') });
  logActivity(user._id, 'login', { detail: [b.deviceName, b.platform].filter(Boolean).join(' · ') });
  res.status(201).json({ token, user: await publicUser(user) });
});

// Shown on the sign-up screen.
router.get('/signup-info', (req, res) => {
  res.json({ open: Boolean(premium.get().signupOpen || config.allowSignup), exams: exams.active().map((e) => ({ key: e.key, name: e.name })) });
});

// The app calls this on start, on returning to the foreground and every minute,
// so a phone that was replaced is signed out quickly.
// Also returns the unread notification count, so the app's badge stays current.
router.get('/me', requireAuth, async (req, res) => {
  const unread = req.isWeb ? 0 : await unreadCount(req.user);
  res.json({ user: await publicUser(req.user), unread });
});

router.post('/logout', requireAuth, async (req, res) => {
  if (req.isWeb) {
    req.user.webSession = null;
    await req.user.save();
    return res.json({ ok: true });
  }
  logActivity(req.user._id, 'logout');
  req.user.activeSession = null;
  await req.user.save();
  res.json({ ok: true });
});

module.exports = router;
module.exports.publicUser = publicUser;
