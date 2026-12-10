// Rapid Team: riepilogo degli allagamenti degli ultimi 7 giorni in Italia e in Europa.
// Lo fa girare GitHub due volte al giorno (.github/workflows/allagamenti.yml) e scrive notizie/allagamenti.json, che la home legge.
// Fonte: le ricerche di Google News (feed RSS), una per Paese e lingua; se Google non risponde si prova Bing News.
// Solo notizie pubbliche: nel file non ci sono dati dell'azienda.
// Prova senza rete: node strumenti/allagamenti.mjs --prova file.xml IT
import { writeFileSync, readFileSync, mkdirSync, existsSync } from "node:fs";

const GIORNI = 7;
const USCITA = "notizie/allagamenti.json";

// ---------- Paesi, lingue e parole da cercare ----------
const PAESI = [
  { c: "IT", nome: "Italia", hl: "it", area: "it", q: ["case allagate", "allagamenti", "alluvione", "esondazione fiume", "bomba d'acqua", "cantine allagate", "nubifragio", "allerta rossa maltempo"] },
  { c: "FR", nome: "Francia", hl: "fr", q: ["inondations", "maisons inondées", "crue", "vigilance rouge inondation"] },
  { c: "DE", nome: "Germania", hl: "de", q: ["Hochwasser", "Überschwemmung", "Keller überflutet", "Starkregen überflutet"] },
  { c: "AT", nome: "Austria", hl: "de", q: ["Hochwasser", "Überschwemmung", "Keller überflutet"] },
  { c: "CH", nome: "Svizzera", hl: "de", q: ["Hochwasser", "Überschwemmung"] },
  { c: "ES", nome: "Spagna", hl: "es", q: ["inundaciones", "viviendas inundadas", "riada", "DANA inundaciones"] },
  { c: "PT", nome: "Portogallo", hl: "pt-PT", ceid: "PT:pt-150", q: ["inundações", "casas inundadas", "cheias"] },
  { c: "BE", nome: "Belgio", hl: "fr", q: ["inondations"] },
  { c: "BE", nome: "Belgio", hl: "nl", q: ["wateroverlast", "overstroming"] },
  { c: "NL", nome: "Paesi Bassi", hl: "nl", q: ["wateroverlast", "overstroming"] },
  { c: "GB", nome: "Regno Unito", hl: "en-GB", ceid: "GB:en", q: ["homes flooded", "flooding", "flood warning"] },
  { c: "IE", nome: "Irlanda", hl: "en-IE", ceid: "IE:en", q: ["flooding", "homes flooded"] },
];

// ---------- riconoscimento ----------
const ACQUA = /allag|idrogeolog|rischio idraulico|piena del|piene|alluvion|esond|inond|nubifrag|bomba d.acqua|acqua alta|crue|submerg|hochwasser|überschwemm|überflut|unterspült|starkregen|inunda|riada|anega|\bdana\b|cheias|alagad|overstroom|overstrom|wateroverlast|ondergelopen|flood/i;
// cose che non sono allagamenti veri (sport, modi di dire, film…)
const NO = new RegExp("(?<![\\p{L}])(?:" + String.raw`riada humana|casa cheia|partit|stadio|calcio|serie a|campionato|match|spiel|bundesliga|fußball|fútbol|futebol|liga|fc|premier league|rugby|inondat[oi] di (?:richiest|messagg|chiamat|telefonat)|inundad[oa]s? de (?:llamad|mensaj)|flooded with (?:calls|requests|messages|orders)|flood of (?:calls|requests|messages|orders)|film|serie tv|borsa|mercati finanziari|criptovalut` + ")", "iu");
// fuori dall'Europa: si scarta
const FUORI = new RegExp("(?<![\\p{L}])(?:" + String.raw`paraguay|paraguai|uruguay|uruguai|prefeitura|porto alegre|rio grande do sul|santa catarina|minas gerais|paraná|pernambuco|nicaragua|costa rica|panamá|panama|el salvador|république dominicaine|dominican|méxico|mexico|messico|ecuador|equador|brasil|brazil|colombia|perú|peru|chile|argentin|venezuela|bolivia|guatemala|honduras|cuba|california|texas|florida|new york|stati uniti|estados unidos|états-unis|usa|canad|australi|nuova zelanda|new zealand|indonesi|filippine|philippin|malesia|malaysia|vietnam|thailand|tailandia|india|pakistan|bangladesh|cina|china|chine|japan|giappone|japón|corea|korea|nigeria|kenya|sudan|somalia|sudafrica|south africa|marocco|marruecos|maroc|tunisi|egitto|egypt|libia|libya|turchia|türkei|turquía|iran|iraq|afghanistan|saudi|emirati|dubai|qatar|israel|gaza|libano|lebanon|siria|syria|madagascar|mozambico|angola|congo|haiti|puerto rico|caraibi|caribe|hawaii|alaska|são paulo|rio de janeiro|bahia|quito|lima|bogotá|bogota|santiago de chile|buenos aires|cdmx|tijuana|acapulco|monterrey|jakarta|manila|mumbai|karachi|dacca|dhaka|hong kong|taiwan|sri lanka|nepal` + ")", "iu");

