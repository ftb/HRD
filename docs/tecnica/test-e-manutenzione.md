# Test e manutenzione

## Suite di test

Tre livelli. Il dettaglio dei comandi e della preparazione dell'ambiente è in [`tests/README.md`](../../tests/README.md); qui il quadro d'insieme.

| Livello | Comando | Cartella | Cosa copre |
|---|---|---|---|
| Unitari | `npm test` | `tests/unit` | Matrice dei permessi, regola "manager di", hash e verifica password, cookie di sessione, campi pubblici dei dipendenti, regole del blocco accessi. Non servono né app né database. |
| API | `npm run test:api` | `tests/api` | Le API via HTTP, ruolo per ruolo: login e sessione, accessi anonimi, controllo accessi sulle sezioni riservate, blocco dopo 3 accessi falliti, seed (anche concorrente), impostazioni e nome azienda, permessi su piani, obiettivi e review, manager per id, valutazioni, reimpostazione password, registro attività. |
| End-to-end | `npm run test:e2e` | `tests/e2e` | Browser reale (Playwright/Chromium): pulsanti dei piani coerenti con i permessi, navigazione per ruolo, logo e profilo, cursore sui comandi cliccabili, cambio del nome azienda, messaggio di blocco al login, reimpostazione password, scelta del manager, registro attività. |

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

### Sbloccare un account o recuperare una password

Un account bloccato (3 accessi falliti) si sblocca da solo dopo 1 ora. Per sbloccarlo subito, o se la password è stata dimenticata, HR o un administrator usano **"Reimposta password"** nella Rubrica del Personale: viene mostrata una password temporanea, una sola volta, e il blocco cade. Un HR director non può reimpostare la password di un administrator o di un altro HR: serve un administrator. In emergenza si può cancellare la riga in `login_throttle`.

### Cambiare password demo o chiave di sessione

- `SESSION_SECRET` nuova: tutte le sessioni esistenti diventano non valide e gli utenti devono rifare il login.
- Password degli account demo: variabile `SEED_DEMO_PASSWORD` al momento del seed. Le password già salvate non cambiano finché non si rilancia il seed (che cancella tutto) o non le si modifica dal profilo.

### Problemi in sviluppo

- Pagina bloccata su "Loading Data…" dopo modifiche al codice, con test che falliscono tutti: cache di `next dev` incoerente. Fermare il server, eliminare `.next` e riavviare.
- Esecuzione di `next dev` che genera un file `AGENTS.md` o suggerisce aggiornamenti: sono messaggi dello strumento, non richieste del progetto; il file generato non va committato.

## Limiti noti e punti aperti

Quello che resta da decidere. Non sono bug nascosti: sono scelte rimandate.

| Tema | Situazione | Suggerimento |
|---|---|---|
| Migrazioni | Nessun file di migrazione, solo `drizzle-kit push` | Passare a `drizzle-kit generate` e `migrate` prima della produzione. |
| Blocco degli accessi | Per account, non per IP | Aggiungere un limite per IP quando si sa quali intestazioni del proxy fidarsi. |
| Password temporanea | Dopo un reset non c'è l'obbligo di cambiarla al primo accesso | Aggiungere un campo "deve cambiare la password" se serve. |
| Registro attività | Cresce senza limite | Definire una durata di conservazione e una pulizia periodica. |
| Recupero password | Solo tramite HR/administrator, senza email | Aggiungere l'invio email quando c'è un servizio di posta. |
| Modalità demo | Con `NEXT_PUBLIC_DEMO_MODE` attiva chiunque può entrare con i profili demo | Non attivarla su sistemi con dati reali. |

## Risolto in questa versione

Punti che erano nell'elenco precedente e ora sono chiusi (ognuno è coperto da test):

- **Tentativi di login**: dopo 3 falliti l'account è bloccato 1 ora (anche con la password giusta); reset da HR/administrator lo sblocca.
- **Collegamento manager**: solo `manager_id`; il nome non dà più alcun potere. Per i database esistenti vedere "Aggiornare un database esistente" in [database.md](database.md).
- **Competenze**: le valutazioni le scrivono solo il manager del dipendente, HR e administrator; non più il dipendente su sé stesso.
- **`allow_employee_self_enroll`, `project_specification`, `database_engine`**: impostazioni mai usate dal codice, rimosse dai valori predefiniti e dal seed.
- **Password demo nel codice client**: ora la fornisce il server (`GET /api/demo`, solo in modalità demo) e non compare nel bundle di produzione.
- **`scripts/seed.ts` e `LaravelVersionView.tsx`**: eliminati. Il seed si fa con `POST /api/seed`.
- **Audit e recupero password**: aggiunti il registro delle attività e la reimpostazione della password da parte di HR/administrator.
