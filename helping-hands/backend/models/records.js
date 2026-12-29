const mongoose = require('mongoose');
const { Schema } = mongoose;
const text = (max, required = false) => ({ type: String, trim: true, maxlength: max, required });
const donationSchema = new Schema({
  donorAccountId: { type: Schema.Types.ObjectId, immutable: true },
  collectionRequestId: { type: String, maxlength:36, immutable:true },
  requestDetails: text(800),
  fulfillmentStatus: { type:String, enum:['pending','scheduled','collected','completed','cancelled'] },
  scheduledFor: Date,
  fulfillmentUpdatedAt: Date,
  fulfillmentUpdatedBy: { type: Schema.Types.ObjectId, select:false },
  receiptId: { type: String, unique: true, immutable: true, default: function() { return 'HH-' + String(this._id); } },
  type: { type: String, enum: ['Money', 'Food', 'Blood', 'Clothes'], required: true },
  donorName: text(120, true),
  donorEmail: { ...text(254, true), lowercase: true },
  phone: text(30),
  address: text(300),
  amount: { type: Number, min: 0, required: true },
  amountPaise: { type: Number, min: 0, required: true },
  currency: { type: String, enum: ['INR'], default: 'INR' },
  status: { type: String, enum: ['pending', 'paid', 'test_paid', 'requested', 'failed', 'cancelled', 'order_failed'], required: true },
  gatewayMode: { type: String, enum: ['test', 'live'] },
  razorpayOrderId: text(100),
  razorpayPaymentId: text(100),
  confirmedAt: Date
}, { timestamps: true, collection: 'donations' });
donationSchema.index({ razorpayOrderId: 1 }, { unique: true, sparse: true });
donationSchema.index({ razorpayPaymentId: 1 }, { unique: true, sparse: true });
donationSchema.index({ donorEmail: 1, status: 1, createdAt: -1 });
donationSchema.index({ donorAccountId: 1, status: 1, createdAt: -1 }, {sparse:true});
donationSchema.index({ collectionRequestId: 1 }, {unique:true,sparse:true});
donationSchema.index({ status: 1, gatewayMode: 1 });
const volunteerSchema = new Schema({
  accountId: { type: Schema.Types.ObjectId, immutable: true },
  name: text(120, true),
  email: { ...text(254, true), lowercase: true, unique: true },
  phone: text(30, true),
  location: text(300, true),
  availability: { type: String, enum: ['weekdays', 'weekends', 'both', 'flexible'], required: true },
  skills: [{ type: String, maxlength: 80 }],
  message: text(2000),
  status: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending' },
  reviewedAt: Date,
  reviewedBy: { type: Schema.Types.ObjectId, select: false }
}, { timestamps: true, collection: 'hhvolunteerregistrations' });
volunteerSchema.index({ accountId: 1 }, { unique: true, sparse: true });
const contactSchema = new Schema({
  name: text(120, true), email: { ...text(254, true), lowercase: true },
  subject: text(200), message: text(5000, true)
}, { timestamps: true, collection: 'hhcontactmessages' });
const Donation = mongoose.model('HHDonation', donationSchema);
const Volunteer = mongoose.model('HHVolunteerRegistration', volunteerSchema);
const Contact = mongoose.model('HHContactMessage', contactSchema);
const initializeRecords = () => Promise.all([Donation.init(), Volunteer.init(), Contact.init()]);
module.exports = { Donation, Volunteer, Contact, initializeRecords };
