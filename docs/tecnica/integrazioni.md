# Integrazioni

Come l'applicazione si collega ad altri sistemi. Le integrazioni si gestiscono in **Amministrazione > Integrazioni**, sezione riservata agli amministratori.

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
