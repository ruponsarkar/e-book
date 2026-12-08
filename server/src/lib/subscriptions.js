// Turning a payment (or an admin grant) into Premium time on the account.
const Subscription = require('../models/Subscription');
const User = require('../models/User');
const { notify } = require('../models/Notification');

const fmt = (d) => new Date(d).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric' });

// Adds `days` to the user's Premium: from today, or from the end of the time they already have.
async function extend(userId, days, plan) {
  const user = await User.findById(userId);
  const from = user.premiumUntil && user.premiumUntil.getTime() > Date.now() ? user.premiumUntil : new Date();
  const until = new Date(from.getTime() + days * 24 * 3600 * 1000);
  user.premiumUntil = until;
  if (plan) user.premiumPlan = plan;
  await user.save();
  return { startsAt: from, endsAt: until, user };
}

// Pending → paid exactly once (the browser and the Razorpay webhook may both report it).
async function activate(sub, { paymentId = '', method = '', via = 'razorpay' } = {}) {
  const claimed = await Subscription.findOneAndUpdate(
    { _id: sub._id, status: 'pending' },
    { $set: { status: 'paid', paymentId, method, paidAt: new Date(), via } },
    { new: true }
  );
  if (!claimed) return Subscription.findById(sub._id);
  const { startsAt, endsAt } = await extend(claimed.user, claimed.days, claimed.planName);
  claimed.startsAt = startsAt;
  claimed.endsAt = endsAt;
  await claimed.save();
  notify([String(claimed.user)], {
    title: '⭐ Premium is active',
    body: `Thank you! ${claimed.planName} added. Premium until ${fmt(endsAt)}.`,
    kind: 'premium',
    link: { screen: 'Premium' },
  }).catch(() => {});
  return claimed;
}

// Admin gives Premium (e.g. a prize, or a payment made another way).
async function grant(userId, days, { by, note = '', planName = 'Given by the team' } = {}) {
  const { startsAt, endsAt } = await extend(userId, days, planName);
  const sub = await Subscription.create({ user: userId, planName, days, amount: 0, status: 'paid', via: 'admin', paidAt: new Date(), startsAt, endsAt, note, grantedBy: by });
  notify([String(userId)], { title: '⭐ You have Premium', body: `${days} days of Premium were added to your account (until ${fmt(endsAt)}).`, kind: 'premium', link: { screen: 'Premium' } }).catch(() => {});
  return sub;
}

// Admin takes Premium away (ends it now).
async function revoke(userId, { by, note = '' } = {}) {
  const user = await User.findById(userId);
  user.premiumUntil = null;
  await user.save();
  await Subscription.create({ user: userId, planName: 'Premium removed', days: 0, amount: 0, status: 'revoked', via: 'admin', note, grantedBy: by });
}

const row = (s) => ({
  id: String(s._id),
  planName: s.planName,
  days: s.days,
  amount: s.amount / 100,
  status: s.status,
  via: s.via,
  method: s.method,
  paymentId: s.paymentId,
  paidAt: s.paidAt,
  startsAt: s.startsAt,
  endsAt: s.endsAt,
  createdAt: s.createdAt,
  note: s.note,
});

module.exports = { activate, grant, revoke, extend, row, fmt };
