// Rapid Team: riepilogo degli allagamenti degli ultimi 7 giorni in Italia e in Europa.
// Lo fa girare GitHub due volte al giorno (.github/workflows/allagamenti.yml) e scrive notizie/allagamenti.json, che la home legge.
// Fonte: le ricerche di Google News (feed RSS), una per Paese e lingua; se Google non risponde si prova Bing News.
// Solo notizie pubbliche: nel file non ci sono dati dell'azienda.
// Prova senza rete: node strumenti/allagamenti.mjs --prova file.xml IT
import { writeFileSync, readFileSync, mkdirSync, existsSync } from "node:fs";

const GIORNI = 7;
const USCITA = "notizie/allagamenti.json";

// ---------- Paesi, lingue e parole da cercare ----------
// v105: si cercano allagamenti urbani, flash flood (bombe d'acqua, nubifragi), esondazioni nei centri e allerte arancioni/rosse
export const PAESI = [
  { c: "IT", nome: "Italia", hl: "it", area: "it", q: ["strade allagate", "sottopasso allagato", "bomba d'acqua", "nubifragio allagamenti", "allagamenti città", "esondazione fiume", "esondato torrente", "negozi allagati", "allerta rossa pioggia", "allerta arancione temporali"] },
  { c: "FR", nome: "Francia", hl: "fr", q: ["rues inondées", "inondations orage", "pluies torrentielles inondations", "crue débordement", "vigilance rouge inondation", "vigilance orange orages"] },
  { c: "DE", nome: "Germania", hl: "de", q: ["Starkregen überflutet", "Sturzflut", "Straßen überflutet", "Keller vollgelaufen Unwetter", "Hochwasser Innenstadt", "Unwetterwarnung Starkregen"] },
  { c: "AT", nome: "Austria", hl: "de", q: ["Starkregen überflutet", "Unwetter Überflutungen", "Hochwasser"] },
  { c: "CH", nome: "Svizzera", hl: "de", q: ["Unwetter überflutet", "Hochwasser"] },
  { c: "ES", nome: "Spagna", hl: "es", q: ["calles inundadas", "tromba de agua", "DANA inundaciones", "riada desbordamiento", "aviso rojo lluvias"] },
  { c: "PT", nome: "Portogallo", hl: "pt-PT", ceid: "PT:pt-150", q: ["ruas inundadas", "inundações chuva forte", "cheias"] },
  { c: "BE", nome: "Belgio", hl: "fr", q: ["inondations orage", "rues inondées"] },
  { c: "BE", nome: "Belgio", hl: "nl", q: ["wateroverlast straten", "overstroming"] },
  { c: "NL", nome: "Paesi Bassi", hl: "nl", q: ["wateroverlast", "straten blank", "noodweer"] },
  { c: "GB", nome: "Regno Unito", hl: "en-GB", ceid: "GB:en", q: ["flash flooding", "streets flooded", "homes flooded", "flood warning river burst banks"] },
  { c: "IE", nome: "Irlanda", hl: "en-IE", ceid: "IE:en", q: ["flash flooding", "flooding roads homes"] },
  { c: "PL", nome: "Polonia", hl: "pl", q: ["zalane ulice", "nawałnica podtopienia", "powódź", "zalane piwnice"] },
];

// ---------- riconoscimento ----------
const ACQUA = /allag|idrogeolog|rischio idraulico|piena del|piene|alluvion|esond|inond|nubifrag|bomba d.acqua|acqua alta|crue|submerg|hochwasser|überschwemm|überflut|unterspült|starkregen|inunda|riada|anega|\bdana\b|cheias|alagad|overstroom|overstrom|wateroverlast|ondergelopen|flood|powód|powodz|podtopi|zalan|wezbra|wylał|ulew/i;
// cose che non sono allagamenti veri (sport, modi di dire, film…)
const NO = new RegExp("(?<![\\p{L}])(?:" + String.raw`riada humana|casa cheia|partit|stadio|calcio|serie a|campionato|match|spiel|bundesliga|fußball|fútbol|futebol|liga|fc|premier league|rugby|inondat[oi] di (?:richiest|messagg|chiamat|telefonat)|inundad[oa]s? de (?:llamad|mensaj)|flooded with (?:calls|requests|messages|orders)|flood of (?:calls|requests|messages|orders)|film|serie tv|borsa|mercati finanziari|criptovalut|crack|droghe|drugs?|cocain|stupefacent|narcotic|overwhelmed by|inondat[oaie] di turisti|invas[oaie] dai turisti|flooded with|flooded by (?:tourists|visitors|fans)|überflutet mit|zalan[aey] (?:hejtem|ofertami|turystami)` + ")", "iu");
// fuori dall'Europa: si scarta
const FUORI = new RegExp("(?<![\\p{L}])(?:" + String.raw`paraguay|paraguai|uruguay|uruguai|prefeitura|porto alegre|rio grande do sul|santa catarina|minas gerais|paraná|pernambuco|nicaragua|costa rica|panamá|panama|el salvador|république dominicaine|dominican|méxico|mexico|messico|ecuador|equador|brasil|brazil|colombia|perú|peru|chile|argentin|venezuela|bolivia|guatemala|honduras|cuba|california|texas|florida|new york|stati uniti|estados unidos|états-unis|usa|canad|australi|nuova zelanda|new zealand|indonesi|filippine|philippin|malesia|malaysia|vietnam|thailand|tailandia|india|pakistan|bangladesh|cina|china|chine|japan|giappone|japón|corea|korea|nigeria|kenya|sudan|somalia|sudafrica|south africa|marocco|marruecos|maroc|tunisi|egitto|egypt|libia|libya|turchia|türkei|turquía|iran|iraq|afghanistan|saudi|emirati|dubai|qatar|israel|gaza|libano|lebanon|siria|syria|madagascar|mozambico|angola|congo|haiti|puerto rico|caraibi|caribe|hawaii|alaska|são paulo|rio de janeiro|bahia|quito|lima|bogotá|bogota|santiago de chile|buenos aires|cdmx|tijuana|acapulco|monterrey|jakarta|manila|mumbai|karachi|dacca|dhaka|hong kong|taiwan|sri lanka|nepal|bangkok|thaïlande|thailande|tailândia|asie|asia|afrique|africa` + ")", "iu");

