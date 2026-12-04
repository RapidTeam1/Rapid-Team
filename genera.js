// Rapid Team: «Genera giro» (metodo del 04/12/2026, semplice e prevedibile).
// GEN.pianifica(o): ORDINE = anello in linea d'aria dalla partenza (lo stesso di «Metti in ordine di percorso»);
//   GIORNI = l'anello tagliato in o.giorni tratti consecutivi con carico simile (viaggio stimato + visite);
//   gli appuntamenti con data restano nel loro giorno; quelli con l'ora vanno nel punto del giorno dove si arriva in tempo
//   allungando meno la strada (gli altri clienti non cambiano ordine). Restituisce { seq, date, fuori, avvisi }.
// GEN.simula(o, seq, date): orari di arrivo senza cambiare l'ordine (ritardi sugli appuntamenti, visite oltre l'orario
//   di fine, clienti di solito chiusi, appuntamenti in un giorno diverso): sono solo avvisi, l'ordine lo corregge chi prepara il giro.
// GEN.riordina(o, seq, date, gi): percorso più corto in linea d'aria del solo giorno gi.
// o.clienti [{ azienda, periodi:[[giorno 0-6, apre, chiude]], appuntamento, app_data, app_ora, app_ora_a }],
// o.aria(i, j) minuti in linea d'aria, o.tempo(i, j) minuti di viaggio (Google o stima); 0 = partenza, 1..n = clienti;
// o.dal, o.ora, o.durata, o.fine, o.giorni, o.sabato, o.orari (false: gli orari di apertura sono solo avviso).
"use strict";
(function (root) {
  const MARGINE = 5; // minuti in più per ogni spostamento (parcheggio, ingresso)
  const min = s => { const m = String(s || "").match(/^(\d{1,2})[:.](\d{2})/); return m ? +m[1] * 60 + +m[2] : null; };
  const hhmm = m => Math.floor(m / 60) + ":" + String(Math.round(m) % 60).padStart(2, "0");
  const dt = s => { const [y, m, d] = String(s).split("-").map(Number); return new Date(y, m - 1, d); };
  const iso = d => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  // fine della fascia (null se l'appuntamento è a ora precisa o se la fascia non ha senso)
  const fineFascia = (c, m) => { const z = min(c.app_ora_a); return z != null && m != null && z > m ? z : null; };
  const limite = f => f.z != null ? f.z : f.m; // ultimo orario utile per iniziare la visita

  // finestre di apertura di un giorno della settimana, in minuti dalla mezzanotte
  function finestre(c, wd) {
    if (!c.periodi || !c.periodi.length) return null; // orari sconosciuti
    const f = [];
    for (const [d, a, z] of c.periodi) {
      if (d === wd) f.push([a, z]);
      else if (z > 1440 && (d + 1) % 7 === wd) f.push([0, z - 1440]); // aperto dalla sera prima
    }
    return f.sort((x, y) => x[0] - y[0]);
  }
  // primo orario utile per iniziare la visita (null = non si può quel giorno)
  function inizioUtile(c, wd, arrivo, durata) {
    const f = finestre(c, wd);
    if (f === null) return arrivo;
    for (const [a, z] of f) { const s = Math.max(arrivo, a); if (s + durata <= z) return s; }
    return null;
  }

  // «Genera giro» (04/12/2026, metodo nuovo, semplice e prevedibile):
  // 1) ORDINE = anello in linea d'aria dalla partenza (come «Metti in ordine di percorso»): nessun calcolo Google decide l'ordine;
  // 2) GIORNI = l'anello tagliato in N tratti consecutivi con un carico simile (viaggio stimato + visite): niente zone mescolate;
  // 3) gli appuntamenti con data restano nel loro giorno, al loro posto nell'anello; gli orari di apertura sono solo avviso.
  // o.aria(i, j) = minuti stimati in linea d'aria (ordine); o.tempo(i, j) = minuti (Google se c'è, altrimenti stima) per il carico.
  // Restituisce { seq:[[k…] per giorno], date:["AAAA-MM-GG"…], fuori:[{k, motivo}], avvisi:[] }; gli orari li calcola simula().
  function pianifica(o) {
    const n = o.clienti.length, dur = +o.durata || 30, N = Math.max(1, Math.min(14, +o.giorni || 1));
    const p0 = min(o.ora) ?? 510, fine = min(o.fine) ?? 1110, W = Math.max(60, fine - p0);
    const A = o.aria || o.tempo, T = (i, j) => i === j ? 0 : o.tempo(i, j) + MARGINE;
    const avvisi = [], fuori = [], it = s => s.split("-").reverse().join("/");
    // giorni di lavoro del giro (domenica sempre esclusa, sabato solo se si lavora)
    const date = []; for (let x = dt(o.dal), g = 0; date.length < N && g < 60; x.setDate(x.getDate() + 1), g++) { const w = x.getDay(); if (w !== 0 && (w !== 6 || o.sabato)) date.push(iso(x)); }
    const giornoDi = {}; date.forEach((d, i) => giornoDi[d] = i);
    // appuntamenti con data: restano nel loro giorno
    const fissi = date.map(() => []), liberi = [];
    o.clienti.forEach((c, i) => { const k = i + 1, m = min(c.app_ora);
      if (!c.appuntamento) { liberi.push(k); return; }
      if (c.app_data) {
        if (giornoDi[c.app_data] != null) { fissi[giornoDi[c.app_data]].push(k); return; }
        if (c.app_data < o.dal) { avvisi.push(`${c.azienda}: l'appuntamento del ${it(c.app_data)} è prima dell'inizio del giro, la visita è trattata come normale.`); liberi.push(k); return; }
        if (c.app_data > date[date.length - 1]) { fuori.push({ k, motivo: "appuntamento del " + it(c.app_data) + ", dopo l'ultimo giorno del giro" }); return; }
        fuori.push({ k, motivo: "appuntamento del " + it(c.app_data) + ", che non è un giorno di lavoro del giro" + (dt(c.app_data).getDay() === 6 ? " (spunta «Lavoro anche il sabato»)" : "") }); return;
      }
      if (N === 1) { fissi[0].push(k); return; } // giro di un giorno: basta l'ora
      if (m != null) avvisi.push(`${c.azienda}: appuntamento alle ${c.app_ora} senza giorno: è trattato come visita normale, indica il giorno nella lista.`);
      liberi.push(k);
    });
    // anello su tutti i clienti nel giro: la posizione nell'anello decide anche dove cadono gli appuntamenti nel loro giorno
    const tutti = liberi.concat(...fissi), ring = ordine(tutti, A), pos = new Map(ring.map((k, i) => [k, i]));
    const F = ring.filter(k => liberi.includes(k)), m = F.length;
    const giorno = (d, i, j) => F.slice(i, j).concat(fissi[d]).sort((a, b) => pos.get(a) - pos.get(b));
    // carico di un giorno: viaggio (con rientro l'ultimo giorno) + visite; costo = carico² (giornate simili) + ore oltre l'orario
    // (con gli appuntamenti con l'ora già al loro posto e le eventuali attese)
    const carico = (d, ks, da) => { ks = conOra(o, ks, da, date[d], N); let t = p0, p = da;
      for (const k of ks) { const c = o.clienti[k - 1], m = min(c.app_ora); t += T(p, k); if (m != null && c.appuntamento && (c.app_data ? c.app_data === date[d] : N === 1)) t = Math.max(t, m); t += dur; p = k; }
      if (d === N - 1 && ks.length) t += T(p, 0); return { h: ks.length ? t - p0 : 0, fine: ks.length ? p : da }; };
    const costo = h => h * h + 9 * Math.max(0, h - W) ** 2;
    // taglio migliore dell'anello in N tratti consecutivi (programmazione dinamica)
    let B = Array.from({ length: m + 1 }, (_, j) => { const ks = giorno(0, 0, j), c = carico(0, ks, 0); return { c: costo(c.h), fine: c.fine, cut: [j] }; });
    for (let d = 1; d < N; d++) {
      const nB = [];
      for (let j = 0; j <= m; j++) { let b = null;
        for (let i = 0; i <= j; i++) { const P = B[i], c = carico(d, giorno(d, i, j), P.fine), x = P.c + costo(c.h);
          if (!b || x < b.c) b = { c: x, fine: c.fine, cut: P.cut.concat(j) }; }
        nB.push(b); }
      B = nB;
    }
    const cut = B[m].cut, seq = cut.map((j, d) => giorno(d, d ? cut[d - 1] : 0, j));
    let da = 0; seq.forEach((ks, d) => { seq[d] = conOra(o, ks, da, date[d], N); if (ks.length) da = seq[d][seq[d].length - 1]; });
    return { seq, date, fuori, avvisi };
  }

  // appuntamenti con l'ora: si tolgono dall'ordine di percorso e si rimettono, uno alla volta, nel punto del giorno
  // dove si arriva in tempo allungando meno la strada (gli altri clienti restano nel loro ordine)
  function conOra(o, ks, da, I, N) {
    const dur = +o.durata || 30, p0 = min(o.ora) ?? 510, T = (i, j) => i === j ? 0 : o.tempo(i, j) + MARGINE;
    const ora = k => { const c = o.clienti[k - 1], m = min(c.app_ora); return c.appuntamento && m != null && (c.app_data ? c.app_data === I : N === 1) ? m : null; };
    const fis = ks.filter(k => ora(k) != null).sort((a, b) => ora(a) - ora(b) || a - b);
    if (!fis.length) return ks.slice();
    const costo = s => { let t = p0, p = da, viaggio = 0, tardi = 0;
      for (const k of s) { const c = o.clienti[k - 1], m = ora(k), arr = t + T(p, k); viaggio += T(p, k);
        let x = arr; if (m != null) { const z = fineFascia(c, m), lim = z != null ? z : m; tardi += Math.max(0, arr - lim); x = Math.max(arr, m); }
        t = x + dur; p = k; }
      return tardi * 10 + viaggio; };
    let s = ks.filter(k => ora(k) == null);
    for (const f of fis) { let b = null, bc = Infinity;
      for (let i = 0; i <= s.length; i++) { const t = s.slice(0, i).concat(f, s.slice(i)), c = costo(t); if (c < bc) { bc = c; b = t; } }
      s = b; }
    return s;
  }

  // ordine di percorso: anello partenza (0) → clienti → partenza in linea d'aria; si parte dal capo più vicino alla partenza
  function ordine(K, A) {
    const s = anello(K, A);
    if (s.length > 1 && A(0, s[s.length - 1]) < A(0, s[0])) s.reverse();
    return s;
  }

  // ricalcola gli orari di una proposta corretta a mano (04/12/2026): seq = [[k, k, …] per ogni giorno], date = ["AAAA-MM-GG" per ogni giorno].
  // Non cambia l'ordine: segnala ritardi sugli appuntamenti, visite oltre l'orario di fine, clienti di solito chiusi e
  // appuntamenti spostati in un giorno diverso dal loro. Restituisce { giorni:[…come pianifica…], avvisi:[] }.
  function simula(o, seq, date) {
    const dur = +o.durata || 30, p0 = min(o.ora) ?? 510, fine = min(o.fine) ?? 1110, rispetta = !!o.orari, N = seq.length;
    const T = (i, j) => i === j ? 0 : o.tempo(i, j) + MARGINE;
    const giorni = [], avvisi = []; let pos = 0;
    seq.forEach((ks, gi) => {
      const I = date[gi], wd = dt(I).getDay(); let cur = pos, t = p0; const V = [];
      for (const k of ks) {
        const c = o.clienti[k - 1], arr = t + T(cur, k), m = min(c.app_ora);
        const fisso = !!(c.appuntamento && m != null && (c.app_data ? c.app_data === I : N === 1));
        let v;
        if (fisso) { const z = fineFascia(c, m), lim = z != null ? z : m, s0 = Math.max(arr, m);
          v = { k, arrivo: arr, inizio: s0, fine: s0 + dur, viaggio: T(cur, k), attesa: s0 - arr, ritardo: Math.max(0, arr - lim), fisso: true, m, z }; }
        else { let s0 = rispetta ? inizioUtile(c, wd, arr, dur) : arr; if (s0 == null) s0 = arr;
          v = { k, arrivo: arr, inizio: s0, fine: s0 + dur, viaggio: T(cur, k), attesa: s0 - arr }; }
        const f = finestre(c, wd); v.chiuso = f !== null && !f.some(([a, z]) => v.inizio >= a && v.inizio + dur <= z);
        if (v.fine > fine) v.oltre = true;
        if (c.appuntamento && c.app_data && c.app_data !== I) v.spostato = c.app_data;
        V.push(v); cur = k; t = v.fine;
      }
      V.forEach(v => { const c = o.clienti[v.k - 1];
        if (v.ritardo > 0) avvisi.push(`${c.azienda}: si arriva circa ${v.ritardo} min dopo ${v.z != null ? "la fine della fascia dell'appuntamento" : "l'orario dell'appuntamento"}.`);
        if (v.spostato) avvisi.push(`${c.azienda}: ha l'appuntamento il ${v.spostato.split("-").reverse().join("/")} ma è nel giorno ${I.split("-").reverse().join("/")}.`); });
      const g = { iso: I, partenza: pos, visite: V };
      if (V.length) pos = V[V.length - 1].k;
      giorni.push(g);
    });
    const u = [...giorni].reverse().find(g => g.visite.length);
    if (u) { const l = u.visite[u.visite.length - 1]; u.rientro = { viaggio: T(l.k, 0), ora: l.fine + T(l.k, 0) }; }
    return { giorni, avvisi };
  }
  // «Riordina questo giorno» (04/12/2026): percorso più corto in linea d'aria del solo giorno, dalla partenza del giorno
  // (casa o ultima visita del giorno prima) verso il primo cliente del giorno dopo (l'ultimo giorno verso casa).
  // Gli orari di apertura NON cambiano l'ordine (restano avvisi); gli appuntamenti con l'ora vanno dove si arriva in tempo.
  function riordina(o, seq, date, gi) {
    const ks = seq[gi].slice(); if (ks.length < 2) return ks;
    const A = o.aria || o.tempo;
    let da = 0; for (let d = gi - 1; d >= 0; d--) if (seq[d].length) { da = seq[d][seq[d].length - 1]; break; }
    const dopo = seq.slice(gi + 1).find(x => x.length), a = dopo ? dopo[0] : 0;
    const c = s => { let t = 0, p = da; for (const k of s) { t += A(p, k); p = k; } return t + A(p, a); };
    const s = ks.slice().sort((x, y) => A(da, x) - A(da, y)); let base = c(s);
    for (let it = 0, meglio = true; meglio && it < 50; it++) { meglio = false;
      for (let i = 0; i < s.length - 1; i++) for (let j = i + 1; j < s.length; j++) { const t = s.slice(0, i).concat(s.slice(i, j + 1).reverse(), s.slice(j + 1)), x = c(t); if (x < base - 0.01) { s.splice(0, s.length, ...t); base = x; meglio = true; } }
      for (let i = 0; i < s.length; i++) for (let j = 0; j < s.length; j++) { if (i === j) continue; const t = s.slice(); const [x] = t.splice(i, 1); t.splice(j, 0, x); const y = c(t); if (y < base - 0.01) { s.splice(0, s.length, ...t); base = y; meglio = true; } } }
    return conOra(o, s, da, date[gi], seq.length);
  }

  // anello più corto partenza (0) → clienti → partenza: vicino più vicino, poi inversioni (2-opt) e spostamenti
  function anello(K, T) {
    if (K.length < 2) return K.slice();
    const costo = s => { let c = 0, p = 0; for (const k of s) { c += T(p, k); p = k; } return c + T(p, 0); };
    const resto = new Set(K), s = []; let p = 0;
    while (resto.size) { let b = null; for (const k of resto) if (b === null || T(p, k) < T(p, b)) b = k; s.push(b); resto.delete(b); p = b; }
    let base = costo(s);
    for (let giro = 0, meglio = true; meglio && giro < 50; giro++) {
      meglio = false;
      for (let i = 0; i < s.length - 1; i++) for (let j = i + 1; j < s.length; j++) {
        const t = s.slice(0, i).concat(s.slice(i, j + 1).reverse(), s.slice(j + 1)), c = costo(t);
        if (c < base - 0.01) { s.splice(0, s.length, ...t); base = c; meglio = true; } }
      for (let i = 0; i < s.length; i++) for (let j = 0; j < s.length; j++) { if (i === j) continue;
        const t = s.slice(); const [x] = t.splice(i, 1); t.splice(j, 0, x); const c = costo(t);
        if (c < base - 0.01) { s.splice(0, s.length, ...t); base = c; meglio = true; } }
    }
    return s;
  }

  // stima in linea d'aria (solo se Google non risponde): km × 1,3 a 60 km/h
  function stimaMinuti(a, b) {
    const R = 6371, r = x => x * Math.PI / 180;
    const h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2;
    return Math.round(2 * R * Math.asin(Math.sqrt(h)) * 1.3);
  }

  // periodi Google (Places API New) → [[giorno, apre, chiude]] in minuti; chiude > 1440 se oltre mezzanotte
  function daPeriodiGoogle(periods) {
    if (!periods) return null;
    return periods.map(p => {
      const o = p.open || {}, c = p.close;
      if (!c) return [o.day ?? 0, 0, 2880];
      const a = (o.hour || 0) * 60 + (o.minute || 0);
      let z = ((c.day - o.day + 7) % 7) * 1440 + (c.hour || 0) * 60 + (c.minute || 0);
      if (z <= a) z += 7 * 1440;
      return [o.day, a, z];
    });
  }

  root.GEN = { pianifica, simula, riordina, anello, ordine, stimaMinuti, daPeriodiGoogle, hhmm, min, MARGINE };
  if (typeof module !== "undefined") module.exports = root.GEN;
})(typeof window !== "undefined" ? window : globalThis);
