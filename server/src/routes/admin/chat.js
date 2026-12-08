// Admin moderation of the community chat: browse, see reported and removed messages,
// remove, restore, mute.
const fs = require('fs');
const path = require('path');
const ChatMessage = require('../../models/ChatMessage');
const User = require('../../models/User');
const { serialize, removeMessage, getIo, UPLOAD_DIR, REMOVED_DIR, FILE_RE } = require('../../lib/chat');

module.exports = (router) => {
  // ?filter=reported | removed narrows the list. ?before=<id> pages back.
  router.get('/chat', async (req, res) => {
    const filter = {};
    // ?room=global | teams | team:<id>   (default: every room)
    const room = String(req.query.room || '');
    if (room === 'global') filter.room = 'global';
    else if (room === 'teams') filter.room = /^team:/;
    else if (/^team:[a-f0-9]{24}$/.test(room)) filter.room = room;
    if (req.query.filter === 'reported') Object.assign(filter, { 'reports.0': { $exists: true }, deleted: false });
    if (req.query.filter === 'removed') filter.deleted = true;
    if (req.query.filter === 'edited') filter['edits.0'] = { $exists: true };
    if (req.query.before) {
      const ref = await ChatMessage.findById(req.query.before).select('createdAt').lean().catch(() => null);
      if (ref) filter.$or = [{ createdAt: { $lt: ref.createdAt } }, { createdAt: ref.createdAt, _id: { $lt: ref._id } }];
    }
    const rows = await ChatMessage.find(filter).sort({ createdAt: -1, _id: -1 }).limit(51).lean();
    const page = rows.slice(0, 50);
    const ids = [...new Set(page.flatMap((m) => [String(m.user), m.removed?.by ? String(m.removed.by) : null]).filter(Boolean))];
    const users = await User.find({ _id: { $in: ids } }).select('name email role chatMuted').lean();
    const byId = new Map(users.map((u) => [String(u._id), u]));
    const { Team } = require('../../models/Team');
    const teamIds = [...new Set(page.map((m) => m.room).filter((r) => r && r.startsWith('team:')).map((r) => r.slice(5)))];
    const teamNames = new Map((await Team.find({ _id: { $in: teamIds } }).select('name').lean()).map((t) => [`team:${t._id}`, t.name]));
    const [total, reported, removed, editedCount] = await Promise.all([
      ChatMessage.countDocuments({ deleted: false }),
      ChatMessage.countDocuments({ 'reports.0': { $exists: true }, deleted: false }),
      ChatMessage.countDocuments({ deleted: true }),
      ChatMessage.countDocuments({ 'edits.0': { $exists: true } }),
    ]);
    res.json({
      messages: page.map((m) => {
        const remover = m.removed?.by ? byId.get(String(m.removed.by)) : null;
        return {
          ...serialize(m),
          roomName: !m.room || m.room === 'global' ? 'Community' : teamNames.get(m.room) || 'Team (closed)',
          reports: m.reports?.length || 0,
          email: byId.get(String(m.user))?.email || '',
          muted: Boolean(byId.get(String(m.user))?.chatMuted),
          // Every earlier version, oldest first: { text, at } where `at` is when that version was written.
          edits: (m.edits || []).map((e) => ({ text: e.text || '', at: e.at })),
          editedAt: m.editedAt || null,
          // The original content of a removed message (null for ones removed before this was kept).
          original: m.deleted && m.removed
            ? {
                text: m.removed.text || '',
                image: m.removed.image?.file ? { url: `/admin/chat/removed-images/${m.removed.image.file}` } : null,
                reactions: (m.removed.reactions || []).map((r) => ({ emoji: r.emoji, count: r.users.length })),
                at: m.removed.at,
                by: remover ? remover.name || remover.email : '',
                byEmail: remover?.email || '',
              }
            : null,
        };
      }),
      more: rows.length > 50,
      counts: { total, reported, removed, edited: editedCount },
    });
  });

  router.delete('/chat/:id', async (req, res) => {
    const msg = await ChatMessage.findById(req.params.id);
    if (!msg) return res.status(404).json({ code: 'NOT_FOUND', message: 'Message not found.' });
    await removeMessage(msg, 'admin', req.user._id);
    res.json({ ok: true });
  });

  // Puts a removed message back for everyone (e.g. removed by mistake).
  router.post('/chat/:id/restore', async (req, res) => {
    const msg = await ChatMessage.findById(req.params.id);
    if (!msg?.deleted || !msg.removed) return res.status(400).json({ code: 'CANNOT_RESTORE', message: 'This message has no saved content to restore.' });
    const img = msg.removed.image;
    if (img?.file) await fs.promises.rename(path.join(REMOVED_DIR, img.file), path.join(UPLOAD_DIR, img.file)).catch(() => {});
    msg.text = msg.removed.text || '';
    msg.image = img?.file ? img : null;
    msg.reactions = msg.removed.reactions || [];
    msg.deleted = false;
    msg.deletedBy = '';
    msg.removed = null;
    msg.reports = [];
    await msg.save();
    const io = getIo();
    io?.to('global').emit('update', serialize(msg));
    for (const r of await ChatMessage.find({ 'replyTo.id': msg._id })) {
      r.replyTo.text = msg.text.slice(0, 160);
      r.replyTo.image = Boolean(msg.image?.file);
      r.replyTo.removed = false;
      r.markModified('replyTo');
      await r.save();
      io?.to('global').emit('update', serialize(r));
    }
    res.json({ ok: true });
  });

  // Photos of removed messages: admins only (this router already requires an admin).
  router.get('/chat/removed-images/:file', (req, res) => {
    if (!FILE_RE.test(req.params.file)) return res.status(404).end();
    res.set('Cache-Control', 'private, no-store');
    res.sendFile(path.join(REMOVED_DIR, req.params.file), (err) => err && !res.headersSent && res.status(404).end());
  });

  // Clears the reports on a message the admin has checked and decided to keep.
  router.post('/chat/:id/keep', async (req, res) => {
    await ChatMessage.updateOne({ _id: req.params.id }, { $set: { reports: [] } });
    res.json({ ok: true });
  });

  // Removes a student's profile picture (e.g. an inappropriate photo).
  router.delete('/users/:id/avatar', async (req, res) => {
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ code: 'NOT_FOUND', message: 'User not found.' });
    await require('../avatars').setAvatar(user, null);
    res.json({ ok: true });
  });

  router.post('/users/:id/chat-mute', async (req, res) => {
    const muted = Boolean(req.body?.muted);
    await User.updateOne({ _id: req.params.id }, { $set: { chatMuted: muted } });
    res.json({ ok: true, muted });
  });
};
