const mongoose = require('mongoose');
const { Schema } = mongoose;
const text = max => ({ type: String, required: true, trim: true, maxlength: max, immutable: true });
const schema = new Schema({
  requestId: { ...text(36), unique: true }, // stable client request ID; retry does not duplicate
  eventId: { type: Schema.Types.ObjectId, immutable: true },
  eventTitle: { type: String, maxlength: 120, immutable:true },
  applicationId: { type: Schema.Types.ObjectId, required: true, immutable: true },
  accountId: { type: Schema.Types.ObjectId, required: true, immutable: true },
  createdBy: { type: Schema.Types.ObjectId, required: true, immutable: true },
  volunteerName: text(120),
  kind: { type: String, enum: ['task', 'emergency'], required: true, immutable: true },
  category: { type: String, enum: ['blood', 'food', 'clothes', 'other'], required: true, immutable: true },
  title: text(120),
  description: text(1500),
  location: text(300),
  urgency: { type: String, enum: ['low', 'medium', 'high'], required: true, immutable: true },
  status: { type: String, enum: ['pending', 'accepted', 'declined', 'completed', 'acknowledged', 'cancelled'], default: 'pending' },
  respondedAt: Date,
  completedAt: Date,
  cancelledAt: Date
}, { timestamps: true, collection: 'hhassignments' });
schema.index({ accountId: 1, createdAt: -1 });
schema.index({ createdAt: -1 });
schema.index({ eventId: 1, status: 1 }, { sparse: true });
const Assignment = mongoose.model('HHAssignment', schema);
module.exports = { Assignment, initializeAssignments: () => Assignment.init() };
