// Teams: create, invite (like a friend request), ask to join, accept/decline, leave, captaincy.
const express = require('express');
const mongoose = require('mongoose');
const { Team, TeamRequest } = require('../models/Team');
const Challenge = require('../models/Challenge');
const { PaperAttempt } = require('../models/Paper');
const User = require('../models/User');
const { requireAuth } = require('../middleware/auth');
const premium = require('../lib/premium');
const exams = require('../lib/exams');
const teams = require('../lib/teams');
const { notify } = require('../models/Notification');
const { joinTeamRoom, leaveTeamRoom, postSystem, displayName } = require('../lib/chat');
const { challengeCard } = require('../lib/challenges');

const router = express.Router();
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
router.use(requireAuth);
router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store, private');
  next();
});

const bad = (res, message, status = 400, code = 'BAD_REQUEST') => res.status(status).json({ code, message });
const needPremium = (res) => bad(res, 'Teams are part of Premium. Upgrade to create or join a team.', 402, 'PREMIUM');
const clip = (s, n) => String(s || '').trim().slice(0, n);

async function loadTeam(req, res, id = req.params.id) {
  if (!mongoose.isValidObjectId(id)) return bad(res, 'Team not found.', 404, 'NOT_FOUND') && null;
  const team = await Team.findOne({ _id: id, disbanded: false });
  if (!team) return bad(res, 'Team not found.', 404, 'NOT_FOUND') && null;
  return team;
}

const myTeamCount = (userId) => Team.countDocuments({ 'members.user': userId, disbanded: false });

async function requestCard(r, people, teamsById) {
  const t = teamsById.get(String(r.team));
  return {
    id: String(r._id),
    kind: r.kind,
    status: r.status,
    message: r.message,
    createdAt: r.createdAt,
    team: t ? { id: String(t._id), name: t.name, color: t.color, size: t.members.length, motto: t.motto } : null,
    user: people.get(String(r.user)) || null,
    by: people.get(String(r.by)) || null,
  };
}

// ---- my teams and requests -------------------------------------------------------------------

router.get('/', wrap(async (req, res) => {
  const me = req.user._id;
  const mine = await Team.find({ 'members.user': me, disbanded: false }).sort({ updatedAt: -1 }).lean();
  const captainOf = mine.filter((t) => teams.isCaptain(t, me)).map((t) => t._id);
  const reqs = await TeamRequest.find({
    status: 'pending',
    $or: [{ user: me }, { team: { $in: captainOf }, kind: 'join' }, { team: { $in: captainOf }, kind: 'invite' }],
  })
    .sort({ createdAt: -1 })
    .limit(100)
    .lean();
  const teamsById = new Map((await Team.find({ _id: { $in: reqs.map((r) => r.team) } }).lean()).map((t) => [String(t._id), t]));
  const people = await teams.people(reqs.flatMap((r) => [r.user, r.by]));
  const cards = await Promise.all(reqs.map((r) => requestCard(r, people, teamsById)));
  const s = premium.get();
  res.json({
    teams: await Promise.all(mine.map((t) => teams.card(t, { me }))),
    // invites I received · join requests to my teams · invites my teams sent · my join requests
    received: cards.filter((c, i) => reqs[i].kind === 'invite' && String(reqs[i].user) === String(me)),
    toApprove: cards.filter((c, i) => reqs[i].kind === 'join' && captainOf.some((id) => String(id) === String(reqs[i].team))),
    sent: cards.filter((c, i) => (reqs[i].kind === 'join' && String(reqs[i].user) === String(me)) || (reqs[i].kind === 'invite' && captainOf.some((id) => String(id) === String(reqs[i].team)))),
    limits: { maxMembers: s.maxTeamMembers, maxTeams: s.maxTeamsPerUser },
    locked: !premium.can(req.user, 'teams'),
    colors: teams.COLORS,
  });
}));

