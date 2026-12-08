// Community chat: live messages over Socket.IO, for every signed-in student.
// Rooms: 'global' (everyone), 'team:<id>' (a team's own chat, members only) and 'user:<id>'
// (each user's own devices: notifications and team changes).
//
// Client → server events (each answers through the ack callback with { ok, ... } or { ok: false, message }):
//   send   { room, text, image, doubt, replyTo, questionId, source }
//          new message (image = file name from POST /chat/images; questionId = a question to share)
//   react  { id, emoji }                     toggle a reaction (one per person per message)
//   edit   { id, text }                      the author changes their text (within 24 hours)
//   delete { id }                            the author or an admin removes a message
//   report { id }                            flag a message for the admins
//   typing { room }                          "… is typing" for everyone else in the room (no ack)
// Server → client events:
//   message <message>   a new message      update <message>   reactions/replies/deletion changed
//   online  <count>     people connected   typing { name, room } someone is typing
//   notify  {…}         a new notification   teams  {}         the user's teams changed (rejoin rooms)
const fs = require('fs');
const path = require('path');
const { Server } = require('socket.io');
const ChatMessage = require('../models/ChatMessage');
const User = require('../models/User');
const { authenticate, AuthError } = require('../middleware/auth');
const premium = require('./premium');

const ROOM = 'global';
const MAX_TEXT = 2000;
const EDIT_WINDOW_MS = 24 * 60 * 60 * 1000; // messages can be edited for 24 hours
const EMOJIS = ['👍', '❤️', '😂', '😮', '🙏', '✅'];
const UPLOAD_DIR = path.join(__dirname, '../../uploads/chat');
// Photos of deleted messages: kept for the admins, never served to students.
const REMOVED_DIR = path.join(UPLOAD_DIR, 'removed');
fs.mkdirSync(REMOVED_DIR, { recursive: true });

// Image files are named "<userId>-<random>.jpg", so a message can only use its sender's own uploads.
const FILE_RE = /^([a-f0-9]{24})-[a-f0-9]{16}\.jpg$/;

function displayName(user) {
  return user.name?.trim() || `Student ${String(user._id).slice(-4).toUpperCase()}`;
}

function serialize(m) {
  const deleted = Boolean(m.deleted);
  return {
    id: String(m._id),
    room: m.room || ROOM,
    user: String(m.user),
    name: m.name,
    role: m.role,
    avatar: m.avatar ? `/avatars/${m.avatar}` : null,
    text: deleted ? '' : m.text,
    image: !deleted && m.image?.file ? { url: `/chat/images/${m.image.file}`, w: m.image.w, h: m.image.h } : null,
    doubt: m.doubt,
    question: !deleted && m.question?.qid ? { qid: m.question.qid, q: m.question.q, full: m.question.full, answer: m.question.answer, source: m.question.source || '' } : null,
    system: m.system || '',
    replyTo: m.replyTo?.id
      ? { id: String(m.replyTo.id), name: m.replyTo.name, text: m.replyTo.removed ? '' : m.replyTo.text, image: !m.replyTo.removed && m.replyTo.image, removed: Boolean(m.replyTo.removed) }
      : null,
    replies: m.replies || 0,
    reactions: deleted ? [] : (m.reactions || []).filter((r) => r.users.length).map((r) => ({ emoji: r.emoji, users: r.users.map(String) })),
    deleted,
    deletedBy: m.deletedBy || '',
    editedAt: deleted ? null : m.editedAt || null,
    createdAt: m.createdAt,
  };
}

// Simple per-user limits: at most 1 message a second and 20 a minute.
const sent = new Map(); // userId → timestamps of recent messages
function rateLimited(userId) {
  const now = Date.now();
  const list = (sent.get(userId) || []).filter((t) => now - t < 60 * 1000);
  if (list.length >= 20 || (list.length && now - list[list.length - 1] < 1000)) return true;
  list.push(now);
  sent.set(userId, list);
  return false;
}

// Edits: at most 10 a minute per user.
const edited = new Map();
function editLimited(userId) {
  const now = Date.now();
  const list = (edited.get(userId) || []).filter((t) => now - t < 60 * 1000);
  if (list.length >= 10) return true;
  list.push(now);
  edited.set(userId, list);
  return false;
}

let io = null;
const getIo = () => io;

