import mongoose from 'mongoose';
import { afterAll, beforeAll, describe } from 'vitest';

const uri = process.env.MONGODB_URI;

/**
 * `describeIntegration` runs the suite only when MONGODB_URI points at a
 * replica set; otherwise it skips loudly so a missing database never passes
 * silently as green. Each suite connects once and can clear collections
 * between tests.
 */
export const describeIntegration: typeof describe = uri
  ? describe
  : (((name: string) => {
      console.warn(
        `[itest] skipping "${name}": set MONGODB_URI to a replica set to run integration tests.`,
      );
      return describe.skip(name, () => {});
    }) as unknown as typeof describe);

export const connectIntegrationDb = (): void => {
  beforeAll(async () => {
    await mongoose.connect(uri as string);
  });
  afterAll(async () => {
    await mongoose.disconnect();
  });
};

export const clearCollections = async (...names: string[]): Promise<void> => {
  const db = mongoose.connection.db;
  if (!db) throw new Error('Integration database is not connected.');
  await Promise.all(
    names.map((name) => db.collection(name).deleteMany({}).catch(() => undefined)),
  );
};
