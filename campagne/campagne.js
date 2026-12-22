// Rapid Team · Campagne email. Si prepara qui (Da chi → A chi → Messaggio → Invio), spedisce il robot su GitHub
// (strumenti/campagne.mjs). Ogni campagna è un file cifrato in dati/campagne/<id>.json: la aprono chi l'ha creata,
// gli amministratori e il robot. Le caselle (con le password) sono in dati/caselle.json, cifrate per amministratori e robot.
import { render, normKey, escapeHtml } from './template.js';
import { creaEditor, modello, OGGETTO_MODELLO, POSIZIONI, gruppi, renderEmail, toText, SALUTI, saluto, caricaImmagine, PIEDE_PREDEFINITO, linkSicuro, icona } from './builder.js';

const $ = (id) => document.getElementById(id);
const RT = window.RT;
const S = crypto.subtle;
const API = `https://api.github.com/repos/${RT.REPO}/contents/`;
const CARTELLA = 'dati/campagne', CASELLE = 'dati/caselle.json', ROBOT = 'dati/robot.json';
const K = { bozza: 'rt-email-bozza', modelli: 'rt-email-modelli', imp: 'rt-email-imp' };
const EMAIL_RE = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:"]{2,}$/;
const leggiLS = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const scriviLS = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
const hdr = () => ({ Authorization: 'Bearer ' + ctx.tok, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' });

const CAMPI_BASE = [
  { name: 'Email', required: true, guess: /e-?mail|posta/i },
  { name: 'Nome_Azienda', etichetta: 'Nome azienda', guess: /azienda|ragione|societ|company|ditta|impresa|cliente|organizzazione|firma/i },
  { name: 'Referente', guess: /referente|contatto|contact|^nome$|^nome[ _]|first.?name|persona|ansprech/i },
];

let ctx = null;
const app = {
  vista: 'elenco', passo: 1,
  caselle: [], casella: null, robot: null, statoRobot: null,
  campagne: [], aperta: null,
  workbook: null, fileName: '', headers: [], rows: [],
  fields: CAMPI_BASE.map((f) => ({ name: f.name, etichetta: f.etichetta || f.name, required: !!f.required, column: '' })),
  contacts: [], rejected: [],
  design: null, oggetto: '', salutoId: 'buongiorno',
};

// ---------------------------------------------------------------- destinatari delle buste
const robotUtente = () => (app.robot?.pub ? { nome: 'robot', pub: app.robot.pub } : null);
const amministratori = () => ctx.utenti.filter((u) => u.admin && u.pub);
function destCampagna(autore) {
  const L = ctx.utenti.filter((u) => u.pub && (u.admin || u.nome === autore));
  const r = robotUtente(); if (r) L.push(r);
  return L;
}
function destCaselle() { const L = amministratori(); const r = robotUtente(); if (r) L.push(r); return L; }

// ---------------------------------------------------------------- lettura e scrittura su GitHub
async function leggiFile(path) {
  try { const x = await RT.daAPI(path, ctx.tok); return x.data; } catch { return null; }
}
async function elencoFile() {
  const r = await fetch(API + CARTELLA + '?ref=main&t=' + Date.now(), { headers: hdr(), cache: 'no-store' });
  if (r.status === 404) return [];
  if (!r.ok) throw new Error('Non riesco a leggere le campagne (errore ' + r.status + ').');
  return (await r.json()).filter((f) => f.type === 'file' && f.name.endsWith('.json'));
}
async function eliminaFile(path, messaggio) {
  const r0 = await fetch(API + path + '?ref=main&t=' + Date.now(), { headers: hdr(), cache: 'no-store' });
  if (!r0.ok) return;
  const { sha } = await r0.json();
  await fetch(API + path, { method: 'DELETE', headers: { ...hdr(), 'Content-Type': 'application/json' }, body: JSON.stringify({ message: messaggio, sha, branch: 'main' }) });
}

async function caricaCaselle() {
  const b = await leggiFile(CASELLE);
  let d = null;
  try { d = b && b.wraps ? await RT.apre(b, ctx.pk, ctx.nome) : null; } catch { d = null; }
  app.caselle = d?.caselle || [];
  app.caselleBloccate = !!(b && b.wraps && !d); // ci sono ma non le posso aprire (non sono amministratore)
}
async function salvaCaselle() {
  const busta = await RT.chiude({ caselle: app.caselle }, destCaselle());
  await RT.modifica(CASELLE, ctx.tok, () => busta, 'Campagne: caselle aggiornate (' + ctx.nome + ')');
}

async function caricaCampagne() {
  const files = await elencoFile();
  const L = await Promise.all(files.map(async (f) => {
    const b = await leggiFile(f.path);
    if (!b) return null;
    let C = null; try { C = await RT.apre(b, ctx.pk, ctx.nome); } catch { C = null; }
    return C ? { path: f.path, stato: b.stato, C } : null;
  }));
  app.campagne = L.filter(Boolean).sort((a, b) => String(b.C.creata).localeCompare(String(a.C.creata)));
  // le prove vecchie di più di un giorno si tolgono da sole
  for (const x of app.campagne.filter((y) => y.C.prova && y.stato !== 'attiva' && Date.now() - Date.parse(y.C.creata) > 864e5)) eliminaFile(x.path, 'Campagne: tolta una prova').catch(() => {});
}
async function salvaCampagna(C, messaggio) {
  const path = `${CARTELLA}/${C.id}.json`;
  await RT.modifica(path, ctx.tok, async (vecchia) => {
    let cur = C;
    if (vecchia && vecchia.wraps) {
      // il robot può aver segnato degli invii nel frattempo: tengo i suoi esiti e cambio solo quello che serve
      try { const v = await RT.apre(vecchia, ctx.pk, ctx.nome); if (v && C._modifica) cur = C._modifica(v); } catch { /* niente */ }
    }
    const { _modifica, ...pulita } = cur;
    const b = await RT.chiude(pulita, destCampagna(pulita.autore));
    return { id: pulita.id, stato: pulita.stato, creata: pulita.creata, prova: !!pulita.prova, ...b };
  }, messaggio);
  return path;
}

// ---------------------------------------------------------------- ELENCO
const STATI = { attiva: 'In invio', pausa: 'In pausa', ferma: 'Fermata', finita: 'Finita' };
function conti(C) {
  const D = C.destinatari || [];
  return { tot: D.length, inv: D.filter((d) => d.s === 'inviata').length, err: D.filter((d) => d.s === 'errore').length, att: D.filter((d) => d.s === 'attesa').length };
}
const leggibile = (t) => String(t || '').replace(/\{\{\s*([^{}|]+?)\s*(?:\|[^{}]*)?\}\}/g, (m, n) => '[' + n.replace(/_/g, ' ') + ']');
const dataIt = (iso) => iso ? new Date(iso).toLocaleString('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';

function disegnaElenco() {
  const L = app.campagne.filter((x) => !x.C.prova);
  $('campagne').innerHTML = L.length ? L.map((x) => {
    const c = conti(x.C), pc = c.tot ? Math.round(((c.inv + c.err) / c.tot) * 100) : 0;
    const da = app.caselle.find((k) => k.id === x.C.casella)?.email || x.C.daEmail || '';
    return `<button type="button" class="campagna st-${x.stato}" data-apri="${escapeHtml(x.path)}">
      <span class="cm-testa"><b>${escapeHtml(leggibile(x.C.oggetto) || '(senza oggetto)')}</b><span class="chip">${STATI[x.stato] || x.stato}</span></span>
      <span class="cm-meta">${escapeHtml(dataIt(x.C.creata))} · da ${escapeHtml(da)} · ${escapeHtml(x.C.autore || '')}</span>
      <span class="barra"><span style="transform:scaleX(${pc / 100})"></span></span>
      <span class="cm-conti"><b>${c.inv}</b> di ${c.tot} inviate${c.err ? ` · <em>${c.err} con errore</em>` : ''}</span>
    </button>`;
  }).join('') : `<div class="vuoto-grande"><b>Ancora nessuna campagna.</b><p>Con «Nuova campagna» scegli la casella, carichi l'Excel dei clienti, scrivi l'email e la fai partire.</p></div>`;
  // robot e impostazioni
  const pronta = app.robot && app.caselle.length;
  $('impSintesi').textContent = `${app.caselle.length} ${app.caselle.length === 1 ? 'casella' : 'caselle'} · robot ${app.robot ? 'pronto' : 'da preparare'}`;
  $('impostazioni').hidden = !ctx.admin;
  if (ctx.admin && !pronta) $('impostazioni').open = true;
  let avviso = '';
  if (!app.robot) avviso = ctx.admin ? 'Prima di tutto va preparato il robot che spedisce: apri «Impostazioni dell\'invio» qui sotto (si fa una volta sola).' : 'L\'invio non è ancora pronto: chiedi a un amministratore di prepararlo.';
  else if (!app.caselle.length) avviso = ctx.admin ? 'Collega almeno una casella (info@ o export@) in «Impostazioni dell\'invio» qui sotto. Intanto con «Nuova campagna» puoi già preparare e guardare l\'email.' : (app.caselleBloccate ? '' : 'Nessuna casella collegata: chiedi a un amministratore.');
  else if (app.statoRobot?.errore) avviso = 'Il robot ha segnalato un problema: ' + app.statoRobot.msg;
  $('avvisoRobot').innerHTML = avviso ? `<p class="console-nota">${escapeHtml(avviso)}</p>` : '';
  $('nuova').disabled = false; // il messaggio si può preparare sempre; per spedire servono robot e casella
  disegnaRobot(); disegnaCaselleImp();
}

function disegnaRobot() {
  const box = $('robotBox');
  if (!app.robot) {
    box.innerHTML = `<p class="guida">Il robot è il pezzo che spedisce le email da GitHub. Va preparato una volta sola: Rapid Team crea la sua chiave, tu la incolli in GitHub.</p>
      <button type="button" class="bottone" id="creaRobot">Prepara il robot</button>`;
    return;
  }
  const s = app.statoRobot;
  box.innerHTML = `<p class="stato-robot ${s?.errore ? 'errore' : s ? 'ok' : ''}">${s ? (s.errore ? 'Problema: ' : 'Ultimo controllo ') + escapeHtml(s.errore ? s.msg : dataIt(s.ultimo) + ' · ' + s.msg) : 'Non ha ancora lavorato: partirà con la prima prova.'}</p>
    <button type="button" class="link" id="rifaiRobot">Rifai la chiave del robot (se l'hai persa o non funziona)</button>`;
}

async function creaRobot(rifai) {
  if (rifai && !confirm('Rifare la chiave del robot? Andrà incollata di nuovo in GitHub. Le campagne in corso andranno rifatte.')) return;
  const kp = await S.generateKey({ name: 'RSA-OAEP', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['encrypt', 'decrypt']);
  const pub = RT.tob64(new Uint8Array(await S.exportKey('spki', kp.publicKey)));
  const jwk = await S.exportKey('jwk', kp.privateKey);
  const segreto = JSON.stringify({ kty: jwk.kty, n: jwk.n, e: jwk.e, d: jwk.d, p: jwk.p, q: jwk.q, dp: jwk.dp, dq: jwk.dq, qi: jwk.qi, alg: jwk.alg });
  try {
    await RT.modifica('dati/config.json', ctx.tok, (c) => ({ ...(c || {}), robot: { pub, creato: new Date().toISOString(), da: ctx.nome } }), 'Campagne: chiave pubblica del robot (' + ctx.nome + ')');
    app.robot = { pub };
    if (app.caselle.length) await salvaCaselle(); // le caselle devono poterle aprire anche il nuovo robot
  } catch (e) { alert(e.message); return; }
  const box = $('robotBox');
  box.innerHTML = `<ol class="istruzioni">
    <li><b>Copia la chiave</b> con il bottone qui sotto. <button type="button" class="bottone piccolo" id="copiaChiave">Copia la chiave</button> <span class="esito ok" id="copiata"></span></li>
    <li><b>Apri la pagina di GitHub</b>: <a href="https://github.com/${RT.REPO}/settings/secrets/actions/new" target="_blank" rel="noopener">github.com → Rapid-Team → New secret</a> (devi essere entrato con l'account di RapidTeam1).</li>
    <li>In <b>Name</b> scrivi <code>RAPID_ROBOT</code>, in <b>Secret</b> incolla la chiave, poi <b>Add secret</b>.</li>
    <li>Fatto. La chiave non resta da nessun'altra parte: <b>non incollarla in email o chat</b>. Chiudi questa pagina quando hai finito.</li></ol>
    <textarea readonly rows="3" class="chiave" aria-label="Chiave del robot">${escapeHtml(segreto)}</textarea>`;
  $('copiaChiave').onclick = async () => { try { await navigator.clipboard.writeText(segreto); $('copiata').textContent = 'Copiata'; } catch { box.querySelector('.chiave').select(); document.execCommand('copy'); $('copiata').textContent = 'Copiata'; } };
  disegnaCaselleImp();
}

function disegnaCaselleImp() {
  $('caselleImp').innerHTML = app.caselle.length ? app.caselle.map((c) => `<div class="casella-imp"><span><b>${escapeHtml(c.email)}</b><small>${escapeHtml(c.nome || '')} · ${escapeHtml(c.host)}</small></span><button type="button" class="link" data-modifica="${c.id}">Modifica</button></div>`).join('')
    : '<p class="aiuto">Nessuna casella collegata.</p>';
  const mancano = ['info@rapid.sm', 'export@rapid.sm'].filter((e) => !app.caselle.some((c) => c.email.toLowerCase() === e));
  $('aggiungiCasella').textContent = mancano.length ? `Collega ${mancano[0]}` : 'Collega un\'altra casella';
  $('aggiungiCasella').dataset.email = mancano[0] || '';
  $('aggiungiCasella').disabled = !app.robot;
}
function apriFormCasella(id, email) {
  const c = app.caselle.find((x) => x.id === id);
  $('formCasella').hidden = false; $('formCasella').dataset.id = c?.id || '';
  $('titCasella').textContent = c ? `Modifica ${c.email}` : 'Collega la casella';
  $('cEmail').value = c?.email || email || ''; $('cEmail').readOnly = !!c;
  $('cNome').value = c?.nome || 'RAPID - Gli Antiallagamento';
  $('cHost').value = c?.host || 'mail.blallo.email';
  $('cSicurezza').value = c?.sicurezza || 'ssl';
  $('cPass').value = ''; $('cPassAiuto').textContent = c ? 'Lasciala vuota per tenere quella già salvata.' : '';
  $('cTogli').hidden = !c; esito('cEsito', '');
  (c || email ? $('cPass') : $('cEmail')).focus();
}
async function salvaFormCasella(e) {
  e.preventDefault();
  const email = $('cEmail').value.trim().toLowerCase();
  if (!EMAIL_RE.test(email)) return esito('cEsito', 'Scrivi un indirizzo email valido.', 'errore');
  const vecchia = app.caselle.find((c) => c.id === $('formCasella').dataset.id);
  if (!$('cPass').value && !vecchia) return esito('cEsito', 'Scrivi la password della casella (la stessa di Outlook).', 'errore');
  if (!$('cHost').value.trim()) return esito('cEsito', 'Scrivi il server di posta.', 'errore');
  const id = vecchia?.id || email.split('@')[0].replace(/[^a-z0-9_-]/g, '') || 'casella';
  const sic = $('cSicurezza').value;
  const c = { id, email, nome: $('cNome').value.trim(), host: $('cHost').value.trim(), porta: sic === 'ssl' ? 465 : 587, sicurezza: sic, imapHost: $('cHost').value.trim(), imapPorta: 993, utente: email, password: $('cPass').value || vecchia.password };
  $('cSalva').disabled = true; esito('cEsito', 'Salvo…');
  const prima = app.caselle;
  app.caselle = app.caselle.filter((x) => x.id !== id).concat(c);
  try { await salvaCaselle(); $('formCasella').hidden = true; disegnaElenco(); }
  catch (err) { app.caselle = prima; esito('cEsito', err.message, 'errore'); }
  finally { $('cSalva').disabled = false; }
}

// ---------------------------------------------------------------- DETTAGLIO
let timerDettaglio = 0;
function apriDettaglio(path) {
  app.aperta = path; mostra('dettaglio'); disegnaDettaglio();
  clearInterval(timerDettaglio);
  timerDettaglio = setInterval(async () => {
    if (app.vista !== 'dettaglio' || document.hidden) return;
    const x = app.campagne.find((y) => y.path === app.aperta);
    if (!x || x.stato === 'finita' || x.stato === 'ferma') return;
    await aggiornaUna(app.aperta); disegnaDettaglio();
  }, 20000);
}
async function aggiornaUna(path) {
  const b = await leggiFile(path); if (!b) return;
  try { const C = await RT.apre(b, ctx.pk, ctx.nome); const i = app.campagne.findIndex((y) => y.path === path); const x = { path, stato: b.stato, C }; if (i >= 0) app.campagne[i] = x; else app.campagne.unshift(x); } catch { /* niente */ }
}
const ETI = { attesa: 'In attesa', inviata: 'Inviata', errore: 'Errore' };
function disegnaDettaglio() {
  const x = app.campagne.find((y) => y.path === app.aperta); if (!x) { mostra('elenco'); return; }
  const C = x.C, c = conti(C), pc = c.tot ? Math.round(((c.inv + c.err) / c.tot) * 100) : 0;
  const da = app.caselle.find((k) => k.id === C.casella)?.email || C.daEmail || '';
  $('hD').textContent = leggibile(C.oggetto) || '(senza oggetto)';
  $('dSotto').textContent = `Da ${da} · creata ${dataIt(C.creata)} da ${C.autore} · una email ogni ${Math.round(C.intervallo / 60 * 10) / 10 === 1 ? 'minuto' : (C.intervallo >= 60 ? C.intervallo / 60 + ' minuti' : C.intervallo + ' secondi')}`;
  $('console').dataset.stato = x.stato;
  $('dNumero').textContent = c.inv;
  $('dEtichetta').textContent = x.stato === 'finita' ? 'Campagna finita' : 'Email inviate';
  $('barra').setAttribute('aria-valuenow', pc); $('barraPiena').style.transform = `scaleX(${pc / 100})`;
  $('contaInviate').textContent = `${c.inv} di ${c.tot} inviate`;
  $('contaErrori').textContent = c.err ? `${c.err} con errore` : '';
  const fine = new Date(Date.now() + c.att * (C.intervallo || 120) * 1000).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
  $('statoCampagna').textContent = x.stato === 'attiva' ? (c.inv + c.err === 0 ? 'Il robot parte entro qualche minuto' : `Finisce verso le ${fine}`) : STATI[x.stato];
  $('notaCampagna').hidden = !C.nota || x.stato !== 'pausa'; $('notaCampagna').textContent = C.nota || '';
  $('pausa').hidden = x.stato !== 'attiva'; $('riprendi').hidden = x.stato !== 'pausa'; $('ferma').hidden = !['attiva', 'pausa'].includes(x.stato);
  $('riprovaErrori').hidden = !c.err || x.stato === 'attiva';
  $('dAiuto').hidden = !['attiva', 'pausa'].includes(x.stato);
  $('eliminaCampagna').hidden = x.stato === 'attiva' || !(ctx.admin || C.autore === ctx.nome);
  $('registro').innerHTML = (C.destinatari || []).map((d) => `<tr><td>${d.n}</td><td>${escapeHtml(d.email)}</td><td>${escapeHtml(d.vars?.nome_azienda || '')}</td><td><span class="stato stato-${d.s}">${ETI[d.s] || d.s}</span></td><td class="ora">${d.t ? new Date(d.t).toLocaleString('it-IT', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : ''}</td><td class="dettaglio">${escapeHtml(d.d || '')}</td></tr>`).join('');
}
async function comando(stato, extra) {
  const x = app.campagne.find((y) => y.path === app.aperta); if (!x) return;
  const btns = ['pausa', 'riprendi', 'ferma', 'riprovaErrori'].map($); btns.forEach((b) => { b.disabled = true; });
  try {
    const C = { ...x.C, _modifica: (v) => { const n = { ...v, stato, nota: '' }; extra?.(n); return n; } };
    await salvaCampagna(C, `Campagne: ${STATI[stato] || stato} (${ctx.nome})`);
    await aggiornaUna(app.aperta); disegnaDettaglio();
  } catch (e) { alert(e.message); }
  finally { btns.forEach((b) => { b.disabled = false; }); }
}
function report() {
  const x = app.campagne.find((y) => y.path === app.aperta); if (!x || !window.XLSX) return;
  const righe = x.C.destinatari.map((d) => ({ ...d.original, Email: d.email, Esito: ETI[d.s], Data_invio: d.t ? new Date(d.t).toLocaleString('it-IT') : '', Dettaglio: d.d || '' }));
  (x.C.escluse || []).forEach((r) => righe.push({ Email: r.email || '', Esito: 'Esclusa', Dettaglio: `Riga ${r.row}: ${r.reason}` }));
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(righe), 'Report');
  XLSX.writeFile(wb, `report-email_${(x.C.creata || '').slice(0, 10)}.xlsx`);
}

// ---------------------------------------------------------------- 1. DA CHI
function disegnaCaselle() {
  const L = app.caselle;
  $('caselle').innerHTML = L.length ? L.map((c) => `<div class="casella${app.casella === c.id ? ' scelta' : ''}" role="radio" aria-checked="${app.casella === c.id}" tabindex="0" data-id="${c.id}">
      <span class="casella-pallino" aria-hidden="true"></span>
      <span class="casella-testo"><b>${escapeHtml(c.email)}</b><small>${escapeHtml(c.nome || '')}</small></span></div>`).join('')
    : `<p class="console-nota">${app.caselleBloccate ? 'Le caselle le può usare solo un amministratore.' : 'Nessuna casella collegata: un amministratore deve collegarla in «Impostazioni dell\'invio». Intanto puoi andare avanti e preparare il messaggio.'}</p>`;
  aggiornaPassi();
}
function scegliCasella(id) { app.casella = id; salvaImp(); disegnaCaselle(); const c = app.caselle.find((x) => x.id === id); if (!$('emailProva').value) $('emailProva').value = c?.email || ''; }

// ---------------------------------------------------------------- 2. A CHI
// modello vuoto da riempire: solo l'intestazione (nessun cliente finto che potrebbe partire per sbaglio)
const COLONNE_MODELLO = ['Nome azienda', 'Referente', 'Email', 'Città'];
function scaricaModelloExcel() {
  if (window.XLSX) {
    const ws = XLSX.utils.aoa_to_sheet([COLONNE_MODELLO]);
    ws['!cols'] = [{ wch: 34 }, { wch: 26 }, { wch: 34 }, { wch: 18 }];
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Clienti');
    XLSX.writeFile(wb, 'Clienti per campagna RAPID.xlsx');
    return;
  }
  // senza il lettore di Excel (niente internet): un CSV che Excel apre lo stesso
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob(['\ufeff' + COLONNE_MODELLO.join(';') + '\r\n'], { type: 'text/csv' })), download: 'Clienti per campagna RAPID.csv' });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function leggiExcel(file) {
  if (!window.XLSX) return esito('infoFile', 'Il lettore di Excel non si è caricato: serve internet. Ricarica la pagina.', 'errore');
  const r = new FileReader();
  r.onload = () => {
    try {
      const csv = /\.csv$/i.test(file.name);
      const wb = csv ? XLSX.read(new TextDecoder('utf-8').decode(r.result).replace(/^﻿/, ''), { type: 'string', raw: true }) : XLSX.read(r.result, { type: 'array', cellDates: true });
      app.workbook = wb; app.fileName = file.name; app.daGiro = null;
      const sel = $('sceltaFoglio'); sel.innerHTML = '';
      wb.SheetNames.forEach((n) => sel.add(new Option(n, n)));
      $('sceltaFoglioWrap').hidden = wb.SheetNames.length < 2;
      const migliore = wb.SheetNames.map((n) => [n, XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, blankrows: false }).length]).sort((a, b) => b[1] - a[1])[0][0];
      sel.value = migliore; caricaFoglio(migliore);
    } catch (err) { esito('infoFile', 'Non riesco a leggere il file: ' + err.message, 'errore'); }
  };
  r.readAsArrayBuffer(file);
}
function caricaFoglio(nome) {
  const grid = XLSX.utils.sheet_to_json(app.workbook.Sheets[nome], { header: 1, defval: '', raw: false, blankrows: false });
  let hi = grid.findIndex((r) => r.some((c) => /e-?mail/i.test(String(c))));
  if (hi < 0) hi = grid.findIndex((r) => r.some((c) => String(c).trim() !== ''));
  if (hi < 0) return esito('infoFile', 'Il foglio è vuoto.', 'errore');
  const visti = new Map();
  app.headers = grid[hi].map((h, i) => { const b = String(h).trim() || `Colonna_${i + 1}`; const n = (visti.get(b) || 0) + 1; visti.set(b, n); return n > 1 ? `${b}_${n}` : b; });
  app.rows = grid.slice(hi + 1).map((r, i) => { const o = { __row: hi + i + 2 }; app.headers.forEach((h, j) => { o[h] = String(r[j] ?? '').trim(); }); return o; }).filter((o) => app.headers.some((h) => o[h] !== ''));
  usaRighe();
}
// abbina le colonne ai campi e prepara i destinatari (dal file Excel o dai clienti di un giro)
function usaRighe() {
  const usate = new Set();
  for (const f of app.fields) {
    const def = CAMPI_BASE.find((b) => b.name === f.name);
    let col = app.headers.find((h) => normKey(h) === normKey(f.name)) || (def && app.headers.find((h) => !usate.has(h) && def.guess.test(h)));
    if (!col && f.name === 'Email') col = app.headers.map((h) => [h, app.rows.filter((r) => /@/.test(r[h])).length]).sort((a, b) => b[1] - a[1]).find((x) => x[1] > 0)?.[0];
    f.column = col || ''; if (col) usate.add(col);
  }
  esito('infoFile', '');
  $('zonaCarica').classList.add('caricato');
  $('zonaCarica').querySelector('.carica-titolo').textContent = app.fileName;
  $('zonaCarica').querySelector('.carica-nota').textContent = app.daGiro ? `${app.rows.length} clienti con email presi dal giro · clicca per usare un file Excel` : `${app.rows.length} righe · clicca per cambiare file`;
  $('mappatura').hidden = false;
  disegnaColonne(); ricostruisciContatti();
  if (app.daGiro && app.daGiro.senza.length) {
    app.rejected.push(...app.daGiro.senza.map((x, i) => ({ row: '—', email: x, reason: 'Nella scheda del cliente non c\'è un\'email' })));
    $('scartatiWrap').hidden = false;
    $('scartatiTitolo').textContent = `Vedi i ${app.daGiro.senza.length === 1 ? 'cliente' : app.daGiro.senza.length + ' clienti'} del giro senza email`;
    $('scartati').innerHTML = app.rejected.map((r) => `<tr><td>${r.row}</td><td>${escapeHtml(r.email || '—')}</td><td>${escapeHtml(r.reason)}</td></tr>`).join('');
  }
}
/* v118: email di presentazione ai clienti di un giro (arrivano da Rapid Team in sessionStorage «rt-email-giro») */
function daGiro() {
  let d = null; try { d = JSON.parse(sessionStorage.getItem('rt-email-giro') || 'null'); } catch { d = null; }
  if (!d || !Array.isArray(d.righe)) return false;
  sessionStorage.removeItem('rt-email-giro');
  app.daGiro = { id: d.id, titolo: d.titolo, senza: d.senza || [] };
  app.workbook = null; app.fileName = 'Giro «' + d.titolo + '»';
  app.headers = ['Email', 'Nome_Azienda', 'Referente', 'Citta', 'Quando', 'Ora', 'Conferma'];
  app.rows = d.righe.map((r, i) => ({ __row: i + 1, Email: r.email || '', Nome_Azienda: r.azienda || '', Referente: r.referente || '', Citta: r.citta || '', Quando: r.quando || '', Ora: r.ora || '', Conferma: r.conferma || '' }));
  app.fields.forEach((f) => { f.column = ''; });
  usaRighe();
  usaModello({ blocchi: modello('giro') }, OGGETTO_MODELLO.giro, false);
  app.passo = 1; disegnaCaselle(); aggiornaPassi(); mostra('nuova');
  return true;
}
function disegnaColonne() {
  const box = $('mappa'); box.innerHTML = '';
  app.fields.forEach((f) => {
    const l = document.createElement('label');
    l.innerHTML = `<span>${escapeHtml(f.etichetta)}${f.required ? ' <small>(obbligatoria)</small>' : ''}</span>`;
    const s = document.createElement('select');
    s.add(new Option('— nessuna colonna —', '')); app.headers.forEach((h) => s.add(new Option(h, h)));
    s.value = f.column; s.onchange = () => { f.column = s.value; ricostruisciContatti(); };
    l.append(s); box.append(l);
  });
}
const pulisciEmail = (x) => String(x ?? '').trim().replace(/^mailto:/i, '').replace(/^<|>$/g, '').trim();
function ricostruisciContatti() {
  const fe = app.fields.find((f) => f.name === 'Email');
  app.contacts = []; app.rejected = [];
  if (fe.column) {
    const visto = new Map();
    for (const row of app.rows) {
      let email = pulisciEmail(row[fe.column]);
      const tutte = email.split(/[;,\s]+/).filter(Boolean);
      if (tutte.length > 1 && tutte.every((x) => EMAIL_RE.test(x))) email = tutte[0];
      let motivo = '';
      if (!email) motivo = 'Email vuota';
      else if (!EMAIL_RE.test(email)) motivo = 'Indirizzo scritto male';
      else if (visto.has(email.toLowerCase())) motivo = `Già presente alla riga ${visto.get(email.toLowerCase())}`;
      if (motivo) { app.rejected.push({ row: row.__row, email: row[fe.column], reason: motivo }); continue; }
      visto.set(email.toLowerCase(), row.__row);
      const vars = {}; app.headers.forEach((h) => { vars[normKey(h)] = row[h]; });
      app.fields.forEach((f) => { vars[normKey(f.name)] = f.column ? row[f.column] : ''; });
      vars.email = email;
      const original = {}; app.headers.forEach((h) => { original[h] = row[h]; });
      app.contacts.push({ row: row.__row, email, vars, original });
    }
  }
  const n = app.contacts.length;
  $('riepilogo').innerHTML = !fe.column
    ? `<b class="errore">Non trovo la colonna con le email.</b><span>Aprila sotto in «Controlla le colonne» e scegli quella giusta.</span>`
    : `<b>${n}</b><span>${n === 1 ? 'cliente riceverà l\'email' : 'clienti riceveranno l\'email'}${app.rejected.length ? ` · ${app.rejected.length} ${app.rejected.length === 1 ? 'riga esclusa' : 'righe escluse'}` : ''}</span>`;
  if (!fe.column) $('colonneWrap').open = true;
  $('scartatiWrap').hidden = !app.rejected.length;
  $('scartatiTitolo').textContent = `Vedi ${app.rejected.length === 1 ? 'la riga esclusa' : 'le ' + app.rejected.length + ' righe escluse'} e perché`;
  $('scartati').innerHTML = app.rejected.map((r) => `<tr><td>${r.row}</td><td>${escapeHtml(r.email || '—')}</td><td>${escapeHtml(r.reason)}</td></tr>`).join('');
  const cols = ['Email', 'Nome_Azienda', 'Referente'].map((k) => app.fields.find((f) => f.name === k));
  $('tabClienti').innerHTML = `<thead><tr>${cols.map((f) => `<th>${escapeHtml(f.etichetta)}</th>`).join('')}</tr></thead><tbody>${app.contacts.slice(0, 8).map((c) => `<tr>${cols.map((f) => `<td>${escapeHtml(c.vars[normKey(f.name)] || '')}</td>`).join('')}</tr>`).join('')}</tbody>`;
  $('colonneSintesi').textContent = app.fields.map((f) => `${f.etichetta}: ${f.column || '—'}`).join(' · ');
  disegnaCampi(); opzioniAnteprima(); aggiornaPassi();
}

