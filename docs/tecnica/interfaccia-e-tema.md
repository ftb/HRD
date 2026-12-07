# Interfaccia, barra di navigazione e tema chiaro/scuro

Descrive lo schema dell'interfaccia (barra di navigazione, intestazione di pagina, menu del profilo), la palette e come funziona il tema scuro. Per i test: `tests/e2e/theme-shell.spec.ts`, `tests/unit/theme.test.ts` e `tests/unit/theme-css.test.ts`.

## Schema delle schermate

| Parte | File | Note |
|---|---|---|
| Barra di navigazione | `src/components/Navbar.tsx` | Uguale per tutti i ruoli. Sempre scura (grigio 800 in chiaro, quasi nero in scuro). Dal breakpoint `lg` in su le voci sono in riga; sotto compare il pulsante a tre linee che apre il pannello. |
| Menu del profilo | `src/components/shell/UserMenu.tsx` | Avatar a destra: ruolo, **Il Mio Profilo**, scelta del tema, **Cambia Account**, **Disconnetti**. Menu realizzato senza librerie: frecce, Home/End, Esc (riporta il focus sul pulsante), clic fuori e Tab lo chiudono. |
| Scelta del tema | `src/components/shell/ThemeChoice.tsx` | Sistema / Chiaro / Scuro. Nel menu del profilo (desktop) e nel pannello (telefono). |
| Intestazione di pagina | `src/components/PageHeader.tsx` | Barra bianca con titolo (h1), sottotitolo, azioni e indicatori. Solo per employee e manager. |

Voci della barra: tutti hanno **Piani di Sviluppo**; employee e manager anche **Il Mio Profilo**; HR e amministratore anche le sezioni di gestione (analitica, matrice, catalogo, rubrica, amministrazione), che stanno in una seconda riga sotto la barra perché i testi sono lunghi, e il pulsante **Nuovo Piano**. La voce corrente ha `aria-current="page"` (i test usano quello, non le classi CSS).

Non c'è l'icona delle notifiche dello schema originale: l'applicazione non ha notifiche e un pulsante senza funzione sarebbe fuorviante.

Gli `data-testid` delle voci nella riga desktop sono `nav-plans`, `nav-profile`, `nav-tab-<sezione>`; nel pannello del telefono hanno il prefisso `nav-m-` (per evitare id duplicati nella pagina).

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

Solo employee e manager (`usesThemedShell` in `src/lib/theme.ts`): barra, intestazione, elenco e dettaglio dei piani, profilo, accesso e recupero password. HR e amministratore vedono sempre il tema chiaro (con la stessa barra e la stessa palette) e non hanno la scelta del tema nel menu: anche se il cookie dice `dark`, `ThemeScope` fissa `light` in base al ruolo. Le pagine prima dell'accesso (login, password dimenticata, nuova password) seguono la scelta salvata o il dispositivo.

## Aggiungere o modificare schermate

- Nuovi colori neutri: usare `slate-*`; si adattano da soli.
- Nuovi sfondi bianchi o tinte colorate nelle schermate di employee/manager: aggiungere la variante `dark:` (vedi i punti 2 e 3 sopra).
- Un riquadro che deve restare chiaro in ogni tema: `data-theme="light"`.
- Un riquadro che deve restare scuro in ogni tema: classi `gray-*` fisse, non `slate-*`.
- Una nuova schermata per employee/manager: avvolgerla in `<ThemeScope>` e usare `Navbar` + `PageHeader`.
- Il test `tests/unit/theme-css.test.ts` controlla che i due blocchi di variabili scure (`dark` e `system`) restino identici: se se ne modifica uno va modificato anche l'altro.
