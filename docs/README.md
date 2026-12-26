# Documentazione HRD (TalentForge)

Prima stesura. Descrive l'applicazione così com'è nel codice; dove una cosa è un limite noto o una scelta da rivedere, è indicato come tale.

## Documentazione tecnica (per chi sviluppa e gestisce l'applicazione)

| Documento | Contenuto |
|---|---|
| [Architettura](tecnica/architettura.md) | Stack, struttura del codice, flusso di una richiesta, scelte di progetto |
| [Installazione e configurazione](tecnica/installazione-configurazione.md) | Requisiti, database, variabili d'ambiente, avvio, seed, produzione |
| [Database](tecnica/database.md) | Tabelle, relazioni, convenzioni e note su MariaDB |
| [API](tecnica/api.md) | Tutti gli endpoint con chi può usarli |
| [Accesso con Microsoft e SCIM](tecnica/sso-scim.md) | Come funzionano SSO (Entra ID, OpenID Connect) e provisioning SCIM, modalità `AUTH_MODE`, configurazione passo per passo in Entra, operazioni e limiti |
| [Integrazioni](tecnica/integrazioni.md) | API pubblica di sola lettura con chiavi (ambiti, scadenza, revoca, limiti) e webhook in uscita firmati con avvisi in un canale Teams (eventi, firma, nuovi tentativi), avvisi personali nel feed attività di Teams tramite Graph, calendario personale per Outlook (feed iCalendar) |
| [Docker, CI, log e metriche](tecnica/docker-ci-osservabilita.md) | Immagine e compose per più istanze, log JSON con request id, controlli di salute, metriche Prometheus, integrazione continua |
| [Excel: esportazione e importazione dei cataloghi](tecnica/excel-catalogo.md) | Formato dei file, regole di riconoscimento e di aggiornamento, errori, limiti e sicurezza |
| [Interfaccia e tema](tecnica/interfaccia-e-tema.md) | Barra di navigazione, menu del profilo, palette Tailwind, tema chiaro/scuro (come funziona, chi lo vede, come estenderlo) |
| [Sicurezza e permessi](tecnica/sicurezza-permessi.md) | Autenticazione, sessione, ruoli, matrice dei permessi sui piani |
| [Test, qualità e limiti noti](tecnica/test-e-manutenzione.md) | Come eseguire i test, cosa coprono, limiti e punti aperti |

## Guida utente

| Documento | Contenuto |
|---|---|
| [Guida utente](utente/guida-utente.md) | Accesso, piani di sviluppo, obiettivi 70-20-10, firme, review, sezioni HR, amministrazione, profilo e lingua |

Il [README del progetto](../README.md) resta la scheda rapida di avvio; [tests/README.md](../tests/README.md) descrive in dettaglio la preparazione dell'ambiente di test.
