# Docker, CI, log e metriche

## Immagine Docker

Un'unica immagine (`Dockerfile`) serve sia l'app sia il job di migrazione. Costruzione a più stadi: le dipendenze di sviluppo servono solo alla build, l'immagine finale ha solo quelle di produzione, gira come utente `node` (non root) e contiene `.next`, `public`, `drizzle/` e `scripts/`.

```bash
docker build -t hrd .
docker build --build-arg NEXT_PUBLIC_DEMO_MODE=true -t hrd-demo .   # solo per demo: mai con dati reali
```

- Le variabili `NEXT_PUBLIC_*` si leggono **alla build**, non all'avvio (vedere "Variabili `NEXT_PUBLIC_*`" in [installazione-configurazione.md](installazione-configurazione.md)).
- `HEALTHCHECK` interroga `/api/health/live` (solo il processo, senza database): un'interruzione del database non deve far riavviare tutte le istanze, perché riavviarle non la risolve.
- L'archivio del registro è in `/data/audit-archive` (volume): con più istanze deve essere **lo stesso volume** per tutte.
- La chiusura (SIGTERM) è ordinata: l'app si ferma in circa un secondo e le richieste in corso finiscono.

## Esempio di distribuzione (`compose.yaml`)

Database MariaDB, job di migrazione, N istanze dell'app e nginx davanti.

```bash
cp .env.example .env       # compilare almeno DB_PASSWORD, DB_ROOT_PASSWORD, SESSION_SECRET, APP_BASE_URL
docker compose up -d --build
# http://localhost:8080
APP_REPLICAS=6 docker compose up -d     # più istanze
```

Come funziona:

1. `db` parte e diventa sano.
2. `migrate` applica le migrazioni **una volta** e termina; le istanze partono solo se è riuscito (`service_completed_successfully`). Le istanze non migrano da sole, così sei copie avviate insieme non si pestano i piedi. Anche avviate in parallelo, più copie di `db-migrate` si accodano con un lock di MariaDB (`GET_LOCK`) e applicano ciascuna migrazione una volta sola (provato con 4 avvii simultanei).
3. `app` parte con `APP_REPLICAS` istanze (default 3). Nessuna è "speciale": sessioni, contatori e blocchi sono nel database.
4. `proxy` (nginx) ripartisce le richieste. Docker DNS restituisce tutte le istanze e nginx rilegge ogni 10 secondi, quindi segue le istanze che si fermano o partono. Scrive l'IP del client in `X-Forwarded-For` (senza fidarsi di quello inviato dal client), inoltra `Host` e un `X-Request-Id`, limita `/api/auth/` a 20 richieste/s per indirizzo (un primo argine prima dei contatori dell'app) e **non pubblica `/api/metrics`**. Scrive un log di accesso JSON con lo stesso request id.

È un esempio, non una distribuzione completa: il TLS va terminato davanti (bilanciatore aziendale, ingress) o aggiunto a nginx; il database dentro compose va bene per provare, in produzione si usa quello gestito (con `DATABASE_SSL=on`); i backup non sono inclusi. Con un bilanciatore aziendale davanti a nginx: `$proxy_add_x_forwarded_for` in `docker/hrd-proxy.conf` e `TRUSTED_PROXY_HOPS=2`. In Kubernetes valgono le stesse regole: un job (o init) per la migrazione, `livenessProbe` su `/api/health/live`, `readinessProbe` su `/api/health`, volume condiviso (RWX) per `AUDIT_ARCHIVE_DIR`.

## Log

Ogni evento del server è **una riga su stdout**: dove i container e i raccoglitori di log (Loki, ELK, CloudWatch, Azure Monitor) la leggono.

| Variabile | Valori |
|---|---|
| `LOG_FORMAT` | `json` (default in produzione) o `text` (default altrove, leggibile) |
| `LOG_LEVEL` | `debug`, `info` (default), `warn`, `error` |

```json
{"action":"employee.create","actorId":1,"actorName":"Sophia Thorne","entity":"employee","entityId":42,"time":"2026-12-05T10:00:00.000Z","level":"info","msg":"audit","instance":"3f2a9c1d0b7e"}
```

