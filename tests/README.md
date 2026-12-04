# Test

Tre livelli, dal più veloce al più completo.

| Comando | Cosa verifica | Richiede |
|---|---|---|
| `npm test` | Logica pura: matrice dei permessi sui piani, regole manager/dipendente, hash delle password, cookie di sessione (firma, scadenza, manomissioni), calcolo della data limite dell'archivio, controllo CSRF, rotazione del segreto di sessione, opzioni TLS e pool del database, migrazioni allineate allo schema e con i `DROP TABLE` in ordine rispetto alle chiavi esterne, elenco delle tabelle svuotate dal seed | niente |
| `npm run test:api` | Le API via HTTP, ruolo per ruolo: login, sessione, blocco dopo 3 accessi falliti, accessi anonimi negati, seed (anche concorrente), nome azienda, privacy dei dati dei dipendenti, permessi su piani, obiettivi e review, manager per id, valutazioni, reimpostazione password, registro attività, archiviazione delle voci oltre 3 mesi, intestazioni di sicurezza e CSP, scritture da altri siti rifiutate, pulizia delle righe scadute | app avviata + MariaDB di test |
| `npm run test:e2e` | I pulsanti delle schermate dei piani coerenti con i permessi (employee, manager, HR, administrator), navigazione, cursore, blocco al login, limite per IP, cambio password obbligato, recupero via email, reimpostazione password, registro attività , politica di sicurezza dei contenuti (nessuna violazione, script iniettati bloccati) | app avviata + MariaDB di test + Chromium |

## Preparare l'ambiente per `test:api` e `test:e2e`

Usa **un database di test vuoto**: i test ricaricano i dati demo (il seed cancella tutte le tabelle).

```bash
# 1. database e tabelle (una volta)
mysql -uroot -p -e "CREATE DATABASE hrd_test CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
DATABASE_URL=mysql://root:root@127.0.0.1:3306/hrd_test npm run db:migrate

# 2. app avviata sul database di test
DATABASE_URL=mysql://root:root@127.0.0.1:3306/hrd_test npm run dev -- -p 3100

# 3. test, in un altro terminale
TEST_BASE_URL=http://localhost:3100 DATABASE_URL=mysql://root:root@127.0.0.1:3306/hrd_test npm run test:api
TEST_BASE_URL=http://localhost:3100 npm run test:e2e
```

Variabili:

- `TEST_BASE_URL`: indirizzo dell'app (default `http://localhost:3000`).
- `TEST_PASSWORD`: password degli account demo. Default `password123`, cioè quella dello sviluppo; se avvii l'app con `SEED_DEMO_PASSWORD`, usa lo stesso valore.
- `DATABASE_URL` passato ai test: abilita il test "il ruolo viene dal database, non dal cookie", che declassa e cancella un utente direttamente sul DB. Senza, quel test viene saltato.
- `TEST_MAIL_OUTBOX`: cartella dove l'app scrive le email (la stessa di `MAIL_OUTBOX_DIR` con cui l'hai avviata, sulla stessa macchina). Abilita i test del recupero password via email, che altrimenti vengono saltati. Esempio: avvia con `MAIL_OUTBOX_DIR=/tmp/outbox npm run dev -- -p 3100` e lancia i test con `TEST_MAIL_OUTBOX=/tmp/outbox`.
- `PW_CHROMIUM_PATH`: percorso di un Chromium già installato per `test:e2e` (altrimenti `npx playwright install chromium`).

I test usano gli account del seed (`src/lib/seed-data.ts`): Alex (employee, risponde a Sarah), Sarah (manager), Priya (employee, risponde a Marcus), Marcus (manager), Elena (HR), admin. Se cambi il seed, aggiorna `tests/api/helpers.ts`.

I file API girano uno dopo l'altro e ricaricano i dati demo all'inizio, quindi si possono rilanciare quante volte vuoi.
