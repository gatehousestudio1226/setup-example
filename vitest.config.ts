import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    include: ['tests/**/*.test.ts'],
    // Every test file gets its own empty database in memory.
    env: { ORDER_DESK_DB: ':memory:' },
  },
})
