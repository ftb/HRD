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
| `SESSION_SECRET_PREVIOUS` | solo durante una rotazione | Uno o più segreti precedenti (separati da virgola, 32+ caratteri) ancora accettati per **verificare** i cookie, mai per firmarne di nuovi. Permette di cambiare `SESSION_SECRET` senza disconnettere nessuno (vedere test-e-manutenzione.md). |
| `ALLOWED_ORIGINS` | no | Altri indirizzi (separati da virgola, es. `https://hr.example.it`) da cui il browser può inviare richieste che modificano dati. `APP_BASE_URL` è sempre ammesso. Serve solo se il proxy cambia l'intestazione `Host` e l'app è raggiunta da un indirizzo diverso. |
| `DATABASE_SSL` | in produzione, se il database non è sulla stessa macchina | `off` (default), `on` (connessione cifrata **e** certificato del server verificato) o `no-verify` (cifrata, certificato non verificato: protegge dall'ascolto, non dall'impersonazione). Qualunque altro valore blocca l'avvio, invece di collegarsi senza cifratura. |
| `DATABASE_SSL_CA_FILE` | no | Percorso del certificato dell'autorità (formato PEM) se il database usa una CA privata. |
| `DB_POOL_SIZE` | no | Connessioni che **ogni istanza** dell'app tiene al massimo (1-100, default 10). Vedere "Più istanze e molti utenti". |
| `ALLOW_SEED` | no | In produzione l'endpoint `POST /api/seed` è disabilitato salvo `ALLOW_SEED=true`. |
| `SEED_DEMO_PASSWORD` | in produzione, se si esegue il seed | Password (almeno 8 caratteri) assegnata a tutti gli account demo. In sviluppo, se manca, vale `password123`. È anche la password che la modalità demo mostra nella pagina di login. |
| `NEXT_PUBLIC_DEMO_MODE` | no | `true` abilita la modalità demo anche in produzione (da impostare **in fase di build**). In sviluppo la modalità demo è sempre attiva. |
| `APP_BASE_URL` | in produzione, per il recupero password | Indirizzo pubblico dell'app, senza barra finale (es. `https://hr.azienda.it`): serve a costruire il link nelle email. Non si usa l'intestazione `Host`. In sviluppo, se manca, vale `http://localhost:3000`. |
| `SMTP_URL` | in produzione, per il recupero password e per le email delle notifiche sui piani | Server di posta in forma `smtps://utente:password@smtp.azienda.it:465` (o `smtp://...:587`). Senza, in produzione l'invio fallisce (la richiesta di recupero risponde comunque 200 e l'errore va nel log del server). In sviluppo, senza `SMTP_URL`, il messaggio è stampato sulla console del server. |
| `DIGEST_TIMEZONE` | no | Fuso orario in cui si leggono l'ora e il lunedì dei riepiloghi delle notifiche (nome IANA, predefinito `Europe/Rome`). L'ora si cambia in Amministrazione → Impostazioni. |
| `AI_PROVIDER` | no | Fornitore delle sintesi con IA: `anthropic` o `openai_compatible`. Senza, si usa Anthropic se c'è `ANTHROPIC_API_KEY`, il compatibile OpenAI se c'è `AI_OPENAI_URL`, altrimenti nessuno. Anche configurato, **non parte nulla finché un amministratore non attiva le sintesi** in Amministrazione → Impostazioni. |
| `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL`, `ANTHROPIC_BASE_URL` | con `anthropic` | Chiave (obbligatoria), modello (predefinito `claude-sonnet-5-5`) e indirizzo di base (predefinito `https://api.anthropic.com`, per un proxy aziendale). |
| `AI_OPENAI_URL`, `AI_OPENAI_API_KEY`, `AI_OPENAI_MODEL`, `AI_OPENAI_AUTH` | con `openai_compatible` | Indirizzo **completo** dell'endpoint `chat/completions` (per Azure OpenAI quello della distribuzione, con `?api-version=`), chiave, modello (facoltativo con Azure) e `AI_OPENAI_AUTH=api-key` per Azure (predefinito `bearer`). L'indirizzo deve essere `https` (`http` solo per `localhost`/`127.0.0.1`). |
| `MAIL_FROM` | no | Mittente delle email, es. `TalentForge <no-reply@azienda.it>`. |
| `MAIL_OUTBOX_DIR` | no (solo test) | Fuori produzione: scrive ogni email come file JSON in questa cartella invece di inviarla. Lo usano i test. |
| `CLIENT_IP_HEADER` | in produzione, per il limite per IP | Intestazione con cui il proxy comunica l'IP del client (`x-forwarded-for`, `x-real-ip`, `cf-connecting-ip`...). **In produzione, senza, il limite per IP è spento.** Impostarla solo se l'app sta dietro a un proxy che la scrive e che il client non può aggirare. Fuori produzione vale `x-forwarded-for`. |
| `TRUSTED_PROXY_HOPS` | no | Quanti proxy vostri stanno davanti all'app (default 1). Per `x-forwarded-for` l'IP si legge da destra a questa posizione. |
| `AUDIT_RETENTION_MONTHS` | no | Mesi in cui le voci del registro attività restano nella tabella; poi vengono archiviate su file e tolte (default 3; `0` = non archiviare mai). |
| `AUDIT_ARCHIVE_DIR` | in produzione, consigliata | Cartella dei file d'archivio del registro (default `./audit-archive`). Percorso assoluto, fuori dall'app, con backup; l'utente dell'app deve poterci scrivere. |
| `LOGIN_IP_MAX_ATTEMPTS` | no | Accessi falliti ammessi per IP prima del blocco di 1 ora (default 20, minimo 3). |
| `AUTH_MODE` | no | `password` (default), `both` o `sso`: come si accede. Con `sso` le password funzionano solo per `SSO_LOCAL_ADMIN_EMAILS`. Un valore diverso blocca l'avvio. Vedere [sso-scim.md](sso-scim.md). |
| `OIDC_TENANT_ID` | con `AUTH_MODE` ≠ `password` | ID directory (tenant) di Microsoft Entra: da qui l'emittente `https://login.microsoftonline.com/<tenant>/v2.0`; il token deve essere di quel tenant. |
| `OIDC_ISSUER` | alternativa a `OIDC_TENANT_ID` | Emittente di un altro provider OIDC (https; `http://localhost` solo fuori produzione). |
| `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET` | con `AUTH_MODE` ≠ `password` | Dati della registrazione app. L'indirizzo di ritorno da registrare è `APP_BASE_URL` + `/api/auth/sso/callback`. |
| `SSO_LOCAL_ADMIN_EMAILS` | consigliata con `sso` | Email (separate da virgola) che possono ancora usare la password in modalità `sso`: gli amministratori d'emergenza. |
| `SSO_LINK_BY_EMAIL` | no | Default `true`: al primo accesso la persona è abbinata all'account con la stessa email. `false`: solo identità già collegate o create da SCIM. |
| `SSO_AUTO_PROVISION` | no | Default `false`. `true` crea un account `employee` al primo accesso di chi non ne ha. |
| `SSO_ALLOWED_DOMAINS` | no | Domini email ammessi per abbinare o creare (es. `azienda.it,corp.azienda.it`). Vuoto = tutti. |
| `OIDC_LOGOUT_AT_IDP` | no | `true`: il logout porta anche all'uscita da Entra. |
| `SCIM_TOKEN` | per il provisioning | Token (32+ caratteri casuali) che Entra invia a `/api/scim/v2`. Senza, SCIM risponde 404. |
| `SCIM_TOKEN_PREVIOUS` | solo durante una rotazione | Token precedenti ancora accettati. |
| `TEAMS_TENANT_ID`, `TEAMS_CLIENT_ID`, `TEAMS_CLIENT_SECRET` | no | La registrazione in Microsoft Entra con cui l'app manda gli avvisi personali nel feed attività di Teams (permesso applicativo `TeamsActivity.Send`). Servono tutte e tre (due GUID e il segreto); senza, la funzione è spenta. Vedere [integrazioni.md](integrazioni.md). |
| `WEBHOOK_ALLOW_PRIVATE_NETWORK` | no | `1` permette ai webhook in uscita il `http` semplice e gli indirizzi su reti private (di norma rifiutati). Serve per un sistema interno o per i test; con Teams e un servizio pubblico resta spento. Vedere [integrazioni.md](integrazioni.md). |
| `API_RATE_LIMIT_PER_MINUTE` | no | Richieste al minuto per ogni chiave dell'API pubblica (default 600). Vedere [integrazioni.md](integrazioni.md). |
| `LOG_LEVEL`, `LOG_FORMAT` | no | Livello (`debug`, `info`, `warn`, `error`; default `info`) e formato (`json` in produzione, `text` altrove) del log su stdout. Vedere [docker-ci-osservabilita.md](docker-ci-osservabilita.md). |
| `METRICS_TOKEN` | per le metriche | Token (32+ caratteri) per `GET /api/metrics` (formato Prometheus). Senza, l'endpoint risponde 404. |
| `NODE_ENV` | impostata da Next.js | `development`, `production` o `test`. Cambia i controlli sopra. |