// ---------------------------------------------------------------- 3. MESSAGGIO
let ed = null, ultimoFuoco = null;
function campiDisponibili() {
  const out = [{ nome: 'Saluto', etichetta: 'Saluto', speciale: true }];
  app.fields.filter((f) => f.name !== 'Email').forEach((f) => out.push({ nome: f.name, etichetta: f.etichetta }));
  const presi = new Set(app.fields.map((f) => normKey(f.name)));
  for (const h of app.headers) {
    const v = h.replace(/[\s\-.]+/g, '_');
    if (!presi.has(normKey(v)) && !app.fields.some((f) => f.column === h)) { out.push({ nome: v, etichetta: h }); presi.add(normKey(v)); }
  }
  return out;
}
function disegnaCampi() { $('campi').innerHTML = campiDisponibili().map((c) => `<button type="button" class="campo${c.speciale ? ' speciale' : ''}" data-campo="${escapeHtml(c.nome)}" data-etichetta="${escapeHtml(c.etichetta)}">${escapeHtml(c.etichetta)}</button>`).join(''); }
function salvaBozza() {
  const b = { design: { blocchi: app.design.blocchi, piede: app.design.piede }, oggetto: app.oggetto, salutoId: app.salutoId };
  if (!scriviLS(K.bozza, b)) scriviLS(K.bozza, { ...b, design: { ...b.design, blocchi: b.design.blocchi.map((x) => (x.tipo === 'immagine' ? { ...x, src: '' } : x)) } });
}
let timerBozza = 0;
function cambiato() { clearTimeout(timerBozza); timerBozza = setTimeout(salvaBozza, 400); aggiornaPassi(); }
async function preparaBuilder() {
  const logo = await fetch('campagne/logo-email.png').then((r) => r.blob()).then((b) => new Promise((ok) => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.readAsDataURL(b); }));
  const b = leggiLS(K.bozza, null);
  app.design = b?.design?.blocchi ? { ...b.design } : { blocchi: modello('aggiornamento'), piede: { attivo: true, testo: PIEDE_PREDEFINITO } };
  app.oggetto = b?.oggetto || ''; app.salutoId = b?.salutoId || 'buongiorno';
  app.design.logo = logo;
  $('oggetto').value = app.oggetto;
  $('saluto').innerHTML = SALUTI.map((s) => `<option value="${s.id}">${escapeHtml(saluto(s.id).etichetta)}</option>`).join('');
  $('saluto').value = app.salutoId; aiutoSaluto();
  $('piedeAttivo').checked = !!app.design.piede.attivo; $('piedeTesto').value = app.design.piede.testo || ''; $('piedeTesto').disabled = !app.design.piede.attivo;
  ed = creaEditor($('tela'), { design: app.design, onChange: cambiato, onSelect: latoBlocco });
  ed.scegliImmagine = scegliImmagine; ed.annulla = toastAnnulla;
  ed.impostaSaluto(saluto(app.salutoId).etichetta);
  disegnaCampi();
  latoBlocco(null); disegnaMieiModelli();
}
function aiutoSaluto() { const s = saluto(app.salutoId); $('salutoAiuto').textContent = `Nel testo scrive «${s.etichetta}» con il nome di ogni cliente; se il referente manca, «${s.fallback}». Se l'hai cancellato, rimettilo col bottone «Saluto» qui sopra, oppure cambiando formula qui: torna in cima al testo.`; }
let bloccoImmagine = null;
function scegliImmagine(b) { bloccoImmagine = b; $('fileImmagine').value = ''; $('fileImmagine').click(); }
async function immagineScelta(file) {
  if (!file || !bloccoImmagine) return;
  try { const src = await caricaImmagine(file); ed.aggiorna(bloccoImmagine.id, { src, alt: bloccoImmagine.alt || file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ') }); latoBlocco(bloccoImmagine); }
  catch (err) { alert(err.message); }
}
const NOMI = { logo: 'Logo', titolo: 'Titolo', testo: 'Testo', immagine: 'Immagine', pulsante: 'Pulsante', separatore: 'Linea', spazio: 'Spazio' };
const scelte = (nome, valori, att) => `<div class="scelte" role="radiogroup" data-prop="${nome}">${valori.map(([v, t]) => `<button type="button" role="radio" aria-checked="${String(v) === String(att)}" data-val="${v}">${t}</button>`).join('')}</div>`;
function latoBlocco(b) {
  const box = $('latoBlocco');
  if (!b) { box.innerHTML = `<h3>Come si fa</h3><ol class="come"><li>Clicca su un pezzo dell'email per scriverci o cambiarlo.</li><li>Con <b>+</b> aggiungi testo, immagini, pulsanti.</li><li>Le frecce spostano il pezzo selezionato, il cestino lo toglie.</li><li>Guarda il risultato con <b>Anteprima</b>, in alto.</li></ol>`; return; }
  const al = [['sinistra', 'Sinistra'], ['centro', 'Centro']];
  let h = `<h3>${NOMI[b.tipo]}</h3>`;
  if (b.tipo === 'testo' || b.tipo === 'titolo') {
    h += `<div class="formati"><button type="button" data-fmt="bold" title="Grassetto"><b>G</b></button><button type="button" data-fmt="italic" title="Corsivo"><i>C</i></button><button type="button" data-fmt="underline" title="Sottolineato"><u>S</u></button><button type="button" data-fmt="link" title="Link">Link</button>${b.tipo === 'testo' ? '<button type="button" data-fmt="elenco" title="Elenco puntato">• Elenco</button>' : ''}<button type="button" data-fmt="togli" title="Togli formattazione">Pulisci</button></div>
      <p class="aiuto">Per il link: seleziona le parole col mouse, poi «Link».</p>`;
    if (b.tipo === 'titolo') h += `<p class="etic">Grandezza</p>${scelte('dimensione', [['grande', 'Grande'], ['medio', 'Medio']], b.dimensione)}`;
    h += `<p class="etic">Allineamento</p>${scelte('allinea', al, b.allinea || 'sinistra')}`;
  }
  if (b.tipo === 'immagine') {
    const pos = b.posizione || 'riga';
    const attiva = pos === 'riga' || gruppi(app.design.blocchi).some((g) => g.coppia && g.b === b);
    const perche = pos === 'accanto' ? 'Funziona se subito sopra c\'è un\'altra immagine.' : 'Funziona se subito sopra c\'è un blocco di testo o un titolo.';
    h += `<button type="button" class="bottone secondario" data-az="immagine">${b.src ? 'Cambia immagine' : 'Scegli immagine'}</button><p class="etic">Dove va</p>${scelte('posizione', POSIZIONI, pos)}${attiva ? '' : `<p class="aiuto errore">${perche} Spostala con le frecce sopra l'immagine.</p>`}${pos !== 'riga' ? '<p class="aiuto">Sul telefono le due parti vanno una sotto l\'altra.</p>' : ''}`;
    if (pos === 'riga' || !attiva) h += `<p class="etic">Grandezza</p>${scelte('larghezza', [['piena', 'Piena'], ['media', 'Media'], ['piccola', 'Piccola']], b.larghezza)}`;
  }
  if (b.tipo === 'immagine') h += `<label>Link quando si clicca <small>(facoltativo)</small><input type="text" data-campo-blocco="link" value="${escapeHtml(b.link || '')}" placeholder="www.rapid.sm/prodotti"></label><label>Descrizione <small>(per chi non vede le immagini)</small><input type="text" data-campo-blocco="alt" value="${escapeHtml(b.alt || '')}"></label>`;
  if (b.tipo === 'pulsante') h += `<p class="aiuto">Il testo del pulsante si scrive direttamente sul pulsante.</p><label>Dove porta il pulsante<input type="text" data-campo-blocco="link" value="${escapeHtml(b.link || '')}" placeholder="www.rapid.sm"></label><p class="aiuto" id="linkOk"></p><p class="etic">Colore</p>${scelte('colore', [['rosso', 'Rosso RAPID'], ['nero', 'Nero']], b.colore)}<p class="etic">Allineamento</p>${scelte('allinea', al, b.allinea || 'sinistra')}`;
  if (b.tipo === 'logo') h += `<p class="etic">Posizione</p>${scelte('allinea', al, b.allinea || 'sinistra')}`;
  if (b.tipo === 'spazio') h += `<p class="etic">Altezza</p>${scelte('altezza', [[12, 'Poco'], [24, 'Medio'], [48, 'Tanto']], b.altezza)}`;
  if (b.tipo === 'separatore') h += '<p class="aiuto">Una linea sottile per dividere le parti del messaggio.</p>';
  box.innerHTML = h; controllaLink(b);
}
function controllaLink(b) {
  const p = $('linkOk'); if (!p) return;
  const l = linkSicuro(b.link);
  p.textContent = l ? `Porta a: ${l}` : b.link ? 'Questo indirizzo non sembra valido.' : 'Senza link il pulsante non porta da nessuna parte.';
  p.className = 'aiuto' + (l ? '' : ' errore');
}
function disegnaMieiModelli() {
  const M = leggiLS(K.modelli, []);
  $('mieiModelli').innerHTML = M.length ? `<p class="etic">I tuoi modelli</p>` + M.map((m, i) => `<div class="mio"><button type="button" class="link" data-mio="${i}">${escapeHtml(m.nome)}</button><button type="button" class="x" data-togli-mio="${i}" aria-label="Elimina il modello ${escapeHtml(m.nome)}">×</button></div>`).join('') : '';
}
function usaModello(design, oggetto, chiedi = true) {
  if (chiedi && !confirm('Il messaggio attuale verrà sostituito. Continuare?')) return;
  app.design.blocchi = structuredClone(design.blocchi);
  if (design.piede) app.design.piede = structuredClone(design.piede);
  if (oggetto != null) { app.oggetto = oggetto; $('oggetto').value = oggetto; }
  $('piedeAttivo').checked = !!app.design.piede.attivo; $('piedeTesto').value = app.design.piede.testo;
  ed.sel = null; ed.impostaSaluto(saluto(app.salutoId).etichetta); latoBlocco(null); cambiato();
}
function messaggio() { return { oggetto: app.oggetto, html: renderEmail(app.design, { oggetto: app.oggetto }), testo: toText(app.design), saluto: saluto(app.salutoId) }; }
function componi(vars, t = messaggio()) {
  const g = { template: t.saluto.template, fallback: t.saluto.fallback }, o = { greeting: g };
  const s = render(t.oggetto, vars, o), h = render(t.html, vars, { ...o, html: true });
  return { oggetto: s.text.replace(/\s+/g, ' ').trim(), html: h.text, mancanti: [...new Set([...s.missing, ...h.missing])], sconosciuti: [...new Set([...s.unknown, ...h.unknown])] };
}
const ESEMPIO = { email: 'cliente@esempio.it', vars: { email: 'cliente@esempio.it', nome_azienda: 'Serramenti Esempio Srl', referente: 'Mario Rossi' } };
function opzioniAnteprima() {
  const sel = $('antCliente'), prima = sel.value, L = app.contacts.slice(0, 30);
  sel.innerHTML = L.length ? L.map((c, i) => `<option value="${i}">${escapeHtml(c.vars.nome_azienda || c.email)}${c.vars.nome_azienda ? ' · ' + escapeHtml(c.email) : ''}</option>`).join('') : '<option value="-1">Cliente di esempio</option>';
  if ([...sel.options].some((o) => o.value === prima)) sel.value = prima;
}
function disegnaAnteprima() {
  if (!$('antCliente').options.length) opzioniAnteprima();
  const c = app.contacts[+$('antCliente').value] || ESEMPIO, m = componi(c.vars);
  $('antOggetto').textContent = m.oggetto || '(manca l\'oggetto)';
  const cs = app.caselle.find((x) => x.id === app.casella);
  $('antDa').textContent = `Da: ${cs ? (cs.nome ? cs.nome + ' <' + cs.email + '>' : cs.email) : 'casella non ancora scelta'}   A: ${c.email}`;
  $('antFrame').srcdoc = m.html.replace('<head>', '<head><base target="_blank">');
  const av = [];
  if (m.sconosciuti.length) av.push(`Campi che non esistono nel file: ${m.sconosciuti.join(', ')} (restano vuoti).`);
  if (m.mancanti.length) av.push(`Per questo cliente sono vuoti: ${m.mancanti.join(', ')}.`);
  if (app.design.blocchi.some((b) => b.tipo === 'immagine' && !b.src)) av.push('C\'è un blocco immagine senza immagine: non comparirà.');
  $('antAvvisi').textContent = av.join(' '); $('antAvvisi').className = 'aiuto' + (av.length ? ' errore' : '');
}
function vistaMsg(v) { const ant = v === 'anteprima'; $('studio').hidden = ant; $('anteprimaVista').hidden = !ant; if (ant) disegnaAnteprima(); }
function problemiMessaggio() {
  if (!app.oggetto.trim()) return 'Manca l\'oggetto dell\'email (passo 3).';
  if (!app.design.blocchi.some((b) => (b.tipo === 'testo' || b.tipo === 'titolo') && b.html.replace(/<[^>]+>/g, '').trim())) return 'Il messaggio è vuoto (passo 3).';
  if (/scrivi qui|Nome Cognome/i.test(toText(app.design))) return 'Nel messaggio sono rimaste parti del modello da completare («scrivi qui…» o «Nome Cognome»): sistemale al passo 3.';
  const peso = messaggio().html.length;
  if (peso > 4.5e6) return 'Le immagini sono troppo pesanti: usane meno o più piccole.';
  return '';
}

// ---------------------------------------------------------------- 4. INVIO
function nuovaC({ prova, a }) {
  const m = messaggio(), cs = app.caselle.find((x) => x.id === app.casella);
  const dest = prova ? [{ n: 1, email: a, vars: (app.contacts[0] || ESEMPIO).vars, s: 'attesa' }]
    : app.contacts.map((c, i) => ({ n: i + 1, email: c.email, vars: c.vars, original: c.original, s: 'attesa' }));
  return {
    id: (prova ? 'p' : 'c') + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    prova: !!prova, stato: 'attiva', creata: new Date().toISOString(), autore: ctx.nome,
    casella: app.casella, daEmail: cs?.email || '', oggetto: m.oggetto, html: m.html, testo: m.testo, saluto: m.saluto,
    intervallo: Number($('intervallo').value) || 120, destinatari: dest, escluse: prova ? [] : app.rejected, file: prova ? '' : app.fileName,
    ...(prova ? {} : { design: { blocchi: app.design.blocchi, piede: app.design.piede }, salutoId: app.salutoId }),
  };
}
async function mandaProva(e) {
  e.preventDefault();
  const a = $('emailProva').value.trim();
  if (!EMAIL_RE.test(a)) return esito('esitoProva', 'Scrivi il tuo indirizzo email.', 'errore');
  const p = problemiMessaggio(); if (p) return esito('esitoProva', p, 'errore');
  salvaImp();
  $('inviaProva').disabled = true;
  esito('esitoProva', 'Preparo la prova…');
  try {
    const C = nuovaC({ prova: true, a });
    const path = await salvaCampagna(C, 'Campagne: email di prova (' + ctx.nome + ')');
    esito('esitoProva', 'Il robot la sta spedendo: di solito arriva in 1-2 minuti. Puoi intanto controllare il resto.');
    // aspetto l'esito fino a 6 minuti
    for (let i = 0; i < 36; i++) {
      await new Promise((r) => setTimeout(r, 10000));
      const b = await leggiFile(path); if (!b) continue;
      const D = await RT.apre(b, ctx.pk, ctx.nome).catch(() => null); const d = D?.destinatari?.[0];
      if (b.stato === 'pausa') { esito('esitoProva', 'Non è partita: ' + (D?.nota || 'problema con la casella') , 'errore'); return; }
      if (d && d.s === 'inviata') { esito('esitoProva', `Prova spedita a ${a} alle ${new Date(d.t).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}. Controlla la posta (anche lo spam).${d.d ? ' ' + d.d : ''}`, 'ok'); return; }
      if (d && d.s === 'errore') { esito('esitoProva', 'Non è partita: ' + d.d, 'errore'); return; }
    }
    esito('esitoProva', 'Il robot non ha ancora risposto. Controlla in Impostazioni dell\'invio che sia pronto (chiave incollata in GitHub).', 'errore');
  } catch (err) { esito('esitoProva', err.message, 'errore'); }
  finally { $('inviaProva').disabled = false; }
}
function durataTesto(n) {
  const sec = Math.round(Math.max(0, n - 1) * (Number($('intervallo').value) || 120)), min = Math.round(sec / 60);
  return sec < 60 ? `${sec} secondi` : min >= 60 ? `${Math.floor(min / 60)} ore e ${min % 60} minuti` : `${min} minuti`;
}
function avvia() {
  const p = problemiMessaggio(); notaInvio(p); if (p) return;
  const cs = app.caselle.find((x) => x.id === app.casella), n = app.contacts.length;
  $('confermaTesto').textContent = `${n === 1 ? 'Parte 1 email' : `Partono ${n} email`} da ${cs.email}, una ogni ${$('intervallo').selectedOptions[0].textContent.replace(' (consigliato)', '')}: circa ${durataTesto(n)}. Le spedisce il robot: puoi chiudere tutto.`;
  $('conferma').hidden = false; $('avvia').hidden = true; $('confermaSi').focus();
}
async function confermaAvvio() {
  $('confermaSi').disabled = true;
  try {
    const C = nuovaC({ prova: false });
    const path = await salvaCampagna(C, `Campagne: nuova campagna (${C.destinatari.length} email, ${ctx.nome})`);
    app.campagne.unshift({ path, stato: 'attiva', C });
    if (app.daGiro) { try { localStorage.setItem('rt-pres-' + app.daGiro.id, new Date().toISOString()); } catch { /* niente */ } app.daGiro = null; }
    $('conferma').hidden = true; $('avvia').hidden = false;
    // nuova campagna pulita la prossima volta
    app.contacts = []; app.rows = []; $('mappatura').hidden = true; $('zonaCarica').classList.remove('caricato');
    $('zonaCarica').querySelector('.carica-titolo').innerHTML = 'Scegli il file dei clienti <span class="carica-o">o trascinalo qui</span>';
    $('zonaCarica').querySelector('.carica-nota').textContent = 'Excel (.xlsx, .xls) o CSV. Viene letto qui: non viene caricato da nessuna parte.';
    $('file').value = '';
    apriDettaglio(path);
  } catch (e) { notaInvio(e.message); }
  finally { $('confermaSi').disabled = false; }
}
function notaInvio(t) { $('notaInvio').hidden = !t; $('notaInvio').textContent = t || ''; }

// ---------------------------------------------------------------- viste e passi
function mostra(v) {
  app.vista = v;
  $('vElenco').hidden = v !== 'elenco'; $('vDettaglio').hidden = v !== 'dettaglio';
  $('navPassi').hidden = v !== 'nuova';
  for (let i = 1; i <= 4; i++) $('p' + i).hidden = !(v === 'nuova' && app.passo === i);
  document.body.dataset.vista = v;
  if (v === 'elenco') disegnaElenco();
  scrollTo({ top: 0 });
  const h = v === 'elenco' ? $('hE') : v === 'dettaglio' ? $('hD') : $('h' + app.passo);
  h?.focus({ preventScroll: true });
}
function pronto(n) {
  if (n === 1) return true;
  // il messaggio si può preparare anche senza casella e senza Excel: servono solo per spedire
  if (n === 2 || n === 3) return true;
  if (n === 4) return !!app.caselle.find((c) => c.id === app.casella) && app.contacts.length > 0;
  return false;
}
function aggiornaPassi() {
  const cs = app.caselle.find((c) => c.id === app.casella);
  $('r1').textContent = cs ? cs.email : '';
  $('r2').textContent = app.contacts.length ? `${app.contacts.length} clienti` : '';
  { const o = leggibile(app.oggetto); $('r3').textContent = o ? o.slice(0, 28) + (o.length > 28 ? '…' : '') : ''; }
  document.querySelectorAll('[data-vai]').forEach((b) => {
    const n = +b.dataset.vai;
    b.disabled = n === 4 ? false : !pronto(n);
    b.parentElement.classList.toggle('attivo', n === app.passo);
    b.parentElement.classList.toggle('fatto', n < app.passo);
    if (n === app.passo) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
  });
  $('avanti1').disabled = !pronto(2); $('avanti2').disabled = !pronto(3);
}
function vai(n) {
  if (n === 4 && !pronto(4)) {
    const manca = [!app.caselle.find((c) => c.id === app.casella) && 'la casella da cui scrivere (passo 1)', !app.contacts.length && 'l\'Excel dei clienti (passo 2)'].filter(Boolean);
    esito('nota3', `Il messaggio è salvato in bozza. Per andare all'invio manca ${manca.join(' e ')}.`, 'errore'); return;
  }
  if (!pronto(n)) return;
  esito('nota3', '');
  app.passo = n;
  if (n === 3 && document.querySelector('input[name="vista"]:checked').value === 'anteprima') disegnaAnteprima();
  if (n === 4) {
    const cs = app.caselle.find((c) => c.id === app.casella);
    $('riassunto').textContent = `Da ${cs?.email} a ${app.contacts.length} ${app.contacts.length === 1 ? 'cliente' : 'clienti'}. Oggetto: «${app.oggetto || '—'}».`;
    $('durata').textContent = `Ci vorranno circa ${durataTesto(app.contacts.length)}. Più piano = meno rischi che la posta la blocchi o la metta in spam.`;
    notaInvio(problemiMessaggio());
    $('conferma').hidden = true; $('avvia').hidden = false;
  }
  aggiornaPassi(); mostra('nuova');
}

// ---------------------------------------------------------------- varie
function esito(id, t, tipo = '') { $(id).textContent = t; $(id).className = 'esito' + (tipo ? ' ' + tipo : ''); }
function salvaImp() { scriviLS(K.imp, { casella: app.casella, intervallo: $('intervallo').value, emailProva: $('emailProva').value.trim() }); }
let toastT = 0, toastFn = null;
function toastAnnulla(testo, fn) { $('toastTesto').textContent = testo; toastFn = fn; $('toast').hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { $('toast').hidden = true; toastFn = null; }, 6000); }

function collega() {
  $('vaiElenco').onclick = () => mostra('elenco');
  $('tornaElenco').onclick = async () => { mostra('elenco'); await Promise.all([caricaCampagne().catch(() => {}), leggiFile(ROBOT).then((r) => { app.statoRobot = r; })]); disegnaElenco(); };
  $('nuova').onclick = () => { app.passo = 1; disegnaCaselle(); aggiornaPassi(); mostra('nuova'); };
  $('annullaNuova').onclick = () => mostra('elenco');
  document.querySelectorAll('[data-vai]').forEach((b) => b.addEventListener('click', () => vai(+b.dataset.vai)));
  document.querySelectorAll('[data-avanti]').forEach((b) => b.addEventListener('click', () => vai(+b.dataset.avanti)));
  $('campagne').addEventListener('click', (e) => { const b = e.target.closest('[data-apri]'); if (b) apriDettaglio(b.dataset.apri); });

  // impostazioni
  $('robotBox').addEventListener('click', (e) => { if (e.target.id === 'creaRobot') creaRobot(false); if (e.target.id === 'rifaiRobot') creaRobot(true); });
  $('aggiungiCasella').onclick = () => apriFormCasella(null, $('aggiungiCasella').dataset.email);
  $('caselleImp').addEventListener('click', (e) => { const m = e.target.closest('[data-modifica]'); if (m) apriFormCasella(m.dataset.modifica); });
  $('formCasella').addEventListener('submit', salvaFormCasella);
  $('cAnnulla').onclick = () => { $('formCasella').hidden = true; };
  $('cTogli').onclick = async () => {
    const id = $('formCasella').dataset.id;
    if (!confirm('Scollegare questa casella? Per usarla di nuovo servirà la password.')) return;
    app.caselle = app.caselle.filter((c) => c.id !== id);
    try { await salvaCaselle(); $('formCasella').hidden = true; disegnaElenco(); } catch (err) { esito('cEsito', err.message, 'errore'); }
  };

  // dettaglio
  $('pausa').onclick = () => comando('pausa');
  $('riprendi').onclick = () => comando('attiva');
  $('ferma').onclick = () => { if (confirm('Fermare la campagna? Le email non ancora partite non partiranno più (potrai creare una campagna nuova).')) comando('ferma'); };
  $('riprovaErrori').onclick = () => comando('attiva', (n) => { n.destinatari.forEach((d) => { if (d.s === 'errore') { d.s = 'attesa'; d.d = ''; d.t = ''; } }); n.finita = null; });
  $('esportaXlsx').onclick = report;
  $('riusa').onclick = () => {
    const x = app.campagne.find((y) => y.path === app.aperta);
    if (!x?.C.design) { alert('Questa campagna non ha il modello salvato.'); return; }
    usaModello(x.C.design, x.C.oggetto, false); if (x.C.salutoId) { app.salutoId = x.C.salutoId; $('saluto').value = x.C.salutoId; aiutoSaluto(); } if (app.caselle.some((c) => c.id === x.C.casella)) app.casella = x.C.casella; app.passo = 1; disegnaCaselle(); mostra('nuova');
  };
  $('eliminaCampagna').onclick = async () => {
    if (!confirm('Eliminare questa campagna e il suo registro? Scarica prima il report se ti serve.')) return;
    await eliminaFile(app.aperta, 'Campagne: campagna eliminata (' + ctx.nome + ')');
    app.campagne = app.campagne.filter((y) => y.path !== app.aperta); mostra('elenco');
  };

  // 1
  $('caselle').addEventListener('click', (e) => { const c = e.target.closest('.casella[data-id]'); if (c) scegliCasella(c.dataset.id); });
  $('caselle').addEventListener('keydown', (e) => { const c = e.target.closest('.casella[data-id]'); if (c && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); scegliCasella(c.dataset.id); } });
  // 2
  $('scaricaModello').addEventListener('click', scaricaModelloExcel);
  $('file').addEventListener('change', (e) => { const f = e.target.files[0]; if (f) leggiExcel(f); });
  const z = $('zonaCarica');
  z.addEventListener('dragenter', () => z.classList.add('sopra'));
  ['dragleave', 'drop'].forEach((ev) => z.addEventListener(ev, () => z.classList.remove('sopra')));
  $('sceltaFoglio').addEventListener('change', (e) => caricaFoglio(e.target.value));
  // 3
  document.addEventListener('focusin', (e) => { if (e.target === $('oggetto') || e.target.closest?.('#tela')) ultimoFuoco = e.target === $('oggetto') ? e.target : null; });
  $('oggetto').addEventListener('input', () => { app.oggetto = $('oggetto').value; cambiato(); });
  $('saluto').addEventListener('change', () => { app.salutoId = $('saluto').value; aiutoSaluto(); ed.impostaSaluto(saluto(app.salutoId).etichetta, { rimetti: true }); cambiato(); });
  $('piedeAttivo').addEventListener('change', () => { app.design.piede.attivo = $('piedeAttivo').checked; $('piedeTesto').disabled = !app.design.piede.attivo; ed.disegna(); cambiato(); });
  $('piedeTesto').addEventListener('input', () => { app.design.piede.testo = $('piedeTesto').value; ed.disegna(); cambiato(); });
  $('campi').addEventListener('mousedown', (e) => { if (e.target.closest('[data-campo]')) e.preventDefault(); });
  $('campi').addEventListener('click', (e) => {
    const b = e.target.closest('[data-campo]'); if (!b) return;
    if (ultimoFuoco === $('oggetto')) { const o = $('oggetto'), t = `{{${b.dataset.campo}}}`, i = o.selectionStart ?? o.value.length; o.setRangeText(t, i, o.selectionEnd ?? i, 'end'); o.focus(); o.dispatchEvent(new Event('input')); return; }
    const et = b.dataset.campo === 'Saluto' ? saluto(app.salutoId).etichetta : b.dataset.etichetta;
    if (!ed.inserisciCampo(b.dataset.campo, et)) alert('Aggiungi prima un blocco di testo.');
  });
  $('latoBlocco').addEventListener('mousedown', (e) => { if (e.target.closest('[data-fmt]')) e.preventDefault(); });
  $('latoBlocco').addEventListener('click', (e) => {
    const f = e.target.closest('[data-fmt]'); if (f) { ed.formato(f.dataset.fmt); return; }
    const s = e.target.closest('.scelte [data-val]');
    if (s) { const prop = s.parentElement.dataset.prop, v = prop === 'altezza' ? +s.dataset.val : s.dataset.val; ed.aggiorna(ed.sel, { [prop]: v }); latoBlocco(ed.blocco(ed.sel)); return; }
    if (e.target.closest('[data-az="immagine"]')) scegliImmagine(ed.blocco(ed.sel));
  });
  $('latoBlocco').addEventListener('input', (e) => { const k = e.target.dataset.campoBlocco; if (!k) return; const b = ed.blocco(ed.sel); b[k] = e.target.value; controllaLink(b); cambiato(); });
  $('latoBlocco').addEventListener('change', (e) => { if (e.target.dataset.campoBlocco) ed.disegna(); });
  $('fileImmagine').addEventListener('change', (e) => immagineScelta(e.target.files[0]));
  document.querySelectorAll('[data-modello]').forEach((b) => b.addEventListener('click', () => usaModello({ blocchi: modello(b.dataset.modello) }, app.oggetto.trim() ? null : OGGETTO_MODELLO[b.dataset.modello])));
  $('salvaModello').addEventListener('click', () => {
    const nome = prompt('Che nome diamo a questo modello?', app.oggetto || 'Il mio modello'); if (!nome) return;
    const M = leggiLS(K.modelli, []).filter((m) => m.nome !== nome);
    M.push({ nome, oggetto: app.oggetto, design: { blocchi: app.design.blocchi, piede: app.design.piede } });
    if (!scriviLS(K.modelli, M)) alert('Modello troppo pesante da salvare (immagini grandi): prova con meno immagini.');
    disegnaMieiModelli();
  });
  $('mieiModelli').addEventListener('click', (e) => {
    const u = e.target.closest('[data-mio]'), t = e.target.closest('[data-togli-mio]'), M = leggiLS(K.modelli, []);
    if (u) { const m = M[+u.dataset.mio]; usaModello(m.design, m.oggetto); }
    if (t && confirm(`Eliminare il modello «${M[+t.dataset.togliMio].nome}»?`)) { M.splice(+t.dataset.togliMio, 1); scriviLS(K.modelli, M); disegnaMieiModelli(); }
  });
  document.querySelectorAll('input[name="vista"]').forEach((r) => r.addEventListener('change', () => vistaMsg(r.value)));
  document.querySelectorAll('input[name="schermo"]').forEach((r) => r.addEventListener('change', () => { $('antCornice').classList.toggle('tel', r.value === 'tel' && r.checked); }));
  $('antCliente').addEventListener('change', disegnaAnteprima);
  $('antFrame').addEventListener('load', () => { try { $('antFrame').style.height = Math.max(400, $('antFrame').contentDocument.documentElement.scrollHeight) + 'px'; } catch { /* niente */ } });
  $('toastAnnulla').addEventListener('click', () => { toastFn?.(); toastFn = null; $('toast').hidden = true; });
  // 4
  $('intervallo').addEventListener('change', () => { salvaImp(); $('durata').textContent = `Ci vorranno circa ${durataTesto(app.contacts.length)}.`; });
  $('emailProva').addEventListener('change', salvaImp);
  $('formProva').addEventListener('submit', mandaProva);
  $('avvia').addEventListener('click', avvia);
  $('confermaSi').addEventListener('click', confermaAvvio);
  $('confermaNo').addEventListener('click', () => { $('conferma').hidden = true; $('avvia').hidden = false; $('avvia').focus(); });
}

