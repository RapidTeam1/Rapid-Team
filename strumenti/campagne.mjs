// Rapid Team: il «robot» che spedisce le campagne email. Lo fa girare GitHub (.github/workflows/campagne.yml).
//
// Le campagne stanno in dati/campagne/<id>.json, cifrate come gli altri dati: le aprono chi le ha create,
// gli amministratori e il robot (la sua chiave privata è nel «secret» RAPID_ROBOT del repository).
// Le caselle (server, utente, password) stanno in dati/caselle.json, cifrate per amministratori e robot.
//
// Una email alla volta: spedisce, ne salva una copia nella «Posta inviata» della casella (IMAP), segna l'esito
// nella campagna e aspetta la pausa scelta. Prima di ogni invio rilegge la campagna: «Pausa» e «Ferma» valgono subito.
// Il repository è pubblico: nei registri di GitHub si scrivono solo numeri, mai indirizzi o nomi.
//
//   node strumenti/campagne.mjs --controlla   -> scrive «lavoro=1» in GITHUB_OUTPUT se c'è qualcosa da spedire
//   node strumenti/campagne.mjs               -> spedisce

import { appendFileSync } from 'node:fs';
import { webcrypto as wc, createHash } from 'node:crypto';

const S = wc.subtle;
const REPO = process.env.GITHUB_REPOSITORY || 'RapidTeam1/Rapid-Team';
const TOK = process.env.GITHUB_TOKEN;
const BASE_API = process.env.GITHUB_API_URL || 'https://api.github.com';
const API = `${BASE_API}/repos/${REPO}/contents/`;
const SOLO_PROVA = process.env.CAMPAGNE_PROVA === '1'; // solo per le prove in locale: non spedisce niente
const CARTELLA = 'dati/campagne', CASELLE = 'dati/caselle.json', STATO_ROBOT = 'dati/robot.json';
const MAX_MS = 5 * 3600e3 + 20 * 60e3; // GitHub ferma un lavoro dopo 6 ore: a 5h20 il robot si rilancia da solo
const INIZIO = Date.now();
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const dorme = (ms) => new Promise((r) => setTimeout(r, ms));
const b64 = (s) => Uint8Array.from(Buffer.from(s, 'base64'));
const tob64 = (u) => Buffer.from(u).toString('base64');

