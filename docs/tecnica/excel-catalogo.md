# Excel: esportazione e importazione dei cataloghi

Il catalogo delle competenze e quello dei corsi di formazione si esportano e si importano come file Excel (`.xlsx`). Funzione riservata ad **administrator** e **hr**.

## Dove sta il codice

| File | Cosa fa |
|---|---|
| `src/lib/catalog-excel.ts` | Colonne, etichette nelle cinque lingue, lettura e convalida delle righe, piano di importazione, costruzione del file. Funzioni pure, senza database. |
| `src/lib/xlsx-writer.ts` | Scrive il file `.xlsx` (`fflate` per lo zip): riga dei titoli formattata e bloccata, filtro, larghezze, menu a tendina. Testo sempre come stringa, mai come formula. |
| `src/lib/xlsx-reader.ts` | Legge il primo foglio con `read-excel-file`; rifiuta ciò che non è un `.xlsx` e gli archivi che si espanderebbero oltre 40 MB. |
| `src/lib/catalog-routes.ts` | Logica comune delle rotte `export` e `import`. |
| `src/app/api/{competencies,courses}/{export,import}/route.ts` | Le quattro rotte (una riga ciascuna). |
| `src/components/ExcelCatalogActions.tsx` | Pulsanti e finestra di importazione (anteprima, errori, conferma). |

Le librerie sono scelte anche perché `npm audit` resti a zero: `exceljs` e `write-excel-file` portano dipendenze con avvisi.

## Colonne

**Competenze**: Nome\*, Categoria\*, Descrizione\*, Indicatori di livello (1-5).
**Corsi**: Titolo\*, Ente erogatore\*, Categoria, Tipo di apprendimento (70-20-10), Durata (ore), Costo, Livello, Competenze coperte, Certificazione, Link, Descrizione. (\* obbligatorie)

**Colonne di stato (solo esportazione)**: dopo quelle sopra, `Attivo` (Sì/No), `Valido dal`, `Valido fino al` (testo `AAAA-MM-GG`, vuoto se non c'è) e `Stato` (In uso, Non attivo, Programmato, Scaduto, nella lingua del file e calcolato sul giorno UTC dell'esportazione con `catalogStatus` di `src/lib/catalog-validity.ts`). Non sono campi di importazione: non stanno in `SPECS`, quindi l'importazione le tratta come colonne sconosciute e le ignora (un file esportato si reimporta senza modifiche), e interruttore e date si cambiano in Amministrazione. Il modello vuoto (`?template=1`) non le ha. La funzione `buildCatalogWorkbook(kind, locale, rows, withStatus)` le scrive solo con `withStatus`; il foglio di istruzioni ne dà la spiegazione.

I titoli si riconoscono in italiano, inglese, spagnolo, francese e tedesco, senza badare a maiuscole, accenti e punteggiatura, in qualsiasi ordine; le colonne sconosciute sono ignorate. L'esportazione usa la lingua passata in `?lang=`: livello (`Beginner`/`Intermediate`/`Advanced`), tipo di apprendimento (`formal_10`/`social_20`/`experiential_70`) e Sì/No hanno le etichette di quella lingua, ma l'importazione accetta anche i codici e le etichette delle altre lingue. Nel database restano i valori di sempre.

## Regole

- **Riconoscimento**: competenza per `name`; corso per `title` + `provider`. Il confronto ignora maiuscole e spazi ripetuti. Due elementi uguali nel file sono un errore (`duplicate_in_file`); più elementi del catalogo con la stessa chiave sono `ambiguous_match`.
- **Nuovo** → creato; **esistente** → aggiornato solo nei campi che cambiano (i campi chiave non cambiano mai); **uguale** → invariato. **Nulla viene eliminato.**
- **Colonna assente** → campo intatto. **Cella vuota**: nei campi di testo libero (descrizione dei corsi, indicatori, competenze coperte, link) cancella il valore; nei campi obbligatori è un errore; nei numeri, nelle scelte e nella certificazione mantiene il valore attuale, e un elemento nuovo riceve il predefinito (categoria `Leadership`, tipo `formal_10`, ore 0, costo 0, livello `Intermediate`, certificazione sì).
- **Numeri**: interi non negativi (i decimali sono arrotondati; la virgola decimale è accettata). **Link**: solo `http://` o `https://` (un `javascript:` è rifiutato). Lunghezze massime: 300 per nome/titolo/ente, 100 per categoria, 2000 per il link, 5000 per i testi lunghi.
- **Limiti**: 2 MB, 2000 righe di dati; si legge il primo foglio.
- **Tutto o niente**: l'applicazione avviene in una transazione e ripete il confronto sui dati di quel momento; con un solo errore non cambia nulla (422). L'anteprima (senza `apply=1`) non scrive mai.

## Errori

Ogni errore ha la riga del foglio (la prima riga è quella dei titoli), la colonna come è scritta nel file, un `code` e un `detail`: `required`, `invalid_number`, `invalid_option`, `invalid_url`, `too_long` (`detail` = massimo), `duplicate_in_file` (`detail` = prima riga), `ambiguous_match` (`detail` = quanti), `missing_column`, `no_rows`, `too_many_rows`. L'interfaccia li traduce nelle cinque lingue.

## Sicurezza

- Solo A e HR (401 senza sessione, 403 per gli altri), anche per l'esportazione.
- Il file è dati non fidati: si controlla la firma dello zip, la dimensione dichiarata dopo la decompressione, la dimensione del file e il numero di righe. Un testo che inizia con `=`, `+`, `-` o `@` resta testo, sia in scrittura sia in lettura, e non diventa mai una formula.
- Il registro attività riceve `competency.export|import` e `course.export|import` con i conteggi (non il contenuto).

## Test

`tests/unit/catalog-excel.test.ts` (lettura, convalida, piano, andata e ritorno nelle cinque lingue), `tests/api/catalog-excel.test.ts` (permessi, esportazione, anteprima e applicazione, tutto o niente, limiti) e `tests/e2e/excel-catalogo.spec.ts` (interfaccia: download, anteprima, errori, conferma). I file sono stati provati anche aperti e risalvati con LibreOffice e creati con openpyxl.
