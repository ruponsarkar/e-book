// Mock tests, live tests and challenge papers, for the app.
const express = require('express');
const mongoose = require('mongoose');
const { Paper, PaperAttempt } = require('../models/Paper');
const Challenge = require('../models/Challenge');
const { requireAuth } = require('../middleware/auth');
const premium = require('../lib/premium');
const exams = require('../lib/exams');
const bank = require('../lib/bank');
const papers = require('../lib/papers');
const { logActivity } = require('../models/Activity');

const router = express.Router();
const wrap = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch((e) => {
    if (e instanceof papers.PaperError) return res.status(e.status).json({ code: e.code, message: e.message });
    next(e);
  });
router.use(requireAuth);
router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store, private');
  next();
});

const notFound = (res, what = 'Test') => res.status(404).json({ code: 'NOT_FOUND', message: `${what} not found.` });
const LOCK_MSG = {
  mocks: 'Exam mock tests are part of Premium.',
  live: 'Live mock tests are part of Premium.',
};

// Loads a paper the user may see: published mock/live tests, or a challenge they play in.
async function loadPaper(req, res, id) {
  if (!mongoose.isValidObjectId(id)) return notFound(res) && null;
  const paper = await Paper.findById(id).lean();
  if (!paper) return notFound(res) && null;
  if (paper.kind === 'challenge') {
    const ch = await Challenge.findById(paper.challenge).lean();
    const me = String(req.user._id);
    const side = ch && (ch.from.players.some((p) => String(p) === me) ? 'from' : ch.to.players.some((p) => String(p) === me) ? 'to' : '');
    if (!ch || (!side && req.user.role !== 'admin')) return notFound(res) && null;
    return { paper, challenge: ch, side };
  }
  if (paper.status !== 'published' && req.user.role !== 'admin') return notFound(res) && null;
  return { paper, challenge: null, side: '' };
}

// ---- home screen -------------------------------------------------------------------------

router.get('/home', wrap(async (req, res) => {
  const user = req.user;
  const examList = exams.active();
  const now = new Date();
  const [live, mocks] = await Promise.all([
    Paper.find({ kind: 'live', status: 'published', endsAt: { $gte: new Date(now - 3 * 24 * 3600 * 1000) } }).sort({ startsAt: 1 }).limit(10).lean(),
    Paper.find({ kind: 'mock', status: 'published' }).sort({ publishedAt: -1 }).limit(200).lean(),
  ]);
  const mine = await papers.mineFor(user._id, [...live, ...mocks].map((p) => p._id));
  const cards = async (list) => Promise.all(list.map((p) => papers.card(p, user, mine[String(p._id)])));
  const counts = {};
  for (const m of mocks) counts[m.exam] = (counts[m.exam] || 0) + 1;
  res.json({
    exams: examList.map((e) => ({ key: e.key, name: e.name, mocks: counts[e.key] || 0 })),
    myExam: user.exam || '',
    filter: examFilter(user),
    // live now first, then upcoming, then recently finished (to see results)
    live: (await cards(live)).sort((a, b) => ['open', 'upcoming', 'closed'].indexOf(a.state) - ['open', 'upcoming', 'closed'].indexOf(b.state)),
    mocks: await cards(mocks),
    premium: premium.status(user),
  });
}));

// The exams chosen in the app's test filter: exam keys, or ['all'] / ['others'].
const NO_PREFERENCE = ['all', 'others'];
function examFilter(user) {
  const saved = (user.examFilter || []).filter((k) => NO_PREFERENCE.includes(k) || exams.byKey(k));
  if (saved.length) return saved;
  return user.exam && exams.byKey(user.exam) ? [user.exam] : ['all'];
}

// { exams: [...] } sets the test filter (several exams, or 'all' / 'others'); the student's own
// exam follows it (used for challenges), staying the same while it is still chosen.
// { exam: key } (Profile → My exam, and older app versions) sets the student's exam.
router.patch('/exam', wrap(async (req, res) => {
  const bad = () => res.status(400).json({ code: 'BAD_REQUEST', message: 'Unknown exam.' });
  if (Array.isArray(req.body?.exams)) {
    const keys = [...new Set(req.body.exams.map(String))].slice(0, 20);
    if (keys.some((k) => !NO_PREFERENCE.includes(k) && !exams.byKey(k))) return bad();
    const picked = keys.filter((k) => !NO_PREFERENCE.includes(k));
    const filter = picked.length ? picked : [keys.includes('others') ? 'others' : 'all'];
    req.user.examFilter = filter;
    if (picked.length && !picked.includes(req.user.exam)) req.user.exam = picked[0];
    await req.user.save();
    return res.json({ ok: true, exam: req.user.exam || '', filter });
  }
  const key = String(req.body?.exam || '');
  if (key && !exams.byKey(key)) return bad();
  req.user.exam = key;
  req.user.examFilter = key ? [key] : ['all'];
  await req.user.save();
  res.json({ ok: true, exam: key, filter: req.user.examFilter });
}));

// The user's own history of mock/live/challenge sittings.
router.get('/history', wrap(async (req, res) => {
  const rows = await PaperAttempt.find({ user: req.user._id, status: 'submitted' }).sort({ submittedAt: -1 }).limit(50).lean();
  const titles = new Map((await Paper.find({ _id: { $in: rows.map((r) => r.paper) } }).select('title kind').lean()).map((p) => [String(p._id), p]));
  res.json({
    history: rows.map((a) => ({ ...papers.attemptSummary(a), paper: String(a.paper), title: titles.get(String(a.paper))?.title || 'Test', kind: titles.get(String(a.paper))?.kind || a.kind })),
  });
}));