function onlineUserIds() {
  const users = new Set();
  if (io) for (const s of io.sockets.sockets.values()) if (s.data.userId) users.add(s.data.userId);
  return users;
}
const onlineCount = () => onlineUserIds().size;
const broadcastOnline = () => io.to(ROOM).emit('online', onlineCount());

// Re-reads the user so a disabled, muted or signed-out-elsewhere account can't keep posting.
async function freshUser(socket) {
  const { user } = await authenticate(socket.data.token);
  return user;
}

const fail = (ack, message, code = 'BAD_REQUEST') => typeof ack === 'function' && ack({ ok: false, code, message });
const PREMIUM_MSG = {
  chatPost: 'Posting in the community chat is a Premium feature.',
  chatReply: 'Replying in the community chat is a Premium feature. Upgrade to join the conversation.',
  shareQuestion: 'Sharing questions is a Premium feature.',
};
const locked = (ack, feature) => fail(ack, PREMIUM_MSG[feature], 'PREMIUM');

const TEAM_ROOM = /^team:([a-f0-9]{24})$/;
const teamIdOf = (room) => TEAM_ROOM.exec(String(room || ''))?.[1] || null;

// Is this a room the user may read and write? 'global' for everyone; team rooms for members.
async function canUseRoom(user, room) {
  if (room === ROOM) return true;
  const id = teamIdOf(room);
  if (!id) return false;
  const { Team } = require('../models/Team');
  return Boolean(await Team.exists({ _id: id, disbanded: false, ...(user.role === 'admin' ? {} : { 'members.user': user._id }) }));
}

async function teamRoomsOf(userId) {
  const { Team } = require('../models/Team');
  const teams = await Team.find({ 'members.user': userId, disbanded: false }).select('_id').lean();
  return teams.map((t) => `team:${t._id}`);
}

// Called when someone joins or leaves a team, so their open apps start or stop getting its chat.
function joinTeamRoom(userId, teamId) {
  if (!io) return;
  io.in(`user:${userId}`).socketsJoin(`team:${teamId}`);
  io.to(`user:${userId}`).emit('teams', {});
}
function leaveTeamRoom(userId, teamId) {
  if (!io) return;
  io.in(`user:${userId}`).socketsLeave(`team:${teamId}`);
  io.to(`user:${userId}`).emit('teams', {});
}

// A message from the app itself (e.g. "Team Alpha challenged Team Beta"), shown centred in the chat.
async function postSystem(room, text, { user, name = 'ExamBook' } = {}) {
  const msg = await ChatMessage.create({ room, user: user || new (require('mongoose').Types.ObjectId)(), name, role: 'system', text, system: 'info' });
  io?.to(room).emit('message', serialize(msg));
  return msg;
}

