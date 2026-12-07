# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
Il team commerciale di RAPID – Gli Antiallagamento (Pellegrino Srl, Ravenna): Pietro (impiegato commerciale, amministratore, unico che fa modificare l'app), Andrea (amministratore), Claudio (amministratore, senza cartella viaggi), Marco (CEO: non carica giri, guarda giri e statistiche), Susannah e Dana. Livello di pratica con le app misto: qualcuno è pratico, qualcuno ha bisogno di comandi molto evidenti.
- In giro (telefono): visite a serramentisti, ferramenta e rivenditori, in Italia e all'estero; l'app si usa sia in auto sul supporto (tocchi veloci, spesso una mano) sia a piedi davanti al cliente o in parcheggio, anche al sole. Di solito c'è rete.
- In ufficio (computer): si preparano liste clienti e giri, si archiviano i giri, si consultano CRM, statistiche e spese.

## Product Purpose
Organizzare e svolgere i giri commerciali RAPID dall'inizio alla fine: raccogliere i clienti su mappa, generare e sistemare il giro di uno o più giorni, seguirlo dal telefono (navigazione, chiamata, note, visita fatta in tempo reale per tutti), registrare esiti nel CRM condiviso e tenere traccia di spese e statistiche dei viaggi. Successo: giri preparati in fretta e senza zig-zag, nessun cliente o appuntamento dimenticato, dati utili per ufficio e direzione.

## Positioning
Strumento interno, fatto su misura per il modo di lavorare del team RAPID (giri con partenza e rientro a Ravenna, notti fuori nei giri di più giorni, appuntamenti a orario fisso o a fascia, prospezione «a freddo»), non un CRM o un pianificatore generico.

## Operating Context
- App web installabile (PWA «Rapid Team») pubblicata su GitHub Pages (repository RapidTeam1/Rapid-Team); dati cifrati nel repository, account personali con password; aggiornamenti automatici per tutti.
- Pietro prepara i giri di solito dal computer; il brainstorming dei clienti lo fa anche su Google My Maps.
- Durante il giro si naviga solo con Waze (velox e pattuglie); la pagina del giro si apre da link senza dover entrare in Claude.
- Andrea, durante il giorno, guarda le visite concluse e trascrive note e foto dei biglietti da visita nel CRM aziendale.
- Auto dei giri: Fiat Grande Punto a benzina; carburante e autostrada calcolati dal percorso, pranzi/cene/pernottamenti inseriti a mano (prezzo IVA compresa, mostrato «+ IVA»).

## Capabilities and Constraints
- Schermate: accesso con scelta utente e password; cruscotto con cartelle (una per persona, sottocartelle; «Conclusi»); pianificatore giro su mappa; liste clienti (brainstorming) con «Genera giro» e proposta per giorno; pagina del giro per telefono (Waze, Chiama con finestrella, SMS «non ho ricevuto risposta», note lette ad alta voce, foto, «Non sono passato», visita fatta in tempo reale); CRM condiviso stile AS400 (per nazione/regione/provincia/CAP, note con titolo tipo «Viaggio PGU», scontistica); statistiche; spese di viaggio; amministrazione (solo admin).
- Stati della visita: appuntamento (orario fisso o fascia, verde), da contattare per appuntamento, cliente aggiunto (blu), «attenzione: leggere la nota» (rosso, combinabile).
- Mappe e ricerca solo Google, restando nel gratuito. Nessun calcolo Google decide l'ordine del giro.
- Tutto in un solo file HTML per pagina (niente file logo separati); deve funzionare su telefono e PC; stampa A4 del giro.
- Pannello admin «per modificare tutto da solo»: rimandato.

## Brand Commitments
- Grafica solo RAPID, con il logo ufficiale (versione bianca e nera); icona dell'app: fondo nero con R rossa. Il colore d'accento e quello scuro sono impostabili dall'amministratore.
- Pietro vuole una grafica professionale, «meno da AI»; testi asciutti (niente « · » di troppo).
- Lingua: italiano.
- Stile scelto da Pietro il 07/12/2026 (redesign): lo standard dei gestionali, fatto bene, senza un'idea grafica propria. Livello di qualità di riferimento: le app Google (Gmail, Calendar, Maps) e Apple (Promemoria, Calendario). Il blu «laguna» usato fino alla v53 come colore scuro può sparire.

## Evidence on Hand
Giri reali (Varesotto, Veneto, Prospezione zona Ravenna), liste clienti e CRM sono cifrati nel repository: non si possono usare come contenuti di esempio pubblici. Nessuna foto prodotto o testimonianza da usare nell'app.

## Product Principles
- Prima l'uso in giro: ciò che serve davanti al cliente o in auto deve essere raggiungibile con un tocco e leggibile al sole.
- Prevedibile prima che furbo: l'app propone, chi lavora decide e corregge a mano; gli avvisi si vedono, non si nascondono.
- Uguale per tutti, chiaro anche per chi è poco pratico: pochi comandi evidenti, stati riconoscibili a colpo d'occhio.
- Un solo posto per i dati del team: ciò che uno segna lo vedono subito gli altri.

## Accessibility & Inclusion
Bottoni grandi e distanziati per l'uso in auto con una mano; contrasto alto per l'uso all'aperto e al sole; stati mai affidati al solo colore (verde/blu/rosso/arancione sempre con testo o simbolo).
