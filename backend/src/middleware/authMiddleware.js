import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import { isAuthorizedUsername } from '../utils/authorization.js';

export async function requireAuth(req, res, next) {
  try {
    const token = req.cookies?.jobify_session;
    if (!token) return res.status(401).json({ success: false, message: 'Authentication required' });
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(payload.sub).select('_id username avatar').lean();
    if (!user || !isAuthorizedUsername(user.username)) return res.status(401).json({ success: false, message: 'Session expired' });
    req.user = user;
    next();
  } catch { res.status(401).json({ success: false, message: 'Session expired' }); }
}
