import { defineConfig } from "vitest/config";
import path from "node:path";

// API tests: HTTP calls against a running app with a seeded MariaDB. Run with `npm run test:api`
// (see tests/README.md). Files run one after the other because they share, and reseed, one database.
export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname, "src") } },
  test: {
    environment: "node",
    include: ["tests/api/**/*.test.ts"],
    globalSetup: ["tests/api/global-setup.ts"],
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
