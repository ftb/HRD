# API

Tutti gli endpoint sono sotto `/api`, rispondono in JSON e usano il cookie di sessione `hrd_session` (impostato dal login). Gli errori hanno la forma `{ "error": "messaggio" }`.

Codici usati: `200` ok, `201` creato, `400` richiesta non valida, `401` non autenticato, `403` non autorizzato, `404` non trovato, `409` seed già in corso piano avviato da mettere prima in revisione (`plan_review_required`) passaggio di stato non ammesso (`invalid_status_transition`) o persona che ha già un altro piano in corso (`plan_in_progress_exists`), `429` troppi accessi falliti, `500` errore interno.

**Nel codice.** Ogni handler (`GET`, `POST`, `PUT`, `PATCH`, `DELETE`) di `src/app/api/**/route.ts` ha un blocco JSDoc in inglese, nella stessa forma: riga di scopo (`PATCH /api/plans/{id} — …`), poi `Access` (chi può chiamarlo e con quale controllo), `Path` / `Query` / `Body`, `Effects` (audit, notifiche, regole), `Returns` ed `Errors` (stati e `code`). Chi cambia una route aggiorna il suo blocco insieme al codice; questa pagina ne è il riassunto.

Legenda dei ruoli: **A** = administrator, **HR** = hr, **M** = manager, **E** = employee. "Privilegiati" = A e HR.

## Autenticazione

