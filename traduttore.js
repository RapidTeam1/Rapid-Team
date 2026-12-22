/* Rapid Team: Traduttore (v125, #traduttore). Traduce mentre si scrive, una riga alla volta: le righe già tradotte restano in memoria e non si ripagano.
   Motore: il traduttore interno di Chrome/Edge (gratis, niente da configurare). Solo dove manca (es. iPhone) prova Google Cloud Translation con la chiave della mappa, se attivo.
   Glossario: config.glossario = [{ it, en, fr, de, es, pt }], config.non_tradurre = "CLICK, MODERNA, …". Niente di ciò che si scrive viene salvato su GitHub. */
(() => {
"use strict";
let CTX, lavora, salvaConfig, toast; // arrivano da index.html a ogni apertura
const LING = [["en", "Inglese", "Hello"], ["fr", "Francese", "Bonjour"], ["de", "Tedesco", "Guten Tag"], ["es", "Spagnolo", "Hola"], ["pt", "Portoghese", "Olá"], ["it", "Italiano", "Ciao"]];
const NOME = Object.fromEntries(LING.map(([k, n]) => [k, n])), VOCE = { en: "en-GB", fr: "fr-FR", de: "de-DE", es: "es-ES", pt: "pt-PT", it: "it-IT" };
const GLOSS0 = [
  { it: "dispositivi antiallagamento", de: "Hochwasserschutzsysteme" }, { it: "dispositivo antiallagamento", de: "Hochwasserschutzsystem" },
  { it: "dispositivi", de: "Systeme" }, { it: "dispositivo", de: "System" }, { it: "colonna d'unione", fr: "poteau d'union" }];
const FISSI0 = "RAPID, CLICK, MODERNA, CLOSE, FULL, CLEAR, GATE, MOD, MODU, TORRICELLI";
// inglese britannico: Google risponde spesso con la grafia americana
const UK = [["aluminum", "aluminium"], ["color", "colour"], ["colors", "colours"], ["center", "centre"], ["centers", "centres"], ["meter", "metre"], ["meters", "metres"], ["centimeters", "centimetres"], ["millimeters", "millimetres"], ["catalog", "catalogue"], ["gray", "grey"], ["customize", "customise"], ["customized", "customised"], ["organize", "organise"], ["organized", "organised"], ["specialized", "specialised"], ["favorite", "favourite"]];
const S = { a: "en", tutte: false, da: "it", mem: new Map(), giro: 0, stop: null, t: 0, google: true, err: {}, esce: {}, pronto: false, cambi: 0 };
const el = i => document.getElementById(i), esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const calmo = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const gloss = () => Array.isArray(CTX.config.glossario) ? CTX.config.glossario : GLOSS0;
const fissi = () => String(CTX.config.non_tradurre == null ? FISSI0 : CTX.config.non_tradurre).split(",").map(x => x.trim()).filter(Boolean);
const re = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/['’]/g, "['’]");

/* ---------- stile ---------- */
const CSS = `
#v-trad{--spr:linear(0,.009,.035 2.1%,.141,.281 6.7%,.723 12.9%,.938 16.7%,1.017,1.045,1.049 24.3%,1.026 31.2%,1.004 38.5%,.998 45%,1)}
.trd{display:grid;gap:16px;padding-top:18px;padding-bottom:40px}
.trl{position:relative;display:flex;gap:2px;padding:5px;border-radius:999px;background:var(--gl);border:1px solid var(--gl-b);box-shadow:var(--gl-o);overflow-x:auto;scrollbar-width:none;max-width:100%;justify-self:start}
.trl::-webkit-scrollbar{display:none}
.trl button{position:relative;z-index:1;flex:none;font:inherit;font-size:15px;font-weight:600;min-height:44px;padding:0 18px;border:0;border-radius:999px;background:none;color:var(--mut);cursor:pointer;transition:color .2s,transform .12s ease-out}
.trl button[aria-pressed=true]{color:#fff}.trl button:active{transform:scale(.95)}
.trl i{position:absolute;left:0;top:5px;bottom:5px;width:10px;border-radius:999px;background:var(--red);box-shadow:0 4px 14px color-mix(in srgb,var(--red) 38%,transparent);transform-origin:0 50%;transition:transform .62s var(--spr),width .62s var(--spr)}
.tr2{display:grid;gap:16px;grid-template-columns:minmax(0,1fr);position:relative}
@media(min-width:820px){.tr2{grid-template-columns:repeat(2,minmax(0,1fr))}}
.trp{position:relative;display:flex;flex-direction:column;min-height:clamp(230px,54vh,620px);padding:18px 20px 14px;border-radius:26px;background:var(--gl);border:1px solid var(--gl-b);box-shadow:var(--gl-o);overflow:hidden}
.trp.usc{background:var(--gl-f)}
.trh{display:flex;align-items:center;gap:8px;min-height:30px;font-size:14px;font-weight:600;color:var(--mut)}
.trh b{color:var(--ink);font-weight:650}
.trp textarea,.tro{flex:1;width:100%;margin:8px 0;padding:0;border:0;background:none;color:var(--ink);font:inherit;font-size:clamp(18px,1.5vw,23px);line-height:1.45;letter-spacing:-.008em;resize:none;outline:0}
.trp:focus-within{border-color:color-mix(in srgb,var(--blu) 55%,transparent)}
.trp textarea::placeholder{color:var(--mut);opacity:.75}
.tro{white-space:pre-wrap;overflow-wrap:anywhere;overflow:auto;user-select:text}
.tro span{display:inline-block;white-space:pre-wrap}.tro span.nu{animation:trw .5s var(--molla,cubic-bezier(.32,.72,0,1)) backwards;animation-delay:calc(var(--i)*13ms)}
.tro mark{background:none;color:inherit;text-decoration:underline;text-decoration-color:var(--red);text-decoration-thickness:2px;text-underline-offset:4px}
@keyframes trw{from{opacity:0;transform:translateY(.45em) scale(.97);filter:blur(7px)}}
.trs{position:absolute;left:20px;bottom:70px;font-size:clamp(44px,6.4vw,104px);font-weight:700;letter-spacing:-.045em;line-height:1;color:color-mix(in srgb,var(--ink) 9%,transparent);pointer-events:none;transition:opacity .25s,transform .5s var(--spr)}
.trs.via{opacity:0;transform:translateY(24px) scale(.96)}.trs.nu{animation:trsal .7s var(--spr) backwards}
@keyframes trsal{from{opacity:0;transform:translateY(40px) scale(.92)}}
.trp.lav::after{content:"";position:absolute;inset:0;pointer-events:none;background:linear-gradient(105deg,transparent 35%,color-mix(in srgb,var(--blu) 13%,transparent) 50%,transparent 65%);animation:trluce 1.05s cubic-bezier(.45,0,.55,1) infinite}
@keyframes trluce{from{transform:translateX(-100%)}to{transform:translateX(100%)}}
.trb{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.trb button,.trgo{font:inherit;font-size:14.5px;font-weight:600;min-height:44px;padding:0 16px;border-radius:14px;border:1px solid var(--gl-b);background:var(--gl-f);color:var(--ink);cursor:pointer;transition:transform .12s ease-out,background .2s,color .2s,opacity .2s}
.trb button:active,.trgo:active{transform:scale(.95)}.trb button:disabled{opacity:.4;cursor:default}
.trb .pri{background:var(--red);border-color:var(--red);color:#fff}.trb .pri.ok{background:var(--ok);border-color:var(--ok)}
.trb small{margin-left:auto;font-size:13px;color:var(--mut);font-variant-numeric:tabular-nums}
#v-trad button:focus-visible{outline:3px solid var(--blu);outline-offset:2px}
.trx{position:absolute;left:50%;top:50%;z-index:3;width:52px;height:52px;margin:-26px 0 0 -26px;border-radius:50%;border:1px solid var(--gl-b);background:var(--bg);color:var(--ink);box-shadow:0 8px 26px rgba(20,30,60,.2);display:grid;place-items:center;cursor:pointer;transition:transform .12s ease-out}
.trx:active{transform:scale(.9)}.trx svg{transition:transform .6s var(--spr)}
@media(min-width:820px){.trx svg{rotate:0deg}}@media(max-width:819px){.trx svg{rotate:90deg}}
.trg{display:grid;gap:14px;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));align-content:start}
.trg .trp{min-height:170px;animation:trcar .6s var(--spr) backwards;animation-delay:calc(var(--n)*55ms)}.trg .tro{font-size:17px}
@keyframes trcar{from{opacity:0;transform:translateY(34px) scale(.94)}}
.trst{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin:2px 0 12px;font-size:14px;line-height:1.4;color:var(--mut)}.trst[hidden]{display:none}.trst span{flex:1 1 150px}.trst b{color:var(--ink)}.trst progress{width:100%;height:8px;accent-color:var(--red)}
.trgl summary{cursor:pointer;font-weight:650;min-height:44px;display:flex;align-items:center}
.trgl .r{display:grid;grid-template-columns:repeat(6,minmax(96px,1fr)) auto;gap:6px;margin-bottom:6px}.trgl .sc{overflow-x:auto}.trgl .r span{font-size:13px;color:var(--mut);font-weight:600}
#trv{position:fixed;inset:0;z-index:300;display:grid;place-items:center;padding:7vmin;background:var(--red);color:#fff;font-weight:700;letter-spacing:-.025em;line-height:1.16;text-align:center;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere;cursor:pointer}
#trv[hidden]{display:none}
@media(max-width:819px){.trd{padding-top:12px}.trp{min-height:34vh;border-radius:22px;padding:14px 16px 12px}.tr2{gap:10px}.trs{bottom:122px}.trx{position:relative;left:auto;top:auto;margin:-28px auto;width:48px;height:48px}}
@media(max-width:1099px){html.con-side .tabbar:not([hidden]){grid-template-columns:repeat(6,minmax(0,1fr))}}
@media(min-width:1100px){.trp,.trl{-webkit-backdrop-filter:blur(30px) saturate(180%);backdrop-filter:blur(30px) saturate(180%)}}
@media(prefers-reduced-transparency:reduce){.trp,.trl{background:var(--bg)!important;backdrop-filter:none}}
@media(prefers-reduced-motion:reduce){#v-trad *{animation:none!important;transition:none!important}}`;

/* ---------- glossario: le parole decise restano come le avete scritte ---------- */
function regole(a, da){
  const R = fissi().map(f => ({ r: new RegExp("(?<![\\p{L}\\p{N}])" + re(f) + "(?![\\p{L}\\p{N}])", "gu"), v: () => f, l: f.length + 100 }));
  for (const g of gloss()) { const s = g[da], t = g[a]; if (!s || !t || da === a) continue;
    R.push({ r: new RegExp("(?<![\\p{L}\\p{N}])" + re(s) + "(?![\\p{L}\\p{N}])", "giu"), v: () => t, l: s.length }); }
  return R.sort((x, y) => y.l - x.l);
}
// divide una riga in pezzi: testo libero e parole protette
function pezzi(riga, a, da){
  let P = [{ t: riga }];
  for (const { r, v } of regole(a, da)) P = P.flatMap(p => { if (p.f) return [p]; const o = []; let i = 0;
    for (const m of p.t.matchAll(r)) { if (m.index > i) o.push({ t: p.t.slice(i, m.index) }); o.push({ t: v(), f: true }); i = m.index + m[0].length; }
    if (i < p.t.length) o.push({ t: p.t.slice(i) }); return o; });
  return P;
}
const britannico = t => UK.reduce((s, [u, k]) => s.replace(new RegExp("\\b" + u + "\\b", "gi"), m => m[0] === m[0].toUpperCase() ? k[0].toUpperCase() + k.slice(1) : k), t);

/* ---------- motori ---------- */
async function conGoogle(righe, a, da, signal){
  const out = []; let i = 0, vista = "";
  while (i < righe.length) { const q = []; let n = 0;
    while (i < righe.length && q.length < 100 && (!q.length || n + righe[i].length < 4500)) { n += righe[i].length; q.push(pezzi(righe[i++], a, da).map(p => p.f ? `<span translate="no">${esc(p.t)}</span>` : esc(p.t)).join("")); }
    const r = await fetch("https://translation.googleapis.com/language/translate/v2", { method: "POST", signal, headers: { "Content-Type": "application/json", "X-Goog-Api-Key": CTX.config.gmaps_key }, body: JSON.stringify({ q, target: a === "pt" ? "pt-PT" : a, format: "html" }) });
    if (!r.ok) { const e = new Error("google"); e.stato = r.status; throw e; }
    for (const x of (await r.json()).data.translations) { vista = vista || String(x.detectedSourceLanguage || "").slice(0, 2);
      const d = new DOMParser().parseFromString(x.translatedText, "text/html"), P = [];
      (function giu(n){ for (const c of n.childNodes) { if (c.nodeType === 3) P.push({ t: a === "en" ? britannico(c.data) : c.data }); else if (c.nodeType === 1) { if (c.getAttribute("translate") === "no") P.push({ t: c.textContent, f: true }); else giu(c); } } })(d.body);
      out.push(P); } }
  return { out, vista };
}
// lingua del testo: il riconoscitore di Chrome se è già pronto, altrimenti le parole più comuni (non deve mai consumare il clic che serve a preparare una lingua)
const SPIA = { it: "il lo la gli che di è per non con una sono del della vi ci anche grazie abbiamo buongiorno come questo nel", en: "the and you is are of to for with we our have this that please thank can your hello", fr: "le les des est et vous nous pour avec une dans que sur bonjour merci pas du sont avons votre", de: "der die das und ist nicht mit für wir sie ein eine den von zu haben danke auf bitte guten", es: "el los las que es para con una por usted gracias hola del está son como nuestro pero necesitamos", pt: "os as que é para com uma não você obrigado olá do da em são por nosso está precisamos" };
for (const k in SPIA) SPIA[k] = new Set(SPIA[k].split(" "));
let RIL = null;
async function riconosci(t){
  if ("LanguageDetector" in self) { try { if (!RIL && await LanguageDetector.availability() === "available") RIL = await LanguageDetector.create();
      if (RIL) { const d = await RIL.detect(t.slice(0, 800)); if (d[0] && d[0].confidence > .5 && NOME[d[0].detectedLanguage.slice(0, 2)]) return d[0].detectedLanguage.slice(0, 2); } } catch(e) {} }
  const W = t.toLowerCase().match(/\p{L}+/gu) || [], P = Object.keys(SPIA).map(k => [k, W.filter(w => SPIA[k].has(w)).length]).sort((a, b) => b[1] - a[1]);
  return P[0][1] && P[0][1] > P[1][1] ? P[0][0] : S.da;
}
// una lingua si prepara una volta sola: Chrome vuole un clic per ognuna e qui se ne scarica una alla volta
const TR = new Map(); let PREP = "";
const guasto = e => Object.assign(new Error(e.message || ""), { stato: e.name === "NotAllowedError" ? "premi" : "errore", nome: e.name || "Errore" });
async function traduttoreDi(da, a, voluto){
  const k = da + a, o = { sourceLanguage: da, targetLanguage: a }; if (TR.has(k)) return TR.get(k);
  const st = await Translator.availability(o); if (TR.has(k)) return TR.get(k);
  if (st === "unavailable") throw Object.assign(new Error("non disponibile"), { stato: "manca" });
  if (S.err[a] && !voluto) throw S.err[a];
  if (st !== "available") {
    if (PREP) throw Object.assign(new Error("in coda"), { stato: "coda" });
    if (!navigator.userActivation.isActive) throw Object.assign(new Error("serve un clic"), { stato: "premi" });
    PREP = a; statoL(a, "scarica", 0); }
  delete S.err[a];
  const crea = () => Translator.create({ sourceLanguage: da, targetLanguage: a, monitor(m){ m.addEventListener("downloadprogress", e => { if (PREP === a) statoL(a, "scarica", e.loaded); }); } });
  // secondo tentativo da solo: a volte Chrome risponde con un errore quando ha appena finito di preparare la lingua
  const p = crea().catch(async e => { if (e.name === "NotAllowedError") throw e; await new Promise(z => setTimeout(z, 1200)); if (await Translator.availability(o) !== "available") throw e; return crea(); });
  TR.set(k, p);
  try { return await p; }
  catch(e) { TR.delete(k); const x = guasto(e); if (x.stato === "errore") S.err[a] = x; throw x; }
  finally { if (PREP === a) { PREP = ""; setTimeout(() => parti(0), 0); } }
}
async function brano(T, t){
  try { return await T.translate(t); }
  catch(e) { const F = t.match(/[^.!?;]+[.!?;]*\s*/g) || []; if (e.name !== "QuotaExceededError" || F.length < 2) throw e; // riga troppo lunga: una frase alla volta
    let o = ""; for (const x of F) o += (await T.translate(x)).trim() + " "; return o.trim(); }
}
async function conChrome(righe, a, da, signal, voluto){
  if (da === a) return righe.map(t => [{ t }]);
  const T = await traduttoreDi(da, a, voluto), out = [];
  for (const r of righe) { if (signal.aborted) throw new DOMException("", "AbortError");
    const P = pezzi(r, a, da), F = P.filter(p => p.f); let n = 0;
    try { const t = await brano(T, P.map(p => p.f ? `{${n++}}` : p.t).join(""));
      if (F.some((_, j) => !t.includes(`{${j}}`))) { out.push([{ t: await brano(T, r) }]); continue; }
      out.push(t.split(/(\{\d+\})/).filter(Boolean).map(x => { const m = /^\{(\d+)\}$/.exec(x); return m && F[+m[1]] ? F[+m[1]] : { t: a === "en" ? britannico(x) : x }; })); }
    catch(e) { TR.delete(da + a); throw S.err[a] = guasto(e); } }
  return out;
}
// traduce solo le righe nuove; restituisce un elenco di pezzi, a capo compresi
async function traduci(testo, a, signal, voluto){
  const R = testo.split("\n"), da = S.da, chi = a + "|" + da + "|", nuove = [...new Set(R.filter(r => /\p{L}/u.test(r) && !S.mem.has(chi + r)))];
  if (nuove.length) { let x;
    if ("Translator" in self) x = await conChrome(nuove, a, da, signal, voluto);
    else { if (!S.google || !CTX.config.gmaps_key) throw Object.assign(new Error(""), { stato: "manca" });
      try { x = (await conGoogle(nuove, a, da, signal)).out; }
      catch(e) { if (e.name === "AbortError") throw e; if (e.stato && e.stato !== 429) S.google = false; throw Object.assign(new Error(""), e.stato ? { stato: "manca" } : { stato: "errore", nome: "Rete" }); } }
    if (S.mem.size > 1500) S.mem.clear();
    nuove.forEach((r, i) => S.mem.set(chi + r, x[i])); }
  return R.flatMap((r, i) => (i ? [{ t: "\n" }] : []).concat(S.mem.get(chi + r) || [{ t: r }]));
}

/* ---------- disegno: si muovono solo le parole cambiate ---------- */
function scrivi(box, P){
  const W = P.flatMap(p => p.f ? [{ t: p.t, f: true }] : (p.t.match(/\n|[^\S\n]+|[^\s]+/g) || []).map(t => ({ t })));
  const K = W.map(w => (w.f ? "*" : "") + w.t), V = box._k || []; let i = 0, f = 0;
  while (i < K.length && i < V.length && K[i] === V[i]) i++;
  while (f < K.length - i && f < V.length - i && K[K.length - 1 - f] === V[V.length - 1 - f]) f++;
  const nodi = [...box.childNodes]; nodi.slice(i, nodi.length - f).forEach(n => n.remove());
  const dopo = box.childNodes[i] || null; let n = 0; const fr = document.createDocumentFragment();
  for (const w of W.slice(i, W.length - f)) { if (/^\s+$/.test(w.t)) { fr.append(document.createTextNode(w.t)); continue; }
    const s = document.createElement("span"); if (w.f) { const m = document.createElement("mark"); m.textContent = w.t; m.title = "Dal glossario"; s.append(m); } else s.textContent = w.t;
    s.className = "nu"; s.style.setProperty("--i", Math.min(n++, 34)); fr.append(s); }
  box.insertBefore(fr, dopo); box._k = K; box._t = P.map(p => p.t).join("");
}
const testoDi = b => b && b._t || "";
// stato di una lingua, scritto nel suo riquadro
function statoL(a, che, x){
  const b = document.querySelector(`#v-trad .tro[data-l="${a}"]`); if (!b) return; const p = b.closest(".trp"), s = p.querySelector(".trst");
  if (!che) { s.hidden = true; s.dataset.c = ""; return; }
  if (che === "scarica" && s.dataset.c === "scarica") { s.querySelector("progress").value = x; return; }
  p.classList.remove("lav"); s.hidden = false; s.dataset.c = che;
  const bot = t => `<button type="button" class="trgo">${t}</button>`;
  s.innerHTML = che === "scarica" ? `<span>Preparo la lingua. Succede solo la prima volta.</span><progress max="1" value="${+x || 0}"></progress>`
    : che === "premi" ? `<span>Da preparare una volta su questo computer.</span>${bot("Prepara")}`
    : che === "coda" ? `<span>In attesa: ne preparo una alla volta.</span>`
    : che === "manca" ? `<span>${"Translator" in self ? "Questo browser non traduce in questa lingua." : "Qui il traduttore non è disponibile: apri Rapid Team dal computer con Chrome o Edge."}</span>`
    : `<span><b>Non riuscita.</b> Errore del browser: ${esc(x && x.nome || "sconosciuto")}</span>${bot("Riprova")}`;
  const k = s.querySelector("button"); if (k) k.onclick = () => parti(0, a);
}
function parti(attesa, voluto){
  clearTimeout(S.t); if (S.stop) S.stop.abort(); const testo = el("tr-in").value, giro = ++S.giro;
  try { sessionStorage.setItem("rt-trad", testo); } catch(e) {}
  el("tr-n").textContent = testo.length ? testo.length.toLocaleString("it-IT") + " caratteri" : ""; el("tr-svuota").disabled = !testo;
  document.querySelectorAll("#v-trad .trs").forEach(s => s.classList.toggle("via", !!testo.trim()));
  if (!testo.trim()) { S.da = "it"; el("tr-da").textContent = "la lingua si riconosce da sola"; document.querySelectorAll("#v-trad .tro").forEach(b => { scrivi(b, []); if (PREP !== b.dataset.l) statoL(b.dataset.l, ""); }); bottoni(); fermo(); return; }
  S.t = setTimeout(async () => { S.stop = new AbortController(); const sg = S.stop.signal;
    const da = await riconosci(testo); if (giro !== S.giro) return; S.da = da; el("tr-da").textContent = NOME[da];
    // il testo è già nella lingua d'arrivo: si traduce verso l'italiano (o dall'italiano all'inglese)
    if (!S.tutte && da === S.a && testo.trim().length > 12) { lingua(da === "it" ? "en" : "it"); return; }
    if (S.tutte && document.querySelector(`#v-trad .tro[data-l="${da}"]`)) uscite();
    const mete = S.tutte ? LING.map(l => l[0]).filter(k => k !== da) : [S.a]; if (voluto) mete.sort((x, y) => (y === voluto) - (x === voluto));
    document.querySelectorAll("#v-trad .usc").forEach(p => p._ok = false);
    const luce = setTimeout(() => document.querySelectorAll("#v-trad .usc").forEach(p => { if (p.querySelector(".trst").hidden && !p._ok) p.classList.add("lav"); }), 180);
    // ogni lingua va per conto suo: se una non è pronta o sbaglia, le altre arrivano lo stesso
    await Promise.all(mete.map(async a => { const b = document.querySelector(`#v-trad .tro[data-l="${a}"]`); if (!b) return; const p = b.closest(".trp");
      try { const P = await traduci(testo, a, sg, voluto === a); if (giro !== S.giro) return; statoL(a, ""); scrivi(b, P); }
      catch(e) { if (e.name === "AbortError" || giro !== S.giro) return; scrivi(b, []); statoL(a, e.stato || "errore", e.stato ? e : { nome: e.name }); }
      p._ok = true; p.classList.remove("lav"); bottoni(); }));
    clearTimeout(luce); if (giro === S.giro) fermo(); }, attesa);
}
const fermo = () => document.querySelectorAll("#v-trad .lav").forEach(p => p.classList.remove("lav"));
const bottoni = () => document.querySelectorAll("#v-trad .usc").forEach(p => p.querySelectorAll("[data-z]").forEach(b => b.disabled = !testoDi(p.querySelector(".tro"))));

/* ---------- pannelli ---------- */
const pannello = (k, n, tutte) => `<section class="trp usc" style="--n:${n}" aria-label="${NOME[k]}"><div class="trh"><b>${NOME[k]}</b></div>${tutte ? "" : `<div class="trs nu" aria-hidden="true">${LING.find(l => l[0] === k)[2]}</div>`}<div class="tro" data-l="${k}" lang="${k}" data-rt-no ${tutte ? "" : 'aria-live="polite"'}></div>
  <div class="trst" role="status" hidden></div><div class="trb"><button type="button" class="pri" data-z="copia" disabled>Copia</button><button type="button" data-z="voce" disabled>Ascolta</button>${tutte ? "" : '<button type="button" data-z="mostra" disabled>Mostra al cliente</button>'}</div></section>`;
function uscite(){
  const v = el("tr-usc"); el("tr-gira").hidden = S.tutte;
  v.className = S.tutte ? "trg" : ""; v.style.display = S.tutte ? "" : "contents"; el("tr-2").style.gridTemplateColumns = S.tutte ? "minmax(0,1fr)" : ""; el("tr-2").firstElementChild.style.minHeight = S.tutte ? "190px" : "";
  v.innerHTML = (S.tutte ? LING.map(l => l[0]).filter(k => k !== S.da) : [S.a]).map((k, i) => pannello(k, i, S.tutte)).join("");
}
function pillola(){ const b = document.querySelector("#tr-l [aria-pressed=true]"), i = document.querySelector("#tr-l i"); if (!b || !b.offsetWidth) return; i.style.width = b.offsetWidth + "px"; i.style.transform = `translateX(${b.offsetLeft}px)`; }
function lingua(k){
  S.tutte = k === "tutte"; if (!S.tutte) S.a = k; try { localStorage.setItem("rt-trad-l", k); } catch(e) {}
  document.querySelectorAll("#tr-l button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.l === k)));
  pillola(); const b = document.querySelector("#tr-l [aria-pressed=true]"), L = el("tr-l"); L.scrollTo({ left: b.offsetLeft - L.clientWidth / 2 + b.offsetWidth / 2, behavior: calmo() ? "auto" : "smooth" });
  uscite(); parti(0);
}
function gira(){
  const b = document.querySelector("#v-trad .tro"), t = testoDi(b), da = NOME[S.da] ? S.da : "it", verso = S.a; if (da === verso) return;
  S.cambi++; document.querySelector("#tr-gira svg").style.transform = `rotate(${S.cambi * 180}deg)`;
  if (t) el("tr-in").value = t; S.da = verso; lingua(da);
  if (!calmo()) [["#tr-2>.trp:first-child", 1], ["#tr-usc>.trp", -1]].forEach(([q, s]) => { const p = document.querySelector(q); if (p) p.animate([{ transform: `translateX(${s * 46}px) scale(.97)`, opacity: .3 }, { transform: "none", opacity: 1 }], { duration: 420, easing: "cubic-bezier(.32,.72,0,1)" }); });
}
// testo a tutto schermo che nasce dal suo pannello: si gira il telefono verso il cliente
function mostra(p){
  const v = el("trv"), t = testoDi(p.querySelector(".tro")), r = p.getBoundingClientRect(); v.textContent = t; v.lang = S.a; v.hidden = false; v.style.fontSize = `clamp(24px,${Math.max(3.4, 13 - Math.sqrt(t.length) * .62)}vmin,130px)`;
  const da = `inset(${Math.max(0, r.top)}px ${Math.max(0, innerWidth - r.right)}px ${Math.max(0, innerHeight - r.bottom)}px ${Math.max(0, r.left)}px round 26px)`, F = [{ clipPath: da, opacity: .5 }, { clipPath: "inset(0px 0px 0px 0px round 0px)", opacity: 1 }], o = { duration: calmo() ? 0 : 460, easing: "cubic-bezier(.32,.72,0,1)" };
  const an = v.animate(F, o); v.focus();
  v.onclick = () => { an.cancel(); v.onclick = null; v.animate([F[1], F[0]], { duration: calmo() ? 0 : 260, easing: "cubic-bezier(.4,0,.2,1)" }).onfinish = () => { v.hidden = true; const b = p.querySelector("[data-z=mostra]"); if (b) b.focus(); }; };
  v.onkeydown = e => { if (["Escape", "Enter", " "].includes(e.key) && v.onclick) { e.preventDefault(); v.onclick(); } };
}
function ascolta(t, l){ if (!("speechSynthesis" in self)) { toast("Questo dispositivo non può leggere il testo.", true); return; } if (speechSynthesis.speaking) { speechSynthesis.cancel(); return; }
  const u = new SpeechSynthesisUtterance(t); u.lang = VOCE[l]; const v = speechSynthesis.getVoices().find(x => x.lang.replace("_", "-") === VOCE[l]); if (v) u.voice = v; speechSynthesis.speak(u); }

/* ---------- glossario modificabile (amministratori) ---------- */
function disegnaGloss(){
  const G = el("tr-gl"); if (!CTX.admin) { G.hidden = true; return; } const C = ["it", "en", "fr", "de", "es", "pt"];
  const riga = g => `<div class="r">${C.map(k => `<input class="in" data-k="${k}" value="${esc(g[k] || "")}" aria-label="${NOME[k]}">`).join("")}<button class="btn sm dang" type="button" data-x>Togli</button></div>`;
  G.innerHTML = `<summary>Glossario del team</summary><p class="hint">Le parole scritte qui si traducono sempre così. Lascia vuote le lingue che non ti interessano. Nella traduzione sono sottolineate in rosso.</p>
    <div class="sc"><div class="r">${C.map(k => `<span>${NOME[k]}</span>`).join("")}<span></span></div><div id="tr-gr" data-rt-no>${gloss().map(riga).join("")}</div></div>
    <label class="fl" style="display:block;margin:12px 0"><span>Da non tradurre mai (separati da virgola, maiuscole comprese)</span><input class="in" id="tr-nt" value="${esc(fissi().join(", "))}"></label>
    <div class="sw"><button class="btn" type="button" id="tr-ga">+ Aggiungi parola</button><button class="btn dk" type="button" id="tr-gs">Salva glossario</button></div>`;
  el("tr-ga").onclick = () => { el("tr-gr").insertAdjacentHTML("beforeend", riga({})); el("tr-gr").lastElementChild.querySelector("input").focus(); };
  el("tr-gr").onclick = e => { const b = e.target.closest("[data-x]"); if (b) b.closest(".r").remove(); };
  el("tr-gs").onclick = async () => { const L = [...document.querySelectorAll("#tr-gr .r")].map(r => Object.fromEntries([...r.querySelectorAll("input")].map(i => [i.dataset.k, i.value.trim()]).filter(x => x[1]))).filter(g => Object.keys(g).length > 1);
    if (await lavora("Salvataggio glossario", () => salvaConfig({ glossario: L, non_tradurre: el("tr-nt").value.trim() }))) { S.mem.clear(); toast("Glossario salvato per tutto il team."); disegnaGloss(); parti(0); } };
}

/* ---------- avvio ---------- */
window.traduttore = app => {
  ({ CTX, lavora, salvaConfig, toast } = app);
  const B = el("trad-body");
  if (!S.pronto) { S.pronto = true; const st = document.createElement("style"); st.textContent = CSS; document.head.append(st);
    B.innerHTML = `<div class="trl" id="tr-l" role="group" aria-label="Traduci in"><i></i>${LING.map(([k, n]) => `<button type="button" data-l="${k}">${n}</button>`).join("")}<button type="button" data-l="tutte">Tutte</button></div>
      <div class="tr2" id="tr-2"><section class="trp"><div class="trh"><b>Il tuo testo</b><span id="tr-da">la lingua si riconosce da sola</span></div><textarea id="tr-in" aria-label="Testo da tradurre" placeholder="Scrivi o incolla: traduco mentre scrivi"></textarea><div class="trb"><button type="button" id="tr-incolla">Incolla</button><button type="button" id="tr-svuota" disabled>Svuota</button><small id="tr-n"></small></div></section>
        <button type="button" class="trx" id="tr-gira" aria-label="Scambia le lingue"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 7h13l-4-4M17 17H4l4 4"/></svg></button><div id="tr-usc"></div></div>
      <details class="box trgl" id="tr-gl"></details>`;
    document.body.insertAdjacentHTML("beforeend", '<div id="trv" hidden tabindex="0" role="button" aria-label="Chiudi" data-rt-no></div>');
    el("tr-l").addEventListener("pointerdown", e => { const b = e.target.closest("button"); if (b && e.pointerType === "mouse") lingua(b.dataset.l); });
    el("tr-l").addEventListener("click", e => { const b = e.target.closest("button"); if (b && b.getAttribute("aria-pressed") !== "true") lingua(b.dataset.l); });
    el("tr-in").addEventListener("input", e => parti(e.inputType === "insertFromPaste" ? 0 : S.tutte ? 700 : 260));
    el("tr-svuota").onclick = () => { el("tr-in").value = ""; parti(0); el("tr-in").focus(); };
    el("tr-incolla").onclick = async () => { try { el("tr-in").value = await navigator.clipboard.readText(); parti(0); } catch(e) { el("tr-in").focus(); toast("Il browser non lo permette: incolla con Ctrl+V.", true); } };
    el("tr-gira").onclick = gira;
    el("tr-usc").addEventListener("click", async e => { const b = e.target.closest("[data-z]"); if (!b) return; const p = b.closest(".trp"), o = p.querySelector(".tro"), t = testoDi(o);
      if (b.dataset.z === "copia") { try { await navigator.clipboard.writeText(t); b.textContent = "Copiato"; b.classList.add("ok"); clearTimeout(b._t); b._t = setTimeout(() => { b.textContent = "Copia"; b.classList.remove("ok"); }, 1400); } catch(x) { getSelection().selectAllChildren(o); toast("Testo selezionato: copialo con Ctrl+C."); } }
      else if (b.dataset.z === "voce") ascolta(t, o.dataset.l); else mostra(p); });
    addEventListener("resize", () => { if (!el("v-trad").hidden) pillola(); });
    addEventListener("hashchange", () => { if ("speechSynthesis" in self) speechSynthesis.cancel(); });
    let l = "en"; try { l = localStorage.getItem("rt-trad-l") || "en"; el("tr-in").value = sessionStorage.getItem("rt-trad") || ""; } catch(e) {}
    disegnaGloss(); lingua(NOME[l] || l === "tutte" ? l : "en"); }
  requestAnimationFrame(pillola); if (matchMedia("(min-width:820px)").matches) el("tr-in").focus({ preventScroll: true });
};
})();
