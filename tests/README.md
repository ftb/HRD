# Test

Tre livelli, dal più veloce al più completo.

| Comando | Cosa verifica | Richiede |
|---|---|---|
| `npm test` | Logica pura (anche modalità di accesso, token SCIM, interpretazione dei PATCH di Entra, cookie di stato SSO): matrice dei permessi sui piani, regole manager/dipendente, hash delle password, cookie di sessione (firma, scadenza, manomissioni), calcolo della data limite dell'archivio, controllo CSRF, rotazione del segreto di sessione, opzioni TLS e pool del database, migrazioni allineate allo schema e con i `DROP TABLE` in ordine rispetto alle chiavi esterne, elenco delle tabelle svuotate dal seed | niente |
| `npm run test:api` | Le API via HTTP, ruolo per ruolo: login, sessione, blocco dopo 3 accessi falliti, accessi anonimi negati, seed (anche concorrente), nome azienda, privacy dei dati dei dipendenti, permessi su piani, obiettivi e review, manager per id, valutazioni, reimpostazione password, registro attività, archiviazione delle voci oltre 3 mesi, intestazioni di sicurezza e CSP, scritture da altri siti rifiutate, pulizia delle righe scadute | app avviata + MariaDB di test |
| `npm run test:e2e` | I pulsanti delle schermate dei piani coerenti con i permessi (employee, manager, HR, administrator), navigazione, barra o navigazione laterale (HR/amministratore) e menu del profilo, tema chiaro/scuro, menu e cassetto su telefono, cursore, blocco al login, limite per IP, cambio password obbligato, recupero via email, reimpostazione password, registro attività , politica di sicurezza dei contenuti (nessuna violazione, script iniettati bloccati) | app avviata + MariaDB di test + Chromium |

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

### Provare a mano (senza test)

`npm run dev:idp` avvia un provider OpenID di prova con una pagina per scegliere chi accede, e `npm run dev:scim -- <comando>` simula il provisioning di Entra; la procedura completa è in [docs/tecnica/test-e-manutenzione.md](../docs/tecnica/test-e-manutenzione.md) ("Provare a mano senza un ambiente enterprise").

### Controlli di salute, request id e metriche

`tests/api/observability.test.ts` verifica `/api/health/live` e `/api/health`, l'`X-Request-Id` su ogni risposta (uno valido del bilanciatore resta, uno che potrebbe falsificare una riga di log è sostituito) e `/api/metrics`: 404 senza `METRICS_TOKEN`, 401 senza il token giusto (anche per un administrator con la sessione), formato Prometheus con il token. Per provare anche le metriche avvia l'app con `METRICS_TOKEN=<32+ caratteri>` e lancia i test con `TEST_METRICS_TOKEN` uguale; senza, controlla che l'endpoint non esista.

`tests/api/webhooks.test.ts` prova i webhook in uscita contro un ricevitore HTTP avviato dal test stesso. Per la parte di consegna l'app va avviata con `WEBHOOK_ALLOW_PRIVATE_NETWORK=1` (il ricevitore è su 127.0.0.1, in `http`) e i test lanciati con `TEST_WEBHOOK_LOCAL=1`; senza, quei test sono saltati e restano quelli di gestione e di rifiuto degli indirizzi privati.

`tests/api/teams.test.ts` prova gli avvisi personali in Teams contro un Graph finto avviato dal test (porta 4020, `TEST_TEAMS_PORT`). L'app va avviata con `TEAMS_TENANT_ID`, `TEAMS_CLIENT_ID` (due GUID), `TEAMS_CLIENT_SECRET`, `TEAMS_LOGIN_URL=http://127.0.0.1:4020/login` e `TEAMS_GRAPH_URL=http://127.0.0.1:4020/graph` (gli ultimi due sono ignorati in produzione) e i test lanciati con `TEST_TEAMS_LOCAL=1`; `scripts/ci-start-app.sh` li imposta già. Senza, quei test sono saltati.

