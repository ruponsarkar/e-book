const mongoose = require('mongoose');

// One Premium purchase (or a grant by the admin). Paid ones extend user.premiumUntil.
const subscriptionSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    plan: { type: String, default: '' }, // plan id
    planName: { type: String, default: '' },
    days: { type: Number, required: true },
    amount: { type: Number, default: 0 }, // paise
    status: { type: String, enum: ['pending', 'paid', 'failed', 'revoked'], default: 'pending', index: true },
    via: { type: String, enum: ['razorpay', 'admin'], default: 'razorpay' },
    orderId: { type: String, index: true, sparse: true },
    paymentId: { type: String, default: '' },
    method: { type: String, default: '' },
    payToken: { type: String, index: true, sparse: true }, // opens the payment page in a browser
    paidAt: { type: Date, default: null },
    startsAt: { type: Date, default: null },
    endsAt: { type: Date, default: null },
    note: { type: String, default: '' },
    grantedBy: { type: mongoose.Schema.Types.ObjectId, default: null },
  },
  { timestamps: true }
);
subscriptionSchema.index({ createdAt: -1 });

module.exports = mongoose.model('Subscription', subscriptionSchema);