**Modalità demo.** Quando è attiva, la pagina di login precompila l'account di Alex Rivera con la password demo e mostra i pulsanti di accesso rapido con un clic per profilo. La password demo non è scritta nel codice del browser: la pagina la chiede a `GET /api/demo`, che risponde solo con la modalità demo attiva (404 altrimenti) e restituisce la password con cui è stato fatto il seed. Resta comunque vero che con la modalità demo attiva chiunque raggiunga il sito può entrare con qualsiasi profilo demo: **non attivarla su un sistema con dati reali**.

## 3. Tabelle

`drizzle.config.ts` legge lo stesso `DATABASE_URL` dell'app (dall'ambiente o da `.env`), quindi non c'è più un URL da tenere allineato. Poi:

```bash
npm run db:migrate
```

Il comando (`scripts/db-migrate.mjs`, stesso motore di `drizzle-kit migrate` ma con errori leggibili e senza bisogno di `drizzle-kit`) applica le migrazioni di `drizzle/` al database: su un database vuoto crea tutte le tabelle, su uno esistente applica solo quelle mancanti. Si esegue a ogni aggiornamento del codice, prima di avviare la nuova versione. Per un database creato in passato con `drizzle-kit push` vedere "Database già creato con `push`" in [database.md](database.md).

## 4. Avvio

