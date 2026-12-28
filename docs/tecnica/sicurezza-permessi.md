# Sicurezza e permessi

## Autenticazione

- **Login** (`POST /api/auth/login`): cerca l'utente per email (minuscola, senza spazi) e verifica la password. Se l'email non esiste esegue comunque un calcolo di hash fittizio, così il tempo di risposta non rivela se l'account esiste. La risposta di errore è la stessa in entrambi i casi.
- **Password**: salvate con **scrypt** e sale casuale (formato `scrypt$...`), confronto a tempo costante. Una riga con password ancora in chiaro (dati precedenti alla cifratura) viene accettata una volta e poi convertita in hash. Lunghezza minima per le nuove password: 8 caratteri.
- **Sessione**: cookie `hrd_session` con contenuto `{ uid, role, sid, exp }` firmato HMAC-SHA256 con `SESSION_SECRET`. Durata 8 ore, `HttpOnly`, `SameSite=Lax`, `Secure` in produzione. Un cookie con firma errata, scaduto, senza `sid` o malformato è trattato come assente.
- **Revoca immediata**: ogni accesso crea una riga nella tabella `sessions` (di `sid` si salva solo l'hash SHA-256). Un cookie vale solo finché la sua riga esiste e non è scaduta, quindi cancellare la riga chiude quella sessione **alla richiesta successiva**, anche se chi la usa ha ancora il cookie. Si può terminare una sessione singola o tutte le altre (dal profilo), e HR/administrator possono terminare una sessione o tutte quelle di una persona (con la stessa regola del reset password: HR solo per chi non è HR né administrator). Il logout cancella la riga, non solo il cookie.
- **Il ruolo non si fida del cookie.** A ogni richiesta `requireSession` rilegge ruolo ed esistenza dell'utente dal database. Declassare un utente ha effetto alla richiesta successiva; un utente cancellato riceve 401.
- **Cambio password e sessioni**: cambiare la propria password chiude tutte le altre sessioni (quella in uso resta); un reset da HR/administrator, una password impostata da altri e il recupero via email chiudono tutte le sessioni della persona. Anche il ricaricamento dei dati demo (seed) le cancella.

- **Accesso aziendale (SSO)**: con `AUTH_MODE=both|sso` l'accesso può avvenire con Microsoft Entra ID (OpenID Connect, codice + PKCE, token verificato per firma, emittente, destinatario, scadenza, nonce e tenant). L'identità è l'object id di Entra; l'email non basta a riconoscere una persona già collegata. Una persona disattivata dal provider (SCIM) ha le sessioni chiuse e non può rientrare, né con SSO né con la password. In modalità `sso` le password sono rifiutate (e il recupero e il reset non fanno nulla) salvo per `SSO_LOCAL_ADMIN_EMAILS`. SCIM non può assegnare ruoli e non cancella. Dettagli in [sso-scim.md](sso-scim.md).

## Ruoli

| Ruolo | Significato |
|---|---|
| `employee` | Dipendente: vede e fa avanzare il proprio piano. |
| `manager` | Come employee per il proprio piano; in più segue i piani dei propri dipendenti. |
| `hr` | Vede e gestisce tutto. |
| `administrator` | Vede e gestisce tutto; è l'unico che può rilanciare il seed su un database con dati. |

HR e administrator sono detti **privilegiati** (`isPrivilegedRole`).

### Chi è "manager di" un dipendente

Un utente è manager di un dipendente solo se ha ruolo `manager` **e** il suo `id` coincide con `employees.manager_id` del dipendente. Il testo `manager_name` è solo un'etichetta da mostrare e non dà alcun potere: scrivere il nome di una persona come manager non la rende tale. Nessuno è manager di sé stesso. Il manager si sceglie da un elenco di persone (Rubrica del Personale) o con il campo `managerId` delle API, e solo HR e administrator possono cambiarlo.

## Matrice dei permessi sui piani

Definita in `src/lib/plan-permissions.ts` (`planPermissions(sessione, proprietario, stato)`: dipende anche dallo **stato** del piano), usata dalle API e restituita come `permissions` con ogni piano. La tabella vale per un piano **in corso**; le regole dello stato `under_review` seguono.

| Permesso | employee (proprio piano) | manager (propri dipendenti) | HR / administrator |
|---|---|---|---|
| `canView` | sì | sì | sì |
| `canUpdateProgress` (stato degli obiettivi) | sì | sì | sì |
| `canSignAsEmployee` | sì | no | sì |
| `canSignAsManager` | no | sì | sì |
| `canChangeStatus` (stato del piano) | no | sì | sì |
| `canAddReview` | no | sì | sì |
| `canEditPlan` (titolo, ruolo obiettivo, budget, visione, punti di forza, date, mentore; aggiungere, modificare ed eliminare obiettivi) | no | no | solo se il piano è `draft` o `under_review` |

Per HR e amministratori un piano **avviato** (`in_progress`, `needs_attention`, `completed`) non si modifica: va prima messo in `under_review`. Finché non lo è, `canEditPlan` è falso e `needsReviewToEdit` vero. Le API rispondono a loro **409** con `code: plan_review_required` (e non 403, perché dopo quel passo sarebbero autorizzati) per ogni modifica del piano: campi di `PATCH /api/plans/{id}` diversi da stato e firme, `POST /api/plans/{id}/goals`, `PATCH /api/goals/{id}` su campi diversi da `status`, `DELETE /api/goals/{id}`. Restano sempre aperti a loro avanzamento degli obiettivi, check-in, firme e cambio di stato.

### Sequenza degli stati (`src/lib/plan-status.ts`)

| Da | A | Chi |
|---|---|---|
| `draft` | `in_progress` | chi può cambiare lo stato (manager del dipendente, HR, amministratori); parte anche da sola con le due firme |
| `in_progress` | `completed` (chiuso) | manager del dipendente, HR, amministratori |
| `in_progress` | `under_review` | solo HR e amministratori |
| `under_review` | `in_progress` | solo HR e amministratori |
| `completed` | `in_progress` | solo HR e amministratori |

Qualunque passaggio verso `in_progress` (compreso l'avvio con la seconda firma) è respinto con **409** `plan_in_progress_exists` se la stessa persona ha già un altro piano `in_progress`; non c'è un blocco a livello di database, quindi due richieste simultanee potrebbero superarlo (rischio accettato). Ogni altro passaggio non esiste: `PATCH /api/plans/{id}` risponde **409** `invalid_status_transition` (per esempio da bozza a chiuso, da revisione a chiuso, da chiuso a revisione, qualunque ritorno in bozza). Un passaggio che esiste ma non è per chi lo chiede (un manager che mette in revisione o riapre un piano chiuso) è **403** `status_change_forbidden`. Un valore che non è uno stato è **400** `invalid_status`; ripetere lo stato attuale non è un errore. Lo stato `needs_attention` ("Richiede Attenzione") non si può più scegliere; un piano che ancora lo ha può solo tornare `in_progress`. Un piano chiuso è in **sola lettura** per dipendente e manager (come in revisione: 403 su avanzamento, check-in, firme e stato; `permissions.closed` è `true`); HR e amministratori mantengono i loro diritti. Per modificare un piano chiuso HR lo riporta prima in corso e poi lo mette in revisione. La richiesta è respinta per intero, senza scrivere nulla, se contiene anche un solo passaggio non valido.

### Stato "in revisione" (`under_review`)

- Lo mettono **solo HR e amministratori** (un manager che prova a impostarlo riceve 403).
- In revisione **employee e manager possono solo vedere il piano**: `canUpdateProgress`, `canSignAs*`, `canChangeStatus`, `canAddReview` e `canEditPlan` sono tutti falsi (`underReview: true`), quindi ogni modifica, check-in, firma o cambio di stato è respinto con 403, compreso quello che riporterebbe il piano in corso. A uscire dalla revisione è solo HR o un amministratore.
- HR e amministratori in revisione possono tutto, anche modificare il piano (`canEditPlan`). Non c'è uno stato "di prima" memorizzato: terminare la revisione dall'interfaccia riporta il piano a `in_progress`, e dal selettore di stato si può scegliere un altro stato.
- Un piano in `draft` si modifica liberamente come prima.

Un manager sul **proprio** piano agisce come employee (non firma come manager di sé stesso). Chi non è né il proprietario, né il suo manager, né privilegiato non ha alcun permesso (`canView: false`, quindi 403).

### Applicazione sui campi (`PATCH /api/plans/{id}`)

| Campo | Permesso richiesto |
|---|---|
| `status` | `canChangeStatus` |
| `managerSignoff` | `canSignAsManager` |
| `employeeSignoff` | `canSignAsEmployee` |
| qualunque altro campo ammesso | `canEditPlan` |

Se nella richiesta c'è anche un solo campo non consentito, l'intera richiesta è respinta con 403 e nulla viene scritto. I campi sconosciuti vengono ignorati.

Le due firme fanno partire il piano: da `draft`, quando entrambe sono presenti, `PATCH /api/plans/{id}` imposta da solo `status: in_progress` (a meno che la stessa richiesta non specifichi lo stato). Nessun permesso aggiuntivo: chi firma ha già `canSignAsEmployee` o `canSignAsManager`. Le firme sono definitive: ritirarne una risponde 409 a tutti, HR e amministratori compresi (dopo il controllo dei permessi, quindi chi non può firmare riceve 403). Ogni firma registra la propria data; HR e amministratori modificano un piano avviato in ogni campo solo dopo averlo messo in revisione (vedere sopra).

Sugli obiettivi (`PATCH /api/goals/{id}`): `status` richiede `canUpdateProgress` e deve essere uno di `not_started`, `in_progress`, `completed` (altrimenti 400); ogni altro campo richiede `canEditPlan`.

## OKR del piano

Leggere gli OKR è consentito a chi può vedere il piano. Creare, modificare o eliminare obiettivi e risultati chiave, e collegare un'azione a un risultato, spetta ad amministratori e HR con la stessa regola del piano (su un piano avviato solo in revisione, `409 plan_review_required`; manager e dipendente hanno solo la lettura in revisione e a piano completato). Il valore attuale di un risultato lo aggiorna chi può aggiornare l'avanzamento del piano. Un risultato chiave si può collegare solo a un'azione dello stesso piano. Creare obiettivo e risultato dal modulo di una nuova azione (`newKeyResult` in `POST /api/plans/{id}/goals`) richiede gli stessi permessi dell'aggiunta dell'azione (amministratori e HR, piano in bozza o in revisione): non apre un percorso più largo di `POST /api/plans/{id}/okrs`.

## Incontri 1:1

Le note condivise le leggono la persona, il suo manager (ruolo `manager` e `manager_id` della persona), HR, HR Development e amministratori; le scrivono solo la persona e il suo manager. Le note private stanno in una tabella a parte e l'API restituisce soltanto quella di chi chiede, per tutti i ruoli, amministratori compresi. Il registro delle attività non salva il testo delle note. Eliminare spetta a chi ha creato l'incontro e ai ruoli privilegiati (HR, HR Development, amministratori).

## Riconoscimenti

Chi dà un riconoscimento sceglie, ogni volta e senza valore predefinito, se è pubblico (bacheca: lo vedono tutti) o riservato: lo vedono il destinatario, chi l'ha dato, il manager del destinatario (ruolo `manager` e `manager_id`), HR e amministratori. Le query filtrano per visibilità già nel database, e un riconoscimento riservato che non si può vedere risponde 404 anche all'eliminazione. Eliminare spetta a chi l'ha dato, a HR e agli amministratori. Un limite di 20 al giorno per persona frena i messaggi in massa; il registro delle attività non salva il testo.

## Sintesi con intelligenza artificiale

I testi lasciano l'azienda verso il fornitore di IA, perciò: sono **spente** finché non le attiva un **amministratore** (HR non ha le impostazioni: 403); chiave, modello e indirizzo stanno solo nell'ambiente del server (https obbligatorio, `http` solo per localhost); la richiesta usa soltanto ciò che chi chiede può leggere (piano visibile, incontro 1:1 di cui ha una parte, percorso di sé, del proprio collaboratore diretto o, per HR e amministratori, di chiunque). Non vengono mai inviati: **note private dell'1:1**, contatti, valutazioni di talento e rischio di perdita, password. Le istruzioni al modello trattano i dati come materiale da riassumere e non come ordini; l'uscita è mostrata come testo semplice. Limite di 30 nuove sintesi all'ora per persona, copie salvate 30 giorni, audit (`ai.summary`) senza testo.

## Voci dei cataloghi non in uso

Competenze, corsi, modelli di carriera e ruoli obiettivo hanno un interruttore e date di validità (`src/lib/catalog-validity.ts`). Una voce non in uso (non attiva, non ancora iniziata o scaduta) è visibile solo a administrator, HR e HR Development: per gli altri `GET /api/plans/{id}` e `GET /api/employees/{id}` omettono le competenze non in uso (chi vede le competenze le riceve con `validityStatus` e `inUse`), e i cataloghi sono comunque letti solo da chi ha ruoli privilegiati. Le voci non in uso non si scelgono per cose nuove: una nuova valutazione su una competenza non in uso è `409` `catalog_item_not_in_use` per tutti i ruoli; i modelli non in uso non compaiono nella creazione di un piano e i corsi non in uso non si aggiungono a un piano (blocchi dell'interfaccia: il corso è copiato come obiettivo e il server non ne conserva il riferimento). Interruttore e date li cambiano solo administrator e HR Development, come il resto dei cataloghi.

## Sezioni riservate a HR e administrator

Analisi, matrice delle competenze (`/api/competencies`), catalogo corsi, dipartimenti e rubrica del personale sono leggibili da HR e administrator (`requirePrivileged`); l'aggiunta di un corso dal catalogo, l'import Excel e le modifiche alle anagrafiche anche da HR (`isAuthorizedAdminOrHr`). La sezione **Amministrazione** è invece dell'**administrator** (`requireAdministrator`, `isAuthorizedAdministrator`) per impostazioni, registro attività, stato dell'accesso (`sso-status`), promemoria e riepiloghi e **assegnazione dei ruoli**; i cataloghi (blueprint e ruoli obiettivo, e la modifica di dipartimenti, competenze e corsi) sono dell'administrator e del ruolo **`hr_development`** (`requireCatalogEditor`, `isAuthorizedCatalogEditor`). `hr_development` ha poi tutto ciò che ha `hr`: `isPrivilegedRole` (`src/lib/roles.ts`) elenca i tre ruoli. HR ha le sole letture dei cataloghi (blueprint compresi, perché servono a creare un piano). Il ruolo si cambia solo da un administrator, mai il proprio (resta sempre almeno un administrator), ed è registrato (`employee.role_change`). Gli altri ricevono 403; HR non vede la voce nel menu e `?tab=admin` apre i piani (`canOpenSection` in `src/lib/shell.ts`). L'interfaccia nasconde queste sezioni agli altri ruoli, ma la protezione è nel server.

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
- **Password altrui**: un administrator può impostare la password di chiunque; un HR solo di chi non è administrator né HR, altrimenti potrebbe prendere possesso di un account con più poteri. Vale sia per `reset-password` sia per `PATCH /api/employees/{id}`. La reimpostazione genera una password temporanea mostrata una sola volta.
- **Registro delle attività** (`audit_log`, visibile a HR e administrator): chi ha fatto cosa e quando su piani, obiettivi, check-in, valutazioni, persone, tabelle di riferimento, impostazioni, accessi riusciti, falliti e bloccati. Non contiene password né testi liberi; per i campi modificati si registrano i nomi, e per i piani il nuovo stato e le firme. Gli accessi falliti sono registrati solo per account esistenti, perché altrimenti chiunque potrebbe riempire il registro con email inventate. Le voci oltre i 3 mesi sono archiviate in file compressi (cartella leggibile solo dall'utente dell'app) e tolte dalla tabella: vedere "Archivio del registro attività" in [test-e-manutenzione.md](test-e-manutenzione.md).
- **Password demo**: non è nel codice del browser. La pagina di login la richiede a `GET /api/demo`, che risponde solo in modalità demo.
- **Seed**: nessun `GET`, disabilitato in produzione salvo `ALLOW_SEED=true`, solo administrator se ci sono dati, protetto da lock.
- **Tipi in ingresso**: la password al login deve essere una stringa; gli stati degli obiettivi sono validati.
- **Richieste tra siti (CSRF)**: oltre a `SameSite=Lax`, `src/proxy.ts` rifiuta con 403 ogni richiesta API che **modifica dati** (POST, PUT, PATCH, DELETE) e viene da una pagina di un altro sito. Il browser dichiara sempre l'origine (`Origin`, e `Sec-Fetch-Site`): è ammessa quella dello stesso sito (stesso `Host` della richiesta), `APP_BASE_URL` e `ALLOWED_ORIGINS`. Origine `null` o malformata è rifiutata; senza `Origin` conta `Sec-Fetch-Site` (`same-origin` e `none` passano, il resto no). Chi non è un browser (script, test, `curl`) non invia nessuna delle due intestazioni e passa: non può essere pilotato dal browser di una vittima. Le letture non sono toccate. Comprende anche il login, contro il "login CSRF".
- **Valutazione del potenziale** (`/api/employees/{id}/potential-assessment`): documento riservato. Lo vedono la persona, il suo manager diretto (`manager_id`), HR e amministratori; lo cambiano la persona, HR e amministratori. Il file è accettato solo se il contenuto è davvero PDF, `.doc` o `.docx` (firma del file, coerente con l'estensione; il tipo dichiarato dal browser non conta), fino a 5 MB; si scarica sempre come allegato, mai nella pagina, con `Cache-Control: private, no-store` e `nosniff`; il nome viene ripulito (niente percorsi né caratteri di controllo). Non c'è scansione antivirus: se la serve la politica aziendale va aggiunta davanti al database. Ogni invio e rimozione va nel registro di audit.
- **Sezioni opzionali** (incontri 1:1 e riconoscimenti): spente per impostazione predefinita; le accende solo l'amministratore in Impostazioni Sistema (`feature_one_to_one`, `feature_recognitions`, valori esatti `true`/`false`). Da spente ogni loro API risponde `403` `module_disabled` (il controllo è nel server, non solo nel menu), le sintesi con IA non le usano e i dati restano. Le regole di chi vede cosa, qui sotto, valgono solo a sezione accesa.
- **Talenti** (`/api/talent`, `/api/employees/{id}/talent`, `/api/talent/pools`, `/api/talent/roles`): le valutazioni di talento (9-box, rischio di perdita) sono riservate e **la persona valutata non le vede mai** (403 come per qualunque altro dipendente). HR e amministratori vedono e modificano tutto; un manager vede e modifica solo i propri collaboratori diretti (`manager_id`; `GET /api/talent` restituisce solo loro). I bacini e i piani di successione sono solo per HR e amministratori. Sono attivi solo se l'amministratore accende l'interruttore in **Impostazioni Sistema** (`feature_talent_pools`, `feature_succession`, valori esatti `true`/`false`): da spenti le loro API rispondono 404 `feature_disabled` e i dati restano; a un manager `GET /api/talent` non rivela nemmeno gli interruttori. Ogni valutazione e ogni modifica a bacini e ruoli va nel registro di audit.
- **Intestazioni di sicurezza** (`next.config.ts` e `src/proxy.ts`): `Content-Security-Policy` con **nonce diverso a ogni richiesta** e `strict-dynamic` (un `<script>` o un gestore `onclick` iniettato nella pagina non gira; verificato nel browser), `frame-ancestors 'none'` e `X-Frame-Options: DENY` (niente clickjacking; unica eccezione la pagina `/teams-tab`, senza dati né accesso, incorniciabile solo da Microsoft 365: vedere [integrazioni.md](integrazioni.md)), `object-src 'none'`, `base-uri` e `form-action` limitati al sito, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy` (niente fotocamera, microfono, posizione), `Cross-Origin-Opener-Policy`, e in produzione `Strict-Transport-Security` (1 anno) e `upgrade-insecure-requests`. `X-Powered-By` è tolto. Le risposte `/api/*` hanno `Cache-Control: no-store`. Compromessi: gli stili in linea sono ammessi (gli attributi `style` non possono avere il nonce) e le foto profilo possono venire da qualunque indirizzo `https`. In sviluppo la policy ammette anche `unsafe-eval`, che serve a React solo lì.
- **Segreto delle sessioni ruotabile**: `SESSION_SECRET_PREVIOUS` permette di cambiare il segreto senza disconnettere nessuno (vedere test-e-manutenzione.md). I segreti vecchi servono solo a verificare, mai a firmare, e si confrontano tutti senza uscire al primo che coincide.
- **Controllo di salute**: `GET /api/health` è pubblico e risponde solo `{"ok":true}` oppure 503 `{"ok":false}`; il motivo dell'errore va nel log del server, non a chi chiede.
- **Database**: la connessione può essere cifrata (`DATABASE_SSL`, vedere installazione-configurazione.md); un valore sbagliato blocca l'avvio, non ripiega su "senza cifratura".

## Cosa non c'è (da valutare)

- Il controllo di sessione della pagina aperta è ogni 60 secondi: una sessione revocata è rifiutata dal server alla richiesta successiva, ma una pagina ferma può restare ferma fino a un minuto prima di tornare al login.
- Gli stili in linea sono permessi dalla policy di sicurezza (un nonce sugli stili richiederebbe di togliere tutti gli attributi `style`).
- Il blocco per account permette a chi conosce un'email di bloccarla per un'ora; il recupero via email lo sblocca, ma solo chi legge la casella.
- Il registro non ha una scadenza né una cancellazione automatica: va tenuto d'occhio per dimensione.
- La password temporanea non ha una scadenza nel tempo: resta valida finché la persona non accede e la cambia.
