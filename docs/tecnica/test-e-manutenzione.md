# Test e manutenzione

## Suite di test

Tre livelli. Il dettaglio dei comandi e della preparazione dell'ambiente è in [`tests/README.md`](../../tests/README.md); qui il quadro d'insieme.

| Livello | Comando | Cartella | Cosa copre |
|---|---|---|---|
| Unitari | `npm test` | `tests/unit` | Finestre di dialogo (`dialog-markup`: ogni finestra modale usa `DialogPanel` ed è nominata da un titolo), Testi dell'interfaccia (`no-hardcoded-text`: nessuna frase scritta direttamente nei componenti, tutto passa da `src/lib/i18n.ts`), matrice dei permessi, regola "manager di", tema (valori del cookie, coerenza delle variabili scure in `globals.css`), hash e verifica password, cookie di sessione, campi pubblici dei dipendenti, regole del blocco accessi. Non servono né app né database. |
| API | `npm run test:api` | `tests/api` | Le API via HTTP, ruolo per ruolo: login e sessione, accessi anonimi, controllo accessi sulle sezioni riservate, blocco dopo 3 accessi falliti, sessioni e revoca immediata, limite per IP, password temporanea da cambiare, recupero via email, seed (anche concorrente), impostazioni e nome azienda, permessi su piani, obiettivi e review, manager per id, valutazioni, reimpostazione password, registro attività; con `TEST_SSO=1` anche accesso con Microsoft e SCIM contro un provider finto (vedere sotto). |
| End-to-end | `npm run test:e2e` | `tests/e2e` | Finestre di dialogo da tastiera (ruolo, nome, focus dentro, Tab che non esce, Esc che chiude e restituisce il focus), Browser reale (Playwright/Chromium): pulsanti dei piani coerenti con i permessi, navigazione per ruolo, barra o navigazione laterale e menu del profilo (tastiera, clic fuori, cassetto su telefono, sezione aperta con `?tab=`), tema chiaro/scuro e sua persistenza, logo e profilo, cursore sui comandi cliccabili, cambio del nome azienda, messaggio di blocco al login, "Password dimenticata?", cambio password obbligato, reimpostazione password, scelta del manager, registro attività. |

Controlli statici: `npm run lint` e `npm run typecheck`.

**CI**: tutto questo gira anche su GitHub Actions a ogni pull request (`.github/workflows/ci.yml`: controlli statici, unit, build, audit delle dipendenze, API in tre modalità di accesso, browser, immagine Docker); vedere [docker-ci-osservabilita.md](docker-ci-osservabilita.md).

**Attenzione:** i test API ed e2e **ricaricano i dati demo e svuotano il database**. Usare sempre un database di test dedicato (esempio in `tests/README.md`), mai quello con dati reali.

### Quando aggiungere o aggiornare test

- Se si modifica `src/lib/plan-permissions.ts`: aggiornare `tests/unit/plan-permissions.test.ts` e `tests/api/plans.test.ts`.
- Se si aggiunge un endpoint: aggiungere il caso in `tests/api/access-control.test.ts` (anonimo, ruolo non autorizzato, ruolo autorizzato).
- Se si cambiano i dati del seed (`src/lib/seed-data.ts`): aggiornare `tests/api/helpers.ts`, che usa gli account demo.
- Se si aggiunge un comando visibile nell'interfaccia: usare un `data-testid` e coprirlo in `tests/e2e`.

## Procedure ricorrenti

### Aggiornare lo schema del database

1. Modificare `src/db/schema.ts`.
2. `npm run db:generate`: scrive la migrazione in `drizzle/`. Leggere il file SQL (soprattutto se elimina o cambia il tipo di una colonna: su un database con dati può perdere informazioni) e committarlo con la modifica dello schema.
3. `npm run db:migrate` per applicarla (sul database di `DATABASE_URL`; vedere [installazione-configurazione.md](installazione-configurazione.md)). Su un database con dati, prima un backup.
4. Aggiornare [database.md](database.md) e i dati del seed se serve.

### Provare accesso con Microsoft e SCIM nei test

