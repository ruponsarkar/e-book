// Profile pictures. The app crops and shrinks photos to 256×256 JPEG (~15–30 KB) before
// uploading, so the server only accepts small files. Each upload gets a new file name, so
// phones can cache an avatar forever: a changed picture simply has a new URL.
const express = require('express');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const User = require('../models/User');
const ChatMessage = require('../models/ChatMessage');
const { requireAuth } = require('../middleware/auth');
const { getIo } = require('../lib/chat');

const router = express.Router();
const AVATAR_DIR = path.join(__dirname, '../../uploads/avatars');
fs.mkdirSync(AVATAR_DIR, { recursive: true });
const FILE_RE = /^([a-f0-9]{24})-[a-f0-9]{12}\.jpg$/;
const MAX_BYTES = 150 * 1024;

const avatarUrl = (file) => (file ? `/avatars/${file}` : null);
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// Points the user's chat messages at the new picture and tells every open chat.
async function setAvatar(user, file) {
  const old = user.avatar;
  user.avatar = file || null;
  await user.save();
  if (old) fs.promises.unlink(path.join(AVATAR_DIR, old)).catch(() => {});
  await ChatMessage.updateMany({ user: user._id }, { $set: { avatar: user.avatar } });
  getIo()?.to('global').emit('avatar', { user: String(user._id), avatar: avatarUrl(user.avatar) });
  return avatarUrl(user.avatar);
}

router.use(requireAuth);

router.post('/', wrap(async (req, res) => {
  const buf = Buffer.from(String(req.body?.data || ''), 'base64');
  if (buf.length < 100 || buf.length > MAX_BYTES) return res.status(400).json({ code: 'BAD_IMAGE', message: 'The picture is too large. Please try another one.' });
  if (buf[0] !== 0xff || buf[1] !== 0xd8 || buf[2] !== 0xff) return res.status(400).json({ code: 'BAD_IMAGE', message: 'Only photos (JPEG) can be used.' });
  const file = `${req.user._id}-${crypto.randomBytes(6).toString('hex')}.jpg`;
  await fs.promises.writeFile(path.join(AVATAR_DIR, file), buf);
  res.json({ avatar: await setAvatar(req.user, file) });
}));

router.delete('/', wrap(async (req, res) => {
  await setAvatar(req.user, null);
  res.json({ avatar: null });
}));

router.get('/:file', (req, res) => {
  if (!FILE_RE.test(req.params.file)) return res.status(404).end();
  res.set('Cache-Control', 'private, max-age=31536000, immutable');
  res.sendFile(path.join(AVATAR_DIR, req.params.file), (err) => err && !res.headersSent && res.status(404).end());
});

module.exports = { router, setAvatar, avatarUrl };
