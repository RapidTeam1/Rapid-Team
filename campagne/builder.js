// Builder delle email a blocchi.
// Si scrive direttamente sull'email: ogni blocco (logo, titolo, testo, immagine, pulsante, separatore, spazio)
// si seleziona con un clic, si sposta, si duplica, si toglie. I «campi» (Nome azienda, Referente, Saluto…)
// sono etichette che non si possono rompere scrivendo. Alla fine renderEmail() produce l'HTML per le email
// (tabelle e stili in linea, larghezza 600 px, letto bene da Outlook, Gmail, telefono) e toText() la versione testo.

import { escapeHtml } from './template.js';

export const ROSSO = '#D3121D';
const FONT = 'Arial, Helvetica, sans-serif';

// ---------------------------------------------------------------- saluti pronti
// {R} = referente, {A} = nome azienda. Se il campo manca si usa l'alternativa.
export const SALUTI = [
  { id: 'buongiorno', testo: 'Buongiorno {R},', alt: 'Buongiorno,' },
  { id: 'gentile', testo: 'Gentile {R},', alt: 'Gentile Cliente,' },
  { id: 'team', testo: 'Buongiorno Team {A},', alt: 'Buongiorno,' },
  { id: 'dear', testo: 'Dear {R},', alt: 'Dear Sir or Madam,' },
  { id: 'hello-team', testo: 'Hello {A} team,', alt: 'Hello,' },
  { id: 'gutentag', testo: 'Guten Tag {R},', alt: 'Sehr geehrte Damen und Herren,' },
  { id: 'bonjour', testo: 'Bonjour {R},', alt: 'Bonjour,' },
  { id: 'estimado', testo: 'Estimado/a {R}:', alt: 'Estimados señores:' },
];
export function saluto(id) {
  const s = SALUTI.find((x) => x.id === id) || SALUTI[0];
  const conv = (t) => t.replace('{R}', '{{Referente}}').replace('{A}', '{{Nome_Azienda}}');
  return { template: conv(s.testo), fallback: s.alt, etichetta: s.testo.replace('{R}', '[Referente]').replace('{A}', '[Nome azienda]') };
}

// ---------------------------------------------------------------- modelli pronti
let N = 0;
export const nuovoId = () => 'b' + Date.now().toString(36) + (N++).toString(36);
const V = (nome, etichetta) => `<span class="var" contenteditable="false" data-var="${nome}">${etichetta}</span>`;

export function modello(tipo) {
  const firma = { tipo: 'testo', html: `<p>Un cordiale saluto,</p><p><b>Nome Cognome</b><br>RAPID – Gli Antiallagamento</p>` };
  const base = {
    aggiornamento: [
      { tipo: 'logo', allinea: 'sinistra' },
      { tipo: 'titolo', html: 'Un aggiornamento da RAPID', dimensione: 'grande', allinea: 'sinistra' },
      { tipo: 'testo', html: `<p>${V('Saluto', 'Saluto')}</p><p>scrivi qui il messaggio. Clicca su un blocco per modificarlo, usa <b>+</b> per aggiungerne altri.</p>` },
      { tipo: 'pulsante', testo: 'Vai al sito', link: 'https://www.rapid.sm', colore: 'rosso', allinea: 'sinistra' },
      firma,
    ],
    semplice: [
      { tipo: 'logo', allinea: 'sinistra' },
      { tipo: 'testo', html: `<p>${V('Saluto', 'Saluto')}</p><p>scrivi qui il messaggio.</p>` },
      firma,
    ],
    duefoto: [
      { tipo: 'logo', allinea: 'sinistra' },
      { tipo: 'testo', html: `<p>${V('Saluto', 'Saluto')}</p><p>scrivi qui il messaggio.</p>` },
      { tipo: 'immagine', src: '', alt: '', larghezza: 'piena', link: '' },
      { tipo: 'immagine', src: '', alt: '', larghezza: 'piena', link: '' },
      firma,
    ],
    // v118: email ai clienti di un giro, qualche giorno prima (i campi arrivano dal giro: Quando, Citta, Conferma)
    giro: [
      { tipo: 'logo', allinea: 'sinistra' },
      { tipo: 'testo', html: `<p>${V('Saluto', 'Saluto')}</p><p>vi scriviamo perché ${V('Quando', 'Quando')} saremo in zona con il nostro giro di visite e ci farebbe piacere passare da voi per presentarvi dal vivo i dispositivi antiallagamento RAPID, prodotti in Italia.${V('Conferma', 'Conferma')}</p><p>Se preferite un altro giorno o un altro orario, rispondete pure a questa email.</p>` },
      { tipo: 'pulsante', testo: 'Vedi i nostri prodotti', link: 'https://www.rapid.sm', colore: 'rosso', allinea: 'sinistra' },
      firma,
    ],
    vuoto: [{ tipo: 'logo', allinea: 'sinistra' }],
  }[tipo] || [];
  return base.map((b) => ({ id: nuovoId(), ...structuredClone(b) }));
}