| Metodo e percorso | Chi | Descrizione |
|---|---|---|
| `POST /api/auth/login` | pubblico | Corpo `{ email, password }`. Risponde con `user` (senza password) e imposta il cookie (8 ore). 401 con lo stesso messaggio per password errata ed email inesistente. Con `AUTH_MODE=sso` risponde **403** `{ code: "SSO_REQUIRED" }` per ogni indirizzo che non sia in `SSO_LOCAL_ADMIN_EMAILS`. Un account disattivato dal provider non entra (401 come per una password sbagliata). Dopo **3 tentativi falliti** sullo stesso account risponde **429** con `{ error, locked: true, retryAfterSeconds }` e l'intestazione `Retry-After`: il blocco dura 1 ora e rifiuta anche la password giusta. Vale anche per email inesistenti. Anche l'**indirizzo IP** è limitato: dopo 20 tentativi falliti (su account qualsiasi) risponde 429 allo stesso modo. Se l'account ha una password temporanea, `user.mustChangePassword` è `true`. |
| `POST /api/auth/forgot-password` | pubblico | Corpo `{ email }`. Risponde **sempre** 200 con lo stesso messaggio, che l'account esista o no. Se esiste, invia per email un link valido 1 ora, monouso (`/reset-password?token=...`); una nuova richiesta annulla il link precedente. Limiti: 3 richieste all'ora per email e 10 per IP; oltre non viene inviato nulla (la risposta resta 200). |
| `POST /api/auth/reset-password` | pubblico (con il token) | Corpo `{ token, password }` (minimo 8 caratteri). Imposta la nuova password, consuma il token, toglie blocco di accesso e obbligo di cambio. 400 se il token è sbagliato, scaduto o già usato. |
| `POST /api/auth/logout` | chiunque | Cancella la sessione sul server e il cookie: una copia del cookie smette di funzionare. Con `OIDC_LOGOUT_AT_IDP=true`, per chi è entrato con SSO risponde anche `redirect` (l'indirizzo per uscire da Entra). |
| `GET /api/auth/config` | pubblico | `{ ssoEnabled, passwordPrimary, mode }`: serve alla pagina di login per mostrare il pulsante Microsoft e, in modalità `sso`, nascondere il form della password. |
| `GET /api/auth/sso/login` | pubblico | Avvia l'accesso con Microsoft: risponde 303 verso Entra e imposta il cookie `hrd_sso` (stato, nonce, PKCE; 10 minuti). Parametro facoltativo `login_hint`. Se SSO non è attivo torna a `/login?sso_error=not_configured`. |
| `GET /api/auth/sso/callback` | pubblico (da Entra) | Indirizzo di ritorno. Verifica stato e token, trova l'account, apre la sessione e risponde 303 a `/`; in caso di errore 303 a `/login?sso_error=<motivo>` (`invalid_state`, `idp_denied`, `no_account`, `email_missing`, `domain_not_allowed`, `identity_conflict`, `deactivated`, `sso_failed`, `idp_unreachable`, `not_configured`). |
| `GET /api/auth/me` | autenticato | Utente corrente; 401 se non c'è sessione o è stata revocata. |
| `GET /api/auth/sessions` | autenticato | Le proprie sessioni: `{ sessions: [{ id, current, createdAt, lastSeenAt, expiresAt, userAgent, ip }] }`. Non contiene l'id del cookie. |
| `DELETE /api/auth/sessions` | autenticato | Chiude tutte le **altre** sessioni proprie (resta questa). Risponde `{ revoked: n }`. |
| `DELETE /api/auth/sessions/{id}` | autenticato | Chiude una propria sessione subito (404 se non è propria). Se è quella in uso risponde `current: true` ed elimina il cookie (è un logout). |

### Sessioni e revoca

Il cookie vale solo finché la sua sessione esiste sul server. Una sessione revocata, scaduta o cancellata riceve **401** alla richiesta successiva e il cookie viene eliminato. I cookie emessi prima dell'introduzione delle sessioni sul server (senza `sid`) non sono accettati.

Per HR e administrator:

| Metodo e percorso | Chi | Descrizione |
|---|---|---|
| `GET /api/employees/{id}/sessions` | A (chiunque), HR (solo chi non è A né HR) | Sessioni di una persona. |
| `DELETE /api/employees/{id}/sessions` | idem | Disconnette la persona ovunque. |
| `DELETE /api/employees/{id}/sessions/{sessionId}` | idem | Chiude una sessione di quella persona (404 se non è sua). |

Anche il cambio password (proprio: restano solo le sessioni in uso; altrui o reset: tutte), il reset da HR e il recupero via email chiudono le sessioni. Ogni revoca è nel registro attività (`session.revoked`, `session.revoked_all`).
| `GET /api/health` | pubblico | Prontezza: `{ ok: true }` se il database risponde, 503 `{ ok: false }` altrimenti (il motivo va nel log). |
| `GET /api/health/live` | pubblico | Liveness: `{ ok: true }` se il processo risponde, senza toccare il database. |
| `GET /api/metrics` | token `METRICS_TOKEN` (404 se non impostato) | Metriche in formato Prometheus (vedere [docker-ci-osservabilita.md](docker-ci-osservabilita.md)). |
| `GET /api/demo` | pubblico, solo in modalità demo | `{ password }` della demo, usata dalla pagina di login. 404 quando la modalità demo è spenta. |

## Piani di sviluppo

| Metodo e percorso | Chi | Descrizione |
|---|---|---|
| `GET /api/plans` | autenticato | Elenco dei piani **visibili all'utente** (vedere [sicurezza-permessi.md](sicurezza-permessi.md)), ognuno con `permissions`, dal più recente. Visibilità, filtri, ricerca e pagine sono fatti **dal database**. Filtri: `departmentId`, `status`, `employeeId`, `search` (titolo, persona, ruolo obiettivo, reparto; maiuscole e accenti non contano, `%` e `_` valgono come lettere). Pagine: `limit` (da 1 a 100) e `offset`; senza `limit` torna tutto l'elenco. L'intestazione `X-Total-Count` dice quanti piani corrispondono, qualunque sia la pagina. Gli obiettivi sono contati solo per i piani della pagina. 400 per `limit`, `offset`, `departmentId` o `employeeId` non validi. |
| `GET /api/plans/summary` | autenticato | I totali dello stesso elenco, con gli stessi filtri (`departmentId`, `status`, `employeeId`, `search`) e la stessa visibilità, calcolati nel database: `{ total, active, completed, avgCompletion, budgetSpent }` (`active` = in corso o in revisione). Sono le cifre in alto nella pagina dei piani, che quindi non dipendono dalla pagina a video. |
| `POST /api/plans` | A, HR | Crea un piano, con obiettivi opzionali (`goals`). Obbligatori `employeeId`, `title`, `targetRole` e `targetCompletionDate` (giorno `AAAA-MM-GG`); `startDate` (predefinita: oggi) non può essere dopo la fine. Errori `400` con `code`: `end_required`, `end_invalid`, `start_invalid`, `end_before_start` (regole in `src/lib/plan-dates.ts`). Gli obiettivi di partenza (`goals`, per esempio da un modello di carriera) sono controllati prima di creare il piano: categoria e risorsa non valide danno `400` con `code` e `goalIndex`, e non nasce nulla. |
| `GET /api/plans/{id}` | chi può vedere il piano | Dettaglio con `goals`, `reviews`, `competencies`, percentuale e spesa calcolate, `permissions`. |
| `PATCH /api/plans/{id}` | chi può vedere il piano, **campo per campo** | Vedere la matrice nel documento sulla sicurezza. Su un piano avviato HR e amministratori possono cambiare i campi del piano solo dopo averlo messo in `under_review` (altrimenti 409 `plan_review_required`); gli stati seguono una sequenza fissa (bozza→in corso; in corso→completato o in revisione; in revisione→in corso; completato→in corso): altri passaggi 409 `invalid_status_transition`, stato inesistente 400, e mettere in revisione o riaprire un piano completato spetta solo a HR e amministratori (403); in revisione, e anche su un piano completato, manager e dipendente hanno solo la lettura (403 su tutto; `permissions.closed`). Una persona ha **al massimo un piano `in_progress`**: ogni richiesta che porterebbe un piano a `in_progress` (cambio di stato, fine revisione, riapertura di un completato, avvio automatico con la seconda firma) risponde **409** `plan_in_progress_exists` con `otherPlanId` e `otherPlanTitle` se ce n'è un altro, senza registrare nulla (nemmeno la firma); bozze, `under_review` e `completed` non contano; regola in `src/lib/plan-single.ts`. Un campo non consentito fa rispondere 403 e **non** viene applicato nessun campo della richiesta. Le firme sono definitive: `managerSignoff: false` o `employeeSignoff: false` su una firma già data risponde **409** (anche per HR e amministratori); rifirmare non cambia nulla. `targetCompletionDate` non si può svuotare né mettere prima di `startDate` (stessi `400`); un piano creato prima che fosse obbligatoria e senza data viene controllato solo quando se ne toccano le date. Ogni nuova firma registra la sua data in `managerSignedAt` / `employeeSignedAt` (millisecondi epoch, `null` se in sospeso o data non registrata), che il client non può impostare. |
| `DELETE /api/plans/{id}` | A, HR | Elimina il piano. |
| `POST /api/plans/{id}/goals` | A, HR | Aggiunge un obiettivo. `frameworkCategory`: `experiential_70` (predefinita), `social_20`, `formal_10`, `self_learning`; per `self_learning` si possono dare, tutti facoltativi, `resourceType` (`book`, `film`, `video`, `podcast`), `resourceCreator` e `resourceUrl` (solo `http`/`https`). Errori `400` con `code`: `category_invalid`, `resource_type_invalid`, `resource_url_invalid`, `resource_too_long` (regole in `src/lib/self-learning.ts`). Per le altre categorie i campi della risorsa sono ignorati. Al posto di `keyResultId` (risultato chiave esistente dello stesso piano) si può dare `newKeyResult`: `{ objectiveId` (obiettivo del piano) **oppure** `objectiveTitle` (+ `objectiveDescription`) per un obiettivo nuovo, `title`, `unit`, `startValue`, `targetValue`, `currentValue }`. Obiettivo, risultato chiave e azione sono scritti in un'unica transazione, con i controlli di `POST /api/plans/{id}/okrs` (`title_required`, `title_too_long`, `description_too_long`, `unit_too_long`, `value_invalid`, `start_equals_target`); `key_result_invalid` per `keyResultId` insieme a `newKeyResult`, per nessuno o entrambi tra `objectiveId`/`objectiveTitle`, o per un obiettivo di un altro piano. Audit `goal.create` e, se nasce un obiettivo, `okr.create`. |
| `POST /api/plans/{id}/reviews` | manager del dipendente, A, HR | Aggiunge una review. Il nome del revisore è sempre quello dell'utente connesso; un nome inviato dal client viene ignorato. |
| `PATCH /api/goals/{id}` | chi può vedere il piano | `status` (`not_started`, `in_progress`, `completed`) per tutti; ogni altro campo (anche `frameworkCategory`, `resourceType`, `resourceCreator`, `resourceUrl`, controllati insieme come in `POST`; cambiando categoria la risorsa si azzera) solo A e HR. Ricalcola percentuale e spesa del piano. |
| `DELETE /api/goals/{id}` | A, HR | Elimina l'obiettivo e ricalcola il piano. |

### OKR del piano

Ogni piano può avere obiettivi (OKR) con risultati chiave misurabili. Regole in `src/lib/okr.ts` e `src/lib/okr-access.ts`.

| Metodo e percorso | Chi | Descrizione |
|---|---|---|
| `GET /api/plans/{id}/okrs` | chi può vedere il piano | Obiettivi con i risultati chiave (`startValue`, `targetValue`, `currentValue`, `unit`) e il progresso 0-100 di ciascuno, dell'obiettivo (media dei suoi risultati) e del piano (media degli obiettivi). `canEdit` e `canUpdateValues` dicono cosa può fare chi chiede. |
| `POST /api/plans/{id}/okrs` | A, HR | Crea un obiettivo (`title`, `description`), con fino a 20 `keyResults`. |
| `PATCH /api/okrs/{id}`, `DELETE /api/okrs/{id}` | A, HR | Modifica o elimina l'obiettivo (i risultati chiave seguono in cascata; le azioni collegate restano, senza collegamento). |
| `POST /api/okrs/{id}/key-results` | A, HR | Aggiunge un risultato chiave (massimo 20 per obiettivo): `title` (max 200) e `targetValue` obbligatori, `unit` (max 32), `startValue` (predefinito 0), `currentValue` (predefinito l'inizio); inizio e traguardo devono differire. |
| `PATCH /api/key-results/{id}` | struttura: A, HR; `currentValue`: chi può aggiornare l'avanzamento | Un corpo vuoto dà `400`. |
| `DELETE /api/key-results/{id}` | A, HR | Elimina il risultato chiave. |

La struttura (titoli, valori di partenza e traguardo, eliminazioni) segue la regola del piano: su un piano avviato solo in revisione (`409 plan_review_required`), e su un piano in revisione o completato manager e dipendente hanno solo la lettura. Il valore attuale lo aggiorna chi può aggiornare l'avanzamento. Le azioni si collegano a un risultato chiave con `keyResultId` in `POST /api/plans/{id}/goals` e `PATCH /api/goals/{id}` (`null` per scollegare; un risultato di un altro piano dà `400` `key_result_invalid`). Azioni di audit: `okr.create/update/delete`, `okr.key_result.create/update/delete`.

### Sezioni opzionali

| Endpoint | Chi | Cosa fa |
|---|---|---|
| `GET /api/modules` | autenticato | `{ oneToOne, recognitions }`: quali sezioni opzionali sono accese (interruttori `feature_one_to_one` e `feature_recognitions`, predefiniti `false`). L'interfaccia lo usa per il menu e per le pagine. |

Se una sezione è spenta **tutti** i suoi endpoint (`/api/one-to-one*`, `/api/recognitions*`) rispondono `403` con `code: module_disabled`, e `POST /api/ai/summaries` con `kind: meeting` lo stesso; le sintesi del percorso di una persona lasciano fuori incontri 1:1 e riconoscimenti. I dati restano nel database. Codice in `src/lib/modules.ts` e `src/lib/modules-db.ts`.

### Incontri 1:1

(Solo con `feature_one_to_one` acceso.) Note degli incontri uno-a-uno tra una persona e il suo manager. Regole in `src/lib/one-to-one.ts` e `src/lib/one-to-one-access.ts`.

| Metodo e percorso | Chi | Descrizione |
|---|---|---|
| `GET /api/one-to-one?employeeId=` | la persona, il suo manager, HR, A | Incontri della persona (predefinita: chi chiede), dal più recente. Ogni incontro ha `notes` condivise, `nextSteps`, `privateNote` (**solo la nota di chi chiede**, `null` per HR e amministratori) e `canDelete`; la risposta ha `canWrite` e `role`. Altri: 403. |
| `POST /api/one-to-one` | la persona, il suo manager | Aggiunge un incontro: `heldOn` (giorno `AAAA-MM-GG`), `topic` (max 200), `notes`, `nextSteps`, `privateNote` (max 10.000 caratteri ciascuno); `employeeId` predefinito: chi chiede. HR e amministratori: 403 (solo lettura). |
| `PATCH /api/one-to-one/{id}` | la persona, il suo manager | Cambia i campi inviati; `privateNote` è la nota **di chi chiede** (`""` la toglie). Corpo vuoto: 400. |
| `DELETE /api/one-to-one/{id}` | chi l'ha creato, HR, A | Elimina l'incontro e tutte le note. |
| `GET /api/one-to-one/people?q=` | autenticato | Persone di cui aprire gli incontri: per un manager i suoi collaboratori diretti, per HR e A chiunque (ricerca per nome, 50 al massimo), per gli altri nessuno. |

Manager è solo chi ha il ruolo `manager` ed è il `manager_id` della persona. Il registro delle attività (`one_to_one.create/update/delete`) non contiene mai il testo delle note.

### Riconoscimenti

(Solo con `feature_recognitions` acceso.) Ringraziamenti tra colleghi. Regole in `src/lib/recognitions.ts`.

| Metodo e percorso | Chi | Descrizione |
|---|---|---|
| `GET /api/recognitions?scope=` | autenticato | `board` (predefinito: i riconoscimenti pubblici dell'azienda), `received` o `given` (quelli di chi chiede, anche riservati), `person` con `employeeId` (quelli ricevuti da quella persona che chi chiede può vedere). Dal più recente; `before` (id) e `limit` (max 100) per scorrere, `nextBefore` nella risposta. Ogni voce ha `canDelete`. |
| `POST /api/recognitions` | autenticato | `recipientId` (un collega attivo, non se stessi), `message` (max 1000), `value` facoltativo (`teamwork`, `innovation`, `customer`, `ownership`, `learning`, `leadership`) e `visibility` **obbligatoria**: `public` (bacheca) o `restricted`. Errori `400` con `code`; al ventunesimo nelle 24 ore `429` `daily_limit`. |
| `DELETE /api/recognitions/{id}` | chi l'ha dato, HR, A | Un riconoscimento riservato che chi chiede non può vedere risponde 404; il destinatario non lo elimina (403). |
| `GET /api/recognitions/people?q=` | autenticato | Colleghi attivi per nome (almeno 2 lettere, 20 al massimo, mai se stessi): solo `id`, `name`, `title`. |

Il registro delle attività (`recognition.create/delete`) non contiene il messaggio.

### Sintesi con intelligenza artificiale

Disattivate finché un amministratore non attiva l'impostazione `ai_enabled` (solo lui la cambia: HR non ha le impostazioni). Fornitore, chiave e modello stanno nell'ambiente del server (vedere [installazione-configurazione.md](installazione-configurazione.md)), mai nel database né nelle risposte. Codice in `src/lib/ai-*.ts`.

| Metodo e percorso | Chi | Descrizione |
|---|---|---|
| `GET /api/ai/status` | autenticato | `enabled` e `available` (attiva **e** fornitore configurato); amministratori e HR ricevono anche `configured`, `provider`, `model` o `problem`. Mai la chiave. |
| `POST /api/ai/summaries` | chi può leggere l'oggetto | `{ kind, subjectId }`: `plan` (id del piano), `meeting` (id dell'incontro 1:1), `path` (id della persona). Risposta `{ text, cached, provider, model, createdAt }`. Errori: `403 ai_disabled`, `503 ai_not_configured`, `400 kind_invalid`, `403`/`404` come per l'oggetto, `429 hourly_limit` (30 nuove sintesi all'ora per persona), `502 ai_provider_error`/`ai_empty_answer`, `504 ai_timeout`. |

Il testo è scritto nella lingua di chi chiede, con al massimo circa 150 parole. Una sintesi è salvata (tabella `ai_summaries`) con la chiave tipo, oggetto, lingua e impronta di **ciò che è stato inviato**: se i dati cambiano, o chi chiede vede meno, non si riusa un testo vecchio; le sintesi già salvate non contano per il limite orario e sono cancellate dopo 30 giorni. Azione di audit `ai.summary` (senza testo).

## Persone e competenze

| Metodo e percorso | Chi | Descrizione |
|---|---|---|
| `GET /api/employees/{id}/potential-assessment` | la persona, il suo manager diretto, A, HR (altri 403) | Scarica la valutazione del potenziale come allegato (`Content-Disposition: attachment`, tipo deciso dal server, `Cache-Control: private, no-store`); 404 se non c'è. Con `?info=1` restituisce solo `{ file: { fileName, mimeType, size, uploadedAt, uploadedBy } \| null }`. |
| `POST /api/employees/{id}/potential-assessment` | la persona, A, HR (manager e altri 403) | Allega o sostituisce il file: `multipart/form-data`, campo `file`. Solo PDF, `.doc` e `.docx` fino a 5 MB: il tipo si riconosce dal contenuto e deve corrispondere all'estensione. Errori: `file_missing` e `file_type_not_allowed` e `file_empty` (400), `file_too_large` (413). Scrive `potential_assessment.upload` nel registro di audit (nome e dimensione, mai il contenuto). |
| `DELETE /api/employees/{id}/potential-assessment` | come il POST | Rimuove il file (404 se non c'è). Audit `potential_assessment.delete`. |
| `GET /api/employees/{id}/talent` | A, HR, il manager diretto (la persona e gli altri 403) | `{ person }`: la persona con `ratings` (`performance`, `potential`, `flightRisk`, `lossImpact`, `notes`, `updatedAt`, `updatedBy`; `null` se non valutata), `box` (posizione nella 9-box, ad esempio `"33"` = potenziale alto e prestazione alta), `risk` (`high`, `medium`, `low`) e `hasPotentialFile` (c'è il documento di valutazione del potenziale). |
| `PUT /api/employees/{id}/talent` | come il GET | Imposta le valutazioni: ognuno dei quattro valori è 1-3 oppure vuoto, `notes` fino a 2000 caratteri, almeno una cosa impostata. Errori 400: `invalid_level`, `invalid_notes`, `empty`. Audit `talent.rate`. |
| `DELETE /api/employees/{id}/talent` | come il GET | Toglie le valutazioni (404 se non ce ne sono). Audit `talent.clear`. |
| `GET /api/talent` | A, HR (tutti) e manager (solo i collaboratori diretti); altri 403 | `{ scope: "all" \| "team", features: { pools, succession }, people: [...] }` per 9-box ed elenco del rischio; le persone disattivate non compaiono. |
| `GET/POST /api/talent/pools`, `PATCH/DELETE /api/talent/pools/{id}` | A, HR; 404 `feature_disabled` se spenti | Bacini di talento: elenco con i membri (con posizione 9-box e rischio), creazione (`name` unico, 409 `name_taken`), modifica, eliminazione. |
| `POST/DELETE /api/talent/pools/{id}/members` | come sopra | Aggiunge `{ employeeId }` (ripetere non fa danni) o toglie `?employeeId=`. |
| `GET/POST /api/talent/roles`, `PATCH/DELETE /api/talent/roles/{id}` | A, HR; 404 `feature_disabled` se spenti | Ruoli chiave: `title`, `departmentId`, `incumbentId`, `description`. Ogni ruolo riporta il titolare, i successori (i più pronti per primi), `coverage` (`covered` se qualcuno è pronto ora, `partial`, `none`) e `incumbentAtRisk` (il titolare ha rischio di uscita alto). |
| `POST/DELETE /api/talent/roles/{id}/successors` | come sopra | Indica un successore `{ employeeId, readiness, notes? }` (se c'è già aggiorna; il titolare non può essere successore di se stesso, codice `incumbent`) o lo toglie con `?employeeId=`. Restituisce il ruolo aggiornato. |
| `GET /api/employees` | A, HR | Rubrica, in ordine di nome, con `plansCount` e `activePlan` (calcolati solo per le persone della pagina). Filtri: `departmentId`, `search` (nome, email, mansione, reparto; maiuscole e accenti non contano), `activeOnly=1` (toglie chi l'identity provider ha disattivato). Pagine: `limit` (da 1 a 100) e `offset`; senza `limit` torna tutta la rubrica. `X-Total-Count` dice quante persone corrispondono. |
| `POST /api/employees` | A, HR | Inserisce un dipendente. Il manager si indica con `managerId` (id di un dipendente esistente); `managerName` è accettato solo come etichetta per un manager esterno al sistema e non dà alcun accesso. Senza `password` ne genera una temporanea, restituita una sola volta (`temporaryPassword`). |
| `GET /api/employees/{id}` | il dipendente, il suo manager, A, HR | Profilo completo con competenze e piani. Per gli altri: 403. |
| `PATCH /api/employees/{id}` | il dipendente (solo il proprio), A, HR | Campi del profilo; `password` (minimo 8 caratteri) viene salvata come hash; `status` e `managerId` (anche `null` per toglierlo) solo A e HR (per gli altri sono ignorati). La password di un altro utente la imposta solo un administrator (HR solo per chi non è administrator né HR). Il `role` (uno tra `administrator`, `hr_development`, `hr`, `manager`, `employee`) lo cambia solo un administrator, mai il proprio: `403` `role_admin_only` per gli altri, `400` `role_invalid` se sconosciuto, `400` `role_self` per sé; vale subito (il ruolo si legge dal database a ogni richiesta) e va nel registro come `employee.role_change` con `from` e `to`. `preferredLanguage` deve essere una delle lingue selezionabili, altrimenti `400` con `code: language_not_enabled` (e `enabledLanguages`). |
| `POST /api/employees/{id}/reset-password` | A (chiunque), HR (solo chi non è A né HR) | Imposta una password temporanea casuale e la restituisce una sola volta (`temporaryPassword`); toglie anche l'eventuale blocco di accesso. La persona dovrà scegliere la propria password al primo accesso (`mustChangePassword`). Serve quando non si può usare il recupero per email. |
| `POST /api/employees/{id}/competencies` | il manager del dipendente, A, HR (non il dipendente stesso) | Crea o aggiorna la valutazione di una competenza (`competencyId`, `currentScore`, `targetScore`, `notes`). |
| `GET /api/competencies` | A, HR | Quadro delle competenze. |
| `POST`, `PATCH /{id}`, `DELETE /{id}` su `/api/competencies` | A, HRD | Gestione (la sezione Amministrazione). |
| `active`, `validFrom`, `validTo` su `POST` e `PATCH` di competenze, corsi (`/api/courses`), modelli (`/api/admin/blueprints`) e ruoli obiettivo (`/api/admin/targets`) | A, HRD | Interruttore (booleano, predefinito `true`) e giorni di validità `YYYY-MM-DD` facoltativi (`null` o `""` li toglie). Valori non validi: `400` con `code` `active_invalid`, `from_invalid`, `to_invalid`, `to_before_from` (controllato anche con la data già salvata); nulla viene registrato. Ogni lettura e risposta aggiunge `validityStatus` (`in_use`, `inactive`, `scheduled`, `expired`) e `inUse`, calcolati sul giorno UTC di oggi (`src/lib/catalog-validity.ts`). |
| `POST /api/employees/{id}/competencies` | manager del dipendente, A, HR | Una competenza non in uso dà `409` `catalog_item_not_in_use`; una inesistente `404`. |
| `GET /api/competencies/export`, `GET /api/courses/export` | A, HR | File `.xlsx` del catalogo. `?lang=it\|en\|es\|fr\|de` sceglie la lingua dei titoli (predefinita `en`); `?template=1` dà il modello con i soli titoli. L'esportazione termina con le colonne `Attivo`, `Valido dal`, `Valido fino al`, `Stato` (informative, ignorate dall'importazione). Registra `competency.export` / `course.export` nel registro attività. |
| `POST /api/competencies/import`, `POST /api/courses/import` | A, HR | `multipart/form-data`, campo `file` (`.xlsx`, massimo 2 MB, 2000 righe). Senza `?apply=1` è un'**anteprima**: risponde 200 con `summary` (`create`, `update`, `unchanged`, `total`), `items` (riga, azione, etichetta, massimo 300), `errors` (riga, colonna, `code`, `detail`; massimo 200) e `canImport`. Con `?apply=1` applica tutto in una transazione o nulla: con errori risponde **422** `validation_failed` e non cambia niente. `400` `file_required`/`invalid_file`, `413` `file_too_large`. Registra `competency.import` / `course.import` con i conteggi. Dettagli in [excel-catalogo.md](excel-catalogo.md). |

## Tabelle di riferimento e sezioni HR

Nelle tabelle, **A** = administrator, **HRD** = `hr_development` (un HR con in più i cataloghi di Amministrazione). La sezione **Amministrazione** si divide così. Dell'administrator (`requireAdministrator`, `isAuthorizedAdministrator`): impostazioni, registro attività, stato dell'accesso, promemoria e riepiloghi, assegnazione dei ruoli. Di administrator e HRD (`requireCatalogEditor`, `isAuthorizedCatalogEditor`, tutto in `src/lib/auth-check.ts`): blueprint e ruoli obiettivo, e le modifiche a dipartimenti, competenze e corsi. HR riceve `403` su tutto questo, ma legge gli elenchi che gli servono altrove (blueprint per creare un piano, dipartimenti, competenze, corsi). I ruoli sono elencati in `src/lib/roles.ts`; ovunque HR ha un permesso, `hr_development` ha lo stesso (`isPrivilegedRole`).

| Metodo e percorso | Lettura | Scrittura |
|---|---|---|
| `/api/analytics` | A, HR | — (solo `GET`). `frameworkStats.selfLearning` ha `total`, `completed` e `byType` (`book`, `film`, `video`, `podcast`). Oltre ai totali: `draftPlans` (piani in bozza), `overduePlans` (piani in corso con `targetCompletionDate` passata, oggi in UTC) e `overduePlanList` (i primi 8, dal più in ritardo: `id`, `title`, `employeeName`, `departmentName`, `status`, `targetCompletionDate`, `daysLate`, `completionPercentage`). Regola in `src/lib/plan-lateness.ts`. |
| `/api/courses`, `/api/courses/{id}` | A, HR | `POST` (aggiunta dal catalogo): A, HR; `PATCH`, `DELETE`: A, HRD |
| `/api/departments`, `/api/departments/{id}` | A, HR | A, HRD |
| `/api/admin/blueprints`, `/api/admin/blueprints/{id}` | A, HR (HR li legge per creare un piano) | A, HRD. `goals` (lista, o testo JSON) può contenere obiettivi `self_learning` con `resourceType`, `resourceCreator`, `resourceUrl` facoltativi; categoria e risorsa sono controllate come negli obiettivi del piano (`400` con `code` e `goalIndex`, o `goals_invalid` se il testo non è JSON). Le altre categorie non tengono la risorsa. |
| `/api/admin/targets`, `/api/admin/targets/{id}` | A, HRD | A, HRD |

Per ciascuno: `GET` elenco, `POST` crea, `PATCH /{id}` modifica, `DELETE /{id}` elimina (404 se l'id non esiste, dove previsto).

## Impostazioni

| Metodo e percorso | Chi | Descrizione |
|---|---|---|
| `GET /api/notifications` | qualsiasi utente (solo le proprie) | Le ultime 30 notifiche (`id`, `kind`, `planId`, `params`, `createdAt`, `read`) e `unreadCount`. `planId` è `null` se il piano non esiste più. |
| `PATCH /api/notifications` | idem | `{ all: true }` o `{ ids: [...] }` (massimo 200): le segna come lette. Gli id di altre persone sono ignorati. |
| `POST /api/admin/notifications/scan` | solo A | Esegue subito i promemoria sulle date (scadenza vicina, scaduto, check-in in ritardo) invece di aspettare il giro di 3 ore. Si può ripetere: quello già notificato non si ripete. Risposta `{ plans, created }` (`skipped: "locked"` se un'altra istanza lo sta già facendo). |
| `GET /api/admin/settings` | pubblico (parziale) | Restituisce `settingsMap`. Restituisce anche `enabledLanguages` (le lingue selezionabili, array di codici; tutte e cinque se l'impostazione manca). Senza sessione solo `default_language`, `enabled_languages`, `organization_name` e `currency` (i primi tre servono alla pagina di login); con sessione tutte le impostazioni. Se la tabella è vuota inserisce i valori predefiniti. |
| `PATCH /api/admin/settings` | solo A (HR: 403) | Corpo `{ key, value }`, oppure `{ updates: [{ key, value }, ...] }` (massimo 20, controllate insieme: se una non è valida non si salva nulla). Chiavi usate dall'interfaccia: `default_language`, `enabled_languages` (codici separati da virgole, per esempio `it,en`), `organization_name`, `default_plan_period`, `currency` (codice ISO tra `USD EUR GBP CHF CAD AUD JPY SEK NOK DKK PLN`, predefinito `USD`; altro valore `400` con `code: currency_setting_invalid`; gli importi non vengono convertiti, cambia solo la visualizzazione: regole in `src/lib/money.ts`), `notify_due_soon_days` (1-60, predefinito 14) `notify_checkin_days` (7-90, predefinito 30; fuori campo `400` con `code: notification_setting_invalid`), `feature_talent_pools`, `feature_succession`, `feature_one_to_one` e `feature_recognitions` (esattamente `true` o `false`, predefinito `false`; altro valore `400` con `code: feature_setting_invalid`). Le lingue sono controllate nel loro insieme: almeno una, solo codici `en es fr de it`, e `default_language` deve essere una delle selezionabili (`400` con `code`: `enabled_empty`, `enabled_invalid`, `default_invalid`, `default_not_enabled`). Regole in `src/lib/languages.ts`. |

## Registro delle attività

| Metodo e percorso | Chi | Descrizione |
|---|---|---|
| `POST /api/admin/notifications/digest` | solo A | Corpo `{"kind":"daily"}` o `{"kind":"weekly"}`: manda subito il riepilogo delle notifiche a chi l'ha scelto e ha qualcosa di non letto (400 per un `kind` diverso). Risponde `{ people, notifications, failed, skipped }`; ciò che è stato mandato non si rimanda. `PATCH /api/employees/{id}` accetta `notifyEmailMode` (`immediate`, `daily`, `weekly`; altrimenti 400); l'ora dei riepiloghi è l'impostazione `digest_hour` (intero 0-23). |
| `GET /api/admin/sso-status` | solo A | Sola lettura: modalità di accesso e impostazioni dell'accesso con Microsoft, stato di SCIM (`off`, `waiting`, `ok`, `stale`; ultima chiamata, ultima modifica, conteggi a 7 e 30 giorni, token accettati), persone (attive, disattivate, collegate, non collegate), ultimi 15 eventi e `warnings`. Nessun segreto né token nella risposta. |
| `GET /api/admin/audit` | solo A | Voci dalla più recente. Parametri: `limit` (1-200, predefinito 50), `before` (id di una voce, per le pagine successive), `action`, `entity`. Risponde con `entries`, `nextBefore` (`null` se non ce ne sono altre) e `retentionMonths` (mesi che le voci restano in tabella; `0` = mai archiviate). Le voci già archiviate su file non compaiono. |

Ogni voce ha `createdAt`, `actorId`, `actorName`, `action`, `entity`, `entityId` e `details`. Azioni registrate: `login.success`, `login.failed`, `login.locked`, `plan.create|update|delete`, `goal.create|update|delete`, `review.create`, `assessment.create|update`, `employee.create|update|password_reset`, `login.sso_denied`, `scim.user.create|update|deactivate|reactivate`, `scim.ip_blocked`, `setting.create|update`, `seed.run` e `create|update|delete` di `blueprint`, `target_role`, `competency`, `course`, `department`. Nei dettagli ci sono i nomi dei campi cambiati e, per i piani, il nuovo stato e le firme; mai password o testi liberi.

## SCIM 2.0 (provisioning da Entra)

Sotto `/api/scim/v2`, **senza** cookie: `Authorization: Bearer <SCIM_TOKEN>` (401 se manca o è sbagliato, 429 dopo 10 tentativi con token sbagliato dallo stesso IP, 404 se `SCIM_TOKEN` non è impostato). Risposte `application/scim+json`, errori nel formato SCIM (`schemas`, `status`, `scimType`, `detail`). Il CSRF del browser non si applica: non c'è cookie.

| Metodo e percorso | Descrizione |
|---|---|
| `GET /ServiceProviderConfig`, `/ResourceTypes`, `/Schemas` | Descrizione del servizio (PATCH sì, filtri sì, bulk/ordinamento/cambio password no). |
| `GET /Users` | Elenco con `startIndex`, `count` (max 200) e filtro `userName eq "..."`, `externalId eq "..."` o `id eq "..."`; altri filtri 400 `invalidFilter`. |
| `POST /Users` | Crea un account con ruolo `employee`. Serve `userName` (email) e un nome (`displayName` o `name`). 409 `uniqueness` se email o `externalId` esistono già. |
| `GET /Users/{id}` | `id` = id del dipendente. |
| `PUT /Users/{id}` | Aggiorna gli attributi presenti; quelli assenti restano com'erano. |
| `PATCH /Users/{id}` | `Operations` `add`/`replace`/`remove` (anche con la lettera maiuscola, con o senza `path`, booleani come stringa `"False"`, come li scrive Entra). |
| `DELETE /Users/{id}` | **Disattiva** l'account (204), non lo cancella. |

Attributi usati: `userName`, `externalId`, `displayName`, `name.*`, `title`, `phoneNumbers`, `preferredLanguage` (solo se è una lingua selezionabile, altrimenti resta com'è), `active`, e dell'estensione enterprise `department` (nome o codice di un reparto esistente) e `manager.value` (id di un dipendente). Il ruolo non si imposta da qui. Gli altri attributi sono accettati e ignorati. Dettagli in [sso-scim.md](sso-scim.md).

## API pubblica (`/api/v1`)

Sola lettura, con chiave API (`Authorization: Bearer hrd_...`) e **senza** sessione; le chiavi si gestiscono con `GET/POST /api/admin/api-keys` e `DELETE /api/admin/api-keys/{id}` (solo amministratori; la chiave si vede solo nella risposta del `POST`). Elenco degli endpoint, ambiti, paginazione e limiti in [integrazioni.md](integrazioni.md); la descrizione OpenAPI è su `GET /api/v1/openapi.json`.

## Webhook in uscita (amministrazione)

Solo amministratori. Dettagli (eventi, firma, nuovi tentativi, protezioni) in [integrazioni.md](integrazioni.md).

| Metodo e percorso | Descrizione |
|---|---|
| `GET /api/admin/webhooks` | Elenco (`webhooks`, più recenti prima) e gli eventi esistenti (`events`). Di ogni webhook: `kind`, `host` (mai l'indirizzo intero), `events`, `active`, `lastStatus`, `lastDeliveryAt`. |
| `POST /api/admin/webhooks` | Corpo `name`, `kind` (`generic` o `teams`), `url` (https), `events`. 201 con il webhook; per `generic` anche `secret`, mostrato solo qui. 400 con `code`: `name_required`, `name_too_long`, `kind_invalid`, `url_invalid`, `url_insecure`, `events_required`, `event_invalid`. |
| `PATCH /api/admin/webhooks/{id}` | Uno o più di `active`, `name`, `events`. L'indirizzo non si cambia. 404 se non esiste. |
| `DELETE /api/admin/webhooks/{id}` | Elimina il webhook e il suo registro. |
| `POST /api/admin/webhooks/{id}/test` | Invia subito un `ping`. Risponde 200 con `{ ok, code, error }` anche se la destinazione rifiuta (la prova è stata fatta). |
| `GET /api/admin/webhooks/{id}/deliveries` | Le ultime 50 consegne (`eventType`, `status`, `attempts`, `lastCode`, `lastError`, `nextAttemptAt`, `deliveredAt`), senza il corpo. |
| `POST /api/admin/webhooks/{id}/deliveries/{deliveryId}/retry` | Rimette in coda una consegna `failed`. 409 se non era fallita. |

## Avvisi personali in Teams

| Metodo e percorso | Chi | Descrizione |
|---|---|---|
| `GET /api/teams/status` | qualsiasi utente | `{ available }`: la funzione è configurata (il profilo mostra l'interruttore solo se sì). |
| `GET /api/admin/teams` | solo A | `{ configured, tenantId, clientId, permission, sent, failed }` (avvisi inviati e non riusciti negli ultimi 30 giorni); mai il segreto. |
| `POST /api/admin/teams/test` | solo A | Invia un avviso di prova a chi chiede. 200 `{ ok, error }` (anche se Graph rifiuta); 409 `not_configured`. |
| `GET /api/admin/teams/app-package` | solo A | Il pacchetto dell'app Teams (zip). 409 `not_configured` o `base_url_missing`. |
| `PATCH /api/employees/{id}` | la persona e chi ha il permesso | accetta `notifyTeams` (booleano; altrimenti 400). |

Dettagli in [integrazioni.md](integrazioni.md).

## Calendario personale (iCalendar)

| Metodo e percorso | Chi | Descrizione |
|---|---|---|
| `GET /api/calendar-feed` | qualsiasi utente, per sé | `{ exists, createdAt, lastFetchedAt }`; mai il link. |
| `POST /api/calendar-feed` | idem | Crea il link o ne crea uno nuovo che sostituisce il vecchio. 201 `{ url, webcalUrl, createdAt }`: il link si vede solo qui. 409 `base_url_missing` se manca `APP_BASE_URL`. |
| `DELETE /api/calendar-feed` | idem | Toglie il link (200 anche se non c'era). |
| `GET /api/calendar/cal_<segreto>.ics` | chi ha il link, **senza sessione** | Il calendario in `text/calendar`. 404 per un link sbagliato; 429 dopo venti link sbagliati in un'ora dallo stesso IP. |

Dettagli in [integrazioni.md](integrazioni.md).

## Seed

| Metodo e percorso | Chi | Descrizione |
|---|---|---|
| `POST /api/seed` | vedere sotto | Svuota e ricarica i dati demo. Non esiste `GET`. |

Condizioni: in produzione 403 salvo `ALLOW_SEED=true`; con database vuoto aperto a tutti; con dati presenti solo administrator (401 senza sessione, 403 altrimenti); 409 se un altro seed è in corso.

## Password temporanea: cosa risponde l'API

Un account con `mustChangePassword = true` (password impostata da HR/administrator, o dipendente appena creato) riceve **403** con `{ "error": "Password change required", "code": "PASSWORD_CHANGE_REQUIRED" }` su **tutti** gli endpoint, tranne:

- `GET /api/auth/me` e `POST /api/auth/logout`;
- `PATCH /api/employees/{id}` sul proprio id con **solo** il campo `password` (la nuova deve differire dalla attuale).

Cambiata la password, il flag torna `false` e le API funzionano di nuovo. L'interfaccia porta la persona alla pagina `/change-password`.
