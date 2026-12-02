# Test e manutenzione

## Suite di test

Tre livelli. Il dettaglio dei comandi e della preparazione dell'ambiente è in [`tests/README.md`](../../tests/README.md); qui il quadro d'insieme.

| Livello | Comando | Cartella | Cosa copre |
|---|---|---|---|
| Unitari | `npm test` | `tests/unit` | Matrice dei permessi, regola "manager di", hash e verifica password, cookie di sessione, campi pubblici dei dipendenti. Non servono né app né database. |
| API | `npm run test:api` | `tests/api` | Le API via HTTP, ruolo per ruolo: login e sessione, accessi anonimi, controllo accessi sulle sezioni riservate, seed (anche concorrente), impostazioni e nome azienda, permessi su piani, obiettivi e review. |
| End-to-end | `npm run test:e2e` | `tests/e2e` | Browser reale (Playwright/Chromium): pulsanti dei piani coerenti con i permessi, navigazione per ruolo, logo e profilo, cursore sui comandi cliccabili, cambio del nome azienda. |

Controlli statici: `npm run lint` e `npm run typecheck`.

**Attenzione:** i test API ed e2e **ricaricano i dati demo e svuotano il database**. Usare sempre un database di test dedicato (esempio in `tests/README.md`), mai quello con dati reali.

### Quando aggiungere o aggiornare test

- Se si modifica `src/lib/plan-permissions.ts`: aggiornare `tests/unit/plan-permissions.test.ts` e `tests/api/plans.test.ts`.
- Se si aggiunge un endpoint: aggiungere il caso in `tests/api/access-control.test.ts` (anonimo, ruolo non autorizzato, ruolo autorizzato).
- Se si cambiano i dati del seed (`src/lib/seed-data.ts`): aggiornare `tests/api/helpers.ts`, che usa gli account demo.
- Se si aggiunge un comando visibile nell'interfaccia: usare un `data-testid` e coprirlo in `tests/e2e`.

## Procedure ricorrenti

### Aggiornare lo schema del database

1. Modificare `src/db/schema.ts`.
2. Applicare con `npx drizzle-kit push` (vedere [installazione-configurazione.md](installazione-configurazione.md); `drizzle.config.json` ha un suo URL). Su un database con dati controllare l'elenco delle modifiche prima di confermare e **non** usare `--force`.
3. Aggiornare [database.md](database.md) e i dati del seed se serve.

### Cambiare password demo o chiave di sessione

- `SESSION_SECRET` nuova: tutte le sessioni esistenti diventano non valide e gli utenti devono rifare il login.
- Password degli account demo: variabile `SEED_DEMO_PASSWORD` al momento del seed. Le password già salvate non cambiano finché non si rilancia il seed (che cancella tutto) o non le si modifica dal profilo.

### Problemi in sviluppo

- Pagina bloccata su "Loading Data…" dopo modifiche al codice, con test che falliscono tutti: cache di `next dev` incoerente. Fermare il server, eliminare `.next` e riavviare.
- Esecuzione di `next dev` che genera un file `AGENTS.md` o suggerisce aggiornamenti: sono messaggi dello strumento, non richieste del progetto; il file generato non va committato.

## Limiti noti e punti aperti

Elenco onesto di ciò che oggi non è coperto o va deciso. Non sono bug nascosti: sono scelte rimandate.

| Tema | Situazione | Suggerimento |
|---|---|---|
| Tentativi di login | Nessun limite o rallentamento | Aggiungere rate limiting per IP ed email. |
| Collegamento manager | I dipendenti senza `manager_id` sono collegati per nome (`manager_name`) | Compilare `manager_id` per tutti e rimuovere il confronto per nome. |
| Migrazioni | Nessun file di migrazione, solo `drizzle-kit push` | Passare a `drizzle-kit generate` e `migrate` prima della produzione. |
| Competenze | `POST /api/employees/{id}/competencies` permette al dipendente di scrivere le proprie valutazioni | Decidere se l'autovalutazione è voluta o va riservata a manager e HR. |
| Impostazione `allow_employee_self_enroll` | Esiste tra le impostazioni predefinite; l'uso nel codice non è stato verificato | Verificare e collegarla al comportamento oppure rimuoverla. |
| Password demo | `password123` è nel codice client, attiva fuori produzione o con `NEXT_PUBLIC_DEMO_MODE` | Non attivare la demo in produzione. |
| Script `scripts/seed.ts` | Non collegato a uno script npm | Collegarlo o rimuoverlo; oggi il seed si fa con `POST /api/seed`. |
| `LaravelVersionView.tsx` | Componente non più raggiungibile dall'interfaccia | Rimuovere. |
| Audit e recupero password | Assenti | Valutare in base ai requisiti. |
| Impostazioni informative | `project_specification` e `database_engine` sono testi, non configurazione effettiva | Ignorarle o rimuoverle. |
