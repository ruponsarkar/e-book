const mongoose = require('mongoose');

// A message from the admin, shown in the app's notification inbox.
// audience "all" reaches every student (including ones created later); "users" only the listed ones.
const notificationSchema = new mongoose.Schema(
  {
    title: { type: String, required: true },
    body: { type: String, default: '' },
    audience: { type: String, enum: ['all', 'users'], required: true },
    userIds: { type: [mongoose.Schema.Types.ObjectId], default: [], index: true },
    // reply = answer to a query; team / challenge / live / premium are sent by the app itself
    kind: { type: String, enum: ['message', 'reply', 'team', 'challenge', 'live', 'premium'], default: 'message' },
    queryId: { type: mongoose.Schema.Types.ObjectId, default: null },
    // Where tapping it goes in the app, e.g. { screen: 'Team', params: { id } }.
    link: { type: mongoose.Schema.Types.Mixed, default: null },
    // Sent automatically (not by an admin): hidden from the admin's "sent" list.
    auto: { type: Boolean, default: false },
  },
  { timestamps: true }
);
notificationSchema.index({ createdAt: -1 });

const readSchema = new mongoose.Schema(
  {
    notificationId: { type: mongoose.Schema.Types.ObjectId, required: true },
    userId: { type: mongoose.Schema.Types.ObjectId, required: true },
  },
  { timestamps: true, versionKey: false }
);
readSchema.index({ notificationId: 1, userId: 1 }, { unique: true });
readSchema.index({ userId: 1 });

const Notification = mongoose.model('Notification', notificationSchema);
const NotificationRead = mongoose.model('NotificationRead', readSchema);

// Notifications a user can see: sent to everyone, or to them.
const visibleTo = (user) => ({ $or: [{ audience: 'all' }, { userIds: user._id }] });

async function unreadCount(user) {
  const rows = await Notification.find(visibleTo(user)).sort({ createdAt: -1 }).limit(100).select('_id').lean();
  const ids = rows.map((r) => r._id);
  if (!ids.length) return 0;
  const read = await NotificationRead.countDocuments({ userId: user._id, notificationId: { $in: ids } });
  return ids.length - read;
}

// Sends an in-app notification to some users, and pings their open apps so the bell updates at once.
async function notify(userIds, { title, body = '', kind = 'message', link = null }) {
  const ids = [...new Set((userIds || []).map(String))];
  if (!ids.length) return null;
  const n = await Notification.create({ title, body, kind, link, audience: 'users', userIds: ids, auto: true });
  const io = require('../lib/chat').getIo();
  if (io) for (const id of ids) io.to(`user:${id}`).emit('notify', { id: String(n._id), title, body, kind, link });
  return n;
}

module.exports = { Notification, NotificationRead, visibleTo, unreadCount, notify };