// Open teams by name (to ask to join).
router.get('/search', wrap(async (req, res) => {
  const q = clip(req.query.q, 40);
  const filter = { disbanded: false, open: true };
  if (q) filter.nameKey = { $regex: q.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&') };
  const rows = await Team.find(filter).sort({ 'stats.points': -1, updatedAt: -1 }).limit(30).lean();
  const pending = new Set((await TeamRequest.find({ user: req.user._id, status: 'pending', team: { $in: rows.map((t) => t._id) } }).lean()).map((r) => String(r.team)));
  res.json({
    teams: await Promise.all(
      rows.map(async (t) => ({ ...(await teams.card(t, { me: req.user._id })), requested: pending.has(String(t._id)), full: t.members.length >= premium.get().maxTeamMembers }))
    ),
  });
}));

router.get('/leaderboard', wrap(async (req, res) => {
  const rows = await Team.find({ disbanded: false, 'stats.played': { $gt: 0 } }).sort({ 'stats.points': -1, 'stats.won': -1, 'stats.played': 1 }).limit(50).lean();
  res.json({ teams: await Promise.all(rows.map((t, i) => teams.card(t, { me: req.user._id }).then((c) => ({ ...c, rank: i + 1 })))) });
}));

// Students by name or Student ID, to invite. Names, pictures and Student IDs only.
router.get('/people', wrap(async (req, res) => {
  const q = clip(req.query.q, 40);
  if (q.length < 2) return res.json({ people: [] });
  const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  const code = User.normalizeCode(q);
  const match = code.length === 6 ? { $or: [{ name: re }, { code }] } : { name: re };
  const users = await User.find({ ...match, disabled: false, role: 'student', _id: { $ne: req.user._id } }).select('_id code').limit(25).lean();
  users.sort((a, b) => (b.code === code) - (a.code === code)); // an exact ID match first
  const people = await teams.people(users.map((u) => u._id));
  let status = new Map();
  if (mongoose.isValidObjectId(req.query.team)) {
    const team = await Team.findById(req.query.team).lean();
    const pending = await TeamRequest.find({ team: req.query.team, status: 'pending', user: { $in: users.map((u) => u._id) } }).lean();
    status = new Map(pending.map((p) => [String(p.user), p.kind === 'invite' ? 'invited' : 'asked']));
    if (team) for (const m of team.members) status.set(String(m.user), 'member');
  }
  res.json({ people: users.map((u) => ({ ...people.get(String(u._id)), status: status.get(String(u._id)) || '' })) });
}));

// A student's public profile: what others need to recognise them, nothing private (no email,
// phone or marks). `team` (optional): one of my teams, to show whether they can be invited to it.
router.get('/people/:id', wrap(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return bad(res, 'Student not found.', 404, 'NOT_FOUND');
  const u = await User.findOne({ _id: req.params.id, disabled: false }).select('name avatar role premiumUntil code exam createdAt lastSeenAt').lean();
  if (!u) return bad(res, 'Student not found.', 404, 'NOT_FOUND');
  const [card] = [...(await teams.people([u._id])).values()];
  const [rows, tests] = await Promise.all([
    Team.find({ 'members.user': u._id, disbanded: false }).sort({ 'stats.points': -1 }).limit(10).lean(),
    PaperAttempt.countDocuments({ user: u._id, status: 'submitted', n: 1 }),
  ]);
  let status = '';
  if (mongoose.isValidObjectId(req.query.team)) {
    const team = await Team.findById(req.query.team).lean();
    if (team?.members.some((m) => String(m.user) === String(u._id))) status = 'member';
    else {
      const r = await TeamRequest.findOne({ team: req.query.team, user: u._id, status: 'pending' }).lean();
      if (r) status = r.kind === 'invite' ? 'invited' : 'asked';
    }
  }
  res.json({
    person: {
      ...card,
      me: String(u._id) === String(req.user._id),
      role: u.role,
      exam: exams.byKey(u.exam)?.name || '',
      memberSince: u.createdAt,
      tests,
      teams: rows.map((t) => ({ id: String(t._id), name: t.name, color: t.color, size: t.members.length, captain: teams.isCaptain(t, u._id) })),
      status,
    },
  });
}));

// ---- create / edit / disband ------------------------------------------------------------------

function teamFields(body, team = {}) {
  const out = {};
  if ('name' in body) {
    out.name = clip(body.name, 40).replace(/\s+/g, ' ');
    if (out.name.length < 3) return { error: 'Give the team a name of at least 3 letters.' };
    out.nameKey = teams.nameKey(out.name);
  }
  if ('motto' in body) out.motto = clip(body.motto, 120);
  if ('color' in body) out.color = teams.COLORS.includes(body.color) ? body.color : team.color || teams.COLORS[0];
  if ('open' in body) out.open = Boolean(body.open);
  if ('exam' in body) out.exam = exams.byKey(body.exam) ? body.exam : '';
  return out;
}