// deve essere un fatto successo adesso (allagato, esondato, evacuati, soccorsi, allerta…)…
const EVENTO = /allagat|allagamenti|sommers|esondat|straripat|inondat|evacuat|sfollat|nubifrag|bomba d.acqua|acqua alta|tracimat|soccors|vigili del fuoco|allerta|inondé|sous les eaux|submerg|débord|évacu|vigilance|en crue|überflutet|überschwemmt|vollgelaufen|unter wasser|evakui|land unter|warnung|hochwasser(?!schutz|risiko|gefahr)|inundad|anegad|desbordad|desaloj|evacuad|tromba de agua|deja inundaciones|aviso|alerta|inundou|inundam|alagad|arrast|enxurrad|ondergelopen|overstroomd|wateroverlast|flooded|under water|submerged|evacuated|rescued|flood warning|flood alert|burst (?:its|their) banks|zalan|podtopi|ewakuow|ewakuacj|wylał|strażac|ostrzeżeni|stan alarmow|stan klęski/i;
// …e non un articolo su anniversari, lavori, fondi, rischio, case in vendita, assicurazioni, livelli dei fiumi del giorno
const NOEVENTO = new RegExp("(?<![\\p{L}])(?:" + String.raw`indemnis|pipit|alcalde|afirma|attend des|canalis|kapotte leiding|waterleiding|tubatur|condott|rottura|burst (?:water )?main|faut-il|anticipe|je vous|quartier|pratiques|contro gli allagamenti|interventi contro|rinviato a giudizio|sentenza|esposto|protesta|stipendi|piazza|piano da|ingegneri|fonds|aide|résilience|préparation|testent|protéger|protection|comment|priorités|avis|médaill|nappes|ayudas|subvencion|actuaci|prevenir|reforzar|seguridad frente|manual|propõe|apoio|solidariedade|ponto de situação|plano|exposição|cartaz|aanpak|woz|loos alarm|government|failing|funding|new kit|prepared|wetlands|green groups|wasserwehr|katastrophenfall|wie sich|warum|anni (?:dall|da|fa)|anniversari|ricord|commemor|mostra|libro|workshop|convegno|progett|lavori|cantier|fondi|milioni|stanziat|finanziament|indennizz|ristori|bando|piano (?:di|per|contro)|prevenzion|rischio(?! idrogeolog| idraulic)|mitig|vasca|paratie|carte del|mappa|studio|assicura|graduatori|alloggi|immobil|in vendita|ans après|anniversaire|livre|exposition|projet|travaux|millions|aide exceptionnelle|prévention|plan d|risque|à vendre|achat|exercice|aménagement|catastrophe naturelle|inondable|pegel|wasserstand|hochwasserschutz|millionen|projekt|jahre nach|jahrestag|versicherung|obras|millones|plan de|prevención|reconstrucci|riesgo|aniversario|años de|homolog|defensas|limpieza|milhões|livro|prevenção|proteção|flood risk|at risk|risk of|defences|defenses|scheme|resilience|strategy|insurance|homes built|plans for|planning|mapped|millions|£|€|anniversary|years after|years since|homeowners|flood-prone|prone|could|why|how to|inside|rocznic|lat temu|lat po|ubezpiecz|odszkodow|milion|projekt|inwestycj|prewencj|ryzyk|zbiornik retencyjn|dotacj` + ")", "iu");