`scripts/ci-start-app.sh plain|both|sso` avvia l'app nelle tre modalità come fa la CI (variabili comprese) e aspetta che risponda.

### Accesso con Microsoft e SCIM

Le suite normali presuppongono l'app avviata **senza** `SCIM_TOKEN` e `AUTH_MODE` (nemmeno in `.env` o `.env.local`). Se `SCIM_TOKEN` c'è, il test «SCIM does not exist» in `sso-off.test.ts` si salta con un messaggio che lo spiega, invece di fallire con 401.

`tests/api/sso-status.test.ts` e `tests/e2e/sso-status.spec.ts` provano la pagina di stato di Accesso e sincronizzazione nella configurazione normale (password, SCIM spento, permessi, conteggi, nessun segreto); `tests/api/sso-status-scim.test.ts` la prova con SCIM acceso (ultima chiamata, modifiche e blocchi contati, avvisi) e gira con `TEST_SSO=1`.

I test di SSO e SCIM girano contro un provider finto che parte da solo (porta `TEST_IDP_PORT`, default 4010) e richiedono che l'app sia avviata puntando a lui. Due avvii, uno per modalità (riavviare l'app tra l'uno e l'altro: tiene le chiavi del provider in memoria):

```bash
COMMON="DATABASE_URL=mysql://root:root@127.0.0.1:3306/hrd_test OIDC_ISSUER=http://127.0.0.1:4010 OIDC_CLIENT_ID=test-client OIDC_CLIENT_SECRET=test-secret APP_BASE_URL=http://localhost:3100 SCIM_TOKEN=scim-test-token-scim-test-token-0123456789 SSO_LOCAL_ADMIN_EMAILS=admin@company.internal"

# modalità "both" (password e Microsoft)
env $COMMON AUTH_MODE=both npm run dev -- -p 3100
TEST_SSO=1 TEST_BASE_URL=http://localhost:3100 npm run test:api
TEST_SSO=1 TEST_BASE_URL=http://localhost:3100 npm run test:e2e

# modalità "sso" (solo Microsoft; password solo per l'amministratore locale), con uscita anche da Entra
env $COMMON AUTH_MODE=sso OIDC_LOGOUT_AT_IDP=true npm run dev -- -p 3100
# solo i file di SSO e SCIM: le altre suite accedono con la password, che in questa modalità è rifiutata (è voluto)
TEST_SSO=1 TEST_AUTH_MODE=sso TEST_LOGOUT_AT_IDP=1 TEST_BASE_URL=http://localhost:3100 npx vitest run --config vitest.api.config.ts tests/api/sso.test.ts tests/api/scim.test.ts
```

Senza `TEST_SSO=1` quei test sono saltati e, con l'app avviata normalmente (senza `AUTH_MODE` né `SCIM_TOKEN`), girano i controlli che SSO e SCIM non siano raggiungibili.

Variabili:

- `TEST_SSO=1`: abilita i test di SSO e SCIM. `TEST_AUTH_MODE=sso`: l'app è in modalità `sso`. `TEST_LOGOUT_AT_IDP=1`: l'app ha `OIDC_LOGOUT_AT_IDP=true`. `TEST_IDP_PORT`, `TEST_OIDC_CLIENT_ID`, `TEST_OIDC_CLIENT_SECRET`, `TEST_SCIM_TOKEN`: devono coincidere con quelli dell'app (default nell'esempio sopra).

- `TEST_BASE_URL`: indirizzo dell'app (default `http://localhost:3000`).
- `TEST_PASSWORD`: password degli account demo. Default `password123`, cioè quella dello sviluppo; se avvii l'app con `SEED_DEMO_PASSWORD`, usa lo stesso valore.
- `DATABASE_URL` passato ai test: abilita il test "il ruolo viene dal database, non dal cookie", che declassa e cancella un utente direttamente sul DB. Senza, quel test viene saltato.
- `TEST_MAIL_OUTBOX`: cartella dove l'app scrive le email (la stessa di `MAIL_OUTBOX_DIR` con cui l'hai avviata, sulla stessa macchina). Abilita i test del recupero password via email, che altrimenti vengono saltati. Esempio: avvia con `MAIL_OUTBOX_DIR=/tmp/outbox npm run dev -- -p 3100` e lancia i test con `TEST_MAIL_OUTBOX=/tmp/outbox`.
- `PW_CHROMIUM_PATH`: percorso di un Chromium già installato per `test:e2e` (altrimenti `npx playwright install chromium`).