// ---------------------------------------------------------------- tema (lo stesso di Rapid Team)
const SOLE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
const LUNA = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>';
const scuroOra = () => { const t = document.documentElement.dataset.theme; return t ? t === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches; };
function disegnaTema() { $('tema').innerHTML = scuroOra() ? SOLE : LUNA; $('tema').title = scuroOra() ? 'Tema chiaro' : 'Tema scuro'; }
$('tema').addEventListener('click', () => { const t = scuroOra() ? 'light' : 'dark'; document.documentElement.dataset.theme = t; try { localStorage.setItem('rt-tema', t); } catch { /* niente */ } disegnaTema(); });
// cambiato in Rapid Team in un'altra scheda: si aggiorna anche qui
addEventListener('storage', (e) => { if (e.key === 'rt-tema') { if (e.newValue === 'dark' || e.newValue === 'light') document.documentElement.dataset.theme = e.newValue; else delete document.documentElement.dataset.theme; disegnaTema(); } });
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', disegnaTema);
disegnaTema();

// ---------------------------------------------------------------- avvio
(async function avvio() {
  const s = RT.sess.get();
  if (!s) { location.replace('index.html'); return; }
  try {
    ctx = await RT.carica(s);
    if (!ctx.tok) throw new Error('Manca la chiave GitHub: un amministratore deve inserirla in Amministrazione → Impostazioni.');
    app.robot = ctx.config.robot || null;
    const imp = leggiLS(K.imp, {});
    if (imp.intervallo) $('intervallo').value = imp.intervallo;
    $('emailProva').value = imp.emailProva || '';
    collega();
    await preparaBuilder();
    await Promise.all([caricaCaselle(), caricaCampagne(), leggiFile(ROBOT).then((r) => { app.statoRobot = r; })]);
    if (imp.casella && app.caselle.some((c) => c.id === imp.casella)) app.casella = imp.casella;
    else if (app.caselle.length === 1) app.casella = app.caselle[0].id;
    $('caricamento').hidden = true;
    disegnaCaselle(); aggiornaPassi(); if (!(location.hash === '#giro' && daGiro())) mostra('elenco');
  } catch (e) {
    $('caricamento').hidden = true;
    $('erroreGrande').hidden = false;
    $('erroreGrande').innerHTML = `<b>Non riesco ad aprire le campagne.</b><p>${escapeHtml(e.message)}</p><p><a href="index.html">Torna a Rapid Team</a></p>`;
  }
})();
