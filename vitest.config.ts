import { defineConfig } from "vitest/config";
import path from "node:path";

// Unit tests: pure logic, no database and no running server. Run with `npm test`.
export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname, "src") } },
  test: {
    environment: "node",
    include: ["tests/unit/**/*.test.ts"],
    env: { SESSION_SECRET: "unit-test-secret-unit-test-secret-0123456789" },
  },
});