Con Docker: `docker compose up -d --build` avvia database, migrazione, più istanze e nginx; vedere [docker-ci-osservabilita.md](docker-ci-osservabilita.md). `.env.example` elenca le variabili.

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
| `elena.rostova@company.internal` | hr | |
| `sarah.jenkins@company.internal` | manager | manager di Alex Rivera |
| `marcus.vance@company.internal` | manager | manager di Priya Patel |
| `alex.rivera@company.internal` | employee | manager: Sarah Jenkins |
| `priya.patel@company.internal` | employee | manager: Marcus Vance |
| `david.kim@company.internal`, `sofia.mendez@company.internal`, `jordan.hayes@company.internal`, `amara.nwosu@company.internal` | employee | |

## Più istanze e molti utenti

Pensato per circa 10.000 utenti e 6 o più istanze dell'app dietro un bilanciatore. Le istanze non condividono nulla in memoria: sessioni, contatori di login, blocchi, token di recupero e registro sono nel database, quindi **non servono sessioni "appiccicose"** e un'istanza può essere spenta o riavviata senza disconnettere nessuno.

- **Connessioni al database**: istanze × `DB_POOL_SIZE` (6 × 10 = 60 con i valori di default) più qualche connessione per le operazioni di servizio deve restare sotto `max_connections` di MariaDB (default 151). Con più istanze o un pool più grande alzare `max_connections`, oppure mettere un proxy di connessioni davanti al database.
- **Carico tipico**: ogni richiesta autenticata fa due letture indicizzate (sessione e dipendente). Misurato su una macchina di prova a 2 core, con database e generatore di carico sulla stessa macchina, un'istanza regge circa 270-380 richieste/secondo su `/api/auth/me` (mediana 28 ms a 8 richieste in parallelo). 10.000 persone con la pagina visibile, che ogni minuto controllano la sessione, sono circa 170 richieste/secondo in tutto, cioè meno di 30 per istanza su 6. Il controllo ogni 60 secondi (era 20) e solo a scheda visibile serve a tenerlo basso; la revoca di una sessione vale comunque alla richiesta successiva, il controllo decide solo dopo quanto una pagina ferma torna al login. Il numero va rimisurato sull'hardware reale prima del rilascio.
- **Elenchi lunghi**: piani (`GET /api/plans`, `GET /api/plans/summary`) e rubrica (`GET /api/employees`) si filtrano, si cercano e si impaginano nel database; la pagina dei piani ne chiede 24 alla volta, la rubrica 30, i selettori di persona 8 e quello dei piani nel catalogo 20. Le cifre in alto nella pagina dei piani arrivano da `/api/plans/summary`, non dal conteggio delle righe a video. La ricerca è un `LIKE '%testo%'` su colonne di testo: va bene per decine di migliaia di righe, oltre servirebbe un indice di testo. Restano senza pagine, perché più piccoli, cataloghi (corsi, competenze), talento e statistiche.
- **Lavori periodici** (`src/instrumentation.ts`): ogni istanza li avvia, ma un blocco su MariaDB (`GET_LOCK`) fa lavorare una sola alla volta. Pulizia ogni ora (con un primo avvio sfalsato a caso, così un rilascio di 6 istanze non colpisce il database nello stesso secondo) e archiviazione del registro ogni giorno.
- **Cartella d'archivio del registro** (`AUDIT_ARCHIVE_DIR`): è una cartella locale. Con più istanze deve essere un **volume condiviso** (o la stessa cartella montata ovunque), altrimenti ogni istanza scrive file diversi sul proprio disco. I nomi dei file dipendono dagli id delle voci, quindi due istanze non si sovrappongono.
- **Indirizzo IP e uffici grandi**: il limite per IP (20 accessi falliti all'ora) conta i fallimenti di **tutti** quelli che escono dallo stesso indirizzo. Con migliaia di persone dietro un unico indirizzo aziendale (NAT) è facile superarlo con i normali errori di digitazione e bloccare l'ufficio per un'ora. Alzare `LOGIN_IP_MAX_ATTEMPTS` (ad esempio 200-500) in proporzione alle persone che condividono l'uscita; il blocco per account (3 tentativi) resta quello che protegge le persone.
- **Bilanciatore**: terminare il TLS lì, inoltrare `Host` e l'IP del client (`CLIENT_IP_HEADER`, `TRUSTED_PROXY_HOPS`), e usare `/api/health` come controllo di prontezza (risponde 200 solo se il database risponde, 503 altrimenti, senza dettagli) e `/api/health/live` per i riavvii. Un esempio completo (compose + nginx) è in [docker-ci-osservabilita.md](docker-ci-osservabilita.md).
- **Variabili `NEXT_PUBLIC_*`**: vanno impostate **alla build**, non solo all'avvio. Le pagine ora sono generate a ogni richiesta (per il nonce della policy di sicurezza): un valore presente solo a runtime fa vedere al server una cosa e al browser un'altra, e React segnala un errore di idratazione.

## Produzione: lista di controllo

- `SESSION_SECRET` impostato (32+ caratteri casuali).
- `NEXT_PUBLIC_DEMO_MODE` **non** impostato, al momento della build.
- `APP_BASE_URL`, `SMTP_URL` e `MAIL_FROM` impostati e provati con una richiesta "Password dimenticata?" su un account vero.
- `CLIENT_IP_HEADER` (ed eventualmente `TRUSTED_PROXY_HOPS`) impostati in base al proxy davanti all'app, altrimenti il limite per IP resta spento.
- `ALLOW_SEED` assente, salvo il primo caricamento controllato; se si fa il seed, `SEED_DEMO_PASSWORD` scelta e poi password personali per gli utenti reali.
- Il sito servito solo in HTTPS: in produzione il cookie di sessione ha l'attributo `Secure`.
- Database con utente dedicato e permessi limitati a `app_db`.
- `DATABASE_SSL=on` (con `DATABASE_SSL_CA_FILE` se la CA è privata) quando il database non è sulla stessa macchina: in produzione, senza, l'app scrive un avviso all'avvio.
- `DB_POOL_SIZE` scelto in modo che istanze × pool stia sotto `max_connections` del database.
- `AUDIT_ARCHIVE_DIR` su un volume condiviso da tutte le istanze.
- Accesso aziendale: `AUTH_MODE=sso`, `OIDC_*`, `SSO_LOCAL_ADMIN_EMAILS` (uno o due account d'emergenza con password lunga), `SCIM_TOKEN` per il provisioning; l'avviso "Sign-in configuration" nel log all'avvio deve mancare (vedere [sso-scim.md](sso-scim.md)).
- `LOGIN_IP_MAX_ATTEMPTS` adeguato alle persone che escono dallo stesso indirizzo.
- Il bilanciatore inoltra `Host` e l'IP del client; se cambia `Host`, impostare `APP_BASE_URL` (o `ALLOWED_ORIGINS`) con l'indirizzo pubblico, altrimenti le scritture dal browser sono rifiutate.
- `AUDIT_ARCHIVE_DIR` su un percorso assoluto scrivibile dall'app, incluso nel backup, con una regola su quanto tenere i file più vecchi.
- `npm run db:migrate` eseguito sul database prima di avviare la nuova versione (dopo un backup).
- Log: `LOG_FORMAT=json` (default in produzione) raccolto da stdout; il `METRICS_TOKEN` impostato e `/api/metrics` **non** pubblicato all'esterno; probe di liveness su `/api/health/live` e di readiness su `/api/health` (vedere [docker-ci-osservabilita.md](docker-ci-osservabilita.md)).
- Backup del database (l'applicazione non ne fa).
