import { defineConfig } from 'vitest/config';

/**
 * Integration tests run against a real MongoDB replica set (the semantics
 * that mocked unit tests cannot verify: transactions, conditional updates,
 * optimistic concurrency, index behaviour). They are opt-in via MONGODB_URI
 * and are wired into the CI job that already has Mongo. `*.itest.ts` is a
 * disjoint pattern from the unit suite's `*.test.ts`.
 */
export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.itest.ts'],
    // Transactions and index builds are slower than unit tests.
    testTimeout: 30_000,
    hookTimeout: 30_000,
    // Each file manages its own collections; keep them from colliding.
    fileParallelism: false,
  },
});
