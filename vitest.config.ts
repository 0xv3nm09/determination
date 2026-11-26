import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    setupFiles: ['./test/setup.ts'],
    environment: 'node',
    testTimeout: 30_000,
    // every test file gets fresh modules (and so a fresh database)
    isolate: true,
  },
});
