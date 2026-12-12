import mongoose from 'mongoose';

const messageSchema = new mongoose.Schema({
  sender: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  receiver: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  content: { type: String, required: true, maxlength: 4000 },
  messageType: { type: String, enum: ['text', 'emoji'], default: 'text' },
  delivered: { type: Boolean, default: false }, read: { type: Boolean, default: false },
  deliveredAt: Date, readAt: Date, clientMessageId: { type: String, required: true }
}, { timestamps: true });
messageSchema.index({ sender: 1, receiver: 1, createdAt: -1 });
messageSchema.index({ sender: 1 });
messageSchema.index({ receiver: 1 });
messageSchema.index({ createdAt: -1 });
messageSchema.index({ sender: 1, receiver: 1, clientMessageId: 1 }, { unique: true });
messageSchema.index({ receiver: 1, read: 1 });
export default mongoose.model('Message', messageSchema);
