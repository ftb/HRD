# Architettura

## Cos'è

HRD (nome mostrato: TalentForge) è un portale web per i **piani di sviluppo delle persone** in azienda. Ogni dipendente ha un piano con obiettivi organizzati secondo il modello **70-20-10** (70% esperienza sul lavoro, 20% apprendimento sociale e mentoring, 10% formazione formale). Il piano si segue nel tempo con avanzamento degli obiettivi, firme di dipendente e manager, e check-in periodici (review). HR e amministratori dispongono inoltre di analisi, matrice delle competenze, catalogo corsi, rubrica del personale e tabelle di riferimento.

## Stack

| Livello | Tecnologia |
|---|---|
| Framework | Next.js 16 (App Router), React 19, TypeScript |
| Interfaccia | Tailwind CSS 4, icone `lucide-react` |
| Database | MariaDB 10.11+ |
| Accesso ai dati | Drizzle ORM 0.45 con driver `mysql2` (pool di connessioni) |
| Autenticazione | Cookie di sessione firmato HMAC (`hrd_session`), password con scrypt |
| Test | Vitest (unit e API), Playwright (browser) |

Non c'è un server separato: le API sono i *route handler* di Next.js sotto `src/app/api` e girano nello stesso processo che serve le pagine.

## Struttura del codice

```
src/
  app/
    page.tsx              Pagina principale (elenco piani e sezioni HR)
    login/page.tsx        Accesso
    profile/page.tsx      Profilo personale (CV, dati, lingua, password)
    layout.tsx            Layout radice (pagine generate a ogni richiesta, per il nonce della CSP)
    globals.css           Stili globali e regola del cursore
    api/                  Endpoint REST (vedi api.md)
  proxy.ts                Prima di ogni richiesta: CSP con nonce (pagine), rifiuto scritture da altri siti e no-store (API)
  instrumentation.ts      All'avvio del server: avvia archiviazione del registro, pulizia oraria e consegna dei webhook
  components/             Navbar, SidebarLayout, AppFrame, PlanCard, PlanDetailModal, CreatePlanModal,
                          AnalyticsView, CompetencyMatrixView, CourseCatalogView,
                          EmployeeDirectoryView, AdministrationView, EmployeePicker (ricerca di una persona
                          in un organico grande), useDialogFocus (focus, Tab ed Esc di una finestra di dialogo)
    components/plan-detail/  Le schede di PlanDetailModal: GoalsTab (azioni e modulo; stato e azioni in
                          useGoalsTab, tenuti nella finestra perché una bozza sopravviva al cambio di scheda),
                          CompetenciesTab, ReviewsTab, VisionTab; la finestra tiene testata, firme, stato e OKR
    components/admin/     Le sezioni di Amministrazione: AdminBlueprints, AdminTargets, AdminCompetencies,
                          AdminDepartments, AdminCourses (tabella, modulo e salvataggio di un catalogo) e
                          AdminSettingsSection (impostazioni di sistema); AdministrationView le collega e
                          ricarica le tabelle quando una sezione salva (`onChanged`)
  context/AppContext.tsx  Utente, ruolo, lingua, nome azienda, traduzioni
  db/
    schema.ts             Definizione delle tabelle (Drizzle, mysql-core)
    index.ts              Pool mysql2 e istanza `db`
    connection-options.mjs  URL, TLS e dimensione del pool (condivisi con gli script in scripts/)
    helpers.ts            insertReturning / updateReturning
  lib/
    auth-check.ts         requireSession, requirePrivileged, isAuthorizedAdminOrHr
    session.ts            Cookie firmato: creazione, lettura, scadenza, rotazione del segreto
    sessions.ts           Sessioni sul server: creare, elencare, revocare
    password.ts           Hash scrypt, verifica, migrazione password in chiaro
    plan-permissions.ts   Matrice dei permessi sui piani (fonte unica)
    employee-fields.ts    Relazione manager/dipendente (solo manager_id), campi sensibili, regole sulle password altrui
    login-throttle.ts     Blocco dopo 3 accessi falliti (1 ora)
    audit.ts              Registro delle attività
    audit-retention.ts    Archiviazione su file delle voci oltre 3 mesi e pianificazione giornaliera
    maintenance.ts        Pulizia oraria di sessioni, link di reimpostazione e contatori di login scaduti
    csrf.ts               Rifiuto delle scritture API che vengono da un altro sito
    seed-data.ts          Dati demo e lock contro seed concorrenti
    i18n.ts               Traduzioni it, en, es, fr, de (ogni testo dell'interfaccia è una chiave: vedere value-labels.ts per le categorie e i livelli salvati in inglese)
    demo.ts               Interruttore della modalità demo (visibile al browser)
    demo-server.ts        Password demo, solo lato server (servita da /api/demo)
  types/index.ts          Tipi condivisi (RoleType, DevelopmentPlan, PlanPermissions, ...)
tests/                    unit/, api/, e2e/
```

## Flusso di una richiesta

1. Il browser invia la richiesta con il cookie `hrd_session`.
2. L'endpoint chiama `requireSession` (o `requirePrivileged`). La funzione verifica firma e scadenza del cookie, controlla che la **sessione esista ancora** nella tabella `sessions` (se è stata revocata: 401 e cookie eliminato) e poi **rilegge l'utente e il ruolo dal database**. Un utente cancellato riceve 401; un ruolo modificato ha effetto subito.
3. Per i piani, `planPermissions` calcola cosa l'utente può fare su quel piano (vedere [sicurezza-permessi.md](sicurezza-permessi.md)).
4. L'endpoint applica le regole campo per campo e risponde 403 se qualcosa non è consentito.
5. Le risposte sui piani includono l'oggetto `permissions`, che la UI usa per mostrare o disabilitare i pulsanti.

## Scelte di progetto

- **Il server decide, la UI si adegua.** Nessuna regola di accesso dipende dal browser. Il ruolo mostrato nella UI viene dalla sessione, non da un selettore.
- **Una sola fonte per i permessi sui piani**: `src/lib/plan-permissions.ts`. API e UI la usano entrambe, quindi non possono divergere.
- **Il cookie prova solo l'identità, e vale finché la sessione esiste sul server.** Contiene `uid`, `role`, `sid` e `exp` firmati, ma il ruolo effettivo è sempre quello nel database e la sessione si può revocare in qualunque momento.
- **Niente `RETURNING`.** MariaDB non lo supporta in Drizzle: gli helper in `src/db/helpers.ts` scrivono e poi rileggono la riga per id.
- **Orari in UTC.** Il pool imposta `time_zone = '+00:00'` su ogni connessione e `timezone: "Z"` nel driver, così i `TIMESTAMP` sono identici su qualsiasi server.
- **Seed protetto da lock.** `GET_LOCK('hrd_seed')` impedisce due seed contemporanei (il secondo riceve 409).
- **Dati strutturati come JSON in colonne `text`.** Esperienze, istruzione, certificazioni, competenze e lingue parlate di un dipendente e gli obiettivi dei modelli di carriera sono stringhe JSON.
