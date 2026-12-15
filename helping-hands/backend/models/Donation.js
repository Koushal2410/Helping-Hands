const mongoose = require('mongoose');
const crypto = require('crypto');

const donationItemSchema = new mongoose.Schema({
  itemId: { type: Number, required: true },
  name: { type: String, required: true, trim: true },
  quantity: { type: Number, required: true, min: 1 },
  unitPrice: { type: Number, required: true, min: 1 }
}, { _id: false });

const donationSchema = new mongoose.Schema({
  receiptId: {
    type: String,
    unique: true,
    immutable: true,
    default: () => `RCP-HH-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`
  },
  type: { type: String, required: true, trim: true, maxlength: 80 },
  amount: { type: Number, required: true, min: 1 },
  currency: { type: String, required: true, enum: ['INR'], default: 'INR' },
  donorName: { type: String, required: true, trim: true, maxlength: 120 },
  donorEmail: { type: String, trim: true, lowercase: true, maxlength: 254 },
  items: { type: [donationItemSchema], default: [] },
  status: {
    type: String,
    enum: ['pending', 'paid', 'failed', 'cancelled', 'order_failed'],
    default: 'pending',
    index: true
  },
  razorpayOrderId: { type: String, unique: true, sparse: true },
  razorpayPaymentId: { type: String, unique: true, sparse: true },
  paidAt: { type: Date },
  failureReason: { type: String, maxlength: 500 }
}, { timestamps: true });

donationSchema.index({ createdAt: -1 });

module.exports = mongoose.models.Donation || mongoose.model('Donation', donationSchema);