// tipo dell'evento (in quest'ordine)
const RX_ALLERTA = /allerta|flood alert|avviso meteo|vigilance|alerte|warnung|warnstufe|alerta|aviso|waarschuwing|code (?:oranje|rood)|flood warning|weather warning|met office|amber warning|red warning|ostrzeżeni|alert rcb/i;
const RX_ALLERTA_FORTE = /arancion|ross[ao]\b|orange|rouge|\brot\b|roja|rojo|naranja|laranja|vermelh|oranje|rood|amber|\bred\b|czerwon|pomarańcz|stufe [34]|unwetterwarnung|stan alarmow/i;
const RX_FLASH = /bomba d.acqua|bombe d.acqua|nubifrag|temporal|pioggia (?:torrenziale|intensa|battente)|acquazzon|flash flood|pluies? (?:torrentielles|diluviennes)|orages?\b|unwetter|starkregen|sturzflut|wolkenbruch|gewitter|tromba de agua|gota fr[ií]a|\bdana\b|tormenta|chuva forte|chuvada|tempestade|noodweer|hoosbui|wolkbreuk|downpour|torrential|thunderstorm|cloudburst|nawałnic|ulew|oberwanie chmury/i;
const RX_ESOND = /esond|straripa|tracima|argine|in piena|crue|débord|sorti de son lit|über die ufer|desbord|riada|crecida|transbord|galgou|buiten de oevers|burst (?:its|their) banks|wylał|wezbran|przerwan/i;
const RX_URBANO = /strad|\bvi[ae]\b|sottopass|quartier|centro|piazz|negoz|piano terra|piani terra|scantinat|cantine|garage|box auto|parchegg|lungomar|\bauto\b|traffico|metro|stazion|scuol|ospedal|tombin|fogn|citt[àa]|\brues?\b|quartiers?|centre|commerces|sous-sols|caves|parking|voitures|routes?|straßen|strassen|keller|unterführung|innenstadt|tiefgarage|ortschaft|calles|garajes|bajos|s[oó]tanos|barrio|carreteras|ruas|garagens|baixa|straten|kelders|tunnel|streets?|roads?|underpass|town|city|basements|shops|homes|houses|properties|ulic|piwnic|domy|miast|osiedl|case\b|abitazion|maisons|habitations|logements|häuser|wohnungen|viviendas|casas|habitações|viaturas|carros|woningen|huizen|allagamenti|überflutungen|inondations|inundaciones|inundações|wateroverlast|flooding|podtopieni/i;
// una sola casa, un tubo, una perdita: non è un allagamento cittadino
const RX_SINGOLO = /(?:^|[^\p{L}])(?:una casa|la casa|casa allagata|appartamento|abitazione allagata|tubo|tubatur|perdita d.acqua|infiltrazion|lavatrice|piscina|una cantina|une maison|maison inondée|ein keller|eine wohnung|una vivienda|un piso|a house|one home|flat flooded|mieszkanie)/iu;
// non è il fatto ma il dopo: politica, lavori, stime, polemiche
const RX_NONFATTO = /attes[io] interventi|interventi (?:contro|per)|vertice|prefettura|tavolo|in dubbio|lobbist|\bcop\d*\b|dieci anni|vent.anni|\d+ ?%|sindaco (?:chiede|scrive|attacca)|interrogazion|consiglio comunale|opposizion|polemic|denunc|risarciment|stato di calamit|mancata manutenzione|chi paga|colpa|conseil municipal|polémique|indemnisation|gemeinderat|entschädig|pleno|polémica|indemniza|câmara municipal|gemeenteraad|compensation|council (?:says|meeting)|blame|solidai|solidari|prépare|prévoir|cartes?\b|renatur|sécheress|chiffres|procès|condamn|réveillon|rouvrir|reconnue|calamité|programm|elabora|\bmapa\b|urged|warning system|trésorerie|agricult|agricoltor|landwirt|agricultor|farmers|wat u|kunt doen|tips|terminat|revocat|cessat|levée|aufgehoben|desactivad|desactivado|ends|lifted|consigli|conseils|ratschläge|consejos/i;
// previsioni senza allerta vera: si tengono solo le allerte arancioni o rosse
const RX_PREVISIONE = /da quando|previsioni|tornano|in arrivo|weekend|prossim[ie] or[ae]|domani|prévisions|demain|vorhersage|morgen|previsión|mañana|previsão|amanhã|verwachting|morgen|forecast|tomorrow|prognoz|jutro/i;
// gravità alta: persone o tanti edifici coinvolti
const RX_ALTA = /evacuat|sfollat|soccors|dispers|vittim|mort[oi]\b|feriti|famiglie|case allagate|abitazioni|negozi|quartier[ei]|centinaia|decine|stato di emergenza|évacu|sinistr|morts?\b|blessés|disparu|evakui|tote\b|vermisst|verletzt|evacuad|desalojad|muertos|desaparecid|heridos|desalojad|mortos|feridos|geëvacueerd|doden|vermist|evacuated|rescued|dead|missing|injured|dozens|hundreds|dezenas|centenas|ewakuow|zgin|ofiar|rann/i;
const TIPO_N = { FLASH: "flash flood", ESONDAZIONE: "esondazione", URBANO: "allagamento urbano", ALLERTA: "allerta" };
// articoli vecchi ripubblicati: se il testo parla di un mese diverso da quello dell'articolo (o del precedente) o di un anno passato, si scarta
const MESI_RX = [/gennaio|janvier|januar\b|jänner|enero|janeiro|januari|january|styczni/i, /febbraio|février|februar\b|febrero|fevereiro|februari|february|lut(?:y|ego)/i, /\bmarzo\b|\bmars\b|\bmärz\b|\bmarço\b|\bmaart\b|marc(?:a|u)\b/i, /aprile|avril|\bapril\b|abril|kwie/i, /maggio|\bmai\b|\bmayo\b|\bmaio\b|\bmei\b|\bmaja\b/i, /giugno|\bjuin\b|\bjuni\b|\bjunio\b|\bjunho\b|\bjune\b|czerw(?:iec|ca)/i, /luglio|juillet|\bjuli\b|\bjulio\b|\bjulho\b|\bjuly\b|lip(?:iec|ca)/i, /\bagosto\b|\baoût\b|\baugust(?:us)?\b|sierp/i, /settembre|septembre|september|septiembre|setembro|wrze[sś]/i, /ottobre|octobre|oktober|octubre|outubro|october|październik/i, /novembre|november|noviembre|novembro|listopad/i, /dicembre|décembre|dezember|diciembre|dezembro|december|grud/i];
const RX_ANNI_FA = /anni fa|un anno fa|anno scorso|ans après|il y a \d+ ans|vor \d+ jahren|jahre nach|hace \d+ años|há \d+ anos|jaar geleden|years? ago|last year|lat temu/i;
export function vecchio(testo, data) {
  if (RX_ANNI_FA.test(testo)) return true;
  const y = data.getUTCFullYear(); for (const m of testo.matchAll(/\b(19[5-9]\d|20\d\d)\b/g)) if (+m[1] < y && +m[1] > 1950) return true;
  const mm = data.getUTCMonth(), ok = new Set([mm, (mm + 11) % 12]);
  return MESI_RX.some((rx, i) => !ok.has(i) && rx.test(testo));
}

