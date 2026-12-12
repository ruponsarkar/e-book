// Community chat over HTTP: message history and photo upload/download.
// Live messages, reactions and deletes go over Socket.IO (see lib/chat.js).
const express = require('express');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const ChatMessage = require('../models/ChatMessage');
const User = require('../models/User');
const { Team, TeamRequest } = require('../models/Team');
const { PaperAttempt } = require('../models/Paper');
const teams = require('../lib/teams');
const exams = require('../lib/exams');
const premium = require('../lib/premium');
const { requireAuth } = require('../middleware/auth');
const { serialize, displayName, onlineUserIds, canUseRoom, ROOM, UPLOAD_DIR, FILE_RE } = require('../lib/chat');

const router = express.Router();
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// Photos arrive as base64 JPEG (the app shrinks them to ~1280px first), so this route accepts a bigger body.
router.post('/images', express.json({ limit: '6mb' }), requireAuth, wrap(async (req, res) => {
  if (req.user.chatMuted) return res.status(403).json({ code: 'MUTED', message: 'You have been muted in the chat by the admins.' });
  const buf = Buffer.from(String(req.body?.data || ''), 'base64');
  if (buf.length < 100 || buf.length > 4 * 1024 * 1024) return res.status(400).json({ code: 'BAD_IMAGE', message: 'The photo must be smaller than 4 MB.' });
  if (buf[0] !== 0xff || buf[1] !== 0xd8 || buf[2] !== 0xff) return res.status(400).json({ code: 'BAD_IMAGE', message: 'Only photos (JPEG) can be sent.' });
  const file = `${req.user._id}-${crypto.randomBytes(8).toString('hex')}.jpg`;
  await fs.promises.writeFile(path.join(UPLOAD_DIR, file), buf);
  res.json({ file, w: Number(req.body?.w) || 0, h: Number(req.body?.h) || 0 });
}));

router.use(requireAuth);

// Pages through the chat with a stable cursor (time, then id, so messages sent in the same
// millisecond are never skipped). Results are always oldest → newest.
//   ?before=<id>  older messages (scrolling up)        → { messages, more: older ones exist }
//   ?after=<id>   messages missed while disconnected   → { messages, more: even newer ones exist }
//   neither       the latest page
router.get('/messages', wrap(async (req, res) => {
  const limit = Math.min(60, Math.max(1, Number(req.query.limit) || 40));
  const cursorId = req.query.before || req.query.after;
  const newer = Boolean(req.query.after);
  const room = String(req.query.room || ROOM);
  if (!(await canUseRoom(req.user, room))) return res.status(403).json({ code: 'FORBIDDEN', message: 'You are not a member of this team.' });
  let filter = { room };
  if (cursorId) {
    const ref = await ChatMessage.findById(cursorId).select('createdAt').lean().catch(() => null);
    if (!ref) return res.status(404).json({ code: 'NOT_FOUND', message: 'That message no longer exists.' });
    const op = newer ? '$gt' : '$lt';
    filter = { room, $or: [{ createdAt: { [op]: ref.createdAt } }, { createdAt: ref.createdAt, _id: { [op]: ref._id } }] };
  }
  const dir = newer ? 1 : -1;
  const rows = await ChatMessage.find(filter).sort({ createdAt: dir, _id: dir }).limit(limit + 1).lean();
  const more = rows.length > limit;
  const page = rows.slice(0, limit);
  if (!newer) page.reverse();
  res.set('Cache-Control', 'no-store, private');
  res.json({ messages: page.map(serialize), more });
}));

// Who reacted to a message: [{ emoji, users: [{ id, name, role }] }]. Names only, never emails.
router.get('/messages/:id/reactions', wrap(async (req, res) => {
  const msg = await ChatMessage.findById(req.params.id).select('reactions deleted room').lean().catch(() => null);
  if (!msg || msg.deleted || !(await canUseRoom(req.user, msg.room || ROOM))) return res.status(404).json({ code: 'NOT_FOUND', message: 'Message not found.' });
  const ids = [...new Set(msg.reactions.flatMap((r) => r.users.map(String)))];
  const users = await User.find({ _id: { $in: ids } }).select('name role avatar').lean();
  const byId = new Map(users.map((u) => [String(u._id), { id: String(u._id), name: displayName(u), role: u.role, avatar: u.avatar ? `/avatars/${u.avatar}` : null }]));
  res.json({
    reactions: msg.reactions
      .filter((r) => r.users.length)
      .map((r) => ({ emoji: r.emoji, users: r.users.map((u) => byId.get(String(u)) || { id: String(u), name: 'Former student', role: 'student' }) })),
  });
}));

