// Public website: landing page (with live numbers from the database), policy pages and assets.
const express = require('express');
const fs = require('fs');
const path = require('path');
const helmet = require('helmet');
const config = require('./config');
const { catalog } = require('./lib/catalog');
const { coverHtml } = require('./lib/coverHtml');
const razorpay = require('./lib/razorpay');
const { EXAMS } = require('./routes/public');
const premium = require('./lib/premium');

const PLAY_FALLBACK = 'https://play.google.com/store/apps/details?id=com.pageuptech.exambooks';
const fmtDay = (d) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });

// Premium plans as price cards (admin → Premium → Plans).
function planCards(plans) {
  if (!plans.length) return '<p class="muted">Premium plans are coming soon.</p>';
  return plans
    .map(
      (p) => `<div class="plan${p.badge ? ' plan-best' : ''}">
  ${p.badge ? `<span class="plan-badge">${esc(p.badge)}</span>` : ''}
  <b class="plan-name">${esc(p.name)}</b>
  <div class="plan-price"><span class="cur">₹</span>${n(p.price)}</div>
  <span class="plan-per">${n(p.days)} days${p.days > 31 ? ` · ₹${n(Math.round((p.price / p.days) * 30))}/month` : ''}</span>
</div>`
    )
    .join('\n');
}

const DIR = path.join(__dirname, '../../landing');
const PAGES = {
  terms: 'Terms & Conditions',
  privacy: 'Privacy Policy',
  refund: 'Refund & Cancellation Policy',
  delivery: 'Delivery Policy',
  contact: 'Contact us',
};
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const n = (x) => Number(x || 0).toLocaleString('en-IN');
const VERSION = String(Date.now()).slice(-6); // busts browser caches of CSS/JS after a restart

function bookCards(books) {
  return books
    .map(
      (b) => `<div class="book">
${coverHtml(b, config.site.name)}
  <div class="book-stats"><span><b>${n(b.chapters)}</b> chapters</span><span><b>${n(b.tests)}</b> tests</span><span><b>${n(b.questions)}</b> questions</span></div>
</div>`
    )
    .join('\n');
}

// Counts on the page are shown as "5,600+", "170+", "70+": they keep growing, so a rounded
// floor stays true for longer and reads more honestly than an exact "5,658".
function plus(x) {
  x = Number(x || 0);
  const step = x >= 1000 ? 100 : x >= 100 ? 10 : x >= 30 ? 5 : 1;
  const r = Math.floor(x / step) * step;
  return r < x ? `${n(r)}+` : n(r);
}

