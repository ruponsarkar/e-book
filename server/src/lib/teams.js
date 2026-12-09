// Small helpers shared by the team, challenge and admin routes.
const User = require('../models/User');

const COLORS = ['#1f3a5f', '#6b1f2a', '#1f4d3a', '#43284f', '#5a2a1c', '#1d4b55', '#2c2f5e', '#4a3a1a', '#5b2341', '#b4532a'];

const ids = (team) => team.members.map((m) => String(m.user));
const isMember = (team, userId) => team.members.some((m) => String(m.user) === String(userId));
const isCaptain = (team, userId) => team.members.some((m) => String(m.user) === String(userId) && m.role === 'captain');
const captainOf = (team) => team.members.find((m) => m.role === 'captain')?.user || null;

function nameKey(name) {
  return String(name || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

// Public view of a person: name and picture only.
async function people(userIds) {
  const { displayName, onlineUserIds } = require('./chat');
  const online = onlineUserIds();
  const users = await User.find({ _id: { $in: userIds } }).select('name avatar role premiumUntil code').lean();
  const premium = require('./premium');
  return new Map(
    users.map((u) => [
      String(u._id),
      { id: String(u._id), name: displayName(u), code: u.code || '', avatar: u.avatar ? `/avatars/${u.avatar}` : null, online: online.has(String(u._id)), premium: premium.ownPremium(u) },
    ])
  );
}

async function card(team, { me = null, withMembers = false } = {}) {
  const out = {
    id: String(team._id),
    name: team.name,
    motto: team.motto,
    color: team.color,
    exam: team.exam,
    open: team.open,
    size: team.members.length,
    stats: team.stats,
    createdAt: team.createdAt,
    role: me ? team.members.find((m) => String(m.user) === String(me))?.role || null : null,
  };
  if (withMembers) {
    const byId = await people(team.members.map((m) => m.user));
    out.members = team.members.map((m) => ({ ...(byId.get(String(m.user)) || { id: String(m.user), name: 'Former student' }), role: m.role, joinedAt: m.joinedAt }));
  }
  return out;
}

module.exports = { COLORS, ids, isMember, isCaptain, captainOf, nameKey, people, card };
