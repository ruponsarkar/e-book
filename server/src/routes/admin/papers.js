// Admin: exams, the question bank, mock tests and live tests.
const mongoose = require('mongoose');
const { Paper, PaperAttempt } = require('../../models/Paper');
const User = require('../../models/User');
const bank = require('../../lib/bank');
const exams = require('../../lib/exams');
const papers = require('../../lib/papers');
const premium = require('../../lib/premium');
const { notify } = require('../../models/Notification');

const bad = (res, message, status = 400) => res.status(status).json({ code: 'BAD_REQUEST', message });
const LEVELS = ['Easy', 'Moderate', 'Hard'];

async function summary(p, stats) {
  const exam = exams.byKey(p.exam);
  const st = stats.get(String(p._id)) || {};
  return {
    id: String(p._id),
    kind: p.kind,
    title: p.title,
    description: p.description,
    exam: p.exam,
    examName: exam?.name || '',
    audience: exam ? p.audience || 'exam' : 'all',
    count: p.questions.length,
    minutes: p.minutes,
    negative: p.negative,
    free: p.free,
    status: p.status,
    state: papers.state(p),
    startsAt: p.startsAt,
    endsAt: p.endsAt,
    publishedAt: p.publishedAt,
    createdAt: p.createdAt,
    attempts: st.n || 0,
    students: st.users?.length || 0,
    average: st.avg == null ? null : Math.round(st.avg * 10) / 10,
    best: st.best ?? null,
  };
}

async function statsFor(ids) {
  const rows = await PaperAttempt.aggregate([
    { $match: { paper: { $in: ids }, status: 'submitted' } },
    { $group: { _id: '$paper', n: { $sum: 1 }, users: { $addToSet: '$user' }, avg: { $avg: '$marks' }, best: { $max: '$marks' } } },
  ]);
  return new Map(rows.map((r) => [String(r._id), r]));
}

function cleanSpec(b) {
  const exam = exams.byKey(String(b.exam || ''));
  const levels = Array.isArray(b.levels) ? b.levels.filter((l) => LEVELS.includes(l)) : [];
  if (b.mode === 'subjects') {
    const subjects = (Array.isArray(b.subjects) ? b.subjects : []).map((s) => ({ book: String(s.book || ''), count: Math.round(Number(s.count) || 0) })).filter((s) => s.book && s.count > 0);
    if (!subjects.length) return { error: 'Choose at least one subject and how many questions from it.' };
    return { exam, spec: { mode: 'subjects', subjects, count: subjects.reduce((n, s) => n + s.count, 0), levels } };
  }
  const count = Math.round(Number(b.count) || 0);
  if (count < 5 || count > 200) return { error: 'Use between 5 and 200 questions.' };
  return { exam, spec: { mode: 'auto', subjects: [], count, levels } };
}

async function generate(exam, spec, exclude = []) {
  return bank.pick({ tags: exam?.tags || [], subjects: spec.mode === 'subjects' ? spec.subjects : null, count: spec.count, levels: spec.levels, exclude });
}

function meta(p, b) {
  if ('title' in b) {
    p.title = String(b.title || '').trim().slice(0, 120);
    if (!p.title) return 'Give the test a title.';
  }
  if ('description' in b) p.description = String(b.description || '').trim().slice(0, 500);
  if ('minutes' in b) {
    const m = Math.round(Number(b.minutes));
    if (!(m >= 5 && m <= 300)) return 'Time must be between 5 and 300 minutes.';
    p.minutes = m;
  }
  if ('negative' in b) {
    const n = Number(b.negative);
    if (!(n >= 0 && n <= 1)) return 'Negative marking must be between 0 and 1.';
    p.negative = n;
  }
  if ('free' in b) p.free = Boolean(b.free);
  if ('exam' in b) p.exam = exams.byKey(b.exam) ? b.exam : '';
  if ('audience' in b) p.audience = ['exam', 'all', 'only'].includes(b.audience) ? b.audience : 'exam';
  if (!p.exam) p.audience = 'all';
  if (p.kind === 'live') {
    if ('startsAt' in b) p.startsAt = b.startsAt ? new Date(b.startsAt) : null;
    if ('endsAt' in b) p.endsAt = b.endsAt ? new Date(b.endsAt) : null;
    if (!p.startsAt || Number.isNaN(p.startsAt.getTime())) return 'Set when the live test starts.';
    if (!p.endsAt || Number.isNaN(p.endsAt.getTime()) || p.endsAt <= p.startsAt) p.endsAt = new Date(p.startsAt.getTime() + p.minutes * 60 * 1000);
    if (p.endsAt.getTime() - p.startsAt.getTime() < p.minutes * 60 * 1000) return 'The live window must be at least as long as the test.';
  }
  return '';
}

