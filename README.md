# HRD

Next.js app backed by MariaDB (10.11+) through Drizzle ORM.

## Database setup

```sql
CREATE DATABASE app_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
```

Set the connection string in `.env` (used by the app):

```
DATABASE_URL=mysql://user:password@127.0.0.1:3306/app_db
```

drizzle-kit reads the same `DATABASE_URL` (from the environment or `.env`). Create the tables with the migrations in `drizzle/` and, for development, seed demo data:

```bash
npm run db:migrate
npm run dev          # then: curl -X POST http://localhost:3000/api/seed
```

After editing `src/db/schema.ts`, run `npm run db:generate` and commit the new file in `drizzle/` (a unit test fails if you forget, or if the migration drops a parent table before its child tables: reorder the statements by hand). A database created earlier with `drizzle-kit push` needs `npm run db:baseline` once: see docs/tecnica/database.md.

Seeding in production requires `ALLOW_SEED=true` and `SEED_DEMO_PASSWORD`; set `SESSION_SECRET` (32+ characters) for sessions.

## Permessi sui piani di sviluppo

Le regole stanno in `src/lib/plan-permissions.ts`; il server le applica campo per campo e restituisce `permissions` con ogni piano, così i pulsanti della UI coincidono con ciò che l'API accetta. Il ruolo viene sempre dalla sessione (riletto dal DB a ogni richiesta), non da un selettore nella UI.

| Ruolo | Vede | Può modificare |
|---|---|---|
| employee | solo il proprio piano | livello di avanzamento degli obiettivi e propria firma |
| manager | il proprio piano e quelli dei propri employee | sul piano dei propri employee: avanzamento, firma manager, stato del piano, review |
| hr_director | tutti | tutto (incluse struttura del piano, obiettivi, budget, firme) |
| administrator | tutti | tutto |

## Documentazione

Documentazione tecnica e guida utente (in italiano) in [`docs/`](docs/README.md). Test: [`tests/README.md`](tests/README.md).
