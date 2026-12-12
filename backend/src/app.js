import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import { rateLimit } from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import User from './models/User.js';
import Message from './models/Message.js';
import { requireAuth } from './middleware/authMiddleware.js';
import { isAuthorizedUsername, peerUsername } from './utils/authorization.js';


export const app = express();
let socketServer;
export function setSocketServer(io) { socketServer = io; }
const allowedOrigins = [...new Set([...(process.env.FRONTEND_URL || 'http://localhost:3000').split(',').map(v => v.trim()), 'https://frontend-mu-fawn-19.vercel.app'])];
app.use(helmet());
app.use(cors({ origin(origin, cb) { if (!origin || allowedOrigins.includes(origin)) cb(null, true); else cb(new Error('Origin not allowed')); }, credentials: true }));
app.use(compression()); app.use(express.json({ limit: '16kb' })); app.use(cookieParser());
app.use('/api', rateLimit({ windowMs: 15 * 60 * 1000, limit: 300, standardHeaders: true, legacyHeaders: false }));
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false });
const cookieOptions = { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'strict', path: '/', maxAge: 7 * 24 * 60 * 60 * 1000 };
app.use((req, res, next) => {
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.path.startsWith('/api/')) {
    const origin = req.get('origin');
    if (!origin || !allowedOrigins.includes(origin)) return res.status(403).json({ success: false, message: 'Request origin not allowed' });
  }
  next();
});

app.get('/', (_req, res) => res.json({ success: true, message: 'Jobify API connected', status: 'ok' }));
app.get('/api/health', (_req, res) => res.json({ success: true, data: { status: 'ok' } }));
app.post('/api/auth/login', authLimiter, async (req, res) => {
  const parsed = z.object({ username: z.string().trim().min(1).max(80), password: z.string().min(1).max(200) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ success: false, message: 'Enter your username and password' });
  const user = await User.findOne({ username: parsed.data.username }).select('+passwordHash');
  if (!isAuthorizedUsername(parsed.data.username)) return res.status(401).json({ success: false, message: 'Invalid username or password' });
  if (!user || !(await bcrypt.compare(parsed.data.password, user.passwordHash))) return res.status(401).json({ success: false, message: 'Invalid username or password' });
  const token = jwt.sign({}, process.env.JWT_SECRET, { subject: user.id, expiresIn: '7d', issuer: 'jobify' });
  res.cookie('jobify_session', token, cookieOptions).json({ success: true, data: { user: { id: user.id, username: user.username, avatar: user.avatar } } });
});
app.post('/api/auth/logout', (_req, res) => res.clearCookie('jobify_session', { ...cookieOptions, maxAge: undefined }).json({ success: true, data: null }));
app.get('/api/auth/me', requireAuth, (req, res) => res.json({ success: true, data: { user: req.user } }));
app.get('/api/users/chat-user', requireAuth, async (req, res) => {
  const otherUsername = peerUsername(req.user.username);
  const user = await User.findOne({ username: otherUsername }).select('_id username avatar isOnline lastSeen').lean();
  res.json({ success: true, data: { user } });
});
app.get('/api/messages', requireAuth, async (req, res) => {
  const limit = Math.min(Math.max(parseInt(req.query.limit || '40', 10) || 40, 1), 100);
  const filter = { $or: [{ sender: req.user._id }, { receiver: req.user._id }] };
  if (req.query.before && !Number.isNaN(Date.parse(req.query.before))) filter.createdAt = { $lt: new Date(req.query.before) };
  const docs = await Message.find(filter).sort({ createdAt: -1 }).limit(limit + 1).lean();
  const hasMore = docs.length > limit; docs.length = Math.min(docs.length, limit);
  res.json({ success: true, data: { messages: docs.reverse(), hasMore } });
});
app.post('/api/messages', requireAuth, async (req, res) => {
  const parsed = z.object({ content: z.string().trim().min(1).max(4000), clientMessageId: z.string().min(8).max(100), messageType: z.enum(['text', 'emoji']).optional() }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ success: false, message: 'Invalid message' });
  const otherUsername = peerUsername(req.user.username);
  const receiver = await User.findOne({ username: otherUsername }).select('_id').lean();
  if (!receiver) return res.status(503).json({ success: false, message: 'Chat is not configured' });
  const message = await Message.findOneAndUpdate({ sender: req.user._id, receiver: receiver._id, clientMessageId: parsed.data.clientMessageId }, { $setOnInsert: { sender: req.user._id, receiver: receiver._id, ...parsed.data } }, { upsert: true, new: true, setDefaultsOnInsert: true }).lean();
  res.status(201).json({ success: true, data: { message } });
});
app.patch('/api/messages/:id/read', requireAuth, async (req, res) => {
  const message = await Message.findOneAndUpdate({ _id: req.params.id, receiver: req.user._id }, { $set: { read: true, delivered: true, readAt: new Date(), deliveredAt: new Date() } }, { new: true }).lean();
  if (!message) return res.status(404).json({ success: false, message: 'Message not found' });
  res.json({ success: true, data: { message } });
});
app.delete('/api/messages/conversation', requireAuth, async (req, res) => {
  const otherUsername = peerUsername(req.user.username);
  const peer = await User.findOne({ username: otherUsername }).select('_id').lean();
  if (!peer) return res.status(503).json({ success: false, message: 'Conversation is not available' });
  const result = await Message.deleteMany({
    $or: [
      { sender: req.user._id, receiver: peer._id },
      { sender: peer._id, receiver: req.user._id }
    ]
  });
  const room = [String(req.user._id), String(peer._id)].sort().join(':');
  socketServer?.to(room).emit('conversation_cleared');
  res.json({ success: true, data: { deletedCount: result.deletedCount } });
});
app.delete('/api/messages/:id', requireAuth, async (req, res) => {
  const otherUsername = peerUsername(req.user.username);
  const peer = await User.findOne({ username: otherUsername }).select('_id').lean();
  if (!peer) return res.status(503).json({ success: false, message: 'Conversation is not available' });
  const result = await Message.deleteOne({
    _id: req.params.id,
    $or: [
      { sender: req.user._id, receiver: peer._id },
      { sender: peer._id, receiver: req.user._id }
    ]
  });
  if (!result.deletedCount) return res.status(404).json({ success: false, message: 'Message not found' });
  const room = [String(req.user._id), String(peer._id)].sort().join(':');
  socketServer?.to(room).emit('message_deleted', { id: req.params.id });
  res.json({ success: true, data: null });
});
app.use((err, _req, res, _next) => { console.error(err); res.status(500).json({ success: false, message: 'Something went wrong' }); });
