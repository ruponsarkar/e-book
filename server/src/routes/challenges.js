// Challenges between a team and a student, or two teams.
const express = require('express');
const mongoose = require('mongoose');
const Challenge = require('../models/Challenge');
const { Team } = require('../models/Team');
const User = require('../models/User');
const { requireAuth } = require('../middleware/auth');
const premium = require('../lib/premium');
const exams = require('../lib/exams');
const bank = require('../lib/bank');
const teams = require('../lib/teams');
const challenges = require('../lib/challenges');
const { notify } = require('../models/Notification');
const { displayName, postSystem } = require('../lib/chat');

const router = express.Router();
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
router.use(requireAuth);
router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store, private');
  next();
});
const bad = (res, message, status = 400, code = 'BAD_REQUEST') => res.status(status).json({ code, message });

const myTeamIds = async (userId) => (await Team.find({ 'members.user': userId, disbanded: false }).select('_id').lean()).map((t) => String(t._id));

router.get('/', wrap(async (req, res) => {
  const mine = await myTeamIds(req.user._id);
  const rows = await Challenge.find({
    $or: [{ 'from.team': { $in: mine } }, { 'to.team': { $in: mine } }, { 'to.user': req.user._id }, { 'from.players': req.user._id }, { 'to.players': req.user._id }],
  })
    .sort({ updatedAt: -1 })
    .limit(60)
    .lean();
  const cards = await Promise.all(rows.map((c) => challenges.challengeCard(c, req.user, { myTeams: mine })));
  res.json({
    incoming: cards.filter((c) => c.canAnswer),
    active: cards.filter((c) => c.status === 'active' || (c.status === 'pending' && !c.canAnswer)),
    past: cards.filter((c) => challenges.done(c.status)),
  });
}));

// Exams and subjects for the "new challenge" form, with how many questions each has.
router.get('/options', wrap(async (req, res) => {
  const exam = exams.byKey(String(req.query.exam || '')) || exams.byKey(req.user.exam) || exams.active()[0];
  const s = premium.get();
  res.json({
    exams: exams.active().map((e) => ({ key: e.key, name: e.name })),
    exam: exam?.key || '',
    subjects: await bank.availability(exam?.tags || []),
    limits: { maxQuestions: s.challengeMaxQuestions, hours: s.challengeHours, acceptHours: s.challengeAcceptHours, negative: s.negativeMark },
  });
}));

router.post('/', wrap(async (req, res) => {
  if (!premium.can(req.user, 'challenges')) return bad(res, 'Sending challenges is part of Premium.', 402, 'PREMIUM');
  const s = premium.get();
  const b = req.body || {};
  if (!mongoose.isValidObjectId(b.team)) return bad(res, 'Choose your team.');
  const from = await Team.findOne({ _id: b.team, disbanded: false });
  if (!from || !teams.isMember(from, req.user._id)) return bad(res, 'You can only challenge from your own team.', 403);

  // opponent
  const kind = b.to?.kind === 'user' ? 'user' : 'team';
  const toId = String(b.to?.id || '');
  if (!mongoose.isValidObjectId(toId)) return bad(res, 'Choose who to challenge.');
  let to;
  if (kind === 'team') {
    const t = await Team.findOne({ _id: toId, disbanded: false });
    if (!t) return bad(res, 'That team no longer exists.');
    if (String(t._id) === String(from._id)) return bad(res, 'A team cannot challenge itself.');
    to = { kind, team: t._id, name: t.name };
  } else {
    const u = await User.findOne({ _id: toId, disabled: false });
    if (!u) return bad(res, 'That student was not found.');
    if (teams.isMember(from, u._id)) return bad(res, 'They are in your team. Challenge someone outside it.');
    to = { kind, user: u._id, name: displayName(u) };
  }
  const dup = await Challenge.exists({
    status: { $in: challenges.ACTIVE },
    'from.team': from._id,
    ...(kind === 'team' ? { 'to.team': to.team } : { 'to.user': to.user }),
  });
  if (dup) return bad(res, 'There is already an open challenge between you. Finish it first.', 409);

  // paper
  const exam = exams.byKey(String(b.exam || '')) || null;
  const minutes = Math.round(Number(b.minutes) || 0);
  if (minutes < 5 || minutes > 180) return bad(res, 'Set a time between 5 and 180 minutes.');
  const available = new Map((await bank.availability(exam?.tags || [])).map((x) => [x.book, x.available]));
  let spec;
  if (b.mode === 'subjects') {
    const subjects = (Array.isArray(b.subjects) ? b.subjects : [])
      .map((x) => ({ book: String(x.book || ''), count: Math.round(Number(x.count) || 0) }))
      .filter((x) => x.count > 0 && available.has(x.book));
    const count = subjects.reduce((sum, x) => sum + x.count, 0);
    if (!subjects.length) return bad(res, 'Choose at least one subject.');
    if (count < 5 || count > s.challengeMaxQuestions) return bad(res, `Use between 5 and ${s.challengeMaxQuestions} questions in all.`);
    const short = subjects.find((x) => x.count > available.get(x.book));
    if (short) return bad(res, `Only ${available.get(short.book)} questions are available in one of the subjects.`);
    spec = { mode: 'subjects', exam: exam?.key || '', subjects, count, minutes };
  } else {
    const count = Math.round(Number(b.count) || 0);
    if (count < 5 || count > s.challengeMaxQuestions) return bad(res, `Use between 5 and ${s.challengeMaxQuestions} questions.`);
    spec = { mode: 'auto', exam: exam?.key || '', subjects: [], count, minutes };
  }

  const c = await Challenge.create({
    from: { kind: 'team', team: from._id, name: from.name, players: [] },
    to: { ...to, players: [] },
    createdBy: req.user._id,
    message: String(b.message || '').trim().slice(0, 200),
    spec,
    acceptBy: new Date(Date.now() + s.challengeAcceptHours * 3600 * 1000),
  });

  // Tell the other side.
  let targets = [];
  if (kind === 'team') targets = (await Team.findById(to.team).select('members').lean()).members.map((m) => String(m.user));
  else targets = [String(to.user)];
  notify(targets, {
    title: `⚔️ ${from.name} challenged ${kind === 'team' ? 'your team' : 'you'}`,
    body: `${spec.count} questions · ${minutes} min${exam ? ` · ${exam.name}` : ''}. Accept within ${s.challengeAcceptHours} hours.`,
    kind: 'challenge',
    link: { screen: 'Challenge', params: { id: String(c._id) } },
  }).catch(() => {});
  postSystem(`team:${from._id}`, `${displayName(req.user)} challenged ${to.name} (${spec.count} questions, ${minutes} min). Waiting for them to accept.`).catch(() => {});
  if (kind === 'team') postSystem(`team:${to.team}`, `⚔️ ${from.name} challenged your team. Open the challenge to accept or decline.`).catch(() => {});
  res.status(201).json({ challenge: await challenges.challengeCard(c.toObject(), req.user) });
}));

