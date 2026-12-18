# Interfaccia, barra di navigazione e tema chiaro/scuro

Descrive i due schemi dell'interfaccia (barra di navigazione per employee e manager, navigazione laterale per HR e amministratore), il menu del profilo, la palette e come funziona il tema scuro. Per i test: `tests/e2e/theme-shell.spec.ts`, `tests/e2e/sidebar.spec.ts`, `tests/e2e/navigation.spec.ts`, `tests/unit/theme.test.ts` e `tests/unit/theme-css.test.ts`.

## Due schemi, in base al ruolo

`AppFrame` (`src/components/AppFrame.tsx`) sceglie la navigazione della pagina in base al ruolo (`usesSidebarShell` in `src/lib/shell.ts`). Mentre la sessione non è ancora nota mostra solo una barra scura vuota, per non far lampeggiare la navigazione sbagliata.

| Ruolo | Schema | File |
|---|---|---|
| Employee, manager | Barra scura in alto + intestazione di pagina. Tema chiaro/scuro. | `Navbar.tsx`, `PageHeader.tsx` |
| HR, amministratore | Navigazione laterale scura a sinistra + barra superiore. Tema chiaro/scuro. | `SidebarLayout.tsx` |

Il menu del profilo (`src/components/shell/UserMenu.tsx`) è lo stesso nei due schemi: ruolo, **Il Mio Profilo**, scelta del tema, **Cambia Account**, **Disconnetti**. È realizzato senza librerie: frecce, Home/End, Esc (riporta il focus sul pulsante), clic fuori e Tab lo chiudono. La scelta del tema sta in `shell/ThemeChoice.tsx`.

### Employee e manager: barra di navigazione

Sempre scura (grigio 800 in chiaro, quasi nero in scuro). A destra il menu del profilo mostra la foto con il nome e la freccia dal breakpoint `lg` (`UserMenu` con `showName` e `onDark`; test `tests/e2e/header-name.spec.ts`). Dal breakpoint `lg` in su le voci **Piani di Sviluppo** (con il numero dei piani) e **Il Mio Profilo** sono in riga; sotto compare il pulsante a tre linee che apre il pannello. Sotto la barra c'è l'intestazione di pagina (`PageHeader`): titolo (h1), sottotitolo, azioni e indicatori.

### HR e amministratore: navigazione laterale

- **Dal breakpoint `lg`**: colonna fissa a sinistra (larghezza 18 rem) con logo e nome dell'azienda, **Piani di Sviluppo** (con il numero dei piani), il gruppo **Gestione** (analitica, matrice delle competenze, catalogo, rubrica, amministrazione) senza voce per il profilo, che sta solo nel menu della barra superiore. Resta ferma mentre la pagina scorre; il contenuto sta a destra.
- **Sotto `lg`**: la colonna diventa un cassetto che si apre dal pulsante a tre linee. È un dialogo (`role="dialog"`, `aria-modal`): il focus entra nel cassetto, Tab e Maiusc+Tab restano dentro, Esc o un clic sullo sfondo lo chiudono e il focus torna al pulsante; la pagina sotto non scorre finché è aperto. Scegliere una voce lo chiude.
- **Barra superiore** bianca e fissa: a sinistra la sezione corrente, a destra **Nuovo Piano** (solo nella home) e il menu del profilo (con nome e freccia dal breakpoint `lg`).
- Le voci della sezione sono link a `/?tab=<sezione>`: nella home cambiano sezione senza ricaricare la pagina (clic normale), altrove — per esempio dal profilo — portano alla home già sulla sezione; con Ctrl/Cmd+clic si apre una nuova scheda. Valori di `tab` sconosciuti, o per ruoli senza sezioni, vengono ignorati (`parseSectionTab`, `src/lib/shell.ts`).
- La navigazione laterale è scura in ogni caso: usa solo grigi fissi (`gray-*`) e bianco, mai la scala `slate-*` che nel tema scuro si inverte. Non si stampa.

