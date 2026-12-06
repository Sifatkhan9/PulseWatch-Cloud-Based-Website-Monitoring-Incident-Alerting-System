import mongoose from 'mongoose';
import { env } from './env.js';

let listenersRegistered = false;

function registerListeners() {
  if (listenersRegistered) return;
  listenersRegistered = true;

  mongoose.connection.on('connected', () => {
    console.log(
      `[${new Date().toISOString()}] [INFO] [Worker:MongoDB] Connected to ${mongoose.connection.host}:${mongoose.connection.port}/${mongoose.connection.name}`
    );
  });

  mongoose.connection.on('error', (error) => {
    console.error(
      `[${new Date().toISOString()}] [ERROR] [Worker:MongoDB] Connection error: ${error.message}`
    );
  });

  mongoose.connection.on('disconnected', () => {
    console.warn(`[${new Date().toISOString()}] [WARN] [Worker:MongoDB] Disconnected`);
  });
}

export async function connectWorkerDatabase(uri = env.MONGODB_URI) {
  registerListeners();
  if (mongoose.connection.readyState === 1) return mongoose.connection;

  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
  return mongoose.connection;
}

export async function disconnectWorkerDatabase() {
  if (mongoose.connection.readyState === 0) return;
  await mongoose.disconnect();
  console.log(`[${new Date().toISOString()}] [INFO] [Worker:MongoDB] Gracefully disconnected`);
}
