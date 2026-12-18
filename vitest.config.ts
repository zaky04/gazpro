import { defineConfig } from 'vitest/config';

// Configuration séparée de vite.config.ts : pas de plugin PWA ni Tailwind pour les tests.
export default defineConfig({
  esbuild: { jsx: 'automatic' },
  test: {
    environment: 'node',
    setupFiles: ['fake-indexeddb/auto'],
    include: ['tests/**/*.test.{ts,tsx}'],
    testTimeout: 20000,
  },
});
