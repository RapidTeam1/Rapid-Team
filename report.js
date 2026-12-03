// Rapid Team: report del giorno in Excel (.xlsx) e PDF, scritti direttamente nel browser.
// Nessuna libreria esterna: funzionano anche senza rete e non dipendono da siti di terzi.
"use strict";
window.RPT = (() => {
  const enc = new TextEncoder();
  const xe = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");

  /* ---------- zip (senza compressione: le foto JPEG sono già compresse) ---------- */
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = b => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  function zip(files) {
    const parti = [], cd = []; let off = 0;
    const u16 = v => [v & 255, (v >>> 8) & 255], u32 = v => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255];
    for (const f of files) {
      const nome = enc.encode(f.nome), dati = typeof f.dati === "string" ? enc.encode(f.dati) : f.dati, c = crc32(dati);
      const comune = [...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(c), ...u32(dati.length), ...u32(dati.length), ...u16(nome.length), ...u16(0)];
      const lh = new Uint8Array([...u32(0x04034b50), ...comune]);
      parti.push(lh, nome, dati);
      cd.push(new Uint8Array([...u32(0x02014b50), ...u16(20), ...comune, ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(off)]), nome);
      off += lh.length + nome.length + dati.length;
    }
    const cdl = cd.reduce((n, x) => n + x.length, 0);
    const fine = new Uint8Array([...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(files.length), ...u16(files.length), ...u32(cdl), ...u32(off), ...u16(0)]);
    return new Blob([...parti, ...cd, fine], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  }
  // dimensioni di un JPEG (marcatore SOF)
  function jpegDim(b) {
    let i = 2; while (i < b.length - 9) { if (b[i] !== 0xFF) { i++; continue; } const m = b[i + 1];
      if ((m >= 0xC0 && m <= 0xC3) || (m >= 0xC5 && m <= 0xC7) || (m >= 0xC9 && m <= 0xCB) || (m >= 0xCD && m <= 0xCF)) return { h: (b[i + 5] << 8) | b[i + 6], w: (b[i + 7] << 8) | b[i + 8] };
      i += 2 + ((b[i + 2] << 8) | b[i + 3]); }
    return { w: 4, h: 3 };
  }
  const col = n => { let s = ""; n++; while (n) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); } return s; };

  /* ---------- Excel ----------
     op = { foglio, colonne: [{ t, w }], righe: [{ v: [valori], foto: [Uint8Array JPEG] }], fotoDa: indice della prima colonna foto, fotoMax } */
  function xlsx(op) {
    const C = op.colonne, nF = op.fotoMax || 3, fd = op.fotoDa ?? C.length;
    const media = [], anc = [];
    let righe = `<row r="1" spans="1:${C.length}">` + C.map((c, i) => `<c r="${col(i)}1" t="inlineStr" s="1"><is><t>${xe(c.t)}</t></is></c>`).join("") + "</row>";
    op.righe.forEach((r, k) => { const n = k + 2, ha = (r.foto || []).length;
      righe += `<row r="${n}"${ha ? ' ht="100" customHeight="1"' : ""}>` + r.v.map((v, i) => v === "" || v == null ? "" : typeof v === "number" ? `<c r="${col(i)}${n}" s="3"><v>${v}</v></c>` : `<c r="${col(i)}${n}" t="inlineStr" s="2"><is><t xml:space="preserve">${xe(v)}</t></is></c>`).join("") + "</row>";
      (r.foto || []).slice(0, nF).forEach((b, j) => { media.push(b); const d = jpegDim(b), H = 128, W = Math.min(Math.round(H * d.w / d.h), 160);
        anc.push(`<xdr:oneCellAnchor><xdr:from><xdr:col>${fd + j}</xdr:col><xdr:colOff>19050</xdr:colOff><xdr:row>${n - 1}</xdr:row><xdr:rowOff>19050</xdr:rowOff></xdr:from><xdr:ext cx="${W * 9525}" cy="${H * 9525}"/><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="${media.length + 1}" name="Foto ${media.length}"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="rId${media.length}"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${W * 9525}" cy="${H * 9525}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor>`); }); });
    const ult = col(Math.max(0, fd - 1)), tot = op.righe.length + 1;
    const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><dimension ref="A1:${col(C.length - 1)}${tot}"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>${C.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.w}" customWidth="1"/>`).join("")}</cols><sheetData>${righe}</sheetData><autoFilter ref="A1:${ult}${tot}"/><pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/>${media.length ? '<drawing r:id="rId1"/>' : ""}</worksheet>`;
    const files = [
      { nome: "[Content_Types].xml", dati: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpeg" ContentType="image/jpeg"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${media.length ? '<Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>' : ""}</Types>` },
      { nome: "_rels/.rels", dati: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
      { nome: "xl/workbook.xml", dati: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${xe(String(op.foglio || "Visite").slice(0, 31))}" sheetId="1" r:id="rId1"/></sheets><definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">'${xe(String(op.foglio || "Visite").slice(0, 31))}'!$A$1:$${ult}$${tot}</definedName></definedNames></workbook>` },
      { nome: "xl/_rels/workbook.xml.rels", dati: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>` },
      { nome: "xl/styles.xml", dati: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0.00\ &quot;€&quot;"/></numFmts><fonts count="2"><font><sz val="10"/><name val="Arial"/></font><font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Arial"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF0C0C0D"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top/><bottom style="thin"><color rgb="FFE41519"/></bottom><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment vertical="top"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>` },
      { nome: "xl/worksheets/sheet1.xml", dati: sheet }
    ];
    if (media.length) {
      files.push({ nome: "xl/worksheets/_rels/sheet1.xml.rels", dati: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing1.xml"/></Relationships>` });
      files.push({ nome: "xl/drawings/drawing1.xml", dati: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">${anc.join("")}</xdr:wsDr>` });
      files.push({ nome: "xl/drawings/_rels/drawing1.xml.rels", dati: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${media.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/image${i + 1}.jpeg"/>`).join("")}</Relationships>` });
      media.forEach((b, i) => files.push({ nome: `xl/media/image${i + 1}.jpeg`, dati: b }));
    }
    return zip(files);
  }

  /* ---------- PDF (A4 verticale, Helvetica, foto JPEG) ---------- */
  const HW = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];
  const largh = (s, pt, b) => { let w = 0; for (const ch of s) { const c = ch.charCodeAt(0); w += c >= 32 && c <= 126 ? HW[c - 32] : 556; } return w * pt / 1000 * (b ? 1.07 : 1); };
  // testo in WinAnsi (il font standard del PDF): tolgo emoji e simboli che non ci sono, converto virgolette e trattini tipografici
  const lat1 = t => String(t ?? "").replace(/[‘’]/g, "'").replace(/[“”«»]/g, '"').replace(/[–—]/g, "-").replace(/…/g, "...").replace(/€/g, "EUR").replace(/[^\x09\x0A\x0D\x20-\xFF]/g, "");
  const pdfStr = s => "(" + lat1(s).replace(/[\\()]/g, m => "\\" + m).replace(/\r?\n/g, " ") + ")";
  function aCapo(t, pt, max, b) {
    const out = [];
    for (const par of lat1(t).split(/\r?\n/)) { let riga = "";
      for (const w of par.split(/\s+/).filter(Boolean)) { const p = riga ? riga + " " + w : w;
        if (largh(p, pt, b) <= max) riga = p; else { if (riga) out.push(riga); let x = w; while (largh(x, pt, b) > max) { let k = x.length; while (k > 1 && largh(x.slice(0, k), pt, b) > max) k--; out.push(x.slice(0, k)); x = x.slice(k); } riga = x; } }
      out.push(riga); }
    return out;
  }
  /* documento: pagine composte con comandi semplici; d.immagine() registra un JPEG una sola volta */
  function documento() {
    const img = [], pagine = []; let cur = null;
    const d = {
      W: 595.28, H: 841.89,
      pagina() { cur = { ops: [], img: new Set() }; pagine.push(cur); return d; },
      immagine(bytes) { const k = img.findIndex(x => x.bytes === bytes); if (k >= 0) return k; const dm = jpegDim(bytes); img.push({ bytes, w: dm.w, h: dm.h }); return img.length - 1; },
      dim: k => img[k],
      colore(r, g, b, fill) { cur.ops.push(`${(r / 255).toFixed(3)} ${(g / 255).toFixed(3)} ${(b / 255).toFixed(3)} ${fill === false ? "RG" : "rg"}`); return d; },
      rett(x, y, w, h) { cur.ops.push(`${x.toFixed(2)} ${(d.H - y - h).toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f`); return d; },
      testo(x, y, s, pt, b, dx) { const tx = dx === "r" ? x - largh(lat1(s), pt, b) : x; cur.ops.push(`BT /${b ? "F2" : "F1"} ${pt} Tf ${tx.toFixed(2)} ${(d.H - y).toFixed(2)} Td ${pdfStr(s)} Tj ET`); return d; },
      foto(k, x, y, w, h) { cur.img.add(k); cur.ops.push(`q ${w.toFixed(2)} 0 0 ${h.toFixed(2)} ${x.toFixed(2)} ${(d.H - y - h).toFixed(2)} cm /Im${k} Do Q`); return d; },
      blob() {
        const ogg = [], add = s => { ogg.push(s); return ogg.length; };
        // 1 catalogo, 2 pagine, 3-4 font: numerati prima, scritti in ordine
        const parti = []; const objs = [];
        const nCat = 1, nPag = 2, nF1 = 3, nF2 = 4; let n = 4;
        const nImg = img.map(() => ++n), nPg = pagine.map(() => { const a = ++n, b = ++n; return [a, b]; });
        objs[nCat] = enc.encode(`<< /Type /Catalog /Pages ${nPag} 0 R >>`);
        objs[nPag] = enc.encode(`<< /Type /Pages /Kids [${nPg.map(p => p[0] + " 0 R").join(" ")}] /Count ${pagine.length} >>`);
        objs[nF1] = enc.encode("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
        objs[nF2] = enc.encode("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
        img.forEach((m, i) => { const h = enc.encode(`<< /Type /XObject /Subtype /Image /Width ${m.w} /Height ${m.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${m.bytes.length} >>\nstream\n`);
          objs[nImg[i]] = [h, m.bytes, enc.encode("\nendstream")]; });
        pagine.forEach((p, i) => { const [np, nc] = nPg[i];
          const res = `<< /Font << /F1 ${nF1} 0 R /F2 ${nF2} 0 R >>${p.img.size ? " /XObject << " + [...p.img].map(k => `/Im${k} ${nImg[k]} 0 R`).join(" ") + " >>" : ""} >>`;
          objs[np] = enc.encode(`<< /Type /Page /Parent ${nPag} 0 R /MediaBox [0 0 ${d.W} ${d.H}] /Resources ${res} /Contents ${nc} 0 R >>`);
          const s = latBytes(p.ops.join("\n")); objs[nc] = [enc.encode(`<< /Length ${s.length} >>\nstream\n`), s, enc.encode("\nendstream")]; });
        const head = enc.encode("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n"); parti.push(head); let off = head.length; const xref = [];
        for (let k = 1; k <= n; k++) { xref[k] = off; const a = enc.encode(k + " 0 obj\n"), z = enc.encode("\nendobj\n"), body = Array.isArray(objs[k]) ? objs[k] : [objs[k]];
          parti.push(a, ...body, z); off += a.length + body.reduce((s, x) => s + x.length, 0) + z.length; }
        const x = "xref\n0 " + (n + 1) + "\n0000000000 65535 f \n" + xref.slice(1).map(o => String(o).padStart(10, "0") + " 00000 n \n").join("") + `trailer\n<< /Size ${n + 1} /Root ${nCat} 0 R >>\nstartxref\n${off}\n%%EOF`;
        parti.push(enc.encode(x));
        return new Blob(parti, { type: "application/pdf" });
      }
    };
    return d;
  }
  // il contenuto delle pagine è in WinAnsi: un byte per carattere (Latin-1)
  const latBytes = s => { const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); b[i] = c < 256 ? c : 63; } return b; };

  // immagine (es. logo PNG) → JPEG su fondo pieno, per il PDF
  async function aJpeg(src, fondo, alt) {
    return new Promise(res => { const im = new Image(); im.onload = () => { const h = alt || im.naturalHeight, w = Math.round(im.naturalWidth * h / im.naturalHeight);
        const c = document.createElement("canvas"); c.width = w; c.height = h; const g = c.getContext("2d"); g.fillStyle = fondo || "#fff"; g.fillRect(0, 0, w, h); g.drawImage(im, 0, 0, w, h);
        c.toBlob(async b => res(b ? new Uint8Array(await b.arrayBuffer()) : null), "image/jpeg", .92); };
      im.onerror = () => res(null); im.src = src; });
  }

  // salva il file: condivisione (telefono) oppure download
  async function salva(blob, nome) {
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = nome; a.rel = "noopener";
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }
  return { xlsx, documento, aCapo, largh, lat1, aJpeg, salva, jpegDim };
})();
