// Rapid Team: «Genera giro». Ordina i clienti di una lista, li divide per giorni e propone gli orari
// rispettando gli orari di apertura (da Google) e gli appuntamenti fissati. Il risultato è una proposta.
//
// GEN.pianifica(o) con
//   o.clienti  [{ azienda, periodi:[[giorno 0-6, apre min, chiude min]], appuntamento, app_data "AAAA-MM-GG", app_ora "H:MM", app_ora_a "H:MM" (fine della fascia, facoltativa) }]
//   o.tempo    (i, j) => minuti di viaggio tra il punto i e il punto j (0 = partenza, 1..n = clienti)
//   o.dal "AAAA-MM-GG", o.ora "H:MM" (partenza), o.durata (min), o.max (visite al giorno), o.fine "H:MM" (ultima visita finita entro),
//   o.sabato (true = si lavora anche il sabato), o.giorni (giorni del giro scelti da chi lo prepara, predefinito 1),
//   o.orari (true = gli orari di apertura sono un vincolo; false = solo indicativi: la visita fuori orario viene segnalata con «chiuso»)
// restituisce { giorni:[{ iso, visite:[{ k, arrivo, inizio, fine, viaggio, attesa, ritardo, fisso, m, z, chiuso }], partenza, rientro }], fuori:[{ k, motivo }], avvisi:[] }
// Gli appuntamenti con giorno e ora sono l'unico vincolo fisso; con un solo giorno basta l'ora.
// Appuntamento con fascia (26/11/2026, «passi dalle… alle…»): m = inizio fascia, z = fine fascia; la visita inizia tra m e z.
//
// Ordine delle visite (26/11/2026): l'ultimo giorno conta anche il viaggio di rientro alla partenza, così il giro non finisce
// lontano da casa a zig-zag; a parità di tempo (entro 15 min) si parte dal cliente più vicino alla città di partenza
// e ci si allontana a scaletta, rientrando dal più lontano.
//
// Giri di più giorni (04/12/2026): i clienti si dividono in zone compatte, una per giorno (vedi zone()), con giornate simili
// e dentro le ore di lavoro; la notte si dorme dove si riprende il giorno dopo e l'ultimo giorno si chiude verso casa.
// Prima ogni giorno prendeva i clienti più vicini a dove ci si trovava: il primo giorno girava vicino a casa e lasciava
// clienti sparsi, l'ultimo finiva nel punto più lontano con un lungo rientro.
"use strict";
(function (root) {
  const MARGINE = 5; // minuti in più per ogni spostamento (parcheggio, ingresso)
  const TOLLERANZA = 15; // minuti: entro questa differenza si preferisce l'ordine «dal più vicino alla partenza»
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

  // giri di più giorni: si usa la divisione a zone. Il vecchio metodo («il più vicino da dove sono», che mescola le zone
  // tra un giorno e l'altro) si usa solo se lascia fuori meno clienti o arriva meno in ritardo agli appuntamenti.
  function pianifica(o) {
    const A = pianifica1(o, true);
    if (!(Math.max(1, +o.giorni || 1) > 1)) return A;
    const voto = r => r.fuori.length * 1000 + r.giorni.reduce((t, d) => t + d.visite.reduce((a, v) => a + (v.ritardo || 0), 0), 0);
    if (!voto(A)) return A;
    const B = pianifica1(o, false);
    return voto(B) < voto(A) ? B : A;
  }
  function pianifica1(o, usaAnello) {
    const n = o.clienti.length, dur = +o.durata || 30, max = Math.max(1, +o.max || 99);
    const p0 = min(o.ora) ?? 510, fine = min(o.fine) ?? 1110, N = Math.max(1, Math.min(14, +o.giorni || 1)), rispetta = !!o.orari;
    const IU = (c, wd, arr) => rispetta ? inizioUtile(c, wd, arr, dur) : arr;
    const T = (i, j) => i === j ? 0 : o.tempo(i, j) + MARGINE;
    const avvisi = [], fuori = [], fatti = new Set();
    // appuntamenti fissati (giorno + ora o fascia)
    const fissi = {};
    o.clienti.forEach((c, i) => {
      const k = i + 1;
      if (!c.appuntamento || !c.app_data) return;
      if (c.app_data < o.dal) { avvisi.push(`${c.azienda}: l'appuntamento del ${c.app_data.split("-").reverse().join("/")} è prima dell'inizio del giro, la visita è trattata come normale.`); return; }
      const m = min(c.app_ora);
      if (m == null) return; // solo il giorno: gestito come preferenza del giorno
      (fissi[c.app_data] = fissi[c.app_data] || []).push({ k, m, z: fineFascia(c, m) });
    });
    // giro di un giorno: un appuntamento con l'ora ma senza giorno vale per quel giorno
    if (N === 1) o.clienti.forEach((c, i) => { const m = min(c.app_ora); if (c.appuntamento && !c.app_data && m != null) (fissi[o.dal] = fissi[o.dal] || []).push({ k: i + 1, m, z: fineFascia(c, m) }); });
    Object.values(fissi).forEach(l => l.sort((a, b) => limite(a) - limite(b) || a.m - b.m));
    const soloGiorno = {}; // appuntamento con giorno ma senza ora
    o.clienti.forEach((c, i) => { if (c.appuntamento && c.app_data && c.app_data >= o.dal && min(c.app_ora) == null) (soloGiorno[c.app_data] = soloGiorno[c.app_data] || new Set()).add(i + 1); });
    const vincolati = new Set([...Object.values(fissi).flat().map(f => f.k), ...Object.values(soloGiorno).flatMap(s => [...s])]);
    const ultimaData = [...Object.keys(fissi), ...Object.keys(soloGiorno)].sort().pop() || o.dal;

    // i clienti aperti in pochi giorni della settimana passano avanti quando sono aperti
    const raro = [0].concat(o.clienti.map(c => { if (!rispetta) return 0; const lav = o.sabato ? [1, 2, 3, 4, 5, 6] : [1, 2, 3, 4, 5];
      const ap = lav.filter(w => { const f = finestre(c, w); return f === null || f.length; }).length; return Math.max(0, lav.length - ap); }));
    // giri di più giorni: clienti senza appuntamento fissato divisi in zone, una per giorno (vedi zone())
    let segs = null, carry = [];
    if (N > 1 && usaAnello) {
      // indice del giorno di lavoro di ogni data (domenica e, se non si lavora, sabato esclusi)
      const idx = {}; for (let x = dt(o.dal), c = 0; c < N; x.setDate(x.getDate() + 1)) { const w = x.getDay(); if (w !== 0 && (w !== 6 || o.sabato)) idx[iso(x)] = c++; }
      const fissiG = Array.from({ length: N }, () => []);
      o.clienti.forEach((c, i) => { if (c.appuntamento && c.app_data && idx[c.app_data] != null && vincolati.has(i + 1)) fissiG[idx[c.app_data]].push(i + 1); });
      const liberi = [...Array(n).keys()].map(i => i + 1).filter(k => !vincolati.has(k));
      if (liberi.length) segs = zone(liberi, fissiG, N, T, dur, fine - p0);
    }
    const giorni = [];
    let pos = 0;
    const d = dt(o.dal);
    for (let guard = 0; guard < 60; guard++, d.setDate(d.getDate() + 1)) {
      const I = iso(d), wd = d.getDay();
      const restano = [...Array(n).keys()].map(i => i + 1).filter(k => !fatti.has(k));
      if (!restano.length) break;
      const lavorativo = (wd !== 0 && (wd !== 6 || o.sabato)) || fissi[I] || soloGiorno[I];
      if (!lavorativo) continue;
      if (giorni.length >= N || (d - dt(o.dal)) / 864e5 > 20) break; // i giorni li decide chi prepara il giro
      const F = (fissi[I] || []).slice(), SG = soloGiorno[I] || new Set(), gi = giorni.length;
      // pezzo di anello di oggi + chi non è entrato ieri; l'ultimo giorno tutti quelli che restano
      // (l'ultimo giorno: anche chi è rimasto indietro, perché nessuno resti fuori senza motivo)
      const amm = segs ? new Set(carry.concat(segs[gi] || [], gi === N - 1 ? restano.filter(k => !vincolati.has(k)) : []).filter(k => !fatti.has(k))) : null;
      if (amm && gi === N - 1) { const ord = carry.concat(segs[gi] || []); carry = ord.concat([...amm].filter(k => !ord.includes(k))); segs[gi] = []; }
      // clienti divisi in modo equilibrato sui giorni che restano
      const quota = amm ? Math.min(max, amm.size + SG.size + F.length)
        : Math.min(max, Math.ceil(restano.filter(k => !vincolati.has(k) || SG.has(k)).length / (N - giorni.length)) + F.length);
      let cur = pos, t = p0; const V = [];
      while (true) {
        const prossimo = F[0];
        // un appuntamento con fascia già raggiungibile adesso si fa subito, così non si sfora la fascia
        if (prossimo && prossimo.z != null && t + T(cur, prossimo.k) >= prossimo.m) {
          F.shift(); const arr = t + T(cur, prossimo.k), s = Math.max(arr, prossimo.m);
          V.push({ k: prossimo.k, arrivo: arr, inizio: s, fine: s + dur, viaggio: T(cur, prossimo.k), attesa: s - arr, ritardo: Math.max(0, arr - limite(prossimo)), fisso: true, m: prossimo.m, z: prossimo.z });
          cur = prossimo.k; t = s + dur; continue;
        }
        // candidati: clienti liberi + quelli con appuntamento solo per oggi
        let best = null;
        if (V.length + 1 + F.length <= quota) {
          // giri a zone: si segue il percorso calcolato per la zona; saltare avanti costa 40 min a posizione (serve solo
          // quando il prossimo cliente è chiuso o c'è un appuntamento da rispettare)
          const rango = new Map(); if (amm) carry.concat(segs[gi] || []).filter(k => !fatti.has(k) && !V.some(v => v.k === k)).forEach(k => { if (!rango.has(k)) rango.set(k, rango.size); });
          for (const k of restano) {
            if (fatti.has(k) || V.some(v => v.k === k)) continue;
            if (vincolati.has(k) && !SG.has(k)) continue;
            if (amm && !amm.has(k) && !SG.has(k)) continue;
            const c = o.clienti[k - 1], arr = t + T(cur, k), s = IU(c, wd, arr);
            if (s == null || s + dur > fine) continue;
            if (prossimo && s + dur + T(k, prossimo.k) > limite(prossimo)) continue;
            // costo: viaggio + attesa, con il viaggio che pesa di più (con la stessa attesa, es. pausa pranzo, vince il più vicino);
            // i clienti con appuntamento oggi passano avanti
            const costo = (s - t) + 0.5 * T(cur, k) - (SG.has(k) ? 600 : 0) - raro[k] * 30 + (rango.has(k) ? rango.get(k) * 40 : 0);
            if (!best || costo < best.costo) best = { k, arr, s, costo };
          }
        }
        if (best) { V.push({ k: best.k, arrivo: best.arr, inizio: best.s, fine: best.s + dur, viaggio: T(cur, best.k), attesa: best.s - best.arr }); cur = best.k; t = best.s + dur; continue; }
        if (prossimo) {
          F.shift(); const arr = t + T(cur, prossimo.k), s = Math.max(arr, prossimo.m);
          V.push({ k: prossimo.k, arrivo: arr, inizio: s, fine: s + dur, viaggio: T(cur, prossimo.k), attesa: s - arr, ritardo: Math.max(0, arr - limite(prossimo)), fisso: true, m: prossimo.m, z: prossimo.z });
          cur = prossimo.k; t = s + dur; continue;
        }
        break;
      }
      // ultimo giorno (dopo oggi non resta nessuno): nell'ordine conta anche il rientro alla partenza
      const ultimo = giorni.length === N - 1 || restano.every(k => V.some(v => v.k === k) || SG.has(k));
      // giorni intermedi: la giornata finisce verso il primo cliente del giorno dopo (lì si dorme)
      let verso = null;
      if (!ultimo && segs) for (const k of (segs[gi + 1] || [])) if (!fatti.has(k) && !V.some(v => v.k === k)) { verso = k; break; }
      migliora(V, pos, p0, wd, o, T, dur, fine, ultimo ? 0 : verso, rispetta);
      // orari indicativi: si segnala la visita che cade quando di solito il cliente è chiuso
      V.forEach(v => { const f = finestre(o.clienti[v.k - 1], wd); v.chiuso = f !== null && !f.some(([a, z]) => v.inizio >= a && v.inizio + dur <= z); });
      // appuntamenti «solo giorno» non entrati: restano fuori con avviso
      for (const k of SG) if (!V.some(v => v.k === k)) { fuori.push({ k, motivo: "appuntamento del " + I.split("-").reverse().join("/") + ": non ci sta negli orari o nel numero massimo di visite" }); fatti.add(k); }
      // il giro va avanti a giorni consecutivi: se oggi non entra nessuno ci si ferma (salvo appuntamenti più avanti)
      if (!V.length) { if (amm) carry = [...amm]; if (I >= ultimaData) break; continue; }
      if (amm) carry = [...amm].filter(k => !V.some(v => v.k === k));
      V.forEach(v => { fatti.add(v.k); if (v.ritardo > 0) avvisi.push(`${o.clienti[v.k - 1].azienda}: con il percorso proposto si arriva circa ${v.ritardo} min dopo ${v.z != null ? "la fine della fascia dell'appuntamento" : "l'orario dell'appuntamento"}.`); });
      giorni.push({ iso: I, partenza: pos, visite: V });
      pos = V[V.length - 1].k;
    }
    for (let k = 1; k <= n; k++) if (!fatti.has(k)) {
      const c = o.clienti[k - 1];
      const ug = giorni.length ? giorni[giorni.length - 1].iso : o.dal;
      fuori.push({ k, motivo: c.appuntamento && c.app_data && c.app_data > ug ? "appuntamento del " + c.app_data.split("-").reverse().join("/") + ", dopo l'ultimo giorno del giro"
        : c.appuntamento && !c.app_data && min(c.app_ora) != null ? "appuntamento alle " + c.app_ora + " senza giorno: indica il giorno nella lista"
        : rispetta && c.periodi && c.periodi.length === 0 ? "risulta sempre chiuso"
        : "non entra in " + N + (N === 1 ? " giorno" : " giorni") + " entro l'orario di fine: aumenta i giorni o sposta l'ultima visita più tardi" });
    }
    if (giorni.length) { const u = giorni[giorni.length - 1], l = u.visite[u.visite.length - 1]; u.rientro = { viaggio: T(l.k, 0), ora: l.fine + T(l.k, 0) }; }
    return { giorni, fuori, avvisi };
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
  // riordina un solo giorno di una proposta (bottone «Riordina questo giorno»): percorso più corto che rispetta gli
  // appuntamenti; la giornata finisce verso il primo cliente del giorno dopo (l'ultimo giorno verso casa)
  function riordina(o, seq, date, gi) {
    const S = simula(o, seq, date), g = S.giorni[gi]; if (!g || g.visite.length < 2) return seq[gi].slice();
    const dur = +o.durata || 30, p0 = min(o.ora) ?? 510, fine = min(o.fine) ?? 1110;
    const T = (i, j) => i === j ? 0 : o.tempo(i, j) + MARGINE;
    const dopo = seq.slice(gi + 1).find(x => x.length), ultimo = !dopo;
    const V = g.visite.map(v => Object.assign({}, v, { ritardo: 0 }));
    // prima il percorso più corto (senza orari), poi la rifinitura con orari e appuntamenti
    const liberi = V.filter(v => !v.fisso).map(v => v.k);
    if (!V.some(v => v.fisso) && liberi.length > 1) {
      const c = s => { let t = 0, p = g.partenza; for (const k of s) { t += T(p, k); p = k; } return t + (ultimo ? T(p, 0) : T(p, dopo[0])); };
      const s = liberi.slice(); let base = c(s);
      for (let it = 0, meglio = true; meglio && it < 30; it++) { meglio = false;
        for (let i = 0; i < s.length - 1; i++) for (let j = i + 1; j < s.length; j++) { const t = s.slice(0, i).concat(s.slice(i, j + 1).reverse(), s.slice(j + 1)), x = c(t); if (x < base - 0.5) { s.splice(0, s.length, ...t); base = x; meglio = true; } }
        for (let i = 0; i < s.length; i++) for (let j = 0; j < s.length; j++) { if (i === j) continue; const t = s.slice(); const [x] = t.splice(i, 1); t.splice(j, 0, x); const y = c(t); if (y < base - 0.5) { s.splice(0, s.length, ...t); base = y; meglio = true; } } }
      V.sort((a, b) => s.indexOf(a.k) - s.indexOf(b.k));
    }
    migliora(V, g.partenza, p0, dt(date[gi]).getDay(), o, T, dur, fine, ultimo ? 0 : dopo[0], !!o.orari, true);
    return V.map(v => v.k);
  }

  // migliora l'ordine del giorno: inverte tratti del giro (2-opt) e sposta singole visite; tiene la soluzione se costa meno
  // e rispetta orari e appuntamenti. ritorno = 0: l'ultimo giorno si conta anche il rientro alla partenza.
  function migliora(V, p, t0, wd, o, T, dur, fine, ritorno, rispetta, morbido) {
    if (V.length < 2) return;
    const sim = seq => {
      let cur = p, t = t0, viaggio = 0, pena = 0; const out = [];
      for (const v of seq) {
        const c = o.clienti[v.k - 1], arr = t + T(cur, v.k);
        let s;
        if (v.fisso) { if (arr > limite(v)) { if (!morbido) return null; pena += (arr - limite(v)) * 50; } s = Math.max(arr, v.m); }
        else s = rispetta ? inizioUtile(c, wd, arr, dur) : arr;
        if (morbido && s == null) { s = arr; pena += 500; }
        if (morbido && s + dur > fine) pena += (s + dur - fine) * 20;
        else if (s == null || s + dur > fine) return null;
        viaggio += T(cur, v.k);
        out.push(Object.assign({}, v, { arrivo: arr, inizio: s, fine: s + dur, viaggio: T(cur, v.k), attesa: s - arr, ritardo: 0 }));
        cur = v.k; t = s + dur;
      }
      if (ritorno != null) { const r = T(cur, ritorno); t += r; viaggio += r; }
      return { out, costo: t + viaggio * 0.5 + pena };
    };
    if (!morbido && V.some(v => v.ritardo > 0)) return; // se c'è già un ritardo non si tocca l'ordine
    let base = sim(V); if (!base) return;
    const prova = s => { const r = sim(s); if (r && r.costo < base.costo - 0.5) { base = r; V.splice(0, V.length, ...r.out); return true; } return false; };
    for (let giro = 0, meglio = true; meglio && giro < 30; giro++) {
      meglio = false;
      for (let i = 0; i < V.length - 1; i++) for (let j = i + 1; j < V.length; j++)
        if (prova(V.slice(0, i).concat(V.slice(i, j + 1).reverse(), V.slice(j + 1)))) meglio = true;
      for (let i = 0; i < V.length; i++) for (let j = 0; j < V.length; j++) { if (i === j) continue;
        const s = V.slice(); const [x] = s.splice(i, 1); s.splice(j, 0, x); if (prova(s)) meglio = true; }
    }
    // giro con rientro: se il verso opposto costa poco di più, si parte dal cliente più vicino alla partenza
    if (ritorno === 0 && V.length > 1) {
      const inv = sim(V.slice().reverse());
      if (inv && T(p, V[V.length - 1].k) < T(p, V[0].k) && inv.costo <= base.costo + TOLLERANZA) V.splice(0, V.length, ...inv.out);
    }
  }

  // giri di più giorni (04/12/2026, seconda versione): i clienti liberi si dividono in N ZONE compatte, una per giorno.
  // Si provano più divisioni (anello tagliato, gruppi attorno a centri diversi), per ognuna l'ordine dei giorni migliore,
  // poi si spostano/scambiano i clienti di confine tra un giorno e l'altro finché il costo scende.
  // Costo = minuti in auto (rientro compreso) + zone sparse (somma delle distanze dal centro della zona, peso 0,5) + ore oltre la giornata di
  // lavoro (pesano molto) + giornate squilibrate. fissi[d] = clienti con appuntamento nel giorno d (stanno nel percorso
  // di quel giorno). Ritorna N percorsi già in ordine di visita (solo clienti liberi).
  function zone(liberi, fissi, N, T, dur, W) {
    const D = (i, j) => (T(i, j) + T(j, i)) / 2;
    const memo = new Map();
    // percorso corto da «da» attraverso «nodi» (fine libera, o rientro a 0 se chiudi): inserimento + inversioni (2-opt)
    function percorso(da, nodi, chiudi) {
      const key = da + "|" + (chiudi ? 1 : 0) + "|" + nodi.slice().sort((a, b) => a - b).join(",");
      let r = memo.get(key); if (r) return r;
      const s = [da];
      for (const k of nodi.slice().sort((a, b) => D(da, b) - D(da, a))) { // dal più lontano: inserimento meno costoso
        let bi = s.length, bc = D(s[s.length - 1], k) + (chiudi ? D(k, 0) - D(s[s.length - 1], 0) : 0);
        for (let i = 1; i < s.length; i++) { const c = D(s[i - 1], k) + D(k, s[i]) - D(s[i - 1], s[i]); if (c < bc) { bc = c; bi = i; } }
        s.splice(bi, 0, k);
      }
      if (chiudi) s.push(0);
      const fine = chiudi ? s.length - 1 : s.length; // ultimo indice spostabile (escluso)
      for (let g = 0, meglio = true; meglio && g < 30; g++) { meglio = false;
        for (let i = 1; i < fine - 1; i++) for (let j = i + 1; j < fine; j++) {
          const a = s[i - 1], b = s[i], c = s[j], d = s[j + 1];
          const delta = D(a, c) - D(a, b) + (d == null ? 0 : D(b, d) - D(c, d));
          if (delta < -0.5) { for (let x = i, y = j; x < y; x++, y--) [s[x], s[y]] = [s[y], s[x]]; meglio = true; } }
      }
      const seq = s.slice(1, fine); let auto = 0, p = da; for (const k of seq) { auto += T(p, k); p = k; } if (chiudi) auto += T(p, 0);
      r = { s: seq, auto }; memo.set(key, r); return r;
    }
    const sparso = g => { if (g.length < 2) return 0; let b = Infinity; for (const k of g) { let t = 0; for (const x of g) t += D(k, x); if (t < b) b = t; } return b; };
    function valuta(S) {
      let pos = 0, auto = 0, oltre = 0, sp = 0; const ore = [];
      for (let d = 0; d < N; d++) {
        const nodi = S[d].concat(fissi[d] || []); sp += sparso(nodi);
        if (!nodi.length) { ore.push(0); continue; }
        const p = percorso(pos, nodi, d === N - 1), h = p.auto + nodi.length * dur;
        auto += p.auto; ore.push(h); oltre += Math.max(0, h - W); pos = p.s[p.s.length - 1];
      }
      const media = ore.reduce((a, b) => a + b, 0) / N;
      return auto + sp * 0.5 + oltre * 20 + ore.reduce((a, h) => a + Math.abs(h - media), 0) * 0.15;
    }
    // ordine dei giorni: tutte le permutazioni fino a 4 giorni, altrimenti a catena dal più vicino alla partenza
    function inOrdine(G) {
      let best = null, bc = Infinity;
      const prova = perm => { const S = perm.map(i => G[i]), c = valuta(S); if (c < bc) { bc = c; best = S; } };
      const idx = [...G.keys()];
      if (N <= 4) { const per = (a, l) => { if (!a.length) return prova(l); a.forEach((x, i) => per(a.slice(0, i).concat(a.slice(i + 1)), l.concat(x))); }; per(idx, []); }
      else { const C = G.map(g => med(g) ?? 0), resto = new Set(idx), o = []; let p = 0;
        while (resto.size) { let b = null; for (const i of resto) if (b === null || D(p, C[i]) < D(p, C[b])) b = i; o.push(b); resto.delete(b); p = C[b]; }
        prova(o); prova(o.slice().reverse()); }
      return { S: best.map(g => g.slice()), c: bc };
    }
    // rifinitura sui clienti di confine: un cliente passa al giorno di uno dei suoi vicini, o si scambia con quel vicino
    const vicini = new Map(liberi.map(k => [k, liberi.filter(x => x !== k).sort((x, y) => D(k, x) - D(k, y)).slice(0, 6)]));
    function rifinisci(R) {
      let { S, c } = R;
      const giornoDi = () => { const m = new Map(); S.forEach((g, d) => g.forEach(k => m.set(k, d))); return m; };
      for (let giro = 0, meglio = true; meglio && giro < 10; giro++) { meglio = false;
        for (const k of liberi) { const G = giornoDi(), a = G.get(k);
          for (const h of vicini.get(k)) { const b = G.get(h); if (b === a) continue;
            const T1 = S.map(g => g.slice()); T1[a].splice(T1[a].indexOf(k), 1); T1[b].push(k);
            let c1 = valuta(T1); if (c1 < c - 0.5) { S = T1; c = c1; meglio = true; break; }
            const T2 = S.map(g => g.slice()); T2[a][T2[a].indexOf(k)] = h; T2[b][T2[b].indexOf(h)] = k;
            c1 = valuta(T2); if (c1 < c - 0.5) { S = T2; c = c1; meglio = true; break; } } }
      }
      return { S, c };
    }
    const med = g => g.length ? g.reduce((b, k) => g.reduce((t, x) => t + D(k, x), 0) < g.reduce((t, x) => t + D(b, x), 0) ? k : b, g[0]) : null;
    // gruppi attorno a N centri con capienza massima (si assegna prima chi ha meno alternative), centri ricalcolati
    const cap = Math.ceil(liberi.length / N) + Math.max(1, Math.round(liberi.length / N * 0.25));
    function gruppi(centri) {
      let C = centri.slice(), G = null;
      for (let it = 0; it < 10; it++) {
        const ord = liberi.map(k => { const d = C.map(c => D(k, c)).sort((x, y) => x - y); return [k, (d[1] ?? d[0]) - d[0]]; }).sort((x, y) => y[1] - x[1]);
        G = C.map(() => []);
        for (const [k] of ord) { let b = -1; C.forEach((c, i) => { if (G[i].length < cap && (b < 0 || D(k, c) < D(k, C[b]))) b = i; }); G[b].push(k); }
        const nuovi = G.map((g, i) => med(g) ?? C[i]);
        if (nuovi.every((x, i) => x === C[i])) break; C = nuovi;
      }
      return G;
    }
    const ring = anello(liberi, T);
    const taglia = ord => { let acc = 0, prev = 0; const cum = [];
      ord.forEach(k => { acc += T(prev, k) + dur; cum.push(acc - dur / 2); prev = k; });
      const tot = acc + T(prev, 0) || 1, S = Array.from({ length: N }, () => []);
      ord.forEach((k, i) => S[Math.min(N - 1, Math.floor(cum[i] / tot * N))].push(k)); return S; };
    const cand = [taglia(ring), taglia(ring.slice().reverse())];
    if (liberi.length >= N) {
      cand.push(gruppi(taglia(ring).map(med).filter(x => x != null)));
      const lontani = [liberi.reduce((b, k) => D(0, k) > D(0, b) ? k : b, liberi[0])];
      while (lontani.length < N) lontani.push(liberi.reduce((b, k) => Math.min(...lontani.map(c => D(k, c))) > Math.min(...lontani.map(c => D(b, c))) ? k : b, liberi[0]));
      cand.push(gruppi(lontani));
      for (let r = 1; r < 6; r++) { const sh = Math.floor(ring.length * r / 6 / N); cand.push(gruppi([...Array(N).keys()].map(i => ring[(Math.floor(i * ring.length / N) + sh) % ring.length]))); }
    }
    const tutti = cand.map(inOrdine).sort((a, b) => a.c - b.c);
    let best = null; for (const R of tutti.slice(0, 3)) { const x = rifinisci(R); if (!best || x.c < best.c) best = x; }
    let pos = 0;
    return best.S.map((g, d) => { const nodi = g.concat(fissi[d] || []); if (!nodi.length) return g;
      const p = percorso(pos, nodi, d === N - 1); pos = p.s[p.s.length - 1]; return p.s.filter(k => g.includes(k)); });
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
        if (c < base - 0.5) { s.splice(0, s.length, ...t); base = c; meglio = true; } }
      for (let i = 0; i < s.length; i++) for (let j = 0; j < s.length; j++) { if (i === j) continue;
        const t = s.slice(); const [x] = t.splice(i, 1); t.splice(j, 0, x); const c = costo(t);
        if (c < base - 0.5) { s.splice(0, s.length, ...t); base = c; meglio = true; } }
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

  root.GEN = { pianifica, simula, riordina, anello, stimaMinuti, daPeriodiGoogle, hhmm, min, MARGINE };
  if (typeof module !== "undefined") module.exports = root.GEN;
})(typeof window !== "undefined" ? window : globalThis);