// luoghi riconoscibili nei titoli, per Paese (capoluoghi, regioni, città principali)
export const LUOGHI = {
  IT: "Abruzzo,Basilicata,Calabria,Campania,Emilia-Romagna,Emilia,Romagna,Friuli,Lazio,Liguria,Lombardia,Marche,Molise,Piemonte,Puglia,Sardegna,Sicilia,Toscana,Trentino,Alto Adige,Umbria,Valle d'Aosta,Veneto,Agrigento,Alessandria,Ancona,Aosta,Arezzo,Ascoli Piceno,Asti,Avellino,Bari,Barletta,Belluno,Benevento,Bergamo,Biella,Bologna=Bologna|bolognese,Bolzano,Brescia,Brindisi,Cagliari,Caltanissetta,Campobasso,Caserta,Catania,Catanzaro,Chieti,Como,Cosenza,Cremona,Crotone,Cuneo,Enna,Fermo,Ferrara,Firenze=Firenze|fiorentino|fiorentina|fiorentini,Foggia,Forlì,Cesena,Frosinone,Genova=Genova|genovese|genovesi,Gorizia,Grosseto,Imperia,Isernia,La Spezia,L'Aquila,Latina,Lecce,Lecco,Livorno,Lodi,Lucca,Macerata,Mantova,Massa,Carrara,Matera,Messina,Milano=Milano|milanese|milanesi,Modena,Monza,Napoli=Napoli|napoletano|napoletana,Novara,Nuoro,Oristano,Padova,Palermo=Palermo|palermitano|palermitana,Parma,Pavia,Perugia,Pesaro,Urbino,Pescara,Piacenza,Pisa,Pistoia,Pordenone,Potenza,Prato,Ragusa,Ravenna,Reggio Calabria,Reggio Emilia,Rieti,Rimini,Roma,Rovigo,Salerno,Sassari,Siena,Siracusa,Sondrio,Taranto,Teramo,Terni,Torino=Torino|torinese,Trapani,Trento,Treviso,Trieste,Udine,Varese,Venezia,Mestre,Verbania,Vercelli,Verona,Vibo Valentia,Vicenza,Viterbo,Faenza,Lugo,Imola,Cesenatico,Riccione,Senigallia,Olbia,Sanremo,Savona,Chiavari,Rapallo,Viareggio,Empoli,Fiumicino,Ostia,Civitavecchia,Ischia,Sorrento,Amalfi,Giugliano,Torre del Greco,Castellammare,Gela,Marsala,Lamezia,Bassano,Legnano,Busto Arsizio,Sesto San Giovanni,Seveso,Cinisello,Bollate,San Marino",
  FR: "Paris,Île-de-France,Marseille,Lyon,Toulouse,Nice,Nantes,Montpellier,Strasbourg,Bordeaux,Lille,Rennes,Reims,Toulon,Grenoble,Dijon,Angers,Nîmes,Clermont-Ferrand,Le Havre,Brest,Tours,Amiens,Limoges,Perpignan,Metz,Besançon,Orléans,Rouen,Mulhouse,Caen,Nancy,Avignon,Cannes,Antibes,Menton,Ajaccio,Bastia,Corse,Bretagne,Normandie,Occitanie,Provence,Var,Gard,Hérault,Aude,Alpes-Maritimes,Bouches-du-Rhône,Vaucluse,Gironde,Landes,Pyrénées,Savoie,Haute-Savoie,Isère,Rhône,Loire,Charente,Vendée,Finistère,Morbihan,Pas-de-Calais,Nord,Somme,Ardèche,Drôme,Alsace,Lorraine,Bourgogne,Aquitaine,Hauts-de-France,Grand Est,Seine,Marne,Oise,Yvelines,Essonne",
  DE: "Bayern,Baden-Württemberg,Berlin,Brandenburg,Bremen,Hamburg,Hessen,Niedersachsen,Mecklenburg,Nordrhein-Westfalen,NRW,Rheinland-Pfalz,Saarland,Sachsen,Sachsen-Anhalt,Schleswig-Holstein,Thüringen,München,Köln,Frankfurt,Stuttgart,Düsseldorf,Dortmund,Essen,Leipzig,Dresden,Hannover,Nürnberg,Duisburg,Bochum,Wuppertal,Bielefeld,Bonn,Münster,Karlsruhe,Mannheim,Augsburg,Wiesbaden,Mainz,Freiburg,Regensburg,Passau,Würzburg,Ingolstadt,Ulm,Heidelberg,Koblenz,Trier,Aachen,Kiel,Lübeck,Rostock,Magdeburg,Erfurt,Kassel,Saarbrücken,Ahrtal,Rosenheim,Allgäu,Bodensee,Rhein,Donau,Elbe,Mosel",
  AT: "Wien,Niederösterreich,Oberösterreich,Steiermark,Kärnten,Salzburg,Tirol,Vorarlberg,Burgenland,Graz,Linz,Innsbruck,Klagenfurt,Villach,Wels,St. Pölten,Dornbirn,Bregenz,Steyr,Leoben,Krems,Wiener Neustadt",
  CH: "Zürich,Bern,Basel,Genf,Genève,Lausanne,Luzern,St. Gallen,Lugano,Tessin,Ticino,Wallis,Valais,Graubünden,Aargau,Thurgau,Solothurn,Freiburg,Fribourg,Schwyz,Zug,Uri,Glarus,Neuchâtel,Jura,Sion,Chur,Winterthur,Biel",
  ES: "Andalucía,Aragón,Asturias,Baleares,Mallorca,Ibiza,Menorca,Canarias,Cantabria,Castilla-La Mancha,Castilla y León,Cataluña,Catalunya,Extremadura,Galicia,La Rioja,Madrid,Murcia,Navarra,País Vasco,Euskadi,Valencia,Comunitat Valenciana,Alicante,Castellón,Barcelona,Girona,Tarragona,Lleida,Sevilla,Málaga,Córdoba,Granada,Almería,Cádiz,Huelva,Jaén,Zaragoza,Huesca,Teruel,Bilbao,Vizcaya,Bizkaia,Gipuzkoa,San Sebastián,Álava,Vitoria,Santander,Oviedo,Gijón,A Coruña,Vigo,Pontevedra,Lugo,Ourense,Salamanca,Valladolid,Burgos,León,Toledo,Albacete,Cuenca,Guadalajara,Ciudad Real,Badajoz,Cáceres,Pamplona,Logroño,Palma,Cartagena,Lorca,Elche,Benidorm,Gandía,Torrevieja,Marbella",
  PT: "Lisboa,Porto,Braga,Coimbra,Aveiro,Faro,Algarve,Setúbal,Leiria,Viseu,Évora,Beja,Santarém,Guarda,Bragança,Vila Real,Viana do Castelo,Castelo Branco,Portalegre,Madeira,Funchal,Açores,Ponta Delgada,São Miguel,Amadora,Sintra,Cascais,Almada,Gaia,Matosinhos,Guimarães,Odivelas,Loures",
  BE: "Bruxelles,Brussel,Brussels,Wallonie,Wallonië,Flandre,Vlaanderen,Liège,Luik,Namur,Charleroi,Mons,Tournai,Verviers,Antwerpen,Anvers,Gent,Gand,Brugge,Bruges,Leuven,Louvain,Mechelen,Hasselt,Limburg,Luxembourg,Ostende,Oostende,Kortrijk,Aalst",
  NL: "Amsterdam,Rotterdam,Den Haag,Utrecht,Eindhoven,Groningen,Tilburg,Almere,Breda,Nijmegen,Arnhem,Haarlem,Maastricht,Leiden,Zwolle,Deventer,Venlo,Roermond,Limburg,Gelderland,Brabant,Noord-Brabant,Zeeland,Friesland,Drenthe,Overijssel,Flevoland,Noord-Holland,Zuid-Holland,Valkenburg,Maas",
  GB: "London,England,Scotland,Wales,Northern Ireland,Manchester,Birmingham,Leeds,Liverpool,Sheffield,Bristol,Newcastle,Nottingham,Leicester,Glasgow,Edinburgh,Aberdeen,Dundee,Cardiff,Swansea,Belfast,York,Yorkshire,Lancashire,Cumbria,Devon,Cornwall,Somerset,Dorset,Kent,Sussex,Surrey,Essex,Norfolk,Suffolk,Cambridgeshire,Oxford,Oxfordshire,Gloucestershire,Worcestershire,Shropshire,Herefordshire,Lincolnshire,Derbyshire,Northumberland,Durham,Hampshire,Wiltshire,Berkshire,Cheshire,Staffordshire,Northamptonshire,Exeter,Plymouth,Carlisle,Hull,Doncaster,Worcester,Shrewsbury,Gloucester,Tewkesbury",
  PL: "Dolnośląskie=Dolnośląskie|Dolnym Śląsku|Dolny Śląsk|Dolnego Śląska,Opolskie=Opolskie|Opolszczyźnie|Opolszczyzna,Śląsk=Śląsk|Śląsku|Śląska|Śląskie|śląskim,Małopolska=Małopolska|Małopolsce|Małopolskie,Mazowsze=Mazowsze|Mazowszu|Mazowieckie,Pomorze=Pomorze|Pomorzu|Pomorskie,Podkarpacie=Podkarpacie|Podkarpaciu|Podkarpackie,Lubelskie=Lubelskie|Lubelszczyźnie,Podlasie=Podlasie|Podlasiu|Podlaskie,Wielkopolska=Wielkopolska|Wielkopolsce|Wielkopolskie,Łódzkie=Łódzkie|łódzkim,Świętokrzyskie=Świętokrzyskie|świętokrzyskim,Warmia e Masuria=Warmińsko-Mazurskie|Warmii|Mazurach,Lubuskie=Lubuskie|lubuskim,Kujawsko-Pomorskie=Kujawsko-Pomorskie|kujawsko-pomorskim,Zachodniopomorskie=Zachodniopomorskie|zachodniopomorskim,Varsavia=Warszawa|Warszawie|Warszawy,Cracovia=Kraków|Krakowie|Krakowa,Łódź=Łódź|Łodzi,Breslavia=Wrocław|Wrocławiu|Wrocławia,Poznań=Poznań|Poznaniu|Poznania,Danzica=Gdańsk|Gdańsku|Gdańska,Gdynia=Gdynia|Gdyni,Sopot=Sopot|Sopocie,Stettino=Szczecin|Szczecinie|Szczecina,Bydgoszcz=Bydgoszcz|Bydgoszczy,Lublino=Lublin|Lublinie|Lublina,Białystok=Białystok|Białymstoku|Białegostoku,Katowice=Katowice|Katowicach,Częstochowa=Częstochowa|Częstochowie,Radom=Radom|Radomiu,Toruń=Toruń|Toruniu,Kielce=Kielce|Kielcach,Rzeszów=Rzeszów|Rzeszowie,Gliwice=Gliwice|Gliwicach,Olsztyn=Olsztyn|Olsztynie,Bielsko-Biała=Bielsko-Biała|Bielsku-Białej,Opole=Opole|Opolu,Zielona Góra=Zielona Góra|Zielonej Górze,Kalisz=Kalisz|Kaliszu,Legnica=Legnica|Legnicy,Jelenia Góra=Jelenia Góra|Jeleniej Górze,Kłodzko=Kłodzko|Kłodzku|Kłodzka,Nysa=Nysa|Nysie|Nysy,Głuchołazy=Głuchołazy|Głuchołazach,Racibórz=Racibórz|Raciborzu,Nowy Sącz=Nowy Sącz|Nowym Sączu,Zakopane=Zakopane|Zakopanem,Tarnów=Tarnów|Tarnowie,Przemyśl=Przemyśl|Przemyślu,Elbląg=Elbląg|Elblągu,Płock=Płock|Płocku,Vistola=Wisła|Wiśle|Wisły,Oder=Odra|Odrze|Odry",
  IE: "Dublin,Cork,Galway,Limerick,Waterford,Kerry,Clare,Mayo,Sligo,Donegal,Kilkenny,Wexford,Wicklow,Meath,Kildare,Louth,Tipperary,Offaly,Westmeath,Roscommon,Leitrim,Cavan,Monaghan,Laois,Longford,Carlow,Athlone,Drogheda,Dundalk,Ennis,Tralee,Killarney",
};
const norm = s => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const RX_LUOGHI = Object.fromEntries(Object.entries(LUOGHI).map(([c, l]) => {
  const v = [...new Set(l.split(",").map(x => x.trim()).filter(Boolean))].sort((a, b) => b.length - a.length);
  // «Nome=forma1|forma2»: si riconosce ogni forma (es. le declinazioni polacche) e si mostra il nome
  const esc = x => norm(x).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return [c, v.map(x => { const [nome, forme] = x.includes("=") ? x.split("=") : [x, x];
    return [nome, new RegExp("(?:^|[^\\p{L}])(?:" + forme.split("|").sort((a, b) => b.length - a.length).map(esc).join("|") + ")(?![\\p{L}])", "u")]; })];
}));
function luogoDi(testo, c) {
  const t = norm(testo);
  for (const [nome, rx] of RX_LUOGHI[c] || []) if (rx.test(t)) return nome;
  return "";
}

