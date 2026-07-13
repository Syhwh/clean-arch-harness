import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
      // CI gate: fails the build when coverage regresses below this floor.
      thresholds: {
        lines: 75,
        statements: 75,
        functions: 70,
        branches: 60,
      },
    },
  },
});