- Chiavi fisse: `time`, `level`, `msg`, `instance` (l'istanza che ha scritto: nome host del container, per distinguere le 6 copie). Un campo non può sovrascriverle.
- **Errori**: nome, messaggio, codice, `errno`, `sqlState` e le prime righe dello stack; mai il testo SQL né i valori (Drizzle li mette dopo `params:` nel messaggio: vengono tagliati). Il motivo vero (per esempio `ECONNREFUSED`) è nella `cause`.
- **Segreti**: ogni campo il cui nome contiene `password`, `hash`, `secret`, `token`, `authorization` o `cookie` diventa `"[hidden]"`, a qualunque profondità.
- **Registro attività su stdout**: ogni voce scritta nella tabella `audit_log` è anche una riga `"msg":"audit"` (azione, chi, su cosa; **senza** i dettagli, che restano nella tabella), così un SIEM la riceve senza leggere il database. Il registro nella tabella (con l'archiviazione dopo 3 mesi) resta quello ufficiale.
- **Request id**: ogni risposta, API e pagine, ha `X-Request-Id`. Se il bilanciatore ne manda uno fatto di soli caratteri `A-Za-z0-9._-` (8-64), viene mantenuto; altrimenti ne è generato uno nuovo (così nessuno può falsificare una riga di log con un'intestazione). Chi segnala un errore può citarlo, e si ritrova nel log di accesso di nginx.
- Il log di **accesso** (metodo, percorso, stato, durata) è quello del proxy davanti all'app, che vede tutte le richieste: l'app non ne scrive uno suo.

## Controlli di salute

| Endpoint | Controlla | Risposta |
|---|---|---|
| `GET /api/health/live` | che il processo risponda (nessun accesso al database) | 200 `{"ok":true}` |
| `GET /api/health` | che il database risponda (serve anche che sia migrato) | 200 `{"ok":true}` oppure 503 `{"ok":false}`, senza il motivo (va nel log) |

Usare **live** per i riavvii e **health** per decidere se mandare traffico a un'istanza.

## Metriche (Prometheus)

`GET /api/metrics`, formato testo Prometheus. **Spento (404) se `METRICS_TOKEN` non è impostato**; con il token (32+ caratteri) serve `Authorization: Bearer <token>`. Una sessione di administrator non basta: è per lo scraper. Non pubblicarlo sull'indirizzo pubblico (l'esempio nginx risponde 404); lo scraper interroga le istanze direttamente sulla rete interna.

Esempio di `scrape_config`:

```yaml
- job_name: hrd
  metrics_path: /api/metrics
  authorization: { type: Bearer, credentials: "<METRICS_TOKEN>" }
  dns_sd_configs: [{ names: [app], type: A, port: 3000 }]   # una serie per istanza
```

| Metrica | Significato |
|---|---|
| `hrd_up`, `hrd_process_uptime_seconds` | l'istanza è su, da quanto |
| `hrd_process_resident_memory_bytes`, `hrd_nodejs_heap_used_bytes` | memoria dell'istanza |
| `hrd_nodejs_eventloop_lag_p99_seconds` | ritardo del ciclo di eventi (99° percentile): sale se l'istanza è satura |
| `hrd_db_up`, `hrd_db_ping_seconds` | il database risponde, in quanto tempo |
| `hrd_db_pool_connections{state="total\|free\|queued"}` | pool dell'istanza; `queued` > 0 a lungo = alzare `DB_POOL_SIZE` (con il tetto di `max_connections`) |
| `hrd_sessions_active` | sessioni non scadute (di tutte le istanze) |
| `hrd_login_locks_active` | contatori di accesso bloccati ora (account e indirizzi): un picco indica un attacco o un ufficio bloccato |
| `hrd_employees{state="active\|deactivated"}` | account attivi e disattivati (da SCIM) |
| `hrd_audit_log_rows_estimate` | righe del registro (stima dalle statistiche della tabella) |

I conteggi condivisi sono calcolati al massimo ogni 15 secondi per istanza, qualunque sia la frequenza di scraping. **Non ci sono** richieste al secondo, latenza e codici di stato: li vede il proxy/bilanciatore, che è il posto giusto per misurarli (nginx exporter o le metriche del bilanciatore del cloud). Nelle metriche non c'è nulla di personale.

Allarmi consigliati: `hrd_db_up == 0`; `hrd_db_pool_connections{state="queued"} > 0` per 5 minuti; `hrd_nodejs_eventloop_lag_p99_seconds > 0.5`; `hrd_login_locks_active` in forte aumento; istanze `up` meno del previsto.

## Integrazione continua (GitHub Actions)

`.github/workflows/ci.yml` gira a ogni pull request e a ogni push su `main`:

| Job | Cosa fa |
|---|---|
| Typecheck, lint, unit, build | `npm run typecheck`, `lint`, `test`, `build` |
| Dependency audit | `npm audit --omit=dev --audit-level=high`: fallisce se una dipendenza di produzione ha una vulnerabilità alta |
| API tests (plain / both / sso) | MariaDB 10.11 come servizio, migrazioni, app avviata nelle tre modalità di accesso (`scripts/ci-start-app.sh`), con il provider OIDC finto. In `sso` solo i file di SSO e SCIM (le altre suite accedono con la password, rifiutata in quella modalità) |
| Browser tests | Playwright con Chromium, app in modalità `both` (compreso il giro SSO nel browser e la CSP) |
| Docker image and compose | Costruisce l'immagine, avvia `compose.yaml` (database, migrazione, 3 istanze, nginx), controlla che il sito risponda dal proxy, che `/api/metrics` non sia pubblico, che le istanze siano 3 e che le metriche di un'istanza vedano il database |

`.github/dependabot.yml` propone ogni settimana gli aggiornamenti di npm (minor e patch raggruppati), delle azioni e dell'immagine base. Per rendere obbligatori i controlli: Settings → Branches → regola su `main` → "Require status checks".

Gli stessi comandi si eseguono in locale (vedere [tests/README.md](../../tests/README.md)); `scripts/ci-start-app.sh plain|both|sso` avvia l'app come fa la CI.
