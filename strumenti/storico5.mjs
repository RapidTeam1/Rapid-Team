// Rapid Team: storico degli allagamenti negli ultimi 5 anni, dall'archivio di notizie GDELT (gdeltproject.org, gratuito, dal 2017).
// Per ogni zona (Italia, regioni, città italiane, Paesi europei, città europee più colpite) chiede a GDELT quanti articoli al giorno
// parlano di allagamenti in quella zona e li somma per mese. Lo fa girare GitHub una volta al mese (.github/workflows/storico5.yml).
// Scrive notizie/storico5-allagamenti.json. È un'indicazione (quanto se ne parla), non un dato ufficiale.
import { writeFileSync, readFileSync } from "node:fs";
import { PAESI, LUOGHI, REGIONI_IT } from "./allagamenti.mjs";

const USCITA = "notizie/storico5-allagamenti.json", ANNI = 5;
const attesa = ms => new Promise(r => setTimeout(r, ms));
const leggi = (f, d) => { try { return JSON.parse(readFileSync(f, "utf8")); } catch (e) { return d; } };

// parole per lingua e Paese di pubblicazione (nomi dei Paesi come li vuole GDELT)
const PAROLE = {
  it: '(allagamenti OR allagata OR allagate OR allagato OR nubifragio OR esondazione OR esondato OR alluvione)',
  fr: '(inondations OR inondation OR inondées OR inondée OR "pluies torrentielles" OR crue)',
  de: '(Hochwasser OR Überschwemmung OR überflutet OR Sturzflut OR Starkregen)',
  es: '(inundaciones OR inundación OR inundadas OR inundado OR riada OR "tromba de agua")',
  pt: '(inundações OR inundação OR inundadas OR cheias OR alagamentos)',
  nl: '(wateroverlast OR overstroming OR overstromingen)',
  en: '(flooding OR flooded OR "flash flood" OR "flood warning")',
  pl: '(powódź OR podtopienia OR zalane OR ulewa)',
};
const FONTE = { IT: ["italy", "italian", "it"], FR: ["france", "french", "fr"], DE: ["germany", "german", "de"], AT: ["austria", "german", "de"], CH: ["switzerland", "german", "de"],
  ES: ["spain", "spanish", "es"], PT: ["portugal", "portuguese", "pt"], BE: ["belgium", "french", "fr"], NL: ["netherlands", "dutch", "nl"], GB: ["unitedkingdom", "english", "en"],
  IE: ["ireland", "english", "en"], PL: ["poland", "polish", "pl"] };
// nomi di città che sono anche parole comuni: si toglie il caso sbagliato
const ESCLUDI = { Latina: '-"america latina"', Prato: '-"prato inglese"', Massa: '-"in massa"', Fermo: '-"fermo restando"', Como: "", Lugo: "", Imola: "" };

const virg = n => /\s/.test(n) ? `"${n}"` : n;
function domanda(c, luoghi) {
  const [paese, lingua, l] = FONTE[c];
  const dove = luoghi.length ? (luoghi.length === 1 ? virg(luoghi[0]) : "(" + luoghi.map(virg).join(" OR ") + ")") : "";
  return [PAROLE[l], dove, ...(luoghi.map(x => ESCLUDI[x] || "")), `sourcecountry:${paese}`, `sourcelang:${lingua}`].filter(Boolean).join(" ");
}

const oggi = new Date(), inizio = new Date(Date.UTC(oggi.getUTCFullYear() - ANNI, oggi.getUTCMonth() + 1, 1));
const MESI = []; for (let d = new Date(inizio); d <= oggi; d.setUTCMonth(d.getUTCMonth() + 1)) MESI.push(d.toISOString().slice(0, 7));
const t14 = d => d.toISOString().replace(/[-:T]/g, "").slice(0, 14);

