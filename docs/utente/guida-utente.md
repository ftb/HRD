# Guida utente

Questa guida spiega come usare TalentForge, il portale dei **piani di sviluppo** delle risorse umane. Le voci tra virgolette corrispondono ai nomi che si vedono a schermo con la lingua italiana.

> Bozza iniziale scritta a partire dal funzionamento dell'applicazione, senza schermate. Da rivedere insieme agli utenti.

## Cosa fa il portale

Ogni dipendente ha un **piano di sviluppo**: obiettivi di crescita organizzati con il modello **70-20-10**.

- **70% esperienziale**: imparare facendo, con progetti e responsabilità sul lavoro.
- **20% sociale**: mentoring, coaching, confronto con i colleghi.
- **10% formale**: corsi e certificazioni.

Il piano ha un ruolo obiettivo, un budget di formazione, un mentore, una visione di carriera, un elenco di obiettivi, i check-in di verifica e due firme (dipendente e manager).

## Chi può fare cosa

| Ruolo | Cosa vede | Cosa può fare |
|---|---|---|
| **Dipendente** | Solo il proprio piano | Aggiornare l'avanzamento degli obiettivi e apporre la propria firma |
| **Manager** | Il proprio piano e quelli dei propri dipendenti (il legame è quello impostato da HR come "Manager Diretto") | Sul proprio piano come un dipendente; sui piani dei dipendenti: avanzamento, firma manager, stato del piano, check-in |
| **HR** | Tutti i piani e le sezioni di analisi (non **Amministrazione**) | Creare e modificare piani, obiettivi, budget, firme, anagrafiche; importare ed esportare i cataloghi |
| **HR Development** | Come HR, più la sezione **Amministrazione** limitata ai cataloghi | Come HR; inoltre modifica **Modelli di Carriera**, **Ruoli Obiettivo & Benchmark**, **Matrice Competenze**, **Dipartimenti & Budget** e **Catalogo Formazione**. Non ha impostazioni, accesso e sincronizzazione, registro attività né la scelta dei ruoli |
| **Amministratore** | Come HR, più tutta **Amministrazione** | Come HR; inoltre impostazioni, cataloghi, accesso e sincronizzazione, registro attività, **assegnazione dei ruoli** e ricarica dei dati demo |

**Assegnare un ruolo.** Solo l'amministratore: nella **Rubrica del Personale** il pulsante **"Cambia ruolo"** (icona a persona con ingranaggio) di ogni persona apre la scelta tra Amministratore, HR Development, HR, Manager e Dipendente. Vale subito, anche per chi è già collegato, e finisce nel registro attività. Il proprio ruolo non si cambia, così resta sempre almeno un amministratore. Le persone create da Entra (SCIM) nascono come Dipendente: il ruolo si assegna qui.

I pulsanti che non puoi usare non compaiono oppure sono disattivati. Se un'operazione non è consentita, anche il server la rifiuta.

## Accedere

1. Apri l'indirizzo del portale. Compare la pagina **"Accedi a TalentForge"**.
2. Inserisci **Email Aziendale** e **Password**, poi **"Accedi al Portale"**.
3. Dopo 8 ore la sessione scade e viene richiesto un nuovo accesso.

**Attenzione ai tentativi.** Dopo **3 tentativi con password sbagliata** l'account viene bloccato per **1 ora**: durante il blocco il portale rifiuta anche la password giusta e mostra un messaggio con il tempo di attesa. Per entrare subito usa **"Password dimenticata?"** (vedi sotto): il blocco cade quando scegli una nuova password. In alternativa chiedi a HR o all'amministratore di reimpostarla.

Lo stesso limite vale per chi sbaglia molte volte da uno stesso computer o rete (20 errori in tutto): in quel caso l'accesso da quella postazione è sospeso per 1 ora, anche con la password giusta.

### Password dimenticata

1. Nella pagina di accesso clicca **"Password dimenticata?"**.
2. Inserisci la tua email aziendale e conferma. Il portale risponde sempre allo stesso modo, anche se l'indirizzo non ha un account.
3. Se l'account esiste, ricevi un'email con un link, **valido 1 ora e utilizzabile una sola volta**. Non la trovi? Controlla la posta indesiderata. Puoi chiedere al massimo 3 link all'ora.
4. Apri il link, scegli la nuova password (almeno 8 caratteri) e ripetila, poi **"Salva password"**. Ora puoi accedere.

Se non hai accesso alla casella email, chiedi a HR o all'amministratore di reimpostare la password.

### Password temporanea: scegli la tua

Se HR o l'amministratore ti hanno creato l'account o reimpostato la password, ricevi una **password temporanea**. Al primo accesso il portale ti mostra la pagina **"Scegli la tua password"** e non va avanti finché non ne scegli una nuova (almeno 8 caratteri, diversa dalla temporanea). Anche aprendo altre pagine vieni riportato lì. Se non vuoi continuare puoi uscire con **"Disconnetti"**.

Per uscire o cambiare utente: clicca sul tuo nome in alto a destra e scegli **"Disconnetti"** o **"Cambia Account"**.