I test dell'accesso con Microsoft (`tests/api/sso.test.ts`, `scim.test.ts`, `tests/e2e/sso-login.spec.ts`) usano un **provider finto** (`tests/api/mock-idp.ts`: scoperta, chiavi, endpoint dei token con controllo di PKCE e segreto, token firmati anche in modo sbagliato apposta). Partono solo con `TEST_SSO=1` e l'app avviata contro di lui; senza, vengono saltati e girano invece i controlli "tutto spento di default" (`sso-off.test.ts`). Preparazione e comandi in [tests/README.md](../../tests/README.md). Riavviare l'app tra una serie di test e l'altra: tiene in memoria le chiavi del provider (e il documento di scoperta per un'ora).

Il provider finto non sostituisce una prova su un tenant Entra vero: vedere "Limiti noti" in [sso-scim.md](sso-scim.md).

## Provare a mano senza un ambiente enterprise

Per vedere con i propri occhi accesso con Microsoft, provisioning, log e metriche non serve un tenant Entra né un'infrastruttura: bastano MariaDB e due piccoli script di prova (solo per sviluppo: il provider fa entrare chiunque senza password).

```bash
export DATABASE_URL=mysql://root:root@127.0.0.1:3306/hrd          # database di sviluppo, migrato
export SCIM_TOKEN=dev-scim-token-dev-scim-token-0123456789         # 32+ caratteri, stesso valore per app e script

# terminale 1: il provider di prova (fa le veci di Entra ID), http://127.0.0.1:4010
npm run dev:idp

# terminale 2: l'app, con accesso con Microsoft e provisioning attivi
AUTH_MODE=both OIDC_ISSUER=http://127.0.0.1:4010 OIDC_CLIENT_ID=dev-client OIDC_CLIENT_SECRET=dev-secret \
APP_BASE_URL=http://localhost:3000 METRICS_TOKEN=$(openssl rand -hex 32) LOG_FORMAT=json npm run dev
curl -X POST localhost:3000/api/seed                               # dati demo, se il database è vuoto
```

1. **Accesso**: apri `http://localhost:3000/login` e premi "Accedi con Microsoft". Si apre la pagina del provider di prova: scegli una persona (gli account demo, oppure un indirizzo qualunque) e torni nell'app già dentro. Un indirizzo che l'app non conosce mostra l'errore "nessun account" (con `SSO_AUTO_PROVISION=true` lo crea).
2. **Provisioning**: `npm run dev:scim -- create nuova.persona@company.internal "Nuova Persona" "Analista"` fa quello che farebbe Entra; ora quella persona può accedere. `deactivate <email>` (PATCH `active=False`, scritto come lo scrive Entra) chiude subito le sue sessioni e non la fa più entrare ("Your account has been deactivated"); `activate`, `rename`, `title`, `delete` (disattiva, non cancella), `list`, `get`. Le azioni compaiono nel registro attività (`scim.user.*`, `login.sso_denied`).
3. **Solo Microsoft**: riavvia l'app con `AUTH_MODE=sso` (e `SSO_LOCAL_ADMIN_EMAILS=admin@company.internal`): il modulo password rifiuta chiunque tranne l'amministratore locale.
4. **Log, request id, metriche**: le righe JSON sono nel terminale dell'app (cerca `"msg":"audit"`); `curl -i localhost:3000/login` mostra `X-Request-Id`; `curl -H "Authorization: Bearer <METRICS_TOKEN>" localhost:3000/api/metrics`.
5. **Più istanze e Docker**: `docker compose up -d --build` (vedere [docker-ci-osservabilita.md](docker-ci-osservabilita.md)); ferma un'istanza con `docker stop` e il sito continua a rispondere.

Il provider di prova tiene la sua chiave in `.dev-idp-key.json` (ignorato da git), così riavviarlo non invalida le chiavi che l'app ha già in memoria. Quello che non si prova così è la configurazione vera in Entra (registrazione dell'app, mappature degli attributi, tempi di sincronizzazione): vedere [sso-scim.md](sso-scim.md).

### Archivio del registro attività

Ogni giorno (la prima volta 2 minuti dopo l'avvio dell'app) il server prende le voci di `audit_log` più vecchie di 3 mesi, le scrive in file compressi e solo dopo le toglie dalla tabella. Nessun cron esterno: parte da `src/instrumentation.ts`.