router.post('/', wrap(async (req, res) => {
  if (!premium.can(req.user, 'teams')) return needPremium(res);
  const s = premium.get();
  if ((await myTeamCount(req.user._id)) >= s.maxTeamsPerUser) return bad(res, `You can be in at most ${s.maxTeamsPerUser} teams. Leave one to create another.`);
  const f = teamFields({ color: teams.COLORS[0], open: true, ...req.body });
  if (f.error) return bad(res, f.error);
  if (!f.name) return bad(res, 'Give the team a name.');
  if (await Team.exists({ nameKey: f.nameKey, disbanded: false })) return bad(res, 'A team with this name already exists. Try another name.', 409);
  await Team.deleteOne({ nameKey: f.nameKey, disbanded: true }); // free the name of an old disbanded team
  const team = await Team.create({ ...f, createdBy: req.user._id, members: [{ user: req.user._id, role: 'captain' }] });
  joinTeamRoom(req.user._id, team._id);
  await postSystem(`team:${team._id}`, `${displayName(req.user)} created the team. Invite friends from the team page.`);
  res.status(201).json({ team: await teams.card(team, { me: req.user._id }) });
}));

router.get('/:id', wrap(async (req, res) => {
  const team = await loadTeam(req, res);
  if (!team) return;
  const me = req.user._id;
  const member = teams.isMember(team, me);
  const captain = teams.isCaptain(team, me);
  const challenges = await Challenge.find({ $or: [{ 'from.team': team._id }, { 'to.team': team._id }] }).sort({ createdAt: -1 }).limit(30).lean();
  let requests = [];
  if (captain) {
    const rows = await TeamRequest.find({ team: team._id, status: 'pending' }).sort({ createdAt: -1 }).lean();
    const people = await teams.people(rows.flatMap((r) => [r.user, r.by]));
    requests = await Promise.all(rows.map((r) => requestCard(r, people, new Map([[String(team._id), team]]))));
  }
  const myRequest = member ? null : await TeamRequest.findOne({ team: team._id, user: me, status: 'pending' }).lean();
  res.json({
    team: await teams.card(team, { me, withMembers: true }),
    member,
    captain,
    requests,
    myRequest: myRequest ? { id: String(myRequest._id), kind: myRequest.kind } : null,
    challenges: member ? await Promise.all(challenges.map((c) => challengeCard(c, req.user))) : [],
    full: team.members.length >= premium.get().maxTeamMembers,
    canChallenge: member && premium.can(req.user, 'challenges'),
  });
}));

router.patch('/:id', wrap(async (req, res) => {
  const team = await loadTeam(req, res);
  if (!team) return;
  if (!teams.isCaptain(team, req.user._id)) return bad(res, 'Only the captain can change the team.', 403, 'FORBIDDEN');
  const f = teamFields(req.body || {}, team);
  if (f.error) return bad(res, f.error);
  if (f.nameKey && f.nameKey !== team.nameKey && (await Team.exists({ nameKey: f.nameKey, disbanded: false }))) return bad(res, 'A team with this name already exists.', 409);
  if (f.nameKey) await Team.deleteOne({ nameKey: f.nameKey, disbanded: true });
  Object.assign(team, f);
  await team.save();
  res.json({ team: await teams.card(team, { me: req.user._id }) });
}));

async function disband(team, by) {
  const members = teams.ids(team);
  team.disbanded = true;
  team.disbandedBy = by;
  team.nameKey = `${team.nameKey}#${team._id}`; // the name can be used again
  await team.save();
  await TeamRequest.updateMany({ team: team._id, status: 'pending' }, { $set: { status: 'cancelled', answeredAt: new Date() } });
  await Challenge.updateMany(
    { status: { $in: ['pending', 'active'] }, $or: [{ 'from.team': team._id }, { 'to.team': team._id }] },
    { $set: { status: 'cancelled', cancelledBy: by === 'admin' ? 'admin' : 'team', settledAt: new Date() } }
  );
  for (const u of members) leaveTeamRoom(u, team._id);
  return members;
}

router.delete('/:id', wrap(async (req, res) => {
  const team = await loadTeam(req, res);
  if (!team) return;
  if (!teams.isCaptain(team, req.user._id)) return bad(res, 'Only the captain can delete the team.', 403, 'FORBIDDEN');
  const members = await disband(team, 'captain');
  notify(members.filter((u) => u !== String(req.user._id)), { title: `${team.name} was closed`, body: `${displayName(req.user)} closed the team.`, kind: 'team' }).catch(() => {});
  res.json({ ok: true });
}));

// ---- invites and join requests ---------------------------------------------------------------------

