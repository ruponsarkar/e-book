// Sitting a paper (mock test, live test or challenge): starting, saving answers, submitting,
// marking and ranking. The server keeps the clock. A sitting still open after its deadline is
// submitted automatically with the answers saved so far (see sweep()).
const mongoose = require('mongoose');
const { Paper, PaperAttempt } = require('../models/Paper');
const User = require('../models/User');
const premium = require('./premium');
const bank = require('./bank');
const exams = require('./exams');

const GRACE_MS = 60 * 1000; // network delay allowed after the deadline

// ---- what a paper looks like to the app ------------------------------------------------

function state(paper, now = Date.now()) {
  if (paper.kind !== 'live') return 'open';
  if (paper.startsAt && now < new Date(paper.startsAt).getTime()) return 'upcoming';
  if (paper.endsAt && now > new Date(paper.endsAt).getTime()) return 'closed';
  return 'open';
}

const featureOf = (paper) => (paper.kind === 'live' ? 'live' : 'mocks');
// Locked for this user? (challenge papers are checked through the challenge itself)
const isLocked = (paper, user) => paper.kind !== 'challenge' && !paper.free && !premium.can(user, featureOf(paper));

// When can the student see the answers and explanations?
//   mock: after they submit · live: after the test closes · challenge: once the challenge is over
function reviewOpen(paper, attempt, challenge) {
  if (!attempt || attempt.status !== 'submitted') return false;
  if (paper.kind === 'live') return state(paper) === 'closed';
  if (paper.kind === 'challenge') return ['completed', 'expired', 'cancelled'].includes(challenge?.status);
  return true;
}

function subjectsOf(paper, names) {
  const counts = {};
  for (const q of paper.questions) counts[q.book] = (counts[q.book] || 0) + 1;
  return Object.entries(counts).map(([book, count]) => ({ book, name: (names[book] || book).split(' / ')[0], count }));
}

async function card(paper, user, mine = null) {
  const names = await bank.subjectNames();
  const exam = exams.byKey(paper.exam);
  return {
    id: String(paper._id),
    kind: paper.kind,
    title: paper.title,
    description: paper.description,
    exam: paper.exam,
    examName: exam?.name || '',
    audience: exam ? paper.audience || 'exam' : 'all',
    count: paper.questions.length,
    minutes: paper.minutes,
    negative: paper.negative,
    free: Boolean(paper.free),
    locked: isLocked(paper, user),
    state: state(paper),
    startsAt: paper.startsAt,
    endsAt: paper.endsAt,
    subjects: subjectsOf(paper, names),
    publishedAt: paper.publishedAt,
    mine: mine || null,
  };
}

const attemptSummary = (a) =>
  a && {
    id: String(a._id),
    n: a.n,
    status: a.status,
    startedAt: a.startedAt,
    deadline: a.deadline,
    submittedAt: a.submittedAt,
    total: a.total,
    correct: a.correct,
    wrong: a.wrong,
    skipped: a.skipped,
    marks: a.marks,
    percent: a.percent,
    seconds: a.seconds,
    auto: a.auto,
  };

// The user's sittings of these papers: { paperId: { inProgress, best, attempts, first } }
async function mineFor(userId, paperIds) {
  const rows = await PaperAttempt.find({ user: userId, paper: { $in: paperIds } }).sort({ n: 1 }).lean();
  const out = {};
  for (const a of rows) {
    const m = (out[String(a.paper)] ||= { attempts: 0, best: null, inProgress: null, first: null });
    if (a.status === 'in_progress') m.inProgress = attemptSummary(a);
    else {
      m.attempts++;
      m.best = m.best == null ? a.marks : Math.max(m.best, a.marks);
      if (a.n === 1) m.first = attemptSummary(a);
    }
  }
  return out;
}

// ---- sitting ---------------------------------------------------------------------------

class PaperError extends Error {
  constructor(message, code = 'BAD_REQUEST', status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

async function start(user, paper, { challenge = null, side = '' } = {}) {
  const now = Date.now();
  let open = await PaperAttempt.findOne({ paper: paper._id, user: user._id, status: 'in_progress' });
  if (open && now > open.deadline.getTime() + GRACE_MS) {
    await submit(open, null, { auto: true });
    open = null;
  }
  if (open) return open;

  const done = await PaperAttempt.countDocuments({ paper: paper._id, user: user._id });
  if (paper.kind !== 'mock' && done > 0) throw new PaperError('You have already taken this test.', 'ALREADY_TAKEN', 409);
  let deadline = now + paper.minutes * 60 * 1000;
  if (paper.kind === 'live') {
    const st = state(paper, now);
    if (st === 'upcoming') throw new PaperError('This live test has not started yet.', 'NOT_STARTED', 409);
    if (st === 'closed') throw new PaperError('This live test is over.', 'CLOSED', 409);
    if (paper.endsAt) deadline = Math.min(deadline, new Date(paper.endsAt).getTime());
  }
  if (challenge?.endsAt) deadline = Math.min(deadline, new Date(challenge.endsAt).getTime());
  try {
    return await PaperAttempt.create({
      paper: paper._id,
      user: user._id,
      kind: paper.kind,
      challenge: challenge?._id || null,
      side,
      n: done + 1,
      startedAt: new Date(now),
      deadline: new Date(deadline),
    });
  } catch (e) {
    if (e.code === 11000) return PaperAttempt.findOne({ paper: paper._id, user: user._id, status: 'in_progress' }); // double tap
    throw e;
  }
}

function cleanAnswers(raw, count) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [k, v] of Object.entries(raw)) {
    const n = Number(k);
    if (Number.isInteger(n) && n >= 1 && n <= count && typeof v === 'string' && /^[A-E]$/.test(v)) out[String(n)] = v;
  }
  return out;
}

