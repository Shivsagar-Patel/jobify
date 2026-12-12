import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import Message from '../models/Message.js';
import { z } from 'zod';
import { isAuthorizedUsername, peerUsername } from '../utils/authorization.js';

export function attachChat(io) {
  const active = new Map();
  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.headers.cookie?.split('; ').find(v => v.startsWith('jobify_session='))?.split('=').slice(1).join('=');
      if (!token) throw new Error('Unauthorized');
      const payload = jwt.verify(decodeURIComponent(token), process.env.JWT_SECRET);
      const user = await User.findById(payload.sub).select('_id username').lean();
      if (!user || !isAuthorizedUsername(user.username)) throw new Error('Unauthorized'); socket.data.user = user; next();
    } catch { next(new Error('Unauthorized')); }
  });
  io.on('connection', async socket => {
    const user = socket.data.user;
    const peerName = peerUsername(user.username);
    const peer = await User.findOne({ username: peerName }).select('_id').lean();
    if (!peer) return socket.disconnect(true);
    const room = [String(user._id), String(peer._id)].sort().join(':'); socket.join(room);
    const count = active.get(String(user._id)) || 0; active.set(String(user._id), count + 1);
    await User.updateOne({ _id: user._id }, { isOnline: true });
    if ((active.get(String(peer._id)) || 0) > 0) socket.emit('user_online', { userId: String(peer._id) });
    socket.to(room).emit('user_online', { userId: String(user._id) });
    socket.on('send_message', async (payload, ack = () => {}) => {
      try {
        const parsed = z.object({ content: z.string().trim().min(1).max(4000), clientMessageId: z.string().min(8).max(100), messageType: z.enum(['text', 'emoji']).optional() }).parse(payload);
        const message = await Message.findOneAndUpdate({ sender: user._id, receiver: peer._id, clientMessageId: parsed.clientMessageId }, { $setOnInsert: { sender: user._id, receiver: peer._id, ...parsed } }, { upsert: true, new: true, setDefaultsOnInsert: true }).lean();
        io.to(room).emit('receive_message', message); ack({ success: true, message });
        const online = (active.get(String(peer._id)) || 0) > 0;
        if (online) { await Message.updateOne({ _id: message._id }, { delivered: true, deliveredAt: new Date() }); io.to(socket.id).emit('message_delivered', { id: message._id }); }
      } catch { ack({ success: false, message: 'Could not send message' }); }
    });
    socket.on('typing', () => socket.to(room).emit('user_typing', { userId: String(user._id) }));
    socket.on('join_chat', ({ userId } = {}, ack = () => {}) => {
      if (userId && userId !== String(peer._id)) return ack({ success: false, message: 'Conversation not allowed' });
      ack({ success: true });
    });
    socket.on('stop_typing', () => socket.to(room).emit('user_stop_typing', { userId: String(user._id) }));
    socket.on('mark_read', async ({ id } = {}, ack = () => {}) => {
      if (!id) return ack({ success: false });
      const msg = await Message.findOneAndUpdate({ _id: id, receiver: user._id }, { read: true, delivered: true, readAt: new Date(), deliveredAt: new Date() }, { new: true }).lean();
      if (msg) { io.to(room).emit('message_read', { id: String(msg._id), readAt: msg.readAt }); ack({ success: true }); } else ack({ success: false });
    });
    socket.on('disconnect', async () => {
      const remaining = Math.max((active.get(String(user._id)) || 1) - 1, 0);
      if (remaining) active.set(String(user._id), remaining);
      else { active.delete(String(user._id)); await User.updateOne({ _id: user._id }, { isOnline: false, lastSeen: new Date() }); socket.to(room).emit('user_offline', { userId: String(user._id), lastSeen: new Date() }); }
    });
  });
}