async function capacityError(team, userId) {
  const s = premium.get();
  if (team.members.length >= s.maxTeamMembers) return `${team.name} is full (${s.maxTeamMembers} members).`;
  if ((await myTeamCount(userId)) >= s.maxTeamsPerUser) return `A student can be in at most ${s.maxTeamsPerUser} teams.`;
  return '';
}

router.post('/:id/invite', wrap(async (req, res) => {
  const team = await loadTeam(req, res);
  if (!team) return;
  if (!teams.isCaptain(team, req.user._id)) return bad(res, 'Only the captain can invite.', 403, 'FORBIDDEN');
  if (!premium.can(req.user, 'teams')) return needPremium(res);
  const uid = String(req.body?.user || '');
  if (!mongoose.isValidObjectId(uid)) return bad(res, 'Choose a student to invite.');
  const user = await User.findOne({ _id: uid, disabled: false, role: 'student' });
  if (!user) return bad(res, 'Student not found.', 404);
  if (teams.isMember(team, uid)) return bad(res, `${displayName(user)} is already in the team.`);
  if (team.members.length >= premium.get().maxTeamMembers) return bad(res, 'The team is full.');
  // They had already asked to join: accept that instead.
  const asked = await TeamRequest.findOne({ team: team._id, user: uid, status: 'pending', kind: 'join' });
  if (asked) return accept(req, res, asked, team);
  if (await TeamRequest.exists({ team: team._id, user: uid, status: 'pending' })) return bad(res, 'An invitation is already waiting for them.', 409);
  const r = await TeamRequest.create({ team: team._id, user: uid, kind: 'invite', by: req.user._id, message: clip(req.body?.message, 200) });
  notify([uid], {
    title: `${team.name} invited you to join`,
    body: `${displayName(req.user)} wants you in the team. Open Teams to accept or decline.`,
    kind: 'team',
    link: { screen: 'Teams' },
  }).catch(() => {});
  res.status(201).json({ ok: true, request: String(r._id) });
}));

router.post('/:id/join', wrap(async (req, res) => {
  const team = await loadTeam(req, res);
  if (!team) return;
  if (!premium.can(req.user, 'teams')) return needPremium(res);
  if (teams.isMember(team, req.user._id)) return bad(res, 'You are already in this team.');
  const invited = await TeamRequest.findOne({ team: team._id, user: req.user._id, status: 'pending', kind: 'invite' });
  if (invited) return accept(req, res, invited, team);
  if (!team.open) return bad(res, 'This team only takes members by invitation.', 403);
  const err = await capacityError(team, req.user._id);
  if (err) return bad(res, err);
  if (await TeamRequest.exists({ team: team._id, user: req.user._id, status: 'pending' })) return bad(res, 'You have already asked to join.', 409);
  const r = await TeamRequest.create({ team: team._id, user: req.user._id, kind: 'join', by: req.user._id, message: clip(req.body?.message, 200) });
  notify([teams.captainOf(team)], {
    title: `${displayName(req.user)} wants to join ${team.name}`,
    body: r.message || 'Open the team to accept or decline.',
    kind: 'team',
    link: { screen: 'Team', params: { id: String(team._id) } },
  }).catch(() => {});
  res.status(201).json({ ok: true, request: String(r._id) });
}));

async function accept(req, res, r, team) {
  const err = await capacityError(team, r.user);
  if (err) return bad(res, err);
  const joiner = await User.findById(r.user);
  if (!joiner || joiner.disabled) return bad(res, 'This student account is no longer active.');
  if (!premium.can(joiner, 'teams')) return bad(res, `${displayName(joiner)} needs Premium to join a team.`, 402, 'PREMIUM');
  const updated = await TeamRequest.findOneAndUpdate(
    { _id: r._id, status: 'pending' },
    { $set: { status: 'accepted', answeredBy: req.user._id, answeredAt: new Date() } },
    { new: true }
  );
  if (!updated) return bad(res, 'This request was already answered.', 409);
  await Team.updateOne({ _id: team._id, 'members.user': { $ne: joiner._id } }, { $push: { members: { user: joiner._id, role: 'member' } } });
  // Other pending invitations for this team/person are no longer needed.
  await TeamRequest.updateMany({ team: team._id, user: joiner._id, status: 'pending' }, { $set: { status: 'cancelled', answeredAt: new Date() } });
  joinTeamRoom(joiner._id, team._id);
  await postSystem(`team:${team._id}`, `${displayName(joiner)} joined the team. 👋`);
  const tell = r.kind === 'invite' ? [String(r.by)] : [String(joiner._id)];
  notify(tell, {
    title: r.kind === 'invite' ? `${displayName(joiner)} joined ${team.name}` : `You're in! Welcome to ${team.name}`,
    body: r.kind === 'invite' ? 'Your invitation was accepted.' : 'Your request to join was accepted. Say hello in the team chat.',
    kind: 'team',
    link: { screen: 'Team', params: { id: String(team._id) } },
  }).catch(() => {});
  return res.json({ ok: true, team: String(team._id) });
}

