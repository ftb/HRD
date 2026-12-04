# Installazione e configurazione

## Requisiti

- Node.js (versione compatibile con Next.js 16 e `@types/node` 22)
- MariaDB 10.11 o successiva
- npm

## 1. Database

```sql
CREATE DATABASE app_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
```

Usare un database dedicato: le migrazioni e il seed lavorano sulle tabelle dell'applicazione e il seed **svuota tutte le tabelle** (vedere sotto).

## 2. Variabili d'ambiente

Creare un file `.env` nella radice del progetto (non va committato).

| Variabile | Obbligatoria | Descrizione |
|---|---|---|
| `DATABASE_URL` | sì (di fatto) | Stringa di connessione, es. `mysql://utente:password@127.0.0.1:3306/app_db`. Se manca, l'app usa `mysql://root:root@127.0.0.1:3306/app_db`. |
| `SESSION_SECRET` | in produzione | Segreto per firmare il cookie di sessione, almeno 32 caratteri. In produzione, senza, l'app rifiuta di avviare le sessioni. In sviluppo, se manca, viene generato un segreto casuale a ogni avvio (le sessioni si perdono al riavvio). |
| `ALLOW_SEED` | no | In produzione l'endpoint `POST /api/seed` è disabilitato salvo `ALLOW_SEED=true`. |
| `SEED_DEMO_PASSWORD` | in produzione, se si esegue il seed | Password (almeno 8 caratteri) assegnata a tutti gli account demo. In sviluppo, se manca, vale `password123`. È anche la password che la modalità demo mostra nella pagina di login. |
| `NEXT_PUBLIC_DEMO_MODE` | no | `true` abilita la modalità demo anche in produzione (da impostare **in fase di build**). In sviluppo la modalità demo è sempre attiva. |
| `APP_BASE_URL` | in produzione, per il recupero password | Indirizzo pubblico dell'app, senza barra finale (es. `https://hr.azienda.it`): serve a costruire il link nelle email. Non si usa l'intestazione `Host`. In sviluppo, se manca, vale `http://localhost:3000`. |
| `SMTP_URL` | in produzione, per il recupero password | Server di posta in forma `smtps://utente:password@smtp.azienda.it:465` (o `smtp://...:587`). Senza, in produzione l'invio fallisce (la richiesta di recupero risponde comunque 200 e l'errore va nel log del server). In sviluppo, senza `SMTP_URL`, il messaggio è stampato sulla console del server. |
| `MAIL_FROM` | no | Mittente delle email, es. `TalentForge <no-reply@azienda.it>`. |
| `MAIL_OUTBOX_DIR` | no (solo test) | Fuori produzione: scrive ogni email come file JSON in questa cartella invece di inviarla. Lo usano i test. |
| `CLIENT_IP_HEADER` | in produzione, per il limite per IP | Intestazione con cui il proxy comunica l'IP del client (`x-forwarded-for`, `x-real-ip`, `cf-connecting-ip`...). **In produzione, senza, il limite per IP è spento.** Impostarla solo se l'app sta dietro a un proxy che la scrive e che il client non può aggirare. Fuori produzione vale `x-forwarded-for`. |
| `TRUSTED_PROXY_HOPS` | no | Quanti proxy vostri stanno davanti all'app (default 1). Per `x-forwarded-for` l'IP si legge da destra a questa posizione. |
| `AUDIT_RETENTION_MONTHS` | no | Mesi in cui le voci del registro attività restano nella tabella; poi vengono archiviate su file e tolte (default 3; `0` = non archiviare mai). |
| `AUDIT_ARCHIVE_DIR` | in produzione, consigliata | Cartella dei file d'archivio del registro (default `./audit-archive`). Percorso assoluto, fuori dall'app, con backup; l'utente dell'app deve poterci scrivere. |
| `LOGIN_IP_MAX_ATTEMPTS` | no | Accessi falliti ammessi per IP prima del blocco di 1 ora (default 20, minimo 3). |
| `NODE_ENV` | impostata da Next.js | `development`, `production` o `test`. Cambia i controlli sopra. |

**Modalità demo.** Quando è attiva, la pagina di login precompila l'account di Alex Rivera con la password demo e mostra i pulsanti di accesso rapido con un clic per profilo. La password demo non è scritta nel codice del browser: la pagina la chiede a `GET /api/demo`, che risponde solo con la modalità demo attiva (404 altrimenti) e restituisce la password con cui è stato fatto il seed. Resta comunque vero che con la modalità demo attiva chiunque raggiunga il sito può entrare con qualsiasi profilo demo: **non attivarla su un sistema con dati reali**.