### Logo

I file sono in `public/`: `logo.png` (completo, scritta blu scuro, per sfondi chiari), `logo-dark.png` (stesso logo con la scritta bianca, per sfondi scuri) e `logo-mark.png` (solo il simbolo). Sono tutti trasparenti, quindi non c'è uno sfondo blu da far combaciare con quello dell'app. Barre, navigazione laterale e intestazione dell'accesso mostrano il simbolo (`BrandMark` in `shell/BrandMark.tsx`); la scheda di accesso mostra il logo completo con `BrandLogo`, che sceglie la versione giusta in base al tema. Il nome dell'azienda accanto al simbolo resta testo (impostazione **Nome azienda**). L'icona della scheda del browser è `src/app/icon.png` (e `apple-icon.png` per iOS). Per cambiare il logo basta sostituire questi file mantenendo i nomi; `logo-mark.png` e le icone sono quadrati.

Non c'è l'icona delle notifiche né il campo di ricerca dello schema originale: l'applicazione non ha notifiche né una ricerca globale (la ricerca dei piani sta nella pagina dei piani) e comandi senza funzione sarebbero fuorvianti.

### Identificatori per i test

La voce corrente ha `aria-current="page"` (i test usano quello, non le classi CSS). `data-testid`: `nav-plans`, `nav-tab-<sezione>`, `nav-brand`; nel pannello o cassetto del telefono hanno il prefisso `nav-m-` (per evitare id duplicati). Inoltre `app-navbar` (barra di employee/manager), `app-sidebar`, `app-topbar`, `current-section`, `nav-new-plan`, `nav-mobile-toggle`, `nav-mobile-panel`, `nav-mobile-close`.

## Palette (`src/app/globals.css`)

Tailwind 4 non ha file di configurazione: il tema sta nel blocco `@theme` di `globals.css`.