// deve essere un fatto successo adesso (allagato, esondato, evacuati, soccorsi, allerta…)…
const EVENTO = /allagat|allagamenti|sommers|esondat|straripat|inondat|evacuat|sfollat|nubifrag|bomba d.acqua|acqua alta|tracimat|soccors|vigili del fuoco|allerta|inondé|sous les eaux|submerg|débord|évacu|vigilance|en crue|überflutet|überschwemmt|vollgelaufen|unter wasser|evakui|land unter|warnung|inundad|anegad|desbordad|desaloj|evacuad|tromba de agua|deja inundaciones|aviso|alerta|inundou|inundam|alagad|arrast|enxurrad|ondergelopen|overstroomd|wateroverlast|flooded|under water|submerged|evacuated|rescued|flood warning|flood alert|burst (?:its|their) banks/i;
// …e non un articolo su anniversari, lavori, fondi, rischio, case in vendita, assicurazioni, livelli dei fiumi del giorno
const NOEVENTO = new RegExp("(?<![\\p{L}])(?:" + String.raw`indemnis|pipit|alcalde|afirma|attend des|canalis|kapotte leiding|waterleiding|tubatur|condott|rottura|burst (?:water )?main|faut-il|anticipe|je vous|quartier|pratiques|contro gli allagamenti|interventi contro|rinviato a giudizio|sentenza|esposto|protesta|stipendi|piazza|piano da|ingegneri|fonds|aide|résilience|préparation|testent|protéger|protection|comment|priorités|avis|médaill|nappes|ayudas|subvencion|actuaci|prevenir|reforzar|seguridad frente|manual|propõe|apoio|solidariedade|ponto de situação|plano|exposição|cartaz|aanpak|woz|loos alarm|government|failing|funding|new kit|prepared|wetlands|green groups|wasserwehr|katastrophenfall|wie sich|warum|anni (?:dall|da|fa)|anniversari|ricord|commemor|mostra|libro|workshop|convegno|progett|lavori|cantier|fondi|milioni|stanziat|finanziament|indennizz|ristori|bando|piano (?:di|per|contro)|prevenzion|rischio(?! idrogeolog| idraulic)|mitig|vasca|paratie|carte del|mappa|studio|assicura|graduatori|alloggi|immobil|in vendita|ans après|anniversaire|livre|exposition|projet|travaux|millions|aide exceptionnelle|prévention|plan d|risque|à vendre|achat|exercice|aménagement|catastrophe naturelle|inondable|pegel|wasserstand|hochwasserschutz|millionen|projekt|jahre nach|jahrestag|versicherung|obras|millones|plan de|prevención|reconstrucci|riesgo|aniversario|años de|homolog|defensas|limpieza|milhões|livro|prevenção|proteção|flood risk|at risk|risk of|defences|defenses|scheme|resilience|strategy|insurance|homes built|plans for|planning|mapped|millions|£|€|anniversary|years after|years since|homeowners|flood-prone|prone|could|why|how to|inside` + ")", "iu");