// ---------------------------------------------------------------- GitHub (stesso metodo di rt.js: GET con sha, PUT, su 409 riprova)
const H = () => ({ Authorization: `Bearer ${TOK}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'rapid-team-robot' });
async function leggi(path) {
  const r = await fetch(API + path + '?ref=main&t=' + Date.now(), { headers: H() });
  if (r.status === 404) return { data: null, sha: null };
  if (!r.ok) throw new Error(`GitHub ${r.status} leggendo un file`);
  const j = await r.json();
  if (Array.isArray(j)) return { data: j, sha: null };
  let testo = j.content ? Buffer.from(j.content, 'base64').toString('utf8') : '';
  if (!j.content || j.encoding !== 'base64') {
    const r2 = await fetch(API + path + '?ref=main&t=' + Date.now(), { headers: { ...H(), Accept: 'application/vnd.github.raw+json' } });
    testo = await r2.text();
  }
  return { data: JSON.parse(testo), sha: j.sha };
}
async function modifica(path, fn, messaggio) {
  for (let i = 0; i < 6; i++) {
    const { data, sha } = await leggi(path);
    const nuovo = await fn(data);
    if (nuovo === undefined) return data; // niente da cambiare
    const body = { message: messaggio, content: Buffer.from(JSON.stringify(nuovo, null, 1)).toString('base64'), branch: 'main' };
    if (sha) body.sha = sha;
    const r = await fetch(API + path, { method: 'PUT', headers: { ...H(), 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (r.ok) return nuovo;
    if (r.status === 409 || r.status === 422) { await dorme(800 + 900 * i); continue; }
    throw new Error(`GitHub ${r.status} salvando un file`);
  }
  throw new Error('Salvataggio non riuscito dopo vari tentativi');
}

// ---------------------------------------------------------------- buste cifrate (come rt.js)
let CHIAVE = null;
async function chiaveRobot() {
  if (CHIAVE) return CHIAVE;
  const s = (process.env.RAPID_ROBOT || '').trim();
  if (!s) throw Object.assign(new Error('Manca la chiave del robot: va incollata nel secret RAPID_ROBOT del repository (Rapid Team → Campagne email → Impostazioni).'), { fatale: true });
  let jwk; try { jwk = JSON.parse(s); } catch { throw Object.assign(new Error('La chiave del robot nel secret RAPID_ROBOT non è valida: ricopiala da Rapid Team.'), { fatale: true }); }
  CHIAVE = await S.importKey('jwk', jwk, { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['decrypt']);
  return CHIAVE;
}
async function apri(b) {
  const w = b?.wraps?.robot; if (!w) return null;
  const pk = await chiaveRobot();
  try {
    const raw = new Uint8Array(await S.decrypt({ name: 'RSA-OAEP' }, pk, b64(w)));
    const k = await S.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
    const dati = JSON.parse(Buffer.from(await S.decrypt({ name: 'AES-GCM', iv: b64(b.iv) }, k, b64(b.ct))).toString('utf8'));
    return { dati, k };
  } catch { return null; } // chiave del robot cambiata: questa busta non è per lui
}
// richiude con la stessa chiave (e gli stessi destinatari): cambia solo il contenuto
async function richiudi(b, k, dati) {
  const iv = wc.getRandomValues(new Uint8Array(12));
  const ct = await S.encrypt({ name: 'AES-GCM', iv }, k, Buffer.from(JSON.stringify(dati)));
  return { ...b, iv: tob64(iv), ct: tob64(new Uint8Array(ct)) };
}

// ---------------------------------------------------------------- segnaposto (uguale a campagne/template.js)
const TOKEN_RE = /\{\{\s*([^{}|]+?)\s*(?:\|([^{}]*))?\}\}/g;
const normKey = (n) => String(n ?? '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[\s\-.]+/g, '_');
const escapeHtml = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
function saluto(g, vars) {
  const nomi = [...String(g.template).matchAll(TOKEN_RE)].map((m) => normKey(m[1]));
  if (!nomi.every((k) => String(vars[k] ?? '').trim())) return g.fallback ?? '';
  return g.template.replace(TOKEN_RE, (_, n) => String(vars[normKey(n)] ?? '').trim());
}
function render(text, vars, { html = false, greeting } = {}) {
  const esc = html ? escapeHtml : (s) => s;
  return String(text ?? '').replace(TOKEN_RE, (_, nome, alt) => {
    const k = normKey(nome);
    if (k === 'saluto' && greeting && !('saluto' in vars)) return esc(saluto(greeting, vars));
    const v = String(vars[k] ?? '').trim();
    return v ? esc(v) : alt !== undefined ? esc(alt) : '';
  });
}

// ---------------------------------------------------------------- posta
let nodemailer, MailComposer, ImapFlow;
async function librerie() {
  if (nodemailer) return;
  nodemailer = (await import('nodemailer')).default;
  MailComposer = (await import('nodemailer/lib/mail-composer/index.js')).default;
  ({ ImapFlow } = await import('imapflow'));
}
const TRASPORTI = new Map();
function trasporto(c) {
  if (!TRASPORTI.has(c.id)) {
    const secure = c.sicurezza !== 'starttls';
    TRASPORTI.set(c.id, nodemailer.createTransport({
      host: c.host, port: Number(c.porta) || (secure ? 465 : 587), secure, requireTLS: !secure,
      auth: { user: c.utente || c.email, pass: c.password }, connectionTimeout: 25000, greetingTimeout: 20000, socketTimeout: 60000,
      tls: { minVersion: 'TLSv1.2' },
    }));
  }
  return TRASPORTI.get(c.id);
}
const BLOCCANTI = ['EAUTH', 'ECONNECTION', 'ETIMEDOUT', 'ESOCKET', 'EDNS', 'ECONNREFUSED', 'ECONNRESET'];
function spiega(err) {
  const code = err.code || '', rc = err.responseCode;
  let c = '';
  if (code === 'EAUTH' || rc === 535 || rc === 534) c = 'La casella ha rifiutato la password: aggiornala in Campagne email → Impostazioni.';
  else if (BLOCCANTI.includes(code)) c = 'Il server di posta non risponde: controlla il server in uscita della casella.';
  else if (code === 'EENVELOPE' || (rc >= 550 && rc < 560)) c = 'Indirizzo rifiutato dal server di posta.';
  else if ([421, 450, 451, 452].includes(rc)) c = 'Il server di posta chiede di rallentare.';
  else if (rc === 554) c = 'Messaggio bloccato come spam o mittente non autorizzato.';
  const bloccante = BLOCCANTI.includes(code) || [534, 535, 421, 450, 451, 452].includes(rc);
  return { testo: (c ? c + ' ' : '') + `(${err.message || err})`.slice(0, 300), bloccante };
}
// Immagini del builder: dentro l'HTML come data:..., diventano allegati «in linea» (cid). Uguali = un solo allegato.
function staccaImmagini(html) {
  const al = new Map();
  const out = String(html).replace(/src="data:(image\/(?:png|jpe?g|gif|webp));base64,([A-Za-z0-9+/=]+)"/g, (m, tipo, dati) => {
    const id = createHash('sha1').update(dati).digest('hex').slice(0, 16) + '@rapid';
    if (!al.has(id)) al.set(id, { filename: `immagine-${al.size + 1}.${tipo.split('/')[1].replace('jpeg', 'jpg')}`, content: Buffer.from(dati, 'base64'), contentType: tipo, cid: id });
    return `src="cid:${id}"`;
  });
  return { html: out, attachments: [...al.values()] };
}
// copia nella «Posta inviata» della casella: si cerca la cartella marcata come \Sent, altrimenti per nome
const CARTELLA_INVIATA = new Map();
async function copiaInviata(c, raw) {
  const cli = new ImapFlow({ host: c.imapHost || c.host, port: Number(c.imapPorta) || 993, secure: true, auth: { user: c.utente || c.email, pass: c.password }, logger: false, socketTimeout: 60000 });
  await cli.connect();
  try {
    let dove = CARTELLA_INVIATA.get(c.id);
    if (!dove) {
      const L = await cli.list();
      dove = (L.find((x) => x.specialUse === '\\Sent') || L.find((x) => /^(inbox[./])?(sent|sent items|sent messages|inviata|inviati|posta inviata|elementi inviati|gesendet|envoy[ée]s|enviados)$/i.test(x.path)))?.path;
      if (!dove) throw new Error('cartella della posta inviata non trovata');
      CARTELLA_INVIATA.set(c.id, dove);
    }
    await cli.append(dove, raw, ['\\Seen']);
  } finally { await cli.logout().catch(() => {}); }
}

async function spedisci(c, C, d) {
  if (SOLO_PROVA) { if (d.email.includes('errore')) throw Object.assign(new Error('550 destinatario inesistente'), { responseCode: 550 }); if (d.email.includes('blocca')) throw Object.assign(new Error('535 auth'), { code: 'EAUTH' }); render(C.html, d.vars, { html: true, greeting: C.saluto }); return ''; }
  await librerie();
  const g = C.saluto || { template: 'Buongiorno {{Referente}},', fallback: 'Buongiorno,' };
  const oggetto = (C.tipo === 'prova' ? '[PROVA] ' : '') + render(C.oggetto, d.vars, { greeting: g }).replace(/\s+/g, ' ').trim();
  const { html, attachments } = staccaImmagini(render(C.html, d.vars, { html: true, greeting: g }));
  const testo = render(C.testo, d.vars, { greeting: g });
  const da = c.nome ? { name: c.nome, address: c.email } : c.email;
  const raw = await new MailComposer({ from: da, to: d.email, subject: oggetto, text: testo, html, attachments, date: new Date() }).compile().build();
  await trasporto(c).sendMail({ envelope: { from: c.email, to: d.email }, raw });
  let copia = '';
  try { await copiaInviata(c, raw); } catch (e) { copia = 'Spedita, ma la copia nella Posta inviata non è riuscita: ' + (e.message || e); }
  return copia;
}

// ---------------------------------------------------------------- campagne
async function elenco() {
  const { data } = await leggi(CARTELLA);
  return (data || []).filter((f) => f.type === 'file' && f.name.endsWith('.json')).map((f) => f.path);
}
// una campagna da lavorare: prima le prove (partono subito), poi le campagne attive, la più vecchia per prima
const SALTA = new Set();
async function prossima() {
  const L = [];
  for (const p of await elenco()) {
    const { data } = await leggi(p);
    if (data && data.stato === 'attiva' && data.wraps?.robot && !SALTA.has(p)) L.push({ path: p, b: data });
  }
  L.sort((a, b) => (a.b.prova ? 0 : 1) - (b.b.prova ? 0 : 1) || String(a.b.creata).localeCompare(String(b.b.creata)));
  return L[0] || null;
}

let CASELLE_CACHE = null;
async function casella(id) {
  if (!CASELLE_CACHE) {
    const { data } = await leggi(CASELLE);
    const x = data ? await apri(data) : null;
    CASELLE_CACHE = x?.dati?.caselle || [];
  }
  return CASELLE_CACHE.find((c) => c.id === id) || null;
}

async function segna(path, fn, messaggio) {
  return modifica(path, async (b) => {
    if (!b) return undefined;
    const x = await apri(b); if (!x) return undefined;
    const esito = fn(x.dati);
    if (esito === false) return undefined;
    const fatte = x.dati.destinatari.filter((d) => d.s !== 'attesa').length;
    x.dati.fatte = fatte;
    const b2 = await richiudi(b, x.k, x.dati);
    b2.stato = x.dati.stato;
    return b2;
  }, messaggio);
}

async function statoRobot(msg, errore = false) {
  try {
    await modifica(STATO_ROBOT, (d) => {
      const n = { ultimo: new Date().toISOString(), msg, errore };
      if (d && d.msg === msg && d.errore === errore && Date.now() - Date.parse(d.ultimo) < 6 * 3600e3) return undefined; // evita commit inutili
      return n;
    }, 'Campagne: stato del robot');
  } catch (e) { log('stato robot non salvato:', e.message); }
}

async function lavora() {
  let inviate = 0, errori = 0;
  while (Date.now() - INIZIO < MAX_MS) {
    const p = await prossima();
    if (!p) break;
    const x = await apri(p.b);
    if (!x) { log('campagna non leggibile dal robot, saltata'); SALTA.add(p.path); continue; }
    const C = x.dati;
    const d = C.destinatari.find((y) => y.s === 'attesa');
    if (!d) { await segna(p.path, (D) => { D.stato = 'finita'; D.finita = new Date().toISOString(); }, 'Campagne: campagna finita'); continue; }
    const c = await casella(C.casella);
    if (!c) { await segna(p.path, (D) => { D.stato = 'pausa'; D.nota = 'La casella scelta non è più collegata: ricollegala in Impostazioni.'; }, 'Campagne: in pausa'); continue; }

    let esito, nota = '';
    try { nota = await spedisci(c, C, d); esito = { s: 'inviata', t: new Date().toISOString(), d: nota }; inviate++; }
    catch (err) {
      const e = spiega(err); errori++;
      if (e.bloccante) {
        // problema della casella, non del cliente: la campagna si ferma in pausa invece di consumare la lista
        await segna(p.path, (D) => { D.stato = 'pausa'; D.nota = 'In pausa da sola: ' + e.testo; }, 'Campagne: in pausa per un errore');
        log('pausa per errore della casella');
        TRASPORTI.delete(c.id);
        continue;
      }
      esito = { s: 'errore', t: new Date().toISOString(), d: e.testo };
    }
    await segna(p.path, (D) => {
      const y = D.destinatari.find((z) => z.n === d.n); if (!y || y.s !== 'attesa') return false;
      Object.assign(y, esito);
      if (!D.destinatari.some((z) => z.s === 'attesa')) { D.stato = 'finita'; D.finita = new Date().toISOString(); }
      D.ultimo = esito.t;
    }, `Campagne: ${C.destinatari.filter((z) => z.s !== 'attesa').length + 1} di ${C.destinatari.length}`);
    log(`campagna ${String(C.id).slice(-6)}: ${C.destinatari.filter((z) => z.s !== 'attesa').length + 1}/${C.destinatari.length} ${esito.s}`);

    // pausa tra un invio e l'altro (± 10 %); le prove partono subito
    if (!C.prova) {
      const s = SOLO_PROVA ? 1 : Math.max(20, Number(C.intervallo) || 120), ms = s * 1000 * (0.9 + Math.random() * 0.2);
      if (Date.now() - INIZIO + ms > MAX_MS) break;
      await dorme(ms);
    }
  }
  return { inviate, errori };
}

async function principale() {
  if (!TOK) throw new Error('Manca GITHUB_TOKEN');
  if (process.argv.includes('--controlla')) {
    // c'è lavoro? (senza installare niente e senza aprire le buste)
    let lavoro = 0;
    for (const p of await elenco()) { const { data } = await leggi(p); if (data?.stato === 'attiva') { lavoro = 1; break; } }
    if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `lavoro=${lavoro}\n`);
    log(lavoro ? 'ci sono campagne da spedire' : 'niente da spedire');
    return;
  }
  try {
    await chiaveRobot();
    const { inviate, errori } = await lavora();
    log(`fatto: ${inviate} inviate, ${errori} errori`);
    for (const t of TRASPORTI.values()) t.close();
    await statoRobot(inviate || errori ? `Ultimo giro: ${inviate} inviate${errori ? `, ${errori} con errore` : ''}` : 'Pronto');
    // tempo finito ma c'è ancora da fare: si rilancia da solo
    if (Date.now() - INIZIO >= MAX_MS - 60e3 && await prossima()) {
      const r = await fetch(`${BASE_API}/repos/${REPO}/actions/workflows/campagne.yml/dispatches`, { method: 'POST', headers: { ...H(), 'Content-Type': 'application/json' }, body: JSON.stringify({ ref: 'main' }) });
      log('rilancio:', r.status);
    }
  } catch (e) {
    log('errore:', e.fatale ? e.message : 'vedi sotto');
    if (!e.fatale) console.error(e);
    await statoRobot(e.fatale ? e.message : 'Errore del robot: ' + String(e.message || e).slice(0, 200), true);
    process.exitCode = 1;
  }
}
principale();
