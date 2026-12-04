# Sicurezza e permessi

## Autenticazione

- **Login** (`POST /api/auth/login`): cerca l'utente per email (minuscola, senza spazi) e verifica la password. Se l'email non esiste esegue comunque un calcolo di hash fittizio, così il tempo di risposta non rivela se l'account esiste. La risposta di errore è la stessa in entrambi i casi.
- **Password**: salvate con **scrypt** e sale casuale (formato `scrypt$...`), confronto a tempo costante. Una riga con password ancora in chiaro (dati precedenti alla cifratura) viene accettata una volta e poi convertita in hash. Lunghezza minima per le nuove password: 8 caratteri.
- **Sessione**: cookie `hrd_session` con contenuto `{ uid, role, sid, exp }` firmato HMAC-SHA256 con `SESSION_SECRET`. Durata 8 ore, `HttpOnly`, `SameSite=Lax`, `Secure` in produzione. Un cookie con firma errata, scaduto, senza `sid` o malformato è trattato come assente.
- **Revoca immediata**: ogni accesso crea una riga nella tabella `sessions` (di `sid` si salva solo l'hash SHA-256). Un cookie vale solo finché la sua riga esiste e non è scaduta, quindi cancellare la riga chiude quella sessione **alla richiesta successiva**, anche se chi la usa ha ancora il cookie. Si può terminare una sessione singola o tutte le altre (dal profilo), e HR/administrator possono terminare una sessione o tutte quelle di una persona (con la stessa regola del reset password: HR solo per chi non è HR né administrator). Il logout cancella la riga, non solo il cookie.
- **Il ruolo non si fida del cookie.** A ogni richiesta `requireSession` rilegge ruolo ed esistenza dell'utente dal database. Declassare un utente ha effetto alla richiesta successiva; un utente cancellato riceve 401.
- **Cambio password e sessioni**: cambiare la propria password chiude tutte le altre sessioni (quella in uso resta); un reset da HR/administrator, una password impostata da altri e il recupero via email chiudono tutte le sessioni della persona. Anche il ricaricamento dei dati demo (seed) le cancella.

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
- **Limite per indirizzo IP**: oltre al blocco per account, un indirizzo IP con **20 accessi falliti** (su account qualsiasi, `LOGIN_IP_MAX_ATTEMPTS` per cambiarlo, minimo 3) è bloccato per 1 ora, anche con password giuste. Ferma chi prova poche password su molti account (password spraying). Gli accessi riusciti non contano, così un ufficio dietro un unico indirizzo non si blocca da solo. Il blocco è scritto nel registro (`login.ip_blocked`).
  - **Da dove si legge l'IP**: Next.js non vede l'indirizzo reale, che arriva da un'intestazione del proxy davanti all'app. `CLIENT_IP_HEADER` indica quale (`x-forwarded-for`, `x-real-ip`, `cf-connecting-ip`...); per `x-forwarded-for` si legge dalla **destra**, dove scrive il proprio proxy (`TRUSTED_PROXY_HOPS`, default 1), mai dalla sinistra, che il client può falsificare. Un valore mancante o non valido disattiva il limite per quella richiesta, non crea un contatore comune a tutti.
  - **In produzione il limite è spento finché `CLIENT_IP_HEADER` non è impostato**, perché senza un proxy fidato un client potrebbe inventarsi l'IP e far bloccare quello di un altro. Fuori produzione vale `x-forwarded-for`.
- **Password temporanea**: se HR/administrator impostano o reimpostano la password di qualcuno, o creano un dipendente, la password è **temporanea** (`must_change_password`). Il server rifiuta con 403 `PASSWORD_CHANGE_REQUIRED` ogni richiesta di quell'account, salvo scegliere una nuova password (diversa dalla temporanea). Il controllo è in `requireSession`, quindi vale per tutte le API; la pagina `/change-password` è solo il modo di farlo da interfaccia. Chi cambia la propria password dal profilo non è obbligato a niente.
- **Recupero password via email**: `POST /api/auth/forgot-password` risponde sempre 200 uguale, esista o no l'account. Il link contiene un token casuale di 256 bit; nel database c'è solo il suo SHA-256 (`password_reset_tokens`), vale 1 ora, si usa una volta (il token si consuma nella stessa transazione che cambia la password) e una nuova richiesta annulla il precedente. L'invio è in background, quindi i tempi di risposta non rivelano se l'account esiste. Limiti: 3 richieste all'ora per email e 10 per IP, così non si può usare per inondare una casella. Il link usa `APP_BASE_URL` e non l'intestazione `Host` della richiesta, per evitare che un `Host` falsificato diriga il link altrove. La reimpostazione toglie anche il blocco dell'account.
- **Password altrui**: un administrator può impostare la password di chiunque; un HR director solo di chi non è administrator né HR, altrimenti potrebbe prendere possesso di un account con più poteri. Vale sia per `reset-password` sia per `PATCH /api/employees/{id}`. La reimpostazione genera una password temporanea mostrata una sola volta.
- **Registro delle attività** (`audit_log`, visibile a HR e administrator): chi ha fatto cosa e quando su piani, obiettivi, check-in, valutazioni, persone, tabelle di riferimento, impostazioni, accessi riusciti, falliti e bloccati. Non contiene password né testi liberi; per i campi modificati si registrano i nomi, e per i piani il nuovo stato e le firme. Gli accessi falliti sono registrati solo per account esistenti, perché altrimenti chiunque potrebbe riempire il registro con email inventate. Le voci oltre i 3 mesi sono archiviate in file compressi (cartella leggibile solo dall'utente dell'app) e tolte dalla tabella: vedere "Archivio del registro attività" in [test-e-manutenzione.md](test-e-manutenzione.md).
- **Password demo**: non è nel codice del browser. La pagina di login la richiede a `GET /api/demo`, che risponde solo in modalità demo.
- **Seed**: nessun `GET`, disabilitato in produzione salvo `ALLOW_SEED=true`, solo administrator se ci sono dati, protetto da lock.
- **Tipi in ingresso**: la password al login deve essere una stringa; gli stati degli obiettivi sono validati.
- **Cookie e CSRF**: `SameSite=Lax` limita l'invio del cookie nelle richieste tra siti; non ci sono token CSRF dedicati.

## Cosa non c'è (da valutare)

- Le righe di `sessions` scadute vengono cancellate al successivo accesso della stessa persona; non c'è una pulizia periodica globale (le righe scadute non danno comunque accesso).
- Il blocco per account permette a chi conosce un'email di bloccarla per un'ora; il recupero via email lo sblocca, ma solo chi legge la casella.
- Il registro non ha una scadenza né una cancellazione automatica: va tenuto d'occhio per dimensione.
- La password temporanea non ha una scadenza nel tempo: resta valida finché la persona non accede e la cambia.