const TIPI = [
  // [gravità, tipo, parole]
  ["ALTA", "EDIFICI", /\bcase\b|casa allagat|abitazion|appartament|palazz|cantin|scantinat|garage|box auto|autorimess|negoz|attività commerciali|aziend|capannon|scuol|ospedal|edifici|piano terra|famiglie|evacuat|sfollat|maisons|habitations|logements|caves\b|sous-sols?|commerces|entreprises|écoles|évacu|sinistrés|keller|häuser|wohnungen|gebäude|geschäfte|tiefgarage|schule|evakui|viviendas|casas|bajos|garajes|sótanos|comercios|negocios|colegios|desalojad|evacuad|habitações|moradias|caves|garagens|lojas|escolas|desalojad|huizen|woningen|kelders|winkels|scholen|geëvacueerd|homes|houses|properties|businesses|basements|schools|evacuat/i],
  ["MEDIA", "STRADE", /strad|sottopass|viabilità|autostrad|ferrovi|treni|auto\b|automobil|frana|ponte|routes?\b|autoroute|voitures?|véhicules|pont\b|sncf|trains?\b|straße|strassen|autobahn|unterführung|autos?\b|bahn\b|brücke|carreteras?|calles|coches|vehículos|autopista|trenes|estradas|carros|viaturas|comboios|wegen|straten|snelweg|tunnel|roads?\b|motorway|cars?\b|vehicles|railway|bridge/i],
  ["ALLERTA", "PREVISIONI", /allerta|avviso meteo|vigilance|alerte|warnung|warnstufe|alerta|aviso|waarschuwing|code (?:oranje|rood)|flood warning|weather warning|met office|yellow warning|amber warning|red warning/i],
];

