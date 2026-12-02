# Sicurezza e permessi

## Autenticazione

- **Login** (`POST /api/auth/login`): cerca l'utente per email (minuscola, senza spazi) e verifica la password. Se l'email non esiste esegue comunque un calcolo di hash fittizio, così il tempo di risposta non rivela se l'account esiste. La risposta di errore è la stessa in entrambi i casi.
- **Password**: salvate con **scrypt** e sale casuale (formato `scrypt$...`), confronto a tempo costante. Una riga con password ancora in chiaro (dati precedenti alla cifratura) viene accettata una volta e poi convertita in hash. Lunghezza minima per le nuove password: 8 caratteri.
- **Sessione**: cookie `hrd_session` con contenuto `{ uid, role, exp }` firmato HMAC-SHA256 con `SESSION_SECRET`. Durata 8 ore, `HttpOnly`, `SameSite=Lax`, `Secure` in produzione. Un cookie con firma errata, scaduto o malformato è trattato come assente.
- **Il ruolo non si fida del cookie.** A ogni richiesta `requireSession` rilegge ruolo ed esistenza dell'utente dal database. Declassare un utente ha effetto alla richiesta successiva; un utente cancellato riceve 401.

## Ruoli

| Ruolo | Significato |
|---|---|
| `employee` | Dipendente: vede e fa avanzare il proprio piano. |
| `manager` | Come employee per il proprio piano; in più segue i piani dei propri dipendenti. |
| `hr_director` | Vede e gestisce tutto. |
| `administrator` | Vede e gestisce tutto; è l'unico che può rilanciare il seed su un database con dati. |

HR e administrator sono detti **privilegiati** (`isPrivilegedRole`).

### Chi è "manager di" un dipendente

Un utente con ruolo `manager` è manager di un dipendente se l'`id` coincide con `employees.manager_id` del dipendente oppure, per le righe senza `manager_id`, se il nome dell'utente compare all'inizio di `employees.manager_name` (confronto senza distinzione tra maiuscole e minuscole). Un utente non è mai manager di sé stesso e un utente che non ha ruolo `manager` non lo è mai, anche se il nome coincide.

## Matrice dei permessi sui piani

Definita in `src/lib/plan-permissions.ts`, usata dalle API e restituita come `permissions` con ogni piano.

| Permesso | employee (proprio piano) | manager (propri dipendenti) | HR / administrator |
|---|---|---|---|
| `canView` | sì | sì | sì |
| `canUpdateProgress` (stato degli obiettivi) | sì | sì | sì |
| `canSignAsEmployee` | sì | no | sì |
| `canSignAsManager` | no | sì | sì |
| `canChangeStatus` (stato del piano) | no | sì | sì |
| `canAddReview` | no | sì | sì |
| `canEditPlan` (titolo, ruolo obiettivo, budget, visione, punti di forza, date, mentore; aggiungere, modificare ed eliminare obiettivi) | no | no | sì |

Un manager sul **proprio** piano agisce come employee (non firma come manager di sé stesso). Chi non è né il proprietario, né il suo manager, né privilegiato non ha alcun permesso (`canView: false`, quindi 403).

### Applicazione sui campi (`PATCH /api/plans/{id}`)

| Campo | Permesso richiesto |
|---|---|
| `status` | `canChangeStatus` |
| `managerSignoff` | `canSignAsManager` |
| `employeeSignoff` | `canSignAsEmployee` |
| qualunque altro campo ammesso | `canEditPlan` |

Se nella richiesta c'è anche un solo campo non consentito, l'intera richiesta è respinta con 403 e nulla viene scritto. I campi sconosciuti vengono ignorati.

Sugli obiettivi (`PATCH /api/goals/{id}`): `status` richiede `canUpdateProgress` e deve essere uno di `not_started`, `in_progress`, `completed` (altrimenti 400); ogni altro campo richiede `canEditPlan`.

## Sezioni riservate a HR e administrator

Analisi, matrice delle competenze (`/api/competencies`), catalogo corsi, dipartimenti, rubrica del personale e tabelle di amministrazione sono leggibili e modificabili solo da HR e administrator (`requirePrivileged` per le letture, `isAuthorizedAdminOrHr` per le scritture). Gli altri ricevono 403. L'interfaccia nasconde queste sezioni agli altri ruoli, ma la protezione è nel server.

## Protezione dei dati personali

- Il **profilo completo** di un dipendente (`GET /api/employees/{id}`) è leggibile solo da lui, dal suo manager, da HR e da administrator. Gli altri ricevono 403, così non si può ricostruire l'elenco del personale provando gli id.
- La **rubrica** (`GET /api/employees`) è solo per HR e administrator.
- Le risposte non contengono mai la password o il suo hash.
- Un dipendente non può cambiare il proprio ruolo né il proprio stato di impiego (`role` non è nei campi ammessi; `status` è ignorato se non privilegiato).

## Altre difese

- **Seed**: nessun `GET`, disabilitato in produzione salvo `ALLOW_SEED=true`, solo administrator se ci sono dati, protetto da lock.
- **Tipi in ingresso**: la password al login deve essere una stringa; gli stati degli obiettivi sono validati.
- **Cookie e CSRF**: `SameSite=Lax` limita l'invio del cookie nelle richieste tra siti; non ci sono token CSRF dedicati.

## Cosa non c'è (da valutare)

- Nessun limite ai tentativi di accesso (blocco o rallentamento dopo password errate).
- Nessuna revoca immediata di una singola sessione: il cookie vale 8 ore, ma ogni richiesta ricontrolla l'utente nel database.
- Nessun registro di audit delle modifiche (chi ha cambiato cosa e quando).
- Nessuna procedura di recupero password.