// A student's public profile (the sheet that opens when someone is tapped anywhere in the app):
// name, Student ID, exam, teams, when they joined, whether they're online now, and their chat
// activity. Nothing private (no email, phone, books, scores or last-seen time).
//   ?team=<id>  one of my teams: also says whether they are in it, invited, or asked to join
router.get('/users/:id', wrap(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ code: 'NOT_FOUND', message: 'Profile not found.' });
  const user = await User.findById(req.params.id).select('name role createdAt disabled avatar code exam premiumUntil').lean();
  if (!user) return res.status(404).json({ code: 'NOT_FOUND', message: 'This account no longer exists.' });
  const uid = user._id;
  const live = { user: uid, deleted: false, room: ROOM };
  const [messages, doubts, repliedTo, reactions, recentDoubts] = await Promise.all([
    ChatMessage.countDocuments(live),
    ChatMessage.countDocuments({ ...live, doubt: true }),
    ChatMessage.distinct('replyTo.id', { ...live, 'replyTo.id': { $ne: null } }),
    ChatMessage.aggregate([{ $match: live }, { $unwind: '$reactions' }, { $group: { _id: null, n: { $sum: { $size: '$reactions.users' } } } }]),
    ChatMessage.find({ ...live, doubt: true }).sort({ createdAt: -1 }).limit(5).select('text image replies createdAt').lean(),
  ]);
  // Doubts this student answered: replies to someone else's doubt.
  const answers = repliedTo.length ? await ChatMessage.countDocuments({ _id: { $in: repliedTo }, doubt: true, user: { $ne: uid } }) : 0;
  // Invite-only teams are hidden from search, so they show only to their own members.
  const [theirTeams, tests] = await Promise.all([
    Team.find({ 'members.user': uid, disbanded: false, $or: [{ open: true }, { 'members.user': req.user._id }] }).sort({ 'stats.points': -1 }).limit(10).lean(),
    PaperAttempt.countDocuments({ user: uid, status: 'submitted', n: 1 }),
  ]);
  let teamStatus = '';
  const team = mongoose.isValidObjectId(req.query.team) ? await Team.findOne({ _id: req.query.team, disbanded: false }).lean() : null;
  if (team && teams.isMember(team, req.user._id)) {
    if (teams.isMember(team, uid)) teamStatus = 'member';
    else {
      const r = await TeamRequest.findOne({ team: team._id, user: uid, status: 'pending' }).select('kind').lean();
      teamStatus = !r ? 'none' : r.kind === 'invite' ? 'invited' : 'asked';
    }
  }
  res.set('Cache-Control', 'no-store, private');
  res.json({
    profile: {
      id: String(uid),
      name: displayName(user),
      role: user.role,
      avatar: user.avatar ? `/avatars/${user.avatar}` : null,
      code: user.code || '',
      exam: exams.byKey(user.exam)?.name || '',
      premium: premium.ownPremium(user),
      tests,
      teams: theirTeams.map((t) => ({ id: String(t._id), name: t.name, color: t.color, size: t.members.length, captain: teams.isCaptain(t, uid) })),
      teamStatus,
      joined: user.createdAt,
      online: onlineUserIds().has(String(uid)),
      active: !user.disabled,
      stats: { messages, doubts, answers, reactions: reactions[0]?.n || 0 },
      recentDoubts: recentDoubts.map((d) => ({ id: String(d._id), text: d.text, image: Boolean(d.image?.file), replies: d.replies || 0, createdAt: d.createdAt })),
    },
  });
}));

// Photos are only served to signed-in users (the app sends its token with the image request).
router.get('/images/:file', (req, res) => {
  if (!FILE_RE.test(req.params.file)) return res.status(404).end();
  res.set('Cache-Control', 'private, max-age=604800');
  res.sendFile(path.join(UPLOAD_DIR, req.params.file), (err) => err && !res.headersSent && res.status(404).end());
});

module.exports = router;
