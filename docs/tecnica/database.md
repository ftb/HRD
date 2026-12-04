# Database

MariaDB 10.11+, schema definito in `src/db/schema.ts` (Drizzle, `mysql-core`). Le tabelle si creano con `npx drizzle-kit push`.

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
| `employees` | Persone e account | `name`, `email` (univoca), `password` (hash scrypt), `must_change_password` (vero dopo una password temporanea), `role`, `preferred_language`, `department_id`, `title`, `level`, `manager_id` (chi ha i poteri di manager), `manager_name` (solo etichetta da mostrare), dati del profilo e del CV, `status` |
| `system_settings` | Impostazioni | `key` (univoca), `value`, `description` |
| `competencies` | Quadro delle competenze | `name`, `category`, `description`, `benchmarks` |
| `employee_competencies` | Valutazioni | `employee_id`, `competency_id`, `current_score` e `target_score` (1-5), `notes`, `last_assessed_date` |
| `development_plans` | Piani di sviluppo | `employee_id`, `title`, `period`, `target_role`, `status`, `priority`, `career_vision`, `strengths`, `areas_for_growth`, `budget_allocated`, `budget_spent`, mentore, `completion_percentage`, date, `manager_signoff`, `employee_signoff` |
| `plan_goals` | Obiettivi del piano | `plan_id`, `title`, `framework_category`, `status`, `priority`, `success_criteria`, `evidence_notes`, `estimated_hours`, `cost`, `target_date` |
| `plan_reviews` | Check-in e feedback | `plan_id`, `reviewer_name`, `reviewer_role`, `review_date`, `overall_rating`, `key_achievements`, `feedback`, `employee_reflections`, `next_milestones`, `status` |
| `training_courses` | Catalogo formativo | `title`, `provider`, `category`, `framework_category`, `duration_hours`, `cost`, `level`, `skills_covered`, `certification_offered`, `url` |
| `career_blueprints` | Modelli di piano per ruolo | `name`, `target_role`, `department_name`, `period`, testi, `budget_allocated`, `goals_json` |
| `target_roles` | Ruoli obiettivo e benchmark | `title`, `department`, `level`, `core_competencies`, `benchmark_target_score`, `target_annual_budget`, `experience_years` |
| `password_reset_tokens` | Link di recupero password | `employee_id` (elimina in cascata), `token_hash` (SHA-256 del token, unico; il token non è salvato), `expires_at` (millisecondi dal 1970), `created_at` |
| `login_throttle` | Blocchi e limiti (accessi per account e per IP, richieste di recupero) | `key` (SHA-256 di ambito + valore, ad esempio `account` + email o `ip` + indirizzo; chiave primaria), `attempts`, `first_attempt_at` e `locked_until` (millisecondi dal 1970). Non contiene email in chiaro. |
| `sessions` | Sessioni aperte (una riga per accesso) | `employee_id` (elimina in cascata), `token_hash` (SHA-256 dell'id nel cookie, unico; l'id non è salvato), `created_at`, `last_seen_at` (aggiornato al massimo una volta al minuto), `expires_at` (millisecondi dal 1970), `user_agent`, `ip`. Cancellare una riga chiude la sessione subito. |
| `audit_log` | Registro delle attività | `created_at`, `actor_id`, `actor_name`, `action` (es. `plan.update`), `entity`, `entity_id`, `details` (JSON; mai password né testi liberi dei piani) |

## Valori ammessi

Sono stringhe libere nel database; il codice usa questi valori.

| Campo | Valori |
|---|---|
| `employees.role` | `employee`, `manager`, `hr_director`, `administrator` |
| `employees.preferred_language` | `it`, `en`, `es`, `fr`, `de` |
| `employees.status` | `active`, `on_leave` |
| `development_plans.status` | `draft`, `in_progress`, `under_review`, `completed`, `needs_attention` |
| `development_plans.priority`, `plan_goals.priority` | `low`, `medium`, `high` |
| `plan_goals.framework_category` | `experiential_70`, `social_20`, `formal_10` |
| `plan_goals.status` | `not_started`, `in_progress`, `completed` |
| `plan_reviews.overall_rating` | `Exceeding Expectations`, `On Track`, `Needs Attention`, `Blocked` |

## Relazioni e cancellazioni

- `employees.department_id`, `development_plans.employee_id`, `plan_goals.plan_id`, `plan_reviews.plan_id` e le chiavi di `employee_competencies` sono chiavi esterne con `ON DELETE CASCADE`: cancellare un dipartimento cancella i suoi dipendenti, e cancellare un dipendente cancella piani, obiettivi, review e valutazioni.
- `employees.manager_id` **non** è una chiave esterna ed è **l'unico** legame che dà i poteri di manager (vedere [sicurezza-permessi.md](sicurezza-permessi.md)). `manager_name` è un'etichetta del tipo `"Sarah Jenkins (VP Engineering)"`: l'applicazione la scrive da sola quando si sceglie il manager e serve per mostrarlo nelle liste; con un manager esterno al sistema (per esempio il consiglio di amministrazione) resta un testo libero e non dà alcun accesso.
- Le tabelle `login_throttle` e `audit_log` non hanno relazioni. Il seed le svuota insieme alle altre, e svuota anche `sessions` e `password_reset_tokens` (gli id dei dipendenti possono ripetersi dopo il ricaricamento: nulla di emesso per le vecchie righe deve restare valido).

## Convenzioni

- Chiavi primarie `int` con auto-incremento; le chiavi esterne sono `int` per avere lo stesso tipo.
- Le colonne univoche (`email`, `code`, `key`) sono `varchar(255)`, perché MariaDB non indicizza `text` senza lunghezza.
- Date di calendario (`start_date`, `review_date`, ...) sono `text` in formato `YYYY-MM-DD`; `created_at` e `updated_at` sono `TIMESTAMP` in UTC.
- Le colonne `work_experience`, `education`, `certifications`, `skills`, `spoken_languages` e `goals_json` contengono JSON serializzato.
- Gli importi (`budget`, `cost`) sono interi, senza decimali né valuta.
- `completion_percentage` e `budget_spent` di un piano sono **ricalcolati** a ogni modifica di un obiettivo (percentuale di obiettivi completati e somma dei costi degli obiettivi).

## Migrazioni

Non ci sono file di migrazione: lo schema si applica con `drizzle-kit push`. Per un sistema con dati reali conviene adottare `drizzle-kit generate` e `migrate` per avere modifiche tracciate e ripetibili.

## Aggiornare un database esistente

Dopo aver ricevuto questa versione del codice:

1. **Schema**: `npx drizzle-kit push` crea `login_throttle`, `audit_log`, `password_reset_tokens` e `sessions` e aggiunge la colonna `employees.must_change_password` (default `false`: gli utenti esistenti non devono cambiare niente) (senza `--force`; controllare l'elenco delle modifiche proposte prima di confermare).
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
