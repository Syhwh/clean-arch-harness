import mongoose from 'mongoose';
import { env } from '../../config/env.js';
import { logger } from '../../shared/logger/logger.js';

export async function connectDatabase(): Promise<void> {
  await mongoose.connect(env.MONGODB_URI);
  logger.info({ database: mongoose.connection.name }, 'MongoDB connected');
}

/**
 * The outbox pattern depends on multi-document transactions, which MongoDB
 * only supports on replica sets. Failing at boot with a clear message beats
 * failing at the first write with an opaque driver error.
 */
export async function assertTransactionSupport(): Promise<void> {
  const admin = mongoose.connection.db?.admin();
  const hello = (await admin?.command({ hello: 1 })) as { setName?: string } | undefined;

  if (!hello?.setName) {
    throw new Error(
      'MongoDB is not running as a replica set, but transactions require one. ' +
        'Locally: start mongod with --replSet rs0 and run rs.initiate() ' +
        '(docker-compose.yml already does this).',
    );
  }
}

export async function disconnectDatabase(): Promise<void> {
  await mongoose.disconnect();
}
