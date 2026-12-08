// Admin: Premium plans, which features are locked, the "Premium for everyone" offer,
// sign-up rules, and every purchase.
const mongoose = require('mongoose');
const premium = require('../../lib/premium');
const razorpay = require('../../lib/razorpay');
const Subscription = require('../../models/Subscription');
const User = require('../../models/User');
const { grant, revoke, row } = require('../../lib/subscriptions');
const { startOfToday, daysAgo } = require('../../lib/time');

const bad = (res, message, status = 400) => res.status(status).json({ code: 'BAD_REQUEST', message });
const num = (v, min, max) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
};

function view() {
  const s = premium.get();
  return {
    settings: s,
    features: Object.entries(premium.FEATURES).map(([key, f]) => ({ key, label: f.label, group: f.group, premium: Boolean(s.features[key]), default: f.premium })),
    promo: premium.promo(),
    paymentsReady: razorpay.ready(),
  };
}

module.exports = (router) => {
  router.get('/premium', async (req, res) => {
    const now = new Date();
    const paid = { status: 'paid', via: 'razorpay' };
    const [members, revenue, month, today, expiring] = await Promise.all([
      User.countDocuments({ role: 'student', premiumUntil: { $gt: now } }),
      Subscription.aggregate([{ $match: paid }, { $group: { _id: null, sum: { $sum: '$amount' }, n: { $sum: 1 } } }]),
      Subscription.aggregate([{ $match: { ...paid, paidAt: { $gte: daysAgo(29) } } }, { $group: { _id: null, sum: { $sum: '$amount' }, n: { $sum: 1 } } }]),
      Subscription.countDocuments({ ...paid, paidAt: { $gte: startOfToday() } }),
      User.countDocuments({ role: 'student', premiumUntil: { $gt: now, $lt: new Date(Date.now() + 7 * 24 * 3600 * 1000) } }),
    ]);
    res.json({
      ...view(),
      summary: {
        members,
        expiringWeek: expiring,
        revenue: (revenue[0]?.sum || 0) / 100,
        sales: revenue[0]?.n || 0,
        revenue30: (month[0]?.sum || 0) / 100,
        sales30: month[0]?.n || 0,
        salesToday: today,
      },
    });
  });

  router.put('/premium', async (req, res) => {
    const b = req.body || {};
    const patch = {};
    if ('signupOpen' in b) patch.signupOpen = Boolean(b.signupOpen);
    if ('freeBooks' in b) patch.freeBooks = b.freeBooks === 'granted' ? 'granted' : 'all';
    if ('promoEnabled' in b) patch.promoEnabled = Boolean(b.promoEnabled);
    if ('promoUntil' in b) {
      const v = String(b.promoUntil || '');
      if (v && (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(new Date(`${v}T00:00:00Z`).getTime()))) return bad(res, 'Choose a valid date for the offer.');
      patch.promoUntil = v;
    }
    if (b.features && typeof b.features === 'object') {
      patch.features = {};
      for (const k of Object.keys(premium.FEATURES)) if (k in b.features) patch.features[k] = Boolean(b.features[k]);
      patch.features = { ...premium.get().features, ...patch.features };
    }
    if (Array.isArray(b.plans)) {
      const seen = new Set();
      const plans = [];
      for (const p of b.plans.slice(0, 8)) {
        const name = String(p.name || '').trim().slice(0, 40);
        const days = num(p.days, 1, 3660);
        const price = num(p.price, 1, 100000);
        if (!name || days == null || price == null) return bad(res, 'Every plan needs a name, a number of days (1–3660) and a price (₹1–1,00,000).');
        let id = String(p.id || '').replace(/[^a-z0-9_-]/gi, '').slice(0, 20) || `p${days}`;
        while (seen.has(id)) id += 'x';
        seen.add(id);
        plans.push({ id, name, days: Math.round(days), price: Math.round(price), badge: String(p.badge || '').trim().slice(0, 20), active: p.active !== false });
      }
      patch.plans = plans;
    }
    const limits = { maxTeamMembers: [2, 50], maxTeamsPerUser: [1, 10], challengeHours: [1, 336], challengeAcceptHours: [1, 168], challengeMaxQuestions: [5, 200], negativeMark: [0, 1] };
    for (const [k, [min, max]] of Object.entries(limits)) {
      if (!(k in b)) continue;
      const v = num(b[k], min, max);
      if (v == null) return bad(res, `${k} must be between ${min} and ${max}.`);
      patch[k] = k === 'negativeMark' ? v : Math.round(v);
    }
    await premium.save(patch);
    res.json(view());
  });

  // Purchases and grants. ?status=paid|pending|failed|revoked &via=razorpay|admin &q=name/email
  router.get('/subscriptions', async (req, res) => {
    const filter = {};
    if (['paid', 'pending', 'failed', 'revoked'].includes(req.query.status)) filter.status = req.query.status;
    if (['razorpay', 'admin'].includes(req.query.via)) filter.via = req.query.via;
    const q = String(req.query.q || '').trim();
    if (q) {
      const rx = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      const users = await User.find({ $or: [{ email: rx }, { name: rx }, { phone: rx }] }).select('_id').limit(200).lean();
      filter.$or = [{ user: { $in: users.map((u) => u._id) } }, { paymentId: rx }, { orderId: rx }];
    }
    const rows = await Subscription.find(filter).sort({ createdAt: -1 }).limit(300).lean();
    const users = await User.find({ _id: { $in: rows.map((r) => r.user) } }).select('name email phone premiumUntil').lean();
    const byId = new Map(users.map((u) => [String(u._id), u]));
    res.json({
      subscriptions: rows.map((r) => {
        const u = byId.get(String(r.user));
        return { ...row(r), orderId: r.orderId || '', user: u ? { id: String(u._id), name: u.name, email: u.email, phone: u.phone, premiumUntil: u.premiumUntil } : null };
      }),
    });
  });

  // Premium members (current), soonest to expire first.
  router.get('/premium/members', async (req, res) => {
    const users = await User.find({ role: 'student', premiumUntil: { $gt: new Date() } }).sort({ premiumUntil: 1 }).limit(500).select('name email phone premiumUntil premiumPlan lastSeenAt').lean();
    res.json({ members: users.map((u) => ({ id: String(u._id), name: u.name, email: u.email, phone: u.phone, until: u.premiumUntil, plan: u.premiumPlan, lastSeenAt: u.lastSeenAt })) });
  });

  router.post('/users/:id/premium', async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) return bad(res, 'User not found.', 404);
    const user = await User.findById(req.params.id);
    if (!user) return bad(res, 'User not found.', 404);
    const days = num(req.body?.days, 1, 3660);
    if (days == null) return bad(res, 'Give between 1 and 3660 days.');
    await grant(user._id, Math.round(days), { by: req.user._id, note: String(req.body?.note || '').slice(0, 200) });
    const fresh = await User.findById(user._id).select('premiumUntil premiumPlan').lean();
    res.json({ ok: true, premiumUntil: fresh.premiumUntil, premiumPlan: fresh.premiumPlan });
  });

  router.delete('/users/:id/premium', async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) return bad(res, 'User not found.', 404);
    await revoke(req.params.id, { by: req.user._id, note: String(req.body?.note || '').slice(0, 200) });
    res.json({ ok: true });
  });
};
