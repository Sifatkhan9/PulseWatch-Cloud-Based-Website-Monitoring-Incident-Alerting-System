import mongoose from 'mongoose';
import { env } from './env.js';
import { logger } from '../utils/logger.js';

let listenersRegistered = false;

function registerConnectionListeners() {
  if (listenersRegistered) return;
  listenersRegistered = true;

  mongoose.connection.on('connected', () => {
    logger.info('MongoDB', `Connected to ${mongoose.connection.host}:${mongoose.connection.port}/${mongoose.connection.name}`);
  });

  mongoose.connection.on('error', (error) => {
    logger.error('MongoDB', 'Connection error', error.message);
  });

  mongoose.connection.on('disconnected', () => {
    logger.warn('MongoDB', 'Disconnected');
  });
}

export async function connectDatabase() {
  registerConnectionListeners();

  try {
    await mongoose.connect(env.MONGODB_URI, {
      serverSelectionTimeoutMS: 5000,
    });
  } catch (error) {
    logger.error('MongoDB', 'Initial connection failed', error.message);
    throw error;
  }
}

export async function disconnectDatabase() {
  if (mongoose.connection.readyState === 0) return;
  await mongoose.disconnect();
  logger.info('MongoDB', 'Gracefully disconnected');
}

export async function checkDatabaseHealth() {
  if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) {
    return 'disconnected';
  }

  try {
    await mongoose.connection.db.admin().ping();
    return 'connected';
  } catch {
    return 'disconnected';
  }
}
