const mongoose = require('mongoose');

// A study team. The captain invites students (they accept or decline, like a friend request),
// or students ask to join and the captain accepts. Teams have their own chat room
// ("team:<id>") and can send and receive challenges.
const memberSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    role: { type: String, enum: ['captain', 'member'], default: 'member' },
    joinedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const teamSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    nameKey: { type: String, required: true, unique: true }, // lower-case name, so names are unique
    motto: { type: String, default: '' },
    color: { type: String, default: '#1f3a5f' },
    exam: { type: String, default: '' },
    open: { type: Boolean, default: true }, // shown in search; anyone may ask to join
    members: { type: [memberSchema], default: [] },
    stats: {
      played: { type: Number, default: 0 },
      won: { type: Number, default: 0 },
      lost: { type: Number, default: 0 },
      drawn: { type: Number, default: 0 },
      points: { type: Number, default: 0 }, // win 3, draw 1
    },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    disbanded: { type: Boolean, default: false, index: true },
    disbandedBy: { type: String, default: '' }, // 'captain' | 'admin'
  },
  { timestamps: true }
);
teamSchema.index({ 'members.user': 1 });
teamSchema.index({ 'stats.points': -1 });

// invite: the team asked the student · join: the student asked the team
const requestSchema = new mongoose.Schema(
  {
    team: { type: mongoose.Schema.Types.ObjectId, ref: 'Team', required: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    kind: { type: String, enum: ['invite', 'join'], required: true },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    message: { type: String, default: '' },
    status: { type: String, enum: ['pending', 'accepted', 'declined', 'cancelled'], default: 'pending' },
    answeredBy: { type: mongoose.Schema.Types.ObjectId, default: null },
    answeredAt: { type: Date, default: null },
  },
  { timestamps: true }
);
requestSchema.index({ team: 1, user: 1, status: 1 });
requestSchema.index({ user: 1, status: 1 });
requestSchema.index(
  { team: 1, user: 1 },
  { unique: true, partialFilterExpression: { status: 'pending' }, name: 'one_pending_request' }
);

module.exports = {
  Team: mongoose.model('Team', teamSchema),
  TeamRequest: mongoose.model('TeamRequest', requestSchema),
};