// oggetto proposto con il modello (si usa solo se l'oggetto è ancora vuoto)
export const OGGETTO_MODELLO = { duefoto: 'Novità RAPID per {{Nome_Azienda}}', giro: 'RAPID in zona {{Quando}}' };

export function nuovoBlocco(tipo) {
  const d = {
    titolo: { html: 'Titolo', dimensione: 'grande', allinea: 'sinistra' },
    testo: { html: '<p>Scrivi qui…</p>', allinea: 'sinistra' },
    immagine: { src: '', alt: '', larghezza: 'piena', posizione: 'riga', link: '' },
    pulsante: { testo: 'Scopri di più', link: 'https://www.rapid.sm', colore: 'rosso', allinea: 'sinistra' },
    separatore: {},
    spazio: { altezza: 24 },
    logo: { allinea: 'sinistra' },
  }[tipo];
  return { id: nuovoId(), tipo, ...structuredClone(d) };
}

export const PIEDE_PREDEFINITO = 'Ricevi questa email perché sei cliente RAPID. Se non vuoi più ricevere queste comunicazioni, rispondi a questa email scrivendo «NO».';

// ---------------------------------------------------------------- pulizia del testo scritto nei blocchi
// Tiene solo grassetto, corsivo, sottolineato, link, elenchi, a capo, paragrafi e i campi.
export function pulisci(html) {
  const tmp = document.createElement('div');
  tmp.innerHTML = html;
  const out = document.createElement('div');
  let p = null;
  const nuovoP = () => { p = document.createElement('p'); out.append(p); return p; };
  const inline = (nodo, dest) => {
    for (const n of [...nodo.childNodes]) {
      if (n.nodeType === 3) { dest.append(n.textContent); continue; }
      if (n.nodeType !== 1) continue;
      const t = n.tagName;
      if (t === 'SPAN' && n.classList.contains('var')) {
        const s = document.createElement('span');
        s.className = 'var'; s.contentEditable = 'false'; s.dataset.var = n.dataset.var; s.textContent = n.textContent;
        dest.append(s); continue;
      }
      if (t === 'BR') { dest.append(document.createElement('br')); continue; }
      const mappa = { B: 'b', STRONG: 'b', I: 'i', EM: 'i', U: 'u', A: 'a' };
      if (t === 'SPAN' && /bold|[67]00/.test(n.style.fontWeight)) { const b = document.createElement('b'); inline(n, b); dest.append(b); continue; }
      if (mappa[t]) {
        const e = document.createElement(mappa[t]);
        if (t === 'A') { const h = n.getAttribute('href') || ''; if (!/^(https?:|mailto:|tel:)/i.test(h)) { inline(n, dest); continue; } e.setAttribute('href', h); }
        inline(n, e); dest.append(e); continue;
      }
      inline(n, dest); // qualunque altro tag: tengo solo il contenuto
    }
  };
  const blocco = (nodo) => {
    for (const n of [...nodo.childNodes]) {
      if (n.nodeType === 1 && ['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'BLOCKQUOTE'].includes(n.tagName)) { if (n.querySelector('p,div,ul,ol')) blocco(n); else { inline(n, nuovoP()); p = null; } continue; }
      if (n.nodeType === 1 && (n.tagName === 'UL' || n.tagName === 'OL')) {
        const l = document.createElement(n.tagName.toLowerCase());
        for (const li of n.querySelectorAll(':scope > li')) { const e = document.createElement('li'); inline(li, e); l.append(e); }
        out.append(l); p = null; continue;
      }
      if (n.nodeType === 3 && !n.textContent.trim() && !p) continue;
      inline({ childNodes: [n] }, p || nuovoP());
    }
  };
  blocco(tmp);
  // niente paragrafi vuoti in fondo
  for (const e of [...out.children].reverse()) { if (e.tagName === 'P' && !e.textContent.trim() && !e.querySelector('.var')) e.remove(); else break; }
  return out.innerHTML || '<p></p>';
}

// ---------------------------------------------------------------- HTML per l'email
const ALIGN = { sinistra: 'left', centro: 'center', destra: 'right' };
const LARG = { piena: 536, media: 360, piccola: 200 };

function testoEmail(html, { grande = false, dimensione } = {}) {
  // sostituisce i campi con {{Nome}} e mette gli stili in linea
  const d = document.createElement('div');
  d.innerHTML = html;
  d.querySelectorAll('span.var').forEach((s) => s.replaceWith(`{{${s.dataset.var}}}`));
  d.querySelectorAll('p').forEach((p, i, all) => p.setAttribute('style', `margin:0 0 ${i === all.length - 1 ? 0 : 14}px 0;`));
  d.querySelectorAll('a').forEach((a) => a.setAttribute('style', `color:${ROSSO};text-decoration:underline;`));
  d.querySelectorAll('ul,ol').forEach((l) => l.setAttribute('style', 'margin:0 0 14px 0;padding-left:22px;'));
  d.querySelectorAll('li').forEach((l) => l.setAttribute('style', 'margin:0 0 6px 0;'));
  // il testo scritto qui è già HTML: le parentesi graffe restano, i campi si riempiono dopo
  return d.innerHTML;
}

// ---------------------------------------------------------------- blocchi affiancati
// Un'immagine con posizione «destra» o «sinistra» sta accanto al testo subito sopra;
// con posizione «accanto» sta vicino all'immagine subito sopra. Altrimenti va da sola, a tutta riga.
export const POSIZIONI = [['riga', 'Da sola, a tutta riga'], ['destra', 'A destra del testo sopra'], ['sinistra', 'A sinistra del testo sopra'], ['accanto', 'Vicino alla foto sopra']];
export function gruppi(blocchi) {
  const out = [];
  for (const b of blocchi) {
    const prec = out.at(-1), pos = b.tipo === 'immagine' ? b.posizione || 'riga' : 'riga';
    if ((pos === 'destra' || pos === 'sinistra') && prec && !prec.coppia && (prec.b.tipo === 'testo' || prec.b.tipo === 'titolo')) { out[out.length - 1] = { coppia: 'testo', a: prec.b, b, lato: pos }; continue; }
    if (pos === 'accanto' && prec && !prec.coppia && prec.b.tipo === 'immagine') { out[out.length - 1] = { coppia: 'foto', a: prec.b, b, lato: 'destra' }; continue; }
    out.push({ b });
  }
  return out;
}

function fotoEmail(b, w) {
  const img = `<img class="foto" src="${b.src}" width="${w}" alt="${escapeHtml(b.alt || '')}" style="display:block;width:100%;max-width:${w}px;height:auto;border:0;border-radius:6px;">`;
  const link = sicuro(b.link);
  return link ? `<a href="${escapeHtml(link)}" target="_blank">${img}</a>` : img;
}
// due colonne che sul telefono vanno una sotto l'altra (anche Outlook, con la tabella per lui)
function dueColonne(sx, wsx, dx, wdx, pad) {
  const col = (h, w, ultimo) => `<!--[if mso]><td width="${w}" valign="top"${ultimo ? '' : ' style="padding-right:20px;"'}><![endif]--><div class="col" style="display:inline-block;width:100%;max-width:${w}px;vertical-align:top;${ultimo ? '' : 'margin-right:20px;'}">${h}</div><!--[if mso]></td><![endif]-->`;
  return `<tr><td style="${pad}font-size:0;line-height:0;"><!--[if mso]><table role="presentation" cellpadding="0" cellspacing="0" border="0" width="536"><tr><![endif]-->${col(sx, wsx, false)}${col(dx, wdx, true)}<!--[if mso]></tr></table><![endif]--></td></tr>`;
}

export function renderEmail(design, { oggetto = '' } = {}) {
  const righe = gruppi(design.blocchi).map((g, i) => {
    const primo = i === 0, pad = (t, bt = 0) => `padding:${primo ? 32 : t}px 32px ${bt}px 32px;`;
    if (g.coppia === 'testo' && !g.b.src) g = { b: g.a }; // immagine non ancora scelta: il testo resta da solo
    if (g.coppia === 'testo') {
      const t = g.a, testo = `<div style="font-family:${FONT};font-size:${t.tipo === 'titolo' ? (t.dimensione === 'medio' ? 21 : 27) : 16}px;line-height:${t.tipo === 'titolo' ? 1.25 : 1.6};${t.tipo === 'titolo' ? 'font-weight:bold;color:#111111;' : 'color:#333333;'}text-align:${ALIGN[t.allinea] || 'left'};padding-bottom:12px;">${testoEmail(t.html)}</div>`;
      const foto = g.b.src ? `<div style="padding-bottom:12px;">${fotoEmail(g.b, 200)}</div>` : '';
      if (foto) return g.lato === 'destra' ? dueColonne(testo, 316, foto, 200, pad(18)) : dueColonne(foto, 200, testo, 316, pad(18));
    }
    if (g.coppia === 'foto' && !(g.a.src && g.b.src)) g = { b: g.a.src ? g.a : g.b };
    if (g.coppia === 'foto') return dueColonne(`<div style="padding-bottom:12px;">${fotoEmail(g.a, 258)}</div>`, 258, `<div style="padding-bottom:12px;">${fotoEmail(g.b, 258)}</div>`, 258, pad(20));
    const b = g.b;
    switch (b.tipo) {
      case 'logo':
        return `<tr><td align="${ALIGN[b.allinea] || 'left'}" style="${pad(24, 4)}"><img src="${design.logo}" width="180" alt="RAPID" style="display:block;width:180px;max-width:180px;height:auto;border:0;outline:none;text-decoration:none;"></td></tr>`;
      case 'titolo': {
        const fs = b.dimensione === 'medio' ? 21 : 27;
        return `<tr><td align="${ALIGN[b.allinea] || 'left'}" style="${pad(20)}font-family:${FONT};font-size:${fs}px;line-height:1.25;font-weight:bold;color:#111111;">${testoEmail(b.html)}</td></tr>`;
      }
      case 'testo':
        return `<tr><td align="${ALIGN[b.allinea] || 'left'}" style="${pad(18)}font-family:${FONT};font-size:16px;line-height:1.6;color:#333333;text-align:${ALIGN[b.allinea] || 'left'};">${testoEmail(b.html)}</td></tr>`;
      case 'immagine': {
        if (!b.src) return '';
        return `<tr><td align="center" style="${pad(20)}">${fotoEmail(b, LARG[b.larghezza] || 536)}</td></tr>`;
      }
      case 'pulsante': {
        const col = b.colore === 'nero' ? '#111111' : ROSSO, link = sicuro(b.link) || '#';
        return `<tr><td align="${ALIGN[b.allinea] || 'left'}" style="${pad(22)}"><table role="presentation" cellpadding="0" cellspacing="0" border="0" style="${b.allinea === 'centro' ? 'margin:0 auto;' : ''}"><tr><td bgcolor="${col}" style="border-radius:6px;background:${col};"><a href="${escapeHtml(link)}" target="_blank" style="display:inline-block;padding:14px 28px;font-family:${FONT};font-size:16px;font-weight:bold;line-height:1;color:#ffffff;text-decoration:none;border-radius:6px;">${escapeHtml(b.testo || 'Apri')}</a></td></tr></table></td></tr>`;
      }
      case 'separatore':
        return `<tr><td style="${pad(22)}"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td style="border-top:1px solid #e3e3e6;font-size:0;line-height:0;height:1px;">&nbsp;</td></tr></table></td></tr>`;
      case 'spazio':
        return `<tr><td style="height:${Number(b.altezza) || 24}px;font-size:0;line-height:0;">&nbsp;</td></tr>`;
      default: return '';
    }
  }).join('\n');
  const piede = design.piede?.attivo && design.piede.testo
    ? `<tr><td style="padding:18px 32px 0 32px;font-family:${FONT};font-size:12px;line-height:1.5;color:#8a8a90;text-align:center;">${escapeHtml(design.piede.testo)}</td></tr>` : '';
  return `<!DOCTYPE html>
<html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="x-apple-disable-message-reformatting"><style>@media (max-width:620px){.col{max-width:100%!important;margin-right:0!important}.col .foto{max-width:100%!important}}</style><title>${escapeHtml(oggetto)}</title></head>
<body style="margin:0;padding:0;background:#f2f2f4;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f2f2f4" style="background:#f2f2f4;"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;background:#ffffff;border-radius:10px;border-top:4px solid ${ROSSO};">
${righe}
<tr><td style="height:32px;font-size:0;line-height:0;">&nbsp;</td></tr>
</table>
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;">${piede}</table>
</td></tr></table>
</body></html>`;
}

function sicuro(link) {
  let l = String(link || '').trim();
  if (!l) return '';
  if (/^www\./i.test(l)) l = 'https://' + l;
  if (/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(l)) l = 'mailto:' + l;
  return /^(https?:|mailto:|tel:)/i.test(l) ? l : '';
}
export const linkSicuro = sicuro;

// versione solo testo (per chi non legge l'HTML e per i filtri antispam)
export function toText(design) {
  const blocchi = design.blocchi.map((b) => {
    if (b.tipo === 'titolo' || b.tipo === 'testo') {
      const d = document.createElement('div');
      d.innerHTML = b.html;
      d.querySelectorAll('span.var').forEach((s) => s.replaceWith(`{{${s.dataset.var}}}`));
      d.querySelectorAll('br').forEach((x) => x.replaceWith('\n'));
      d.querySelectorAll('li').forEach((x) => x.prepend('- '));
      d.querySelectorAll('a').forEach((a) => { const h = a.getAttribute('href'); if (h && h !== a.textContent) a.append(` (${h.replace(/^mailto:/, '')})`); });
      return [...d.querySelectorAll('p,li')].map((x) => x.textContent).join(b.tipo === 'testo' ? '\n\n' : '\n') || d.textContent;
    }
    if (b.tipo === 'pulsante') return `${b.testo}: ${sicuro(b.link)}`;
    if (b.tipo === 'separatore') return '----------';
    return '';
  }).filter(Boolean);
  if (design.piede?.attivo && design.piede.testo) blocchi.push('--\n' + design.piede.testo);
  return blocchi.join('\n\n').replace(/\n{3,}/g, '\n\n').trim();
}

// ---------------------------------------------------------------- immagini: ridotte prima di metterle nella mail
export function caricaImmagine(file, maxW = 1200) {
  return new Promise((ok, ko) => {
    if (!/^image\/(png|jpe?g|gif|webp)$/.test(file.type)) return ko(new Error('Scegli una foto o un\'immagine (JPG, PNG, GIF).'));
    const r = new FileReader();
    r.onerror = () => ko(new Error('Non riesco a leggere il file.'));
    r.onload = () => {
      if (file.type === 'image/gif') return ok(r.result); // le gif animate restano com'erano
      const img = new Image();
      img.onload = () => {
        const s = Math.min(1, maxW / img.width), w = Math.round(img.width * s), h = Math.round(img.height * s);
        const c = Object.assign(document.createElement('canvas'), { width: w, height: h });
        const ctx = c.getContext('2d');
        const png = file.type === 'image/png';
        if (!png) { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); }
        ctx.drawImage(img, 0, 0, w, h);
        const out = png ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', 0.85);
        // un PNG grande senza trasparenza pesa meno come JPG
        ok(png && out.length > 600000 ? c.toDataURL('image/jpeg', 0.85) : out);
      };
      img.onerror = () => ko(new Error('Immagine non valida.'));
      img.src = r.result;
    };
    r.readAsDataURL(file);
  });
}

// ---------------------------------------------------------------- editor
const ICO = {
  su: '<path d="M12 19V5M5 12l7-7 7 7"/>',
  giu: '<path d="M12 5v14M5 12l7 7 7-7"/>',
  copia: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/>',
  cestino: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/>',
  piu: '<path d="M12 5v14M5 12h14"/>',
};
export const icona = (n) => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICO[n]}</svg>`;

export const TIPI = [
  { tipo: 'testo', nome: 'Testo', desc: 'paragrafi, grassetto, link', ico: '<path d="M4 6h16M4 10h16M4 14h16M4 18h10"/>' },
  { tipo: 'titolo', nome: 'Titolo', desc: 'scritta grande', ico: '<path d="M6 4v16M18 4v16M6 12h12"/>' },
  { tipo: 'immagine', nome: 'Immagine', desc: 'foto dal computer', ico: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-9 9"/>' },
  { tipo: 'pulsante', nome: 'Pulsante', desc: 'bottone con link', ico: '<rect x="3" y="8" width="18" height="8" rx="4"/>' },
  { tipo: 'separatore', nome: 'Linea', desc: 'divide le parti', ico: '<path d="M3 12h18"/>' },
  { tipo: 'spazio', nome: 'Spazio', desc: 'un po\' di aria', ico: '<path d="M12 4v16M8 8l4-4 4 4M8 16l4 4 4-4"/>' },
  { tipo: 'logo', nome: 'Logo RAPID', desc: 'in alto', ico: '<rect x="3" y="9" width="18" height="6" rx="1"/>' },
];

/**
 * Editor dei blocchi dentro `root`.
 * @param {HTMLElement} root
 * @param {{ design: object, campi: () => Array<{nome:string, etichetta:string}>, onChange: () => void, onSelect: (b) => void }} o
 */
export function creaEditor(root, o) {
  const ed = { sel: null, root, ...o };
  let menuApertoDopo = null;

  ed.blocco = (id) => ed.design.blocchi.find((b) => b.id === id);
  ed.cambiato = () => { ed.onChange?.(); };

  function vistaBlocco(b) {
    const el = document.createElement('div');
    el.className = 'blk blk-' + b.tipo + (ed.sel === b.id ? ' sel' : '');
    el.dataset.id = b.id;
    el.tabIndex = -1;
    const al = `text-align:${ALIGN[b.allinea] || 'left'}`;
    if (b.tipo === 'logo') el.innerHTML = `<div style="${al}"><img src="${ed.design.logo}" alt="RAPID" class="blk-logo"></div>`;
    if (b.tipo === 'titolo') el.innerHTML = `<div class="scrivi tit ${b.dimensione === 'medio' ? 'medio' : ''}" contenteditable="true" spellcheck="true" style="${al}" aria-label="Titolo">${b.html}</div>`;
    if (b.tipo === 'testo') el.innerHTML = `<div class="scrivi txt" contenteditable="true" spellcheck="true" style="${al}" aria-label="Testo">${b.html}</div>`;
    if (b.tipo === 'immagine') {
      el.innerHTML = b.src
        ? `<div class="img-w img-${b.larghezza}"><img src="${b.src}" alt="${escapeHtml(b.alt || '')}"></div>`
        : `<button type="button" class="img-vuota">${'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + TIPI[2].ico + '</svg>'}<b>Clicca per scegliere un'immagine</b><span>JPG o PNG dal computer</span></button>`;
    }
    if (b.tipo === 'pulsante') el.innerHTML = `<div style="${al}"><span class="btn-mail ${b.colore === 'nero' ? 'nero' : ''}" contenteditable="true" spellcheck="false" aria-label="Testo del pulsante">${escapeHtml(b.testo)}</span></div>`;
    if (b.tipo === 'separatore') el.innerHTML = '<hr>';
    if (b.tipo === 'spazio') el.innerHTML = `<div class="spazio" style="height:${b.altezza}px"></div>`;

    // barra del blocco selezionato
    const bar = document.createElement('div');
    bar.className = 'blk-bar';
    bar.innerHTML = [['su', 'Sposta su'], ['giu', 'Sposta giù'], ['copia', 'Duplica'], ['cestino', 'Togli']]
      .map(([a, t]) => `<button type="button" data-az="${a}" title="${t}" aria-label="${t}">${icona(a)}</button>`).join('');
    el.append(bar);
    return el;
  }

  function aggiungiTra(dopoId) {
    const d = document.createElement('div');
    d.className = 'tra';
    d.innerHTML = `<button type="button" class="tra-b" data-dopo="${dopoId ?? ''}" aria-label="Aggiungi un blocco qui">${icona('piu')}</button>`;
    return d;
  }

  ed.disegna = () => {
    const att = document.activeElement && root.contains(document.activeElement) ? document.activeElement.closest('.blk')?.dataset.id : null;
    root.innerHTML = '';
    const mail = document.createElement('div');
    mail.className = 'mail';
    mail.append(aggiungiTra(null));
    for (const g of gruppi(ed.design.blocchi)) {
      if (!g.coppia) { mail.append(vistaBlocco(g.b)); mail.append(aggiungiTra(g.b.id)); continue; }
      const riga = document.createElement('div');
      riga.className = `coppia coppia-${g.coppia} lato-${g.lato}`;
      riga.append(vistaBlocco(g.a), vistaBlocco(g.b));
      mail.append(riga); mail.append(aggiungiTra(g.b.id));
    }
    const fondo = document.createElement('button');
    fondo.type = 'button'; fondo.className = 'aggiungi-fondo'; fondo.dataset.dopo = ed.design.blocchi.at(-1)?.id || '';
    fondo.innerHTML = `${icona('piu')} Aggiungi un blocco`;
    mail.append(fondo);
    root.append(mail);
    const piede = document.createElement('div');
    piede.className = 'mail-piede' + (ed.design.piede.attivo ? '' : ' spento');
    piede.textContent = ed.design.piede.attivo ? ed.design.piede.testo : 'Nessuna riga in fondo (si attiva nelle impostazioni a destra)';
    root.append(piede);
    if (att) root.querySelector(`.blk[data-id="${att}"] [contenteditable]`)?.focus();
  };

  function seleziona(id, { fuoco = false } = {}) {
    if (ed.sel === id) return;
    ed.sel = id;
    root.querySelectorAll('.blk').forEach((e) => e.classList.toggle('sel', e.dataset.id === id));
    ed.onSelect?.(ed.blocco(id));
    if (fuoco) root.querySelector(`.blk[data-id="${id}"] [contenteditable]`)?.focus();
  }
  ed.seleziona = seleziona;

  // ---- menu per aggiungere un blocco
  const menu = document.createElement('div');
  menu.className = 'menu-blocchi';
  menu.hidden = true;
  menu.setAttribute('role', 'menu');
  menu.innerHTML = `<p>Cosa vuoi aggiungere?</p><div class="menu-griglia">${TIPI.map((t) => `<button type="button" role="menuitem" data-tipo="${t.tipo}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${t.ico}</svg><b>${t.nome}</b><span>${t.desc}</span></button>`).join('')}</div>`;
  document.body.append(menu);
  function apriMenu(btn) {
    menuApertoDopo = btn.dataset.dopo;
    menu.hidden = false;
    const r = btn.getBoundingClientRect(), mw = menu.offsetWidth, mh = menu.offsetHeight;
    let x = r.left + r.width / 2 - mw / 2, y = r.bottom + 8;
    if (y + mh > innerHeight - 8) y = Math.max(8, r.top - mh - 8);
    menu.style.left = Math.max(8, Math.min(x, innerWidth - mw - 8)) + 'px';
    menu.style.top = y + 'px';
    menu.querySelector('button').focus();
  }
  const chiudiMenu = () => { menu.hidden = true; };
  menu.addEventListener('click', (e) => {
    const t = e.target.closest('[data-tipo]'); if (!t) return;
    const b = nuovoBlocco(t.dataset.tipo);
    const i = menuApertoDopo ? ed.design.blocchi.findIndex((x) => x.id === menuApertoDopo) + 1 : 0;
    ed.design.blocchi.splice(i, 0, b);
    chiudiMenu();
    ed.sel = null;
    ed.disegna();
    seleziona(b.id, { fuoco: true });
    if (b.tipo === 'immagine') root.querySelector(`.blk[data-id="${b.id}"] .img-vuota`)?.click();
    ed.cambiato();
  });
  document.addEventListener('pointerdown', (e) => { if (!menu.hidden && !menu.contains(e.target) && !e.target.closest('.tra-b,.aggiungi-fondo')) chiudiMenu(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') chiudiMenu(); });

  // ---- clic dentro l'email
  root.addEventListener('click', (e) => {
    const add = e.target.closest('.tra-b,.aggiungi-fondo');
    if (add) { apriMenu(add); return; }
    const blk = e.target.closest('.blk');
    if (!blk) return;
    const az = e.target.closest('[data-az]');
    if (az) { azione(blk.dataset.id, az.dataset.az); return; }
    seleziona(blk.dataset.id);
    if (e.target.closest('.img-vuota')) ed.scegliImmagine?.(ed.blocco(blk.dataset.id));
  });
  root.addEventListener('focusin', (e) => { const blk = e.target.closest('.blk'); if (blk) seleziona(blk.dataset.id); });

  // ---- scrittura
  root.addEventListener('input', (e) => {
    const blk = e.target.closest('.blk'); if (!blk) return;
    const b = ed.blocco(blk.dataset.id);
    if (b.tipo === 'pulsante') b.testo = e.target.textContent.replace(/\s+/g, ' ').trim();
    else if (e.target.matches('.scrivi')) b.html = pulisci(e.target.innerHTML);
    ed.cambiato();
  });
  // incolla solo testo (niente stili strani da Word o dal web)
  root.addEventListener('paste', (e) => {
    if (!e.target.closest('[contenteditable="true"]')) return;
    e.preventDefault();
    const t = (e.clipboardData || window.clipboardData).getData('text/plain');
    if (e.target.closest('.btn-mail')) { document.execCommand('insertText', false, t.replace(/\s+/g, ' ')); return; }
    const html = t.split(/\r?\n\r?\n+/).map((par) => `<p>${escapeHtml(par).replace(/\r?\n/g, '<br>')}</p>`).join('');
    document.execCommand('insertHTML', false, html);
  });
  root.addEventListener('keydown', (e) => {
    if (e.target.closest('.btn-mail') && e.key === 'Enter') { e.preventDefault(); e.target.blur(); }
  });
  // il testo scritto viene ripulito quando si esce dal blocco
  root.addEventListener('focusout', (e) => {
    if (!e.target.matches?.('.scrivi')) return;
    const b = ed.blocco(e.target.closest('.blk').dataset.id);
    const pulito = pulisci(e.target.innerHTML);
    b.html = pulito;
    if (e.target.innerHTML !== pulito) e.target.innerHTML = pulito;
  });

  function azione(id, az) {
    const L = ed.design.blocchi, i = L.findIndex((b) => b.id === id);
    if (az === 'su' && i > 0) [L[i - 1], L[i]] = [L[i], L[i - 1]];
    if (az === 'giu' && i < L.length - 1) [L[i + 1], L[i]] = [L[i], L[i + 1]];
    if (az === 'copia') { const c = { ...structuredClone(L[i]), id: nuovoId() }; L.splice(i + 1, 0, c); id = c.id; }
    if (az === 'cestino') {
      const tolto = L.splice(i, 1)[0];
      ed.sel = null; ed.disegna(); ed.onSelect?.(null); ed.cambiato();
      ed.annulla?.(`Blocco «${TIPI.find((t) => t.tipo === tolto.tipo)?.nome}» tolto`, () => { L.splice(i, 0, tolto); ed.disegna(); seleziona(tolto.id); ed.cambiato(); });
      return;
    }
    ed.sel = null; ed.disegna(); seleziona(id); ed.cambiato();
    root.querySelector(`.blk[data-id="${id}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  // ---- comandi dal pannello laterale
  let ultimoRange = null;
  document.addEventListener('selectionchange', () => {
    const s = getSelection();
    if (s.rangeCount && root.contains(s.anchorNode) && s.anchorNode.parentElement?.closest('.scrivi')) ultimoRange = s.getRangeAt(0).cloneRange();
  });
  function rimettiCursore() {
    const b = ed.blocco(ed.sel);
    if (!b || !['testo', 'titolo'].includes(b.tipo)) return null;
    const area = root.querySelector(`.blk[data-id="${b.id}"] .scrivi`);
    area.focus();
    if (ultimoRange && area.contains(ultimoRange.startContainer)) { const s = getSelection(); s.removeAllRanges(); s.addRange(ultimoRange); }
    return area;
  }
  ed.formato = (cmd) => {
    const area = rimettiCursore(); if (!area) return false;
    if (cmd === 'link') {
      const sel = getSelection();
      if (!sel.toString().trim()) { alert('Prima seleziona con il mouse le parole che devono diventare un link.'); return true; }
      const r = sel.getRangeAt(0).cloneRange();
      const l = sicuro(prompt('Incolla l\'indirizzo del link (es. www.rapid.sm oppure nome@azienda.it):', 'https://'));
      sel.removeAllRanges(); sel.addRange(r); area.focus();
      if (l) document.execCommand('createLink', false, l);
    } else if (cmd === 'elenco') document.execCommand('insertUnorderedList');
    else if (cmd === 'togli') document.execCommand('removeFormat'), document.execCommand('unlink');
    else document.execCommand(cmd);
    area.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  };
  ed.inserisciCampo = (nome, etichetta) => {
    let area = rimettiCursore();
    if (!area) {
      // nessun testo selezionato: lo metto nel primo blocco di testo
      const b = ed.design.blocchi.find((x) => x.tipo === 'testo');
      if (!b) return false;
      seleziona(b.id);
      area = root.querySelector(`.blk[data-id="${b.id}"] .scrivi`);
      area.focus();
      const r = document.createRange(); r.selectNodeContents(area); r.collapse(false);
      getSelection().removeAllRanges(); getSelection().addRange(r);
    }
    document.execCommand('insertHTML', false, V(nome, escapeHtml(etichetta)) + '&nbsp;');
    area.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  };
  // il saluto: nel testo si vede la formula scelta («Buongiorno [Referente],»); se manca lo rimette in cima al primo testo
  ed.impostaSaluto = (etichetta, { rimetti = false } = {}) => {
    let presente = false;
    for (const b of ed.design.blocchi) {
      if ((b.tipo !== 'testo' && b.tipo !== 'titolo') || !b.html.includes('data-var="Saluto"')) continue;
      const d = document.createElement('div'); d.innerHTML = b.html;
      d.querySelectorAll('span.var[data-var="Saluto"]').forEach((v) => { v.textContent = etichetta; });
      b.html = d.innerHTML; presente = true;
    }
    if (!presente && rimetti) {
      let b = ed.design.blocchi.find((x) => x.tipo === 'testo');
      if (!b) { b = nuovoBlocco('testo'); b.html = ''; const i = ed.design.blocchi.findIndex((x) => x.tipo === 'logo'); ed.design.blocchi.splice(i + 1, 0, b); }
      b.html = `<p>${V('Saluto', escapeHtml(etichetta))}</p>` + b.html;
    }
    ed.disegna();
    return !presente && rimetti;
  };
  ed.aggiorna = (id, props) => {
    Object.assign(ed.blocco(id), props);
    ed.disegna();
    ed.cambiato();
  };

  ed.disegna();
  return ed;
}