async function gdelt(q) {
  const url = "https://api.gdeltproject.org/api/v2/doc/doc?format=json&mode=timelinevolraw&timelinesmooth=0"
    + "&startdatetime=" + t14(inizio) + "&enddatetime=" + t14(oggi) + "&query=" + encodeURIComponent(q);
  for (let i = 0; i < 4; i++) {
    try { const r = await fetch(url, { headers: { "User-Agent": "RapidTeam/1.0 (+https://rapidteam1.github.io/Rapid-Team/)" } });
      const txt = await r.text();
      if (r.ok && txt.trim().startsWith("{")) { const j = JSON.parse(txt); return ((j.timeline || [])[0] || {}).data || []; }
      console.log("  risposta", r.status, txt.slice(0, 120).replace(/\s+/g, " "));
    } catch (e) { console.log("  errore", e.message); }
    await attesa(20000 * (i + 1));
  }
  return null;
}
// articoli per mese e giorni «con allagamenti» (almeno 2 articoli in quel giorno)
function perMese(dati) {
  const a = MESI.map(() => 0), g = MESI.map(() => 0), idx = Object.fromEntries(MESI.map((m, i) => [m, i]));
  for (const x of dati) { const d = String(x.date || ""), m = d.slice(0, 4) + "-" + d.slice(4, 6), i = idx[m], v = +x.value || 0;
    if (i == null) continue; a[i] += v; if (v >= 2) g[i]++; }
  return { a, g };
}

async function principale() {
  const prima = leggi(USCITA, { zone: {} }), zone = {};
  const lista = [];
  const nomeP = Object.fromEntries(PAESI.map(p => [p.c, p.nome]));
  for (const c of Object.keys(FONTE)) lista.push({ k: c, n: nomeP[c], c, t: "paese", luoghi: [] });
  const REG_NOMI = new Set(Object.keys(REGIONI_IT));
  for (const [r, l] of Object.entries(REGIONI_IT)) { if (r === "San Marino") continue;
    const citta = l.split(",").filter(x => x !== r && !/^(Emilia|Romagna|Friuli|Trentino|Alto Adige)$/.test(x)).slice(0, 7);
    lista.push({ k: "IT|r|" + r, n: r, c: "IT", t: "regione", luoghi: [r.replace("-", " "), ...citta] }); }
  const soloNome = x => x.split("=")[0];
  const cittaIT = [...new Set(LUOGHI.IT.split(",").map(soloNome).filter(x => !REG_NOMI.has(x) && !/^(Emilia|Romagna|Friuli|Trentino|Alto Adige|Mestre|San Marino)$/.test(x)))];
  for (const x of cittaIT) lista.push({ k: "IT|" + x, n: x, c: "IT", t: "citta", luoghi: [x] });
  // città europee: le 40 più colpite negli ultimi 12 mesi secondo il riepilogo delle notizie
  const st = leggi("notizie/statistiche-allagamenti.json", {});
  for (const [l, , c] of ((st.europa || {}).luoghi || []).slice(0, 40)) if (FONTE[c] && l && l !== nomeP[c]) lista.push({ k: c + "|" + l, n: l, c, t: "citta", luoghi: [l] });

  let ok = 0, no = 0;
  for (const z of lista) {
    const q = domanda(z.c, z.luoghi), dati = await gdelt(q);
    if (dati) { const { a, g } = perMese(dati); zone[z.k] = { n: z.n, c: z.c, t: z.t, a, g }; ok++; console.log(`${z.k}: ${a.reduce((x, y) => x + y, 0)} articoli, ${g.reduce((x, y) => x + y, 0)} giorni`); }
    else { no++; if (prima.zone && prima.zone[z.k]) zone[z.k] = prima.zone[z.k]; console.log(`${z.k}: GDELT non ha risposto (tengo i dati di prima)`); }
    await attesa(6000); // GDELT chiede al massimo una domanda ogni 5 secondi
  }
  if (!ok) { console.log("GDELT non ha risposto: lascio il file di prima."); return; }
  writeFileSync(USCITA, JSON.stringify({ aggiornato: new Date().toISOString(), fonte: "GDELT", mesi: MESI, zone }) + "\n");
  console.log(`Scritto ${USCITA}: ${ok} zone aggiornate, ${no} senza risposta`);
}
principale().catch(e => { console.error(e); process.exit(1); });
