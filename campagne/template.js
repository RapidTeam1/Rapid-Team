// Motore dei segnaposto.
//   {{Campo}}               -> valore del contatto (vuoto se manca)
//   {{Campo|alternativa}}   -> valore, oppure "alternativa" se il campo è vuoto
//   {{Saluto}}              -> la riga di saluto: il modello del saluto se tutti i suoi campi sono pieni,
//                              altrimenti il saluto alternativo (es. "Buongiorno,")
// I nomi dei campi non distinguono maiuscole e minuscole; spazi e trattini contano come "_".

const TOKEN_RE = /\{\{\s*([^{}|]+?)\s*(?:\|([^{}]*))?\}\}/g;
export const GREETING_VAR = 'saluto';

export function normKey(name) {
  return String(name ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[\s\-.]+/g, '_');
}

export function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** Elenca i nomi delle variabili usate in un testo. */
export function variablesIn(text) {
  const out = new Set();
  for (const m of String(text ?? '').matchAll(TOKEN_RE)) out.add(normKey(m[1]));
  return [...out];
}

/**
 * Sostituisce i segnaposto.
 * @param {string} text
 * @param {Record<string,string>} vars  chiavi già normalizzate con normKey
 * @param {{html?: boolean, greeting?: {template: string, fallback: string}}} opts
 * @returns {{ text: string, missing: string[], unknown: string[] }}
 */
export function render(text, vars, opts = {}) {
  const missing = new Set();
  const unknown = new Set();
  const esc = opts.html ? escapeHtml : (s) => s;

  const out = String(text ?? '').replace(TOKEN_RE, (_, rawName, fallback) => {
    const key = normKey(rawName);

    if (key === GREETING_VAR && opts.greeting && !(GREETING_VAR in vars)) {
      return esc(renderGreeting(opts.greeting, vars));
    }
    if (!(key in vars)) {
      unknown.add(rawName.trim());
      return fallback !== undefined ? esc(fallback) : '';
    }
    const value = String(vars[key] ?? '').trim();
    if (value) return esc(value);
    if (fallback !== undefined) return esc(fallback);
    missing.add(rawName.trim());
    return '';
  });

  return { text: out, missing: [...missing], unknown: [...unknown] };
}

/** Il saluto completo se ogni campo citato è pieno, altrimenti l'alternativa. */
export function renderGreeting(greeting, vars) {
  const names = variablesIn(greeting.template);
  const allFilled = names.every((k) => k in vars && String(vars[k] ?? '').trim() !== '');
  if (!allFilled) return greeting.fallback ?? '';
  return greeting.template.replace(TOKEN_RE, (_, rawName) => String(vars[normKey(rawName)] ?? '').trim());
}

/** Testo semplice in HTML minimale (per l'anteprima di un messaggio non HTML). */
export function plainToHtml(text) {
  return escapeHtml(text).replace(/\n/g, '<br>');
}