// accept | decline | cancel a request
router.post('/requests/:rid/:action', wrap(async (req, res) => {
  const { rid, action } = req.params;
  if (!mongoose.isValidObjectId(rid) || !['accept', 'decline', 'cancel'].includes(action)) return bad(res, 'Unknown request.', 404);
  const r = await TeamRequest.findOne({ _id: rid, status: 'pending' });
  if (!r) return bad(res, 'This request was already answered.', 409);
  const team = await Team.findOne({ _id: r.team, disbanded: false });
  if (!team) return bad(res, 'This team no longer exists.', 404);
  const me = String(req.user._id);
  const captain = teams.isCaptain(team, me);
  // Who answers: an invite → the invited student; a join request → the captain.
  const answerer = r.kind === 'invite' ? String(r.user) === me : captain;
  const canceller = r.kind === 'invite' ? captain : String(r.user) === me;
  if (action === 'cancel' ? !canceller : !answerer) return bad(res, 'You cannot answer this request.', 403, 'FORBIDDEN');
  if (action === 'accept') {
    if (r.kind === 'invite' && !premium.can(req.user, 'teams')) return needPremium(res);
    return accept(req, res, r, team);
  }
  r.status = action === 'decline' ? 'declined' : 'cancelled';
  r.answeredBy = req.user._id;
  r.answeredAt = new Date();
  await r.save();
  if (action === 'decline' && r.kind === 'join') {
    notify([String(r.user)], { title: `${team.name} declined your request`, body: 'You can ask another team or create your own.', kind: 'team', link: { screen: 'Teams' } }).catch(() => {});
  }
  res.json({ ok: true });
}));

// ---- members ------------------------------------------------------------------------------------------

router.post('/:id/leave', wrap(async (req, res) => {
  const team = await loadTeam(req, res);
  if (!team) return;
  const me = String(req.user._id);
  if (!teams.isMember(team, me)) return bad(res, 'You are not in this team.');
  if (teams.isCaptain(team, me)) {
    if (team.members.length > 1) return bad(res, 'Make someone else captain before you leave, or delete the team.');
    await disband(team, 'captain');
    return res.json({ ok: true, disbanded: true });
  }
  team.members = team.members.filter((m) => String(m.user) !== me);
  await team.save();
  leaveTeamRoom(me, team._id);
  await postSystem(`team:${team._id}`, `${displayName(req.user)} left the team.`);
  res.json({ ok: true });
}));

router.post('/:id/members/:uid/:action', wrap(async (req, res) => {
  const team = await loadTeam(req, res);
  if (!team) return;
  const { uid, action } = req.params;
  if (!teams.isCaptain(team, req.user._id)) return bad(res, 'Only the captain can do this.', 403, 'FORBIDDEN');
  if (!teams.isMember(team, uid) || uid === String(req.user._id)) return bad(res, 'Choose another member.');
  const user = await User.findById(uid).select('name').lean();
  const name = user ? displayName(user) : 'A member';
  if (action === 'remove') {
    team.members = team.members.filter((m) => String(m.user) !== uid);
    await team.save();
    leaveTeamRoom(uid, team._id);
    await postSystem(`team:${team._id}`, `${name} was removed from the team.`);
    notify([uid], { title: `You were removed from ${team.name}`, kind: 'team', link: { screen: 'Teams' } }).catch(() => {});
  } else if (action === 'captain') {
    for (const m of team.members) m.role = String(m.user) === uid ? 'captain' : 'member';
    await team.save();
    await postSystem(`team:${team._id}`, `${name} is the new captain. 🧢`);
    notify([uid], { title: `You are now captain of ${team.name}`, kind: 'team', link: { screen: 'Team', params: { id: String(team._id) } } }).catch(() => {});
  } else return bad(res, 'Unknown action.', 404);
  res.json({ team: await teams.card(team, { me: req.user._id, withMembers: true }) });
}));

module.exports = { router, disband };
