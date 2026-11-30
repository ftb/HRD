import "dotenv/config";
import { seedDatabase } from "../src/lib/seed-data";

async function main() {
  console.log("Starting database seeding...");
  await seedDatabase();
  console.log("Database seeded successfully!");
  process.exit(0);
}

main().catch((err) => {
  console.error("Seeding failed:", err);
  process.exit(1);
});
