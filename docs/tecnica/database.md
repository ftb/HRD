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
| `employees` | Persone e account | `name`, `email` (univoca), `password` (hash scrypt), `role`, `preferred_language`, `department_id`, `title`, `level`, `manager_id`, `manager_name`, dati del profilo e del CV, `status` |
| `system_settings` | Impostazioni | `key` (univoca), `value`, `description` |
| `competencies` | Quadro delle competenze | `name`, `category`, `description`, `benchmarks` |
| `employee_competencies` | Valutazioni | `employee_id`, `competency_id`, `current_score` e `target_score` (1-5), `notes`, `last_assessed_date` |
| `development_plans` | Piani di sviluppo | `employee_id`, `title`, `period`, `target_role`, `status`, `priority`, `career_vision`, `strengths`, `areas_for_growth`, `budget_allocated`, `budget_spent`, mentore, `completion_percentage`, date, `manager_signoff`, `employee_signoff` |
| `plan_goals` | Obiettivi del piano | `plan_id`, `title`, `framework_category`, `status`, `priority`, `success_criteria`, `evidence_notes`, `estimated_hours`, `cost`, `target_date` |
| `plan_reviews` | Check-in e feedback | `plan_id`, `reviewer_name`, `reviewer_role`, `review_date`, `overall_rating`, `key_achievements`, `feedback`, `employee_reflections`, `next_milestones`, `status` |
| `training_courses` | Catalogo formativo | `title`, `provider`, `category`, `framework_category`, `duration_hours`, `cost`, `level`, `skills_covered`, `certification_offered`, `url` |
| `career_blueprints` | Modelli di piano per ruolo | `name`, `target_role`, `department_name`, `period`, testi, `budget_allocated`, `goals_json` |
| `target_roles` | Ruoli obiettivo e benchmark | `title`, `department`, `level`, `core_competencies`, `benchmark_target_score`, `target_annual_budget`, `experience_years` |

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
- `employees.manager_id` **non** è una chiave esterna. Il legame con il manager è espresso in due modi: `manager_id` (preferito) e `manager_name`, una stringa del tipo `"Sarah Jenkins (VP Engineering)"`. Per le righe prive di `manager_id`, il manager viene riconosciuto confrontando il nome all'inizio di `manager_name`. È un punto fragile: vedere [test-e-manutenzione.md](test-e-manutenzione.md).

## Convenzioni

- Chiavi primarie `int` con auto-incremento; le chiavi esterne sono `int` per avere lo stesso tipo.
- Le colonne univoche (`email`, `code`, `key`) sono `varchar(255)`, perché MariaDB non indicizza `text` senza lunghezza.
- Date di calendario (`start_date`, `review_date`, ...) sono `text` in formato `YYYY-MM-DD`; `created_at` e `updated_at` sono `TIMESTAMP` in UTC.
- Le colonne `work_experience`, `education`, `certifications`, `skills`, `spoken_languages` e `goals_json` contengono JSON serializzato.
- Gli importi (`budget`, `cost`) sono interi, senza decimali né valuta.
- `completion_percentage` e `budget_spent` di un piano sono **ricalcolati** a ogni modifica di un obiettivo (percentuale di obiettivi completati e somma dei costi degli obiettivi).

## Migrazioni

Non ci sono file di migrazione: lo schema si applica con `drizzle-kit push`. Per un sistema con dati reali conviene adottare `drizzle-kit generate` e `migrate` per avere modifiche tracciate e ripetibili.
