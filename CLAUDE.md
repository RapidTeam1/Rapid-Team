# Rapid Team: istruzioni per Claude Code

App web interna (PWA) per i giri commerciali: raccolta clienti su mappa, generazione del giro, pagina del giro per telefono, esiti delle visite, spese, statistiche. Pubblicata con GitHub Pages: https://rapidteam1.github.io/Rapid-Team/ (link da dare sempre senza numero di versione).

Le note interne (persone, decisioni, cose da fare) stanno in `CLAUDE.local.md`, che resta solo sul computer e non va mai su GitHub. **Il repository è pubblico**: in questo file e nei messaggi di commit niente nomi di clienti, dati personali, costi o informazioni interne.

## Lingua e stile
- Tutto in italiano: interfaccia, testi, commenti, messaggi di commit.
- Testi dell'app brevi e concreti, per colleghi non tecnici. Nessuna libreria nuova senza motivo: tutto è JavaScript semplice dentro le pagine.

## File
| File | Contenuto |
|---|---|
| `index.html` | accesso, cruscotto (cartelle e riquadri della home), raccolta clienti su mappa, importazione Excel, Genera giro, pianificatore, «Da trascrivere», statistiche, spese, amministrazione. HTML, CSS e JS in un solo file. |
| `giro.html` | pagina del giro per telefono (Waze, chiama, SMS, esito della visita con foto, visite fatte in tempo reale, spese del giorno, report Excel/PDF, stampa A4) |
| `rt.js` | libreria comune `window.RT`: sessione, cifratura, lettura/scrittura dei dati su GitHub, spunte, esiti, foto, spese |
| `genera.js` | motore di «Genera giro» (`GEN.pianifica`, `GEN.ordine`, `GEN.riordina`) |
| `importa.js` | lettura e riconoscimento dei file Excel/CSV da importare |
| `report.js` | report del giorno in Excel e PDF |
| `sw.js`, `manifest.webmanifest`, icone | app installabile e aggiornamenti |
| `PRODUCT.md` | descrizione del prodotto per il lavoro grafico |
| `strumenti/allagamenti.mjs`, `.github/workflows/allagamenti.yml` | riepilogo degli allagamenti (Italia ed Europa, ultimi 7 giorni) dalle ricerche di Google News (v105: solo allagamenti urbani, flash flood, esondazioni nei centri, allerte arancioni/rosse; scartati articoli vecchi, ripubblicati, di una sola casa, politica e lavori). Archivio di 3 anni in `notizie/storico-allagamenti.json` (con titolo e link), riempito mese per mese a ogni giro (`MESI_PASSATI`, predefinito 12); `statistiche-allagamenti.json` ha anche `s3` (3 anni). In home: «Ultimi 12 mesi / 3 anni», finestre delle zone (si aprono toccando regioni, città, Paesi; con 2 o più c'è il confronto) e «Scarica per Excel» (CSV). v107: **solo testate affidabili** (`FIDATI`, elenco di domini; rete Today compresa) ; v111: un fatto con 1 sola testata si mostra «da confermare», con 2 o più è confermato (`CONFERME`, campo `confermata`; archivio e statistiche contano solo i confermati); i registri del robot riportano i motivi di scarto; il Paese è quello del luogo, non del giornale; archivio rifatto da capo (`v: 3`, `confermati`). **Allerte ufficiali**: Protezione Civile (bollettino di criticità su GitHub `pcm-dpc`, zone → regioni in `strumenti/zone-allerta.json`) e Meteoalarm (feed Atom per Paese), solo arancione e rosso. «Notizia sbagliata» scrive in `dati/notizie-escluse.json` (luogo + giorno; un sito segnalato 2 volte viene bloccato) e fa ripartire il robot. Il robot gira ogni 3 ore. GDELT provato e scartato: il servizio gratuito cerca solo negli ultimi 3 mesi e blocca le richieste da GitHub. GitHub lo prepara alle 6:17 e alle 14:17 e scrive `notizie/allagamenti.json` (solo notizie pubbliche), che il riquadro «Allagamenti» della home legge. Prova senza rete: `node strumenti/allagamenti.mjs --prova file.xml IT` |
| `campagne.html`, `campagne/` | **Campagne email** (solo amministratori): 4 passi (Da chi, A chi con l'Excel, Messaggio con il builder a blocchi, Invio). Ogni campagna è un file cifrato `dati/campagne/<id>.json` (autore + amministratori + robot); le caselle con le password in `dati/caselle.json` (amministratori + robot); la chiave pubblica del robot in `config.robot`. |
| `strumenti/campagne.mjs`, `.github/workflows/campagne.yml` | il **robot** che spedisce: parte quando si salva una campagna (e ogni mezz'ora), una email alla volta con la pausa scelta, copia in «Posta inviata» via IMAP, pausa da solo sugli errori della casella, si rilancia dopo 5h20. Chiave privata nel secret `RAPID_ROBOT`. Nei registri (pubblici) solo numeri. Prova in locale: `CAMPAGNE_PROVA=1 GITHUB_API_URL=<finto GitHub> node strumenti/campagne.mjs` |
| `dati/` | **dati veri dell'app**: li scrive l'app stessa. Non modificarli a mano. |

## Come funziona dietro
- **Nessun server.** Le pagine stanno su GitHub Pages; i dati sono file JSON in `dati/`, letti e scritti dal browser con l'API di GitHub (`RT.leggi`, `RT.daAPI`, `RT.modifica`: rilegge il file, applica la modifica, riscrive; su conflitto 409 riprova).
- **Tutto cifrato.** Ogni giro, lista, avanzamento, spesa ed esito è una «busta» `{ id, wraps: { nome: chiave RSA-OAEP }, iv, ct (AES-GCM) }` aperta solo da chi ha il permesso (`RT.chiude`, `RT.apre`). La chiave privata di ogni utente è cifrata con la sua password (PBKDF2 600.000 iterazioni) in `dati/utenti.json`.
- File in `dati/`: `utenti.json`, `config.json` (colori, chiave Google, chiave GitHub cifrata, parametri viaggio), `giri.json`, `liste.json`, `spunte.json` (visite fatte), `esiti.json` (nota + foto della visita, una busta per visita con id `v:<giro>|<visita>`), `spese.json`. Le foto sono file cifrati a parte (repository privato `RapidTeam1/Rapid-Team-foto`, altrimenti `foto/` di questo).
- Chi vede cosa: giri e liste → autore, «Il giro è per», condivisi, cartelle aperte, amministratori, «vede tutti» (`RT.destinatariGiro`); esiti → chi l'ha scritto + amministratori + «vede tutti» (`RT.destEsito`).
- Velocità: `daAPI` usa l'ETag (304 = file non riscaricato); `apre` ricorda le buste già aperte nella pagina. Ogni salvataggio è un commit: evitare salvataggi inutili.
- Google: Maps JavaScript, Places API (New), Routes API, con una chiave limitata al dominio del sito. Restare nelle quote gratuite: telefono e orari dei luoghi (campi più cari) solo a richiesta.
- **Mappe nazioni** (`#nazioni`, v103): liste con il campo `nazione`, visibili e modificabili da tutto il team (`RT.destinatariGiro`), eliminabili solo dagli amministratori, escluse dalle cartelle. Ogni lead ha l'area `mcd` (provincia, da `addressComponents` di Google; altrimenti ricavata dall'indirizzo). «Pianifica giro»: città + raggio in linea d'aria → nuova lista (campo `da_mappa`) nella cartella di chi la prepara → «Genera giro». Salvataggio della mappa in conflitto: si tengono i lead aggiunti dai colleghi.
- **Personalizza** (Amministrazione, v113): testi dell'app modificabili senza codice (`config.testi` = { "testo originale": "testo nuovo" }, applicati da `RT.testi` con un MutationObserver su tutte le pagine; modalità «Modifica testi» `RT.modoTesti`, barra in basso, stato in sessionStorage `rt-mt`), concorrenti (`config.concorrenti` = [{ k, nome, col }], `applicaConc`) e valori di partenza di «Genera giro» (`config.giro`). **Quando si cambia un testo nel codice, la vecchia modifica fatta da Pietro su quel testo smette di valere** (la chiave è il testo originale): avvisarlo.
- **Allagamenti vicino ai contatti** (home, v118): `vicini()` incrocia `notizie/allagamenti.json` (notizie e allerte) con i contatti con punto che l'utente vede (liste, mappe nazioni, giri). Il luogo si trova con Places `searchByText` (una volta per luogo, cache `rt-aree` sul dispositivo): città = cerchio di 25 km, zona grande (diagonale > 60 km) = riquadro. «Fatto, togli» in `rt-vic-no`. Niente salvato su GitHub.
- **Email di presentazione del giro** (v118, solo amministratori): riquadro «Avvisa i clienti del giro» in home (giri che partono tra 2 e 12 giorni) e bottone nel pianificatore → `preparaEmailGiro(g)` mette i clienti con email (cercata in tutti i campi della visita) in sessionStorage `rt-email-giro` e apre `campagne.html#giro`; lì `daGiro()` carica i destinatari (campi Email, Nome_Azienda, Referente, Citta, Quando, Ora, Conferma) e il modello «Visita in zona». L'invio resta quello normale delle Campagne (conferma esplicita). Fatto/«Non serve» in localStorage `rt-pres-<id>`.
- Il CRM interno è stato tolto (v73-v74): in azienda si usa il CRM aziendale. Gli esiti delle visite si trascrivono lì dalla pagina «Da trascrivere» (`#trascrivi`).

## Regole di lavoro
1. **Prima di toccare qualsiasi file: `git pull --rebase`.** L'app fa commit continui su `dati/` (spunte, esiti, spese) mentre i colleghi la usano.
2. **A ogni rilascio alza la versione della cache in `sw.js`** (`const CACHE = "rapid-team-vNN"`) e scrivi il commit come `vNN: <cosa cambia>`. È così che gli aggiornamenti arrivano da soli ai telefoni.
3. Prima del push: `git pull --rebase` di nuovo, poi `git push`. Mai `--force`, mai riscrivere la cronologia, mai cancellare rami remoti.
4. Cambiamenti grandi o che toccano il formato dei dati: prima spiegarli e avere l'ok di Pietro.
5. Non modificare a mano i file in `dati/` e non cancellare dati senza una richiesta esplicita.
6. Messaggi di commit e testi salvati dall'app: **mai nomi di clienti** (il repository è pubblico).
7. Mai scrivere chiavi, token o password nei file o in chat: si inseriscono solo in Amministrazione → Impostazioni.

## Come provare
- Controllo della sintassi: estrarre gli `<script>` senza `src` di `index.html` / `giro.html` in un file `.mjs` e fare `node --check`; per `rt.js` direttamente `node --check rt.js`.
- Prova nel browser: `python -m http.server 8765` nella cartella e aprire `http://127.0.0.1:8765/index.html`. Per vedere le schermate senza accesso vero si possono aggiungere in coda a `rt.js` (solo nella prova, con Playwright `page.route`) delle versioni finte di `RT.sess.get`, `RT.carica`, `RT.giri`, `RT.liste`, `RT.spunte`, `RT.esiti`, `RT.spese`.
- Per provare le funzioni di salvataggio con la crittografia vera: una pagina di prova (con `<meta charset="utf-8">`) che sostituisce `window.fetch` per `api.github.com` con un archivio in memoria (GET con ETag/304, PUT con controllo dello sha → 409, DELETE).
- Google non risponde fuori dal dominio del sito: le parti con la mappa si verificano sul sito vero, chiedendo a Pietro.
- Pagine utili: `index.html#cartella/<nome>`, `#raccogli/<id>`, `#pianifica/<id>`, `#statistiche`, `#spese`, `#trascrivi`, `#admin`, `giro.html?id=<id>`.

## Grafica
Da v116 stile **«pulito stile Apple»** (classe `html.mela`, messa da `OCEANO.sfondo()` in oceano.js; niente acqua animata): fondo grigio di sistema (`--pag` #f2f2f7 / nero in scuro), schede piene con angoli morbidi e ombre leggere, vetro (`backdrop-filter`) solo su ciò che galleggia (barra in alto, scheda del cliente sulla mappa, ricerca, avvisi; in giro.html barra e giorni), rosso RAPID solo per le azioni principali, molle senza rimbalzo, pressione immediata sui bottoni. Regole in fondo allo stile di `index.html` e `giro.html`: si cambiano soprattutto le variabili (`--pag`, `--bg`, `--ink`, `--mut`, `--line`, `--line2`, `--card`, `--tint`, `--ok`, `--or`, `--att`, `--blu`, `--r1..3`, `--sh1..3`). Rispetta «Riduci movimento», «Riduci trasparenza» e «Aumenta contrasto». Lo stile Frutiger Aero (v114) è stato provato e scartato da Pietro. Da fare: icone vere al posto dei caratteri, ripulire i vecchi stili (anche quelli del CRM tolto e quelli `html.oceano`).