`tests/api/analytics-late-draft.test.ts` e `tests/unit/plan-lateness.test.ts` provano i conteggi dei piani in bozza e in ritardo delle statistiche; `tests/e2e/stats-late-draft.spec.ts` la pagina. `tests/unit/plan-dates.test.ts`, la sezione "a plan always has a planned end date" di `tests/api/plans.test.ts` e `tests/e2e/plan-end-date.spec.ts` provano che la data di fine prevista è obbligatoria.

`tests/unit/catalog-validity.test.ts`, `tests/api/catalog-validity.test.ts` e `tests/e2e/catalog-validity.spec.ts` provano l'interruttore e le date di validità delle voci dei cataloghi (stato, controlli, visibilità, blocchi, etichetta e filtro nelle liste).

`tests/e2e/plans-table.spec.ts` prova le colonne della tabella dei piani (persona, dipartimento, piano e ruolo obiettivo, stato, completamento in percentuale, azioni).

`tests/api/plan-single.test.ts` e `tests/e2e/plan-single.spec.ts` provano che una persona ha un solo piano in corso (409 `plan_in_progress_exists`, avviso nella pagina); i test che avviano altri piani per Alex mettono prima in revisione il suo piano con `stepAside` in `tests/api/helpers.ts` (e `createDraftPlan` in `tests/e2e/plan-fixture.ts`) e lo ripristinano alla fine.

`tests/unit/notification-rules.test.ts`, `tests/api/notifications.test.ts` e `tests/e2e/notifications.spec.ts` provano le notifiche sui piani: regole di scadenza e check-in, testi nelle cinque lingue, firme e avvio, deduplica, campanella, preferenza email e soglie.

`tests/unit/potential-assessment.test.ts`, `tests/api/potential-assessment.test.ts` e `tests/e2e/potential-assessment.spec.ts` provano l'allegato della valutazione del potenziale (formati, controllo del contenuto, permessi, sostituzione, audit); i file di prova sono in `tests/fixtures/documents.ts`.

`tests/unit/plan-status.test.ts` e la sezione "the sequence of the statuses" di `tests/api/plans.test.ts` provano la sequenza degli stati e chi può farla; `tests/unit/plan-permissions.test.ts`, `tests/api/plans.test.ts` (sezione "a started plan is modified only under review") e `tests/e2e/plan-review.spec.ts` provano la regola della revisione: HR e amministratori modificano un piano avviato solo dopo averlo messo in revisione (409 altrimenti), in revisione dipendente e manager hanno solo la lettura, solo HR e amministratori impostano lo stato, banner e catalogo corsi.