// ---------- lettura dei feed ----------
const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const deEnt = s => String(s || "").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) => e[0] === "#" ? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : +e.slice(1)) : (ENT[e.toLowerCase()] ?? m)).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const tag = (x, t) => { const m = x.match(new RegExp(`<${t}(?:\\s[^>]*)?>([\\s\\S]*?)</${t}>`, "i")); return m ? m[1] : ""; };
export function leggiRSS(xml) {
  const out = [];
  for (const m of String(xml).matchAll(/<item\b[\s\S]*?<\/item>/gi)) {
    const x = m[0];
    let titolo = deEnt(tag(x, "title")), fonte = deEnt(tag(x, "source") || tag(x, "News:Source"));
    const fu = (x.match(/<source[^>]*url="([^"]+)"/i) || [])[1] || "";
    if (fonte && titolo.endsWith(" - " + fonte)) titolo = titolo.slice(0, -(fonte.length + 3));
    else if (!fonte) { const k = titolo.lastIndexOf(" - "); if (k > 20) { fonte = titolo.slice(k + 3); titolo = titolo.slice(0, k); } }
    const link = deEnt(tag(x, "link")), data = new Date(deEnt(tag(x, "pubDate")));
    if (!titolo || !link || isNaN(data)) continue;
    out.push({ titolo, link, data, fonte: fonte || (fu ? new URL(fu).hostname.replace(/^www\./, "") : ""), desc: deEnt(tag(x, "description")).slice(0, 400) });
  }
  return out;
}
const attesa = ms => new Promise(r => setTimeout(r, ms));
async function scarica(url) {
  for (let i = 0; i < 2; i++) {
    try { const r = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 (compatible; RapidTeam/1.0; +https://rapidteam1.github.io/Rapid-Team/)", "Accept-Language": "it,en;q=0.8" } });
      if (r.ok) return await r.text(); console.log("  risposta", r.status, url.slice(0, 90)); } catch (e) { console.log("  errore", e.message); }
    await attesa(2500);
  }
  return null;
}
async function cerca(p, q, periodo = " when:" + GIORNI + "d") {
  const lang = p.hl.split("-")[0], ceid = p.ceid || `${p.c}:${lang}`;
  const g = `https://news.google.com/rss/search?q=${encodeURIComponent(q + periodo)}&hl=${p.hl}&gl=${p.c}&ceid=${ceid}`;
  let xml = await scarica(g);
  if (xml && /<item\b/i.test(xml)) return leggiRSS(xml);
  if (periodo.includes("after:")) return []; // Bing non sa cercare nei mesi passati
  const b = `https://www.bing.com/news/search?q=${encodeURIComponent(q)}&format=rss&setlang=${lang}&cc=${p.c}`;
  xml = await scarica(b);
  return xml ? leggiRSS(xml) : [];
}

// ---------- classificazione e raggruppamento ----------
export function classifica(a, p) {
  const t = a.titolo, td = a.titolo + " " + a.desc;
  if (!ACQUA.test(t) && !(RX_ALLERTA.test(t) && RX_FLASH.test(t))) return null;
  if (NO.test(t) || FUORI.test(t) || NOEVENTO.test(t) || RX_NONFATTO.test(t)) return null;
  if (vecchio(td, a.data)) return null;
  let tipo;
  // un'allerta che racconta anche danni già successi conta come evento
  const giaSuccesso = /allagat|allagamenti in citt|esondat|straripat|crolla|sommers|evacuat|inondée?s\b|überflutet|vollgelaufen|inundad|alagad|flooded|zalan/i.test(t);
  if (RX_ALLERTA.test(t) && !giaSuccesso) { if (!RX_ALLERTA_FORTE.test(td)) return null; tipo = "ALLERTA"; }
  else {
    if (!EVENTO.test(t) || RX_PREVISIONE.test(t)) return null;
    tipo = RX_FLASH.test(t) ? "FLASH" : RX_ESOND.test(t) ? "ESONDAZIONE" : RX_URBANO.test(t) ? "URBANO" : null;
    if (!tipo) tipo = RX_FLASH.test(a.desc) ? "FLASH" : RX_ESOND.test(a.desc) ? "ESONDAZIONE" : RX_URBANO.test(a.desc) ? "URBANO" : null;
    if (!tipo) return null;
    // una casa sola (o un tubo) senza strade, quartieri, nubifragi o fiumi: fuori
    if (RX_SINGOLO.test(t) && !RX_FLASH.test(t) && !RX_ESOND.test(t) && !/strad|quartier|sottopass|negoz|rues|straßen|calles|ruas|straten|streets|ulic/i.test(t)) return null;
  }
  const luogo = luogoDi(t, p.c) || luogoDi(a.desc, p.c); if (!luogo) return null; // il riepilogo è per località: senza un luogo riconoscibile non serve
  const gravita = tipo === "ALLERTA" ? "ALLERTA" : RX_ALTA.test(td) ? "ALTA" : "MEDIA";
  return { ...a, gravita, tipo: TIPO_N[tipo], paese: p.nome, c: p.c, area: p.area || "eu", luogo };
}
const ORD = { ALTA: 0, MEDIA: 1, ALLERTA: 2 };
const chiaveTitolo = s => norm(s).replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter(w => w.length > 3).slice(0, 8).join(" ");
export function raggruppa(articoli) {
  const lim = Date.now() - GIORNI * 864e5, visti = new Set(), G = new Map();
  for (const a of articoli.sort((x, y) => y.data - x.data)) {
    if (a.data < lim) continue;
    const k1 = chiaveTitolo(a.titolo); if (visti.has(k1)) { const g = [...G.values()].find(g => g._t.has(k1)); if (g) { g.n++; if (!g.fonti.some(f => f.nome === a.fonte)) g.fonti.push({ nome: a.fonte, url: a.link }); } continue; }
    visti.add(k1);
    const k = a.c + "|" + (a.luogo || a.paese) + "|" + a.tipo;
    let g = G.get(k);
    if (!g) { g = { luogo: a.luogo || a.paese, paese: a.paese, c: a.c, area: a.area, gravita: a.gravita, tipo: a.tipo, titolo: a.titolo, link: a.link, data: a.data, n: 0, fonti: [], _t: new Set() }; G.set(k, g); }
    g.n++; g._t.add(k1);
    if (!g.fonti.some(f => f.nome === a.fonte)) g.fonti.push({ nome: a.fonte, url: a.link });
  }
  return [...G.values()].map(({ _t, ...g }) => ({ ...g, data: g.data.toISOString(), fonti: g.fonti.slice(0, 4) }))
    // prima chi ha un luogo preciso, poi gravità, poi la più recente
    .sort((a, b) => (a.luogo === a.paese) - (b.luogo === b.paese) || ORD[a.gravita] - ORD[b.gravita] || b.data.localeCompare(a.data));
}

// ---------- archivio e statistiche (dove e quando si allaga) ----------
const STORICO = "notizie/storico-allagamenti.json", STAT = "notizie/statistiche-allagamenti.json", MESI_ARCH = 37, ANNI = 3;
export const REGIONI_IT = {
  "Abruzzo": "Abruzzo,Chieti,L'Aquila,Pescara,Teramo", "Basilicata": "Basilicata,Matera,Potenza", "Calabria": "Calabria,Catanzaro,Cosenza,Crotone,Reggio Calabria,Vibo Valentia,Lamezia",
  "Campania": "Campania,Avellino,Benevento,Caserta,Napoli,Salerno,Ischia,Sorrento,Amalfi,Giugliano,Torre del Greco,Castellammare",
  "Emilia-Romagna": "Emilia-Romagna,Emilia,Romagna,Bologna,Ferrara,Forlì,Cesena,Modena,Parma,Piacenza,Ravenna,Reggio Emilia,Rimini,Faenza,Lugo,Imola,Cesenatico,Riccione",
  "Friuli-Venezia Giulia": "Friuli,Gorizia,Pordenone,Trieste,Udine", "Lazio": "Lazio,Frosinone,Latina,Rieti,Roma,Viterbo,Fiumicino,Ostia,Civitavecchia",
  "Liguria": "Liguria,Genova,Imperia,La Spezia,Savona,Sanremo,Chiavari,Rapallo", "Lombardia": "Lombardia,Bergamo,Brescia,Como,Cremona,Lecco,Lodi,Mantova,Milano,Monza,Pavia,Sondrio,Varese,Legnano,Busto Arsizio,Sesto San Giovanni,Seveso,Cinisello,Bollate",
  "Marche": "Marche,Ancona,Ascoli Piceno,Fermo,Macerata,Pesaro,Urbino,Senigallia", "Molise": "Molise,Campobasso,Isernia",
  "Piemonte": "Piemonte,Alessandria,Asti,Biella,Cuneo,Novara,Torino,Verbania,Vercelli", "Puglia": "Puglia,Bari,Barletta,Brindisi,Foggia,Lecce,Taranto",
  "Sardegna": "Sardegna,Cagliari,Nuoro,Oristano,Sassari,Olbia", "Sicilia": "Sicilia,Agrigento,Caltanissetta,Catania,Enna,Messina,Palermo,Ragusa,Siracusa,Trapani,Gela,Marsala",
  "Toscana": "Toscana,Arezzo,Firenze,Grosseto,Livorno,Lucca,Massa,Carrara,Pisa,Pistoia,Prato,Siena,Viareggio,Empoli", "Trentino-Alto Adige": "Trentino,Alto Adige,Bolzano,Trento",
  "Umbria": "Umbria,Perugia,Terni", "Valle d'Aosta": "Valle d'Aosta,Aosta", "Veneto": "Veneto,Belluno,Padova,Rovigo,Treviso,Venezia,Mestre,Verona,Vicenza,Bassano", "San Marino": "San Marino",
};
const REG_DI = {}; for (const [r, l] of Object.entries(REGIONI_IT)) for (const x of l.split(",")) REG_DI[x] = r;
const leggiJSON = (f, d) => { try { return JSON.parse(readFileSync(f, "utf8")); } catch (e) { return d; } };
export function archivia(articoli) {
  const S = leggiJSON(STORICO, { voci: [] }), visti = new Set(S.voci.map(v => v.k));
  if (S.v !== 2) { S.voci = S.voci.filter(v => v.t); S.v = 2; S.riempiti = []; } // v105: via gli articoli presi con i vecchi filtri (senza titolo)
  const lim = new Date(); lim.setUTCMonth(lim.getUTCMonth() - MESI_ARCH, 1); const limS = lim.toISOString().slice(0, 10);
  for (const a of articoli) { const k = a.c + "|" + chiaveTitolo(a.titolo); if (visti.has(k)) continue; visti.add(k);
    S.voci.push({ k, d: a.data.toISOString().slice(0, 10), c: a.c, l: a.luogo, g: a.gravita, y: a.tipo, t: String(a.titolo).slice(0, 180), u: a.link || "" }); }
  S.voci = S.voci.filter(v => v.d >= limS).sort((x, y) => x.d.localeCompare(y.d));
  const l13 = new Date(); l13.setUTCMonth(l13.getUTCMonth() - 13, 1); const l13S = l13.toISOString().slice(0, 10);
  for (const v of S.voci) if (v.d < l13S && v.u) delete v.u; // i link servono solo per i 13 mesi: il file resta leggero
  S.riempiti = (S.riempiti || []).filter(m => m >= limS.slice(0, 7));
  // un «allagamento» = una località in un giorno (tanti articoli sullo stesso fatto contano una volta)
  const ev = new Map(); for (const v of S.voci) { if (v.g === "ALLERTA") continue; const k = v.c + "|" + v.l + "|" + v.d; if (!ev.has(k)) ev.set(k, v); }
  const oggi = new Date(), mesi = []; for (let i = 11; i >= 0; i--) { const d = new Date(Date.UTC(oggi.getUTCFullYear(), oggi.getUTCMonth() - i, 1)); mesi.push(d.toISOString().slice(0, 7)); }
  const nomeP = Object.fromEntries(PAESI.map(p => [p.c, p.nome]));
  const conta = (L, chiave) => { const m = new Map(); for (const v of L) { const k = chiave(v); if (k) m.set(k, (m.get(k) || 0) + 1); } return m; };
  const blocco = (L, tutti, chiave) => {
    const per = conta(L, chiave); for (const t of tutti) if (!per.has(t)) per.set(t, 0);
    return { mesi: mesi.map(m => L.filter(v => v.d.startsWith(m)).length), totale: L.length,
      zone: [...per].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])),
      luoghi: [...conta(L, v => v.l)].sort((a, b) => b[1] - a[1]).slice(0, 40) };
  };
  const E = [...ev.values()].filter(v => v.d >= mesi[0]);
  const IT = E.filter(v => v.c === "IT"), EU = E.filter(v => v.c !== "IT");
  const REG_NOMI = new Set("Abruzzo,Basilicata,Calabria,Campania,Emilia-Romagna,Emilia,Romagna,Friuli,Lazio,Liguria,Lombardia,Marche,Molise,Piemonte,Puglia,Sardegna,Sicilia,Toscana,Trentino,Alto Adige,Umbria,Valle d'Aosta,Veneto".split(","));
  const it = blocco(IT, Object.keys(REGIONI_IT).filter(r => r !== "San Marino"), v => REG_DI[v.l] || "");
  it.luoghi = [...conta(IT.filter(v => !REG_NOMI.has(v.l)), v => v.l)].sort((a, b) => b[1] - a[1]).slice(0, 40); // solo città, non regioni
  const eu = blocco(EU, [...new Set(PAESI.filter(p => p.c !== "IT").map(p => p.nome))], v => nomeP[v.c]);
  eu.luoghi = eu.luoghi.map(([l, n]) => [l, n, (EU.find(v => v.l === l) || {}).c || ""]); // [località, n, Paese]
  // ultimi 3 anni (solo i mesi già riempiti dall'archivio di Google News)
  const m3 = []; for (let i = ANNI * 12 - 1; i >= 0; i--) { const d = new Date(Date.UTC(oggi.getUTCFullYear(), oggi.getUTCMonth() - i, 1)); m3.push(d.toISOString().slice(0, 7)); }
  const E3 = [...ev.values()].filter(v => v.d >= m3[0]);
  const blocco3 = (L, zona) => ({ mesi: m3.map(m => L.filter(v => v.d.startsWith(m)).length), totale: L.length,
    zone: [...conta(L, zona)].sort((a, b) => b[1] - a[1]), luoghi: [...conta(L.filter(v => !REG_NOMI.has(v.l) && v.l !== nomeP[v.c]), v => v.l + "\u0001" + v.c)].sort((a, b) => b[1] - a[1]).slice(0, 40).map(([k, n]) => [...k.split("\u0001"), n]) });
  const s3 = { mesi: m3, completi: m3.filter(m => (S.riempiti || []).includes(m) || m >= mesi[mesi.length - 1]).length,
    italia: blocco3(E3.filter(v => v.c === "IT"), v => REG_DI[v.l] || ""), europa: blocco3(E3.filter(v => v.c !== "IT"), v => nomeP[v.c]) };
  writeFileSync(STORICO, JSON.stringify(S) + "\n");
  writeFileSync(STAT, JSON.stringify({ aggiornato: new Date().toISOString(), dal: S.voci.length ? S.voci[0].d : null, mesi, italia: it, europa: eu, reg: REG_DI, paesi: nomeP, s3 }) + "\n");
  console.log(`Archivio: ${S.voci.length} articoli; statistiche: ${IT.length} allagamenti in Italia, ${EU.length} in Europa`);
}

