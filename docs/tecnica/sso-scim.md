# Accesso con Microsoft (SSO) e creazione account (SCIM)

Le persone accedono con il loro account aziendale **Microsoft Entra ID** (OpenID Connect), e Entra **crea, aggiorna e disattiva** gli account nell'app (SCIM 2.0). Le due parti sono indipendenti: si può usare solo l'accesso (gli account li crea l'HR) o anche il provisioning.

## Come funziona

**Accesso (OIDC, flusso "authorization code" con PKCE).** Il pulsante "Accedi con Microsoft" porta a `GET /api/auth/sso/login`, che manda il browser a Entra. Al ritorno (`GET /api/auth/sso/callback`) l'app scambia il codice con il token d'identità e lo **verifica**: firma (chiavi pubblicate da Entra, solo RS256), emittente, destinatario (il client id), scadenza, `nonce` e, con `OIDC_TENANT_ID`, il tenant (`tid`). Stato, nonce e verificatore PKCE viaggiano in un cookie firmato di 10 minuti (`hrd_sso`, `HttpOnly`): nulla è salvato sul server, quindi qualunque istanza può chiudere un accesso iniziato da un'altra. Poi si apre una normale sessione dell'app (stessa tabella `sessions`, stesso cookie, stessa revoca immediata).

**Chi è la persona.** L'identità è l'**object id** di Entra (`oid`), non l'email: il `sub` di Entra cambia da applicazione ad applicazione e l'email può cambiare. L'app cerca, in quest'ordine:

1. un'identità già collegata (tabella `sso_identities`: emittente + id);
2. un account creato da SCIM, il cui `externalId` è quell'id;
3. l'account con la **stessa email** (`SSO_LINK_BY_EMAIL`, acceso di default): il collegamento viene memorizzato, dalla volta dopo vale l'id anche se l'email cambia;
4. un account nuovo, solo con `SSO_AUTO_PROVISION=true` (spento di default).

Altrimenti l'accesso è rifiutato e la persona torna alla pagina di login con un messaggio. Un indirizzo che Entra segnala come non verificato (`email_verified: false`) non si usa mai per collegare o creare. Se un account ha già un'identità per quell'emittente, un'altra persona con la stessa email **non** può prenderne il posto (`identity_conflict`).

**Password temporanee.** Al primo accesso con Microsoft di un account che aveva una password temporanea (data dall'HR), quella password viene sostituita da una casuale e l'obbligo di cambio cade: non resta valida una password nota all'HR accanto all'identità aziendale.

**Provisioning (SCIM 2.0).** Entra chiama `/api/scim/v2/Users` con un token. Cosa decide Entra e cosa no:

| Decide Entra | Non decide Entra |
|---|---|
| chi ha un account, nome, email (`userName`), titolo, telefono, lingua, reparto (per nome o codice), manager (id SCIM = id dipendente), attivo/disattivo | **il ruolo**: ogni account creato è `employee`; administrator, hr_development, hr e manager li assegna l'amministratore nell'app (Rubrica del Personale → "Cambia ruolo"). Un attributo `role`/`roles` nella richiesta viene ignorato |

- **Disattivare non cancella.** `active=false` e `DELETE` disattivano l'account: nessun accesso, tutte le sessioni chiuse subito, ma piani, review e storico restano (le cancellazioni a cascata del database li perderebbero). Riattivare con `active=true`. In elenco il dipendente ha `deactivatedAt`.
- **Un account esistente si adotta**, non si duplica: Entra cerca per `userName`, trova l'account creato dall'HR e gli aggiunge l'`externalId`. Una creazione con email già presente risponde 409 `uniqueness`.
- Gli attributi che l'app non conserva (indirizzi, gruppi...) sono accettati e ignorati, come Entra si aspetta.
- Ogni azione è nel registro attività (`scim.user.create|update|deactivate|reactivate`, attore "SCIM (identity provider)", solo i nomi dei campi, non i valori).
- Gruppi (`/Groups`) non sono implementati: nell'app Entra disattivare la sincronizzazione dei gruppi.

## Modalità di accesso (`AUTH_MODE`)

| Valore | Effetto |
|---|---|
| `password` (default) | Solo email e password. SSO spento. Il comportamento di prima. |
| `both` | Pulsante Microsoft **e** password. Utile per la migrazione. |
| `sso` | Solo Microsoft. Le password smettono di funzionare (accesso, "password dimenticata", reset dell'HR, password iniziale alla creazione), **tranne** per gli indirizzi in `SSO_LOCAL_ADMIN_EMAILS`. **Consigliata in produzione.** |

Gli **amministratori locali** (`SSO_LOCAL_ADMIN_EMAILS`, uno o due account administrator) sono la via d'emergenza se Entra non è raggiungibile o la configurazione è sbagliata. Nella pagina di login compare il link "Accesso amministratore locale". Tenerne almeno uno, con una password lunga e conservata a parte; l'app scrive un avviso all'avvio se manca. Il blocco per account e per IP vale anche per loro.

In modalità `sso` la richiesta di accesso con password risponde `403 { code: "SSO_REQUIRED" }` per **qualunque** indirizzo (esistente o no), così non rivela chi ha un account.

## Configurazione in Entra ID

**1. Registrare l'applicazione** (Entra admin center → Identità → Applicazioni → Registrazioni app → Nuova registrazione)
- Tipo di account: *solo questa directory organizzativa* (single tenant).
- URI di reindirizzamento, tipo *Web*: `https://hr.azienda.it/api/auth/sso/callback` (`APP_BASE_URL` + `/api/auth/sso/callback`).
- Copiare **ID applicazione (client)** → `OIDC_CLIENT_ID` e **ID directory (tenant)** → `OIDC_TENANT_ID`.
- *Certificati e segreti* → nuovo segreto client → `OIDC_CLIENT_SECRET`. Ha una scadenza (massimo 24 mesi): segnarla in calendario; si cambia mettendo il nuovo valore e riavviando.
- *Configurazione token* → aggiungere la dichiarazione facoltativa `email` al token d'identità (senza, l'app usa `preferred_username`, che di solito è l'email aziendale).
- Non servono permessi API oltre a `openid profile email` (Microsoft Graph → User.Read, già presente).

**2. Limitare chi può accedere** (Applicazioni aziendali → l'app → Proprietà → *Assegnazione richiesta* = Sì, poi Utenti e gruppi). Così solo chi è assegnato può autenticarsi, e con il provisioning solo chi è assegnato viene creato nell'app.

**3. Provisioning** (stessa applicazione aziendale → Provisioning → Nuova configurazione):
- Modalità: *Automatica*. URL tenant: `https://hr.azienda.it/api/scim/v2`. Token segreto: il valore di `SCIM_TOKEN` (32+ caratteri casuali, per esempio `openssl rand -base64 48`). *Test connessione*.
- Mappature attributi utente (lasciare solo queste):

| Attributo Entra | Attributo SCIM | Note |
|---|---|---|
| `userPrincipalName` o `mail` | `userName` | l'email; abbinamento sul valore |
| `objectId` | `externalId` | **obbligatoria**: è l'identità con cui la persona accede |
| `displayName` | `displayName` | |
| `givenName` / `surname` | `name.givenName` / `name.familyName` | |
| `jobTitle` | `title` | |
| `telephoneNumber` | `phoneNumbers[type eq "work"].value` | |
| `preferredLanguage` | `preferredLanguage` | si usano le prime 2 lettere (it, en, es, fr, de); una lingua non selezionabile è ignorata |
| `department` | `urn:ietf:params:scim:schemas:extension:enterprise:2.0:User:department` | deve coincidere con nome o codice di un reparto già esistente nell'app; altrimenti è ignorato |
| `manager` | `urn:ietf:params:scim:schemas:extension:enterprise:2.0:User:manager` | il manager deve essere già provisionato; altrimenti la riga si completa al ciclo dopo |
| `Switch([IsSoftDeleted], , "False", "True", "True", "False")` | `active` | predefinita |

- Mappature gruppi: **disattivare** (non implementato).
- Ambito: *Sincronizza solo utenti e gruppi assegnati*. Stato: *Attivo*. Il primo ciclo è completo; poi circa ogni 40 minuti. Una persona tolta dall'assegnazione viene **disattivata** nell'app (mai cancellata).

**4. Variabili sull'app** (tutte le istanze, vedere [installazione-configurazione.md](installazione-configurazione.md)):

```
AUTH_MODE=sso
OIDC_TENANT_ID=...            # ID directory
OIDC_CLIENT_ID=...
OIDC_CLIENT_SECRET=...
APP_BASE_URL=https://hr.azienda.it
SSO_LOCAL_ADMIN_EMAILS=admin@azienda.it
SCIM_TOKEN=...                # per il provisioning
```

Verifica: con `AUTH_MODE=both` provare prima l'accesso di una persona già presente; poi passare a `sso`. Per il provisioning, in Entra "Provisioning su richiesta" di un utente di prova.

## Altri provider OIDC

Con `OIDC_ISSUER` (https) al posto di `OIDC_TENANT_ID` l'app funziona con un provider OIDC che pubblica `/.well-known/openid-configuration` e firma RS256. Si usa `sub` come identità se manca `oid`. Senza un tenant da verificare, **impostare `SSO_ALLOWED_DOMAINS`** (o `SSO_LINK_BY_EMAIL=false`): altrimenti chiunque abbia un account su quel provider con l'email giusta potrebbe essere collegato a un account esistente. L'app lo segnala all'avvio. Il provisioning SCIM è pensato per Entra; altri provider che parlano SCIM 2.0 con `userName`/`externalId` dovrebbero funzionare, ma non sono provati.

## Operazioni

- **Rotazione del token SCIM**: mettere il nuovo valore in `SCIM_TOKEN` e il vecchio in `SCIM_TOKEN_PREVIOUS`, aggiornare il token in Entra, poi togliere il vecchio. Dopo 10 token sbagliati dallo stesso IP, quell'IP è bloccato per un'ora (anche con il token giusto) e il blocco è nel registro (`scim.ip_blocked`). Senza `SCIM_TOKEN` gli endpoint SCIM rispondono 404.
- **Segreto client scaduto**: gli accessi falliscono con `sso_failed` e il motivo è nel log del server (`SSO callback failed`). Gli amministratori locali restano utilizzabili.
- **Chiavi di firma**: Entra le ruota; l'app le rilegge quando vede un `kid` nuovo (la cache del documento di scoperta dura 1 ora).
- **Utente che cambia email in Entra**: l'accesso continua a funzionare (vale l'id) e SCIM aggiorna l'email dell'account.
- **Persona senza `externalId`** (account creato prima di SCIM): al primo accesso viene collegata per email; Entra, al ciclo successivo, la trova per `userName` e le aggiunge l'`externalId`.

## Pagina di stato

In **Amministrazione** → **"Accesso e sincronizzazione"** (solo amministratori, sola lettura) si vede: la modalità (`AUTH_MODE`) e le impostazioni dell'accesso con Microsoft (provider, tenant, indirizzo di reindirizzamento da registrare, abbinamento per email, domini, quanti amministratori locali, ultimo accesso e persone entrate negli ultimi 7 giorni); lo stato di SCIM (spento, in attesa della prima chiamata, attivo, **fermo** se Entra non chiama da più di 24 ore; URL del tenant da inserire in Entra; quanti token sono accettati e se è in corso una rotazione; ultima chiamata e ultima modifica); le modifiche fatte da Entra negli ultimi 7 e 30 giorni (account creati, aggiornati, disattivati, riattivati, chiamate bloccate); le persone (attive, disattivate, collegate da Entra, entrate con Microsoft, **non collegate**); gli ultimi 15 eventi di provisioning; e un elenco **"Da controllare"** (accesso Microsoft scelto ma incompleto, solo Microsoft senza amministratore locale, SCIM mai chiamato o fermo, persone non collegate, issuer senza tenant né domini, `SCIM_TOKEN` troppo corto, `AUTH_MODE` non valido).

I dati vengono dalla configurazione del server, dalle tabelle delle persone e delle identità di accesso e dal registro attività: la pagina non legge né mostra segreti o token (solo quanti sono). L'ultima chiamata di Entra è salvata nell'impostazione `scim_last_contact`, riscritta al massimo una volta al minuto con un solo comando che non scrive se il valore è già recente. Le chiamate fallite per token sbagliato non entrano nel registro una per una: se ne vede il blocco dell'indirizzo (`scim.ip_blocked`). `GET /api/admin/sso-status` restituisce gli stessi dati in JSON.

## Limiti noti

- **Logout**: di default si esce solo dall'app (la sessione Entra resta). Con `OIDC_LOGOUT_AT_IDP=true` si esce anche da Entra. Non c'è il *back-channel logout*: una persona disattivata perde l'app subito (SCIM chiude le sessioni), ma una sessione che Entra chiude per altri motivi vale nell'app fino alla scadenza (8 ore).
- **Gruppi e ruoli da Entra**: non implementati. I ruoli si assegnano nell'app.
- **Cancellazione definitiva** di un account: non avviene da SCIM; si fa nell'app.
- **Una sola identità per persona e per emittente.**
- Il test con un provider vero (Entra) non è automatico: i test usano un provider finto (vedere [test-e-manutenzione.md](test-e-manutenzione.md)). Va provato su un tenant di prova prima del rilascio.
