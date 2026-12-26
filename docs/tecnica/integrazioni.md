# Integrazioni

Come l'applicazione si collega ad altri sistemi. Le integrazioni si gestiscono in **Amministrazione > Integrazioni**, sezione riservata agli amministratori.

- [API pubblica con chiavi](#api-pubblica-con-chiavi-apiv1): altri sistemi leggono persone, piani e cataloghi.
- [Webhook in uscita e avvisi in un canale Teams](#webhook-in-uscita-e-avvisi-in-un-canale-teams): l'app avvisa altri sistemi, o un canale di Microsoft Teams, quando succede qualcosa a un piano.
- [Avvisi personali in Microsoft Teams](#avvisi-personali-in-microsoft-teams): ogni persona riceve le sue notifiche anche nel feed attività di Teams, tramite Microsoft Graph.
- [Calendario personale per Outlook](#calendario-personale-per-outlook): un link privato (feed iCalendar) con scadenze dei piani, date degli obiettivi e 1:1.

## API pubblica con chiavi (`/api/v1`)

Un'API **di sola lettura** per leggere persone, piani e cataloghi da fuori (un cruscotto di BI, un sistema HR, uno script). Non usa la sessione dell'interfaccia: ogni chiamata porta una **chiave API**.

### Chiavi

- La crea un amministratore in **Amministrazione > Integrazioni > Chiavi API**: un **nome** (per ricordare a chi serve), gli **ambiti** e, facoltativamente, una **data di scadenza** (futura, al massimo cinque anni; la chiave vale fino alla fine di quel giorno, UTC).
- La chiave (`hrd_` più 43 caratteri casuali, 256 bit) è **mostrata una sola volta**, alla creazione. Nel database resta solo il suo **SHA-256** (tabella `api_keys`, migrazione `0015`) e le prime 12 lettere per riconoscerla nell'elenco: non si può rileggere, se si perde se ne crea un'altra.
- **Revoca**: il pulsante "Revoca" la ferma subito. La riga resta nell'elenco come "Revocata" (si sa chi aveva una chiave); revocare due volte non cambia nulla. Una chiave scaduta smette di funzionare da sola.
- Nell'elenco si vede quando è stata usata l'ultima volta (aggiornato al massimo una volta al minuto).
- Creazione e revoca finiscono nel **registro attività** (`api_key.create`, `api_key.revoke`) con il nome e gli ambiti, mai con la chiave.

### Ambiti

| Ambito | Cosa apre |
|---|---|
| `employees:read` | `GET /employees`, `GET /employees/{id}`, `GET /departments` |
| `plans:read` | `GET /plans`, `GET /plans/{id}` |
| `catalog:read` | `GET /competencies`, `GET /courses` (solo le voci **in uso**: attive e dentro le date di validità) |

`GET /me` (chi è la chiave, con i suoi ambiti) e `GET /openapi.json` (la descrizione OpenAPI 3 dell'API, senza chiave) non richiedono un ambito. Tutti gli ambiti sono di lettura: l'API pubblica non scrive.

### Chiamata

```
GET /api/v1/employees?limit=50&after=0
Authorization: Bearer hrd_...
```

Le liste sono **paginate per id**: `limit` (1-200, predefinito 50) e `after` (il `nextAfter` della pagina precedente). Risposta: `{ "data": [...], "page": { "limit": 50, "nextAfter": 123 } }`; `nextAfter` è `null` sull'ultima pagina. Filtri: `employees` accetta `departmentId` e `active` (`false` elenca le persone disattivate dal provider), `plans` accetta `employeeId` e `status`. Parametri non validi: 400 con un `code` (`limit_invalid`, `after_invalid`, `department_invalid`, `active_invalid`, `employee_invalid`, `status_invalid`).

| Stato | Quando |
|---|---|
| 401 | chiave mancante, sconosciuta, revocata o scaduta (stessa risposta per tutte, così non si capisce quale) |
| 403 | la chiave non ha l'ambito (`code: scope_missing`) |
| 404 | l'elemento non esiste |
| 405 | metodo diverso da GET |
| 429 | troppe richieste (`Retry-After` dice quanti secondi aspettare) |

### Limiti e protezioni

- **Richieste per chiave**: 600 al minuto (variabile `API_RATE_LIMIT_PER_MINUTE`). Superato il limite, 429 per il resto del minuto. Il conteggio sta nel database (`login_throttle`, ambito `api-key`), quindi vale per tutte le istanze insieme.
- **Chiavi sbagliate**: 10 tentativi con una chiave sconosciuta, revocata o scaduta dallo stesso indirizzo IP bloccano quell'indirizzo per un'ora (429, anche con una chiave buona) e lasciano `api.ip_blocked` nel registro. Vale la stessa regola dell'IP degli altri blocchi (`CLIENT_IP_HEADER`, `TRUSTED_PROXY_HOPS`).
- La chiave **non apre** le API dell'interfaccia (`/api/employees`, `/api/admin/...`): quelle vogliono la sessione. E la sessione di un utente non apre `/api/v1`.

### Cosa non esce mai

Ogni risorsa elenca i campi uno per uno, quindi una colonna aggiunta in futuro non arriva fuori per caso. Non escono: password o dati di accesso, CV, telefono, biografia e profili esterni, punti di forza e aree di crescita dei piani, visione di carriera, mentore, note di evidenza degli obiettivi, commenti dei check-in, valutazioni delle competenze e del talento, incontri 1:1, riconoscimenti, budget dei reparti. Le persone hanno email di lavoro, ruolo, posizione, reparto, responsabile e `externalId` (l'object id di Entra, se c'è).

### Aggiungere un endpoint

Una route in `src/app/api/v1/...` che chiama `authenticateApiKey(req, "<ambito>")` come prima cosa, una funzione in `src/lib/api-v1.ts` che sceglie i campi, e la voce in `src/lib/api-openapi.ts`: il test `tests/api/public-api.test.ts` chiama tutti i percorsi della descrizione e fallisce se uno non risponde.

## Webhook in uscita e avvisi in un canale Teams

Un **webhook** è un indirizzo che l'app chiama quando succede qualcosa a un piano di sviluppo. Ce ne sono di due tipi, scelti alla creazione in **Amministrazione > Integrazioni > Webhook**:

- **Canale Teams**: l'app pubblica una **scheda** (Adaptive Card) in un canale. In Teams si crea un flusso **Workflows** con il modello «Pubblica in un canale quando si riceve una richiesta webhook» (o il trigger «Alla ricezione di una richiesta webhook di Teams»), si copia l'indirizzo che il flusso genera e lo si incolla qui. L'indirizzo **è la credenziale**: chi lo conosce può scrivere nel canale, quindi l'app non lo mostra più dopo averlo salvato (nell'elenco compare solo il dominio) e non lo scrive nel registro attività.
- **JSON firmato**: l'app invia il corpo JSON qui sotto al vostro sistema, con una **firma** che permette di verificare che arrivi da lei.

### Eventi

Sono gli stessi momenti che producono le notifiche nell'app. Ogni webhook sceglie quali ricevere.

| Evento | Quando |
|---|---|
| `plan.sign_requested` | il piano è stato creato e aspetta le firme |
| `plan.sign_waiting` | una delle due persone ha firmato, manca l'altra (`data.otherName` è chi ha firmato) |
| `plan.started` | le due firme ci sono, il piano parte |
| `plan.due_soon` | la data di fine prevista è vicina (`data.date`) |
| `plan.overdue` | la data di fine prevista è passata (`data.date`) |
| `plan.checkin_late` | nessun check-in da troppo tempo (`data.days`) |

Un evento arriva **una volta sola per webhook**, anche se le persone avvisate nell'app sono due (la persona e il suo responsabile): lo garantisce la chiave unica (`webhook_id`, `event_key`) con la stessa chiave di deduplica della notifica. Le soglie di «in scadenza» e «check-in in ritardo» sono quelle delle notifiche (Amministrazione > Impostazioni).

### Il messaggio JSON

```
POST <indirizzo>
Content-Type: application/json
X-HRD-Event: plan.due_soon
X-HRD-Delivery: 3f2c...            (lo stesso id del corpo)
X-HRD-Timestamp: 1766650000        (secondi dal 1970)
X-HRD-Signature: sha256=9a1b...

{
  "id": "3f2c...",
  "type": "plan.due_soon",
  "createdAt": "2026-12-25T10:00:00.000Z",
  "data": {
    "plan": { "id": 7, "title": "Leadership", "status": "in_progress", "targetCompletionDate": "2027-01-05" },
    "employee": { "id": 3, "name": "Alex Rivera" },
    "date": "2027-01-05"
  }
}
```

Del dipendente escono solo **id e nome** (niente email, ruolo, valutazioni, note). Il test (`ping`) ha `data: {}`.

**Verificare la firma.** Il segreto (`whsec_...`) è mostrato **una sola volta**, alla creazione. La firma è l'HMAC-SHA256, in esadecimale, della stringa `<X-HRD-Timestamp>.<corpo esatto come ricevuto>`, con il segreto come chiave. Chi riceve ricalcola la firma, la confronta in tempo costante e rifiuta le richieste con un timestamp lontano più di qualche minuto (contro chi rimanda una richiesta già intercettata); `X-HRD-Delivery` permette di scartare un messaggio già gestito (un tentativo ripetuto porta lo stesso id).

```js
const expected = "sha256=" + crypto.createHmac("sha256", secret).update(`${timestamp}.${rawBody}`).digest("hex");
const ok = crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(signatureHeader));
```

Il segreto è nel database **cifrato** (AES-256-GCM, chiave derivata da `SESSION_SECRET`; `SESSION_SECRET_PREVIOUS` permette ancora di leggerlo durante una rotazione). Non si può rileggere dall'interfaccia: per cambiarlo si crea un altro webhook e si elimina il vecchio. Una scheda Teams non ha firma.

### Consegna e nuovi tentativi

- L'evento viene scritto in `webhook_deliveries` (migrazione `0016`) e inviato subito; una consegna parte anche ogni minuto da ogni istanza, ma **una alla volta** grazie a un blocco su MariaDB (`GET_LOCK('hrd_webhooks')`), fino a 50 per giro e 5 in parallelo.
- Vale come riuscita una risposta **2xx** entro 10 secondi. Altrimenti si riprova dopo 1 minuto, 5 minuti, 30 minuti, 2 ore e 6 ore (sei tentativi in tutto); poi la consegna è **«Non riuscita»** e un amministratore può premere **«Riprova»** nel registro dei suoi invii (50 più recenti per webhook, senza il corpo).
- Un webhook **in pausa** non riceve nulla: ciò che era già in coda aspetta e parte alla ripresa. Un webhook eliminato porta via con sé il suo registro.
- Il registro delle consegne si conserva **30 giorni** (pulizia oraria).
- **Prova**: il pulsante «Invia prova» manda subito un messaggio `ping` (anche a un webhook in pausa) e mostra l'esito. L'esito è anche l'«ultimo invio» dell'elenco.

### Protezioni

- Solo **https**. Il `http` semplice e gli indirizzi su reti private si ammettono solo con `WEBHOOK_ALLOW_PRIVATE_NETWORK=1` (per un sistema interno raggiungibile solo dalla rete aziendale, e per i test).
- Per impostazione predefinita il server **non chiama indirizzi interni**: loopback, reti private (10/8, 172.16/12, 192.168/16), link-local (compreso il servizio dei metadati del cloud, 169.254.169.254), CGNAT, multicast e le forme IPv6 e IPv4 mappate equivalenti. Il controllo è sull'indirizzo a cui la connessione si collega davvero (non solo sul nome), quindi un nome che cambia risposta tra il controllo e la chiamata non lo aggira. Un amministratore non può quindi usare un webhook per esplorare la rete interna.
- Le **redirezioni non si seguono** (una 3xx è un fallimento), non si accettano indirizzi con utente e password, e l'errore mostrato nel registro è sempre una frase breve («HTTP 500», «timeout», «connection failed (ECONNREFUSED)») mai il testo di rete grezzo.
- Creare, mettere in pausa, riprendere, cambiare gli eventi, eliminare, provare e riprovare finiscono nel registro attività (`webhook.create`, `webhook.update`, `webhook.delete`, `webhook.test`, `webhook.retry`) con nome, tipo e dominio, mai con l'indirizzo o il segreto.
- L'indirizzo e il tipo non si cambiano dopo la creazione: si crea un altro webhook.

### Aggiungere un evento

Un nuovo tipo di notifica entra in `NotificationKind` (`notification-rules.ts`); `EVENT_OF_KIND` in `webhooks.ts` gli dà il nome dell'evento (il test unitario fallisce se manca) e le tre stringhe `whEvent_*` danno il nome nelle cinque lingue.

## Avvisi personali in Microsoft Teams

Le notifiche sui piani (firma richiesta o mancante, piano avviato, in scadenza, scaduto, check-in in ritardo) arrivano a ogni persona anche come **avviso nel feed attività di Teams** (la campanella di Teams), oltre che nell'app e per email. Sono gli stessi eventi e gli stessi destinatari delle notifiche (la persona e il suo responsabile), nella lingua di ciascuno.

### Perché il feed attività e non un messaggio di chat

Con i soli permessi applicativi di Microsoft Graph (nessun utente collegato) **non si possono scrivere messaggi di chat 1:1**: serve un utente o un bot. Quello che un'applicazione può fare è inviare una **notifica del feed attività** (`POST /users/{id}/teamwork/sendActivityNotification`, permesso applicativo `TeamsActivity.Send`). Perché arrivi, la persona deve avere **installata l'app Teams di TalentForge**: per questo l'amministrazione genera il pacchetto da distribuire.

### Messa in funzione

1. **Registrazione in Microsoft Entra.** Si può usare una registrazione nuova (consigliato: permessi separati da quelli dell'accesso) in cui si aggiunge il permesso applicativo Microsoft Graph **`TeamsActivity.Send`** e si dà il consenso dell'amministratore; poi si crea un segreto client.
2. **Variabili d'ambiente sul server** (tutte e tre, altrimenti la funzione resta spenta e nulla cambia):

| Variabile | Contenuto |
|---|---|
| `TEAMS_TENANT_ID` | l'ID della directory (GUID) |
| `TEAMS_CLIENT_ID` | l'ID applicazione (client, GUID) della registrazione |
| `TEAMS_CLIENT_SECRET` | il segreto client |

   Poi si riavvia l'app. `APP_BASE_URL` deve essere l'indirizzo **https** pubblico (finisce nel pacchetto).
3. **Pacchetto Teams.** In **Amministrazione > Integrazioni > Avvisi personali in Microsoft Teams** il pulsante «Scarica l'app di Teams» dà `talentforge-teams-app.zip` (manifest, icona a colori 192x192 e icona 32x32). Nell'**interfaccia di amministrazione di Teams** (App di Teams > Gestisci app) lo si carica e, con un **criterio di configurazione app**, lo si installa per le persone (o per tutte). Senza l'installazione Graph risponde 403 e l'avviso non arriva.
4. **Prova.** «Mandami un avviso di prova» invia un avviso all'amministratore che preme il pulsante: se compare nel feed attività, tutto è a posto. Sotto si leggono gli avvisi inviati e non riusciti negli ultimi 30 giorni.

Il pacchetto ha l'`id` della registrazione come id dell'app Teams, un tipo di avviso (`planAlert`, testo `{message}`) e una **scheda personale** che apre l'app: Teams ne ha bisogno e il clic sull'avviso porta lì. La scheda (`/teams-tab`) è una pagina senza dati e senza accesso, con un solo collegamento che apre TalentForge nel browser, perché l'app non può essere mostrata dentro un frame. È **l'unica pagina che si può incorniciare**, e solo da Microsoft 365: `X-Frame-Options` manca su quel percorso e la politica `frame-ancestors` elenca `teams.microsoft.com`, `*.teams.microsoft.com`, `*.office.com`, `*.microsoft365.com` e `*.cloud.microsoft`; tutte le altre pagine restano `DENY` / `frame-ancestors 'none'`.

### Come funziona

- A chi scrivere: l'**object id di Entra** della persona (`employees.scim_external_id`, lo mette SCIM) o, se manca, la sua **email di lavoro come nome principale** (UPN).
- Token: credenziali client (`https://login.microsoftonline.com/{tenant}/oauth2/v2.0/token`, ambito `https://graph.microsoft.com/.default`), tenuto in memoria fino a un minuto prima della scadenza e condiviso tra le richieste in corso.
- Si ritenta **una volta** dopo un 401 (nuovo token) o un 429/5xx (aspettando il `Retry-After`, al massimo 5 secondi); poi l'avviso è «non riuscito». Non c'è una coda con ripetizioni: l'avviso di Teams è una copia comoda della notifica, che resta sempre nell'app e per email.
- L'esito è in `notifications.teams_status` (`sent`, `failed`, `skipped`; vuoto se la funzione era spenta). Il motivo di un fallimento è nel log (`Teams alert not sent`), in frase breve: «not allowed: the Teams app is not installed…», «this person was not found in Microsoft 365», «Microsoft refused the client credentials», mai il testo grezzo di Microsoft.
- **Chi non lo vuole**: nel profilo (Preferenze) compare «Avvisami anche in Microsoft Teams» solo se la funzione è accesa (`GET /api/teams/status`); togliendo la spunta (`employees.notify_teams`) l'esito è `skipped`.
- I limiti noti: il clic sull'avviso apre l'app Teams (e da lì il collegamento a TalentForge), non il piano preciso; su iOS e Android le app di terze parti devono essere nell'elenco consentito del tenant.
- I segreti non passano dall'interfaccia: il segreto client sta solo nell'ambiente del server e non esce mai (`GET /api/admin/teams` dice solo se la funzione è configurata).
- `TEAMS_LOGIN_URL` e `TEAMS_GRAPH_URL` sostituiscono gli indirizzi di Microsoft per i test (un Graph finto) e sono **ignorate in produzione**.

## Calendario personale per Outlook

Ogni persona può avere un **link privato al suo calendario** (un feed iCalendar, `.ics`) a cui Outlook, Google Calendar o l'app calendario del telefono si **abbonano**: le scadenze compaiono tra gli appuntamenti e si aggiornano da sole. Non servono permessi Microsoft né un'app registrata: è la persona stessa a incollare il link nel calendario.

### Cosa contiene

Eventi **di un giorno intero** (non occupano il tempo, `TRANSP:TRANSPARENT`):

| Evento | Quando c'è |
|---|---|
| «Fine piano: {titolo}» | per ogni piano della persona **non completato** con una data di fine |
| «Scadenza obiettivo: {titolo}» (la descrizione dice il piano) | per ogni obiettivo **non completato** con una data, nei piani non completati della persona |
| «1:1 con {nome}: {argomento}» | per ogni incontro 1:1 della persona (con il suo responsabile) |
| «Fine piano ({nome}): {titolo}» e «1:1 con {nome}: …» | per un **responsabile**, i piani e gli incontri dei suoi riporti diretti (non i loro obiettivi) |

Compaiono gli eventi degli ultimi 30 giorni e quelli futuri. I testi sono nella lingua della persona. Ogni evento ha un `UID` stabile (`plan-{id}-end@talentforge`, `goal-{id}@…`, `meeting-{id}@…`), quindi se una data cambia il calendario **aggiorna** l'evento invece di aggiungerne un altro, e uno che sparisce (piano completato, obiettivo eliminato) sparisce anche dal calendario. Ogni evento di un piano ha il collegamento `?plan=<id>` (con `APP_BASE_URL`). Il feed chiede di essere riletto ogni 6 ore (`REFRESH-INTERVAL`, `X-PUBLISHED-TTL`); la frequenza vera la decide l'app calendario (Outlook di solito qualche ora).

**Cosa non c'è**: note degli incontri (condivise e private), punti di forza e aree di crescita, valutazioni, commenti dei check-in, budget. Solo titoli e date.

### Il link

- Si crea in **Il mio profilo > Preferenze > Il mio calendario in Outlook** (qualsiasi ruolo, solo per sé). Il link è `https://<APP_BASE_URL>/api/calendar/cal_<43 caratteri>.ics`: 256 bit casuali, **mostrato una sola volta**. Nel database (`calendar_feeds`, migrazione `0018`) resta solo lo **SHA-256**, quindi non si può rileggere; il pulsante «Apri in Outlook» usa lo stesso indirizzo con `webcal://`.
- **Un solo link per persona.** «Crea un nuovo link» sostituisce il vecchio, che **smette di funzionare subito**; «Rimuovi il link» lo ferma. Una persona disattivata dal provider non ha più calendario (404; torna se viene riattivata); eliminare la persona elimina il link.
- Il link **è la credenziale**: l'app calendario lo legge senza sessione. Chi lo possiede legge titoli e date, quindi va trattato come una password; per questo non compare mai nell'elenco né nel registro attività (`calendar_feed.create` e `calendar_feed.revoke` senza segreto). La risposta ha `Cache-Control: no-store`, `X-Robots-Tag: noindex` e `Referrer-Policy: no-referrer`.
- Nell'interfaccia si vede se c'è un link e quando è stato letto l'ultima volta (aggiornato al massimo una volta al minuto).

### Protezioni

- Un link sbagliato, rimosso, sostituito o di una persona disattivata dà sempre la stessa risposta `404`, senza dire quale. Venti link sbagliati in un'ora dallo stesso indirizzo IP (stessa regola dell'IP delle altre protezioni: `CLIENT_IP_HEADER`, `TRUSTED_PROXY_HOPS`) bloccano quell'indirizzo per un'ora (`429`, `Retry-After`; contatore `cal-ip` in `login_throttle`).
- `APP_BASE_URL` serve a costruire il link: senza (in produzione) la creazione risponde `409 base_url_missing` e l'interfaccia lo dice.

### Come si abbona in Outlook

Outlook sul web: **Aggiungi calendario > Sottoscrivi dal Web**, si incolla il link e si dà un nome. Outlook desktop: **Aggiungi calendario > Da Internet**. Lo stesso link vale per Google Calendar («Da URL») e Apple Calendario («Nuovo abbonamento a calendario»). Gli abbonamenti sono in sola lettura: modificare un evento in Outlook non cambia il piano.
