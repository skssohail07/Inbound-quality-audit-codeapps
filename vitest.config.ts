import { defineConfig } from 'vitest/config'

// Separate from vite.config.ts on purpose: unit tests don't need the Power Apps plugin.
// Test files are never imported by the app, so they are not in the production bundle.
export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
})
