const mongoose = require('mongoose');

// One message in the community chat. Author name and role are copied in when the
// message is sent, so the chat never needs to look up (or expose) user records.
const reactionSchema = new mongoose.Schema(
  {
    emoji: { type: String, required: true },
    users: { type: [mongoose.Schema.Types.ObjectId], default: [] },
  },
  { _id: false }
);

const chatMessageSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    // 'global' (the community chat) or 'team:<teamId>' (a team's own chat)
    room: { type: String, default: 'global' },
    name: { type: String, default: '' },
    role: { type: String, default: 'student' },
    // Author's profile picture file, kept in step when they change it (routes/avatars.js).
    avatar: { type: String, default: null },
    text: { type: String, default: '' },
    // Uploaded photo (e.g. a question from a book): file name under uploads/chat/.
    image: {
      type: new mongoose.Schema({ file: String, w: Number, h: Number }, { _id: false }),
      default: null,
    },
    // A question shared from a test paper or chapter (copied from the question bank).
    question: {
      type: new mongoose.Schema({ qid: String, q: String, full: String, answer: String, source: String }, { _id: false }),
      default: null,
    },
    // A challenge result or invitation posted to a team chat by the system.
    system: { type: String, default: '' },
    // "Doubt" messages are questions asking for help; they get a badge and an answer count.
    doubt: { type: Boolean, default: false },
    // A short copy of the message being replied to, so replies still make sense if it is deleted.
    replyTo: {
      type: new mongoose.Schema(
        { id: mongoose.Schema.Types.ObjectId, name: String, text: String, image: Boolean, removed: Boolean },
        { _id: false }
      ),
      default: null,
    },
    replies: { type: Number, default: 0 },
    reactions: { type: [reactionSchema], default: [] },
    deleted: { type: Boolean, default: false },
    deletedBy: { type: String, default: '' }, // 'author' | 'admin'
    reports: { type: [mongoose.Schema.Types.ObjectId], default: [] },
    // Earlier versions of an edited message, oldest first. Admins only; students see just the
    // current text with an "edited" label.
    edits: {
      type: [new mongoose.Schema({ text: String, at: Date }, { _id: false })],
      default: [],
    },
    editedAt: { type: Date, default: null },
    // What a deleted message said, kept for the admins only (students just see "deleted").
    // The photo is moved to uploads/chat/removed/ so it can no longer be fetched by students.
    removed: {
      type: new mongoose.Schema(
        {
          text: String,
          image: { type: new mongoose.Schema({ file: String, w: Number, h: Number }, { _id: false }), default: null },
          reactions: { type: [reactionSchema], default: [] },
          at: Date,
          by: mongoose.Schema.Types.ObjectId, // who removed it (the author or an admin)
        },
        { _id: false }
      ),
      default: null,
    },
  },
  { timestamps: true }
);
chatMessageSchema.index({ createdAt: -1 });
chatMessageSchema.index({ room: 1, createdAt: -1 });
chatMessageSchema.index({ 'reports.0': 1, createdAt: -1 });
chatMessageSchema.index({ deleted: 1, createdAt: -1 });
chatMessageSchema.index({ 'replyTo.id': 1 });
chatMessageSchema.index({ editedAt: -1 });

module.exports = mongoose.model('ChatMessage', chatMessageSchema);