async function values() {
  const { books, totals, exams } = await catalog();
  const s = config.site;
  const phoneDigits = s.contactPhone.replace(/\D/g, '');
  const round = (x) => (x >= 1000 ? Math.floor(x / 100) * 100 : x);
  const plans = premium.activePlans();
  const promo = premium.promo();
  return {
    PLAY_URL: esc(s.playStoreUrl || PLAY_FALLBACK),
    PLAN_CARDS: planCards(plans),
    PREMIUM_FROM: plans.length ? `₹${n(Math.min(...plans.map((p) => p.price)))}` : '',
    PREMIUM_FROM_TEXT: plans.length ? ` (plans from ₹${n(Math.min(...plans.map((p) => p.price)))})` : '',
    PROMO: Boolean(promo.active),
    PROMO_UNTIL: promo.active && promo.until ? esc(fmtDay(promo.until)) : '',
    SITE_NAME: esc(s.name),
    SITE_URL: esc(s.url),
    LOGO_URL: esc(`${String(s.url || '').replace(/\/+$/, '')}/site/logo-512.png`),
    PRICE: esc(s.priceInr),
    // Free offer (admin → Settings). PRICE_TAG shows the price struck through while it's free.
    FREE: s.free.active,
    FREE_UNTIL: esc(s.free.label || 'further notice'),
    FREE_UNTIL_SHORT: esc(s.free.short || ''),
    PRICE_TAG: s.free.active ? `<s class="was">₹${esc(s.priceInr)}</s> Free` : `₹${esc(s.priceInr)}`,
    QUESTIONS: plus(totals.questions),
    CHAPTERS: plus(totals.chapters),
    TESTS: plus(totals.tests),
    BOOKS_COUNT: n(totals.books),
    BOOK_NAMES: esc(books.map((b) => b.title).join(', ')),
    EXAM_ADRE3: plus(exams.adre3),
    EXAM_ADRE4: plus(exams.adre4),
    EXAM_APC: plus(exams.apc),
    EXAM_APSI: plus(exams.apsi),
    EXAM_SSC: plus(exams.ssc),
    BOOK_CARDS: bookCards(books),
    CONTACT_EMAIL: esc(s.contactEmail),
    CONTACT_PHONE: esc(s.contactPhone),
    CONTACT_PHONE_DIGITS: esc(phoneDigits),
    BUSINESS_NAME: esc(s.businessName || s.name),
    BUSINESS_ADDRESS: esc(s.businessAddress),
    DELIVERY_HOURS: esc(s.deliveryHours),
    OFFLINE_DAYS: esc(config.offlineDays),
    YEAR: new Date().getFullYear(),
    UPDATED: new Date(fs.statSync(path.join(DIR, 'pages')).mtime).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' }),
    VERSION,
    SITE_JSON: JSON.stringify({
      name: s.name,
      price: s.priceInr,
      free: s.free.active ? { until: s.free.label } : null,
      questions: round(totals.questions),
      exams: EXAMS,
      paymentsReady: razorpay.ready(),
      whatsapp: phoneDigits,
    }).replace(/</g, '\\u003c'),
  };
}

// {{KEY}} inserts a value. {{#KEY}}…{{/KEY}} keeps its content only when KEY is truthy,
// {{^KEY}}…{{/KEY}} only when it's falsy (used for the free-registration offer).
const fill = (tpl, v) =>
  tpl
    .replace(/\{\{([#^])([A-Z0-9_]+)\}\}([\s\S]*?)\{\{\/\2\}\}/g, (m, kind, k, body) => ((kind === '#') === Boolean(v[k]) ? body : ''))
    .replace(/\{\{([A-Z0-9_]+)\}\}/g, (m, k) => (k in v ? (typeof v[k] === 'boolean' ? '' : v[k]) : m));
const read = (f) => fs.readFileSync(path.join(DIR, f), 'utf8');

function landing() {
  const router = express.Router();
  if (!fs.existsSync(path.join(DIR, 'index.html'))) return router;

  // The page loads Razorpay Checkout and Google Fonts; nothing else from outside.
  router.use(
    helmet.contentSecurityPolicy({
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", 'https://checkout.razorpay.com'],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
        imgSrc: ["'self'", 'data:', 'https://*.razorpay.com'],
        connectSrc: ["'self'", 'https://*.razorpay.com'],
        frameSrc: ['https://api.razorpay.com', 'https://checkout.razorpay.com'],
        formAction: ["'self'"],
        upgradeInsecureRequests: null,
      },
    })
  );

  const page = (render) => async (req, res, next) => {
    try {
      res.set('Cache-Control', 'public, max-age=300');
      res.type('html').send(render(await values()));
    } catch (e) {
      next(e);
    }
  };

  router.get('/', page((v) => fill(read('index.html'), v)));
  for (const [slug, title] of Object.entries(PAGES)) {
    router.get(`/${slug}`, page((v) => fill(read('page.html'), { ...v, PAGE_TITLE: esc(title), PAGE_BODY: fill(read(`pages/${slug}.html`), v) })));
  }
  router.use('/site', express.static(path.join(DIR, 'site'), { maxAge: '7d' }));
  router.get('/robots.txt', (req, res) => res.type('text').send(`User-agent: *\nAllow: /\nDisallow: /panel/\n`));
  return router;
}

module.exports = { landing };
