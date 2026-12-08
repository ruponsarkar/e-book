// Team challenges: a team challenges a student or another team to sit the same paper.
// The paper is generated only when the challenge is accepted, so the challenger can't see it first.
const Challenge = require('../models/Challenge');
const { Paper, PaperAttempt } = require('../models/Paper');
const { Team } = require('../models/Team');
const User = require('../models/User');
const premium = require('./premium');
const exams = require('./exams');
const bank = require('./bank');
const { notify } = require('../models/Notification');

const ACTIVE = ['pending', 'active'];
const done = (status) => ['completed', 'declined', 'cancelled', 'expired'].includes(status);

function chat() {
  return require('./chat');
}

// Everyone on both sides, plus (while pending) the members of the challenged team.
async function audience(c) {
  const ids = new Set([...c.from.players, ...c.to.players].map(String));
  const teamIds = [c.from.team, c.to.team].filter(Boolean);
  for (const t of await Team.find({ _id: { $in: teamIds } }).select('members').lean()) for (const m of t.members) ids.add(String(m.user));
  if (c.to.user) ids.add(String(c.to.user));
  return [...ids];
}

function sideOf(c, userId, myTeams = []) {
  const id = String(userId);
  if (c.from.players.some((p) => String(p) === id)) return 'from';
  if (c.to.players.some((p) => String(p) === id)) return 'to';
  if (c.status === 'pending') {
    if (c.to.kind === 'user' && String(c.to.user) === id) return 'to';
    if (c.to.kind === 'team' && myTeams.includes(String(c.to.team))) return 'to';
    if (myTeams.includes(String(c.from.team))) return 'from';
  }
  return '';
}

async function challengeCard(c, user, { myTeams = null, players = false } = {}) {
  if (!myTeams) myTeams = (await Team.find({ 'members.user': user._id, disbanded: false }).select('_id').lean()).map((t) => String(t._id));
  const side = sideOf(c, user._id, myTeams);
  const teamIds = [c.from.team, c.to.team].filter(Boolean);
  const teamsById = new Map((await Team.find({ _id: { $in: teamIds } }).select('name color').lean()).map((t) => [String(t._id), t]));
  const names = await bank.subjectNames();
  const exam = exams.byKey(c.spec.exam);
  const mine = c.paper ? await PaperAttempt.findOne({ paper: c.paper, user: user._id }).select('status marks percent').lean() : null;
  const showScores = c.status === 'completed';
  const sideCard = (s) => ({
    kind: s.kind,
    id: String(s.team || s.user),
    name: s.kind === 'team' ? teamsById.get(String(s.team))?.name || s.name : s.name,
    color: s.kind === 'team' ? teamsById.get(String(s.team))?.color || '#1f3a5f' : null,
    players: s.players.length,
    sat: s.sat,
    score: showScores ? s.score : null,
    percent: showScores ? s.percent : null,
  });
  const iAmTarget = c.to.kind === 'user' ? String(c.to.user) === String(user._id) : myTeams.includes(String(c.to.team));
  const out = {
    id: String(c._id),
    status: c.status,
    from: sideCard(c.from),
    to: sideCard(c.to),
    message: c.message,
    spec: {
      mode: c.spec.mode,
      exam: c.spec.exam,
      examName: exam?.name || '',
      count: c.spec.count,
      minutes: c.spec.minutes,
      subjects: (c.spec.subjects || []).map((s) => ({ ...s, name: (names[s.book] || s.book).split(' / ')[0] })),
    },
    acceptBy: c.acceptBy,
    endsAt: c.endsAt,
    winner: c.winner,
    createdAt: c.createdAt,
    settledAt: c.settledAt,
    side,
    paper: c.paper ? String(c.paper) : null,
    my: mine ? { status: mine.status, marks: showScores || mine.status === 'submitted' ? mine.marks : null, percent: mine.status === 'submitted' ? mine.percent : null } : null,
    canAnswer: c.status === 'pending' && iAmTarget,
    canCancel: c.status === 'pending' && myTeams.includes(String(c.from.team)),
    canPlay: c.status === 'active' && (side === 'from' || side === 'to') && [...c.from.players, ...c.to.players].some((p) => String(p) === String(user._id)) && mine?.status !== 'submitted',
    result: c.status === 'completed' ? (c.winner === 'draw' ? 'draw' : c.winner === side ? 'won' : side ? 'lost' : '') : '',
  };
  if (players && c.status !== 'pending') {
    const all = [...c.from.players.map((p) => ['from', p]), ...c.to.players.map((p) => ['to', p])];
    const attempts = c.paper ? await PaperAttempt.find({ paper: c.paper, user: { $in: all.map((x) => x[1]) } }).lean() : [];
    const byUser = new Map(attempts.map((a) => [String(a.user), a]));
    const people = await require('./teams').people(all.map((x) => x[1]));
    out.players = all.map(([s, p]) => {
      const a = byUser.get(String(p));
      return {
        side: s,
        ...(people.get(String(p)) || { id: String(p), name: 'Former student' }),
        status: a ? a.status : 'not_started',
        marks: a?.status === 'submitted' && (showScores || String(p) === String(user._id)) ? a.marks : null,
        seconds: a?.status === 'submitted' && showScores ? a.seconds : null,
      };
    });
  }
  return out;
}