function attach(httpServer) {
  io = new Server(httpServer, { cors: { origin: '*' }, maxHttpBufferSize: 64 * 1024 });

  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      const { user } = await authenticate(token);
      socket.data.token = token;
      socket.data.userId = String(user._id);
      next();
    } catch (e) {
      const err = new Error(e instanceof AuthError ? e.message : 'Could not connect.');
      err.data = { code: e.code || 'SERVER_ERROR' };
      next(err);
    }
  });

  io.on('connection', async (socket) => {
    socket.join(ROOM);
    socket.join(`user:${socket.data.userId}`);
    teamRoomsOf(socket.data.userId)
      .then((rooms) => rooms.forEach((r) => socket.join(r)))
      .catch(() => {});
    broadcastOnline();
    socket.on('disconnect', broadcastOnline);

    const handle = (fn) => async (payload, ack) => {
      try {
        await fn(payload || {}, ack);
      } catch (e) {
        if (e instanceof AuthError) {
          fail(ack, e.message, e.code);
          socket.disconnect(true);
        } else {
          console.error('chat:', e);
          fail(ack, 'Something went wrong. Please try again.', 'SERVER_ERROR');
        }
      }
    };

    socket.on(
      'send',
      handle(async ({ text, image, doubt, replyTo, room: rawRoom, questionId, source }, ack) => {
        const user = await freshUser(socket);
        const room = rawRoom ? String(rawRoom) : ROOM;
        const isGlobal = room === ROOM;
        if (!(await canUseRoom(user, room))) return fail(ack, 'You are not a member of this team.', 'FORBIDDEN');
        if (user.chatMuted) return fail(ack, 'You have been muted in the chat by the admins.', 'MUTED');
        if (isGlobal && !premium.can(user, 'chatPost')) return locked(ack, 'chatPost');
        if (isGlobal && replyTo && !premium.can(user, 'chatReply')) return locked(ack, 'chatReply');
        const body = String(text || '').replace(/\r\n/g, '\n').trim().slice(0, MAX_TEXT);
        let img = null;
        if (image) {
          const m = FILE_RE.exec(String(image.file || ''));
          if (!m || m[1] !== String(user._id) || !fs.existsSync(path.join(UPLOAD_DIR, image.file))) return fail(ack, 'That photo could not be found. Attach it again.');
          img = { file: image.file, w: Number(image.w) || 0, h: Number(image.h) || 0 };
        }
        let question = null;
        if (questionId) {
          if (!premium.can(user, 'shareQuestion')) return locked(ack, 'shareQuestion');
          const q = (await require('./bank').get()).byId.get(String(questionId));
          if (!q) return fail(ack, 'That question could not be found.');
          question = { qid: q.id, q: q.q, full: q.full, answer: q.answer, source: String(source || '').slice(0, 120) };
        }
        if (!body && !img && !question) return fail(ack, 'Write a message or attach a photo.');
        if (rateLimited(String(user._id))) return fail(ack, 'You are sending messages too fast. Wait a moment.', 'RATE_LIMITED');

        let reply = null;
        if (replyTo) {
          const parent = await ChatMessage.findById(replyTo).catch(() => null);
          if (parent && !parent.deleted && (parent.room || ROOM) === room) {
            reply = { id: parent._id, name: parent.name, text: (parent.text || (parent.question ? '📝 Shared question' : '')).slice(0, 160), image: Boolean(parent.image?.file) };
            parent.replies = (parent.replies || 0) + 1;
            await parent.save();
            io.to(room).emit('update', serialize(parent));
          }
        }
        const msg = await ChatMessage.create({
          room,
          user: user._id,
          name: displayName(user),
          role: user.role,
          avatar: user.avatar || null,
          text: body,
          image: img,
          question,
          doubt: Boolean(doubt),
          replyTo: reply,
        });
        const out = serialize(msg);
        io.to(room).emit('message', out);
        if (typeof ack === 'function') ack({ ok: true, message: out });
      })
    );

    socket.on(
      'react',
      handle(async ({ id, emoji }, ack) => {
        if (!EMOJIS.includes(emoji)) return fail(ack, 'Unknown reaction.');
        const user = await freshUser(socket);
        const msg = await ChatMessage.findById(id).catch(() => null);
        if (!msg || msg.deleted || !(await canUseRoom(user, msg.room || ROOM))) return fail(ack, 'Message not found.');
        const me = String(user._id);
        const had = msg.reactions.find((r) => r.emoji === emoji)?.users.some((u) => String(u) === me);
        for (const r of msg.reactions) r.users = r.users.filter((u) => String(u) !== me); // one reaction each
        if (!had) {
          const r = msg.reactions.find((x) => x.emoji === emoji);
          if (r) r.users.push(user._id);
          else msg.reactions.push({ emoji, users: [user._id] });
        }
        msg.reactions = msg.reactions.filter((r) => r.users.length);
        await msg.save();
        const out = serialize(msg);
        io.to(msg.room || ROOM).emit('update', out);
        if (typeof ack === 'function') ack({ ok: true, message: out });
      })
    );

    socket.on(
      'delete',
      handle(async ({ id }, ack) => {
        const user = await freshUser(socket);
        const msg = await ChatMessage.findById(id).catch(() => null);
        if (!msg) return fail(ack, 'Message not found.');
        const isAdmin = user.role === 'admin';
        if (String(msg.user) !== String(user._id) && !isAdmin) return fail(ack, 'You can only delete your own messages.');
        await removeMessage(msg, String(msg.user) === String(user._id) ? 'author' : 'admin', user._id);
        if (typeof ack === 'function') ack({ ok: true });
      })
    );

    socket.on(
      'edit',
      handle(async ({ id, text }, ack) => {
        const user = await freshUser(socket);
        if (user.chatMuted) return fail(ack, 'You have been muted in the chat by the admins.', 'MUTED');
        const msg = await ChatMessage.findById(id).catch(() => null);
        if (!msg || msg.deleted || msg.system) return fail(ack, 'Message not found.');
        if (String(msg.user) !== String(user._id)) return fail(ack, 'You can only edit your own messages.');
        if (Date.now() - new Date(msg.createdAt).getTime() > EDIT_WINDOW_MS) return fail(ack, 'Messages can only be edited for 24 hours after sending.', 'TOO_OLD');
        const body = String(text || '').replace(/\r\n/g, '\n').trim().slice(0, MAX_TEXT);
        if (!body && !msg.image?.file) return fail(ack, 'The message cannot be empty. Delete it instead.');
        if (body === msg.text) return typeof ack === 'function' && ack({ ok: true, message: serialize(msg) });
        if (editLimited(String(user._id))) return fail(ack, 'You are editing too fast. Wait a moment.', 'RATE_LIMITED');

        // Keep what it said before, for the admins.
        msg.edits.push({ text: msg.text, at: msg.editedAt || msg.createdAt });
        msg.text = body;
        msg.editedAt = new Date();
        await msg.save();
        const out = serialize(msg);
        io.to(msg.room || ROOM).emit('update', out);

        // Replies quote this message; show them the new text.
        for (const r of await ChatMessage.find({ 'replyTo.id': msg._id, 'replyTo.removed': { $ne: true } })) {
          r.replyTo.text = body.slice(0, 160);
          r.markModified('replyTo');
          await r.save();
          io.to(r.room || ROOM).emit('update', serialize(r));
        }
        if (typeof ack === 'function') ack({ ok: true, message: out });
      })
    );

    socket.on(
      'report',
      handle(async ({ id }, ack) => {
        const user = await freshUser(socket);
        await ChatMessage.updateOne({ _id: id }, { $addToSet: { reports: user._id } }).catch(() => {});
        if (typeof ack === 'function') ack({ ok: true });
      })
    );

    let lastTyping = 0;
    socket.on('typing', async (payload) => {
      if (Date.now() - lastTyping < 2500) return;
      lastTyping = Date.now();
      const room = payload?.room ? String(payload.room) : ROOM;
      if (!socket.rooms.has(room)) return; // only rooms this socket belongs to
      const user = await User.findById(socket.data.userId).select('name').lean().catch(() => null);
      if (user) socket.to(room).emit('typing', { name: displayName(user), room });
    });

    // The app asks to rejoin its team rooms after a 'teams' event (or when it reconnects).
    socket.on('rooms', async (payload, ack) => {
      const rooms = await teamRoomsOf(socket.data.userId).catch(() => []);
      for (const r of socket.rooms) if (r.startsWith('team:') && !rooms.includes(r)) socket.leave(r);
      rooms.forEach((r) => socket.join(r));
      if (typeof ack === 'function') ack({ ok: true, rooms });
    });
  });

  return io;
}