- **Dove**: `AUDIT_ARCHIVE_DIR` (default `./audit-archive` nella cartella da cui parte l'app). In produzione indicare un percorso assoluto fuori dall'app e coperto dal backup. La cartella è leggibile solo dall'utente dell'app (0700, file 0600) perché contiene nomi e azioni.
- **Quanto**: `AUDIT_RETENTION_MONTHS` (default 3, mesi di calendario); `0` spegne l'archiviazione.
- **Formato**: un file ogni 2000 voci, `audit_<primo-giorno>_<ultimo-giorno>_id<primo>-<ultimo>.jsonl.gz`; una riga JSON per voce (`id`, `createdAt`, `actorId`, `actorName`, `action`, `entity`, `entityId`, `details`). Si legge con `zcat file.jsonl.gz | jq .`.
- **Sicurezza dei dati**: le righe vengono cancellate dopo che il file è scritto, scaricato su disco e riletto con il numero giusto di voci. Se la scrittura fallisce (disco pieno, permessi) le voci restano nella tabella e l'errore va nel log del server; il giorno dopo riprova. Un'interruzione tra file e cancellazione non crea doppioni: il file ha lo stesso nome e viene riscritto.
- **Più istanze**: un blocco su MariaDB (`GET_LOCK`) fa girare un solo archivio alla volta.
- **Traccia**: ogni archiviazione aggiunge una voce `audit.archive` (quante, fino a quando, quali file) nel registro.
- Il registro a schermo mostra solo ciò che è ancora nella tabella; per le voci più vecchie bisogna aprire i file.

### Notifiche sui piani

Le notifiche di firma richiesta, firma mancante e piano avviato nascono subito, nella richiesta che le provoca (in secondo piano: un errore non fa fallire la richiesta ed è scritto nel log). Quelle sulle date (`plan_due_soon`, `plan_overdue`, `checkin_late`) le trova una scansione che parte da `src/instrumentation.ts` 4-10 minuti dopo l'avvio e poi **ogni 3 ore**, con un blocco su MariaDB (`GET_LOCK('hrd_notifications')`): con più istanze ne lavora una sola. La chiave unica (`employee_id`, `dedupe_key`) rende sicuro ripetere la scansione: scadenza vicina e scaduto una sola volta per data di fine (se la data cambia, si rinotifica), check-in in ritardo una volta ogni periodo (`notify_checkin_days`).

- **Primo avvio dopo l'aggiornamento**: i piani già scaduti o senza check-in da tempo generano subito le loro notifiche (e le email, se `SMTP_URL` è impostato): è voluto, ma avvisa chi gestisce la posta.
- **Email**: nella lingua della persona, solo se `employees.notify_email` è vero. Con `notify_email_mode = immediate` (predefinito) una per notifica, subito. Con `daily` o `weekly` la notifica resta `email_status = 'queued'` e finisce nel **riepilogo**: una sola email con le notifiche ancora non lette (al massimo 30 e «…e altre N nell'app», col link a ogni piano); quelle già lette nell'app restano fuori (`skipped`). Ogni 10 minuti ogni istanza controlla se un riepilogo è dovuto: il giornaliero dall'ora impostata in Amministrazione → Impostazioni (`digest_hour`, 0-23, predefinita 8, nel fuso `DIGEST_TIMEZONE`, predefinito `Europe/Rome`), una volta al giorno; il settimanale lo stesso orario il lunedì. Il giorno dell'ultimo invio è in `digest_last_daily` e `digest_last_weekly` (impostazioni di sistema) e un lock del database (`hrd_digest`) fa partire una sola istanza: un server spento alle 8 lo manda più tardi lo stesso giorno, mai il giorno dopo. Se l'invio a una persona fallisce, le sue notifiche restano in coda per il giro successivo. `POST /api/admin/notifications/digest` con `{"kind":"daily"|"weekly"}` (HR e amministratori) lo manda subito a chi l'ha scelto.
- **Email**, il resto: Se l'invio fallisce la notifica resta nell'app, con `email_status = 'failed'` e l'errore nel log (non c'è un nuovo tentativo). In produzione serve `SMTP_URL`; senza, tutte falliscono.
- **Subito**: `POST /api/admin/notifications/scan` (amministratori e HR) esegue la scansione senza aspettare.
- **Controllare**: `SELECT kind, email_status, COUNT(*) FROM notifications GROUP BY kind, email_status;`. Le persone disattivate (SCIM) non ricevono nulla.

### Pulizia periodica delle righe scadute

Ogni ora il server toglie le righe che non servono più: sessioni scadute (`sessions`), link di reimpostazione scaduti (`password_reset_tokens`) notifiche (lette da più di 90 giorni, tutte dopo un anno), registro delle consegne dei webhook (30 giorni) e contatori di login il cui blocco o la cui finestra di un'ora è finita (`login_throttle`; stessa regola per cui il contatore si azzera, quindi non cambia nessun comportamento). Lavora a blocchi di 5000 righe, con un blocco su MariaDB (`GET_LOCK('hrd_maintenance')`) perché con più istanze ne lavori una sola. Se fallisce, scrive l'errore nel log e riprova all'ora dopo; le righe scadute non danno comunque accesso. Per eseguirla subito basta riavviare l'app (parte dopo 3-8 minuti) o cancellare a mano con le stesse condizioni.

### Sbloccare un account o recuperare una password

Un account bloccato (3 accessi falliti) si sblocca da solo dopo 1 ora. Per sbloccarlo subito, o se la password è stata dimenticata, HR o un administrator usano **"Reimposta password"** nella Rubrica del Personale: viene mostrata una password temporanea, una sola volta, e il blocco cade. Un HR non può reimpostare la password di un administrator o di un altro HR: serve un administrator. In emergenza si può cancellare la riga in `login_throttle`.

### Recupero password via email

Il link nell'email porta a `/reset-password?token=...`; vale 1 ora e si usa una volta. Se una persona dice di non riceverla:

1. controllare `SMTP_URL`, `MAIL_FROM` e `APP_BASE_URL` e il log del server (un invio fallito è scritto lì e nel registro come `password.reset_email_failed`);
2. ricordare i limiti: 3 richieste all'ora per email e 10 per IP, dopo le quali non parte nulla, senza errori visibili;
3. in alternativa HR o un administrator usano **"Reimposta password"**: la persona riceve una password temporanea che dovrà cambiare al primo accesso.

Per provare l'invio in locale senza un server di posta: avviare l'app con `MAIL_OUTBOX_DIR=/tmp/outbox` (le email diventano file JSON) oppure senza `SMTP_URL` (il messaggio è stampato sulla console).

### Sbloccare un indirizzo IP

Il blocco per IP (20 accessi falliti) dura 1 ora. Per toglierlo subito, cancellare la riga di `login_throttle` corrispondente: la chiave è `SHA2(CONCAT('ip', CHAR(0), '<indirizzo in minuscolo>'), 256)`.

### Cambiare password demo o chiave di sessione

- `SESSION_SECRET` nuova **senza** `SESSION_SECRET_PREVIOUS`: tutte le sessioni esistenti diventano non valide e gli utenti devono rifare il login.
- **Rotazione senza disconnettere nessuno**: (1) generare un segreto nuovo (`openssl rand -base64 48`); (2) impostare `SESSION_SECRET` = nuovo e `SESSION_SECRET_PREVIOUS` = vecchio su **tutte** le istanze e riavviarle; i cookie vecchi restano validi, quelli nuovi sono firmati col nuovo; (3) dopo almeno 8 ore (durata della sessione) togliere `SESSION_SECRET_PREVIOUS`. Se il segreto vecchio è stato **rubato**, non aspettare: non mettere `SESSION_SECRET_PREVIOUS` e accettare che tutti rifacciano il login. Durante un rilascio a più istanze alcune hanno il segreto nuovo e altre il vecchio: per questo il vecchio va messo in `PREVIOUS` prima, non dopo.
- **Primo deploy con le sessioni sul server**: i cookie emessi prima non hanno `sid` e non sono più accettati, quindi **tutti dovranno rifare il login una volta**. È normale e non va fatto nulla.
- Per disconnettere subito una persona o tutti: dalla Rubrica (**"Sessioni"**) o con `DELETE /api/employees/{id}/sessions`. In emergenza, svuotare la tabella `sessions` (`DELETE FROM sessions;`) disconnette tutti.
- Password degli account demo: variabile `SEED_DEMO_PASSWORD` al momento del seed. Le password già salvate non cambiano finché non si rilancia il seed (che cancella tutto) o non le si modifica dal profilo.

### Problemi in sviluppo

- Pagina bloccata su "Loading Data…" dopo modifiche al codice, con test che falliscono tutti: cache di `next dev` incoerente. Fermare il server, eliminare `.next` e riavviare.
- Esecuzione di `next dev` che genera un file `AGENTS.md` o suggerisce aggiornamenti: sono messaggi dello strumento, non richieste del progetto; il file generato non va committato.

## Limiti noti e punti aperti

Quello che resta da decidere. Non sono bug nascosti: sono scelte rimandate.

| Tema | Situazione | Suggerimento |
|---|---|---|
| Migrazioni | Le migrazioni sono in `drizzle/` (`0000_baseline` e poi una per ogni modifica allo schema); MariaDB non annulla una migrazione interrotta a metà; nessun comando per tornare indietro; l'ordine dei `DROP TABLE` scritto da `generate` va corretto a mano (il test lo segnala) | Backup prima di migrare; per annullare una modifica scrivere una nuova migrazione. |
| Limite per IP | Spento in produzione finché non si imposta `CLIENT_IP_HEADER` | Impostarla in base al proxy usato (vedere sicurezza-permessi.md). |
| Archivio del registro | Le voci oltre i 3 mesi finiscono in file `.jsonl.gz` nella cartella dell'archivio, che l'app non cancella mai | Decidere per quanto tenere i file (contengono nomi e azioni), includerli nel backup, spostarli fuori dal server e cancellare i più vecchi. |
| Elenchi senza pagine | Piani e rubrica sono impaginati dal database; catalogo corsi, matrice delle competenze, talento e statistiche caricano ancora tutto | Impaginarli quando i cataloghi superano qualche migliaio di righe. |
| Modalità demo | Con `NEXT_PUBLIC_DEMO_MODE` attiva chiunque può entrare con i profili demo | Non attivarla su sistemi con dati reali. |

## Risolto in questa versione

Punti che erano nell'elenco precedente e ora sono chiusi (ognuno è coperto da test):

- **Tentativi di login**: dopo 3 falliti l'account è bloccato 1 ora (anche con la password giusta); reset da HR/administrator lo sblocca.
- **Collegamento manager**: solo `manager_id`; il nome non dà più alcun potere. Per i database esistenti vedere "Aggiornare un database esistente" in [database.md](database.md).
- **Competenze**: le valutazioni le scrivono solo il manager del dipendente, HR e administrator; non più il dipendente su sé stesso.
- **`allow_employee_self_enroll`, `project_specification`, `database_engine`**: impostazioni mai usate dal codice, rimosse dai valori predefiniti e dal seed; le righe rimaste nei database esistenti si cancellano da sole alla prima lettura delle impostazioni.
- **Password demo nel codice client**: ora la fornisce il server (`GET /api/demo`, solo in modalità demo) e non compare nel bundle di produzione.
- **`scripts/seed.ts` e `LaravelVersionView.tsx`**: eliminati. Il seed si fa con `POST /api/seed`.
- **Audit e recupero password**: aggiunti il registro delle attività e la reimpostazione della password da parte di HR/administrator.
- **Migrazioni**: `drizzle-kit generate` e `migrate` al posto di `push`; migrazione iniziale con lo schema completo, procedura `db:baseline` per i database già esistenti, test che segnala schema e migrazioni non allineati.
- **Sicurezza di rete e sessioni**: intestazioni di sicurezza con CSP a nonce, rifiuto delle scritture da altri siti, segreto delle sessioni ruotabile, TLS e dimensione del pool verso il database, pulizia oraria delle righe scadute, controllo di sessione ogni 60 secondi solo a scheda visibile, `/api/health` senza dettagli.
- **Registro attività**: le voci oltre 3 mesi vanno in file compressi e vengono tolte dalla tabella (archiviazione giornaliera automatica).
- **Limite per IP, password temporanea, recupero via email**: limite di 20 accessi falliti per IP (attivo in produzione solo con `CLIENT_IP_HEADER`); obbligo di scegliere una nuova password dopo una temporanea, applicato dal server; recupero con link per email di 1 ora, monouso, con limiti sulle richieste.
