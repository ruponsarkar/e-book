// Free vs Premium: plans, which features need Premium, and who has it.
// Everything here is edited in the admin panel (Premium page) and stored in the database
// (Setting "premium"); the defaults below apply until the admin saves something.
const Setting = require('../models/Setting');

const KEY = 'premium';

// Features that can be locked behind Premium. `premium: true` = only Premium members.
const FEATURES = {
  chatPost: { label: 'Post in the community chat', group: 'Community', premium: false },
  chatReply: { label: 'Reply to messages in the community chat', group: 'Community', premium: true },
  shareQuestion: { label: 'Share questions to the chat or a team', group: 'Community', premium: true },
  mocks: { label: 'Exam mock tests', group: 'Tests', premium: true },
  live: { label: 'Live mock tests', group: 'Tests', premium: true },
  teams: { label: 'Create or join a team', group: 'Teams', premium: true },
  challenges: { label: 'Send challenges (team vs student, team vs team)', group: 'Teams', premium: true },
  challengeAccept: { label: 'Accept a challenge sent to you', group: 'Teams', premium: false },
};

const DEFAULTS = () => ({
  signupOpen: true, // students can create their own account in the app
  freeBooks: 'all', // 'all' = every published book is free to read; 'granted' = only books the admin gave
  plans: [
    { id: 'm1', name: '1 Month', days: 30, price: 49, badge: '', active: true },
    { id: 'm3', name: '3 Months', days: 90, price: 129, badge: 'Popular', active: true },
    { id: 'm12', name: '12 Months', days: 365, price: 399, badge: 'Best value', active: true },
  ],
  features: Object.fromEntries(Object.entries(FEATURES).map(([k, f]) => [k, f.premium])),
  // Everyone gets Premium for free until this date (end of day, India time). Off by default.
  promoEnabled: false,
  promoUntil: '',
  // Teams and challenges
  maxTeamMembers: 10,
  maxTeamsPerUser: 3,
  challengeHours: 48, // time to attempt an accepted challenge
  challengeAcceptHours: 24, // time to accept a challenge before it expires
  challengeMaxQuestions: 50,
  negativeMark: 0.25,
});

let saved = {};
let loadedAt = 0;

async function load() {
  const doc = await Setting.findOne({ key: KEY }).lean();
  saved = doc?.value || {};
  loadedAt = Date.now();
}

function refreshSoon() {
  if (Date.now() - loadedAt > 60 * 1000) {
    loadedAt = Date.now();
    load().catch(() => {});
  }
}

function get() {
  refreshSoon();
  const d = DEFAULTS();
  const out = { ...d };
  for (const k of Object.keys(d)) if (saved[k] !== undefined && saved[k] !== null) out[k] = saved[k];
  out.features = { ...d.features, ...(saved.features || {}) };
  return out;
}

async function save(patch) {
  const doc = await Setting.findOne({ key: KEY });
  const value = { ...(doc?.value || {}), ...patch };
  await Setting.updateOne({ key: KEY }, { $set: { value } }, { upsert: true });
  await load();
}

// "Premium for everyone" promotion.
function promo() {
  const s = get();
  const until = /^\d{4}-\d{2}-\d{2}$/.test(String(s.promoUntil || '')) ? s.promoUntil : '';
  const endsAt = until ? new Date(`${until}T23:59:59.999+05:30`) : null;
  const active = Boolean(s.promoEnabled) && (!endsAt || Date.now() <= endsAt.getTime());
  return {
    active,
    enabled: Boolean(s.promoEnabled),
    until,
    endsAt,
    label: endsAt ? endsAt.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'long', year: 'numeric' }) : '',
  };
}

const ownPremium = (user) => Boolean(user?.premiumUntil && new Date(user.premiumUntil).getTime() > Date.now());

function isPremium(user) {
  if (!user) return false;
  if (user.role === 'admin') return true;
  return ownPremium(user) || promo().active;
}

// May this user use the feature? Free features are open to everyone.
function can(user, feature) {
  const locked = get().features[feature];
  return !locked || isPremium(user);
}

// What the app needs to know about the user's plan.
function status(user) {
  const s = get();
  const p = promo();
  const active = isPremium(user);
  return {
    active,
    until: ownPremium(user) ? user.premiumUntil : null,
    plan: user.premiumPlan || '',
    via: user.role === 'admin' ? 'admin' : ownPremium(user) ? 'plan' : p.active ? 'promo' : '',
    promo: p.active ? { until: p.until, label: p.label } : null,
    // feature → true when this user may NOT use it (shown with a lock)
    locked: Object.fromEntries(Object.keys(FEATURES).map((k) => [k, Boolean(s.features[k]) && !active])),
  };
}

const activePlans = () => get().plans.filter((p) => p.active !== false && p.days > 0 && p.price > 0);

module.exports = { FEATURES, DEFAULTS, load, get, save, promo, isPremium, can, status, activePlans, ownPremium };
