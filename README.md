# HRD

Next.js app backed by MariaDB (10.11+) through Drizzle ORM.

## Database setup

```sql
CREATE DATABASE app_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
```

Set the connection string in `.env` (used by the app and the seed script):

```
DATABASE_URL=mysql://user:password@127.0.0.1:3306/app_db
```

`drizzle.config.json` holds its own copy of the URL for drizzle-kit; keep it in sync, then create the tables and, for development, seed demo data:

```bash
npx drizzle-kit push
npm run dev          # then: curl -X POST http://localhost:3000/api/seed
```

Seeding in production requires `ALLOW_SEED=true` and `SEED_DEMO_PASSWORD`; set `SESSION_SECRET` (32+ characters) for sessions.