- La scala `slate-*`, già usata ovunque nelle schermate, è stata riallineata ai grigi dello schema (gray-50 … gray-950). Così ogni schermata prende la nuova palette senza cambiare le sue classi.
- Colori con nome per la struttura: `shell` (barra), `shell-active` (voce corrente), `shell-ink` (testo delle voci), `canvas` (sfondo pagina), `panel` (card e intestazione), `accent` (anello di focus, indaco 500).
- Contrasto: nel tema scuro nessun testo delle schermate di employee e manager scende sotto 4,5:1 (4,5:1 per il testo normale, 3:1 per quello grande); per questo `slate-400` è `#8a919e` nello scuro. Nel tema chiaro i testi secondari `slate-400` restano come prima (circa 2,5:1): sono metadati di contorno, ma è un punto da migliorare.
- Accento: indaco. I pulsanti con testo bianco usano indaco 600 (rapporto di contrasto 6,3:1; l'indaco 500 si ferma a 4,47:1).

## Tema scuro

Il tema è un attributo `data-theme` su un contenitore (`src/components/ThemeScope.tsx`), non la classe `dark` sulla pagina:

| `data-theme` | Effetto |
|---|---|
| `light` | Sempre chiaro. |
| `dark` | Sempre scuro. |
| `system` | Segue il dispositivo (`prefers-color-scheme`). È il valore di partenza di tutti. |

Come funziona:

1. Dentro un contenitore scuro, `globals.css` ridefinisce le variabili `--color-slate-*`, `--color-canvas`, `--color-panel`, ecc. (la scala dei neutri si inverte). Tutte le classi `text-slate-900`, `bg-slate-50`, `border-slate-200`… cambiano da sole.
2. Per colori che non si invertono da soli (bianco, famiglie colorate come indaco, smeraldo, rosa, ambra, viola, blu) si scrive la variante `dark:` (es. `bg-white dark:bg-gray-800`, `bg-indigo-50 dark:bg-indigo-500/10`). La variante `dark:` è definita con `@custom-variant dark` sullo stesso attributo.
3. Le superfici che devono restare scure in entrambi i temi (barra, toast, sfondi dei modali, intestazioni con sfumatura) usano `gray-*` e non `slate-*`, che nel tema scuro si invertirebbe.
4. Un contenitore `data-theme="light"` dentro uno scuro è un'**isola chiara**: riporta i valori chiari delle variabili e disattiva le varianti `dark:`. È usata per l'anteprima del CV, che resta un foglio bianco.
5. Tutte le regole scure sono dentro `@media screen`: **la stampa è sempre chiara**.

Perché un attributo e non un piccolo script nell'`<head>`: la Content-Security-Policy usa un nonce diverso a ogni richiesta, e con `data-theme` scritto dal server non c'è nessun lampo di tema sbagliato né differenza tra server e browser (hydration).

### Dove viene ricordata la scelta

Nel cookie `hrd_theme` (`system`, `light` o `dark`; un anno; `SameSite=Lax`; `Secure` se si usa https). Non è `HttpOnly` perché lo scrive il browser quando si sceglie; è solo una preferenza di aspetto, non un dato di sicurezza. Il server lo legge in `src/app/layout.tsx` e lo passa a `AppProvider` (`initialTheme`). La scelta vale per il browser, non per la persona: cambiando dispositivo si riparte da "Sistema". Valori sconosciuti diventano `system`.

### Chi vede il tema scuro

Tutti i ruoli, con la stessa scelta (Sistema, Chiaro, Scuro) nel menu del profilo: barra o navigazione laterale, piani, analitica, matrice delle competenze, catalogo corsi, rubrica, amministrazione, registro attività, profilo, finestre di creazione e modifica, accesso e recupero password. Il ruolo non cambia il tema: `ThemeScope` usa sempre la scelta salvata nel cookie. Fanno eccezione le anteprime del CV, che restano un foglio bianco (`data-theme="light"`).

## Elenchi a schede o a tabella

`src/components/ViewModeToggle.tsx` offre il selettore (icone `LayoutGrid` e `List`, `aria-pressed`) e l'hook `useViewMode(chiave)`, che ricorda la scelta in `localStorage` (`talentforge_view_<chiave>`; se la memoria non c'è o rifiuta, la scelta vale solo per la visita). Lo usano la matrice delle competenze (`competencies`), il catalogo corsi (`courses`) e la rubrica (`directory`): ognuno mostra, secondo la scelta, la griglia di schede di prima o una tabella con le stesse azioni (stessi `data-testid` dei pulsanti: `cv-<id>`, `reset-password-<id>`, `sessions-<id>`, `course-assign`). Identificatori: `<elenco>-view-grid` e `<elenco>-view-table` per i pulsanti, `<elenco>-table` per la tabella, `*-row-<id>` per le righe. Le intestazioni (`tbl*`) sono tradotte nelle cinque lingue.

## Aggiungere o modificare schermate

- Nuovi colori neutri: usare `slate-*`; si adattano da soli.
- Nuovi sfondi bianchi o tinte colorate nelle schermate: aggiungere la variante `dark:` (vedi i punti 2 e 3 sopra).
- Un riquadro che deve restare chiaro in ogni tema: `data-theme="light"`.
- Un riquadro che deve restare scuro in ogni tema: classi `gray-*` fisse, non `slate-*`.
- Una nuova schermata per gli utenti con ruolo: avvolgerla in `<ThemeScope>` e in `<AppFrame currentTab=…>` (sceglie da solo barra o navigazione laterale); per employee/manager aggiungere `PageHeader`.
- Una nuova sezione per HR/amministratore: aggiungerla a `SECTION_TABS` in `src/lib/shell.ts`, alle icone e alle etichette di `SidebarLayout.tsx` e alla home.
- Il test `tests/unit/theme-css.test.ts` controlla che i due blocchi di variabili scure (`dark` e `system`) restino identici: se se ne modifica uno va modificato anche l'altro.
