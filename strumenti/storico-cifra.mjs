// Prepara dati/storico-allagamenti.json (v132): UNA busta cifrata che possono aprire solo gli utenti di dati/utenti.json (stesso formato di RT.chiude).
// Uso: node strumenti/storico-cifra.mjs <dati in chiaro.json> "<data dei dati>" [utenti.json] [uscita.json]
// Il file in chiaro resta FUORI dal repository (pubblico): Città Clima non ha una licenza di riutilizzo.
import { readFileSync, writeFileSync } from "node:fs";
const [, , chiaro, al, fu = "dati/utenti.json", out = "dati/storico-allagamenti.json"] = process.argv;
if (!chiaro || !al) { console.error("Uso: node strumenti/storico-cifra.mjs <dati.json> \"23 dicembre 2026\""); process.exit(1); }
const D = JSON.parse(readFileSync(chiaro, "utf8")), U = JSON.parse(readFileSync(fu, "utf8")), S = crypto.subtle, b = x => Buffer.from(x).toString("base64");
const obj = { id: "storico", al, P: D.P, V: D.V, C: D.C };
const k = await S.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt"]), raw = await S.exportKey("raw", k), iv = crypto.getRandomValues(new Uint8Array(12)), wraps = {};
for (const u of U) wraps[u.nome] = b(await S.encrypt({ name: "RSA-OAEP" }, await S.importKey("spki", Buffer.from(u.pub, "base64"), { name: "RSA-OAEP", hash: "SHA-256" }, false, ["encrypt"]), raw));
const ct = b(await S.encrypt({ name: "AES-GCM", iv }, k, new TextEncoder().encode(JSON.stringify(obj))));
writeFileSync(out, JSON.stringify([{ id: "storico", wraps, iv: b(iv), ct }], null, 1));
console.log("eventi", D.V.length, "destinatari", Object.keys(wraps).join(", "), "KB", Math.round(ct.length / 1024));
