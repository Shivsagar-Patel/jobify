import 'dotenv/config';
import { app } from '../src/app.js';
import { connectDatabase } from '../src/config/database.js';
import User from '../src/models/User.js';
import Message from '../src/models/Message.js';


let initialization;

async function initialize() {
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
    throw new Error('JWT_SECRET must contain at least 32 characters');
  }

  await connectDatabase();
  await Promise.all([User.init(), Message.init()]);
}

export default async function handler(req, res) {
  initialization ??= initialize().catch(error => {
    initialization = undefined;
    throw error;
  });
  await initialization;
  return app(req, res);
}
