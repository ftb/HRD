# Database

MariaDB 10.11+, schema definito in `src/db/schema.ts` (Drizzle, `mysql-core`). Le tabelle si creano con `npm run db:migrate` (migrazioni in `drizzle/`).

## Diagramma

```mermaid
erDiagram
  departments ||--o{ employees : "department_id"
  employees ||--o{ development_plans : "employee_id"
  employees ||--o{ employee_competencies : "employee_id"
  competencies ||--o{ employee_competencies : "competency_id"
  development_plans ||--o{ plan_goals : "plan_id"
  development_plans ||--o{ plan_reviews : "plan_id"
```

Le tabelle `system_settings`, `training_courses`, `career_blueprints` e `target_roles` sono indipendenti (nessuna chiave esterna).

## Tabelle

| Tabella | Scopo | Campi principali |
|---|---|---|
| `departments` | Aree aziendali | `name`, `code` (univoco), `budget` (default 25000), `description`, `icon` |
| `employees` | Persone e account | `name`, `email` (univoca), `password` (hash scrypt), `must_change_password` (vero dopo una password temporanea), `deactivated_at` (millisecondi dal 1970; valorizzato = disattivato dal provider, niente accesso, dati conservati), `scim_external_id` (id della persona nel provider, univoco; con Entra l'object id), `role`, `preferred_language`, `department_id`, `title`, `level`, `manager_id` (chi ha i poteri di manager), `manager_name` (solo etichetta da mostrare), dati del profilo e del CV, `status` |
| `system_settings` | Impostazioni | `key` (univoca), `value`, `description` |
| `competencies` | Quadro delle competenze | `name`, `category`, `description`, `benchmarks`, `active`, `valid_from`, `valid_to` (come le altre tre tabelle dei cataloghi: vedere sotto) |
| `employee_competencies` | Valutazioni | `employee_id`, `competency_id`, `current_score` e `target_score` (1-5), `notes`, `last_assessed_date` |
| `development_plans` | Piani di sviluppo (indici su `updated_at, id` e su `status` per l'elenco, migrazione `0019`) | `employee_id`, `title`, `period`, `target_role`, `status`, `priority`, `career_vision`, `strengths`, `areas_for_growth`, `budget_allocated`, `budget_spent`, mentore, `completion_percentage`, date, `manager_signoff`, `employee_signoff`, `manager_signed_at`, `employee_signed_at` (epoch ms; null se la firma manca o è antecedente alla registrazione della data) |
| `plan_objectives` | Obiettivi (OKR) del piano | `plan_id` (cascata), `title`, `description`. Migrazione `0009`. |
| `plan_key_results` | Risultati chiave di un obiettivo | `objective_id` (cascata), `title`, `unit`, `start_value`, `target_value`, `current_value` (numeri decimali). Il progresso non è salvato: si calcola (`src/lib/okr.ts`). |
| `one_to_one_meetings` | Incontri 1:1 di una persona con il suo manager | `employee_id` (cascata), `held_on` (giorno `AAAA-MM-GG`), `topic`, `notes` (condivise), `next_steps`, `created_by` (`ON DELETE SET NULL`). Migrazione `0010`. |
| `one_to_one_private_notes` | Nota privata di un partecipante su un incontro | `meeting_id` e `author_id` (cascata), `body`; la coppia è unica. Solo l'autore la legge. |
| `recognitions` | Riconoscimenti (ringraziamenti) tra colleghi | `recipient_id` (cascata), `giver_id` (`ON DELETE SET NULL`), `message`, `value` (facoltativo), `visibility` (`public` bacheca o `restricted`), `created_at`. Migrazione `0011`. |
| `ai_summaries` | Sintesi scritte dal fornitore di IA, salvate per non richiederle di nuovo | `kind` (`plan`, `meeting`, `path`), `subject_id`, `language`, `input_hash` (impronta di ciò che è stato inviato), `text`, `provider`, `model`, `created_by` (`ON DELETE SET NULL`), `created_at`. La quaterna (`kind`, `subject_id`, `language`, `input_hash`) è unica. Migrazione `0012`. La pulizia oraria le cancella dopo 30 giorni. |
| `plan_goals` | Obiettivi del piano | `plan_id`, `title`, `framework_category`, `status`, `priority`, `success_criteria`, `evidence_notes`, `estimated_hours`, `cost`, `target_date`, e per l'autoapprendimento `resource_type`, `resource_creator`, `resource_url`, `key_result_id` (facoltativo, collega l'azione a un risultato chiave; `ON DELETE SET NULL`, migrazione `0009`) |
| `plan_reviews` | Check-in e feedback | `plan_id`, `reviewer_name`, `reviewer_role`, `review_date`, `overall_rating`, `key_achievements`, `feedback`, `employee_reflections`, `next_milestones`, `status` |
| `training_courses` | Catalogo formativo | `title`, `provider`, `category`, `framework_category`, `duration_hours`, `cost`, `level`, `skills_covered`, `certification_offered`, `url` |
| `career_blueprints` | Modelli di piano per ruolo | `name`, `target_role`, `department_name`, `period`, testi, `budget_allocated`, `goals_json` |
| `target_roles` | Ruoli obiettivo e benchmark | `title`, `department`, `level`, `core_competencies`, `benchmark_target_score`, `target_annual_budget`, `experience_years` |
| `password_reset_tokens` | Link di recupero password | `employee_id` (elimina in cascata), `token_hash` (SHA-256 del token, unico; il token non è salvato), `expires_at` (millisecondi dal 1970), `created_at` |
| `login_throttle` | Blocchi e limiti (accessi per account e per IP, richieste di recupero) | `key` (SHA-256 di ambito + valore, ad esempio `account` + email o `ip` + indirizzo; chiave primaria), `attempts`, `first_attempt_at` e `locked_until` (millisecondi dal 1970). Non contiene email in chiaro. |
| `api_keys` | Chiavi dell'API pubblica | `name`, `key_prefix` (le prime 12 lettere, per riconoscerla), `key_hash` (SHA-256, unico: la chiave non è salvata), `scopes` (elenco separato da virgole), `created_by` (se la persona è eliminata resta la riga), `created_by_name`, `expires_at`, `last_used_at`, `revoked_at` (millisecondi dal 1970), `created_at`. Aggiunta dalla migrazione `0015`. Il seed la svuota insieme alle altre (gli id delle persone possono ripetersi: nessuna chiave emessa prima deve restare valida). Vedere [integrazioni.md](integrazioni.md). |
| `webhooks` | Webhook in uscita (canale Teams o JSON firmato) | `name`, `kind` (`generic`, `teams`), `url` (per Teams è una credenziale: l'interfaccia non la mostra più), `secret_enc` (segreto di firma cifrato AES-256-GCM con chiave derivata da `SESSION_SECRET`; vuoto per Teams), `events` (elenco separato da virgole), `active`, `created_by` (`ON DELETE SET NULL`), `created_by_name`, `last_status` (`sent`, `failed`), `last_delivery_at` (ms), `created_at`. Aggiunta dalla migrazione `0016`. Il seed la svuota. |
| `webhook_deliveries` | Coda e registro delle consegne dei webhook | `webhook_id` (elimina in cascata), `event_key` (la chiave di deduplica della notifica) e `event_type`, `payload` (JSON), `status` (`pending`, `sent`, `failed`), `attempts`, `next_attempt_at` (ms), `last_code`, `last_error` (frase breve), `delivered_at`, `created_at`. La coppia (`webhook_id`, `event_key`) è unica: lo stesso evento si accoda una volta per webhook. Indice su (`status`, `next_attempt_at`) per cercare ciò che è dovuto. La pulizia oraria cancella le righe più vecchie di 30 giorni. Migrazione `0016`. |
| `calendar_feeds` | Il link al calendario personale (feed iCalendar) | `employee_id` (unico: un link per persona; elimina in cascata), `token_hash` (SHA-256 del segreto nel link, unico: il link non è salvato), `last_fetched_at` (ms, aggiornato al massimo una volta al minuto), `created_at`. Un nuovo link sostituisce la riga. Migrazione `0018`. Il seed la svuota. Vedere [integrazioni.md](integrazioni.md). |
| `potential_assessments` | Valutazione del potenziale: un file PDF o Word per persona | `employee_id` (unico, elimina in cascata), `file_name`, `mime_type`, `size` (byte, massimo 5 MB), `content` (`LONGBLOB`: il file è nel database perché con più istanze non esiste una cartella condivisa), `uploaded_by`, `uploaded_at`. Aggiunta dalla migrazione `0005`. Il server MariaDB deve avere `max_allowed_packet` di almeno 8 MB (il default dalla 10.2 è 16 MB). Il seed svuota anche questa tabella. |
| `notifications` | Notifiche per le persone (campanella ed email) | `employee_id` e `plan_id` (eliminano in cascata), `kind` (`sign_requested`, `sign_waiting`, `plan_started`, `plan_due_soon`, `plan_overdue`, `checkin_late`), `dedupe_key`, `params` (JSON: titolo del piano, data, giorni, nome), `created_at`, `read_at`, `email_status` (`sent`, `failed`, `skipped`, `queued` = in attesa del riepilogo), `teams_status` (`sent`, `failed`, `skipped` = la persona ha spento gli avvisi Teams; vuoto se la funzione era spenta; migrazione `0017`). La coppia (`employee_id`, `dedupe_key`) è unica: lo stesso evento non viene mai notificato due volte, qualunque istanza o giro lo trovi per primo. Aggiunta dalla migrazione `0006`, con la colonna `employees.notify_email` (predefinito `true`); la migrazione `0008` aggiunge `employees.notify_email_mode` (`immediate` predefinito, `daily`, `weekly`); la `0017` aggiunge `employees.notify_teams` (predefinito `true`). Il seed svuota anche questa tabella; la pulizia oraria toglie le notifiche lette da più di 90 giorni e tutte quelle più vecchie di un anno. |
| `talent_assessments` | Valutazione del talento di una persona (9-box e rischio di perdita) | `employee_id` (unico, elimina in cascata), `performance`, `potential`, `flight_risk` (rischio di uscita), `loss_impact` (impatto della perdita), tutti da 1 a 3 e facoltativi (la persona è nella 9-box se ha prestazione e potenziale; nell'elenco del rischio se ha il rischio), `notes`, `updated_by`, `updated_at`. Aggiunta dalla migrazione `0007`. Non c'è storico: i cambiamenti restano nel registro di audit (`talent.rate`, `talent.clear`). |
| `system_settings` (chiavi `feature_one_to_one`, `feature_recognitions`) | Sezioni opzionali | `"true"`/`"false"`, assenti = spente; nessuna migrazione, le chiavi si aggiungono da sole. |
| `talent_pools`, `talent_pool_members` | Bacini di talento (funzione attivabile) | Bacino: `name` (unico), `description`. Membro: `pool_id` e `employee_id` (eliminano in cascata), coppia unica. Migrazione `0007`. |
| `key_roles`, `succession_candidates` | Ruoli chiave e successori (funzione attivabile) | Ruolo: `title`, `department_id` e `incumbent_id` (diventano `NULL` se il reparto o la persona sono eliminati), `description`. Successore: `role_id` e `employee_id` (in cascata), `readiness` (`ready_now`, `1_2_years`, `3_plus_years`), `notes`, coppia unica. Migrazione `0007`. |
| `sessions` | Sessioni aperte (una riga per accesso) | `employee_id` (elimina in cascata), `token_hash` (SHA-256 dell'id nel cookie, unico; l'id non è salvato), `created_at`, `last_seen_at` (aggiornato al massimo una volta al minuto), `expires_at` (millisecondi dal 1970), `user_agent`, `ip`. Cancellare una riga chiude la sessione subito. |
| `sso_identities` | Collegamento tra un account e la persona nel provider di accesso | `employee_id` (elimina in cascata), `issuer`, `subject` (id della persona presso quel provider; univoci insieme; una sola identità per dipendente e provider), `created_at`, `last_login_at` (millisecondi dal 1970) |
| `audit_log` | Registro delle attività | `created_at`, `actor_id`, `actor_name`, `action` (es. `plan.update`), `entity`, `entity_id`, `details` (JSON; mai password né testi liberi dei piani) |

## Valori ammessi

Sono stringhe libere nel database; il codice usa questi valori.

| Campo | Valori |
|---|---|
| `employees.role` | `employee`, `manager`, `hr`, `hr_development`, `administrator` (colonna di testo: il nuovo valore non richiede migrazioni; elenco in `src/lib/roles.ts`). Il valore `hr` si chiamava `hr_director`: la migrazione `0004` aggiorna le righe esistenti (con più istanze, applicatela prima di avviare il codice nuovo, perché il codice nuovo non riconosce più il vecchio valore) |
| `employees.preferred_language` | `it`, `en`, `es`, `fr`, `de` |
| `employees.status` | `active`, `on_leave` |
| `development_plans.status` | `draft`, `in_progress`, `under_review`, `completed`, `needs_attention`. Un piano creato dall'API nasce `draft` e passa a `in_progress` quando `employee_signoff` e `manager_signoff` sono entrambi veri (solo se la richiesta non imposta già lo `status`). Il valore predefinito della colonna resta `in_progress`, usato dai dati di esempio. Le firme sono definitive: una volta vere non tornano false e le loro date (`*_signed_at`) non cambiano. Le firme già presenti prima della migrazione `0002` non hanno data. |
| `development_plans.priority`, `plan_goals.priority` | `low`, `medium`, `high` |
| `plan_goals.framework_category` | `experiential_70`, `social_20`, `formal_10`, `self_learning` (autoapprendimento: fuori dalle percentuali 70-20-10) |
| `plan_goals.resource_type` | solo per `self_learning`, facoltativo: `book`, `film`, `video`, `podcast`; `resource_creator` (autore, regista, canale; max 300 caratteri) e `resource_url` (link `http`/`https`, max 2000) sono facoltativi come il tipo. Per le altre categorie le tre colonne sono sempre nulle. Aggiunte dalla migrazione `0003`. Anche gli obiettivi nel JSON `career_blueprints.goals_json` possono essere `self_learning` con gli stessi tre campi facoltativi (`resourceType`, `resourceCreator`, `resourceUrl`); quando da un modello nasce un piano si copiano sull'obiettivo. |
| `plan_goals.status` | `not_started`, `in_progress`, `completed` |
| `plan_reviews.overall_rating` | `Exceeding Expectations`, `On Track`, `Needs Attention`, `Blocked` |

## Relazioni e cancellazioni

- `competencies`, `training_courses`, `career_blueprints` e `target_roles` hanno `active` (booleano, predefinito vero) e `valid_from` / `valid_to` (testo `YYYY-MM-DD`, facoltativi). Una voce è in uso se è attiva e oggi (UTC) è tra le due date. Migrazione `0013`; le righe esistenti restano in uso.
- `development_plans.employee_id`, `plan_goals.plan_id`, `plan_reviews.plan_id` e le chiavi di `employee_competencies` sono chiavi esterne con `ON DELETE CASCADE`: cancellare un dipendente cancella piani, obiettivi, review e valutazioni.
- `employees.department_id` ha `ON DELETE SET NULL` (migrazione 0014): cancellare un dipartimento **non** cancella le persone, che restano senza dipartimento.
- `employees.manager_id` **non** è una chiave esterna ed è **l'unico** legame che dà i poteri di manager (vedere [sicurezza-permessi.md](sicurezza-permessi.md)). `manager_name` è un'etichetta del tipo `"Sarah Jenkins (VP Engineering)"`: l'applicazione la scrive da sola quando si sceglie il manager e serve per mostrarlo nelle liste; con un manager esterno al sistema (per esempio il consiglio di amministrazione) resta un testo libero e non dà alcun accesso.
- Le tabelle `login_throttle` e `audit_log` non hanno relazioni. Il seed le svuota insieme alle altre, e svuota anche `sessions`, `password_reset_tokens` e `sso_identities` (gli id dei dipendenti possono ripetersi dopo il ricaricamento: nulla di emesso per le vecchie righe deve restare valido).

## Convenzioni

- Chiavi primarie `int` con auto-incremento; le chiavi esterne sono `int` per avere lo stesso tipo.
- Le colonne univoche (`email`, `code`, `key`) sono `varchar(255)`, perché MariaDB non indicizza `text` senza lunghezza.
- Date di calendario (`start_date`, `review_date`, ...) sono `text` in formato `YYYY-MM-DD`; `created_at` e `updated_at` sono `TIMESTAMP` in UTC.
- Le colonne `work_experience`, `education`, `certifications`, `skills`, `spoken_languages` e `goals_json` contengono JSON serializzato.
- Gli importi (`budget`, `cost`) sono interi, senza decimali né valuta.
- `completion_percentage` e `budget_spent` di un piano sono **ricalcolati** a ogni modifica di un obiettivo (percentuale di obiettivi completati e somma dei costi degli obiettivi).

## Migrazioni

Lo schema si gestisce con migrazioni versionate (`drizzle-kit generate` e `migrate`), non più con `push`.

| Comando | Cosa fa |
|---|---|
| `npm run db:generate` | Confronta `src/db/schema.ts` con le migrazioni esistenti e scrive il nuovo file SQL in `drizzle/` (non tocca il database). Il file va controllato e committato insieme alla modifica dello schema. |
| `npm run db:migrate` | Applica al database di `DATABASE_URL` le migrazioni non ancora applicate, nell'ordine (`scripts/db-migrate.mjs`, stesso motore e stesso registro `__drizzle_migrations` di `drizzle-kit migrate`). Ripetibile: quelle già applicate non si rieseguono. Su un database vuoto crea tutte le tabelle. Se una istruzione fallisce stampa l'errore di MariaDB e l'istruzione, ed esce con codice 1 (`drizzle-kit migrate` mostra solo uno spinner, senza il motivo). |
| `npm run db:baseline` | Una sola volta, per un database creato **prima** con `drizzle-kit push`: segna `0000_baseline` come già applicata, senza toccare i dati. |

- `drizzle/0000_baseline.sql` contiene lo schema completo di questa versione (15 tabelle). È stato verificato che su un database vuoto produce lo stesso schema che dava `push`.
- Un test (`tests/unit/migrations.test.ts`) fallisce se `src/db/schema.ts` e le migrazioni non coincidono: chi modifica lo schema deve eseguire `db:generate` e committare il file.
- **Non modificare né cancellare file già applicati** in `drizzle/` (compreso `meta/`): si aggiunge sempre una migrazione nuova.
- MariaDB non annulla le modifiche allo schema se una migrazione si interrompe a metà: fare il backup prima di migrare un database con dati e, se fallisce, riportarlo allo stato precedente prima di ripetere.
- Le migrazioni che toccano dati (non solo struttura) si scrivono a mano con `npx drizzle-kit generate --custom --name=<nome>`.
- `db:migrate` usa solo dipendenze di produzione (`drizzle-orm`, `mysql2`): funziona anche su un'installazione con `--omit=dev`. `db:generate` richiede `drizzle-kit`, che è una dipendenza di sviluppo.

### Eliminare tabelle e chiavi esterne

Quando una migrazione elimina tabelle, **le tabelle che puntano a un'altra con una chiave esterna vanno eliminate prima di quella a cui puntano** (figlie prima dei padri). `drizzle-kit generate` scrive i `DROP TABLE` in ordine alfabetico, quindi può mettere il padre per primo: MariaDB lo rifiuta (errore 1451, "Cannot delete or update a parent row") e la migrazione si ferma. Provato: eliminando `development_plans`, `plan_goals` e `plan_reviews`, `generate` produce `DROP TABLE development_plans` per primo e `migrate` fallisce; riordinando le tre istruzioni (figlie, poi padre) la migrazione passa.

- Dopo `db:generate`, aprire il file SQL e riordinare a mano i `DROP TABLE`.
- Il test `tests/unit/migrations.test.ts` simula le istruzioni di ogni migrazione e **fallisce** se una tabella viene eliminata mentre un'altra ha ancora una chiave esterna verso di lei, o se una chiave punta a una tabella non ancora creata. Quindi l'errore emerge nei test, non durante il rilascio.
- Il controllo non disattiva le chiavi esterne (`FOREIGN_KEY_CHECKS`) durante le migrazioni: sarebbe un modo per aggirare l'errore, ma permetterebbe di aggiungere una chiave su dati incoerenti senza accorgersene.
- Aggiungere una chiave esterna o renderla più stretta su una tabella con dati può fallire (errore 1452) se ci sono righe che non la rispettano: sistemarle prima, in una migrazione di dati.
- Il **seed** (che svuota le tabelle con `TRUNCATE`) disattiva le chiavi esterne solo per la propria connessione e le riattiva sempre, anche se qualcosa fallisce. L'elenco delle tabelle da svuotare (`SEED_WIPE_TABLES`) è confrontato con lo schema da `tests/unit/seed-wipe.test.ts`: una tabella nuova non può restare fuori.

### Database già creato con `push`

1. Fare un backup, poi `npm run db:baseline`. Lo script controlla che tutte le tabelle e colonne di `0000_baseline` esistano e, se manca qualcosa, elenca cosa e si ferma senza scrivere niente. Si ferma anche se il database è già gestito da `migrate`.
2. Se elenca tabelle o colonne mancanti (database creato con una versione precedente): eseguire a mano le istruzioni corrispondenti di `drizzle/0000_baseline.sql` (i `CREATE TABLE` delle tabelle mancanti, con le loro chiavi esterne (`ALTER TABLE ... ADD CONSTRAINT`) in fondo al file; per una colonna mancante un `ALTER TABLE ... ADD` con la definizione che trova nel `CREATE TABLE` della tabella, ad esempio `ALTER TABLE employees ADD must_change_password boolean NOT NULL DEFAULT false;`), poi ripetere il punto 1.
3. Da qui in poi solo `db:migrate`. Provato: dopo il baseline `db:migrate` non fa nulla e una migrazione successiva si applica regolarmente.

**Non usare `drizzle-kit push` per controllare o aggiornare** un database MariaDB: confrontando lo schema propone sempre una lunga serie di `MODIFY COLUMN` su colonne che sono già giuste (anche su un database appena creato) e a volte fallisce (`Multiple primary key defined`). Lo script di baseline controlla l'esistenza di tabelle e colonne, non i loro tipi: per un database con dati veri confrontare `SHOW CREATE TABLE` con `0000_baseline.sql`.

## Aggiornare un database esistente

Dopo aver ricevuto questa versione del codice:

1. **Schema**: un database creato con la versione precedente non ha `login_throttle`, `audit_log`, `password_reset_tokens`, `sessions` e la colonna `employees.must_change_password` (default `false`: gli utenti esistenti non devono cambiare niente). Si aggiungono con le istruzioni di `0000_baseline.sql` e poi si esegue `npm run db:baseline` (vedere "Database già creato con `push`" sopra). Un database nuovo usa solo `npm run db:migrate`.
2. **Collegamento manager**: il confronto per nome non esiste più, quindi i dipendenti che oggi hanno solo `manager_name` perdono l'accesso del manager finché non hanno `manager_id`. Prima di tutto vedere chi è coinvolto:

```sql
SELECT e.id, e.name, e.manager_name, m.id AS manager_id_trovato, m.name AS manager_trovato
FROM employees e
LEFT JOIN employees m
  ON m.role = 'manager' AND LOWER(e.manager_name) LIKE CONCAT(LOWER(m.name), '%')
WHERE e.manager_id IS NULL AND e.manager_name IS NOT NULL AND e.manager_name <> '';
```

   Controllare che ogni riga abbia un solo manager trovato (nessun omonimo), poi applicare:

```sql
UPDATE employees e
JOIN employees m
  ON m.role = 'manager' AND LOWER(e.manager_name) LIKE CONCAT(LOWER(m.name), '%')
SET e.manager_id = m.id
WHERE e.manager_id IS NULL AND e.manager_name IS NOT NULL AND e.manager_name <> '';
```

   I casi rimasti fuori si sistemano dalla Rubrica del Personale o con `PATCH /api/employees/{id}` (`managerId`).
3. **Impostazioni inutilizzate**: le righe `project_specification`, `database_engine` e `allow_employee_self_enroll` di `system_settings` non sono più usate né create; sui database esistenti vengono cancellate automaticamente alla prima lettura delle impostazioni (`GET /api/admin/settings`).
