# API

Tutti gli endpoint sono sotto `/api`, rispondono in JSON e usano il cookie di sessione `hrd_session` (impostato dal login). Gli errori hanno la forma `{ "error": "messaggio" }`.

Codici usati: `200` ok, `201` creato, `400` richiesta non valida, `401` non autenticato, `403` non autorizzato, `404` non trovato, `409` seed già in corso, `500` errore interno.

Legenda dei ruoli: **A** = administrator, **HR** = hr_director, **M** = manager, **E** = employee. "Privilegiati" = A e HR.

## Autenticazione

| Metodo e percorso | Chi | Descrizione |
|---|---|---|
| `POST /api/auth/login` | pubblico | Corpo `{ email, password }`. Risponde con `user` (senza password) e imposta il cookie (8 ore). 401 con lo stesso messaggio per password errata ed email inesistente. |
| `POST /api/auth/logout` | chiunque | Elimina il cookie. |
| `GET /api/auth/me` | autenticato | Utente corrente; 401 se non c'è sessione. |
| `GET /api/health` | pubblico | `{ ok: true }` se il database risponde, 500 altrimenti. |

## Piani di sviluppo

| Metodo e percorso | Chi | Descrizione |
|---|---|---|
| `GET /api/plans` | autenticato | Elenco dei piani **visibili all'utente** (vedere [sicurezza-permessi.md](sicurezza-permessi.md)), ognuno con `permissions`. Filtri: `departmentId`, `status`, `employeeId`, `search`. |
| `POST /api/plans` | A, HR | Crea un piano, con obiettivi opzionali (`goals`). Obbligatori `employeeId`, `title`, `targetRole`. |
| `GET /api/plans/{id}` | chi può vedere il piano | Dettaglio con `goals`, `reviews`, `competencies`, percentuale e spesa calcolate, `permissions`. |
| `PATCH /api/plans/{id}` | chi può vedere il piano, **campo per campo** | Vedere la matrice nel documento sulla sicurezza. Un campo non consentito fa rispondere 403 e **non** viene applicato nessun campo della richiesta. |
| `DELETE /api/plans/{id}` | A, HR | Elimina il piano. |
| `POST /api/plans/{id}/goals` | A, HR | Aggiunge un obiettivo. |
| `POST /api/plans/{id}/reviews` | manager del dipendente, A, HR | Aggiunge una review. Il nome del revisore è sempre quello dell'utente connesso; un nome inviato dal client viene ignorato. |
| `PATCH /api/goals/{id}` | chi può vedere il piano | `status` (`not_started`, `in_progress`, `completed`) per tutti; ogni altro campo solo A e HR. Ricalcola percentuale e spesa del piano. |
| `DELETE /api/goals/{id}` | A, HR | Elimina l'obiettivo e ricalcola il piano. |

## Persone e competenze

| Metodo e percorso | Chi | Descrizione |
|---|---|---|
| `GET /api/employees` | A, HR | Rubrica completa. |
| `POST /api/employees` | A, HR | Inserisce un dipendente. |
| `GET /api/employees/{id}` | il dipendente, il suo manager, A, HR | Profilo completo con competenze e piani. Per gli altri: 403. |
| `PATCH /api/employees/{id}` | il dipendente (solo il proprio), A, HR | Campi del profilo; `password` (minimo 8 caratteri) viene salvata come hash; `status` solo A e HR (per gli altri è ignorato). Il ruolo non è modificabile da qui. |
| `POST /api/employees/{id}/competencies` | il dipendente, il suo manager, A, HR | Crea o aggiorna la valutazione di una competenza (`competencyId`, `currentScore`, `targetScore`, `notes`). |
| `GET /api/competencies` | A, HR | Quadro delle competenze. |
| `POST`, `PATCH /{id}`, `DELETE /{id}` su `/api/competencies` | A, HR | Gestione. |

## Tabelle di riferimento e sezioni HR

| Metodo e percorso | Lettura | Scrittura |
|---|---|---|
| `/api/analytics` | A, HR | — (solo `GET`) |
| `/api/courses`, `/api/courses/{id}` | A, HR | A, HR |
| `/api/departments`, `/api/departments/{id}` | A, HR | A, HR |
| `/api/admin/blueprints`, `/api/admin/blueprints/{id}` | A, HR | A, HR |
| `/api/admin/targets`, `/api/admin/targets/{id}` | A, HR | A, HR |

Per ciascuno: `GET` elenco, `POST` crea, `PATCH /{id}` modifica, `DELETE /{id}` elimina (404 se l'id non esiste, dove previsto).

## Impostazioni

| Metodo e percorso | Chi | Descrizione |
|---|---|---|
| `GET /api/admin/settings` | pubblico (parziale) | Restituisce `settingsMap`. Senza sessione solo `default_language` e `organization_name` (servono alla pagina di login); con sessione tutte le impostazioni. Se la tabella è vuota inserisce i valori predefiniti. |
| `PATCH /api/admin/settings` | A, HR | Corpo `{ key, value }`; entrambi obbligatori. Chiavi usate dall'interfaccia: `default_language`, `organization_name`, `default_plan_period`. |

## Seed

| Metodo e percorso | Chi | Descrizione |
|---|---|---|
| `POST /api/seed` | vedere sotto | Svuota e ricarica i dati demo. Non esiste `GET`. |

Condizioni: in produzione 403 salvo `ALLOW_SEED=true`; con database vuoto aperto a tutti; con dati presenti solo administrator (401 senza sessione, 403 altrimenti); 409 se un altro seed è in corso.
