/* Rapid Team: Dove andare e quando (v132, #dove). Storico degli allagamenti in Italia dal 2022 e mese consigliato per ogni zona.
   Dati: dati/storico-allagamenti.json, UNA busta cifrata per tutto il team (la prepara strumenti/storico-cifra.mjs; formato: P province per regione,
   V eventi [regione, provincia, data, tipo, comune, fonte, titolo, L = Città Clima / N = notizie nostre], C comuni per provincia).
   ATTENZIONE: i dati di Città Clima (Legambiente) non hanno una licenza di riutilizzo: nel repository pubblico solo cifrati, mai in chiaro.
   La pagina sta in uno shadow DOM: i suoi stili non toccano il resto dell'app e viceversa. */
(() => {
"use strict";
let DATI = null, PRONTO = null, ROOT = null, VISTA = null;
const CSS_DOVE = `
:host{--gl:rgba(255,255,255,.58);--gl-f:rgba(255,255,255,.72);--gl-b:rgba(255,255,255,.78);--gl-o:0 10px 34px rgba(30,45,90,.10),inset 0 1px 0 rgba(255,255,255,.9);--pop:rgba(255,255,255,.95);--ink:#1d1d1f;--mut:#515154;--line:rgba(60,60,67,.12);--hov:rgba(255,255,255,.55);--rs:#b80f1f;--bl:#0058b8;--on:#fff;color-scheme:light;display:block;color:var(--ink);font:15px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;-webkit-font-smoothing:antialiased}
:host([data-scuro]){--gl:rgba(30,32,42,.55);--gl-f:rgba(36,38,48,.72);--gl-b:rgba(255,255,255,.09);--gl-o:0 10px 34px rgba(0,0,0,.45),inset 0 1px 0 rgba(255,255,255,.07);--pop:rgba(34,36,48,.98);--ink:#f5f5f7;--mut:#a9a9b0;--line:rgba(255,255,255,.10);--hov:rgba(255,255,255,.06);--rs:#ff7a85;--bl:#7db8ff;--on:rgba(255,255,255,.20);color-scheme:dark}
*{box-sizing:border-box}[hidden]{display:none!important}
main{max-width:940px;margin:auto;padding:20px 16px 40px}
.gl{background:var(--gl);-webkit-backdrop-filter:blur(30px) saturate(180%);backdrop-filter:blur(30px) saturate(180%);border:1px solid var(--gl-b);box-shadow:var(--gl-o);border-radius:18px}
button{all:unset;box-sizing:border-box;cursor:pointer}button:focus-visible,summary:focus-visible{outline:2px solid var(--bl);outline-offset:-2px;border-radius:10px}
.hd{display:flex;margin-bottom:12px}
.tb{display:inline-flex;padding:3px;border-radius:12px}.tb button{padding:6px 16px;font-size:14px;font-weight:500;text-align:center;border-radius:9px}.tb [aria-pressed=true]{background:var(--on);box-shadow:0 1px 4px #0002;font-weight:600}
.ce{position:relative;z-index:5;margin-bottom:12px}.ce>svg{position:absolute;left:16px;top:15px;color:var(--mut);pointer-events:none;z-index:1}
#q{font:inherit;font-size:16px;color:var(--ink);width:100%;height:48px;padding:0 44px;border-radius:16px;background:var(--gl-f);outline:0;-webkit-appearance:none;appearance:none}#q::placeholder{color:var(--mut)}#q:focus{border-color:var(--bl)}#q::-webkit-search-cancel-button{display:none}
#x{position:absolute;right:8px;top:8px;width:32px;height:32px;display:grid;place-items:center;color:var(--mut)}
#lr{position:absolute;left:0;right:0;top:54px;margin:0;padding:6px;list-style:none;background:var(--pop);max-height:380px;overflow:auto}#lr li{display:flex;justify-content:space-between;gap:14px;padding:10px 12px;border-radius:11px;cursor:pointer}#lr li[aria-selected=true]{background:var(--line)}#lr small{color:var(--mut);font-size:13px;text-align:right}#lr .no{cursor:default;color:var(--mut)}
.me{display:grid;grid-template-columns:repeat(12,1fr);gap:2px;padding:5px}.me button{padding:8px 0;font-size:14px;color:var(--mut);text-align:center;border-radius:12px}.me button:hover{background:var(--hov)}.me [aria-pressed=true]{background:#d4141f!important;color:#fff;font-weight:600}
h2{font-size:15px;font-weight:600;margin:22px 0 8px 6px}h2 small{font-weight:400;font-size:13px;color:var(--mut);margin-left:4px}.v{margin:0 0 10px 6px;color:var(--mut)}
.li{overflow:hidden;margin-bottom:12px}.li>*+*{border-top:1px solid var(--line)}
summary{list-style:none;cursor:pointer}summary::-webkit-details-marker{display:none}
.li>details>summary{display:grid;grid-template-columns:176px minmax(0,1fr) auto 10px;gap:0 14px;align-items:center;padding:11px 18px;min-height:46px}.li>details>summary:hover{background:var(--hov)}
.li>details>summary::after{content:"";width:7px;height:7px;border:solid var(--mut);border-width:0 1.5px 1.5px 0;transform:rotate(45deg);margin-top:-4px}.li>details[open]>summary::after{transform:rotate(225deg);margin-top:3px}
summary b{font-weight:600}summary small{font-size:13px;color:var(--mut)}summary i{font-style:normal;color:var(--rs)}
.de{padding:0 18px 12px 208px}.g{padding:5px 0 8px}.g b{display:block;font-size:14px;color:var(--rs);font-weight:600}.g small{display:block;font-size:13px;color:var(--mut)}
.pv{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0 4px}.pv button{padding:5px 11px;border-radius:99px;background:var(--gl-f);border:1px solid var(--gl-b);font-size:14px}.pv button:hover{background:var(--on)}.pv small{display:inline;margin-left:5px;color:var(--mut)}
.solo>summary{grid-template-columns:minmax(0,1fr) 10px!important}.solo .de{padding-left:18px;columns:2;column-gap:28px;font-size:14px}.solo p{margin:3px 0}
.in{display:inline-flex;align-items:center;gap:6px;padding:7px 14px 7px 10px;border-radius:12px;font-size:14px;font-weight:500;margin-bottom:12px}
.te{padding:18px 20px;margin-bottom:12px}.te h2{font-size:24px;letter-spacing:-.02em;margin:0;line-height:1.2}.te>p{margin:2px 0 0;color:var(--mut)}.nu{display:flex;flex-wrap:wrap;gap:10px 34px;margin-top:14px}.nu div{font-size:13px;color:var(--mut)}.nu b{display:block;font-size:19px;color:var(--ink);font-weight:600;letter-spacing:-.01em}.nu .r{color:var(--rs)}
.an>summary{grid-template-columns:minmax(0,1fr) auto 10px!important}.ev{display:grid;grid-template-columns:66px minmax(0,1fr);gap:14px;padding:9px 18px;border-top:1px solid var(--line)}.ev time{color:var(--mut);font-size:14px}.ev p{margin:0}.ev p+p{margin-top:5px}.ev small{font-size:13px;color:var(--mut)}
.n{font-size:13px;color:var(--mut);margin:16px 6px 0}
@media(max-width:640px){main{padding:14px 12px 30px}.tb{display:flex;width:100%}.tb button{flex:1;padding:8px 4px}.me{grid-template-columns:repeat(6,1fr)}.me button{padding:10px 0}
.li>details>summary{grid-template-columns:minmax(0,1fr) auto 10px;padding:11px 14px;gap:1px 12px}.r1>summary span,.r1>summary small{grid-column:1/3}.r1>summary span{grid-row:2}.r1>summary small{grid-row:3}.r1>summary::after{grid-column:3;grid-row:1}.el>summary i{grid-column:1/3;grid-row:2;font-size:14px}.el>summary small{grid-row:1;grid-column:2}.el>summary i small{grid-row:auto}.de{padding:0 14px 12px}.solo .de{columns:1;padding-left:14px}.ev{grid-template-columns:52px minmax(0,1fr);gap:10px;padding:9px 14px}.te{padding:16px}
.li,.te,.me{-webkit-backdrop-filter:none;backdrop-filter:none}}
@media(prefers-reduced-transparency:reduce){.gl{-webkit-backdrop-filter:none;backdrop-filter:none;background:var(--pop)}}`;
const FRECCIA = '<svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M8 2L4 6l4 4"/></svg>';
const HTML_DOVE = `<main>
<div class="hd"><div class="tb gl"><button id="tm" aria-pressed="true">Per mese</button><button id="tr" aria-pressed="false">Per regione</button></div></div>
<div class="ce"><svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="7.5" cy="7.5" r="5.5"/><path d="M12 12l4 4"/></svg><input id="q" class="gl" type="search" placeholder="Cerca una città, una provincia o una regione" autocomplete="off" role="combobox" aria-label="Cerca una città, una provincia o una regione" aria-expanded="false" aria-controls="lr"><button id="x" aria-label="Cancella la ricerca" hidden><svg width="12" height="12" viewBox="0 0 12 12" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M2 2l8 8M10 2l-8 8"/></svg></button><ul id="lr" class="gl" role="listbox" hidden></ul></div>
<div class="me gl" id="me"></div><div id="ri" aria-live="polite"></div>
<p class="n" id="nota"></p></main>`;
const ML = ["gennaio","febbraio","marzo","aprile","maggio","giugno","luglio","agosto","settembre","ottobre","novembre","dicembre"];

// apre la busta cifrata (una volta per pagina); senza rete vale la copia già salvata sul dispositivo
function caricaDati(CTX){
  if (DATI) return Promise.resolve(DATI);
  if (!PRONTO) PRONTO = (async () => {
    const L = await RT.daSito(RT.STORICO), b = Array.isArray(L) ? L[0] : null;
    if (!b) throw new Error("Storico non raggiungibile: controlla la rete e riprova.");
    const d = await RT.apre(b, CTX.pk, CTX.nome);
    if (!d) throw new Error("Il tuo account non ha ancora la chiave dello storico: chiedi a un amministratore.");
    return DATI = d; })().catch(e => { PRONTO = null; throw e; });
  return PRONTO;
}
function tema(h){
  const f = () => { const t = document.documentElement.dataset.theme; h.toggleAttribute("data-scuro", t ? t === "dark" : matchMedia("(prefers-color-scheme:dark)").matches); };
  f(); new MutationObserver(f).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  matchMedia("(prefers-color-scheme:dark)").addEventListener("change", f);
}
window.dove = async function(CTX){
  const box = document.getElementById("dove-body");
  if (ROOT) { VISTA("m"); return; }
  box.innerHTML = '<p class="hvuoto">Apro lo storico degli allagamenti…</p>';
  let D; try { D = await caricaDati(CTX); } catch (e) {
    box.innerHTML = `<p class="hvuoto">${RT.esc(e.message || "Storico non disponibile.")}</p><button type="button" class="ghost">Riprova</button>`;
    box.querySelector("button").onclick = () => window.dove(CTX); return; }
  if (ROOT) return;
  box.innerHTML = ""; const h = document.createElement("div"); box.appendChild(h); tema(h);
  ROOT = h.attachShadow({ mode: "open" }); ROOT.innerHTML = "<style>" + CSS_DOVE + "</style>" + HTML_DOVE;
  avvia(ROOT, D);
};
function avvia(R0, D){
const $ = i => R0.getElementById(i), esc = RT.esc;
const {P, V} = D, REG = Object.keys(P), DAL = "2022-01";
const ev=v=>v[3]!=="A"&&v[3]!=="R",st=v=>v[7]==="L"; // allagamenti ed esondazioni (allerte e frane no); st = storico Città Clima
const MIN=5,FORTE=3,K=4,GIRI={},MP={};
const liscia=n=>n.map((x,i)=>x+(n[(i+11)%12]+n[(i+1)%12])/2),dist=(a,b)=>Math.min((a-b+12)%12,(b-a+12)%12);
const conta=F=>{const n=Array(12).fill(0);let t=0;for(const k of new Set(V.filter(v=>ev(v)&&st(v)&&F(v)).map(v=>v[1]+"|"+v[2]))){n[k.slice(-5,-3)-1]++;t++}return{n,t}};
for(const r of REG){const Q=conta(v=>v[0]===r);if(Q.t<MIN)continue;const S=liscia(Q.n),T=S.reduce((a,b)=>a+b);
  const X=P[r].map(p=>{const c=conta(v=>v[0]===r&&v[1]===p),z=liscia(c.n).map((x,i)=>x+K*S[i]/T),pk=z.indexOf(Math.max(...z)),v=(pk+11)%12;return{p,t:c.t,v:v===7?6:v}}).filter(x=>x.t||V.some(v=>ev(v)&&v[0]===r&&v[1]===x.p)); // agosto: chiusure, si va a luglio
  if(!X.length)continue;const F=X.filter(x=>x.t>=FORTE);if(!F.length){const v=(S.indexOf(Math.max(...S))+11)%12;X.forEach(x=>x.v=v===7?6:v)} // nessuna provincia con abbastanza eventi: un giro solo, nel mese della regione
  const A=F.length?F:X,ms=[...new Set(A.map(x=>x.v))].sort((a,b)=>a-b);
  let g=0,big=-1;ms.forEach((m,i)=>{const d=(m-ms[(i+ms.length-1)%ms.length]+12)%12||12;if(d>big){big=d;g=i}});
  const G=[];for(const m of[...ms.slice(g),...ms.slice(0,g)]){const u=G[G.length-1];if(u&&(m-u.v+12)%12<=1)u.ms.push(m);else G.push({v:m,ms:[m],ps:[]})}
  for(const x of X){const c=G.find(q=>A.includes(x)&&q.ms.includes(x.v))||G.reduce((a,b)=>dist(b.v,x.v)<dist(a.v,x.v)?b:a);c.ps.push(x);MP[r+"|"+x.p]=c.v}
  for(const q of G)q.ps.sort((a,b)=>b.t-a.t||a.p.localeCompare(b.p));GIRI[r]=G.sort((a,b)=>a.v-b.v)}
const A=m=>(/^a/.test(ML[m])?"ad ":"a ")+ML[m],M=m=>ML[m][0].toUpperCase()+ML[m].slice(1);
const elenco=x=>x.join(", ");
// il mese peggiore delle province del giro, entro i tre mesi dopo la partenza
function peggio(r,q){const n=Array(12).fill(0),N=new Set(q.ps.map(x=>x.p));for(const k of new Set(V.filter(v=>v[0]===r&&ev(v)&&st(v)&&N.has(v[1])).map(v=>v[1]+"|"+v[2])))n[k.slice(-5,-3)-1]++;const d=[1,2,3].map(i=>(q.v+i)%12),b=d.reduce((a,c)=>n[c]>n[a]?c:a);return n[b]&&n[b]===Math.max(...n)?b:null}
const prese=(r,ps,m)=>V.filter(v=>v[0]===r&&ev(v)&&v[2]>=DAL&&ps.includes(v[1])&&(m===undefined||+v[2].slice(5,7)-1===m)),giorni=L=>new Set(L.map(v=>v[1]+v[2])).size,volte=n=>n===1?"1 volta":n+" volte";
const REGDI={};for(const r of REG)for(const p of P[r])REGDI[p]=r;
const perche=(r,q)=>{const p=peggio(r,q);return "<small>"+(p===null?"":"si allaga soprattutto "+A(p))+"</small>"};
const chip=(r,ps)=>`<div class="pv">${ps.map(p=>`<button data-p="${esc(p)}">${esc(p)}<small>${giorni(prese(r,[p]))||""}</small></button>`).join("")}</div>`;
const mesi=[...new Set(Object.values(GIRI).flat().map(q=>q.v))].sort((a,b)=>a-b),oggi=new Date().getMonth(),dopo=m=>mesi.reduce((a,b)=>(b-m+12)%12<(a-m+12)%12?b:a);
$("me").innerHTML=ML.map((x,m)=>`<button data-m="${m}" aria-label="${M(m)}">${M(m).slice(0,3)}</button>`).join("");
$("nota").textContent="Si va il mese prima di quello in cui ci si allaga di più. Storico dal 2022: Legambiente Città Clima; da dicembre 2025 anche le notizie raccolte da Rapid Team. Dati fino al "+(D.al||"23 dicembre 2026")+". Non sono dati ufficiali e gli eventi più piccoli possono mancare.";
let ult=dopo(oggi),tab="m";
function mese(m){R0.querySelectorAll("[data-m]").forEach(b=>b.setAttribute("aria-pressed",+b.dataset.m===m));
  const G=REG.flatMap(r=>(GIRI[r]||[]).filter(q=>q.v===m).map(q=>{const ps=q.ps.map(x=>x.p);return `<details class="r1"><summary><b>${esc(r)}</b><span>${esc(elenco(ps))}</span>${perche(r,q)}</summary><div class="de"><small style="color:var(--mut)">Tocca una provincia per la sua storia</small>${chip(r,ps)}</div></details>`}));
  const Q=REG.map(r=>[r,P[r].filter(p=>prese(r,[p],m).length),prese(r,[""],m).length]).filter(x=>x[1].length||x[2]);
  $("ri").innerHTML=`<h2>${M(m)}${G.length?": vai qui":""}</h2>${G.length?`<div class="li gl">${G.join("")}</div>`:`<p class="v">Nessun giro consigliato in questo mese. Il prossimo è ${A(dopo(m))}.</p>`}<div class="li gl"><details class="solo"${G.length?"":" open"}><summary>Dove si è allagato ${A(m)}</summary><div class="de">${Q.map(([r,ps])=>`<p><b>${esc(r)}</b>: ${esc(elenco(ps))||"provincia non indicata"}</p>`).join("")}</div></details></div>`}
function corpoRegione(r){const G=GIRI[r],v=P[r].filter(p=>!G||!G.some(q=>q.ps.some(x=>x.p===p)));return (G||[]).map(q=>`<div class="g"><b>Vai ${A(q.v)}</b>${perche(r,q)}${chip(r,q.ps.map(x=>x.p))}</div>`).join("")+(v.length?`<div class="g"><small>${G?"Nessun allagamento trovato dal 2022":"Ancora pochi dati per consigliare un mese"}</small>${chip(r,v)}</div>`:"")}
function regioni(){$("ri").innerHTML=`<h2>Tocca una regione <small>in rosso i mesi in cui andare, a destra quante volte si è allagata dal 2022</small></h2><div class="li gl">${REG.map(r=>{const G=GIRI[r],t=giorni(prese(r,[...P[r],""]));return `<details class="el"><summary><b>${esc(r)}</b><i>${G?G.map(q=>ML[q.v]).join(", "):"<small>pochi dati</small>"}</i><small>${t?volte(t):"mai"}</small></summary><div class="de">${corpoRegione(r)}</div></details>`}).join("")}</div>`}
function vista(x){tab=x;$("q").value="";$("x").hidden=true;chiudi();$("tm").setAttribute("aria-pressed",x==="m");$("tr").setAttribute("aria-pressed",x==="r");$("me").hidden=x==="r";x==="r"?regioni():mese(ult)}
// ---- storico di una zona, dal più recente, diviso per anno
const TIPO={U:"Allagamento da pioggia",F:"Nubifragio",E:"Esondazione"},corta=t=>t.length>139?t.replace(/\s\S*$/,"")+"…":t;
function storia(L,citta){const Y=new Map();for(const v of [...L].sort((a,b)=>b[2].localeCompare(a[2]))){const y=v[2].slice(0,4),g=Y.get(y)||Y.set(y,new Map()).get(y);(g.get(v[2])||g.set(v[2],[]).get(v[2])).push(v)}
  return `<div class="li gl">${[...Y].map(([y,g],k)=>`<details class="an"${k<2||Y.size<4?" open":""}><summary><b>${y}</b><small>${volte(g.size)}</small></summary>${[...g].map(([d,x])=>{const s=x.filter(st),co=[...new Set(s.map(v=>v[4]).filter(Boolean))],ti=[...new Set(s.map(v=>TIPO[v[3]]))].join(" ed ").replace("ed Esondazione","ed esondazione").replace("ed Allagamento","e allagamento"),nt=[...new Map(x.filter(v=>v[6]).map(v=>[v[6],v])).values()].slice(0,3);
    return `<div class="ev"><time datetime="${d}">${+d.slice(8)} ${ML[d.slice(5,7)-1].slice(0,3)}</time><div>${s.length?`<p>${citta?esc(ti):esc(elenco(co)||"Comune non indicato")}<br><small>${citta?"":esc(ti)+" · "}Legambiente</small></p>`:""}${nt.map(v=>`<p>${esc(corta(v[6]))}<br><small>${esc(v[5])}</small></p>`).join("")}</div></div>`}).join("")}</details>`).join("")}</div>`}
const INDIETRO=`<button class="in gl" id="ind">${FRECCIA}Indietro</button>`;
const testa=(t,s,L,p,chi)=>{const r=REGDI[p],v=MP[r+"|"+p],n=Array(12).fill(0),gg=new Set(L.map(x=>x[2]));gg.forEach(d=>n[d.slice(5,7)-1]++);const mx=Math.max(...n),pk=n.flatMap((x,i)=>x===mx?[M(i)]:[]);
  return `${INDIETRO}<div class="te gl"><h2>${esc(t)}</h2><p>${esc(s)}</p><div class="nu"><div><b>${gg.size?volte(gg.size):"Mai"}</b>allagamenti trovati dal 2022</div>${mx>2&&pk.length<3?`<div><b>${pk.join(" e ")}</b>${pk.length>1?"i mesi peggiori":"il mese peggiore"}</div>`:""}<div><b class="r">${v===undefined?"Pochi dati":M(v)}</b>${v===undefined?"per consigliare un mese":("il mese in cui andare"+(chi?" in provincia di "+esc(chi):""))}</div></div></div>`};
function apri(k,a,b){$("me").hidden=true;$("tm").setAttribute("aria-pressed","false");$("tr").setAttribute("aria-pressed","false");let H;
  if(k==="r"){const L=prese(a,[...P[a],""]);H=`${INDIETRO}<div class="te gl"><h2>${esc(a)}</h2><p>Regione, ${volte(giorni(L))} dal 2022</p>${corpoRegione(a)}</div><h2>Storia degli allagamenti</h2>${storia(L)}`}
  else if(k==="p"){const r=REGDI[a],L=prese(r,[a]);H=testa(a,"Provincia, "+r,L,a,"")+`<h2>Storia degli allagamenti</h2>`+(L.length?storia(L):`<p class="v">Nessun allagamento trovato dal 2022.</p>`)}
  else{const r=REGDI[b],T=prese(r,[b]),e=a.replace(/[.*+?^${}()|[\]\\]/g,"\\$&"),nome=new RegExp("(?:^|[^\\p{L}])"+e+"(?![\\p{L}])","iu"),pro=new RegExp("(provincia di|province di|provincia|valle del|via|viale|corso|piazza) "+e+"(?![\\p{L}])","giu");
    // la città: comune nello storico, oppure nominata nel titolo (non solo come «provincia di …»)
    const L=T.filter(v=>st(v)?v[4]===a:nome.test(v[6].replace(pro,""))),alt=T.filter(v=>!L.includes(v)&&!L.some(x=>x[2]===v[2]));
    H=testa(a,"Città in provincia di "+b+", "+r,L,b,b)+`<h2>Storia degli allagamenti ${/^[aeiou]/i.test(a)?"ad ":"a "}${esc(a)}</h2>`+(L.length?storia(L,1):`<p class="v">Nessun allagamento trovato qui dal 2022. Può esserci stato un evento piccolo che le fonti non riportano.</p>`)+(alt.length?`<h2>Nel resto della provincia di ${esc(b)}</h2>${storia(alt)}`:"")}
  $("ri").innerHTML=H;scrollTo(0,0)}
// ---- ricerca
const nz=x=>x.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z]/g,"");
const IDX=[...REG.map(r=>["r",r,"","Regione"]),...REG.flatMap(r=>P[r].map(p=>["p",p,"","Provincia, "+r])),...Object.entries(D.C).flatMap(([p,x])=>x.split("|").map(c=>["c",c,p,"Città, prov. di "+p]))].map(x=>[...x,nz(x[1])]);
let OP=[],at=0;
function cerca(){const k=nz($("q").value);$("x").hidden=!$("q").value;if(!k){chiudi();return}
  const o={r:0,p:1,c:2};OP=IDX.filter(x=>x[4].startsWith(k)).sort((a,b)=>(b[4]===k)-(a[4]===k)||o[a[0]]-o[b[0]]||(b[1]===b[2])-(a[1]===a[2])||a[4].length-b[4].length);if(OP.length<8&&k.length>2)OP.push(...IDX.filter(x=>!x[4].startsWith(k)&&x[4].includes(k)));OP=OP.slice(0,8);at=0;mostra()}
function mostra(){$("lr").hidden=false;$("q").setAttribute("aria-expanded",true);$("lr").innerHTML=OP.map((x,i)=>`<li role="option" data-i="${i}" aria-selected="${i===at}"><span>${esc(x[1])}</span><small>${esc(x[3])}</small></li>`).join("")||'<li class="no">Nessun risultato. Controlla come è scritto.</li>'}
function chiudi(){$("lr").hidden=true;$("q").setAttribute("aria-expanded",false)}
function prendi(i){const x=OP[i];if(!x)return;$("q").value=x[1];$("x").hidden=false;chiudi();$("q").blur();apri(x[0],x[1],x[2])}
$("q").addEventListener("input",cerca);$("q").addEventListener("focus",()=>{$("q").select();if($("q").value)cerca()});$("q").addEventListener("blur",chiudi);
$("q").addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();prendi(at)}else if(e.key==="Escape")chiudi();else if((e.key==="ArrowDown"||e.key==="ArrowUp")&&OP.length){e.preventDefault();at=(at+(e.key==="ArrowDown"?1:OP.length-1))%OP.length;mostra()}});
$("lr").addEventListener("pointerdown",e=>e.preventDefault());$("lr").addEventListener("click",e=>{const l=e.target.closest("[data-i]");if(l)prendi(+l.dataset.i)});
$("x").onclick=()=>vista(tab);$("tm").onclick=()=>vista("m");$("tr").onclick=()=>vista("r");
$("me").addEventListener("click",e=>{const b=e.target.closest("[data-m]");if(b)mese(ult=+b.dataset.m)});
$("ri").addEventListener("click",e=>{const p=e.target.closest("[data-p]");if(p){$("q").value=p.dataset.p;$("x").hidden=false;apri("p",p.dataset.p)}else if(e.target.closest("#ind"))vista(tab)});
VISTA = vista; vista("m");
}
})();
