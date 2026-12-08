// Premium payment page, opened in the phone's browser from the app (/pay/<token>).
// The token is a long random value tied to one pending purchase; no login is needed here.
const express = require('express');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const config = require('../config');
const Subscription = require('../models/Subscription');
const User = require('../models/User');
const razorpay = require('../lib/razorpay');
const { activate, fmt } = require('../lib/subscriptions');

const router = express.Router();
const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 40, standardHeaders: true, legacyHeaders: false });
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const TOKEN = /^[A-Za-z0-9_-]{20,64}$/;

router.use(
  helmet.contentSecurityPolicy({
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", 'https://checkout.razorpay.com'],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", 'data:', 'https://*.razorpay.com'],
      connectSrc: ["'self'", 'https://*.razorpay.com'],
      frameSrc: ['https://api.razorpay.com', 'https://checkout.razorpay.com'],
      upgradeInsecureRequests: null,
    },
  })
);
router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  res.set('Referrer-Policy', 'no-referrer'); // the token is in the URL
  next();
});

const maskEmail = (e) => String(e || '').replace(/^(.)(.*)(.@.*)$/, (m, a, b, c) => a + '•'.repeat(Math.min(6, b.length)) + c);

function page({ title, body, data }) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} · ${esc(config.site.name)}</title><link rel="icon" href="/site/favicon.png"><link rel="stylesheet" href="/site/pay.css">
</head><body><main class="pay"><div class="pay-brand"><img src="/site/logo.png" alt=""><span>${esc(config.site.name)}</span></div>${body}</main>
${data ? `<script type="application/json" id="pay-data">${JSON.stringify(data).replace(/</g, '\\u003c')}</script><script src="https://checkout.razorpay.com/v1/checkout.js"></script><script src="/site/pay.js"></script>` : ''}
</body></html>`;
}

const done = (sub) => `<div class="pay-card ok"><div class="pay-tick">✓</div><h1>Premium is active</h1>
<p>${esc(sub.planName)} added. Premium until <b>${esc(fmt(sub.endsAt))}</b>.</p>
<a class="pay-btn" href="exambook://premium">Back to the app</a><p class="muted small">If the button doesn't open the app, just switch back to it.</p></div>`;

router.get('/:token', wrap(async (req, res) => {
  if (!TOKEN.test(req.params.token)) return res.status(404).send(page({ title: 'Not found', body: '<div class="pay-card"><h1>Link not found</h1><p>Start again from the app.</p></div>' }));
  const sub = await Subscription.findOne({ payToken: req.params.token });
  if (!sub) return res.status(404).send(page({ title: 'Not found', body: '<div class="pay-card"><h1>Link not found</h1><p>Start again from the app.</p></div>' }));
  if (sub.status === 'paid') return res.send(page({ title: 'Paid', body: done(sub) }));
  const old = Date.now() - sub.createdAt.getTime() > 24 * 3600 * 1000;
  if (sub.status !== 'pending' || old || !sub.orderId) {
    return res.send(page({ title: 'Link expired', body: '<div class="pay-card"><h1>This payment link has expired</h1><p>Open Premium in the app and choose your plan again.</p><a class="pay-btn" href="exambook://premium">Back to the app</a></div>' }));
  }
  const user = await User.findById(sub.user).select('name email phone').lean();
  const rupees = (sub.amount / 100).toLocaleString('en-IN');
  res.send(
    page({
      title: 'Get Premium',
      body: `<div class="pay-card"><div class="pay-star">★</div><h1>${esc(config.site.name)} Premium</h1>
<div class="pay-plan"><span>${esc(sub.planName)}</span><b>₹${rupees}</b></div>
<p class="muted">For ${esc(user?.name || 'your account')} (${esc(maskEmail(user?.email))})</p>
<button class="pay-btn" id="pay">Pay ₹${rupees}</button>
<p class="err" id="err" hidden></p>
<p class="muted small">Secure payment by Razorpay: UPI, cards, net banking or wallets. Premium starts as soon as the payment goes through.</p></div>`,
      data: {
        token: req.params.token,
        keyId: config.razorpay.keyId,
        orderId: sub.orderId,
        amount: sub.amount,
        name: config.site.name,
        description: `Premium · ${sub.planName}`,
        prefill: { name: user?.name || '', email: user?.email || '', contact: user?.phone ? `+91${user.phone}` : '' },
      },
    })
  );
}));

router.post('/:token/verify', limiter, express.json({ limit: '10kb' }), wrap(async (req, res) => {
  if (!TOKEN.test(req.params.token)) return res.status(404).json({ ok: false });
  const sub = await Subscription.findOne({ payToken: req.params.token });
  if (!sub) return res.status(404).json({ ok: false, message: 'Payment not found.' });
  const { razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: signature } = req.body || {};
  if (orderId !== sub.orderId || !paymentId || !razorpay.checkPaymentSignature(orderId, paymentId, signature)) {
    return res.status(400).json({ ok: false, message: 'Payment could not be verified. If money was taken, contact us with your payment ID.' });
  }
  let method = '';
  try {
    method = (await razorpay.fetchPayment(paymentId)).method || '';
  } catch {
    // not needed
  }
  const paid = await activate(sub, { paymentId, method });
  res.json({ ok: true, html: done(paid) });
}));

module.exports = router;