// ---------- mesi passati: Google News mese per mese, con gli stessi filtri ----------
async function riempi(n, tutti) {
  const S = leggiJSON(STORICO, { voci: [] }), fatti = new Set(S.v === 2 ? (S.riempiti || []) : []);
  const o = new Date(), mc = o.toISOString().slice(0, 7), manca = [];
  for (let i = 1; i <= ANNI * 12; i++) { const d = new Date(Date.UTC(o.getUTCFullYear(), o.getUTCMonth() - i, 1)), m = d.toISOString().slice(0, 7); if (m !== mc && !fatti.has(m)) manca.push(m); }
  const scelti = manca.slice(0, n); if (!scelti.length) { console.log("Archivio dei 3 anni completo."); return; }
  for (const m of scelti) {
    const da = new Date(m + "-01T00:00:00Z"), a = new Date(Date.UTC(da.getUTCFullYear(), da.getUTCMonth() + 1, 1)), C = [];
    const per = ` after:${da.toISOString().slice(0, 10)} before:${a.toISOString().slice(0, 10)}`;
    let risposte = 0;
    for (const p of PAESI) for (const q of p.q.slice(0, p.c === "IT" ? 10 : 3)) {
      const L = await cerca(p, q, per); if (L.length) risposte++;
      C.push(...L.filter(x => x.data >= da && x.data < a).map(x => classifica(x, p)).filter(Boolean)); await attesa(900); }
    if (!risposte) { console.log(`${m}: Google News non ha risposto, riprovo al prossimo giro`); break; }
    archivia(C); const S2 = leggiJSON(STORICO, { voci: [] }); S2.riempiti = [...new Set([...(S2.riempiti || []), m])].sort();
    writeFileSync(STORICO, JSON.stringify(S2) + "\n"); archivia([]);
    console.log(`${m}: ${C.length} articoli tenuti`);
  }
}

