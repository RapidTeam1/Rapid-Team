// Rapid Team: libreria comune (accesso, cifratura, lettura e salvataggio dei dati sul repository).
// I dati stanno in dati/utenti.json, dati/config.json, dati/giri.json, dati/liste.json (liste clienti della raccolta).
// Ogni giro e ogni lista sono cifrati (AES-GCM) con una chiave casuale consegnata (RSA-OAEP) solo a chi li può vedere.
"use strict";
window.RT = (() => {
  const REPO = "RapidTeam1/Rapid-Team", BRANCH = "main", API = "https://api.github.com/repos/" + REPO + "/contents/";
  const S = crypto.subtle, enc = new TextEncoder(), dec = new TextDecoder();
  const ITER = 600000, K = "rt-sess", CACHE_DATI = "rapid-team-dati";
  const COLORI = { accento: "#e41519", scuro: "#0F3550" }; // scuro = colore delle testate (blu laguna dalla v36)
  // dati/spunte.json: avanzamento dei giri (visite fatte), una busta per giro con gli stessi destinatari del giro
  const SPUNTE = "dati/spunte.json";
  // dati/esiti.json: esiti delle visite (nota + foto) da trascrivere nel CRM aziendale; una busta per visita (v74, prima stavano nel CRM dell'app, tolto)
  // v74: niente più CRM nell'app. Gli esiti delle visite (nota + foto) stanno in un file loro, una busta per visita (id «v:<giro>|<visita>»)
  const ESITI = "dati/esiti.json";
  // v132: storico degli allagamenti in Italia (una busta sola, aperta da tutto il team); lo legge dove.js
  const STORICO = "dati/storico-allagamenti.json";
  const BUSTE = ["dati/giri.json", "dati/liste.json", SPUNTE, ESITI, STORICO];
  const b64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const tob64 = buf => { const u = buf instanceof Uint8Array ? buf : new Uint8Array(buf); let s = "";
    for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
  const rnd = n => crypto.getRandomValues(new Uint8Array(n));
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const ok = !!(window.crypto && crypto.subtle);

  /* ---------- sessione ---------- */
  const sess = {
    get() { try { return JSON.parse(sessionStorage.getItem(K) || localStorage.getItem(K) || "null"); } catch (e) { return null; } },
    set(v, ricorda) { try { const j = JSON.stringify(v); sessionStorage.setItem(K, j); if (ricorda) localStorage.setItem(K, j); localStorage.setItem("rt-nome", JSON.stringify(v.nome)); } catch (e) {} },
    del() { try { sessionStorage.removeItem(K); localStorage.removeItem(K); } catch (e) {} }
  };

  /* ---------- chiavi ---------- */
  async function apriChiave(u, pass) {
    const km = await S.importKey("raw", enc.encode(pass), "PBKDF2", false, ["deriveKey"]);
    const k = await S.deriveKey({ name: "PBKDF2", salt: b64(u.salt), iterations: u.it, hash: "SHA-256" }, km, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
    const pk = await S.importKey("pkcs8", await S.decrypt({ name: "AES-GCM", iv: b64(u.iv) }, k, b64(u.ct)), { name: "RSA-OAEP", hash: "SHA-256" }, true, ["decrypt"]);
    return S.exportKey("jwk", pk);
  }
  const privata = jwk => S.importKey("jwk", jwk, { name: "RSA-OAEP", hash: "SHA-256" }, false, ["decrypt"]);
  const pubblica = u => S.importKey("spki", b64(u.pub), { name: "RSA-OAEP", hash: "SHA-256" }, false, ["encrypt"]);

  function password() {
    const A = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789"; let p = "";
    const r = rnd(28); for (let i = 0; i < 14; i++) p += A[(r[2 * i] * 256 + r[2 * i + 1]) % A.length];
    return p.slice(0, 5) + "-" + p.slice(5, 10) + "-" + p.slice(10);
  }
  async function nuovoUtente(nome, pass, extra) {
    const kp = await S.generateKey({ name: "RSA-OAEP", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["encrypt", "decrypt"]);
    const pub = await S.exportKey("spki", kp.publicKey), priv = await S.exportKey("pkcs8", kp.privateKey);
    const salt = rnd(16), iv = rnd(12);
    const km = await S.importKey("raw", enc.encode(pass), "PBKDF2", false, ["deriveKey"]);
    const k = await S.deriveKey({ name: "PBKDF2", salt, iterations: ITER, hash: "SHA-256" }, km, { name: "AES-GCM", length: 256 }, false, ["encrypt"]);
    const ct = await S.encrypt({ name: "AES-GCM", iv }, k, priv);
    return Object.assign({ nome, admin: false, tutti: false }, extra || {}, { it: ITER, salt: tob64(salt), iv: tob64(iv), ct: tob64(ct), pub: tob64(pub) });
  }

  // nuova password: ricifra la stessa chiave privata (le chiavi pubbliche e i giri non cambiano)
  async function ricifraChiave(jwk, pass) {
    const pk = await S.importKey("jwk", jwk, { name: "RSA-OAEP", hash: "SHA-256" }, true, ["decrypt"]);
    const priv = await S.exportKey("pkcs8", pk), salt = rnd(16), iv = rnd(12);
    const km = await S.importKey("raw", enc.encode(pass), "PBKDF2", false, ["deriveKey"]);
    const k = await S.deriveKey({ name: "PBKDF2", salt, iterations: ITER, hash: "SHA-256" }, km, { name: "AES-GCM", length: 256 }, false, ["encrypt"]);
    return { it: ITER, salt: tob64(salt), iv: tob64(iv), ct: tob64(await S.encrypt({ name: "AES-GCM", iv }, k, priv)) };
  }

  /* ---------- buste cifrate: { wraps: {nome: chiave cifrata}, iv, ct } ---------- */
  async function chiude(obj, destinatari) {
    const k = await S.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt"]);
    const raw = await S.exportKey("raw", k), iv = rnd(12), wraps = {};
    for (const u of destinatari) wraps[u.nome] = tob64(await S.encrypt({ name: "RSA-OAEP" }, await pubblica(u), raw));
    const ct = await S.encrypt({ name: "AES-GCM", iv }, k, enc.encode(JSON.stringify(obj)));
    return { wraps, iv: tob64(iv), ct: tob64(ct) };
  }
  async function chiaveBusta(b, pk, nome) {
    const w = b && b.wraps && b.wraps[nome]; if (!w) return null;
    return new Uint8Array(await S.decrypt({ name: "RSA-OAEP" }, pk, b64(w)));
  }
  // buste già aperte in questa pagina: stessa busta (stesso iv e contenuto) = niente RSA da rifare (v72)
  const APERTE = new Map();
  async function apre(b, pk, nome) {
    const mk = b && b.iv ? nome + "|" + b.iv + "|" + String(b.ct || "").length + "|" + String(b.ct || "").slice(-24) : null;
    if (mk && APERTE.has(mk)) return JSON.parse(APERTE.get(mk));
    const raw = await chiaveBusta(b, pk, nome); if (!raw) return null;
    const k = await S.importKey("raw", raw, "AES-GCM", false, ["decrypt"]);
    const t = dec.decode(await S.decrypt({ name: "AES-GCM", iv: b64(b.iv) }, k, b64(b.ct)));
    if (mk) { if (APERTE.size > 2000) APERTE.clear(); APERTE.set(mk, t); }
    return JSON.parse(t);
  }
  // riconsegna la stessa busta a un altro elenco di persone (senza ricifrare il contenuto)
  async function riconsegna(b, pk, nome, destinatari) {
    const raw = await chiaveBusta(b, pk, nome); if (!raw) return b;
    const wraps = {};
    for (const u of destinatari) wraps[u.nome] = tob64(await S.encrypt({ name: "RSA-OAEP" }, await pubblica(u), raw));
    return Object.assign({}, b, { wraps });
  }

  /* chi vede un giro o una lista: chi l'ha creato, i colleghi con cui è condiviso, chi vede tutti i giri, gli amministratori */
  // cartelle: un giro sta nella cartella di chi lo farà («Il giro è per»), altrimenti in quella di chi l'ha creato; una lista in quella di chi l'ha creata.
  // u.cartelle = cartelle di altri colleghi in cui u può entrare (accesso dato da un amministratore): vede e modifica quello che c'è dentro.
  const cartelleDi = G => (G.per || []).length ? G.per.slice() : [G.autore];
  // mappe delle nazioni (liste con «nazione»): le vede e le modifica tutto il team
  const destinatariGiro = (G, utenti) => utenti.filter(u => !!G.nazione || u.admin || u.tutti || u.nome === G.autore || (G.condiviso || []).includes(u.nome)
    || (G.per || []).includes(u.nome) || (u.cartelle || []).some(c => cartelleDi(G).includes(c)));

  /* ---------- lettura dati ---------- */
  const utf8b64 = s => tob64(enc.encode(s));
  async function salvaCache(path, testo) { try { const c = await caches.open(CACHE_DATI); await c.put(new Request(path), new Response(testo, { headers: { "Content-Type": "application/json" } })); } catch (e) {} }
  async function daSito(path) {
    try { const r = await fetch(path, { cache: "no-cache" }); if (r.ok) { const t = await r.text(); salvaCache(path, t); return JSON.parse(t); } } catch (e) {}
    try { const c = await caches.open(CACHE_DATI); const m = await c.match(new Request(path)); if (m) return JSON.parse(await m.text()); } catch (e) {}
    return null;
  }
  const hdr = tok => ({ Authorization: "Bearer " + tok, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" });
  // ultima copia letta di ogni file: se su GitHub non è cambiato (ETag) arriva solo «304», senza riscaricare il file (v72)
  const LETTI = new Map();
  async function daAPI(path, tok) {
    const h = hdr(tok), pre = LETTI.get(path); if (pre) h["If-None-Match"] = pre.etag;
    const r = await fetch(API + path + "?ref=" + BRANCH, { headers: h, cache: "no-store" });
    if (r.status === 304 && pre) return { data: JSON.parse(pre.testo), sha: pre.sha };
    if (r.status === 404) { LETTI.delete(path); return { data: null, sha: null }; }
    if (!r.ok) throw errore(r.status);
    const j = await r.json(); let testo;
    if (j.content && j.encoding === "base64") testo = dec.decode(b64(j.content.replace(/\n/g, "")));
    else { const r2 = await fetch(API + path + "?ref=" + BRANCH + "&t=" + Date.now(), { headers: Object.assign(hdr(tok), { Accept: "application/vnd.github.raw+json" }), cache: "no-store" });
      if (!r2.ok) throw errore(r2.status); testo = await r2.text(); }
    salvaCache(path, testo);
    const et = r.headers.get("ETag"); if (et) LETTI.set(path, { etag: et, testo, sha: j.sha }); else LETTI.delete(path);
    return { data: JSON.parse(testo), sha: j.sha };
  }
  // legge dalla API (sempre aggiornata) se c'è la chiave GitHub, altrimenti dal sito o dalla copia sul telefono
  async function leggi(path, tok) {
    if (tok && navigator.onLine !== false) { try { const x = await daAPI(path, tok); if (x.data) return x.data; if (x.sha === null) return []; } catch (e) {} }
    return daSito(path);
  }
  function errore(st) {
    const m = st === 401 ? "La chiave GitHub non è valida o è scaduta: l'amministratore deve inserirne una nuova."
      : st === 403 || st === 404 ? "La chiave GitHub non ha il permesso di scrivere sul repository Rapid-Team."
      : st === 422 ? "GitHub ha rifiutato il salvataggio (dati non validi)."
      : "Salvataggio non riuscito (errore " + st + "). Controlla la rete e riprova.";
    const e = new Error(m); e.status = st; return e;
  }
  // legge-modifica-scrive con controllo delle modifiche contemporanee (riprova se un collega ha salvato nel frattempo)
  async function modifica(path, tok, fn, messaggio) {
    if (!tok) throw new Error("Manca la chiave GitHub: l'amministratore deve inserirla nelle impostazioni.");
    for (let i = 0; i < 5; i++) {
      const { data, sha } = await daAPI(path, tok);
      const nuovo = await fn(data);
      const testo = JSON.stringify(nuovo, null, 1);
      const body = { message: messaggio, content: utf8b64(testo), branch: BRANCH }; if (sha) body.sha = sha;
      const r = await fetch(API + path, { method: "PUT", headers: Object.assign(hdr(tok), { "Content-Type": "application/json" }), body: JSON.stringify(body) });
      if (r.ok) { salvaCache(path, testo); LETTI.delete(path); return nuovo; }
      if (r.status === 409 || (r.status === 422 && i < 4)) { LETTI.delete(path); await new Promise(x => setTimeout(x, 400 + 600 * i)); continue; }
      throw errore(r.status);
    }
    throw new Error("Un collega sta salvando nello stesso momento: riprova tra qualche secondo.");
  }

  /* ---------- avvio comune: utenti, impostazioni, chiave GitHub, giri visibili ---------- */
  async function carica(s) {
    const utenti = (await daSito("dati/utenti.json")) || [];
    const config = (await daSito("dati/config.json")) || {};
    const io = utenti.find(u => u.nome === s.nome);
    if (!io) throw new Error("utente sconosciuto");
    const pk = await privata(s.jwk);
    let tok = null; try { if (config.gh) tok = (await apre(config.gh, pk, s.nome)) || null; } catch (e) {}
    // con la chiave GitHub l'elenco del team si rilegge subito dal repository (il sito pubblicato può essere indietro di qualche minuto: es. accesso a una cartella appena dato)
    if (tok && navigator.onLine !== false) { try { const x = await daAPI("dati/utenti.json", tok); if (Array.isArray(x.data) && x.data.some(u => u.nome === s.nome)) { utenti.length = 0; utenti.push(...x.data); } } catch (e) {} }
    const ctx = { utenti, config, io: utenti.find(u => u.nome === s.nome) || io, pk, tok, nome: s.nome, admin: !!io.admin, tutti: !!(io.admin || io.tutti) };
    // controllo: la chiave pubblica salvata deve corrispondere a quella privata appena aperta
    try { const pub = await S.importKey("jwk", { kty: "RSA", n: s.jwk.n, e: s.jwk.e, alg: "RSA-OAEP-256", ext: true }, { name: "RSA-OAEP", hash: "SHA-256" }, true, ["encrypt"]);
      ctx.pubGiusta = tob64(await S.exportKey("spki", pub)); ctx.pubErrata = ctx.pubGiusta !== io.pub; } catch (e) { ctx.pubErrata = false; }
    colori(config.colori);
    try { testi(config.testi); if (ctx.admin && sessionStorage.getItem("rt-mt")) setTimeout(() => modoTesti(ctx), 0); } catch (e) {}
    return ctx;
  }
  async function buste(ctx, path) {
    const lista = (await leggi(path, ctx.tok)) || [];
    const R = await Promise.all(lista.map(b => apre(b, ctx.pk, ctx.nome).catch(() => null)));
    return R.filter(Boolean);
  }
  const giri = ctx => buste(ctx, "dati/giri.json");
  const liste = ctx => buste(ctx, "dati/liste.json");
  function colori(c) {
    c = Object.assign({}, COLORI, c || {});
    if (/^#0c0c0d$/i.test(c.scuro)) c.scuro = COLORI.scuro; // il vecchio nero predefinito passa al nuovo blu
    const r = document.documentElement.style; r.setProperty("--red", c.accento); r.setProperty("--blk", c.scuro); r.setProperty("--lag", c.scuro);
    // v54: la barra del telefono segue il fondo chiaro o scuro della pagina (theme-color nell'HTML), non più il colore scuro delle testate
  }

  /* salva (crea o sostituisce) un oggetto cifrato in un elenco di buste.
     base = «modificato» della versione che si era aperta: se nel frattempo un collega ha salvato una versione diversa,
     il salvataggio si ferma con e.conflitto = { da, quando } (chi chiama decide se sovrascrivere passando base = null). */
  async function salvaBusta(ctx, path, G, messaggio, base) {
    const dest = destinatariGiro(G, ctx.utenti);
    const busta = Object.assign({ id: G.id }, await chiude(G, dest));
    await modifica(path, ctx.tok, async lista => {
      lista = Array.isArray(lista) ? lista : [];
      const i = lista.findIndex(b => b.id === G.id);
      if (base != null && i >= 0) {
        let cur = null; try { cur = await apre(lista[i], ctx.pk, ctx.nome); } catch (e) {}
        if (cur && String(cur.modificato || "") !== String(base)) {
          const e = new Error("Nel frattempo " + (cur.modificato_da || "un collega") + " ha salvato una versione più recente.");
          e.conflitto = { da: cur.modificato_da || "", quando: cur.modificato || "" }; throw e;
        }
      }
      if (i >= 0) lista[i] = busta; else lista.push(busta);
      return lista;
    }, messaggio);
  }
  async function salvaGiro(ctx, G, base) {
    await salvaBusta(ctx, "dati/giri.json", G, (G.creato === G.modificato ? "Nuovo giro: " : "Giro aggiornato: ") + G.titolo + " (" + ctx.nome + ")", base);
    try { await destSpunte(ctx, G); } catch (e) {} // l'avanzamento segue la condivisione del giro
  }
  /* ---------- CRM ---------- */
  const esiti = ctx => buste(ctx, ESITI);
  // chi vede un esito: chi l'ha scritto, gli amministratori e chi «vede tutti»
  const destEsito = (chi, utenti) => utenti.filter(u => u.admin || u.tutti || u.nome === chi);
  const salvaLista = (ctx, L, base) => salvaBusta(ctx, "dati/liste.json", L, (L.creato === L.modificato ? "Nuova lista clienti: " : "Lista clienti aggiornata: ") + L.titolo + " (" + ctx.nome + ")", base);
  async function eliminaGiro(ctx, id, titolo) {
    await modifica("dati/giri.json", ctx.tok, lista => (lista || []).filter(b => b.id !== id), "Giro eliminato: " + titolo + " (" + ctx.nome + ")");
    try { const { data } = await daAPI(SPUNTE, ctx.tok); if (Array.isArray(data) && data.some(b => b.id === id))
      await modifica(SPUNTE, ctx.tok, lista => (lista || []).filter(b => b.id !== id), "Avanzamento eliminato: " + titolo + " (" + ctx.nome + ")"); } catch (e) {}
  }

  /* ---------- avanzamento condiviso del giro (visite fatte) ----------
     Ogni visita ha una chiave stabile: t.uid (assegnato al salvataggio del giro) oppure, per i giri vecchi, indirizzo + azienda.
     Contenuto della busta: { id, autore, per, condiviso, spunte: { chiave: { da, quando } }, modificato, modificato_da }.
     Le spunte toccate si mettono in una coda sul dispositivo (funziona anche senza rete) e si inviano appena possibile. */
  const chiaveContenuto = t => "p:" + String(t.place_id || t.indirizzo || t.ricerca || "").trim().toLowerCase() + "|" + String(t.azienda || "").trim().toLowerCase();
  const chiaveVisita = t => t.uid || chiaveContenuto(t);
  let SP_ETAG = null, SP_ULT = null;
  function apriSpunte(lista, ctx) {
    return (async () => { const out = {};
      for (const b of (Array.isArray(lista) ? lista : [])) { try { const x = await apre(b, ctx.pk, ctx.nome); if (x) out[b.id] = x.spunte || {}; } catch (e) {} }
      return out; })();
  }
  // legge l'avanzamento di tutti i giri visibili: { idGiro: { chiave: { da, quando } } }.
  // Con la chiave GitHub usa la richiesta «condizionata» (se non è cambiato nulla GitHub risponde 304 e non conta nel limite orario).
  async function spunte(ctx, forza) {
    if (ctx.tok && navigator.onLine !== false) {
      try {
        const h = hdr(ctx.tok); if (SP_ETAG && SP_ULT && !forza) h["If-None-Match"] = SP_ETAG;
        const r = await fetch(API + SPUNTE + "?ref=" + BRANCH, { headers: h, cache: "no-store" });
        if (r.status === 304 && SP_ULT) return SP_ULT;
        if (r.status === 404) { SP_ETAG = null; SP_ULT = {}; return SP_ULT; }
        if (r.ok) {
          const j = await r.json(); let testo;
          if (j.content && j.encoding === "base64") testo = dec.decode(b64(j.content.replace(/\n/g, "")));
          else { const r2 = await fetch(API + SPUNTE + "?ref=" + BRANCH + "&t=" + Date.now(), { headers: Object.assign(hdr(ctx.tok), { Accept: "application/vnd.github.raw+json" }), cache: "no-store" }); if (!r2.ok) throw errore(r2.status); testo = await r2.text(); }
          salvaCache(SPUNTE, testo);
          SP_ULT = await apriSpunte(JSON.parse(testo), ctx); SP_ETAG = r.headers.get("ETag"); return SP_ULT;
        }
      } catch (e) {}
    }
    const d = await daSito(SPUNTE); if (d) SP_ULT = await apriSpunte(d, ctx);
    return SP_ULT || {};
  }
  // aggiunge (v: true) o toglie (v: false) le spunte della coda e restituisce l'avanzamento aggiornato del giro
  async function salvaSpunte(ctx, G, ops) {
    const dest = destinatariGiro(G, ctx.utenti); let fin = {};
    await modifica(SPUNTE, ctx.tok, async lista => {
      lista = Array.isArray(lista) ? lista : [];
      const i = lista.findIndex(b => b.id === G.id);
      let cur = null; if (i >= 0) { try { cur = await apre(lista[i], ctx.pk, ctx.nome); } catch (e) {} }
      // avanzamento già salvato ma non leggibile da me: non lo sovrascrivo (si perderebbero le spunte dei colleghi)
      if (i >= 0 && !cur) { const e = new Error("L'avanzamento di questo giro non è ancora condiviso con " + ctx.nome + ": chiedi a chi ha creato il giro di salvarlo di nuovo."); e.bloccato = true; throw e; }
      const S =Object.assign({}, cur && cur.spunte);
      for (const o of ops) { if (o.v) S[o.k] = { da: o.da, quando: o.quando }; else delete S[o.k]; }
      fin = S;
      const obj = { id: G.id, autore: G.autore || "", per: G.per || [], condiviso: G.condiviso || [], spunte: S, modificato: new Date().toISOString(), modificato_da: ctx.nome };
      const b = Object.assign({ id: G.id }, await chiude(obj, dest));
      if (i >= 0) lista[i] = b; else lista.push(b);
      return lista;
    }, "Avanzamento: " + (G.titolo || G.id) + " (" + ctx.nome + ")");
    SP_ETAG = null; if (SP_ULT) SP_ULT[G.id] = fin;
    return fin;
  }
  // dopo il salvataggio di un giro: se è cambiato chi lo vede, l'avanzamento viene riconsegnato alle stesse persone
  async function destSpunte(ctx, G) {
    const { data } = await daAPI(SPUNTE, ctx.tok); if (!Array.isArray(data)) return;
    const b = data.find(x => x.id === G.id); if (!b) return;
    const dest = destinatariGiro(G, ctx.utenti).map(u => u.nome).sort();
    if (JSON.stringify(Object.keys(b.wraps || {}).sort()) === JSON.stringify(dest)) return;
    await salvaSpunte(ctx, G, []);
  }
  // coda delle spunte non ancora inviate, sul dispositivo: { idGiro: [ { k, v, da, quando } ] }
  const CODA = "rt-coda-spunte";
  const coda = {
    tutte() { try { return JSON.parse(localStorage.getItem(CODA) || "{}") || {}; } catch (e) { return {}; } },
    get(id) { return this.tutte()[id] || []; },
    set(id, ops) { try { const c = this.tutte(); if (ops && ops.length) c[id] = ops; else delete c[id]; localStorage.setItem(CODA, JSON.stringify(c)); } catch (e) {} }
  };
  const applica = (S, ops) => { const o = Object.assign({}, S || {}); for (const x of (ops || [])) { if (x.v) o[x.k] = { da: x.da, quando: x.quando }; else delete o[x.k]; } return o; };
  // quante visite del giro risultano fatte (avanzamento condiviso + spunte di questo dispositivo non ancora inviate)
  const fatteGiro = (G, M) => { const S = applica((M || {})[G.id], coda.get(G.id));
    return (G.giorni || []).reduce((n, d) => n + (d.tappe || []).filter(t => !t.riga && S[chiaveVisita(t)]).length, 0); };
  /* ---------- esito della visita dal telefono → dati/esiti.json ----------
     La nota si mette in una coda sul telefono (funziona anche senza rete) e poi diventa l'esito della visita (una busta per visita,
     id «v:<giro>|<visita>»), con i dati del cliente presi dalla visita. Andrea lo copia nel CRM aziendale da «Da trascrivere». */
  const normC = s => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\b(s\.?r\.?l\.?s?|s\.?p\.?a\.?|s\.?n\.?c\.?|s\.?a\.?s\.?|di|e|&)\b/g, " ").replace(/[^a-z0-9]+/g, " ").trim();
  const CODA_NOTE = "rt-coda-note";
  const codaNote = {
    tutte() { try { const x = JSON.parse(localStorage.getItem(CODA_NOTE) || "[]"); return Array.isArray(x) ? x : []; } catch (e) { return []; } },
    set(l) { try { if (l.length) localStorage.setItem(CODA_NOTE, JSON.stringify(l)); else localStorage.removeItem(CODA_NOTE); } catch (e) {} },
    add(x) { const l = this.tutte(); l.push(x); this.set(l); },
    // una sola nota per visita: se l'esito di quella visita è già in coda lo sostituisce (le foto si sommano)
    metti(x) { const l = this.tutte(), i = l.findIndex(y => y.nid === x.nid);
      if (i >= 0) { x.foto = [...new Set([...(l[i].foto || []), ...(x.foto || [])])]; x.fotoOk = Object.assign({}, l[i].fotoOk, x.fotoOk); l[i] = x; } else l.push(x); this.set(l); },
    get(nid) { return this.tutte().find(y => y.nid === nid) || null; },
    del(ids) { this.set(this.tutte().filter(x => !ids.includes(x.nid))); }
  };
  // invia le note in coda (tutte in un solo salvataggio); restituisce quante ne sono entrate nel CRM.
  // Prima carica le foto scattate (file cifrati a parte), poi nel CRM: la nota della visita (una sola, si aggiorna) e i riferimenti alle foto.
  async function inviaNote(ctx) {
    if (!codaNote.tutte().length || !ctx.tok || navigator.onLine === false) return 0;
    for (const x of codaNote.tutte()) {
      for (const fid of (x.foto || [])) {
        if (x.fotoOk && x.fotoOk[fid]) continue;
        const loc = await idb.get(fid).catch(() => null);
        if (!loc || !loc.blob) { const l = codaNote.tutte(), i = l.findIndex(y => y.nid === x.nid); if (i >= 0) { l[i].foto = (l[i].foto || []).filter(y => y !== fid); codaNote.set(l); } continue; }
        const ref = await caricaFoto(ctx, loc.blob, { w: loc.w, h: loc.h, quando: loc.quando || new Date().toISOString(), chi: x.chi, vis: x.nid, giro: x.giro || "", azienda: (x.t && x.t.azienda) || "" });
        x.fotoOk = Object.assign({}, x.fotoOk, { [fid]: ref });
        const l = codaNote.tutte(), i = l.findIndex(y => y.nid === x.nid); if (i >= 0) { l[i].fotoOk = Object.assign({}, l[i].fotoOk, { [fid]: ref }); codaNote.set(l); }
      }
    }
    const q = codaNote.tutte(); if (!q.length) return 0;
    const fatte = [];
    await modifica(ESITI, ctx.tok, async lista => {
      lista = Array.isArray(lista) ? lista : []; fatte.length = 0;
      for (const x of q) {
        const i = lista.findIndex(b => b.id === x.nid);
        let e = null; if (i >= 0) { try { e = await apre(lista[i], ctx.pk, ctx.nome); } catch (er) {} }
        const testo = String(x.testo || "").trim(), vecchie = (e && Array.isArray(e.foto)) ? e.foto : [];
        const foto = vecchie.concat(Object.values(x.fotoOk || {}).filter(r => !vecchie.some(f => f.id === r.id)));
        if (!testo && !foto.length) { if (i >= 0) lista.splice(i, 1); fatte.push(x.nid); continue; }
        const ora = new Date().toISOString(), t = x.t || {}, E = e || {};
        const o = Object.assign({}, E, { id: x.nid, nid: x.nid, titolo: x.titolo || E.titolo || "", testo, data: x.data || E.data || ora.slice(0, 10), chi: E.chi || x.chi, giro: x.giro || E.giro || "",
          azienda: t.azienda || E.azienda || "", indirizzo: t.indirizzo || E.indirizzo || "", telefono: t.telefono || E.telefono || "", cellulare: t.cellulare || E.cellulare || "", foto, modificato: ora });
        if (E.trascritto && E.testo !== testo) delete o.trascritto; // nota corretta dopo la trascrizione: torna «da trascrivere»
        const b = Object.assign({ id: x.nid }, await chiude(o, destEsito(o.chi, ctx.utenti)));
        if (i >= 0) lista[i] = b; else lista.push(b);
        fatte.push(x.nid);
      }
      return lista;
    }, "Esiti: " + (q.length === 1 ? "1 visita" : q.length + " visite") + " (" + ctx.nome + ")");
    // tolgo dalla coda solo quello che è stato davvero salvato (se nel frattempo è stata scritta una correzione, resta in coda)
    const ora = codaNote.tutte(), inviati = q.filter(x => fatte.includes(x.nid));
    codaNote.set(ora.filter(y => { const s = inviati.find(x => x.nid === y.nid); return !s || JSON.stringify(s) !== JSON.stringify(y); }));
    for (const x of inviati) for (const fid of Object.keys(x.fotoOk || {})) { try { await idb.del(fid); } catch (e) {} }
    return fatte.length;
  }

  /* ---------- foto (es. biglietti da visita) ----------
     Servono per un periodo (Andrea le trascrive nell'altro CRM), poi si cancellano: «Trascritta» oppure da sole dopo 60 giorni.
     Ogni foto è un file cifrato a parte (busta aperta da tutto il team), così esiti.json resta leggero.
     Prima scelta: repository privato RapidTeam1/Rapid-Team-foto; se non c'è o la chiave GitHub non ci arriva, cartella foto/ del repository dell'app.
     Nel CRM la scheda cliente tiene solo il riferimento: c.foto = [{ id, r: repository, p: percorso, sha, w, h, quando, chi, vis: id nota della visita, giro, azienda }]. */
  const FOTO_REPO = "RapidTeam1/Rapid-Team-foto", FOTO_GIORNI = 60;
  const apiDi = repo => "https://api.github.com/repos/" + repo + "/contents/";
  let FOTO_DOVE = null;
  // foto scattate e non ancora inviate: restano sul telefono (IndexedDB, regge molto più di localStorage)
  const idb = (() => {
    let p = null; const mem = new Map();
    const db = () => p || (p = new Promise((res, rej) => { try { const r = indexedDB.open("rapid-team", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("foto"); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); } catch (e) { rej(e); } }));
    const tx = async (m, fn) => { const d = await db(); return new Promise((res, rej) => { const t = d.transaction("foto", m), q = fn(t.objectStore("foto")); t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); }); };
    return { get: k => tx("readonly", s => s.get(k)).catch(() => mem.get(k)), set: (k, v) => tx("readwrite", s => s.put(v, k)).catch(() => { mem.set(k, v); }), del: k => tx("readwrite", s => s.delete(k)).catch(() => { mem.delete(k); }) };
  })();
  // riduce la foto (lato lungo 1280 px, JPEG): basta per leggere un biglietto da visita ingrandendo
  function riduciFoto(file, max) {
    max = max || 1280;
    return new Promise((res, rej) => { const img = new Image(), u = URL.createObjectURL(file);
      img.onload = async () => { URL.revokeObjectURL(u);
        const sc = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight)), w = Math.max(1, Math.round(img.naturalWidth * sc)), h = Math.max(1, Math.round(img.naturalHeight * sc));
        const c = document.createElement("canvas"); c.width = w; c.height = h; const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, w, h); g.drawImage(img, 0, 0, w, h);
        let blob = null; for (const q of [.82, .72, .62, .5]) { blob = await new Promise(r => c.toBlob(r, "image/jpeg", q)); if (!blob || blob.size < 420000) break; }
        blob ? res({ blob, w, h }) : rej(new Error("Immagine non leggibile")); };
      img.onerror = () => { URL.revokeObjectURL(u); rej(new Error("Formato della foto non supportato")); };
      img.src = u; });
  }
  async function chiudeBin(bytes, destinatari) {
    const k = await S.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt"]);
    const raw = await S.exportKey("raw", k), iv = rnd(12), wraps = {};
    for (const u of destinatari) wraps[u.nome] = tob64(await S.encrypt({ name: "RSA-OAEP" }, await pubblica(u), raw));
    return { wraps, iv: tob64(iv), ct: tob64(await S.encrypt({ name: "AES-GCM", iv }, k, bytes)), tipo: "image/jpeg" };
  }
  async function apreBin(b, pk, nome) {
    const raw = await chiaveBusta(b, pk, nome); if (!raw) return null;
    const k = await S.importKey("raw", raw, "AES-GCM", false, ["decrypt"]);
    return new Uint8Array(await S.decrypt({ name: "AES-GCM", iv: b64(b.iv) }, k, b64(b.ct)));
  }
/* v130: numeri di un cliente, il cellulare per primo: [{ k: "Cellulare", n }, { k: "Telefono", n }] (solo quelli scritti) */
  const cifre = n => String(n || "").replace(/[^\d+]/g, "");
  const numeri = x => [["Cellulare", x && x.cellulare], ["Telefono", x && x.telefono]].map(([k, n]) => ({ k, n: String(n || "").trim() })).filter((v, i, A) => cifre(v.n) && !(i && cifre(A[0].n) === cifre(v.n)));
  // è un cellulare? Italia (anche senza prefisso), San Marino, Francia, Belgio, Spagna, Germania, Austria, Svizzera, Paesi Bassi, Lussemburgo, Regno Unito
  const eCell = n => { const d = cifre(n).replace(/^00/, "+"); return /^(\+39)?3\d{8,9}$/.test(d) || /^\+(3786|33[67]|324[5-9]|34[67]|491[567]|436(?:5|6[0-14-9]|[7-9])|417|316|3526|447)\d+$/.test(d); };
  // numero di Google: all'estero con il prefisso internazionale (dall'Italia si chiama solo così)
  const numGoogle = p => { const a = p.nationalPhoneNumber || "", b = p.internationalPhoneNumber || ""; return b && !/^\+39/.test(b) ? b : a || b; };
  async function caricaFoto(ctx, blob, meta) {
    const busta = await chiudeBin(new Uint8Array(await blob.arrayBuffer()), ctx.utenti);
    const id = "f-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7), p = "foto/" + id + ".json";
    const prova = FOTO_DOVE ? [FOTO_DOVE] : [FOTO_REPO, REPO];
    for (const repo of prova) {
      const body = { message: "Foto (" + ctx.nome + ")", content: utf8b64(JSON.stringify(busta)) }; if (repo === REPO) body.branch = BRANCH;
      const r = await fetch(apiDi(repo) + p, { method: "PUT", headers: Object.assign(hdr(ctx.tok), { "Content-Type": "application/json" }), body: JSON.stringify(body) });
      if (r.ok) { let sha = ""; try { sha = ((await r.json()).content || {}).sha || ""; } catch (e) {} FOTO_DOVE = repo; return Object.assign({ id, r: repo, p, sha }, meta); }
      if (repo !== REPO && !FOTO_DOVE && (r.status === 404 || r.status === 403)) continue;
      throw errore(r.status);
    }
    throw errore(404);
  }
  const FOTO_URL = new Map();
  // apre una foto salvata: restituisce l'indirizzo locale dell'immagine (decifrata sul telefono)
  async function apriFoto(ctx, f) {
    if (FOTO_URL.has(f.id)) return FOTO_URL.get(f.id);
    if (!ctx.tok) throw new Error("Per vedere le foto serve la chiave GitHub.");
    const r = await fetch(apiDi(f.r) + f.p + "?t=" + Date.now(), { headers: Object.assign(hdr(ctx.tok), { Accept: "application/vnd.github.raw+json" }), cache: "no-store" });
    if (r.status === 404) throw new Error("Foto già cancellata.");
    if (!r.ok) throw errore(r.status);
    const by = await apreBin(JSON.parse(await r.text()), ctx.pk, ctx.nome); if (!by) throw new Error("Questa foto è stata salvata prima che " + ctx.nome + " entrasse nel team.");
    const u = URL.createObjectURL(new Blob([by], { type: "image/jpeg" })); FOTO_URL.set(f.id, u); return u;
  }
  async function cancellaFile(ctx, f) {
    for (let i = 0; i < 3; i++) {
      let sha = i === 0 ? f.sha : "";
      if (!sha) { const g = await fetch(apiDi(f.r) + f.p + "?t=" + Date.now(), { headers: hdr(ctx.tok), cache: "no-store" }); if (g.status === 404) return; if (!g.ok) throw errore(g.status); sha = (await g.json()).sha; }
      const body = { message: "Foto cancellata (" + ctx.nome + ")", sha }; if (f.r === REPO) body.branch = BRANCH;
      const r = await fetch(apiDi(f.r) + f.p, { method: "DELETE", headers: Object.assign(hdr(ctx.tok), { "Content-Type": "application/json" }), body: JSON.stringify(body) });
      if (r.ok || r.status === 404) return;
      if (r.status !== 409 && r.status !== 422) throw errore(r.status);
    }
  }
  // toglie delle foto dagli esiti (un solo salvataggio) e poi cancella i file; restituisce le foto tolte
  async function eliminaFoto(ctx, ids) {
    const tolte = [];
    await modifica(ESITI, ctx.tok, async lista => {
      lista = Array.isArray(lista) ? lista : []; tolte.length = 0;
      const AP = await Promise.all(lista.map(b => apre(b, ctx.pk, ctx.nome).catch(() => null)));
      for (let i = 0; i < lista.length; i++) {
        const e = AP[i]; if (!e || !Array.isArray(e.foto) || !e.foto.some(f => ids.includes(f.id))) continue;
        tolte.push(...e.foto.filter(f => ids.includes(f.id))); e.foto = e.foto.filter(f => !ids.includes(f.id)); e.modificato = new Date().toISOString();
        lista[i] = Object.assign({ id: lista[i].id }, await chiude(e, destEsito(e.chi, ctx.utenti)));
      }
      return lista;
    }, "Esiti: " + (ids.length === 1 ? "foto cancellata" : ids.length + " foto cancellate") + " (" + ctx.nome + ")");
    for (const f of tolte) { try { await cancellaFile(ctx, f); } catch (e) {} const u = FOTO_URL.get(f.id); if (u) { URL.revokeObjectURL(u); FOTO_URL.delete(f.id); } }
    return tolte;
  }
  // Andrea (o chiunque) ha copiato l'esito nel CRM aziendale: l'esito diventa «trascritto» (resta come archivio) e le sue foto si cancellano
  async function segnaTrascritto(ctx, nid) {
    let tolte = []; const quando = new Date().toISOString();
    await modifica(ESITI, ctx.tok, async lista => {
      lista = Array.isArray(lista) ? lista : []; tolte = [];
      const i = lista.findIndex(b => b.id === nid); if (i < 0) return lista;
      const e = await apre(lista[i], ctx.pk, ctx.nome); if (!e) throw new Error("Questo esito non si apre con il tuo account.");
      tolte = Array.isArray(e.foto) ? e.foto : []; e.foto = []; e.trascritto = { da: ctx.nome, quando }; e.modificato = quando;
      lista[i] = Object.assign({ id: nid }, await chiude(e, destEsito(e.chi, ctx.utenti)));
      return lista;
    }, "Esito trascritto (" + ctx.nome + ")");
    for (const f of tolte) { try { await cancellaFile(ctx, f); } catch (e) {} }
    return tolte.length;
  }
  // esito di prova o sbagliato: lo toglie con le sue foto
  async function eliminaEsito(ctx, nid) {
    let tolte = [];
    await modifica(ESITI, ctx.tok, async lista => {
      lista = Array.isArray(lista) ? lista : []; tolte = [];
      const i = lista.findIndex(b => b.id === nid); if (i < 0) return lista;
      let e = null; try { e = await apre(lista[i], ctx.pk, ctx.nome); } catch (er) {}
      tolte = e && Array.isArray(e.foto) ? e.foto : []; lista.splice(i, 1); return lista;
    }, "Esito eliminato (" + ctx.nome + ")");
    for (const f of tolte) { try { await cancellaFile(ctx, f); } catch (e) {} }
    return tolte.length;
  }
  // foto più vecchie di 60 giorni: si cancellano da sole (controllo una volta al giorno per dispositivo, da chi ha la chiave GitHub)
  async function pulisciFoto(ctx, elenco) {
    if (!ctx.tok || navigator.onLine === false) return 0;
    const oggi = new Date().toISOString().slice(0, 10); try { if (localStorage.getItem("rt-pulizia-foto") === oggi) return 0; } catch (e) {}
    const lim = Date.now() - FOTO_GIORNI * 864e5;
    const ids = (elenco || []).flatMap(e => (Array.isArray(e.foto) ? e.foto : []).filter(f => new Date(f.quando || 0).getTime() < lim).map(f => f.id));
    try { localStorage.setItem("rt-pulizia-foto", oggi); } catch (e) {}
    if (!ids.length) return 0;
    return (await eliminaFoto(ctx, ids)).length;
  }
  /* ---------- visore delle foto: schermo intero, ingrandimento con due dita (o doppio tocco), Scarica, Trascritta ---------- */
  function vedi(foto, i0, op) {
    op = op || {};
    if (!document.getElementById("rt-vis-css")) { const st = document.createElement("style"); st.id = "rt-vis-css";
      st.textContent = "#rt-vis{position:fixed;inset:0;z-index:200;background:#000;color:#fff;display:flex;flex-direction:column;font:600 15px/1.3 Archivo,system-ui,sans-serif;touch-action:none}"
        + "#rt-vis .vt{display:flex;align-items:center;gap:10px;padding:max(10px,env(safe-area-inset-top)) 12px 10px;background:rgba(0,0,0,.6)}#rt-vis .vt span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}"
        + "#rt-vis .va{flex:1;position:relative;overflow:hidden}#rt-vis img{position:absolute;left:50%;top:50%;max-width:100%;max-height:100%;transform-origin:center;user-select:none;-webkit-user-drag:none}"
        + "#rt-vis .vb{display:flex;flex-wrap:wrap;gap:8px;justify-content:center;padding:10px 12px max(12px,env(safe-area-inset-bottom));background:rgba(0,0,0,.6)}"
        + "#rt-vis button,#rt-vis a.b{min-height:46px;padding:0 16px;border-radius:12px;border:1px solid #444;background:#1c1c20;color:#fff;font:inherit;cursor:pointer;text-decoration:none;display:inline-flex;align-items:center}"
        + "#rt-vis .tr{background:#1d8a4b;border-color:#1d8a4b}#rt-vis .x{min-width:46px;justify-content:center;font-size:22px;padding:0}#rt-vis .msg{position:absolute;inset:auto 0 50% 0;text-align:center;color:#ccc}";
      document.head.appendChild(st); }
    let i = i0 || 0, sc = 1, tx = 0, ty = 0, url = "";
    const v = document.createElement("div"); v.id = "rt-vis"; v.setAttribute("role", "dialog"); v.setAttribute("aria-modal", "true");
    v.innerHTML = `<div class="vt"><button class="x" type="button" data-v="x" aria-label="Chiudi">×</button><span></span>${foto.length > 1 ? '<button type="button" data-v="p" aria-label="Foto precedente">‹</button><button type="button" data-v="n" aria-label="Foto successiva">›</button>' : ""}</div>
      <div class="va"><p class="msg">Apro la foto…</p><img alt=""></div>
      <div class="vb"><a class="b" data-v="d" download>Scarica</a>${op.elimina ? '<button class="tr" type="button" data-v="t">Trascritta: cancella foto</button>' : ""}</div>`;
    document.body.appendChild(v);
    const img = v.querySelector("img"), msg = v.querySelector(".msg"), tit = v.querySelector(".vt span"), dl = v.querySelector("[data-v=d]");
    const tr = () => { img.style.transform = `translate(-50%,-50%) translate(${tx}px,${ty}px) scale(${sc})`; };
    const mostra = async () => {
      const f = foto[i]; sc = 1; tx = ty = 0; tr(); img.removeAttribute("src"); msg.hidden = false; msg.textContent = "Apro la foto…";
      tit.textContent = (foto.length > 1 ? (i + 1) + " di " + foto.length + " · " : "") + (f.azienda || "") + (f.chi ? " · " + f.chi : "") + (f.quando ? " · " + new Date(f.quando).toLocaleDateString("it-IT") : "");
      try { url = await op.apri(f); img.src = url; msg.hidden = true; dl.href = url; dl.setAttribute("download", ((f.azienda || "foto").replace(/[^\w\- ]+/g, "").trim() || "foto") + "-" + (i + 1) + ".jpg"); }
      catch (e) { msg.textContent = e.message || "Foto non disponibile."; dl.removeAttribute("href"); }
    };
    const chiudi = () => { v.remove(); document.removeEventListener("keydown", tk); if (op.chiusa) op.chiusa(); };
    const tk = e => { if (e.key === "Escape") chiudi(); else if (e.key === "ArrowRight" && foto.length > 1) { i = (i + 1) % foto.length; mostra(); } else if (e.key === "ArrowLeft" && foto.length > 1) { i = (i - 1 + foto.length) % foto.length; mostra(); } };
    document.addEventListener("keydown", tk);
    v.addEventListener("click", async e => { const b = e.target.closest("[data-v]"); if (!b) return; const a = b.dataset.v;
      if (a === "x") chiudi(); else if (a === "n") { i = (i + 1) % foto.length; mostra(); } else if (a === "p") { i = (i - 1 + foto.length) % foto.length; mostra(); }
      else if (a === "t") { if (!b.dataset.c) { b.dataset.c = 1; b.textContent = "Tocca di nuovo: la foto si cancella per tutti"; return; }
        b.disabled = true; b.textContent = "Cancello…";
        try { await op.elimina(foto[i]); foto.splice(i, 1); if (!foto.length) { chiudi(); return; } i = Math.min(i, foto.length - 1); mostra(); }
        catch (x) { msg.hidden = false; msg.textContent = x.message || "Cancellazione non riuscita."; }
        b.disabled = false; delete b.dataset.c; b.textContent = "Trascritta: cancella foto"; } });
    // due dita = ingrandisci, un dito = sposta, doppio tocco = 2,5x / torna
    const pt = new Map(); let d0 = 0, s0 = 1, last = 0, lx = 0, ly = 0;
    const area = v.querySelector(".va");
    area.addEventListener("pointerdown", e => { area.setPointerCapture(e.pointerId); pt.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pt.size === 2) { const [a, b] = [...pt.values()]; d0 = Math.hypot(a.x - b.x, a.y - b.y); s0 = sc; }
      else { lx = e.clientX; ly = e.clientY; const t = Date.now(); if (t - last < 300) { sc = sc > 1 ? 1 : 2.5; if (sc === 1) tx = ty = 0; tr(); } last = t; } });
    area.addEventListener("pointermove", e => { if (!pt.has(e.pointerId)) return; pt.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pt.size === 2) { const [a, b] = [...pt.values()]; sc = Math.min(6, Math.max(1, s0 * Math.hypot(a.x - b.x, a.y - b.y) / (d0 || 1))); if (sc === 1) tx = ty = 0; tr(); }
      else if (pt.size === 1 && sc > 1) { tx += e.clientX - lx; ty += e.clientY - ly; lx = e.clientX; ly = e.clientY; tr(); } });
    const su = e => { pt.delete(e.pointerId); if (pt.size === 1) { const [a] = [...pt.values()]; lx = a.x; ly = a.y; } };
    area.addEventListener("pointerup", su); area.addEventListener("pointercancel", su);
    area.addEventListener("wheel", e => { e.preventDefault(); sc = Math.min(6, Math.max(1, sc * (e.deltaY < 0 ? 1.15 : 1 / 1.15))); if (sc === 1) tx = ty = 0; tr(); }, { passive: false });
    mostra();
  }
  /* ---------- spese di viaggio ----------
     Si inserisce il prezzo dello scontrino (IVA compresa); l'app scorpora l'IVA con l'aliquota della categoria e conta il prezzo senza IVA.
     Ogni spesa è una busta in dati/spese.json, leggibile da chi l'ha inserita e da amministratori / «vede tutti». */
  const SPESE = "dati/spese.json";
  const CAT_SPESA = [["pranzo", "Pranzo"], ["cena", "Cena"], ["pernottamento", "Pernottamento"], ["benzina", "Benzina"], ["autostrada", "Autostrada"]];
  const ALIQUOTE = { pranzo: 10, cena: 10, pernottamento: 10, benzina: 22, autostrada: 22 };
  // carburante e pedaggi stimati dal percorso: prezzo benzina (€/l), consumo (l/100 km), pedaggio medio (€/km, IVA compresa), partenza e rientro
  const VIAGGIO = { prezzo: 1.93, consumo: 6.5, tariffa: 0.08, partenza: "Via Fossombrone 2, Ravenna RA" };
  const viaggio = cfg => Object.assign({}, VIAGGIO, (cfg && cfg.viaggio) || {});
  const aliquote = cfg => Object.assign({}, ALIQUOTE, (cfg && cfg.aliquote) || {});
  const cent = x => Math.round(x * 100) / 100;
  const scorpora = (lordo, al) => { const netto = cent(lordo / (1 + al / 100)); return { netto, iva: cent(lordo - netto) }; };
  const euro = x => { const o = { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: "always" }; let t; try { t = (Number(x) || 0).toLocaleString("it-IT", o); } catch (e) { t = (Number(x) || 0).toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); } return t + " €"; };
  const spese = ctx => buste(ctx, SPESE);
  async function salvaSpesa(ctx, sp) {
    const dest = ctx.utenti.filter(u => u.admin || u.tutti || u.nome === sp.chi);
    const b = Object.assign({ id: sp.id }, await chiude(sp, dest));
    // importo vero dell'autostrada: toglie la stima dello stesso giorno dello stesso giro
    const via = sp.cat === "autostrada" && !sp.stima && sp.giro ? "s-auto-a-" + sp.giro + "-" + sp.giorno : null;
    await modifica(SPESE, ctx.tok, l => { l = (Array.isArray(l) ? l : []).filter(x => x.id !== via); const i = l.findIndex(x => x.id === sp.id); if (i >= 0) l[i] = b; else l.push(b); return l; },
      "Spesa " + sp.cat + " " + sp.giorno + " (" + ctx.nome + ")");
  }
  // più spese in un solo salvataggio (es. carburante e autostrada di tutto un giro); togli = id da cancellare prima
  async function salvaSpese(ctx, elenco, togli, messaggio) {
    const nuove = [];
    for (const sp of elenco) nuove.push(Object.assign({ id: sp.id }, await chiude(sp, ctx.utenti.filter(u => u.admin || u.tutti || u.nome === sp.chi))));
    await modifica(SPESE, ctx.tok, l => { l = (Array.isArray(l) ? l : []).filter(x => !(togli || []).includes(x.id));
      for (const b of nuove) { const i = l.findIndex(x => x.id === b.id); if (i >= 0) l[i] = b; else l.push(b); } return l; }, messaggio || "Spese: " + elenco.length + " (" + ctx.nome + ")");
  }
  const eliminaSpesa = (ctx, id) => modifica(SPESE, ctx.tok, l => (l || []).filter(x => x.id !== id), "Spesa cancellata (" + ctx.nome + ")");
  // righe del giro che non sono visite: «hotel» (notte, con Waze) e «pausa» (pranzo, informazioni)
  const visita = t => !(t && t.riga);
  const eliminaLista = (ctx, id, titolo) => modifica("dati/liste.json", ctx.tok, lista => (lista || []).filter(b => b.id !== id), "Lista clienti eliminata: " + titolo + " (" + ctx.nome + ")");


  /* ---------- testi modificabili dagli amministratori (v113) ----------
     config.testi = { "testo originale": "testo nuovo" }. Vale per ogni testo fisso dell'app (e per i segnaposto dei campi)
     ovunque compaia, su tutte le pagine; i testi non toccati restano quelli del codice. */
  let TESTI = {}, OSS = null;
  const ORIG = new WeakMap(), ORIGP = new WeakMap();
  const NO_TX = new Set(["SCRIPT", "STYLE", "TEXTAREA", "SELECT", "OPTION", "CODE", "NOSCRIPT", "SVG", "svg"]);
  const normT = s => String(s || "").replace(/\s+/g, " ").trim();
  const haT = k => Object.prototype.hasOwnProperty.call(TESTI, k);
  function txNodo(n) {
    const p = n.parentElement; if (!p || NO_TX.has(p.nodeName) || p.closest("[data-rt-no], svg")) return;
    const v = n.nodeValue, t = normT(v); if (!t) return;
    let k = ORIG.get(n);
    if (k != null && t !== k && !(haT(k) && t === normT(TESTI[k]))) { ORIG.delete(n); k = null; } // l'app ha cambiato il testo: si riparte
    if (k == null) k = t;
    const voluto = haT(k) ? normT(TESTI[k]) : k;
    if (haT(k)) ORIG.set(n, k);
    if (t !== voluto) { const m = v.match(/^(\s*)[\s\S]*?(\s*)$/); n.nodeValue = m[1] + voluto + m[2]; }
    if (!haT(k)) ORIG.delete(n);
  }
  function txPh(el) {
    const v = el.getAttribute("placeholder"); if (v == null) return; const t = normT(v); if (!t) return;
    let k = ORIGP.get(el); if (k != null && t !== k && !(haT(k) && t === normT(TESTI[k]))) { ORIGP.delete(el); k = null; }
    if (k == null) k = t; const voluto = haT(k) ? normT(TESTI[k]) : k;
    if (haT(k)) ORIGP.set(el, k); else ORIGP.delete(el);
    if (t !== voluto) el.setAttribute("placeholder", voluto);
  }
  function txSotto(root) {
    if (!root) return;
    if (root.nodeType === 3) return txNodo(root);
    if (root.nodeType !== 1 && root.nodeType !== 9 && root.nodeType !== 11) return;
    if (root.nodeType === 1 && root.hasAttribute("placeholder")) txPh(root);
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) txNodo(n);
    if (root.querySelectorAll) root.querySelectorAll("[placeholder]").forEach(txPh);
  }
  function testi(map) {
    TESTI = Object.assign({}, map || {});
    if (!OSS && (Object.keys(TESTI).length || sessionStorage.getItem("rt-mt"))) {
      OSS = new MutationObserver(R => { for (const r of R) {
        if (r.type === "characterData") txNodo(r.target);
        else if (r.type === "attributes") txPh(r.target);
        else r.addedNodes.forEach(txSotto); } });
      const via = () => { OSS.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["placeholder"] }); txSotto(document.body); };
      if (document.body) via(); else document.addEventListener("DOMContentLoaded", via);
    } else if (document.body) txSotto(document.body);
  }
  const origDi = n => n.nodeType === 3 ? (ORIG.get(n) || normT(n.nodeValue)) : (ORIGP.get(n) || normT(n.getAttribute("placeholder")));
  // modalità «Modifica testi»: una barra in basso; con «Modifica» acceso ogni tocco apre il testo toccato invece di usare l'app
  let MT = null;
  function modoTesti(ctx, acceso) {
    if (acceso === false) { sessionStorage.removeItem("rt-mt"); if (MT) MT.fine(); return; }
    if (!ctx || !ctx.admin || MT) return;
    sessionStorage.setItem("rt-mt", "1"); testi(ctx.config.testi);
    const st = document.createElement("style"); st.textContent = `
.rt-mt-on .rt-mt-h{outline:2px dashed #e41519!important;outline-offset:2px;cursor:text!important}
.rt-mt-bar{position:fixed;left:50%;bottom:14px;transform:translateX(-50%);z-index:2147483000;display:flex;gap:8px;align-items:center;flex-wrap:wrap;justify-content:center;max-width:calc(100% - 20px);background:#111827;color:#fff;border-radius:14px;padding:8px 10px 8px 14px;font:600 13px/1.3 Archivo,system-ui,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.4)}
.rt-mt-bar button{border:0;border-radius:9px;padding:8px 12px;font:700 13px Archivo,system-ui,sans-serif;cursor:pointer;background:#374151;color:#fff}
.rt-mt-bar button.on{background:#e41519}
.rt-mt-dlg{position:fixed;inset:0;z-index:2147483001;background:rgba(0,0,0,.45);display:grid;place-items:center;padding:16px}
.rt-mt-dlg>div{width:min(520px,100%);max-height:90vh;overflow:auto;background:#fff;color:#111;border-radius:16px;padding:18px;font:15px/1.4 Archivo,system-ui,sans-serif;box-shadow:0 20px 50px rgba(0,0,0,.4)}
.rt-mt-dlg h3{margin:0 0 10px;font-size:18px}.rt-mt-dlg small{display:block;color:#555;margin:10px 0 4px;font-weight:700}
.rt-mt-dlg .o{background:#f3f4f6;border-radius:10px;padding:8px 10px;white-space:pre-wrap}
.rt-mt-dlg textarea{width:100%;box-sizing:border-box;min-height:90px;border:1px solid #cbd5e1;border-radius:10px;padding:10px;font:15px/1.4 Archivo,system-ui,sans-serif}
.rt-mt-dlg .b{display:flex;gap:8px;flex-wrap:wrap;margin-top:14px}.rt-mt-dlg .b button{border:1px solid #cbd5e1;background:#fff;border-radius:10px;padding:9px 14px;font:700 14px Archivo,system-ui,sans-serif;cursor:pointer}
.rt-mt-dlg .b .s{background:#e41519;border-color:#e41519;color:#fff}.rt-mt-dlg .b .r{color:#b91c1c}.rt-mt-dlg p{margin:8px 0 0;font-size:13px;color:#555}`;
    document.head.appendChild(st);
    const bar = document.createElement("div"); bar.className = "rt-mt-bar"; bar.setAttribute("data-rt-no", "");
    bar.innerHTML = '<span>Modifica testi</span><button type="button" data-m="1" class="on">Tocca per modificare</button><button type="button" data-m="0">Usa l\'app</button><button type="button" data-f>Fine</button>';
    document.body.appendChild(bar);
    let attivo = true, hov = null;
    const segna = on => { attivo = on; document.documentElement.classList.toggle("rt-mt-on", on); bar.querySelector('[data-m="1"]').classList.toggle("on", on); bar.querySelector('[data-m="0"]').classList.toggle("on", !on); if (!on && hov) { hov.classList.remove("rt-mt-h"); hov = null; } };
    segna(true);
    const nodoDa = e => {
      const t = e.target; if (!t || t.closest && t.closest("[data-rt-no]")) return null;
      if ((t.nodeName === "INPUT" || t.nodeName === "TEXTAREA") && normT(t.getAttribute("placeholder")) && !t.value) return t;
      let n = null;
      try { if (document.caretPositionFromPoint) { const c = document.caretPositionFromPoint(e.clientX, e.clientY); n = c && c.offsetNode; }
        else if (document.caretRangeFromPoint) { const r = document.caretRangeFromPoint(e.clientX, e.clientY); n = r && r.startContainer; } } catch (x) {}
      if (n && n.nodeType === 3 && normT(n.nodeValue) && t.contains(n)) return n;
      for (const c of t.childNodes) if (c.nodeType === 3 && normT(c.nodeValue)) return c;
      return null;
    };
    const blocca = e => { if (!attivo || (e.target.closest && e.target.closest("[data-rt-no]"))) return; e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation(); };
    const clic = e => {
      if (!attivo || (e.target.closest && e.target.closest("[data-rt-no]"))) return;
      blocca(e); const n = nodoDa(e); if (!n) return; if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
      apriTesto(n);
    };
    const sopra = e => { if (!attivo) return; const n = nodoDa(e), el = n ? (n.nodeType === 3 ? n.parentElement : n) : null;
      if (hov && hov !== el) hov.classList.remove("rt-mt-h"); hov = el; if (el) el.classList.add("rt-mt-h"); };
    function apriTesto(n) {
      const k = origDi(n), ph = n.nodeType === 1, ora = haT(k) ? TESTI[k] : k;
      const d = document.createElement("div"); d.className = "rt-mt-dlg"; d.setAttribute("data-rt-no", "");
      d.innerHTML = `<div role="dialog" aria-modal="true" aria-label="Modifica testo"><h3>${ph ? "Testo dentro il campo" : "Modifica testo"}</h3>
        <small>Testo originale</small><div class="o"></div><small>Nuovo testo</small><textarea></textarea>
        <p>Cambia questo testo ovunque compaia nell'app, per tutto il team. Non scrivere nomi di clienti o dati riservati: i testi non sono cifrati.</p>
        <div class="b"><button type="button" class="s">Salva</button>${haT(k) ? '<button type="button" class="r">Torna all\'originale</button>' : ""}<button type="button" class="x">Annulla</button></div></div>`;
      d.querySelector(".o").textContent = k; const ta = d.querySelector("textarea"); ta.value = ora;
      document.body.appendChild(d); ta.focus(); ta.select();
      const chiudi = () => d.remove();
      const salva = async nuovo => {
        const bs = d.querySelectorAll("button"); bs.forEach(b => b.disabled = true);
        try {
          if (!ctx.tok) throw new Error("Il salvataggio non è attivo: manca la chiave GitHub.");
          ctx.config = await modifica("dati/config.json", ctx.tok, c => { c = c || {}; const T = Object.assign({}, c.testi || {});
            if (nuovo == null || normT(nuovo) === k) delete T[k]; else T[k] = normT(nuovo);
            c.testi = T; return c; }, "Testi dell'app aggiornati (" + ctx.nome + ")");
          testi(ctx.config.testi); chiudi();
          avviso(nuovo == null || normT(nuovo) === k ? "Testo originale ripristinato." : "Testo salvato: i colleghi lo vedono entro qualche minuto.");
        } catch (x) { bs.forEach(b => b.disabled = false); avviso(x.message || "Salvataggio non riuscito: riprova.", true); }
      };
      d.addEventListener("click", e => { if (e.target === d) chiudi(); });
      d.querySelector(".x").onclick = chiudi;
      d.querySelector(".s").onclick = () => { const v = normT(ta.value); if (v === normT(ora)) { chiudi(); return; } if (!v) { avviso("Il testo non può restare vuoto: usa «Torna all'originale».", true); return; } salva(v); };
      const r = d.querySelector(".r"); if (r) r.onclick = () => salva(null);
      ta.addEventListener("keydown", e => { if (e.key === "Escape") chiudi(); if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) d.querySelector(".s").click(); });
    }
    function avviso(t, err) { const a = document.createElement("div"); a.setAttribute("data-rt-no", ""); a.textContent = t;
      a.style.cssText = `position:fixed;left:50%;bottom:74px;transform:translateX(-50%);z-index:2147483002;background:${err ? "#b91c1c" : "#111827"};color:#fff;border-radius:12px;padding:10px 14px;font:600 14px Archivo,system-ui,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.35);max-width:calc(100% - 24px)`;
      document.body.appendChild(a); setTimeout(() => a.remove(), err ? 7000 : 3500); }
    ["pointerdown", "mousedown", "mouseup", "touchstart", "touchend", "dblclick", "submit", "change", "input", "keydown"].forEach(t => window.addEventListener(t, blocca, true));
    window.addEventListener("click", clic, true); window.addEventListener("mouseover", sopra, true);
    bar.addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return;
      if (b.dataset.f != null) modoTesti(ctx, false); else segna(b.dataset.m === "1"); });
    MT = { fine() { ["pointerdown", "mousedown", "mouseup", "touchstart", "touchend", "dblclick", "submit", "change", "input", "keydown"].forEach(t => window.removeEventListener(t, blocca, true));
      window.removeEventListener("click", clic, true); window.removeEventListener("mouseover", sopra, true);
      if (hov) hov.classList.remove("rt-mt-h"); document.documentElement.classList.remove("rt-mt-on"); bar.remove(); st.remove(); MT = null; } };
  }

  return { REPO, BRANCH, COLORI, BUSTE, ESITI, STORICO, esiti, destEsito, ok, esc, b64, tob64, sess, apriChiave, privata, password, nuovoUtente, ricifraChiave, chiude, apre, riconsegna,
    numeri, eCell, numGoogle, destinatariGiro, leggi, daAPI, daSito, modifica, carica, giri, liste, salvaGiro, salvaLista, eliminaGiro, eliminaLista, colori,
    normC, codaNote, inviaNote, cartelleDi, SPUNTE, chiaveVisita, chiaveContenuto, spunte, salvaSpunte, coda, applica, fatteGiro,
    SPESE, CAT_SPESA, ALIQUOTE, aliquote, scorpora, euro, spese, salvaSpesa, salvaSpese, eliminaSpesa, VIAGGIO, viaggio,
    idb, riduciFoto, caricaFoto, apriFoto, eliminaFoto, pulisciFoto, segnaTrascritto, eliminaEsito, vedi, visita, FOTO_REPO, FOTO_GIORNI, testi, modoTesti };
})();