async function save(attempt, paper, raw) {
  if (attempt.status !== 'in_progress') throw new PaperError('This test has already been submitted.', 'SUBMITTED', 409);
  if (Date.now() > attempt.deadline.getTime() + GRACE_MS) {
    await submit(attempt, null, { auto: true });
    throw new PaperError('Time is up. Your saved answers were submitted.', 'TIME_UP', 409);
  }
  attempt.answers = cleanAnswers(raw, paper.questions.length);
  await attempt.save();
  return attempt;
}

// answers = null → use the answers saved so far (time ran out, or the app closed).
async function submit(attempt, raw, { auto = false } = {}) {
  if (attempt.status === 'submitted') return attempt;
  const paper = await Paper.findById(attempt.paper).lean();
  const late = Date.now() > attempt.deadline.getTime() + GRACE_MS;
  const answers = raw && !late ? cleanAnswers(raw, paper.questions.length) : Object.fromEntries(attempt.answers || []);
  const result = bank.grade(paper.questions, answers, paper.negative);
  const end = Math.min(Date.now(), attempt.deadline.getTime());
  const updated = await PaperAttempt.findOneAndUpdate(
    { _id: attempt._id, status: 'in_progress' },
    {
      $set: {
        status: 'submitted',
        answers,
        ...result,
        submittedAt: new Date(),
        seconds: Math.max(1, Math.round((end - attempt.startedAt.getTime()) / 1000)),
        auto: auto || late,
      },
    },
    { new: true }
  );
  const final = updated || (await PaperAttempt.findById(attempt._id));
  if (final.challenge) require('./challenges').maybeSettle(final.challenge).catch((e) => console.error('settle:', e.message));
  return final;
}

// ---- ranks -----------------------------------------------------------------------------

// First sittings only, best marks first, then the faster.
async function leaderboard(paperId, { limit = 50, me = null } = {}) {
  const filter = { paper: new mongoose.Types.ObjectId(String(paperId)), status: 'submitted', n: 1 };
  const rows = await PaperAttempt.find(filter).sort({ marks: -1, seconds: 1, submittedAt: 1 }).limit(limit).select('user marks percent correct wrong seconds').lean();
  const users = await User.find({ _id: { $in: rows.map((r) => r.user) } }).select('name avatar role').lean();
  const byId = new Map(users.map((u) => [String(u._id), u]));
  const { displayName } = require('./chat');
  const total = await PaperAttempt.countDocuments(filter);
  const list = rows.map((r, i) => {
    const u = byId.get(String(r.user));
    return {
      rank: i + 1,
      user: String(r.user),
      name: u ? displayName(u) : 'Former student',
      avatar: u?.avatar ? `/avatars/${u.avatar}` : null,
      marks: r.marks,
      percent: r.percent,
      correct: r.correct,
      wrong: r.wrong,
      seconds: r.seconds,
    };
  });
  let mine = null;
  if (me) {
    const a = await PaperAttempt.findOne({ ...filter, user: me }).lean();
    if (a) {
      const ahead = await PaperAttempt.countDocuments({
        ...filter,
        $or: [{ marks: { $gt: a.marks } }, { marks: a.marks, seconds: { $lt: a.seconds } }],
      });
      mine = { rank: ahead + 1, marks: a.marks, percent: a.percent, seconds: a.seconds };
    }
  }
  return { total, list, mine };
}

// ---- background work -------------------------------------------------------------------

// Submits sittings whose time ran out (the app was closed or lost connection).
async function sweep() {
  const stale = await PaperAttempt.find({ status: 'in_progress', deadline: { $lt: new Date(Date.now() - GRACE_MS) } }).limit(200);
  for (const a of stale) await submit(a, null, { auto: true }).catch((e) => console.error('auto-submit:', e.message));
}

module.exports = { state, isLocked, reviewOpen, card, mineFor, attemptSummary, start, save, submit, leaderboard, sweep, cleanAnswers, PaperError, GRACE_MS };
