import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { connectDatabase } from '../src/config/database.js';
import User from '../src/models/User.js';

await connectDatabase();
const entries = [[process.env.CHAT_USER_1, process.env.CHAT_PASSWORD_1], [process.env.CHAT_USER_2, process.env.CHAT_PASSWORD_2]];
if (entries.some(([u, p]) => !u || !p) || entries[0][0] === entries[1][0]) throw new Error('Set two distinct CHAT_USER and CHAT_PASSWORD environment variable pairs');
for (const [username, password] of entries) {
  const passwordHash = await bcrypt.hash(password, 12);
  await User.updateOne({ username }, { $set: { passwordHash } }, { upsert: true });
}
await User.deleteMany({ username: { $nin: entries.map(([username]) => username) } });
console.log('Seeded the two authorized Jobify chat users.');
process.exit(0);
