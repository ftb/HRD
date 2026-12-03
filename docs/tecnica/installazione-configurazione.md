# Installazione e configurazione

## Requisiti

- Node.js (versione compatibile con Next.js 16 e `@types/node` 22)
- MariaDB 10.11 o successiva
- npm

## 1. Database

```sql
CREATE DATABASE app_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
```

Usare un database dedicato: `drizzle-kit push` e il seed lavorano sulle tabelle dell'applicazione e il seed **svuota tutte le tabelle** (vedere sotto).

## 2. Variabili d'ambiente

Creare un file `.env` nella radice del progetto (non va committato).

| Variabile | Obbligatoria | Descrizione |
|---|---|---|
| `DATABASE_URL` | sì (di fatto) | Stringa di connessione, es. `mysql://utente:password@127.0.0.1:3306/app_db`. Se manca, l'app usa `mysql://root:root@127.0.0.1:3306/app_db`. |
| `SESSION_SECRET` | in produzione | Segreto per firmare il cookie di sessione, almeno 32 caratteri. In produzione, senza, l'app rifiuta di avviare le sessioni. In sviluppo, se manca, viene generato un segreto casuale a ogni avvio (le sessioni si perdono al riavvio). |
| `ALLOW_SEED` | no | In produzione l'endpoint `POST /api/seed` è disabilitato salvo `ALLOW_SEED=true`. |
| `SEED_DEMO_PASSWORD` | in produzione, se si esegue il seed | Password (almeno 8 caratteri) assegnata a tutti gli account demo. In sviluppo, se manca, vale `password123`. È anche la password che la modalità demo mostra nella pagina di login. |
| `NEXT_PUBLIC_DEMO_MODE` | no | `true` abilita la modalità demo anche in produzione (da impostare **in fase di build**). In sviluppo la modalità demo è sempre attiva. |
| `NODE_ENV` | impostata da Next.js | `development`, `production` o `test`. Cambia i controlli sopra. |

**Modalità demo.** Quando è attiva, la pagina di login precompila l'account di Alex Rivera con la password demo e mostra i pulsanti di accesso rapido con un clic per profilo. La password demo non è scritta nel codice del browser: la pagina la chiede a `GET /api/demo`, che risponde solo con la modalità demo attiva (404 altrimenti) e restituisce la password con cui è stato fatto il seed. Resta comunque vero che con la modalità demo attiva chiunque raggiunga il sito può entrare con qualsiasi profilo demo: **non attivarla su un sistema con dati reali**.

## 3. Tabelle

`drizzle.config.json` contiene una **copia propria** dell'URL del database (drizzle-kit non legge `.env`). Tenerla allineata a `DATABASE_URL`, poi:

```bash
npx drizzle-kit push
```

Il comando crea o aggiorna le tabelle partendo da `src/db/schema.ts`. Non usare `--force` su un database che contiene tabelle non dell'applicazione: potrebbe eliminarle.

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
- `ALLOW_SEED` assente, salvo il primo caricamento controllato; se si fa il seed, `SEED_DEMO_PASSWORD` scelta e poi password personali per gli utenti reali.
- Il sito servito solo in HTTPS: in produzione il cookie di sessione ha l'attributo `Secure`.
- Database con utente dedicato e permessi limitati a `app_db`.
- Backup del database (l'applicazione non ne fa).
