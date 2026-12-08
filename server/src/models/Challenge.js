const mongoose = require('mongoose');

// A team challenges a student or another team to sit the same paper.
// pending → (accepted) active → completed, or declined / cancelled / expired.
// Each side's score is the average of its members' marks (only those who sat the paper);
// the higher average wins, then more members taking part, then the faster average time.
const sideSchema = new mongoose.Schema(
  {
    kind: { type: String, enum: ['team', 'user'], required: true },
    team: { type: mongoose.Schema.Types.ObjectId, ref: 'Team', default: null },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    name: { type: String, default: '' }, // copied for display
    // who may sit the paper for this side (members when the challenge was accepted)
    players: { type: [mongoose.Schema.Types.ObjectId], default: [] },
    // result
    score: { type: Number, default: null }, // average marks
    percent: { type: Number, default: null },
    sat: { type: Number, default: 0 },
    seconds: { type: Number, default: null },
  },
  { _id: false }
);

const challengeSchema = new mongoose.Schema(
  {
    from: { type: sideSchema, required: true }, // always a team
    to: { type: sideSchema, required: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    message: { type: String, default: '' },
    // paper settings: 'auto' = the system picks for the exam; 'subjects' = chosen subjects and counts
    spec: {
      type: new mongoose.Schema(
        { mode: String, exam: String, subjects: [{ book: String, count: Number, _id: false }], count: Number, minutes: Number },
        { _id: false }
      ),
      required: true,
    },
    paper: { type: mongoose.Schema.Types.ObjectId, ref: 'Paper', default: null },
    status: { type: String, enum: ['pending', 'active', 'completed', 'declined', 'cancelled', 'expired'], default: 'pending', index: true },
    acceptBy: { type: Date, required: true },
    acceptedAt: { type: Date, default: null },
    acceptedBy: { type: mongoose.Schema.Types.ObjectId, default: null },
    endsAt: { type: Date, default: null },
    winner: { type: String, enum: ['', 'from', 'to', 'draw'], default: '' },
    settledAt: { type: Date, default: null },
    cancelledBy: { type: String, default: '' }, // 'team' | 'admin'
  },
  { timestamps: true }
);
challengeSchema.index({ 'from.team': 1, createdAt: -1 });
challengeSchema.index({ 'to.team': 1, createdAt: -1 });
challengeSchema.index({ 'to.user': 1, createdAt: -1 });
challengeSchema.index({ status: 1, endsAt: 1 });

module.exports = mongoose.model('Challenge', challengeSchema);