// ---- accept: build the paper -----------------------------------------------------------------

async function buildPaper(c) {
  const exam = exams.byKey(c.spec.exam);
  const questions = await bank.pick(
    c.spec.mode === 'subjects'
      ? { tags: exam?.tags || [], subjects: c.spec.subjects }
      : { tags: exam?.tags || [], count: c.spec.count }
  );
  if (questions.length < 5) throw new Error('Not enough questions for this paper. Choose other subjects.');
  return Paper.create({
    kind: 'challenge',
    title: `${c.from.name} vs ${c.to.name}`,
    exam: c.spec.exam,
    questions: questions.map(bank.snapshot),
    minutes: c.spec.minutes,
    negative: premium.get().negativeMark,
    status: 'published',
    challenge: c._id,
    spec: { mode: c.spec.mode, subjects: c.spec.subjects, count: c.spec.count },
    publishedAt: new Date(),
  });
}

async function accept(c, user) {
  const s = premium.get();
  const from = await Team.findOne({ _id: c.from.team, disbanded: false });
  if (!from) throw new Error('The challenging team no longer exists.');
  let toPlayers = [];
  if (c.to.kind === 'team') {
    const to = await Team.findOne({ _id: c.to.team, disbanded: false });
    if (!to) throw new Error('Your team no longer exists.');
    toPlayers = to.members.map((m) => m.user);
  } else toPlayers = [c.to.user];
  const fromPlayers = from.members.map((m) => m.user).filter((u) => !toPlayers.some((t) => String(t) === String(u)));
  // Claim it first, so two members accepting at once can't build two papers.
  const claimed = await Challenge.findOneAndUpdate(
    { _id: c._id, status: 'pending' },
    { $set: { status: 'active', acceptedAt: new Date(), acceptedBy: user._id, 'from.players': fromPlayers, 'to.players': toPlayers, endsAt: new Date(Date.now() + s.challengeHours * 3600 * 1000) } },
    { new: true }
  );
  if (!claimed) throw new Error('This challenge was already answered.');
  let paper;
  try {
    paper = await buildPaper(claimed);
  } catch (e) {
    await Challenge.updateOne({ _id: c._id }, { $set: { status: 'pending', acceptedAt: null, acceptedBy: null, endsAt: null } });
    throw e;
  }
  claimed.paper = paper._id;
  await claimed.save();

  const { displayName, postSystem } = chat();
  const hours = s.challengeHours;
  const text = `⚔️ ${claimed.from.name} vs ${claimed.to.name} is ON. ${paper.questions.length} questions · ${claimed.spec.minutes} min. Everyone in the team: sit the paper within ${hours} hours.`;
  for (const t of [claimed.from.team, claimed.to.team].filter(Boolean)) postSystem(`team:${t}`, text).catch(() => {});
  notify(
    [...fromPlayers, ...toPlayers].map(String).filter((id) => id !== String(user._id)),
    { title: `Challenge accepted: ${claimed.from.name} vs ${claimed.to.name}`, body: `${displayName(user)} accepted. Sit the paper within ${hours} hours.`, kind: 'challenge', link: { screen: 'Challenge', params: { id: String(claimed._id) } } }
  ).catch(() => {});
  return claimed;
}

// ---- settle: work out the winner ----------------------------------------------------------------

