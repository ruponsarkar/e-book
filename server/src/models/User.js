const mongoose = require('mongoose');

// Only one session is active per user. A new login replaces it,
// and every request checks that the token's session id is still the active one.
const activeSessionSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    deviceId: { type: String, required: true },
    deviceName: { type: String, default: '' },
    platform: { type: String, default: '' },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const userSchema = new mongoose.Schema(
  {
    name: { type: String, default: '' },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ['student', 'admin'], default: 'student' },
    // Slugs of the books this user may read. Admins can read every book.
    books: { type: [String], default: [] },
    disabled: { type: Boolean, default: false },
    activeSession: { type: activeSessionSchema, default: null },
    // Admins also get one browser session for the admin panel, separate from their phone.
    webSession: { type: activeSessionSchema, default: null },
    lastSeenAt: { type: Date, default: null },
    // Muted students can read the community chat but not post in it.
    chatMuted: { type: Boolean, default: false },
    // Profile picture file name in uploads/avatars/ (256×256 JPEG), or null.
    avatar: { type: String, default: null },
    phone: { type: String, default: '' },
    // Exam the student is preparing for (an exam key from the admin's exam list), used to
    // pick mock tests and auto-generated papers for them.
    exam: { type: String, default: '' },
    // How the account was made: 'app' (signed up in the app), 'admin' or 'website'.
    source: { type: String, default: 'admin' },
    // Premium: active while premiumUntil is in the future (see lib/premium.js).
    premiumUntil: { type: Date, default: null },
    premiumPlan: { type: String, default: '' },
  },
  { timestamps: true }
);

userSchema.index({ name: 1 });
userSchema.index({ premiumUntil: 1 });

module.exports = mongoose.model('User', userSchema);