// luoghi riconoscibili nei titoli, per Paese (capoluoghi, regioni, città principali)
const LUOGHI = {
  IT: "Abruzzo,Basilicata,Calabria,Campania,Emilia-Romagna,Emilia,Romagna,Friuli,Lazio,Liguria,Lombardia,Marche,Molise,Piemonte,Puglia,Sardegna,Sicilia,Toscana,Trentino,Alto Adige,Umbria,Valle d'Aosta,Veneto,Agrigento,Alessandria,Ancona,Aosta,Arezzo,Ascoli Piceno,Asti,Avellino,Bari,Barletta,Belluno,Benevento,Bergamo,Biella,Bologna,Bolzano,Brescia,Brindisi,Cagliari,Caltanissetta,Campobasso,Caserta,Catania,Catanzaro,Chieti,Como,Cosenza,Cremona,Crotone,Cuneo,Enna,Fermo,Ferrara,Firenze,Foggia,Forlì,Cesena,Frosinone,Genova,Gorizia,Grosseto,Imperia,Isernia,La Spezia,L'Aquila,Latina,Lecce,Lecco,Livorno,Lodi,Lucca,Macerata,Mantova,Massa,Carrara,Matera,Messina,Milano,Modena,Monza,Napoli,Novara,Nuoro,Oristano,Padova,Palermo,Parma,Pavia,Perugia,Pesaro,Urbino,Pescara,Piacenza,Pisa,Pistoia,Pordenone,Potenza,Prato,Ragusa,Ravenna,Reggio Calabria,Reggio Emilia,Rieti,Rimini,Roma,Rovigo,Salerno,Sassari,Siena,Siracusa,Sondrio,Taranto,Teramo,Terni,Torino,Trapani,Trento,Treviso,Trieste,Udine,Varese,Venezia,Mestre,Verbania,Vercelli,Verona,Vibo Valentia,Vicenza,Viterbo,Faenza,Lugo,Imola,Cesenatico,Riccione,Senigallia,Olbia,Sanremo,Savona,Chiavari,Rapallo,Viareggio,Empoli,Fiumicino,Ostia,Civitavecchia,Ischia,Sorrento,Amalfi,Giugliano,Torre del Greco,Castellammare,Gela,Marsala,Lamezia,Bassano,Legnano,Busto Arsizio,Sesto San Giovanni,Seveso,Cinisello,Bollate,San Marino",
  FR: "Paris,Île-de-France,Marseille,Lyon,Toulouse,Nice,Nantes,Montpellier,Strasbourg,Bordeaux,Lille,Rennes,Reims,Toulon,Grenoble,Dijon,Angers,Nîmes,Clermont-Ferrand,Le Havre,Brest,Tours,Amiens,Limoges,Perpignan,Metz,Besançon,Orléans,Rouen,Mulhouse,Caen,Nancy,Avignon,Cannes,Antibes,Menton,Ajaccio,Bastia,Corse,Bretagne,Normandie,Occitanie,Provence,Var,Gard,Hérault,Aude,Alpes-Maritimes,Bouches-du-Rhône,Vaucluse,Gironde,Landes,Pyrénées,Savoie,Haute-Savoie,Isère,Rhône,Loire,Charente,Vendée,Finistère,Morbihan,Pas-de-Calais,Nord,Somme,Ardèche,Drôme,Alsace,Lorraine,Bourgogne,Aquitaine,Hauts-de-France,Grand Est,Seine,Marne,Oise,Yvelines,Essonne",
  DE: "Bayern,Baden-Württemberg,Berlin,Brandenburg,Bremen,Hamburg,Hessen,Niedersachsen,Mecklenburg,Nordrhein-Westfalen,NRW,Rheinland-Pfalz,Saarland,Sachsen,Sachsen-Anhalt,Schleswig-Holstein,Thüringen,München,Köln,Frankfurt,Stuttgart,Düsseldorf,Dortmund,Essen,Leipzig,Dresden,Hannover,Nürnberg,Duisburg,Bochum,Wuppertal,Bielefeld,Bonn,Münster,Karlsruhe,Mannheim,Augsburg,Wiesbaden,Mainz,Freiburg,Regensburg,Passau,Würzburg,Ingolstadt,Ulm,Heidelberg,Koblenz,Trier,Aachen,Kiel,Lübeck,Rostock,Magdeburg,Erfurt,Kassel,Saarbrücken,Ahrtal,Rosenheim,Allgäu,Bodensee,Rhein,Donau,Elbe,Mosel",
  AT: "Wien,Niederösterreich,Oberösterreich,Steiermark,Kärnten,Salzburg,Tirol,Vorarlberg,Burgenland,Graz,Linz,Innsbruck,Klagenfurt,Villach,Wels,St. Pölten,Dornbirn,Bregenz,Steyr,Leoben,Krems,Wiener Neustadt",
  CH: "Zürich,Bern,Basel,Genf,Genève,Lausanne,Luzern,St. Gallen,Lugano,Tessin,Ticino,Wallis,Valais,Graubünden,Aargau,Thurgau,Solothurn,Freiburg,Fribourg,Schwyz,Zug,Uri,Glarus,Neuchâtel,Jura,Sion,Chur,Winterthur,Biel",
  ES: "Andalucía,Aragón,Asturias,Baleares,Mallorca,Ibiza,Menorca,Canarias,Cantabria,Castilla-La Mancha,Castilla y León,Cataluña,Catalunya,Extremadura,Galicia,La Rioja,Madrid,Murcia,Navarra,País Vasco,Euskadi,Valencia,Comunitat Valenciana,Alicante,Castellón,Barcelona,Girona,Tarragona,Lleida,Sevilla,Málaga,Córdoba,Granada,Almería,Cádiz,Huelva,Jaén,Zaragoza,Huesca,Teruel,Bilbao,Vizcaya,Bizkaia,Gipuzkoa,San Sebastián,Álava,Vitoria,Santander,Oviedo,Gijón,A Coruña,Vigo,Pontevedra,Lugo,Ourense,Salamanca,Valladolid,Burgos,León,Toledo,Albacete,Cuenca,Guadalajara,Ciudad Real,Badajoz,Cáceres,Pamplona,Logroño,Palma,Cartagena,Lorca,Elche,Benidorm,Gandía,Torrevieja,Marbella",
  PT: "Lisboa,Porto,Braga,Coimbra,Aveiro,Faro,Algarve,Setúbal,Leiria,Viseu,Évora,Beja,Santarém,Guarda,Bragança,Vila Real,Viana do Castelo,Castelo Branco,Portalegre,Madeira,Funchal,Açores,Ponta Delgada,São Miguel,Amadora,Sintra,Cascais,Almada,Gaia,Matosinhos,Guimarães,Odivelas,Loures",
  BE: "Bruxelles,Brussel,Brussels,Wallonie,Wallonië,Flandre,Vlaanderen,Liège,Luik,Namur,Charleroi,Mons,Tournai,Verviers,Antwerpen,Anvers,Gent,Gand,Brugge,Bruges,Leuven,Louvain,Mechelen,Hasselt,Limburg,Luxembourg,Ostende,Oostende,Kortrijk,Aalst",
  NL: "Amsterdam,Rotterdam,Den Haag,Utrecht,Eindhoven,Groningen,Tilburg,Almere,Breda,Nijmegen,Arnhem,Haarlem,Maastricht,Leiden,Zwolle,Deventer,Venlo,Roermond,Limburg,Gelderland,Brabant,Noord-Brabant,Zeeland,Friesland,Drenthe,Overijssel,Flevoland,Noord-Holland,Zuid-Holland,Valkenburg,Maas",
  GB: "London,England,Scotland,Wales,Northern Ireland,Manchester,Birmingham,Leeds,Liverpool,Sheffield,Bristol,Newcastle,Nottingham,Leicester,Glasgow,Edinburgh,Aberdeen,Dundee,Cardiff,Swansea,Belfast,York,Yorkshire,Lancashire,Cumbria,Devon,Cornwall,Somerset,Dorset,Kent,Sussex,Surrey,Essex,Norfolk,Suffolk,Cambridgeshire,Oxford,Oxfordshire,Gloucestershire,Worcestershire,Shropshire,Herefordshire,Lincolnshire,Derbyshire,Northumberland,Durham,Hampshire,Wiltshire,Berkshire,Cheshire,Staffordshire,Northamptonshire,Exeter,Plymouth,Carlisle,Hull,Doncaster,Worcester,Shrewsbury,Gloucester,Tewkesbury",
  IE: "Dublin,Cork,Galway,Limerick,Waterford,Kerry,Clare,Mayo,Sligo,Donegal,Kilkenny,Wexford,Wicklow,Meath,Kildare,Louth,Tipperary,Offaly,Westmeath,Roscommon,Leitrim,Cavan,Monaghan,Laois,Longford,Carlow,Athlone,Drogheda,Dundalk,Ennis,Tralee,Killarney",
};
const norm = s => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const RX_LUOGHI = Object.fromEntries(Object.entries(LUOGHI).map(([c, l]) => {
  const v = [...new Set(l.split(",").map(x => x.trim()).filter(Boolean))].sort((a, b) => b.length - a.length);
  return [c, v.map(x => [x, new RegExp("(?:^|[^\\p{L}])" + norm(x).replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(?![\\p{L}])", "u")])];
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
async function cerca(p, q) {
  const lang = p.hl.split("-")[0], ceid = p.ceid || `${p.c}:${lang}`;
  const g = `https://news.google.com/rss/search?q=${encodeURIComponent(q + " when:" + GIORNI + "d")}&hl=${p.hl}&gl=${p.c}&ceid=${ceid}`;
  let xml = await scarica(g);
  if (xml && /<item\b/i.test(xml)) return leggiRSS(xml);
  const b = `https://www.bing.com/news/search?q=${encodeURIComponent(q)}&format=rss&setlang=${lang}&cc=${p.c}`;
  xml = await scarica(b);
  return xml ? leggiRSS(xml) : [];
}

// ---------- classificazione e raggruppamento ----------
function classifica(a, p) {
  const t = a.titolo + " " + a.desc;
  if (!ACQUA.test(a.titolo) || !EVENTO.test(a.titolo) || NOEVENTO.test(a.titolo) || NO.test(a.titolo) || FUORI.test(a.titolo)) return null;
  const luogo = luogoDi(a.titolo, p.c) || luogoDi(a.desc, p.c); if (!luogo) return null; // il riepilogo è per località: senza un luogo riconoscibile non serve
  let gravita = "MEDIA", tipo = "TERRITORIO";
  for (const [g, ti, rx] of TIPI) if (rx.test(a.titolo) || (g !== "ALLERTA" && rx.test(a.desc))) { gravita = g; tipo = ti; break; }
  return { ...a, gravita, tipo, paese: p.nome, c: p.c, area: p.area || "eu", luogo };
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

// ---------- avvio ----------
async function principale() {
  const arg = process.argv.slice(2);
  if (arg[0] === "--prova") {
    const p = PAESI.find(x => x.c === (arg[2] || "IT"));
    const L = leggiRSS(readFileSync(arg[1], "utf8")).map(a => classifica(a, p)).filter(Boolean);
    console.log(JSON.stringify(raggruppa(L), null, 1)); return;
  }
  const tutti = []; let risposte = 0;
  for (const p of PAESI) for (const q of p.q) {
    const L = await cerca(p, q); if (L.length) risposte++;
    const C = L.map(a => classifica(a, p)).filter(Boolean);
    console.log(`${p.c} ${p.hl} «${q}»: ${L.length} articoli, ${C.length} tenuti`);
    tutti.push(...C); await attesa(1200);
  }
  if (!risposte) { console.log("Nessuna fonte ha risposto: lascio il riepilogo di prima."); return; }
  const voci = raggruppa(tutti);
  const it = voci.filter(v => v.area === "it").slice(0, 40), eu = voci.filter(v => v.area !== "it").slice(0, 50);
  if (!existsSync("notizie")) mkdirSync("notizie");
  writeFileSync(USCITA, JSON.stringify({ aggiornato: new Date().toISOString(), giorni: GIORNI, italia: it, europa: eu }, null, 1) + "\n");
  console.log(`Scritto ${USCITA}: ${it.length} Italia, ${eu.length} Europa`);
}
if (import.meta.url === `file://${process.argv[1]}`) principale().catch(e => { console.error(e); process.exit(1); });