// ---------- avvio ----------
async function principale() {
  const arg = process.argv.slice(2);
  if (arg[0] === "--prova") {
    const p = PAESI.find(x => x.c === (arg[2] || "IT"));
    const L = leggiRSS(readFileSync(arg[1], "utf8")).map(a => classifica(a, p)).filter(Boolean);
    console.log(JSON.stringify(raggruppa(L), null, 1)); return;
  }
  if (arg[0] === "--storico") { await riempi(+arg[1] || 9, []); return; }
  const tutti = []; let risposte = 0;
  // ogni giro riempie anche qualche mese passato che manca (gli ultimi 3 anni, dal più recente): in pochi giorni l'archivio è completo
  const daRiempire = +process.env.MESI_PASSATI || 12;
  for (const p of PAESI) for (const q of p.q) {
    const L = await cerca(p, q); if (L.length) risposte++;
    const C = L.map(a => classifica(a, p)).filter(Boolean);
    console.log(`${p.c} ${p.hl} «${q}»: ${L.length} articoli, ${C.length} tenuti`);
    tutti.push(...C); await attesa(1200);
  }
  if (!risposte) { console.log("Nessuna fonte ha risposto: lascio il riepilogo di prima."); return; }
  // articoli già visti più di una settimana fa e ripubblicati con una data nuova: fuori
  const vecchi = new Map(leggiJSON(STORICO, { voci: [] }).voci.map(v => [v.k, v.d])), lim7 = new Date(Date.now() - GIORNI * 864e5).toISOString().slice(0, 10);
  const freschi = tutti.filter(a => { const d = vecchi.get(a.c + "|" + chiaveTitolo(a.titolo)); return !d || d >= lim7; });
  const voci = raggruppa(freschi);
  const it = voci.filter(v => v.area === "it").slice(0, 40), eu = voci.filter(v => v.area !== "it").slice(0, 50);
  if (!existsSync("notizie")) mkdirSync("notizie");
  archivia(freschi);
  if (daRiempire > 0) await riempi(daRiempire, []);
  writeFileSync(USCITA, JSON.stringify({ aggiornato: new Date().toISOString(), giorni: GIORNI, italia: it, europa: eu }, null, 1) + "\n");
  console.log(`Scritto ${USCITA}: ${it.length} Italia, ${eu.length} Europa`);
}
if (import.meta.url === `file://${process.argv[1]}`) principale().catch(e => { console.error(e); process.exit(1); });
