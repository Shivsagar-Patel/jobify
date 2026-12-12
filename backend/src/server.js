import 'dotenv/config';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { app, setSocketServer } from './app.js';
import { connectDatabase } from './config/database.js';
import { attachChat } from './sockets/chatSocket.js';
import User from './models/User.js';
import Message from './models/Message.js';

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) throw new Error('JWT_SECRET must contain at least 32 characters');
await connectDatabase();
await Promise.all([User.init(), Message.init()]);
await User.updateMany({ isOnline: true }, { $set: { isOnline: false, lastSeen: new Date() } });
const server = createServer(app);
const io = new Server(server, { cors: { origin: (process.env.FRONTEND_URL || 'http://localhost:3000').split(',').map(v => v.trim()), credentials: true }, maxHttpBufferSize: 1e5 });
setSocketServer(io);
attachChat(io);
const port = process.env.PORT || 4000;
server.listen(port, () => console.log(`Jobify API and Socket.IO listening on ${port}`));
