// Community chat over HTTP: message history and photo upload/download.
// Live messages, reactions and deletes go over Socket.IO (see lib/chat.js).
const express = require('express');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const ChatMessage = require('../models/ChatMessage');
const { requireAuth } = require('../middleware/auth');
const { serialize, UPLOAD_DIR, FILE_RE } = require('../lib/chat');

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

// Newest first from the server's side; returned oldest → newest. Pass ?before=<message id> for older pages.
router.get('/messages', wrap(async (req, res) => {
  const limit = Math.min(60, Math.max(1, Number(req.query.limit) || 40));
  const filter = {};
  if (req.query.before) {
    const ref = await ChatMessage.findById(req.query.before).select('createdAt').lean().catch(() => null);
    if (ref) filter.createdAt = { $lt: ref.createdAt };
  }
  const rows = await ChatMessage.find(filter).sort({ createdAt: -1 }).limit(limit + 1).lean();
  const more = rows.length > limit;
  res.set('Cache-Control', 'no-store, private');
  res.json({ messages: rows.slice(0, limit).reverse().map(serialize), more });
}));

// Photos are only served to signed-in users (the app sends its token with the image request).
router.get('/images/:file', (req, res) => {
  if (!FILE_RE.test(req.params.file)) return res.status(404).end();
  res.set('Cache-Control', 'private, max-age=604800');
  res.sendFile(path.join(UPLOAD_DIR, req.params.file), (err) => err && !res.headersSent && res.status(404).end());
});

module.exports = router;
