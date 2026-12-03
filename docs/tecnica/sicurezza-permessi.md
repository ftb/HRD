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

Un utente è manager di un dipendente solo se ha ruolo `manager` **e** il suo `id` coincide con `employees.manager_id` del dipendente. Il testo `manager_name` è solo un'etichetta da mostrare e non dà alcun potere: scrivere il nome di una persona come manager non la rende tale. Nessuno è manager di sé stesso. Il manager si sceglie da un elenco di persone (Rubrica del Personale) o con il campo `managerId` delle API, e solo HR e administrator possono cambiarlo.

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

- **Blocco degli accessi**: 3 tentativi falliti sullo stesso account (email in qualunque scrittura) bloccano il login per **1 ora**, e durante il blocco anche la password giusta è rifiutata (429, `Retry-After`). Il conteggio è nel database (`login_throttle`, con l'email in SHA-256) e quindi vale per più processi e sopravvive ai riavvii. I tentativi sullo stesso account sono messi in coda uno alla volta, così 100 richieste parallele non permettono più di 3 verifiche. Un accesso riuscito azzera il conteggio; dopo un'ora, o dopo una reimpostazione della password da parte di HR/administrator, si riparte da zero. Vale anche per email inesistenti, per non rivelare quali account esistano. Conseguenza voluta: chi conosce un'email può bloccare quell'account per un'ora; HR e administrator possono sbloccarlo subito reimpostando la password.
- **Password altrui**: un administrator può impostare la password di chiunque; un HR director solo di chi non è administrator né HR, altrimenti potrebbe prendere possesso di un account con più poteri. Vale sia per `reset-password` sia per `PATCH /api/employees/{id}`. La reimpostazione genera una password temporanea mostrata una sola volta.
- **Registro delle attività** (`audit_log`, visibile a HR e administrator): chi ha fatto cosa e quando su piani, obiettivi, check-in, valutazioni, persone, tabelle di riferimento, impostazioni, accessi riusciti, falliti e bloccati. Non contiene password né testi liberi; per i campi modificati si registrano i nomi, e per i piani il nuovo stato e le firme. Gli accessi falliti sono registrati solo per account esistenti, perché altrimenti chiunque potrebbe riempire il registro con email inventate.
- **Password demo**: non è nel codice del browser. La pagina di login la richiede a `GET /api/demo`, che risponde solo in modalità demo.
- **Seed**: nessun `GET`, disabilitato in produzione salvo `ALLOW_SEED=true`, solo administrator se ci sono dati, protetto da lock.
- **Tipi in ingresso**: la password al login deve essere una stringa; gli stati degli obiettivi sono validati.
- **Cookie e CSRF**: `SameSite=Lax` limita l'invio del cookie nelle richieste tra siti; non ci sono token CSRF dedicati.

## Cosa non c'è (da valutare)

- Nessuna revoca immediata di una singola sessione: il cookie vale 8 ore, ma ogni richiesta ricontrolla l'utente nel database.
- Il blocco degli accessi è per account, non per indirizzo IP: chi prova molte email diverse con poche password (password spraying) non è fermato da questo meccanismo. Un limite per IP richiede di sapere quali intestazioni del proxy fidarsi.
- Il recupero password passa da HR/administrator: non c'è un invio automatico di email.
- Il registro non ha una scadenza né una cancellazione automatica: va tenuto d'occhio per dimensione.
- Nessuna scadenza obbligatoria della password temporanea: chi la riceve dovrebbe cambiarla subito dal profilo.