## 3. Tabelle

`drizzle.config.ts` legge lo stesso `DATABASE_URL` dell'app (dall'ambiente o da `.env`), quindi non c'è più un URL da tenere allineato. Poi:

```bash
npm run db:migrate
```

Il comando (`scripts/db-migrate.mjs`, stesso motore di `drizzle-kit migrate` ma con errori leggibili e senza bisogno di `drizzle-kit`) applica le migrazioni di `drizzle/` al database: su un database vuoto crea tutte le tabelle, su uno esistente applica solo quelle mancanti. Si esegue a ogni aggiornamento del codice, prima di avviare la nuova versione. Per un database creato in passato con `drizzle-kit push` vedere "Database già creato con `push`" in [database.md](database.md).

## 4. Avvio

```bash
npm install
npm run dev      # sviluppo, http://localhost:3000
npm run build    # compilazione di produzione (esegue anche il controllo dei tipi)
npm start        # avvio della versione compilata
```

Altri comandi: `npm run lint`, `npm run typecheck`, `npm test`, `npm run test:api`, `npm run test:e2e`.

Se in sviluppo la pagina resta ferma su "Loading Data…" dopo un cambio di ramo o un aggiornamento, cancellare la cartella `.next` e riavviare.

## 5. Dati demo (seed)

Il seed carica 6 dipartimenti, dipendenti di esempio con i loro piani, obiettivi, review, competenze, corsi, modelli di carriera, ruoli obiettivo e impostazioni.

```bash
curl -X POST http://localhost:3000/api/seed
```

Regole:

- Su un database **vuoto** può essere lanciato senza accesso (primo avvio).
- Se il database contiene già dati, serve una sessione di **administrator**; per tutti gli altri la risposta è 401 o 403.
- **Cancella e ricarica tutte le tabelle**, comprese le impostazioni di sistema (il nome azienda torna al valore predefinito), il registro delle attività e i blocchi di accesso.
- Se un seed è già in corso, la seconda richiesta riceve **409**. Lanciare una richiesta alla volta.
- In produzione richiede `ALLOW_SEED=true` e `SEED_DEMO_PASSWORD`.
- Non c'è `GET /api/seed`.

### Account demo

Password: `password123` (o il valore di `SEED_DEMO_PASSWORD`).

| Email | Ruolo | Note |
|---|---|---|
| `admin@company.internal` | administrator | Sophia Thorne |
| `elena.rostova@company.internal` | hr_director | |
| `sarah.jenkins@company.internal` | manager | manager di Alex Rivera |
| `marcus.vance@company.internal` | manager | manager di Priya Patel |
| `alex.rivera@company.internal` | employee | manager: Sarah Jenkins |
| `priya.patel@company.internal` | employee | manager: Marcus Vance |
| `david.kim@company.internal`, `sofia.mendez@company.internal`, `jordan.hayes@company.internal`, `amara.nwosu@company.internal` | employee | |

## Produzione: lista di controllo

- `SESSION_SECRET` impostato (32+ caratteri casuali).
- `NEXT_PUBLIC_DEMO_MODE` **non** impostato, al momento della build.
- `APP_BASE_URL`, `SMTP_URL` e `MAIL_FROM` impostati e provati con una richiesta "Password dimenticata?" su un account vero.
- `CLIENT_IP_HEADER` (ed eventualmente `TRUSTED_PROXY_HOPS`) impostati in base al proxy davanti all'app, altrimenti il limite per IP resta spento.
- `ALLOW_SEED` assente, salvo il primo caricamento controllato; se si fa il seed, `SEED_DEMO_PASSWORD` scelta e poi password personali per gli utenti reali.
- Il sito servito solo in HTTPS: in produzione il cookie di sessione ha l'attributo `Secure`.
- Database con utente dedicato e permessi limitati a `app_db`.
- `AUDIT_ARCHIVE_DIR` su un percorso assoluto scrivibile dall'app, incluso nel backup, con una regola su quanto tenere i file più vecchi.
- `npm run db:migrate` eseguito sul database prima di avviare la nuova versione (dopo un backup).
- Backup del database (l'applicazione non ne fa).
