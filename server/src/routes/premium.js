// Premium for the app: plans, status, buying. Payment happens on a web page (routes/pay.js)
// opened from the app, using the site's Razorpay account.
const express = require('express');
const crypto = require('crypto');
const config = require('../config');
const Subscription = require('../models/Subscription');
const { requireAuth } = require('../middleware/auth');
const premium = require('../lib/premium');
const exams = require('../lib/exams');
const razorpay = require('../lib/razorpay');
const { row } = require('../lib/subscriptions');

const router = express.Router();
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
router.use(requireAuth);
router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store, private');
  next();
});

// What Premium includes, in the order shown in the app.
const PERKS = [
  { icon: 'document-text', title: 'Exam mock tests', text: 'Full-length papers for your exam, with ranks and explanations.', feature: 'mocks' },
  { icon: 'radio', title: 'Live mock tests', text: 'Sit the same paper with everyone at the same time. All-India-style ranks.', feature: 'live' },
  { icon: 'people', title: 'Teams', text: 'Create a study team, invite friends, and chat together.', feature: 'teams' },
  { icon: 'flash', title: 'Challenges', text: 'Challenge a student or another team with a paper you choose or one we generate.', feature: 'challenges' },
  { icon: 'chatbubbles', title: 'Reply in the community', text: 'Answer doubts and join every conversation.', feature: 'chatReply' },
  { icon: 'share-social', title: 'Share questions', text: 'Send any question to the community or your team to discuss it.', feature: 'shareQuestion' },
];

router.get('/', wrap(async (req, res) => {
  const s = premium.get();
  const history = await Subscription.find({ user: req.user._id, status: { $in: ['paid', 'revoked'] } }).sort({ createdAt: -1 }).limit(20).lean();
  res.json({
    status: premium.status(req.user),
    plans: premium.activePlans().map((p) => ({ id: p.id, name: p.name, days: p.days, price: p.price, badge: p.badge || '', perMonth: Math.round((p.price / p.days) * 30) })),
    perks: PERKS.filter((p) => s.features[p.feature]),
    paymentsReady: razorpay.ready(),
    // Buying needs at least one exam chosen (it decides which tests come first, and challenges).
    exam: exams.byKey(req.user.exam) ? req.user.exam : '',
    exams: exams.active().map((e) => ({ key: e.key, name: e.name })),
    history: history.map(row),
    contact: { email: config.site.contactEmail, phone: config.site.contactPhone },
  });
}));

// Starts a purchase: returns the payment page to open in the browser.
router.post('/order', wrap(async (req, res) => {
  const plan = premium.activePlans().find((p) => p.id === String(req.body?.plan || ''));
  if (!plan) return res.status(400).json({ code: 'BAD_REQUEST', message: 'Choose a plan.' });
  if (!exams.byKey(req.user.exam)) {
    return res.status(409).json({ code: 'NEED_EXAM', message: 'Choose the exam you are preparing for before buying Premium.' });
  }
  if (!razorpay.ready()) return res.status(503).json({ code: 'PAYMENTS_OFF', message: 'Online payment is not available yet. Please contact us.' });
  // One open payment page per student: close earlier unfinished ones.
  await Subscription.updateMany({ user: req.user._id, status: 'pending', via: 'razorpay' }, { $set: { status: 'failed', note: 'Replaced by a newer payment page' } });
  const sub = await Subscription.create({
    user: req.user._id,
    plan: plan.id,
    planName: plan.name,
    days: plan.days,
    amount: Math.round(plan.price * 100),
    payToken: crypto.randomBytes(24).toString('base64url'),
  });
  try {
    const order = await razorpay.createOrder({ amount: sub.amount, receipt: `sub_${sub._id}`, notes: { subscriptionId: String(sub._id), userId: String(req.user._id), plan: plan.id } });
    sub.orderId = order.id;
    await sub.save();
  } catch (e) {
    sub.status = 'failed';
    sub.note = `Order failed: ${e.message}`;
    await sub.save();
    console.error('Razorpay order failed:', e.message);
    return res.status(502).json({ code: 'ORDER_FAILED', message: 'Could not start the payment. Please try again in a minute.' });
  }
  const base = config.site.url || `${req.protocol}://${req.get('host')}`;
  res.json({ url: `${base}/pay/${sub.payToken}`, id: String(sub._id) });
}));

// The app checks this when it comes back from the browser.
router.get('/orders/:id', wrap(async (req, res) => {
  const sub = await Subscription.findOne({ _id: req.params.id, user: req.user._id }).lean().catch(() => null);
  if (!sub) return res.status(404).json({ code: 'NOT_FOUND', message: 'Payment not found.' });
  res.json({ status: sub.status, endsAt: sub.endsAt, premium: premium.status(req.user) });
}));

module.exports = router;