// Used by the socket handler and the admin panel. Students see "deleted"; the original text,
// photo and reactions are kept in `removed` for the admins.
async function removeMessage(msg, by, byUser) {
  if (msg.deleted) return;
  if (msg.image?.file) {
    await fs.promises.rename(path.join(UPLOAD_DIR, msg.image.file), path.join(REMOVED_DIR, msg.image.file)).catch(() => {});
  }
  msg.removed = { text: msg.text || (msg.question ? `[shared question ${msg.question.qid}]` : ''), image: msg.image?.file ? msg.image : null, reactions: msg.reactions, at: new Date(), by: byUser || null };
  msg.deleted = true;
  msg.deletedBy = by;
  msg.text = '';
  msg.image = null;
  msg.question = null;
  msg.reactions = [];
  await msg.save();
  io?.to(msg.room || ROOM).emit('update', serialize(msg));

  // Replies quote the message they answer; stop showing the removed text inside them.
  const replies = await ChatMessage.find({ 'replyTo.id': msg._id });
  for (const r of replies) {
    r.replyTo.text = '';
    r.replyTo.image = false;
    r.replyTo.removed = true;
    r.markModified('replyTo');
    await r.save();
    io?.to(r.room || ROOM).emit('update', serialize(r));
  }
}

module.exports = { attach, getIo, onlineUserIds, serialize, displayName, removeMessage, canUseRoom, joinTeamRoom, leaveTeamRoom, postSystem, teamIdOf, ROOM, UPLOAD_DIR, REMOVED_DIR, FILE_RE, EMOJIS };
