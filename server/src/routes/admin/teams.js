// Admin: watch over teams and challenges; disband a team, remove a member, cancel a challenge.
const mongoose = require('mongoose');
const { Team, TeamRequest } = require('../../models/Team');
const Challenge = require('../../models/Challenge');
const ChatMessage = require('../../models/ChatMessage');
const User = require('../../models/User');
const { disband } = require('../teams');
const { leaveTeamRoom, postSystem } = require('../../lib/chat');
const { notify } = require('../../models/Notification');
const exams = require('../../lib/exams');

const bad = (res, message, status = 400) => res.status(status).json({ code: 'BAD_REQUEST', message });

async function usersById(ids) {
  const users = await User.find({ _id: { $in: ids } }).select('name email premiumUntil').lean();
  return new Map(users.map((u) => [String(u._id), u]));
}

const challengeRow = (c) => ({
  id: String(c._id),
  status: c.status,
  from: { name: c.from.name, id: String(c.from.team), score: c.from.score, sat: c.from.sat, players: c.from.players.length },
  to: { name: c.to.name, kind: c.to.kind, id: String(c.to.team || c.to.user), score: c.to.score, sat: c.to.sat, players: c.to.players.length },
  winner: c.winner,
  spec: { ...c.spec, examName: exams.byKey(c.spec.exam)?.name || '' },
  paper: c.paper ? String(c.paper) : null,
  createdAt: c.createdAt,
  endsAt: c.endsAt,
  settledAt: c.settledAt,
  cancelledBy: c.cancelledBy,
});

module.exports = (router) => {
  router.get('/teams', async (req, res) => {
    const filter = {};
    if (req.query.status === 'disbanded') filter.disbanded = true;
    else if (req.query.status !== 'all') filter.disbanded = false;
    const q = String(req.query.q || '').trim();
    if (q) filter.name = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    const teams = await Team.find(filter).sort({ updatedAt: -1 }).limit(300).lean();
    const captains = await usersById(teams.map((t) => t.members.find((m) => m.role === 'captain')?.user).filter(Boolean));
    const messages = await ChatMessage.aggregate([
      { $match: { room: { $in: teams.map((t) => `team:${t._id}`) }, deleted: false } },
      { $group: { _id: '$room', n: { $sum: 1 }, last: { $max: '$createdAt' } } },
    ]);
    const m = new Map(messages.map((x) => [x._id, x]));
    const [total, active, challengesOpen, challengesDone] = await Promise.all([
      Team.countDocuments({ disbanded: false }),
      Team.countDocuments({ disbanded: false, updatedAt: { $gte: new Date(Date.now() - 7 * 24 * 3600 * 1000) } }),
      Challenge.countDocuments({ status: { $in: ['pending', 'active'] } }),
      Challenge.countDocuments({ status: 'completed' }),
    ]);
    res.json({
      summary: { total, active, challengesOpen, challengesDone },
      teams: teams.map((t) => {
        const cap = captains.get(String(t.members.find((x) => x.role === 'captain')?.user));
        return {
          id: String(t._id),
          name: t.name,
          color: t.color,
          motto: t.motto,
          open: t.open,
          size: t.members.length,
          captain: cap ? { name: cap.name, email: cap.email } : null,
          stats: t.stats,
          messages: m.get(`team:${t._id}`)?.n || 0,
          lastMessage: m.get(`team:${t._id}`)?.last || null,
          createdAt: t.createdAt,
          disbanded: t.disbanded,
        };
      }),
    });
  });

  router.get('/teams/:id', async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) return bad(res, 'Team not found.', 404);
    const t = await Team.findById(req.params.id).lean();
    if (!t) return bad(res, 'Team not found.', 404);
    const [requests, challenges] = await Promise.all([
      TeamRequest.find({ team: t._id }).sort({ createdAt: -1 }).limit(100).lean(),
      Challenge.find({ $or: [{ 'from.team': t._id }, { 'to.team': t._id }] }).sort({ createdAt: -1 }).limit(100).lean(),
    ]);
    const users = await usersById([...t.members.map((x) => x.user), ...requests.flatMap((r) => [r.user, r.by])]);
    const u = (id) => {
      const x = users.get(String(id));
      return x ? { id: String(x._id), name: x.name, email: x.email, premium: Boolean(x.premiumUntil && x.premiumUntil > new Date()) } : { id: String(id), name: 'Deleted user', email: '' };
    };
    res.json({
      team: { ...t, id: String(t._id), members: t.members.map((x) => ({ ...u(x.user), role: x.role, joinedAt: x.joinedAt })) },
      requests: requests.map((r) => ({ id: String(r._id), kind: r.kind, status: r.status, user: u(r.user), by: u(r.by), message: r.message, createdAt: r.createdAt })),
      challenges: challenges.map(challengeRow),
      room: `team:${t._id}`,
    });
  });

  router.delete('/teams/:id', async (req, res) => {
    const t = await Team.findOne({ _id: req.params.id, disbanded: false }).catch(() => null);
    if (!t) return bad(res, 'Team not found.', 404);
    const members = await disband(t, 'admin');
    notify(members, { title: `${t.name} was closed by the team at ExamBook`, body: String(req.body?.reason || '').slice(0, 200) || 'Contact us if you have questions.', kind: 'team' }).catch(() => {});
    res.json({ ok: true });
  });

  router.post('/teams/:id/members/:uid/remove', async (req, res) => {
    const t = await Team.findOne({ _id: req.params.id, disbanded: false }).catch(() => null);
    if (!t) return bad(res, 'Team not found.', 404);
    const uid = String(req.params.uid);
    const member = t.members.find((m) => String(m.user) === uid);
    if (!member) return bad(res, 'Not a member.');
    t.members = t.members.filter((m) => String(m.user) !== uid);
    if (member.role === 'captain' && t.members.length) t.members[0].role = 'captain';
    if (!t.members.length) {
      await disband(t, 'admin');
    } else {
      await t.save();
      leaveTeamRoom(uid, t._id);
      postSystem(`team:${t._id}`, 'A member was removed by the ExamBook team.').catch(() => {});
    }
    notify([uid], { title: `You were removed from ${t.name}`, body: 'Removed by the ExamBook team.', kind: 'team' }).catch(() => {});
    res.json({ ok: true });
  });

  router.get('/challenges', async (req, res) => {
    const filter = {};
    if (['pending', 'active', 'completed', 'declined', 'cancelled', 'expired'].includes(req.query.status)) filter.status = req.query.status;
    const rows = await Challenge.find(filter).sort({ createdAt: -1 }).limit(300).lean();
    res.json({ challenges: rows.map(challengeRow) });
  });

  router.post('/challenges/:id/cancel', async (req, res) => {
    const c = await Challenge.findOne({ _id: req.params.id, status: { $in: ['pending', 'active'] } }).catch(() => null);
    if (!c) return bad(res, 'Only open challenges can be cancelled.', 409);
    c.status = 'cancelled';
    c.cancelledBy = 'admin';
    c.settledAt = new Date();
    await c.save();
    const { audience } = require('../../lib/challenges');
    notify(await audience(c), { title: 'Challenge cancelled', body: `${c.from.name} vs ${c.to.name} was cancelled by the ExamBook team.`, kind: 'challenge' }).catch(() => {});
    res.json({ ok: true });
  });
};
