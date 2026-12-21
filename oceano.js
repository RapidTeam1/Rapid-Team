/* Rapid Team: l'oceano. Lo calcola la scheda grafica (WebGL), un solo disegno per tutta la pagina.
   - OCEANO.sfondo(): acqua viva dietro a tutte le pagine. Scorrendo si «scende sott'acqua»: l'acqua si fa più profonda e i riflessi di luce si spengono.
     Il dito o il mouse lasciano un'increspatura. Fuori dalla vista o con la scheda nascosta si ferma.
   - OCEANO.numero(host, n, anima): un numero grande fatto d'acqua (le cifre sono finestre sull'oceano). Un solo disegno riusato.
   Con «Riduci movimento» resta un'immagine ferma. Senza WebGL non cambia niente: restano i colori normali e i numeri normali. */
(function () {
  "use strict";
  const RID = matchMedia("(prefers-reduced-motion: reduce)");
  const TEL = matchMedia("(max-width: 700px)").matches;
  const scuro = () => { const t = document.documentElement.dataset.theme; return t ? t === "dark" : matchMedia("(prefers-color-scheme: dark)").matches; };
  const rgb = c => { const x = document.createElement("i"); x.style.color = c; document.body.appendChild(x); const v = (getComputedStyle(x).color.match(/[\d.]+/g) || [0, 0, 0]).slice(0, 3).map(n => +n / 255); x.remove(); return v; };

  // parti comuni dello shader: rumore, flusso e riflessi di luce (caustiche)
  const COMUNE = `precision mediump float;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1.,0.)),f.x),mix(h(i+vec2(0.,1.)),h(i+vec2(1.,1.)),f.x),f.y);}
float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<5;i++){v+=a*n(p);p=p*2.03+vec2(1.7,9.2);a*=.5;}return v;}
float luce(vec2 p,float t){p=mod(p*6.2832,6.2832)-250.;vec2 i=p;float c=1.;for(int k=0;k<4;k++){float tt=t*(1.-3.5/float(k+1));
 i=p+vec2(cos(tt-i.x)+sin(tt+i.y),sin(tt-i.y)+cos(tt+i.x));
 c+=1./length(vec2(p.x/(sin(i.x+tt)/.005),p.y/(cos(i.y+tt)/.005)));}
 c/=4.;c=1.17-pow(c,1.4);return clamp(pow(abs(c),8.),0.,1.);}
vec3 acqua(vec2 p,float t,vec3 c1,vec3 c2,float prof,float rip,out float w,out float lc){
 vec2 q=vec2(fbm(p*1.3+vec2(t*.04,0.)),fbm(p*1.3+vec2(0.,t*.03)+5.2));
 w=fbm(p*2.+q*2.+vec2(t*.06,-t*.02)+rip*.4);
 lc=luce(p*.55+q*.25+rip*.08,t*.42)*(1.-prof*.85);
 vec3 col=mix(c2,c1,smoothstep(.18,.92,w));
 return col;}
`;
  const VS = "attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}";

  function programma(gl, fs) {
    const sh = (tp, src) => { const o = gl.createShader(tp); gl.shaderSource(o, src); gl.compileShader(o); return gl.getShaderParameter(o, gl.COMPILE_STATUS) ? o : null; };
    const v = sh(gl.VERTEX_SHADER, VS), f = sh(gl.FRAGMENT_SHADER, fs); if (!v || !f) return null;
    const pr = gl.createProgram(); gl.attachShader(pr, v); gl.attachShader(pr, f); gl.linkProgram(pr); if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return null;
    gl.useProgram(pr);
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const la = gl.getAttribLocation(pr, "a"); gl.enableVertexAttribArray(la); gl.vertexAttribPointer(la, 2, gl.FLOAT, false, 0, 0);
    return n => gl.getUniformLocation(pr, n);
  }

  // ---------- 1. lo sfondo di tutte le pagine ----------
  function sfondo() {
    // v114: niente più acqua animata dietro le pagine: sfondo fermo e pannelli a vetro (stile in index.html / giro.html, classe «vetro»)
    document.documentElement.classList.add("oceano", "vetro"); return;
    if (document.getElementById("oceano")) return;
    const cv = document.createElement("canvas"); cv.id = "oceano"; cv.setAttribute("aria-hidden", "true");
    const gl = cv.getContext("webgl", { antialias: false, alpha: false, powerPreference: "low-power" }); if (!gl) return;
    const U = programma(gl, COMUNE + `uniform vec2 r;uniform float t,prof,sc;uniform vec3 m,bg,c1,c2,lc1;uniform float forza;
void main(){vec2 uv=gl_FragCoord.xy/r;float asp=r.x/r.y;vec2 p=vec2(uv.x*asp,uv.y+sc);
 vec2 mm=vec2(m.x*asp,m.y+sc);float d=length(p-mm);float rip=m.z*sin(d*30.-t*6.)*exp(-d*4.);
 float w,lc;vec3 col=acqua(p,t,c1,c2,prof,rip,w,lc);
 col=mix(col,c2*.55,prof*.55);
 float alto=smoothstep(.0,1.,uv.y);
 col+=lc*lc1*(.35+.65*alto);
 col+=rip*.22*lc1;
 float a=forza*(.55+.45*alto)*(.55+.45*w);
 gl_FragColor=vec4(mix(bg,col,a),1.);}`);
    if (!U) return;
    const ur = U("r"), ut = U("t"), up = U("prof"), us = U("sc"), um = U("m"), ubg = U("bg"), uc1 = U("c1"), uc2 = U("c2"), ul = U("lc1"), uf = U("forza");
    const colori = () => {
      const cs = getComputedStyle(document.documentElement);
      gl.uniform3fv(ubg, rgb(cs.getPropertyValue("--pag").trim() || cs.getPropertyValue("--bg").trim() || "#f2f3f5"));
      if (scuro()) { gl.uniform3fv(uc1, [.10, .36, .86]); gl.uniform3fv(uc2, [.02, .06, .18]); gl.uniform3fv(ul, [.35, .62, 1.0]); gl.uniform1f(uf, .9); }
      else { gl.uniform3fv(uc1, [.52, .76, 1.0]); gl.uniform3fv(uc2, [.10, .36, .88]); gl.uniform3fv(ul, [.9, .97, 1.0]); gl.uniform1f(uf, .8); }
    };
    document.body.prepend(cv);
    let W = 0, H = 0;
    const misura = () => { const q = Math.min(devicePixelRatio || 1, 2) * (TEL ? .34 : .4), w = Math.max(1, Math.round(innerWidth * q)), h = Math.max(1, Math.round(innerHeight * q));
      if (w !== W || h !== H) { W = cv.width = w; H = cv.height = h; gl.viewport(0, 0, w, h); gl.uniform2f(ur, w, h); } };
    // dove si scende: 0 in cima alla pagina, 1 in fondo
    let prof = 0, profT = 0, sc = 0, scT = 0;
    const scorri = () => { const max = Math.max(1, document.documentElement.scrollHeight - innerHeight); profT = Math.min(1, scrollY / max); scT = scrollY / innerHeight * .22; avvia(); };
    addEventListener("scroll", scorri, { passive: true });
    let mx = .5, my = .6, mz = 0, mzT = 0;
    const muovi = (x, y) => { mx = x / innerWidth; my = 1 - y / innerHeight; mzT = Math.max(mzT, .55); avvia(); };
    addEventListener("pointermove", e => muovi(e.clientX, e.clientY), { passive: true });
    addEventListener("pointerdown", e => { muovi(e.clientX, e.clientY); mz = 1.3; }, { passive: true });
    let id = 0, t0 = performance.now(), ult = 0;
    const disegna = now => {
      id = 0; if (document.hidden) return;
      if (TEL && now - ult < 32) { id = requestAnimationFrame(disegna); return; } ult = now;
      misura();
      prof += (profT - prof) * .06; sc += (scT - sc) * .08; mz += (mzT - mz) * .05; mzT *= .97;
      gl.uniform1f(ut, RID.matches ? 14 : (now - t0) / 1000); gl.uniform1f(up, prof); gl.uniform1f(us, sc); gl.uniform3f(um, mx, my, RID.matches ? 0 : mz);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (!RID.matches) id = requestAnimationFrame(disegna);
    };
    function avvia() { if (!id) id = requestAnimationFrame(disegna); }
    document.addEventListener("visibilitychange", () => { if (!document.hidden) avvia(); });
    addEventListener("resize", avvia);
    const cambia = () => { colori(); avvia(); };
    new MutationObserver(cambia).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    matchMedia("(prefers-color-scheme: dark)").addEventListener("change", cambia);
    RID.addEventListener && RID.addEventListener("change", avvia);
    colori(); misura(); scorri();
    document.documentElement.classList.add("oceano");
    requestAnimationFrame(() => cv.classList.add("su"));
    avvia();
  }

  // ---------- 2. il numero fatto d'acqua ----------
  let NUM = null;
  function motoreNumero() {
    if (NUM !== null) return NUM;
    NUM = false;
    const cv = document.createElement("canvas"); cv.className = "oc-num"; cv.setAttribute("aria-hidden", "true");
    const gl = cv.getContext("webgl", { antialias: false, alpha: true, premultipliedAlpha: true, powerPreference: "low-power" }); if (!gl) return NUM;
    const U = programma(gl, COMUNE + `uniform vec2 r;uniform float t;uniform vec3 m,c1,c2,lc1;uniform sampler2D tx;
void main(){vec2 uv=gl_FragCoord.xy/r;vec2 st=vec2(uv.x,1.-uv.y);float k=texture2D(tx,st).a;if(k<.003){gl_FragColor=vec4(0.);return;}
 float asp=r.x/r.y;vec2 p=vec2(uv.x*asp,uv.y)*1.25;vec2 mm=vec2(m.x*asp,m.y)*1.25;float d=length(p-mm);float rip=m.z*sin(d*26.-t*7.)*exp(-d*3.);
 float w,lc;vec3 col=acqua(p+vec2(0.,t*.015),t,c1,c2,0.,rip,w,lc);
 float sopra=texture2D(tx,st+vec2(0.,-.035)).a;float bordo=clamp(k-sopra,0.,1.);
 col=mix(col,c2*.7,(1.-uv.y)*.45);
 col+=lc*lc1*.55+rip*.3*lc1+bordo*.4*lc1;
 gl_FragColor=vec4(col*k,k);}`);
    if (!U) return NUM;
    const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    const testo = document.createElement("canvas"), ctx = testo.getContext("2d");
    NUM = { cv, gl, U, tex, testo, ctx, host: null, n: 0, da: 0, t0: 0, dur: 1600, id: 0, start: performance.now(), mx: .5, my: .5, mz: 0, mzT: 0, ult: 0, vis: true, W: 0, H: 0, fs: 100, font: "", scritto: "" };
    const ur = U("r"), ut = U("t"), um = U("m"), uc1 = U("c1"), uc2 = U("c2"), ul = U("lc1");
    NUM.colori = () => {
      if (scuro()) { gl.uniform3fv(uc1, [.30, .62, 1.0]); gl.uniform3fv(uc2, [.05, .20, .62]); gl.uniform3fv(ul, [.55, .80, 1.0]); }
      else { gl.uniform3fv(uc1, [.22, .55, 1.0]); gl.uniform3fv(uc2, [.02, .16, .55]); gl.uniform3fv(ul, [.80, .93, 1.0]); }
    };
    NUM.misura = () => {
      const h = NUM.host; if (!h) return;
      const cs = getComputedStyle(h), q = Math.min(devicePixelRatio || 1, 2), fs = parseFloat(cs.fontSize) || 100;
      const w = Math.max(1, Math.round(h.clientWidth * q)), hh = Math.max(1, Math.round(fs * 1.02 * q));
      NUM.fs = fs * q; NUM.font = `${cs.fontWeight || 800} ${NUM.fs}px ${cs.fontFamily}`;
      if (w !== NUM.W || hh !== NUM.H) { NUM.W = cv.width = testo.width = w; NUM.H = cv.height = testo.height = hh; gl.viewport(0, 0, w, hh); gl.uniform2f(ur, w, hh); NUM.scritto = ""; }
    };
    NUM.scrivi = v => {
      const s = Math.round(v).toLocaleString("it-IT"); if (s === NUM.scritto) return; NUM.scritto = s;
      ctx.clearRect(0, 0, NUM.W, NUM.H); ctx.font = NUM.font; ctx.fillStyle = "#000"; ctx.textBaseline = "alphabetic";
      try { ctx.letterSpacing = (-0.045 * NUM.fs) + "px"; } catch (e) {}
      ctx.fillText(s, 0, NUM.H * .86);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.ALPHA, gl.ALPHA, gl.UNSIGNED_BYTE, testo);
    };
    const eased = x => x >= 1 ? 1 : 1 - Math.pow(2, -10 * x);
    const disegna = now => {
      NUM.id = 0; if (!NUM.host || !NUM.host.isConnected || document.hidden || !NUM.vis) return;
      if (TEL && now - NUM.ult < 32) { NUM.id = requestAnimationFrame(disegna); return; } NUM.ult = now;
      NUM.misura();
      const x = NUM.t0 ? Math.min(1, (now - NUM.t0) / NUM.dur) : 1;
      NUM.scrivi(NUM.da + (NUM.n - NUM.da) * eased(x));
      NUM.mz += (NUM.mzT - NUM.mz) * .06; NUM.mzT *= .96;
      gl.uniform1f(ut, RID.matches ? 9 : (now - NUM.start) / 1000); gl.uniform3f(um, NUM.mx, NUM.my, RID.matches ? 0 : NUM.mz);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (!RID.matches || x < 1) NUM.id = requestAnimationFrame(disegna);
    };
    NUM.avvia = () => { if (!NUM.id) NUM.id = requestAnimationFrame(disegna); };
    const muovi = (e, forte) => { const h = NUM.host; if (!h) return; const r = cv.getBoundingClientRect(); NUM.mx = (e.clientX - r.left) / r.width; NUM.my = 1 - (e.clientY - r.top) / r.height; NUM.mzT = forte ? 1.2 : .7; if (forte) NUM.mz = 1.2; NUM.avvia(); };
    NUM.io = window.IntersectionObserver ? new IntersectionObserver(es => { NUM.vis = es[0].isIntersecting; if (NUM.vis) { if (NUM.attesa) { NUM.attesa = false; NUM.t0 = performance.now(); } NUM.avvia(); } }) : null;
    NUM.muovi = muovi;
    document.addEventListener("visibilitychange", () => { if (!document.hidden) NUM.avvia(); });
    addEventListener("resize", () => NUM.avvia());
    const cambia = () => { NUM.colori(); NUM.avvia(); };
    new MutationObserver(cambia).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    matchMedia("(prefers-color-scheme: dark)").addEventListener("change", cambia);
    NUM.colori();
    return NUM;
  }
  // host: elemento con il numero normale dentro (resta per chi legge con lo screen reader e se manca WebGL)
  function numero(host, n, anima) {
    const N = motoreNumero(); if (!N || !host) return false;
    if (N.host && N.host !== host) { if (N.io) N.io.unobserve(N.host); N.host.removeEventListener("pointermove", N.pm); N.host.removeEventListener("pointerdown", N.pd); }
    N.host = host; N.n = +n || 0; N.scritto = ""; N.W = N.H = 0;
    host.classList.add("oc-ok"); host.appendChild(N.cv);
    N.pm = e => N.muovi(e, false); N.pd = e => N.muovi(e, true);
    host.addEventListener("pointermove", N.pm, { passive: true }); host.addEventListener("pointerdown", N.pd, { passive: true });
    if (anima && !RID.matches) { N.da = 0; N.t0 = 0; N.attesa = true; } else { N.da = N.n; N.t0 = 0; N.attesa = false; }
    if (N.io) N.io.observe(host); else { N.attesa = false; N.t0 = performance.now(); }
    N.avvia();
    return true;
  }

  window.OCEANO = { sfondo, numero };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", sfondo); else sfondo();
})();