async function score(c) {
  const attempts = await PaperAttempt.find({ paper: c.paper, status: 'submitted', n: 1 }).lean();
  const sides = {};
  for (const key of ['from', 'to']) {
    const players = new Set(c[key].players.map(String));
    const mine = attempts.filter((a) => players.has(String(a.user)));
    const avg = (f) => (mine.length ? Math.round((mine.reduce((s, a) => s + f(a), 0) / mine.length) * 100) / 100 : null);
    sides[key] = { sat: mine.length, score: avg((a) => a.marks), percent: avg((a) => a.percent), seconds: avg((a) => a.seconds) };
  }
  const f = sides.from;
  const t = sides.to;
  let winner = 'draw';
  if (!f.sat && !t.sat) winner = '';
  else if (!t.sat) winner = 'from';
  else if (!f.sat) winner = 'to';
  else if (f.score !== t.score) winner = f.score > t.score ? 'from' : 'to';
  else if (f.sat !== t.sat) winner = f.sat > t.sat ? 'from' : 'to';
  else if (f.seconds !== t.seconds) winner = f.seconds < t.seconds ? 'from' : 'to';
  return { sides, winner };
}

async function settle(c, { force = false } = {}) {
  if (c.status !== 'active' || !c.paper) return null;
  const players = [...c.from.players, ...c.to.players];
  const submitted = await PaperAttempt.countDocuments({ paper: c.paper, user: { $in: players }, status: 'submitted' });
  const open = await PaperAttempt.countDocuments({ paper: c.paper, status: 'in_progress' });
  const timeUp = c.endsAt && Date.now() > new Date(c.endsAt).getTime() + 90 * 1000;
  if (!force && !(submitted >= players.length || (timeUp && !open))) return null;

  const { sides, winner } = await score(c);
  const status = winner ? 'completed' : 'expired';
  const updated = await Challenge.findOneAndUpdate(
    { _id: c._id, status: 'active' },
    {
      $set: {
        status,
        winner,
        settledAt: new Date(),
        'from.score': sides.from.score,
        'from.percent': sides.from.percent,
        'from.sat': sides.from.sat,
        'from.seconds': sides.from.seconds,
        'to.score': sides.to.score,
        'to.percent': sides.to.percent,
        'to.sat': sides.to.sat,
        'to.seconds': sides.to.seconds,
      },
    },
    { new: true }
  );
  if (!updated) return null;

  if (status === 'completed') {
    const bump = async (side, result) => {
      if (updated[side].kind !== 'team') return;
      const inc = { 'stats.played': 1, [`stats.${result}`]: 1, 'stats.points': result === 'won' ? 3 : result === 'drawn' ? 1 : 0 };
      await Team.updateOne({ _id: updated[side].team }, { $inc: inc });
    };
    await bump('from', winner === 'draw' ? 'drawn' : winner === 'from' ? 'won' : 'lost');
    await bump('to', winner === 'draw' ? 'drawn' : winner === 'to' ? 'won' : 'lost');
  }

  const f = updated.from;
  const t = updated.to;
  const line =
    status === 'expired'
      ? `Nobody sat the paper for ${f.name} vs ${t.name}. The challenge has expired.`
      : winner === 'draw'
        ? `🤝 ${f.name} vs ${t.name} ended in a draw (${f.score} – ${t.score}).`
        : `🏆 ${winner === 'from' ? f.name : t.name} won ${f.name} vs ${t.name} · ${f.score} – ${t.score} (average marks).`;
  const { postSystem } = chat();
  for (const team of [f.team, t.team].filter(Boolean)) postSystem(`team:${team}`, line).catch(() => {});
  notify((await audience(updated)), { title: 'Challenge result', body: line, kind: 'challenge', link: { screen: 'Challenge', params: { id: String(updated._id) } } }).catch(() => {});
  return updated;
}

async function maybeSettle(challengeId) {
  const c = await Challenge.findById(challengeId);
  if (c) await settle(c);
}

// Every minute: expire unanswered challenges and settle finished ones.
async function sweep() {
  const now = new Date();
  const stale = await Challenge.find({ status: 'pending', acceptBy: { $lt: now } }).limit(100);
  for (const c of stale) {
    const r = await Challenge.updateOne({ _id: c._id, status: 'pending' }, { $set: { status: 'expired', settledAt: now } });
    if (r.modifiedCount) {
      const team = await Team.findById(c.from.team).select('members').lean();
      notify(team ? team.members.map((m) => String(m.user)) : [], {
        title: 'Challenge not accepted',
        body: `${c.to.name} did not answer your challenge in time.`,
        kind: 'challenge',
        link: { screen: 'Challenge', params: { id: String(c._id) } },
      }).catch(() => {});
    }
  }
  const due = await Challenge.find({ status: 'active', endsAt: { $lt: new Date(Date.now() - 90 * 1000) } }).limit(100);
  for (const c of due) await settle(c).catch((e) => console.error('challenge settle:', e.message));
}

module.exports = { ACTIVE, done, challengeCard, accept, settle, maybeSettle, sweep, audience, sideOf, buildPaper };
