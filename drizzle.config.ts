import "dotenv/config";
import { defineConfig } from "drizzle-kit";

// Same connection string as the app (src/db/index.ts), read from DATABASE_URL or .env.
export default defineConfig({
  dialect: "mysql",
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dbCredentials: {
    url: process.env.DATABASE_URL || "mysql://root:root@127.0.0.1:3306/app_db",
  },
});