async function detail(p) {
  const names = await bank.subjectNames();
  const [st] = [await statsFor([p._id])];
  return {
    ...(await summary(p, st)),
    spec: p.spec,
    questions: p.questions.map((q, i) => ({ n: i + 1, qid: q.qid, book: q.book, subject: (names[q.book] || q.book).split(' / ')[0], topic: q.topic, level: q.level, answer: q.answer, q: q.q })),
  };
}

const locked = async (p) => (await PaperAttempt.exists({ paper: p._id })) && 'Students have already taken this test, so its questions can no longer change.';

module.exports = (router) => {
  // ---- exams -------------------------------------------------------------------------
  router.get('/exams', async (req, res) => {
    const { questions } = await bank.get();
    const tagCounts = {};
    for (const q of questions) for (const t of q.exams) tagCounts[t] = (tagCounts[t] || 0) + 1;
    // How much depends on each exam (shown before removing one).
    const [students, made] = await Promise.all([
      User.aggregate([{ $match: { role: 'student', exam: { $ne: '' } } }, { $group: { _id: '$exam', n: { $sum: 1 } } }]),
      Paper.aggregate([{ $match: { kind: { $in: ['mock', 'live'] }, exam: { $ne: '' } } }, { $group: { _id: '$exam', n: { $sum: 1 } } }]),
    ]);
    const count = (rows) => new Map(rows.map((r) => [r._id, r.n]));
    const [byStudents, byPapers] = [count(students), count(made)];
    const list = exams.all().map((e) => ({
      ...e,
      available: questions.filter((q) => q.exams.some((t) => e.tags.includes(t))).length,
      students: byStudents.get(e.key) || 0,
      papers: byPapers.get(e.key) || 0,
    }));
    res.json({ exams: list, tags: Object.entries(tagCounts).sort((a, b) => b[1] - a[1]).map(([tag, count]) => ({ tag, count })) });
  });

  router.put('/exams', async (req, res) => {
    const list = Array.isArray(req.body?.exams) ? req.body.exams : null;
    if (!list || !list.length) return bad(res, 'Keep at least one exam.');
    const keys = new Set();
    const clean = [];
    for (const e of list.slice(0, 30)) {
      const name = String(e.name || '').trim().slice(0, 60);
      let key = String(e.key || name).toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 20);
      if (!name || !key) return bad(res, 'Every exam needs a name.');
      while (keys.has(key)) key += '2';
      keys.add(key);
      const tags = (Array.isArray(e.tags) ? e.tags : String(e.tags || '').split(','))
        .map((t) => String(t).trim().toUpperCase())
        .filter(Boolean)
        .slice(0, 20);
      if (!tags.length) return bad(res, `Give "${name}" at least one question tag.`);
      clean.push({ key, name, tags, questions: Math.min(200, Math.max(5, Math.round(Number(e.questions) || 50))), minutes: Math.min(300, Math.max(5, Math.round(Number(e.minutes) || 60))), active: e.active !== false });
    }
    await exams.save(clean);
    res.json({ exams: exams.all() });
  });

  // ---- question bank -----------------------------------------------------------------------
  router.get('/bank', async (req, res) => {
    const b = await bank.rebuild(); // fresh numbers
    const levels = {};
    for (const q of b.questions) levels[q.level] = (levels[q.level] || 0) + 1;
    res.json({ total: b.questions.length, levels, subjects: Object.values(b.subjects).sort((x, y) => y.count - x.count), builtAt: b.builtAt });
  });

  router.get('/bank/availability', async (req, res) => {
    const exam = exams.byKey(String(req.query.exam || ''));
    res.json({ subjects: await bank.availability(exam?.tags || []) });
  });

  router.get('/bank/questions/:qid', async (req, res) => {
    const q = (await bank.get()).byId.get(req.params.qid);
    if (!q) return bad(res, 'No question with that ID.', 404);
    res.json({ question: { qid: q.id, book: q.book, topic: q.topic, level: q.level, exams: q.exams, answer: q.answer, q: q.q } });
  });

  // ---- papers --------------------------------------------------------------------------------
  router.get('/papers', async (req, res) => {
    const filter = { kind: { $in: ['mock', 'live'] } };
    if (['mock', 'live', 'challenge'].includes(req.query.kind)) filter.kind = req.query.kind;
    if (['draft', 'published', 'archived'].includes(req.query.status)) filter.status = req.query.status;
    const rows = await Paper.find(filter).sort({ createdAt: -1 }).limit(300).select('-questions.full -questions.q').lean();
    const stats = await statsFor(rows.map((r) => r._id));
    res.json({ papers: await Promise.all(rows.map((p) => summary(p, stats))) });
  });

  router.post('/papers', async (req, res) => {
    const b = req.body || {};
    const kind = b.kind === 'live' ? 'live' : 'mock';
    const { exam, spec, error } = cleanSpec(b);
    if (error) return bad(res, error);
    const p = new Paper({ kind, title: 'Untitled', minutes: 30, negative: premium.get().negativeMark, createdBy: req.user._id, spec, exam: exam?.key || '' });
    const err = meta(p, { minutes: exam?.minutes || 30, ...b });
    if (err) return bad(res, err);
    const questions = await generate(exam, spec);
    if (questions.length < 5) return bad(res, 'Not enough questions match. Choose other subjects or another exam.');
    p.questions = questions.map(bank.snapshot);
    await p.save();
    res.status(201).json({ paper: await detail(p) });
  });

  async function load(req, res) {
    if (!mongoose.isValidObjectId(req.params.id)) return bad(res, 'Test not found.', 404) && null;
    const p = await Paper.findById(req.params.id);
    if (!p) return bad(res, 'Test not found.', 404) && null;
    return p;
  }

  router.get('/papers/:id', async (req, res) => {
    const p = await load(req, res);
    if (p) res.json({ paper: await detail(p) });
  });

  router.patch('/papers/:id', async (req, res) => {
    const p = await load(req, res);
    if (!p) return;
    const b = req.body || {};
    const err = meta(p, b);
    if (err) return bad(res, err);
    let announce = false;
    if (['draft', 'published', 'archived'].includes(b.status) && b.status !== p.status) {
      if (b.status === 'published') {
        if (p.questions.length < 5) return bad(res, 'Add at least 5 questions before publishing.');
        if (p.kind === 'live' && p.endsAt < new Date()) return bad(res, 'This live test window is already over. Change the time first.');
        if (!p.publishedAt) announce = b.notify !== false;
        p.publishedAt = p.publishedAt || new Date();
      }
      p.status = b.status;
    }
    await p.save();
    if (announce) {
      const ids = (await User.find({ role: 'student', disabled: false }).select('_id').lean()).map((u) => String(u._id));
      const exam = exams.byKey(p.exam);
      const when = p.startsAt ? new Date(p.startsAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '';
      notify(ids, {
        title: p.kind === 'live' ? `🔴 Live test: ${p.title}` : `New mock test: ${p.title}`,
        body: p.kind === 'live' ? `Starts ${when}. ${p.questions.length} questions · ${p.minutes} min. Be on time!` : `${p.questions.length} questions · ${p.minutes} min${exam ? ` · ${exam.name}` : ''}.`,
        kind: p.kind === 'live' ? 'live' : 'message',
        link: { screen: 'Paper', params: { id: String(p._id) } },
      }).catch(() => {});
    }
    res.json({ paper: await detail(p) });
  });

  // New random questions with the same settings (before anyone has taken it).
  router.post('/papers/:id/regenerate', async (req, res) => {
    const p = await load(req, res);
    if (!p) return;
    const lockedMsg = await locked(p);
    if (lockedMsg) return bad(res, lockedMsg, 409);
    const { exam, spec, error } = cleanSpec({ exam: p.exam, ...(p.spec?.toObject?.() || p.spec || {}), ...(req.body || {}) });
    if (error) return bad(res, error);
    const questions = await generate(exam, spec);
    if (questions.length < 5) return bad(res, 'Not enough questions match.');
    p.questions = questions.map(bank.snapshot);
    p.spec = spec;
    await p.save();
    res.json({ paper: await detail(p) });
  });

  // Swap one question for another from the same subject (and level when possible).
  router.post('/papers/:id/questions/:n/replace', async (req, res) => {
    const p = await load(req, res);
    if (!p) return;
    const lockedMsg = await locked(p);
    if (lockedMsg) return bad(res, lockedMsg, 409);
    const i = Number(req.params.n) - 1;
    const old = p.questions[i];
    if (!old) return bad(res, 'Question not found.', 404);
    const exam = exams.byKey(p.exam);
    const used = p.questions.map((q) => q.qid);
    let [next] = await bank.pick({ tags: exam?.tags || [], subjects: [{ book: old.book, count: 1 }], levels: [old.level], exclude: used });
    if (!next) [next] = await bank.pick({ tags: exam?.tags || [], subjects: [{ book: old.book, count: 1 }], exclude: used });
    if (!next) return bad(res, 'No other question is available from this subject.');
    p.questions.set(i, bank.snapshot(next));
    await p.save();
    res.json({ paper: await detail(p) });
  });

  router.delete('/papers/:id/questions/:n', async (req, res) => {
    const p = await load(req, res);
    if (!p) return;
    const lockedMsg = await locked(p);
    if (lockedMsg) return bad(res, lockedMsg, 409);
    const i = Number(req.params.n) - 1;
    if (!p.questions[i]) return bad(res, 'Question not found.', 404);
    p.questions.splice(i, 1);
    await p.save();
    res.json({ paper: await detail(p) });
  });

  // Add a question by its ID (as printed under it in the book, e.g. B10-C01-0002).
  router.post('/papers/:id/questions', async (req, res) => {
    const p = await load(req, res);
    if (!p) return;
    const lockedMsg = await locked(p);
    if (lockedMsg) return bad(res, lockedMsg, 409);
    const qid = String(req.body?.qid || '').trim().toUpperCase();
    const q = (await bank.get()).byId.get(qid);
    if (!q) return bad(res, 'No question with that ID.', 404);
    if (p.questions.some((x) => x.qid === qid)) return bad(res, 'That question is already in the test.');
    // Keep subjects together: insert after the last question of the same subject.
    let at = p.questions.length;
    p.questions.forEach((x, i) => {
      if (x.book === q.book) at = i + 1;
    });
    p.questions.splice(at, 0, bank.snapshot(q));
    await p.save();
    res.json({ paper: await detail(p) });
  });

  router.delete('/papers/:id', async (req, res) => {
    const p = await load(req, res);
    if (!p) return;
    if (await PaperAttempt.exists({ paper: p._id })) {
      p.status = 'archived';
      await p.save();
      return res.json({ ok: true, archived: true });
    }
    await p.deleteOne();
    res.json({ ok: true });
  });

  // Ranks and every sitting.
  router.get('/papers/:id/results', async (req, res) => {
    const p = await load(req, res);
    if (!p) return;
    const board = await papers.leaderboard(p._id, { limit: 500 });
    const rows = await PaperAttempt.find({ paper: p._id }).sort({ createdAt: -1 }).limit(1000).lean();
    const users = await User.find({ _id: { $in: rows.map((r) => r.user) } }).select('name email').lean();
    const byId = new Map(users.map((u) => [String(u._id), u]));
    // How many got each question right (first sittings), to spot too-hard or faulty questions.
    const firsts = rows.filter((r) => r.status === 'submitted' && r.n === 1);
    const perQuestion = p.questions.map((q, i) => {
      let right = 0;
      let answered = 0;
      for (const a of firsts) {
        const pick = a.answers?.[String(i + 1)];
        if (pick) {
          answered++;
          if (pick === q.answer) right++;
        }
      }
      return { n: i + 1, qid: q.qid, answered, right };
    });
    res.json({
      leaderboard: board.list.map((r) => ({ ...r, email: byId.get(r.user)?.email || '' })),
      attempts: rows.map((a) => ({ ...papers.attemptSummary(a), user: String(a.user), name: byId.get(String(a.user))?.name || '', email: byId.get(String(a.user))?.email || '' })),
      perQuestion,
      sat: firsts.length,
    });
  });
};