// ---- one paper ---------------------------------------------------------------------------

router.get('/:id', wrap(async (req, res) => {
  const found = await loadPaper(req, res, req.params.id);
  if (!found) return;
  const { paper, challenge } = found;
  const mine = (await papers.mineFor(req.user._id, [paper._id]))[String(paper._id)] || null;
  const c = await papers.card(paper, req.user, mine);
  res.json({
    paper: {
      ...c,
      challenge: challenge ? { id: String(challenge._id), status: challenge.status, endsAt: challenge.endsAt } : null,
      lockMessage: c.locked ? LOCK_MSG[paper.kind === 'live' ? 'live' : 'mocks'] : '',
      retake: paper.kind === 'mock',
    },
  });
}));

router.post('/:id/start', wrap(async (req, res) => {
  const found = await loadPaper(req, res, req.params.id);
  if (!found) return;
  const { paper, challenge, side } = found;
  if (papers.isLocked(paper, req.user)) return res.status(402).json({ code: 'PREMIUM', message: LOCK_MSG[paper.kind === 'live' ? 'live' : 'mocks'] });
  if (challenge) {
    if (challenge.status !== 'active') return res.status(409).json({ code: 'CLOSED', message: 'This challenge is not open.' });
    if (!side) return res.status(403).json({ code: 'FORBIDDEN', message: 'You are not playing in this challenge.' });
  }
  const attempt = await papers.start(req.user, paper, { challenge, side });
  if (attempt.n === 1 && Date.now() - attempt.startedAt.getTime() < 5000) {
    logActivity(req.user._id, 'test_start', { detail: `${paper.kind}: ${paper.title}` });
  }
  res.json({
    attempt: { ...papers.attemptSummary(attempt), answers: Object.fromEntries(attempt.answers || []), now: new Date() },
    markdown: bank.paperMarkdown(paper.questions, await bank.subjectNames()),
  });
}));

router.get('/:id/leaderboard', wrap(async (req, res) => {
  const found = await loadPaper(req, res, req.params.id);
  if (!found) return;
  const { paper } = found;
  if (paper.kind === 'live' && papers.state(paper) !== 'closed') {
    const sat = await PaperAttempt.countDocuments({ paper: paper._id, status: 'submitted', n: 1 });
    return res.json({ hidden: true, message: 'Ranks are published when the live test ends.', total: sat, list: [], mine: null });
  }
  res.json(await papers.leaderboard(paper._id, { me: req.user._id, limit: 100 }));
}));

// ---- one sitting ---------------------------------------------------------------------------

async function loadAttempt(req, res) {
  if (!mongoose.isValidObjectId(req.params.aid)) return notFound(res, 'Attempt') && null;
  const attempt = await PaperAttempt.findOne({ _id: req.params.aid, user: req.user._id });
  if (!attempt) return notFound(res, 'Attempt') && null;
  return attempt;
}

router.put('/attempts/:aid', wrap(async (req, res) => {
  const attempt = await loadAttempt(req, res);
  if (!attempt) return;
  const paper = await Paper.findById(attempt.paper).select('questions').lean();
  await papers.save(attempt, paper, req.body?.answers);
  res.json({ ok: true, deadline: attempt.deadline, now: new Date() });
}));

router.post('/attempts/:aid/submit', wrap(async (req, res) => {
  const attempt = await loadAttempt(req, res);
  if (!attempt) return;
  const done = await papers.submit(attempt, req.body?.answers);
  const paper = await Paper.findById(done.paper).select('title kind').lean();
  logActivity(req.user._id, 'test_submit', { detail: `${paper?.kind}: ${paper?.title} · ${done.correct}/${done.total} correct · ${done.marks} marks` });
  res.status(201).json({ attempt: papers.attemptSummary(done) });
}));

// Result of a sitting, with the answer review once it may be shown.
router.get('/attempts/:aid', wrap(async (req, res) => {
  const attempt = await loadAttempt(req, res);
  if (!attempt) return;
  if (attempt.status === 'in_progress' && Date.now() > attempt.deadline.getTime() + papers.GRACE_MS) await papers.submit(attempt, null, { auto: true });
  const fresh = await PaperAttempt.findById(attempt._id).lean();
  const paper = await Paper.findById(fresh.paper).lean();
  const challenge = paper.challenge ? await Challenge.findById(paper.challenge).lean() : null;
  const open = papers.reviewOpen(paper, fresh, challenge);
  const board = fresh.n === 1 && fresh.status === 'submitted' && paper.kind !== 'challenge' && (paper.kind !== 'live' || papers.state(paper) === 'closed')
    ? (await papers.leaderboard(paper._id, { me: req.user._id, limit: 0 })).mine
    : null;
  res.json({
    attempt: { ...papers.attemptSummary(fresh), answers: Object.fromEntries(Object.entries(fresh.answers || {})) },
    paper: await papers.card(paper, req.user),
    rank: board,
    review: open ? bank.paperMarkdown(paper.questions, await bank.subjectNames(), { full: true }) : null,
    qids: open ? paper.questions.map((q) => q.qid) : null,
    reviewNote: open
      ? ''
      : paper.kind === 'live'
        ? 'Answers and explanations open when the live test ends.'
        : paper.kind === 'challenge'
          ? 'Answers open when the challenge is over, so nobody can pass them on.'
          : '',
  });
}));

module.exports = router;
