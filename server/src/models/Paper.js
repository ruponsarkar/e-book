const mongoose = require('mongoose');

// A question paper built from the question bank (lib/bank.js).
//   mock:      an exam mock test, open any time (retakes allowed; the first sitting is ranked)
//   live:      a scheduled test everyone sits in the same window; answers and ranks after it ends
//   challenge: the paper of one team challenge (see Challenge.js)
// Each question is a frozen copy, so editing a book never changes a paper already taken.
const paperQuestionSchema = new mongoose.Schema(
  { qid: String, book: String, topic: String, level: String, answer: String, q: String, full: String },
  { _id: false }
);

const paperSchema = new mongoose.Schema(
  {
    kind: { type: String, enum: ['mock', 'live', 'challenge'], required: true, index: true },
    title: { type: String, required: true },
    description: { type: String, default: '' },
    exam: { type: String, default: '' }, // exam key (lib/exams.js): its tagged questions are used
    // Who the paper is for, in the app's test list (students pick exams in a filter):
    //   exam: listed for everyone; first for students who picked `exam`
    //   all:  listed for everyone; first for every student who picked any exam
    //   only: listed only while `exam` is picked in the filter (not under All / Others)
    // A paper with no exam ("Any exam") is always 'all'. A direct link opens any published paper.
    audience: { type: String, enum: ['exam', 'all', 'only'], default: 'exam' },
    questions: { type: [paperQuestionSchema], default: [] },
    minutes: { type: Number, default: 30 },
    negative: { type: Number, default: 0.25 }, // marks taken off per wrong answer
    // Free sample: open to free accounts even when mock/live tests are Premium.
    free: { type: Boolean, default: false },
    status: { type: String, enum: ['draft', 'published', 'archived'], default: 'draft', index: true },
    // live tests: may be started from startsAt until endsAt; results are shown after endsAt
    startsAt: { type: Date, default: null },
    endsAt: { type: Date, default: null },
    // how it was built, so the admin can regenerate it
    spec: {
      type: new mongoose.Schema(
        { mode: String, subjects: [{ book: String, count: Number, _id: false }], count: Number, levels: [String] },
        { _id: false }
      ),
      default: null,
    },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    challenge: { type: mongoose.Schema.Types.ObjectId, ref: 'Challenge', default: null },
    publishedAt: { type: Date, default: null },
    notifiedAt: { type: Date, default: null }, // live test reminder sent
  },
  { timestamps: true }
);
paperSchema.index({ kind: 1, status: 1, startsAt: -1 });

// One sitting of a paper. The server keeps the clock: answers after the deadline are not accepted,
// and a sitting left open past its deadline is submitted with the answers saved so far.
const attemptSchema = new mongoose.Schema(
  {
    paper: { type: mongoose.Schema.Types.ObjectId, ref: 'Paper', required: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    kind: { type: String, default: 'mock' },
    challenge: { type: mongoose.Schema.Types.ObjectId, default: null },
    side: { type: String, default: '' }, // challenge: 'from' | 'to'
    n: { type: Number, default: 1 }, // 1 = first sitting (the one that is ranked)
    status: { type: String, enum: ['in_progress', 'submitted'], default: 'in_progress' },
    answers: { type: Map, of: String, default: {} },
    startedAt: { type: Date, default: Date.now },
    deadline: { type: Date, required: true },
    submittedAt: { type: Date, default: null },
    seconds: { type: Number, default: 0 }, // time taken
    total: { type: Number, default: 0 },
    correct: { type: Number, default: 0 },
    wrong: { type: Number, default: 0 },
    skipped: { type: Number, default: 0 },
    marks: { type: Number, default: 0 },
    percent: { type: Number, default: 0 },
    auto: { type: Boolean, default: false }, // submitted by the server when time ran out
  },
  { timestamps: true }
);
attemptSchema.index({ paper: 1, user: 1, n: 1 }, { unique: true });
attemptSchema.index({ paper: 1, status: 1, n: 1, marks: -1, seconds: 1 });
attemptSchema.index({ user: 1, submittedAt: -1 });
attemptSchema.index({ status: 1, deadline: 1 });

module.exports = {
  Paper: mongoose.model('Paper', paperSchema),
  PaperAttempt: mongoose.model('PaperAttempt', attemptSchema),
};