`tests/unit/digest-rules.test.ts` (ora e giorno nel fuso, quando un riepilogo è dovuto, testo dell'email), `tests/api/notifications-digest.test.ts` (scelta per persona, riepilogo mandato una volta sola, notifiche già lette escluse, giornaliero e settimanale, ora 0-23; con `TEST_MAIL_OUTBOX` controlla anche il testo) e `tests/e2e/notifications-digest.spec.ts` provano il riepilogo delle notifiche per email.

`tests/unit/talent-rules.test.ts`, `tests/api/talent.test.ts` e `tests/e2e/talent.spec.ts` provano i talenti: scale e posizione nella 9-box, punteggio di rischio, permessi (HR e amministratori tutto, manager solo il team, la persona mai), interruttori di bacini e successione (404 da spenti, dati conservati), bacini, ruoli chiave e successori, e la schermata (valutazione, matrice, elenco del rischio, impostazioni). `tests/unit/shell.test.ts` prova anche quali sezioni apre ogni ruolo.

`tests/unit/self-learning.test.ts`, `tests/api/self-learning.test.ts` e `tests/e2e/self-learning.spec.ts` provano le iniziative di autoapprendimento (libri, film, video, podcast), anche nei modelli di piano (`tests/e2e/blueprint-self-learning.spec.ts`), dove i dati della risorsa sono facoltativi.
`tests/unit/languages.test.ts`, `tests/api/languages.test.ts` e `tests/e2e/languages.spec.ts` provano le lingue selezionabili scelte dall'amministrazione.

`tests/api/catalog-excel.test.ts` prova l'esportazione e l'importazione Excel dei cataloghi (permessi, anteprima, applicazione tutto o niente, limiti); i file di prova sono costruiti dai test stessi. Dettagli in [docs/tecnica/excel-catalogo.md](../docs/tecnica/excel-catalogo.md).

I test usano gli account del seed (`src/lib/seed-data.ts`): Alex (employee, risponde a Sarah), Sarah (manager), Priya (employee, risponde a Marcus), Marcus (manager), Elena (HR), admin. Se cambi il seed, aggiorna `tests/api/helpers.ts`.

I file API girano uno dopo l'altro e ricaricano i dati demo all'inizio, quindi si possono rilanciare quante volte vuoi.

`tests/unit/okr.test.ts` (calcolo del progresso, controllo dei campi), `tests/api/okr.test.ts` (permessi, validazione, progresso, collegamento delle azioni, piano avviato, in revisione e chiuso) e `tests/e2e/okr.spec.ts` provano gli OKR del piano.

`tests/unit/one-to-one.test.ts` (chi ha una parte, controlli dei campi), `tests/api/one-to-one.test.ts` (permessi, note private mai viste da altri, audit senza testo, validazione, eliminazione) e `tests/e2e/one-to-one.spec.ts` (pagina per manager, persona e HR) provano gli incontri 1:1 (con la sezione accesa nel `beforeAll`).

`tests/unit/recognitions.test.ts` (controlli, chi vede un riconoscimento riservato), `tests/api/recognitions.test.ts` (bacheca e riservati, visibilità per ruolo, validazione, limite giornaliero, eliminazione, paginazione, audit senza testo) e `tests/e2e/recognitions.spec.ts` provano i riconoscimenti (idem).

`tests/api/hr-development.test.ts` e `tests/e2e/hr-development.spec.ts` provano il ruolo HR Development (assegnazione solo da amministratore, cataloghi sì, impostazioni e registro no); `tests/unit/roles.test.ts` l'elenco dei ruoli.

`tests/api/modules.test.ts` (spente di default, ogni endpoint 403 `module_disabled`, interruttori indipendenti, solo l'amministratore li accende, dati conservati) e `tests/e2e/modules.spec.ts` (menu e pagine, accensione dalle impostazioni) provano le sezioni opzionali; gli altri test che le usano le accendono da amministratore prima (`setModules` in `tests/api/helpers.ts`, `tests/e2e/modules-helper.ts`).

`tests/unit/ai.test.ts` (configurazione dall'ambiente, richieste ai due fornitori, errori senza chiave, istruzioni e impronta), `tests/api/ai.test.ts` (interruttore solo amministratore, 503 senza fornitore) e `tests/e2e/ai-summaries.spec.ts` provano le sintesi con IA. Con `TEST_AI=1` le stesse prove usano un fornitore simulato (avviato dal test su `127.0.0.1:4199`): l'app va avviata con `AI_PROVIDER=openai_compatible AI_OPENAI_URL=http://127.0.0.1:4199/v1/chat/completions AI_OPENAI_API_KEY=test-key AI_OPENAI_MODEL=mock`, e si provano permessi per oggetto, dati inviati (mai la nota privata), cache, errori del fornitore, limite orario e audit.

`tests/e2e/table-view.spec.ts` prova il passaggio da schede a tabella nelle tre liste (competenze, corsi, rubrica), la scelta ricordata dopo il ricaricamento e che ricerca e azioni restano nella tabella.