async function load(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) return bad(res, 'Challenge not found.', 404, 'NOT_FOUND') && null;
  const c = await Challenge.findById(req.params.id);
  if (!c) return bad(res, 'Challenge not found.', 404, 'NOT_FOUND') && null;
  const mine = await myTeamIds(req.user._id);
  const involved =
    req.user.role === 'admin' ||
    mine.includes(String(c.from.team)) ||
    (c.to.team && mine.includes(String(c.to.team))) ||
    String(c.to.user) === String(req.user._id) ||
    [...c.from.players, ...c.to.players].some((p) => String(p) === String(req.user._id));
  if (!involved) return bad(res, 'Challenge not found.', 404, 'NOT_FOUND') && null;
  return { c, mine };
}

router.get('/:id', wrap(async (req, res) => {
  const found = await load(req, res);
  if (!found) return;
  if (found.c.status === 'active') await challenges.settle(found.c).catch(() => null);
  const fresh = await Challenge.findById(found.c._id).lean();
  res.json({ challenge: await challenges.challengeCard(fresh, req.user, { myTeams: found.mine, players: true }) });
}));

router.post('/:id/accept', wrap(async (req, res) => {
  const found = await load(req, res);
  if (!found) return;
  const { c, mine } = found;
  if (c.status !== 'pending') return bad(res, 'This challenge was already answered.', 409);
  const target = c.to.kind === 'user' ? String(c.to.user) === String(req.user._id) : mine.includes(String(c.to.team));
  if (!target) return bad(res, 'Only the challenged side can accept.', 403);
  if (!premium.can(req.user, 'challengeAccept')) return bad(res, 'Accepting challenges is part of Premium.', 402, 'PREMIUM');
  try {
    const updated = await challenges.accept(c, req.user);
    res.json({ challenge: await challenges.challengeCard(updated.toObject(), req.user, { players: true }) });
  } catch (e) {
    bad(res, e.message, 409);
  }
}));

router.post('/:id/:action(decline|cancel)', wrap(async (req, res) => {
  const found = await load(req, res);
  if (!found) return;
  const { c, mine } = found;
  const { action } = req.params;
  if (c.status !== 'pending') return bad(res, 'This challenge is no longer waiting for an answer.', 409);
  if (action === 'decline') {
    const target = c.to.kind === 'user' ? String(c.to.user) === String(req.user._id) : mine.includes(String(c.to.team));
    if (!target) return bad(res, 'Only the challenged side can decline.', 403);
  } else if (!mine.includes(String(c.from.team))) return bad(res, 'Only the challenging team can cancel.', 403);
  c.status = action === 'decline' ? 'declined' : 'cancelled';
  if (action === 'cancel') c.cancelledBy = 'team';
  c.settledAt = new Date();
  await c.save();
  const tell = action === 'decline' ? (await Team.findById(c.from.team).select('members').lean())?.members.map((m) => String(m.user)) || [] : await challenges.audience(c);
  notify(
    tell.filter((id) => id !== String(req.user._id)),
    {
      title: action === 'decline' ? `${c.to.name} declined the challenge` : `${c.from.name} cancelled the challenge`,
      body: `${displayName(req.user)} ${action === 'decline' ? 'declined' : 'cancelled'} it.`,
      kind: 'challenge',
      link: { screen: 'Challenge', params: { id: String(c._id) } },
    }
  ).catch(() => {});
  res.json({ ok: true });
}));

module.exports = router;
