import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/**/*.test.js'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.js'],
      // Canvas drawing and DOM wiring are exercised in the browser and the container smoke test.
      exclude: ['src/main.js', 'src/render.js'],
      reporter: ['text', 'text-summary'],
      thresholds: { lines: 95, functions: 95, branches: 90, statements: 95 },
    },
  },
});