In un ambiente dimostrativo la pagina di accesso mostra anche i profili di prova ("Accesso Rapido con 1 Clic") e la password di prova.

## Accesso con l'account aziendale Microsoft

Se la tua azienda ha attivato l'accesso con Microsoft, la pagina di accesso mostra il pulsante **"Accedi con Microsoft"**: usa lo stesso account con cui entri nella posta e negli altri strumenti aziendali. Non c'è una password da ricordare in questo portale, e "Password dimenticata?" non serve.

- Il tuo account nel portale viene creato e aggiornato dall'azienda (nome, ruolo professionale, reparto, manager). Se accedi e compare "Nessun account di questo portale corrisponde al tuo accesso Microsoft", chiedi alle Risorse Umane di abilitarti.
- Se l'azienda ti disattiva (per esempio a fine rapporto) vieni disconnesso subito e il messaggio diventa "Il tuo account è stato disattivato". I tuoi piani e le tue review restano nel sistema.
- Se l'accesso con Microsoft non è raggiungibile, solo gli amministratori locali possono entrare con email e password dal link **"Accesso amministratore locale"**.

## Muoversi nel portale

- Il **logo e il nome** in alto a sinistra riportano sempre all'elenco dei piani.
- Il pulsante **"Piani di Sviluppo"** (con il numero dei piani che puoi vedere) è visibile a tutti. Dipendenti e manager hanno accanto **"Il Mio Profilo"**.
- Il menu che si apre dalla tua foto (in alto a destra) contiene il ruolo, **"Il Mio Profilo"**, **"Cambia Account"** e **"Disconnetti"**. Sul telefono la barra si riduce a un pulsante a tre linee: aprilo per trovare le stesse voci.
- **HR e amministratori** hanno una **colonna di navigazione a sinistra**: **"Piani di Sviluppo"**, e le sezioni sotto **"Gestione"**. In alto, la barra bianca mostra la sezione in cui ti trovi, il pulsante **"Nuovo Piano"** e il menu con la tua foto, da cui raggiungi **"Il Mio Profilo"**. Sul telefono la colonna si apre dal pulsante a tre linee in alto a sinistra e si chiude con la X, con il tasto Esc o toccando fuori.
- Tutti i ruoli trovano nello stesso menu la scelta **"Aspetto"**: **Sistema** (segue il tema chiaro o scuro del tuo dispositivo, è l'impostazione iniziale), **Chiaro** o **Scuro**. La scelta viene ricordata su quel browser. L'anteprima del CV resta bianca e la stampa è sempre chiara.
- Solo HR e amministratori vedono, sotto l'intestazione, le schede **"70-20-10 & Analitica Risorse Umane"**, **"Matrice delle Competenze"**, **"Catalogo Formazione"** e **"Rubrica del Personale"**, e il pulsante **"Nuovo Piano"**. La scheda **"Amministrazione"** la vedono **gli amministratori** (tutta) e **HR Development** (solo i cataloghi): per HR non compare nel menu e aprirla con l'indirizzo `?tab=admin` mostra i piani.

## Elenco dei piani

La pagina iniziale mostra una scheda per ogni piano che puoi vedere, con titolo, persona, ruolo obiettivo, stato, avanzamento e stato delle due firme.

- **Cerca** per titolo, collaboratore o ruolo.
- Filtra per **dipartimento** e per **stato**; **"Ripristina Filtri"** li azzera.
- Gli stati sono: **Bozza**, **In Corso**, **In Revisione** (piano bloccato per chi non è HR o amministratore, perché HR lo sta modificando) e **Completato** (piano chiuso: dipendente e manager possono solo guardarlo; HR e amministratori possono riaprirlo). **Una persona non può avere più di un piano In Corso alla volta**: bozze, piani in revisione e piani completati non contano. Se ce n'è già uno in corso, l'ultima firma che avvierebbe un secondo piano, la fine di una revisione e la riapertura di un piano completato vengono rifiutate con un avviso che nomina il piano già in corso (non viene registrato nulla): prima va completato o messo in revisione. (**Richiede Attenzione** compare solo nei piani che lo avevano già.)
- Clicca una scheda (o **"Visualizza Tabella di Marcia"**) per aprire il dettaglio.

## Il dettaglio del piano

Si apre in una finestra con cinque schede.

### "Obiettivi & Azioni 70-20-10"

Gli obiettivi sono raggruppati nelle tre categorie del modello più una quarta, **"Autoapprendimento"**, fuori dalle percentuali 70-20-10: libri, film, link a video e podcast che la persona si impegna a leggere, guardare o ascoltare. Scegliendo "Autoapprendimento" nel modulo si possono indicare il **tipo di risorsa** (libro, film, video o podcast), l'**autore, regista, canale o conduttore** e un **link** (solo indirizzi http/https); sono tutti **facoltativi**, per esempio per dire solo "leggere qualcosa sulla leadership" e completare i dettagli dopo; nell'elenco la risorsa compare sotto il titolo con il tasto **"Apri"** per il link. Le iniziative di autoapprendimento si segnano completate come le altre e contano nel progresso del piano. Nelle statistiche, sotto le tre schede 70-20-10, una riga ne riporta il numero e quante sono per tipo. Ogni obiettivo ha un quadratino a sinistra: cliccandolo lo stato passa da non iniziato a **in corso**, da in corso a **completato**, e da completato torna a in corso (se hai il permesso di aggiornare l'avanzamento). Il **progresso complessivo** e il **budget usato** si ricalcolano da soli.

Solo HR e amministratori possono aggiungere, modificare o eliminare obiettivi (**"Aggiungi Azione"**), definire criteri di successo e budget.

### "Obiettivi e risultati chiave"

Gli **obiettivi (OKR)** della persona per il periodo del piano, ciascuno con i suoi **risultati chiave**: una misura con valore di **partenza**, **attuale** e **traguardo** (per esempio da 0 a 10 servizi migrati; il traguardo può anche essere più basso della partenza, per ridurre qualcosa). Il progresso di ogni risultato, di ogni obiettivo (media dei suoi risultati) e del piano è mostrato con una barra. HR e amministratori creano e modificano obiettivi e risultati (su un piano avviato dopo averlo messo in revisione); **la persona e il suo manager aggiornano il valore attuale** scrivendolo nel campo e premendo Invio. Nel modulo di una nuova azione si può **collegare l'azione a un risultato chiave** già presente: il collegamento compare come etichetta accanto all'azione. Lo stesso campo ha la voce **"+ Crea un nuovo risultato chiave…"**: compaiono i campi del risultato (titolo, unità, valore iniziale e traguardo) e dell'obiettivo, da scegliere tra quelli del piano o da creare con **"Nuovo obiettivo"**. Salvando l'azione nascono insieme obiettivo (se nuovo), risultato chiave e collegamento; se un valore non è valido non viene creato nulla.

### "Allineamento Competenze"

Confronto tra il livello attuale e il livello richiesto per il ruolo obiettivo, competenza per competenza (scala da 1 = base a 5 = esperto).

### "Check-in & Valutazioni"

Elenco dei check-in registrati. Il manager del dipendente, HR e amministratori possono aggiungerne uno con **"Registra Check-in"**; il nome di chi lo scrive è quello del tuo account e non si può cambiare.

### "Visione di Carriera & Punti di Forza"

Testo di visione e punti di forza. Solo HR e amministratori possono modificarli (**"Modifica Visione Strategica"**).

### Firme e stato

- **"Firma Dipendente"**: la può apporre il dipendente stesso (o HR/amministratore). Il programma chiede una conferma, perché **una firma è definitiva**: una volta messa non si può togliere, da nessuno, e accanto compare la **data** (per esempio "Firmato il 10/12/2026"). Anche nelle schede dei piani la firma riporta la data.
- **"Approvazione Manager"**: la può apporre il manager del dipendente (o HR/amministratore). Un manager non può firmare come manager il proprio piano.
- **Stato del piano**: lo cambiano il manager del dipendente, HR e amministratori, seguendo questa sequenza: dalla **Bozza** si va solo a **In Corso** (succede da solo quando le due firme ci sono); da **In Corso** si va a **Completato** (chiuso) oppure a **In Revisione**; da **In Revisione** si torna solo a **In Corso**; da **Completato** si torna solo a **In Corso**. Mettere un piano **In Revisione** e riaprire un piano **Completato** possono farlo solo HR e amministratori, non i manager. Il selettore mostra solo i passaggi possibili. Lo stato "Richiede Attenzione" non si sceglie più (un piano che lo ha ancora può solo tornare In Corso).
- **"Stampa / PDF"**: apre la stampa del piano, utilizzabile anche per salvarlo in PDF.

### Notifiche

La **campanella** in alto a destra raccoglie gli avvisi sui piani; il numero rosso indica quelli non letti. Un clic su un avviso lo segna come letto e apre il piano; **"Segna tutte come lette"** li azzera. Arrivano anche **via email**, nella tua lingua, con il link al piano. Ti avvisano quando:

- **c'è da firmare**: il piano è stato creato e attende la tua firma (dipendente e manager), oppure l'altra persona ha già firmato e manca la tua;
- **il piano parte**: ci sono entrambe le firme;
- **la scadenza si avvicina**: la data di fine prevista è entro 14 giorni (il numero lo sceglie l'amministrazione);
- **il piano è scaduto**: la data di fine è passata e il piano non è completato;
- **un check-in è in ritardo**: un piano in corso non ha un check-in da 30 giorni (conta dall'ultimo check-in o, se non c'è, dall'inizio). Se continua, l'avviso torna dopo altri 30 giorni.

Gli avvisi di scadenza e di check-in vanno al dipendente e al suo manager; non arrivano per piani in bozza o completati né a persone disattivate. Gli avvisi di data sono controllati ogni tre ore, quelli di firma e di avvio subito. Se l'azienda ha attivato l'integrazione con Microsoft Teams, gli stessi avvisi arrivano anche nel **feed attività di Teams** (la campanella): puoi spegnerli con **"Avvisami anche in Microsoft Teams"**, sempre in **Preferenze**. In **Preferenze** trovi anche **"Il mio calendario in Outlook"**: crei un link privato (si vede **una sola volta**, copialo subito) e lo incolli in Outlook con *Aggiungi calendario > Sottoscrivi dal Web*. Vi compaiono la fine dei tuoi piani, le date dei tuoi obiettivi e i tuoi 1:1 (un manager vede anche la fine dei piani del suo team) e si aggiornano da soli. Chi ha il link legge il tuo calendario: se lo perdi o lo condividi per sbaglio, **crea un nuovo link** (il vecchio smette di funzionare) o **rimuovilo**. Per non ricevere le email togli la spunta **"Ricevi le notifiche anche via email"** in **"Il mio profilo"** → **"Preferenze"**: nell'app gli avvisi restano. Con la spunta si sceglie **come** arrivano: **una email per ogni notifica, subito** (predefinito), **un riepilogo al giorno** o **un riepilogo a settimana (lunedì)**. Il riepilogo è una sola email con ciò che non hai ancora letto, e ciò che hai già letto nell'app non compare. L'amministratore imposta da che ora partono i riepiloghi (predefinita le 8, ora di Roma) in **Amministrazione** → **"Impostazioni Sistema"**.

## Talenti

La voce **"Talenti"** (menu laterale per HR e amministratori, barra in alto per i manager) raccoglie la gestione dei talenti. Le valutazioni sono **riservate**: la persona valutata non le vede. HR e amministratori lavorano su tutti; un manager vede e valuta solo i propri collaboratori diretti.

### Valutare una persona

Un clic sul nome di una persona apre la valutazione (la stessa si trova anche nella scheda CV della Rubrica del Personale, sotto la valutazione del potenziale). Si indicano, da **Basso** a **Alto**, la **prestazione**, il **potenziale**, il **rischio di uscita** e l'**impatto della perdita**, più eventuali note. Ogni valore è facoltativo; basta uno. Accanto ai valori compare il **documento di valutazione del potenziale** allegato al profilo (PDF o Word): si può scaricare e leggere mentre si valuta, e i valori inseriti qui lo affiancano senza sostituirlo.

### Matrice 9-box

Prestazione sull'asse orizzontale e potenziale su quello verticale: la persona va nella casella che corrisponde ai due valori (Stella, Futuro leader, Enigma, Alta prestazione, Pilastro del team, Dilemma, Professionista affidabile, Efficace, Da sostenere). Ogni casella mostra in evidenza **il numero di persone**; se è maggiore di zero si può cliccare: si apre una finestra con i nominativi, e cliccando un nome si apre la scheda della persona (valutazione e posizione), da chiudere per tornare all'elenco. Chi non ha ancora prestazione e potenziale è nell'elenco **"Ancora da valutare"**. Si può filtrare per dipartimento.

### Rischio di perdita

L'elenco ordina le persone dalla più preoccupante: **rischio di uscita per impatto della perdita**. Il rischio è **alto** da 6 su 9 in su (per esempio rischio alto e impatto medio), **medio** da 3 a 5, **basso** altrimenti; se l'impatto non è indicato vale come medio.

### Bacini di talento e piani di successione (da attivare)

Sono due funzioni facoltative, **spente all'inizio**: le accende l'amministratore in **Amministrazione** → **"Impostazioni Sistema"** → **"Gestione dei talenti"** (e poi **Salva**). Da spente le schede non compaiono; i dati inseriti restano e riappaiono se si riaccendono. 9-box e rischio di perdita sono sempre disponibili.

- **Bacini di talento**: gruppi con un nome (per esempio "Giovani ad alto potenziale") a cui si aggiungono e tolgono persone; per ognuna si vedono la casella della 9-box e il rischio.
- **Successione**: si definiscono i **ruoli chiave** con reparto e titolare, e per ognuno i **successori** con la preparazione (**Pronto ora**, **Tra 1-2 anni**, **Tra 3+ anni**). Il ruolo è **Coperto** se qualcuno è pronto ora, **Nessuno pronto** se i successori sono più lontani, **Senza successore** se non ce ne sono; un avviso segnala i ruoli il cui titolare ha un rischio di uscita alto.

## Incontri 1:1 (da attivare)

Questa sezione è **spenta finché un amministratore non la accende** in Amministrazione → Impostazioni Sistema → **Sezioni opzionali** ("Incontri 1:1"). Da spenta non compare nel menu e le sue pagine dicono che non è attiva; le note già scritte restano e ricompaiono alla riaccensione.

La voce **"Incontri 1:1"** del menu raccoglie le note degli incontri uno-a-uno tra una persona e il suo manager. Ogni incontro ha una **data**, un **argomento**, le **note condivise**, i **prossimi passi** e una **nota privata**.

- **Chi legge le note condivise:** la persona, il suo manager, HR, HR Development e amministratori.
- **Chi scrive:** solo la persona e il suo manager (**"Aggiungi incontro"**, matita per modificare). HR, HR Development e amministratori leggono e possono eliminare un incontro, non scriverlo.
- **Nota privata:** ciascuno dei due ha la propria e solo chi l'ha scritta la legge: non l'altra persona, non HR, non HR Development, non gli amministratori.
- **Eliminare:** chi ha creato l'incontro, HR, HR Development e amministratori; l'incontro sparisce con tutte le note.
- Un manager sceglie uno dei suoi collaboratori diretti; HR, HR Development e amministratori cercano una persona per nome; chi non è manager vede i propri incontri.

## Riconoscimenti (da attivare)

Come gli incontri 1:1, anche questa sezione è **spenta finché un amministratore non la accende** in Impostazioni Sistema → **Sezioni opzionali** ("Riconoscimenti"); da spenta sparisce dal menu e i riconoscimenti già dati restano salvati.

La voce **"Riconoscimenti"** del menu serve a ringraziare un collega. Cerca la persona per nome, scegli un **valore** (facoltativo: lavoro di squadra, innovazione, attenzione al cliente, responsabilità, apprendimento, leadership), scrivi il messaggio e **scegli chi lo vede**, ogni volta:

- **Bacheca aziendale:** lo vedono tutti.
- **Solo la persona, il suo manager e HR:** non compare in bacheca; lo vedono anche amministratori e chi l'ha dato.

Le schede **Bacheca aziendale**, **Ricevuti** e **Dati** elencano i riconoscimenti, dal più recente. Chi l'ha dato, HR e amministratori possono eliminarlo. Si possono dare al massimo 20 riconoscimenti ogni 24 ore.

## Sintesi con intelligenza artificiale

Quando un amministratore le ha attivate (Amministrazione → Impostazioni) compare il pulsante **"Riassumi con l'IA"**:

- nel **dettaglio di un piano**: obiettivi e risultati chiave, check-in e avanzamento;
- su un **incontro 1:1**: le note condivise e i prossimi passi (**la nota privata non viene mai inviata**);
- sul **percorso di una persona** (il proprio profilo, la scheda in rubrica per HR e amministratori, il 9-box per i manager): piani, obiettivi e risultati chiave, ultimi check-in e, se le relative sezioni sono attive, ultimi incontri 1:1 e riconoscimenti.

Il testo, breve e nella tua lingua, è scritto da un'IA solo con ciò che puoi leggere tu: **controllalo prima di farci affidamento**; non dà giudizi né consigli su stipendio, promozioni o provvedimenti. Per scriverlo, i testi vengono inviati al fornitore scelto dall'azienda (fuori dall'azienda): per questo le sintesi sono spente finché un amministratore non le attiva. Lo stesso testo viene riproposto se i dati non cambiano; ci sono al massimo 30 nuove sintesi all'ora per persona.

## Il mio profilo

Dal menu del nome scegli **"Il Mio Profilo"**. Il logo riporta all'elenco dei piani; **"Torna alla Dashboard"** fa lo stesso.

| Scheda | Contenuto |
|---|---|
| **"Curriculum Vitae (CV)"** | Esperienza lavorativa, istruzione, certificazioni, competenze, lingue, contatti. C'è un'anteprima e la stampa/salvataggio del CV. In alto trovi **"Valutazione del potenziale"**: puoi allegare un documento **PDF o Word** (`.pdf`, `.doc`, `.docx`, fino a 5 MB), scaricarlo, sostituirlo o rimuoverlo. C'è un solo file per persona: uno nuovo sostituisce il precedente. Lo vedono e lo scaricano anche il tuo manager diretto, HR e gli amministratori (dalla **"Rubrica del Personale"**, con **"View CV"**); HR e amministratori possono anche sostituirlo o rimuoverlo. |
| **"Informazioni Profilo"** | Nome, ruolo, biografia, telefono, sede. |
| **"Preferenze"** | Lingua personale dell'interfaccia (italiano, inglese, spagnolo, francese, tedesco). Ha la precedenza sulla lingua predefinita aziendale. Compaiono solo le **lingue selezionabili** scelte dall'amministrazione. |
| **"Security"** | Cambio della password (almeno 8 caratteri) e **"Dove hai effettuato l'accesso"**: l'elenco dei browser e dispositivi in cui sei connesso. |

### Dove hai effettuato l'accesso

Nella scheda **"Security"** vedi ogni browser o dispositivo in cui sei connesso, con programma e sistema, indirizzo, ultima attività e ora di accesso; quello che stai usando ha l'etichetta **"Questa sessione"**.

- **"Termina sessione"** disconnette subito quel dispositivo: alla sua prossima richiesta (o entro pochi secondi, se la pagina è aperta) torna alla pagina di accesso.
- **"Disconnetti da tutti gli altri"** chiude tutte le sessioni tranne questa. Usalo se hai lasciato l'accesso aperto su un computer non tuo o se sospetti che qualcuno abbia la tua password: poi cambiala.
- Cambiando la password, le altre sessioni si chiudono da sole.

Ricordati di salvare le modifiche. Il ruolo e lo stato di impiego non si cambiano da qui.

## Per HR e amministratori

### Creare un piano

1. Clicca **"Nuovo Piano"**. Il modulo si apre vuoto, con il cursore già nella ricerca della persona.
2. Compila quello che serve, in quattro passi:
   - **Persona**: scrivi parte del nome, dell'email, della mansione o del reparto (maiuscole e accenti non contano) e scegli dall'elenco, con il mouse o con le frecce e Invio. **"Cambia"** permette di sceglierne un'altra.
   - **Punto di partenza** (facoltativo): un modello di carriera attivo. Compila ruolo obiettivo, visione, punti di forza, aree di crescita e budget, e propone le sue azioni 70-20-10 (la casella le aggiunge al piano; si può togliere). Quello che hai già scritto tu non viene mai sovrascritto, nemmeno cambiando modello. Senza modello il piano parte vuoto.
   - **Ruolo obiettivo** e **titolo**: il titolo è proposto (modello o ruolo, più il nome della persona) finché non lo scrivi tu.
   - **Date**: la data di inizio è proposta a oggi e non può essere dopo la fine; la **data di fine prevista** è obbligatoria, e i pulsanti **"6 mesi"**, **"12 mesi"** e **"Fine anno"** la calcolano dall'inizio.
   
   Sotto **"Altri dettagli (facoltativi)"** (chiuso all'apertura) ci sono etichetta del periodo (se vuota, è ricavata dalle date), priorità, visione di carriera, punti di forza, aree di crescita, budget e mentore. Si possono compilare anche dopo.
3. **"Crea piano"**: il piano compare nell'elenco in stato **Bozza**, con le due firme in sospeso. La persona lo vede subito nel proprio elenco.
4. Quando la persona (**"Firma Dipendente"**) e il suo manager (**"Approvazione Manager"**) hanno firmato, in qualsiasi ordine, il piano passa da solo a **In Corso** e inizia. Finché manca una firma resta in bozza. HR e amministratori possono firmare al posto di entrambi o cambiare lo stato a mano. 

#### Modificare un piano già avviato: la revisione

Un piano avviato non si modifica direttamente. HR e amministratori lo mettono prima **In Revisione**: nel dettaglio compare un avviso con il pulsante **"Metti in revisione"** (o lo stato si sceglie dal selettore). Un piano **Completato** va prima riportato **In Corso** (pulsante **"Riporta in corso"**) e poi messo in revisione. In revisione possono cambiare titolo, budget, visione, date, obiettivi e il resto, anche aggiungere corsi dal catalogo; quando hanno finito premono **"Termina revisione"** e il piano torna **In Corso** (dalla revisione non si va altrove). Le firme già messe restano.

Mentre il piano è **In Revisione**, il dipendente e il suo manager possono solo **leggerlo**: non possono aggiornare gli obiettivi, aggiungere check-in, firmare né cambiare lo stato, e un avviso in cima al piano lo spiega. Un manager non può mettere un piano in revisione. Le bozze si modificano liberamente, senza revisione.

### Analisi, competenze, catalogo, rubrica

> **Excel (competenze e corsi).** In **"Matrice delle Competenze"** e in **"Catalogo Formazione"** (solo HR e amministratori) ci sono **"Esporta in Excel"** e **"Importa da Excel"**.
> - **Esporta** scarica un file `.xlsx` con tutto il catalogo, con i titoli delle colonne nella lingua che stai usando e un secondo foglio di istruzioni. Le colonne con valori fissi (livello, tipo di apprendimento 70-20-10, certificazione) hanno il menu a tendina. In fondo, quattro colonne dicono se la voce è in uso: **Attivo** (Sì/No), **Valido dal**, **Valido fino al** (giorni `AAAA-MM-GG`, vuoti se non ci sono limiti) e **Stato** (In uso, Non attivo, Programmato o Scaduto, alla data dell'esportazione). Sono solo informative: l'importazione le ignora e si cambiano in Amministrazione. Il modello vuoto non le ha.
> - **Importa** apre una finestra: scegli il file e vedi **prima** quanti elementi sarebbero nuovi, aggiornati o invariati, e gli eventuali errori riga per riga; solo con **"Importa ora"** viene salvato qualcosa. Se c'è anche un solo errore non viene importato nulla: correggi il file e riprova. **"Scarica il modello vuoto"** dà il file con i soli titoli.
> - Un elemento è riconosciuto dal **nome** (competenze) o da **titolo + ente erogatore** (corsi), senza badare a maiuscole e spazi: se esiste viene aggiornato, altrimenti creato. **Nulla viene mai eliminato**: ciò che manca nel file resta nel catalogo. Una colonna tolta dal file non viene toccata; una cella vuota in una colonna di testo (descrizione, indicatori, competenze coperte, link) cancella il valore, in quelle con valori fissi o numeri mantiene il valore attuale (un elemento nuovo riceve quello predefinito).
> - Si accettano file `.xlsx` fino a 2 MB e 2000 righe. I titoli delle colonne si riconoscono in italiano, inglese, spagnolo, francese e tedesco, in qualsiasi ordine; le colonne sconosciute sono ignorate.

> **Elenco dei piani.** Nella scheda **"Piani di Sviluppo"** le due icone accanto ai filtri passano dalle schede alla **tabella**, con sei colonne: persona (foto e nome), dipartimento, piano e ruolo obiettivo, stato, completamento (solo la percentuale) e azioni. Un clic sulla riga o su "Vedi roadmap" apre il piano.

> **Schede o tabella.** In **"Matrice delle Competenze"**, **"Catalogo Formazione"** e **"Rubrica del Personale"**, accanto alla ricerca ci sono due icone: la **griglia** mostra l'elenco a schede, la **lista** lo mostra come **tabella** (una riga per elemento, con le stesse azioni e gli stessi filtri e la stessa ricerca). La scelta è ricordata in questo browser, separatamente per ciascun elenco.

- **"70-20-10 & Analitica Risorse Umane"**: piani attivi, avanzamento medio, budget formazione usato, competenza più richiesta, distribuzione 70-20-10. Sotto gli indicatori ci sono i **Piani in Bozza** (ancora in attesa delle firme di dipendente e responsabile) e i **Piani in Ritardo**: piani in corso (non bozze né completati) la cui data di fine prevista è già passata (ogni piano ha una data di fine, che si può cambiare ma non togliere: **Visione Strategica → Modifica**); il giorno previsto stesso non è ancora ritardo, e un piano senza data di fine non è mai in ritardo. L'elenco mostra i primi 8, dal più in ritardo, con persona, reparto, giorni di ritardo, data prevista e avanzamento.
- **"Matrice delle Competenze"**: livelli per persona e competenza e divari rispetto agli obiettivi; **"Valuta Dipendente"** registra punteggio attuale e obiettivo.
- **"Catalogo Formazione"**: corsi e certificazioni; **"Aggiungi Corso"** per inserirne di nuovi, **"Assegna al Piano"** per collegarli a un piano (l'elenco mostra tutti i piani, con lo stato accanto a quelli che non si possono modificare: se scegli un piano **In corso** o concluso compare un avviso che spiega che il corso non si può aggiungere e il pulsante resta disattivato; un piano avviato va prima messo in revisione, uno concluso riaperto).
- **"Rubrica del Personale"**: anagrafica del personale. **"Aggiungi Membro"** inserisce un dipendente: il **"Manager Diretto"** si sceglie da un elenco di persone già presenti, perché è questo legame a dare al manager l'accesso al piano; scrivere un nome a mano non basterebbe. Su ogni scheda, **"Reimposta password"** genera una password temporanea (mostrata una sola volta) per chi non può usare "Password dimenticata?" o è bloccato: al primo accesso la persona dovrà sceglierne una propria. Lo stesso vale per un nuovo dipendente appena inserito; HR può farlo per dipendenti e manager, per HR e amministratori serve un amministratore. Il pulsante **"Sessioni"** mostra dove la persona è connessa: si può terminare una sessione o usare **"Disconnetti ovunque"** (stessa regola del reset password); la persona viene disconnessa subito.

### Amministrazione

La scheda **"Amministrazione"** è **per gli amministratori** (tutte le sottoschede) e per **HR Development** (solo le cinque dei cataloghi: modelli di carriera, ruoli obiettivo, competenze, dipartimenti, corsi); HR non la vede, né nel menu né aprendola con un indirizzo. Raccoglie le tabelle di riferimento, in sottoschede:

- **"Modelli di Carriera"** (blueprint): oltre alle tre categorie 70-20-10 un obiettivo può essere di **"Autoapprendimento"**, con tipo, autore/canale e link facoltativi; quando si crea un piano dal modello vengono copiati sull'obiettivo, e chi lo usa li può completare. E **"Ruoli Obiettivo & Benchmark"**
- **Voci in uso e non in uso** (modelli di carriera, ruoli obiettivo, competenze e corsi): ogni voce ha un interruttore **"Attivo"** e due date facoltative, **"Valido dal"** e **"Valido fino al"** (il giorno di inizio e quello di fine sono ancora validi). È **in uso** solo se è attiva e oggi è dentro le date; altrimenti porta l'etichetta **Non attivo**, **Programmato** (inizia più avanti) o **Scaduto**, e passa da sola da uno stato all'altro alle date. Le voci non in uso le vedono solo HR, HR Development e amministratori (dipendenti e manager non vedono, per esempio, una competenza non in uso nel piano e nel profilo) e **non si possono scegliere** per qualcosa di nuovo: nuovi piani da modello, valutazioni di competenza, aggiunta di un corso a un piano. I piani e le valutazioni già esistenti non cambiano. Interruttore e date si cambiano nel modulo di modifica (amministratori e HR Development); in ogni elenco il selettore **Stato** mostra Tutti, In uso o Non in uso. L'importazione da Excel non cambia questi campi (le voci nuove nascono in uso) e l'esportazione non li riporta.
- **"Matrice Competenze"**
- **"Dipartimenti & Budget"**
- **"Catalogo Formazione"**
- **"Impostazioni Sistema"**: gli interruttori di **bacini di talento** e **piani di successione** (vedere "Talenti"), gli interruttori delle sezioni **Incontri 1:1** e **Riconoscimenti** (spente all'inizio), il **preavviso di scadenza** (giorni prima della data di fine, da 1 a 60, predefinito 14) e i **giorni senza check-in** dopo i quali un piano in corso è in ritardo (da 7 a 90, predefinito 30) per le notifiche; lingua predefinita aziendale e **lingue selezionabili** (ogni scheda lingua ha la casella "Selezionabile"; un clic sulla scheda la rende predefinita, e la lingua predefinita è sempre selezionabile; ne serve almeno una; con una sola lingua il selettore sparisce dalla pagina di accesso e dal profilo; chi aveva scelto una lingua poi disattivata vede la lingua predefinita), **nome dell'organizzazione** (mostrato nell'intestazione e nella pagina di accesso), periodo predefinito dei piani e **valuta di costi e budget** (dollaro USA, euro, sterlina e altre; predefinita il dollaro). Cambiare la valuta cambia solo come gli importi sono scritti (simbolo e separatori secondo la lingua in uso): **non converte** gli importi già inseriti.
- **"Accesso e sincronizzazione"**: sola lettura, serve a capire se l'accesso con Microsoft e la sincronizzazione degli account con Entra ID funzionano. Mostra come si accede (solo password, Microsoft e password, solo Microsoft), lo stato della sincronizzazione (spenta, in attesa della prima chiamata, **attiva** o **ferma** se Entra non chiama da più di un giorno), quando Entra ha chiamato l'ultima volta, quanti account ha creato, aggiornato, disattivato o riattivato negli ultimi 7 e 30 giorni, quante persone sono collegate a Entra e quante no, gli ultimi eventi e un elenco **"Da controllare"** con ciò che non va (per esempio la sincronizzazione ferma). Le impostazioni non si cambiano da qui: stanno nella configurazione del server. Il pulsante **"Aggiorna"** ricarica i dati.
- **"Integrazioni"** (solo amministratori): le **chiavi API** per leggere persone, piani e cataloghi da altri sistemi, in sola lettura. Si dà un nome alla chiave, si scelgono gli ambiti (persone e reparti, piani, cataloghi) e, se si vuole, una data di scadenza. **La chiave compare una sola volta**, subito dopo la creazione: va copiata in quel momento. Nell'elenco si vedono ultimo uso, scadenza e stato, e **"Revoca"** ferma la chiave subito. Dettagli tecnici in `docs/tecnica/integrazioni.md`.
  - **Webhook**: l'app può avvisare altri sistemi, o un **canale di Microsoft Teams**, quando succede qualcosa a un piano (firma richiesta o mancante, piano avviato, in scadenza, scaduto, check-in in ritardo). Si sceglie il tipo (canale Teams o JSON firmato), si incolla l'indirizzo, si spuntano gli eventi. Per un canale Teams l'indirizzo viene da un flusso Workflows di Teams ed è riservato: dopo il salvataggio non si vede più. Per il JSON firmato il **segreto di firma compare una sola volta**. Con **"Invia prova"** si controlla subito il collegamento, **"Pausa"** sospende gli invii, **"Invii"** mostra il registro con i tentativi e permette di **riprovare** quelli non riusciti.
  - **Avvisi personali in Microsoft Teams**: mostra se la funzione è attiva, permette di **scaricare l'app di Teams** da installare per le persone nell'interfaccia di amministrazione di Teams, di **mandarsi un avviso di prova** e riassume gli avvisi inviati e non riusciti negli ultimi 30 giorni. Le credenziali non si inseriscono qui: sono variabili del server (vedere `docs/tecnica/integrazioni.md`).
- **"Registro Attività"**: chi ha cambiato cosa e quando (piani, obiettivi, check-in, persone, tabelle, impostazioni, accessi riusciti, falliti e bloccati). Le password non vengono mai registrate. Si possono caricare le voci più vecchie con **"Carica altri"**. Le voci con più di 3 mesi vengono salvate in un file sul server e tolte dall'elenco: per consultarle chiedere a chi gestisce il server.

In ogni tabella ci sono i comandi **"Modifica"** ed **"Elimina"**; l'eliminazione chiede conferma e non è annullabile.

## Domande frequenti

**Non vedo il piano di un collega.** Un dipendente vede solo il proprio. Un manager vede quelli dei propri dipendenti diretti. Se manca un tuo dipendente, chiedi a HR di controllare chi risulta come suo manager.

**Il pulsante di firma o di modifica è disattivato.** Il tuo ruolo non lo prevede su quel piano (vedi la tabella "Chi può fare cosa").

**Un'operazione fallisce o la pagina non carica i dati.** Se la sessione è scaduta (8 ore) o il tuo account è stato modificato, esci e accedi di nuovo. Se il messaggio parla di accesso negato ("Forbidden"), l'operazione non è permessa al tuo ruolo.

**Ho dimenticato la password, o l'account è bloccato.** Contatta HR o l'amministratore: possono reimpostare la password dalla Rubrica del Personale. Il blocco dopo 3 tentativi sbagliati cade comunque da solo dopo 1 ora.

**Cambio il nome dell'azienda ma non lo vedo.** Il nome si salva da "Amministrazione" › "Impostazioni Sistema" con **"Salva Impostazioni"** e compare nell'intestazione e nella pagina di accesso.
