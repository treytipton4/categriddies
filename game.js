/* =====================================================================
   Categriddies Online
   One page, four ways in:
     - Big-screen host (iPad or TV): owns the game, shows the board.
     - Host and play (a phone): owns the game AND plays on the same phone.
     - Join (a phone): connects to the host with a room code.
     - One device: pass-and-play on a single screen, no internet needed (Classic only).
   Phones talk straight to the host through PeerJS. The host is the single
   source of truth: phones send actions, the host sends each phone its own
   view of the game. A host-and-play phone talks to its own host in memory.

   Game types
     Classic: one clue giver per turn, everyone else votes where the clue lands.
     Plot It: everyone gets a secret square (or picks one) and names something that
              belongs there; then everyone places everyone else's answers. Answers are
              revealed one at a time and scored like Classic: guessers by distance,
              authors for every close guess.
   ===================================================================== */

const PREFIX = "categriddies-v1-";
// Extra STUN servers help phones find a direct route faster; the PeerJS TURN relay stays as the fallback.
const PEER_OPTS = { debug: 1, config: { iceServers: [
  { urls: ["stun:stun.l.google.com:19302", "stun:stun.cloudflare.com:3478"] },
  { urls: ["turn:eu-0.turn.peerjs.com:3478", "turn:us-0.turn.peerjs.com:3478"], username: "peerjs", credential: "peerjsp" },
], sdpSemantics: "unified-plan" } };
const NET_ERRORS = ["network","server-error","socket-error","socket-closed","disconnected"];
const PING_MS = 4000, STALE_MS = 13000;
// one id per device (survives closing the tab), so a player who reopens the link gets their seat back
const DEV = (() => { try { let d = localStorage.getItem("cgo.dev"); if (!d){ d = "d" + Math.random().toString(36).slice(2,12); localStorage.setItem("cgo.dev", d); } return d; } catch(e){ return "d" + Math.random().toString(36).slice(2,12); } })();
const CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ";
// 16 player colors, spread evenly around the wheel so no two are easy to confuse,
// none near-black (they vanished against the dark UI) and none pure gold (that's the answer's color).
const COLORS = [
  "#e5484d", /* cherry */ "#f76b15", /* tangerine */ "#ffb224", /* amber */ "#8ccb2e", /* lime */
  "#2ea56b", /* green  */ "#12a594", /* teal      */ "#5ed3c3", /* mint  */ "#3bb7ee", /* sky  */
  "#0d74e7", /* blue   */ "#4f5bd5", /* indigo    */ "#8e4ec6", /* violet*/ "#ec4899", /* pink */
  "#ff9ebb", /* rose   */ "#a0603a", /* cocoa     */ "#d9b88f", /* sand  */ "#5b6574", /* slate*/
];
// the first players get the most distinct colors
const DEFAULT_ORDER = ["#0d74e7","#e5484d","#2ea56b","#ffb224","#8e4ec6","#3bb7ee","#ec4899","#f76b15","#12a594","#4f5bd5","#8ccb2e","#ff9ebb","#a0603a","#5ed3c3","#5b6574","#d9b88f"];
// the colors the logo and the reveal animation cycle through
const BRAND = ["#e5484d","#ffb224","#2ea56b","#3bb7ee","#0d74e7","#8e4ec6","#ec4899","#f76b15"];
Object.assign(ICONS, {
  tv2:'<rect x="2" y="4" width="20" height="13" rx="2"/><path d="M8 21h8M12 17v4"/>',
  mobile:'<rect x="6" y="2" width="12" height="20" rx="2.5"/><path d="M11 18h2"/>',
  check:'<path d="M20 6 9 17l-5-5"/>',
  wifi:'<path d="M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0M2 9a15 15 0 0 1 20 0"/><circle cx="12" cy="19.5" r=".8"/>',
});

// ---- tunable rules ----
const RULES = {
  classic: { exact:5, one:3, two:1, giverPer:1, giverExact:2, giverBonus:3, betWin:1 },
  // Plot It scores exactly like Classic, once per answer: guessers by distance, the author for every close guess
  plot:    { exact:5, one:3, two:1, authPer:1, authExact:2, authBonus:3 },
  plotPre: 900,       // ms the guesses sit on the board before the rings start closing in
  plotStep: 7800,     // ms each answer stays up before the next one is revealed
};
const GAME_LABEL = { classic:"Classic", plot:"Plot It" };
const VOTE_INFO = {
  open:   ["Open",   "Share squares and see everyone’s votes live."],
  claim:  ["Claim",  "One player per square. See votes live, and move to any free square."],
  secret: ["Secret", "Votes stay hidden until the star drops. Squares can be shared."],
};

/* ---------------- helpers ---------------- */
const $ = s => document.querySelector(s);
const $$ = s => document.querySelectorAll(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const rnd = n => Math.floor(Math.random()*n);
const now = () => Date.now();
const cheb = (a,b) => Math.max(Math.abs(a[0]-b[0]), Math.abs(a[1]-b[1]));
const key = s => s.join("|");
const shuffle = a => { a = a.slice(); for (let i=a.length-1;i>0;i--){ const j=rnd(i+1); [a[i],a[j]]=[a[j],a[i]]; } return a; };
function textOn(hex){ const n = parseInt(hex.slice(1),16), r=n>>16, g=(n>>8)&255, b=n&255; return (.299*r+.587*g+.114*b) > 150 ? "#111318" : "#ffffff"; }
const store = {
  get(k, area="local"){ try { const v = (area==="session"?sessionStorage:localStorage).getItem(k); return v ? JSON.parse(v) : null; } catch(e){ return null; } },
  set(k, v, area="local"){ try { (area==="session"?sessionStorage:localStorage).setItem(k, JSON.stringify(v)); } catch(e){} },
  del(k){ try { localStorage.removeItem(k); } catch(e){} },
};
/* ---------------- the logo ----------------
   A custom boxy wordmark. Every letter is built from rounded rectangles, so the holes in a, g and both d's are
   perfect squares: little grid cells that light up in player colors. The i dots are cells too. Every so often
   one cell gets "revealed" with the same ring the answer gets in the game. */
const WORDMARK = (() => {
  const r = 9;
  const rr = (x, y, w, h, c) => { const [a,b,d,e] = c || [r,r,r,r];
    return `M${x+a} ${y}H${x+w-b}${b?`A${b} ${b} 0 0 1 ${x+w} ${y+b}`:""}V${y+h-d}${d?`A${d} ${d} 0 0 1 ${x+w-d} ${y+h}`:""}H${x+e}${e?`A${e} ${e} 0 0 1 ${x} ${y+h-e}`:""}V${y+a}${a?`A${a} ${a} 0 0 1 ${x+a} ${y}`:""}Z`; };
  // x-height runs from y=30 to the baseline at y=80; stems are 12 wide, bars 10 thick, counters 30x30
  const sq = [2,2,2,2];
  const G = {
    c: { w:48, p:[[0,30,48,50]], k:[[12,40,48,30,[2,0,0,2]]] },
    a: { w:60, p:[[0,30,54,50,[r,0,0,r]],[42,70,18,10,[0,3,3,0]]], k:[[12,40,30,30,sq]], cell:true },   // the tail keeps it from reading as an o
    t: { w:34, p:[[5,13,12,67,[3,3,0,r]],[0,30,32,10,sq],[5,70,29,10,[0,2,2,r]]] },
    e: { w:52, p:[[0,30,52,50]], k:[[12,40,28,13,sq],[12,63,60,7,[2,0,0,2]]] },
    g: { w:54, p:[[0,30,54,50,[r,0,0,r]],[42,30,12,72,[0,0,r,0]],[0,92,54,10,[0,0,r,r]]], k:[[12,40,30,30,sq]], cell:true },
    r: { w:36, p:[[0,30,12,50,[r,0,3,3]],[0,30,36,10,[r,4,4,0]]] },
    i: { w:12, p:[[0,30,12,50,[3,3,3,3]]], dot:true },
    d: { w:54, p:[[0,30,54,50,[r,0,0,r]],[42,8,12,72,[3,3,0,0]]], k:[[12,40,30,30,sq]], cell:true },
    s: { w:50, p:[[0,30,50,50]], k:[[12,40,60,10,[2,0,0,2]],[-20,60,58,10,[0,2,2,0]]] },
  };
  let x = 0, pos = "", cut = "", cells = [];
  for (const ch of "categriddies"){
    const g = G[ch];
    for (const [a,b,w,h,c] of g.p) pos += rr(x+a, b, w, h, c);
    for (const [a,b,w,h,c] of g.k || []) cut += rr(x+a, b, w, h, c);
    if (g.cell) cells.push([x+16, 44, 22]);
    if (g.dot) cells.push([x, 12, 12]);
    x += g.w + 9;
  }
  return { w: x - 9, pos, cut, cells };
})();
let logoState = ["#e5484d","#ffb224","#2ea56b","#0d74e7","#8e4ec6","#ec4899"];
const wordmark = () => { const W = WORDMARK;
  return `<svg class="wm" viewBox="-3 5 ${W.w+6} 100" role="img" aria-label="Categriddies">
    <mask id="wmk" maskUnits="userSpaceOnUse" x="-10" y="0" width="${W.w+20}" height="110"><path fill="#fff" d="${W.pos}"/><path fill="#000" d="${W.cut}"/></mask>
    <rect x="-10" y="0" width="${W.w+20}" height="110" fill="currentColor" mask="url(#wmk)"/>
    ${W.cells.map(([x,y,s],i) => `<g class="lcg"><rect class="lr" x="${x-4}" y="${y-4}" width="${s+8}" height="${s+8}" rx="5"/><rect class="lc" x="${x}" y="${y}" width="${s}" height="${s}" rx="${s>15?3.5:2.5}" style="fill:${logoState[i]}"/></g>`).join("")}
  </svg>`; };
const brand = () => `<div class="brand">${wordmark()}</div>`;
let logoN = 0;
function logoTick(){
  if (document.hidden || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const wms = $$(".wm"); if (!wms.length) return;
  logoN++;
  const i = rnd(logoState.length); let c, tries = 0;
  do { c = BRAND[rnd(BRAND.length)]; } while ((c === logoState[i] || (logoState.includes(c) && tries < 6)) && tries++ < 12);
  logoState[i] = c;
  const hit = logoN % 6 === 0 ? rnd(logoState.length) : -1;   // every few beats, "reveal" one cell
  wms.forEach(w => {
    const gs = w.querySelectorAll(".lcg"), el = gs[i] && gs[i].querySelector(".lc");
    if (el){ el.style.fill = c; el.classList.remove("pop"); el.getBoundingClientRect(); el.classList.add("pop"); }
    if (hit >= 0 && gs[hit]){ const g = gs[hit]; g.classList.remove("hit"); g.getBoundingClientRect(); g.classList.add("hit"); }
  });
}
setInterval(logoTick, 1100);
let toastT;
function toast(msg){ const t = $("#toast"); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(()=>t.hidden = true, 2600); }
const joinUrl = code => location.origin + location.pathname + "#" + code;
const shortUrl = () => (location.host + location.pathname).replace(/index\.html$/,"");
const patch = (sel, html) => { const el = $(sel); if (el && el.innerHTML !== html) el.innerHTML = html; };
const secs = ms => Math.max(0, Math.ceil(ms/1000));
function qrSvg(text){ try { const q = qrcode(0, "M"); q.addData(text); q.make(); return q.createSvgTag({ cellSize:6, margin:2, scalable:true }); } catch(e){ return ""; } }
function armTwoTap(btn, armedText, fn){
  if (!btn || btn.dataset.wired) return; btn.dataset.wired = "1";
  btn.addEventListener("click", () => {
    if (btn.dataset.armed) return fn();
    btn.dataset.armed = "1"; const old = btn.innerHTML; btn.textContent = armedText; btn.classList.add("danger");
    setTimeout(() => { if (btn.isConnected){ delete btn.dataset.armed; btn.innerHTML = old; btn.classList.remove("danger"); } }, 3000);
  });
}
function chipFor(p, cls=""){ return `<span class="pchip ${cls}" style="background:${p.color};color:${textOn(p.color)}">${avSvg(p.av)}</span>`; }

/* ---------------- sound (host device only) ---------------- */
let actx;
function tone(f,d=.15,type="sine",v=.1,w=0,f2){ try{actx=actx||new (window.AudioContext||window.webkitAudioContext)();const t=actx.currentTime+w,o=actx.createOscillator(),g=actx.createGain();o.type=type;o.frequency.setValueAtTime(f,t);if(f2)o.frequency.exponentialRampToValueAtTime(f2,t+d);g.gain.setValueAtTime(v,t);g.gain.exponentialRampToValueAtTime(.001,t+d);o.connect(g).connect(actx.destination);o.start(t);o.stop(t+d);}catch(e){} }
const sfx = {
  join: () => [660,880].forEach((f,i)=>tone(f,.14,"sine",.08,i*.08)),
  plink: () => tone(740,.09,"sine",.07),
  go: () => [523,784].forEach((f,i)=>tone(f,.2,"triangle",.08,i*.1)),
  // one soft note per ring as the rings close in (rising up a pentatonic scale), then a shimmering chord
  // a falling whistle, a thump when it lands, soft notes rippling outward, then the chord
  drop: (T, pre=0) => { T = T || [5,5]; const mx = revealRings(T), p = pre/1000, t = revealImpact(T, pre) / 1000, scale = [1319,1175,1047,880,784,659,587,523,440,392];
    tone(220, DROP_MS/1000, "sine", .03, p, 1100); tone(330, DROP_MS/1000, "triangle", .012, p, 1650);   // rising as it closes in
    tone(85, .4, "sine", .38, t, 40); tone(2200, .06, "triangle", .03, t, 400);
    for (let d = 1; d <= mx; d++) tone(scale[d-1] || 392, .18, "sine", .035 * (1 - d/(mx+2)), ringTime(T, d, pre) / 1000);
    [523,659,784,1047,1568].forEach((f,i) => { tone(f,.9,"sine",.045,t+.12+i*.035); tone(f*1.004,.9,"triangle",.018,t+.12+i*.035); }); },
  pop: () => tone(520,.12,"triangle",.07),
  win: () => [523,659,784,1047].forEach((f,i)=>tone(f,.35,"sine",.09,i*.09)),
};

/* =====================================================================
   SHARED: the grid
   items: [{x, y, color, html, mine, tentative, chips:[{color,av}]}]
   ===================================================================== */
// The reveal: colored rings of squares close in on the answer from the edges of the board (the same rings
// the scoring uses), then the answer square pops and a spinning rainbow frame settles around it.
// The reveal: the rainbow frame starts around the whole board and closes in on the answer, speeding up as it
// goes; when it snaps onto the answer square, the impact sends a ripple out across the tiles, ring by ring.
const DROP_MS = 1700;       // how long the frame takes to close in
const RIPPLE_MS = 85;       // delay between each ring of the ripple
const revealRings = T => Math.max(T[0]-1, 10-T[0], T[1]-1, 10-T[1]);
const revealImpact = (T, pre=0) => pre + DROP_MS;              // when the square hits the board
// when the ripple reaches the ring at distance d
const ringTime = (T, d, pre=0) => revealImpact(T, pre) + d * RIPPLE_MS;
function gridHTML(o){
  const C = o.cat, T = o.target, byCell = {};
  for (const it of o.items || []) (byCell[it.x+","+it.y] = byCell[it.x+","+it.y] || []).push(it);
  const wave = o.mode === "reveal" && o.drop && T, mx = T ? revealRings(T) : 0;
  let cells = "";
  for (let y=10; y>=1; y--) for (let x=1; x<=10; x++){
    const here = byCell[x+","+y] || [];
    let cls = "cell" + ((x+y)%2 ? " alt" : ""), style = "", inner = "";
    const d = T ? cheb([x,y],T) : 0;
    if (o.mode === "reveal" && T){ if (d===1) cls += " ring1"; else if (d===2) cls += " ring2"; }
    if (wave){
      // the ripple gets smaller as it spreads
      style += `--wd:${ringTime(T, d, o.pre||0)}ms;--wl:650ms;--amp:${Math.max(.5, 3.4 - d*.38).toFixed(2)}cqi;--wc:${BRAND[d % BRAND.length]};`;
    }
    if (here.length === 1){
      const it = here[0]; style += `background:${it.color};color:${textOn(it.color)}`; inner = it.html; cls += " fill";
    } else if (here.length > 1){
      const step = 100/here.length;
      style += `background:linear-gradient(135deg,${here.map((it,k)=>`${it.color} ${k*step}% ${(k+1)*step}%`).join(",")});color:#fff;text-shadow:0 1px 2px rgba(0,0,0,.55)`;
      inner = here.slice(0,3).map(it => it.html).join("") + (here.length>3?`<span class="nm">+${here.length-3}</span>`:"");
      cls += " fill multi";
    }
    const chips = here.flatMap(it => it.chips || []);
    if (chips.length) inner += `<span class="chips">${chips.map(c=>`<i style="background:${c.color}"></i>`).join("")}</span>`;
    if (here.some(it => it.mine)) cls += " mine";
    if (here.some(it => it.late)) cls += " late";
    if (here.length && here.every(it => it.faded)) cls += " faded";
    if (here.some(it => it.mine && it.tentative)) cls += " tentative";
    if (o.blocked && o.blocked.has(x+","+y)) cls += " taken";
    if (T && T[0]===x && T[1]===y) cls += " tgt";
    if (o.pop && o.pop[0]===x && o.pop[1]===y) cls += " pop";
    cells += `<div class="${cls}" data-x="${x}" data-y="${y}" style="${style}">${inner}</div>`;
  }
  let star = "", boardStyle = "";
  if (T){
    // centre of the square, allowing for the gaps between squares (--g is the gap)
    const L = (T[0]-.5)*10, Tp = (10-T[1]+.5)*10;
    const pos = `left:calc(${L}% + ${((T[0]-5.5)/10).toFixed(2)} * var(--g,0px));top:calc(${Tp}% + ${((5.5-T[1])/10).toFixed(2)} * var(--g,0px))`;
    if (wave){
      boardStyle = `--pre:${o.pre||0}ms;--drop:${DROP_MS}ms;--imp:${revealImpact(T, o.pre||0)}ms`;
      // a burst of little squares in the logo colors
      star += `<div class="burst" style="${pos}">${Array.from({length:14}, (_,k) => { const a = k*(360/14) + rnd(14), dist = 7 + rnd(7), s = .9 + Math.random()*1.1;
        return `<i style="--a:${a}deg;--r:${dist}cqi;--s:${s.toFixed(2)}cqi;--c:${BRAND[k % BRAND.length]};--rot:${rnd(360)}deg"></i>`; }).join("")}</div>`;
    }
    star += `<div class="tglow ${wave?"drop":""}" style="${pos}"></div><div class="tmark ${wave?"drop":""}" style="${pos}"></div>`;
  }
  const sh = id => o.edit ? `<button class="mini" data-act="${id}" aria-label="Shuffle this scale">${ic("shuffle")}</button>` : "";
  return `<div class="board-wrap ${o.mode==="reveal"?"reveal":""} ${o.mode==="reveal"&&!o.drop?"still":""}">
    <div class="ylab"><span class="edge">${esc(C.y[0])}</span>${sh("ry")}<span class="edge">${esc(C.y[1])} ↑</span></div>
    <div class="ynums">${[10,9,8,7,6,5,4,3,2,1].map(n=>`<div>${n}</div>`).join("")}</div>
    <div class="board ${o.clickable?"clickable":""} ${wave?"wave":""}" data-board style="${boardStyle}">${cells}${star}</div>
    <div class="xnums">${[1,2,3,4,5,6,7,8,9,10].map(n=>`<div>${n}</div>`).join("")}</div>
    <div class="xlab"><span class="edge">${esc(C.x[0])}</span>${sh("rx")}<span class="edge">${esc(C.x[1])} →</span></div>
  </div>`;
}
const topicHTML = cat => `<div class="topic"><div class="ico">${ic(cat.ic)}</div><h2>${esc(cat.name)}</h2></div>`;
// Suggestions: a "Need an idea?" button that opens a few ideas for the topic (only when the setting is on)
function ideaBoxHTML(catName, list, hint){
  if (!catName || typeof IDEAS === "undefined" || !(IDEAS[catName] || []).length) return "";
  if (!list) return `<button class="btn sm ideab" data-idea-open>${ic("bulb")} Need an idea?</button>`;
  return `<div class="ideas"><div class="ideas-head"><span class="label" style="margin:0">${ic("bulb")} Ideas</span>
      <button class="btn sm" data-idea-more>${ic("shuffle")} More</button><button class="mini" data-idea-close aria-label="Hide ideas">${ic("x")}</button></div>
    <div class="ideachips">${list.map(x => `<button data-idea="${esc(x)}">${esc(x)}</button>`).join("")}</div>
    ${hint ? `<p class="muted small" style="margin:8px 0 0">${hint}</p>` : ""}</div>`;
}
// the category as a small label (the clue is the headline)
const topicSmall = (cat, label="Category") => `<div class="topic sm"><div class="ico">${ic(cat.ic)}</div><div><small>${label}</small><b>${esc(cat.name)}</b></div></div>`;
const axesHTML = cat => `<div class="cat-mini"><div class="axis x">${ic("h")}${esc(cat.x[0])} → ${esc(cat.x[1])}</div><div class="axis y">${ic("v")}${esc(cat.y[0])} → ${esc(cat.y[1])}</div></div>`;
// label inside a square: character + name (big screen) or character only (phone)
const personLabel = (p, compact) => compact ? `<span class="nm">${avSvg(p.av)}</span>` : `<span class="nm">${avSvg(p.av)} <span>${esc(p.name)}</span></span>`;
const distBadge = d => d===0 ? `<span class="badge b0">Exact</span>` : d===1 ? `<span class="badge b1">1 away</span>` : d===2 ? `<span class="badge b2">2 away</span>` : d == null ? `<span class="badge">No guess</span>` : `<span class="badge">${d} away</span>`;
// Plot It's board: answers already revealed sit on their squares (the map builds up); for the answer being
// revealed now, everyone's guesses show, and the answer itself appears on its square when the rings land.
function plotMapItems(revealed, textOf, pm, cur, compact){
  const items = [], unknown = { color:"#5b6574", av:"fox", name:"?" };
  const label = (id, p) => compact ? `<span class="nm">${avSvg(p.av)}</span>` : `<span class="nm ans">${esc(textOf(id))}</span>`;
  revealed.forEach((r, i) => {
    const p = pm[r.id] || unknown;
    if (i !== cur){ items.push({ x:r.x, y:r.y, color:p.color, html:label(r.id, p), faded: cur >= 0 }); return; }
    for (const [q, sq] of Object.entries(r.guesses || {})){ const g = pm[q]; if (g) items.push({ x:sq[0], y:sq[1], color:g.color, html:personLabel(g, compact) }); }
    if (!Object.values(r.guesses || {}).some(s => s[0] === r.x && s[1] === r.y)) items.push({ x:r.x, y:r.y, color:p.color, html:label(r.id, p), late:true });
  });
  return items;
}
const pmapHost = () => Object.fromEntries(H.players.map(p => [p.pid, p]));

/* =====================================================================
   HOST
   ===================================================================== */
let H = null;
let hostKind = null;               // "screen" | "play"
let hostPeer = null, hostOnline = false, hostRetry = 0;
const conns = new Map();           // pid -> connection (a PeerJS DataConnection, or the local in-memory one)
let hostTickT = null, hostDrop = false, hostPop = null, kickArmed = null, wakeLock = null, lastReadOpen = false;

function newCode(){ let c=""; for (let i=0;i<4;i++) c += CODE_CHARS[rnd(CODE_CHARS.length)]; return c; }
function freshHost(){
  return { code:newCode(), phase:"lobby", hostPid:null, players:[], custom:[],
    settings:{ game:"classic", rounds:2, vote:"claim", limit:0, read:10, pick:false, plotLimit:60, placeLimit:90, plotRounds:4, squares:"random", ideas:false, packs:PACKS.map(p=>p.id) },
    order:[], turn:0, total:0, cat:null, target:null, clue:"", votes:{}, bets:{}, gains:null, bonus:0, closest:[], betWinners:[],
    readUntil:null, deadline:null, answers:{}, aorder:[], pg:{}, pglock:{}, rstep:0, stepAt:0, rres:null, history:[], awards:null };
}
const saveHost = () => store.set("cgo.host", H);
// a game saved by an older version: fill in anything new, and drop a round that used the old Plot It voting
function upgradeSaved(){
  const f = freshHost();
  H.settings = { ...f.settings, ...H.settings };
  for (const k of ["pg","pglock","answers"]) if (!H[k] || typeof H[k] !== "object") H[k] = {};
  if (!Array.isArray(H.aorder)) H.aorder = [];
  if (H.phase === "pvote") H.phase = "pick";
}
const P = pid => H.players.find(p => p.pid === pid);
const leaderPid = () => H.order.length ? H.order[H.turn % H.order.length] : null;
const nextLeaderPid = () => H.order.length ? H.order[(H.turn+1) % H.order.length] : null;
const guesserPids = () => H.players.map(p=>p.pid).filter(pid => pid !== leaderPid());
// players we're actually waiting on: connected, or already in (someone who dropped shouldn't stall the round)
const activeGuessers = () => guesserPids().filter(q => isOnline(q) || H.votes[q]);
const activePlotters = () => H.players.map(p=>p.pid).filter(q => isOnline(q) || H.answers[q]);
const isOnline = pid => { const c = conns.get(pid); return !!c && c.open && (c.local || now() - (c.lastSeen || 0) < STALE_MS); };
const freeColor = () => DEFAULT_ORDER.concat(COLORS).find(c => !H.players.some(p=>p.color===c)) || COLORS[rnd(COLORS.length)];
const freeAv = () => shuffle(AV_KEYS).find(a => !H.players.some(p=>p.av===a)) || AV_KEYS[rnd(AV_KEYS.length)];

// Topics in the packs the host switched on. Custom topics use every scale on both axes.
function allTopics(){
  const custom = H.custom.map(c => ({ name:c.name, ic:"pencil", pack:"custom", x:c.scales, y:c.scales }));
  const packs = H.settings.packs || PACKS.map(p => p.id);
  const list = TOPICS.concat(custom).filter(t => packs.includes(t.pack));
  return list.length ? list : TOPICS.concat(custom);
}
// pick a scale for one axis ("x" bottom, "y" side), avoiding the ones in `avoid`
function newScale(t, axis, avoid){
  const T = allTopics()[t], bad = new Set(avoid.filter(Boolean).map(key));
  const ok = T[axis].filter(s => !bad.has(key(s)));
  return ok.length ? ok[rnd(ok.length)] : T[axis][0];
}
function newCategory(t){
  const n = allTopics().length;
  if (t === undefined){ let k; do { k = rnd(n); } while (n > 1 && H.cat && k === H.cat.t); t = k; }
  const x = newScale(t, "x", []); H.cat = { t, x, y: newScale(t, "y", [x]) };
}
const catView = () => H.cat ? { name: allTopics()[H.cat.t].name, ic: allTopics()[H.cat.t].ic, x:H.cat.x, y:H.cat.y } : null;
function randomTarget(){ let t; do { t = [rnd(10)+1, rnd(10)+1]; } while (H.target && t[0]===H.target[0] && t[1]===H.target[1]); H.target = t; }

/* ---------- connection ---------- */
function startHosting(kind, resume, me){
  hostKind = kind;
  if (!resume){ H = freshHost(); stat("host-" + kind); } else upgradeSaved();
  store.set("cgo.hostKind", kind);
  if (kind === "play"){
    // this device is also a player: plug a local connection straight into the host
    mode = "phone"; phoneLocal = true; phoneConnected = true;
    PH.code = H.code;
    const local = { pid:PH.pid, open:true, local:true, send: m => setTimeout(() => onPhoneMsg(m), 0), close(){} };
    if (!resume){ H.players.push({ pid:PH.pid, name:me.name, color:me.color || freeColor(), av:me.av || freeAv(), score:0 }); }
    H.hostPid = PH.pid; conns.set(PH.pid, local);
  }
  saveHost(); connectHost(); requestWake();
  clearInterval(hostTickT); hostTickT = setInterval(hostTick, 250);
  hostBroadcast();
}
// Losing the signaling server does NOT break phones that are already connected (they talk to us directly),
// so we only re-register with the server; the peer is rebuilt only if PeerJS destroyed it.
let hostRetryT = null;
function retryHost(ms){ clearTimeout(hostRetryT); hostRetryT = setTimeout(connectHost, ms); }
function connectHost(){
  clearTimeout(hostRetryT);
  if (!H) return;
  if (hostPeer && !hostPeer.destroyed){
    if (hostPeer.disconnected){ try { hostPeer.reconnect(); } catch(e){ hostPeer.destroy(); retryHost(500); } }
    return;
  }
  hostOnline = false;
  const peer = hostPeer = new Peer(PREFIX + H.code, PEER_OPTS);
  peer.on("open", () => { if (hostPeer !== peer) return; hostOnline = true; hostRetry = 0; hostBroadcast(); });
  peer.on("connection", c => {
    c.lastSeen = now();
    c.on("data", m => onHostMsg(c, m));
    c.on("close", () => dropConn(c));
    c.on("error", () => dropConn(c));
  });
  peer.on("disconnected", () => { if (hostPeer !== peer) return; hostOnline = false; hostBroadcast(); retryHost(1000); });
  peer.on("error", e => {
    if (hostPeer !== peer) return;
    if (e.type === "unavailable-id"){
      // the code is still registered (often a previous tab that hasn't timed out yet)
      if (H.phase === "lobby" && H.players.length <= (hostKind==="play"?1:0)){ H.code = newCode(); PH.code = H.code; saveHost(); }
      try { peer.destroy(); } catch(_){}
      hostRetry++; retryHost(Math.min(1000 + hostRetry*1000, 5000));
    } else if (NET_ERRORS.includes(e.type)){
      hostOnline = false; hostBroadcast(); retryHost(2000);
    }
  });
}
async function requestWake(){ try { if ("wakeLock" in navigator) wakeLock = await navigator.wakeLock.request("screen"); } catch(e){} }
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible") return;
  if (H && hostKind){ requestWake(); if (!hostOnline && hostKind !== "local") connectHost(); }
  if (mode === "phone" && !phoneLocal && PH.code && phoneWantConn){
    // after the phone sleeps the connection can look open but be dead: check right away
    if (!phoneConnected || now() - lastHostMsg > PING_MS * 1.5) forceReconnect();
    else try { phoneConn.send({ t:"ping" }); } catch(e){ forceReconnect(); }
  }
});
function dropConn(c){ if (c.pid && conns.get(c.pid) === c){ conns.delete(c.pid); hostBroadcast(); } }
function renamePid(oldPid, newPid){
  const p = P(oldPid); if (p) p.pid = newPid;
  H.order = H.order.map(x => x === oldPid ? newPid : x);
  const mv = obj => { if (obj && obj[oldPid] !== undefined){ obj[newPid] = obj[oldPid]; delete obj[oldPid]; } };
  [H.votes, H.bets, H.answers, H.pg, H.pglock, H.gains].forEach(mv);
  for (const k in H.bets) if (H.bets[k] === oldPid) H.bets[k] = newPid;
  for (const k in H.pg) mv(H.pg[k]);                       // guesses are keyed by the answer's author too
  if (H.rres){ mv(H.rres.gains); for (const r of H.rres.per){ if (r.a === oldPid) r.a = newPid; mv(r.guesses); mv(r.dist); mv(r.gains); } }
  H.aorder = H.aorder.map(x => x === oldPid ? newPid : x);
}

/* ---------- the game ---------- */
function startGame(){
  H.order = shuffle(H.players.map(p => p.pid));
  // Classic: everyone gives a clue N times. Plot It: everyone plays every round, so it's a set number of categories.
  H.turn = 0; H.total = H.settings.game === "plot" && hostKind !== "local" ? H.settings.plotRounds : H.order.length * H.settings.rounds;
  H.players.forEach(p => p.score = 0);
  H.history = []; H.awards = null;
  stat(`start-${H.settings.game}-${H.players.length}p`);
  startTurn();
}
function startTurn(){
  H.lastGains = H.gains || null;   // shown next to the standings while the next turn gets going
  localShownTurn = -1; localClue = ""; localActive = null; localIdeas = null; localIdeaPicked = null;
  newCategory(); H.target = null; randomTarget();
  Object.assign(H, { clue:"", votes:{}, bets:{}, gains:null, bonus:0, closest:[], betWinners:[], readUntil:null, deadline:null,
    answers:{}, aorder:[], pg:{}, pglock:{}, rstep:0, stepAt:0, rres:null, phase:"pick" });
  hostBroadcast();
}
function lockCategory(){
  H.phase = "read"; H.readUntil = now() + H.settings.read*1000; lastReadOpen = H.settings.read === 0;
  if (H.settings.read === 0 && H.settings.game === "plot") return startPlotting();
  sfx.go(); hostBroadcast();
}
// Plot It, step 1: everyone names something for their own secret square (or names something and picks a square)
function spreadSquares(n, taken=[]){
  // random squares that aren't on top of each other, so answers don't crowd one spot
  for (const minD of [3,2,1]) for (let tries=0; tries<200; tries++){
    const out = [];
    for (let i=0; i<n; i++){
      let sq = null;
      for (let k=0; k<60; k++){ const c = [rnd(10)+1, rnd(10)+1]; if (out.concat(taken).every(o => cheb(o,c) >= minD)){ sq = c; break; } }
      if (!sq) break; out.push(sq);
    }
    if (out.length === n) return out;
  }
  return Array.from({length:n}, () => [rnd(10)+1, rnd(10)+1]);
}
const fixedSquares = () => H.settings.squares !== "free";
function startPlotting(){
  H.phase = "plot"; H.deadline = now() + H.settings.plotLimit*1000; H.answers = {};
  if (fixedSquares()){ const sq = spreadSquares(H.players.length); H.players.forEach((p,i) => H.answers[p.pid] = { text:"", x:sq[i][0], y:sq[i][1], locked:false, fixed:true }); }
  sfx.go(); hostBroadcast();
}
function readDone(){ return !H.readUntil || now() >= H.readUntil; }

function doReveal(){
  if (H.phase !== "guess") return;
  const R = RULES.classic, g = leaderPid(), gains = {}; let giverPts = 0, within = 0;
  const dist = {};
  for (const [pid, v] of Object.entries(H.votes)){
    const p = P(pid); if (!p) continue;
    const d = cheb([v.x,v.y], H.target); dist[pid] = d;
    const pts = d===0?R.exact:d===1?R.one:d===2?R.two:0;
    gains[pid] = pts; p.score += pts;
    if (d <= 1){ within++; giverPts += d === 0 ? R.giverExact : R.giverPer; }
  }
  const need = Math.min(activeGuessers().length, 9);
  H.bonus = within >= need && need > 0 ? R.giverBonus : 0;
  gains[g] = giverPts + H.bonus; const gp = P(g); if (gp) gp.score += gains[g];
  // side bets: who will be closest?
  const best = Math.min(...Object.values(dist), 99);
  H.closest = Object.keys(dist).filter(pid => dist[pid] === best);
  H.betWinners = Object.keys(H.bets).filter(pid => H.bets[pid] && H.closest.includes(H.bets[pid]));
  for (const pid of H.betWinners){ const p = P(pid); if (p){ p.score += R.betWin; gains[pid] = (gains[pid]||0) + R.betWin; } }
  H.gains = gains; H.phase = "reveal"; H.deadline = null;
  H.history.push({ type:"classic", turn:H.turn, leader:g, clue:H.clue, cat:catView(), target:H.target.slice(),
    votes:Object.fromEntries(Object.entries(H.votes).map(([k,v])=>[k,[v.x,v.y]])), dist, gains:{...gains}, bonus:H.bonus, betWinners:H.betWinners.slice(), ratings:{} });
  hostDrop = true; hostBroadcast(); sfx.drop(H.target);
}

// Plot It, step 2: all the answers go to every phone (authors hidden); you place each one where you think it belongs
function startPlace(){
  if (H.phase !== "plot") return;
  for (const pid in H.answers){ const a = H.answers[pid]; if (!a.text || !a.x || !P(pid)) delete H.answers[pid]; }   // need a name and a square
  H.aorder = shuffle(Object.keys(H.answers));
  H.pg = {}; H.pglock = {}; H.deadline = null;
  if (H.aorder.length < 2){ H.rres = { per:[], gains:{} }; return finishPlotRound(); }
  H.phase = "place"; H.deadline = now() + H.settings.placeLimit*1000;
  sfx.go(); hostBroadcast();
}
const answerSq = a => [H.answers[a].x, H.answers[a].y];
// players with something to place: anyone connected (or who already placed) who isn't the only author
const placers = () => H.players.map(p=>p.pid).filter(q => (isOnline(q) || H.pg[q]) && H.aorder.some(a => a !== q));
const placedAll = q => H.aorder.every(a => a === q || (H.pg[q] && H.pg[q][a]));
// Plot It, step 3: score everything, then reveal the answers one at a time
function finishPlace(){
  if (H.phase !== "place") return;
  const R = RULES.plot, gains = {}, per = [];
  for (const a of H.aorder){
    const T = answerSq(a), guesses = {}, dist = {}, g = {}; let within = 0, authPts = 0;
    for (const [q, map] of Object.entries(H.pg)){
      if (q === a || !map[a] || !P(q)) continue;
      const d = cheb(map[a], T), pts = d===0 ? R.exact : d===1 ? R.one : d===2 ? R.two : 0;
      guesses[q] = map[a]; dist[q] = d; g[q] = pts; gains[q] = (gains[q]||0) + pts;
      if (d <= 1){ within++; authPts += d === 0 ? R.authExact : R.authPer; }
    }
    const n = Object.keys(guesses).length, bonus = n >= 2 && within === n ? R.authBonus : 0;
    g[a] = authPts + bonus; gains[a] = (gains[a]||0) + g[a];
    per.push({ a, guesses, dist, gains:g, bonus });
  }
  H.rres = { per, gains }; H.gains = null; H.deadline = null;
  H.phase = "preveal"; H.rstep = 0; H.stepAt = now();
  hostDrop = true; hostBroadcast(); sfx.drop(answerSq(H.aorder[0]), RULES.plotPre);
}
function nextRevealStep(){
  if (H.phase !== "preveal") return;
  if (H.rstep >= H.aorder.length - 1) return finishPlotRound();
  H.rstep++; H.stepAt = now();
  hostDrop = true; hostBroadcast(); sfx.drop(answerSq(H.aorder[H.rstep]), RULES.plotPre);
}
// Plot It, step 4: the finished map, and the round's points go on the scoreboard
function finishPlotRound(){
  const gains = H.rres.gains;
  for (const [pid, pts] of Object.entries(gains)){ const p = P(pid); if (p) p.score += pts; }
  H.gains = gains; H.phase = "presult"; H.deadline = null;
  H.history.push({ type:"plot", turn:H.turn, leader:leaderPid(), cat:catView(),
    answers:Object.fromEntries(H.aorder.map(a => [a, { ...H.answers[a] }])), per:H.rres.per, gains:{...gains} });
  hostBroadcast(); sfx.win();
}
function nextTurn(){
  if (H.turn >= H.total - 1){ H.phase = "end"; H.awards = computeAwards(); stat("finish-" + H.settings.game); hostBroadcast(); sfx.win(); if (hostKind === "screen" || hostKind === "local") confetti(H.players.map(p=>p.color)); return; }
  H.turn++; startTurn();
}
function skipTurn(){ H.history.push({ type:"skip", turn:H.turn }); nextTurn(); }

let onlineSig = "", onlineCheckAt = 0;
function hostTick(){
  if (!H) return;
  const t = now();
  // a phone that stops pinging is shown as offline, and the round stops waiting for it
  if (t - onlineCheckAt > 1000){
    onlineCheckAt = t;
    const sig = H.players.map(p => isOnline(p.pid) ? 1 : 0).join("");
    if (sig !== onlineSig){ onlineSig = sig; if (!["lobby","end"].includes(H.phase)) checkAutoEnd(); hostBroadcast(); return; }
  }
  if (H.phase === "read"){
    if (H.settings.game === "plot" && t >= H.readUntil) return startPlotting();
    if (!lastReadOpen && t >= H.readUntil){ lastReadOpen = true; hostBroadcast(); }
  }
  if (H.deadline && t >= H.deadline){
    if (H.phase === "guess") return doReveal();
    if (H.phase === "plot") return startPlace();
    if (H.phase === "place") return finishPlace();
  }
  if (H.phase === "preveal" && t - H.stepAt >= RULES.plotStep) return nextRevealStep();
  const el = $("#htimer");
  if (el){ const end = H.phase === "read" ? H.readUntil : H.deadline; el.textContent = end ? secs(end - t) + "s" : ""; el.classList.toggle("low", end && end - t < 6000); }
}

function checkAutoEnd(){
  const turn = H.turn, phase = H.phase;
  const later = fn => setTimeout(() => { if (H.turn === turn && H.phase === phase) fn(); }, 900);
  if (phase === "guess"){ const gs = activeGuessers(); if (gs.length && gs.every(q => H.votes[q] && H.votes[q].locked)) later(doReveal); }
  if (phase === "plot"){ const ps = activePlotters(); if (ps.length && ps.every(q => H.answers[q] && H.answers[q].locked)) later(startPlace); }
  if (phase === "place"){ const ps = placers(); if (ps.length && ps.every(q => H.pglock[q])) later(finishPlace); }
}
const allVotesPlaced = () => { const gs = activeGuessers(); return gs.length > 0 && gs.every(q => H.votes[q]); };
const allAnswersPlaced = () => { const ps = activePlotters(); return ps.length > 0 && ps.every(q => H.answers[q] && H.answers[q].text && H.answers[q].x); };
const allGuessesPlaced = () => { const ps = placers(); return ps.length > 0 && ps.every(placedAll); };

/* ---------- messages from phones ---------- */
function onHostMsg(c, m){
  if (!m || typeof m !== "object" || !H) return;
  c.lastSeen = now();
  if (m.t === "ping"){ try { c.send({ t:"pong" }); } catch(e){} return; }
  if (m.t === "join") return handleJoin(c, m);
  const pid = c.pid, p = P(pid); if (!p) return;
  const isLeader = pid === leaderPid(), isHost = c.local === true, S = H.settings;
  switch (m.t){
    case "look":
      if (m.color && COLORS.includes(m.color) && !H.players.some(q=>q.color===m.color && q.pid!==pid)) p.color = m.color;
      if (m.av && AVATARS[m.av] && !H.players.some(q=>q.av===m.av && q.pid!==pid)) p.av = m.av;
      break;
    case "act": {
      if (!isLeader || H.phase !== "pick") return;
      const a = m.a;
      if (a === "rx") H.cat.x = newScale(H.cat.t,"x",[H.cat.x,H.cat.y]);
      else if (a === "ry") H.cat.y = newScale(H.cat.t,"y",[H.cat.y,H.cat.x]);
      else if (a === "rb"){ const ox=H.cat.x, oy=H.cat.y; H.cat.x = newScale(H.cat.t,"x",[ox,oy]); H.cat.y = newScale(H.cat.t,"y",[ox,oy,H.cat.x]); }
      else if (a === "rt") newCategory();
      else if (a === "topic" && allTopics()[m.v]) newCategory(+m.v);
      else if (a === "square") randomTarget();
      else if (a === "cell" && S.pick && S.game === "classic" && m.x>=1 && m.x<=10 && m.y>=1 && m.y<=10) H.target = [m.x, m.y];
      else if (a === "lockcat") return lockCategory();
      break;
    }
    case "ideasq": {   // with Suggestions on, the clue giver can put their square where their chosen idea belongs
      const x = +m.x, y = +m.y;
      if (isLeader && S.ideas && S.game === "classic" && ["pick","read"].includes(H.phase) && x>=1 && x<=10 && y>=1 && y<=10) H.target = [x, y];
      break;
    }
    case "clue":
      if (!isLeader || H.phase !== "read" || S.game !== "classic" || !readDone()) return;
      H.clue = String(m.clue || "").trim().slice(0,60); H.phase = "guess"; H.votes = {}; H.bets = {};
      H.deadline = S.limit ? now() + S.limit*1000 : null; sfx.go();
      break;
    case "vote": {
      if (H.phase !== "guess" || isLeader) return;
      const x = +m.x, y = +m.y; if (!(x>=1&&x<=10&&y>=1&&y<=10)) return;
      const cur = H.votes[pid]; if (cur && cur.locked) return;
      if (S.vote === "claim" && Object.entries(H.votes).some(([q,v]) => q!==pid && v.x===x && v.y===y))
        return c.send({ t:"error", msg:"Someone already has that square." });
      H.votes[pid] = { x, y, locked:false }; sfx.plink();
      hostPop = hostKind === "local" && S.vote === "secret" ? null : [x,y];   // one shared screen: don't flash secret guesses
      break;
    }
    case "lock": if (H.phase === "guess" && H.votes[pid]) H.votes[pid].locked = true; break;
    case "unlock": if (H.phase === "guess" && H.votes[pid]) H.votes[pid].locked = false; break;
    case "bet": if (H.phase === "guess" && !isLeader && (m.on === null || (P(m.on) && m.on !== pid && m.on !== leaderPid()))) H.bets[pid] = m.on; break;
    case "rate": {
      const last = H.history[H.history.length-1];
      if (H.phase === "pick" && last && last.type === "classic" && last.leader !== pid && [1,2,3].includes(m.stars)) last.ratings[pid] = m.stars;
      break;
    }
    case "drop":
      if (H.phase === "guess" && (isHost || (isLeader && allVotesPlaced()))) return doReveal();
      if (H.phase === "plot" && (isHost || (isLeader && allAnswersPlaced()))) return startPlace();
      if (H.phase === "place" && (isHost || (isLeader && allGuessesPlaced()))) return finishPlace();
      if (H.phase === "preveal" && (isHost || isLeader)) return nextRevealStep();
      return;
    case "answer": {
      if (H.phase !== "plot") return;
      let a = H.answers[pid];
      if (!a){   // e.g. joined after the round started
        a = { text:"", x:0, y:0, locked:false, fixed:fixedSquares() };
        if (a.fixed){ const sq = spreadSquares(1, Object.values(H.answers).map(o => [o.x,o.y]))[0]; a.x = sq[0]; a.y = sq[1]; }
      }
      if (a.locked) return;
      if (typeof m.text === "string") a.text = m.text.trim().slice(0,40);
      if (!a.fixed && m.x>=1 && m.x<=10 && m.y>=1 && m.y<=10){ a.x = +m.x; a.y = +m.y; }
      H.answers[pid] = a;
      break;
    }
    case "plock": { const a = H.answers[pid]; if (H.phase === "plot" && a && a.text && a.x) a.locked = true; break; }
    case "punlock": { const a = H.answers[pid]; if (H.phase === "plot" && a) a.locked = false; break; }
    case "guess": {   // place someone else's answer
      if (H.phase !== "place" || H.pglock[pid] || m.on === pid || !H.aorder.includes(m.on)) return;
      const x = +m.x, y = +m.y; if (!(x>=1&&x<=10&&y>=1&&y<=10)) return;
      (H.pg[pid] = H.pg[pid] || {})[m.on] = [x, y]; sfx.plink();
      break;
    }
    case "glock": if (H.phase === "place" && H.pg[pid]) H.pglock[pid] = true; break;
    case "gunlock": if (H.phase === "place") delete H.pglock[pid]; break;
    case "next":
      if ((H.phase === "reveal" || H.phase === "presult") && (pid === nextLeaderPid() || isLeader || isHost)) return nextTurn();
      return;
    case "host":
      if (!isHost) return;
      return hostAction(m.a, m);
  }
  checkAutoEnd();
  hostBroadcast();
}
function handleJoin(c, m){
  const name = String(m.name || "").trim().slice(0,16);
  if (!name) return c.send({ t:"error", msg:"Type a name to join." });
  let p = P(m.pid);
  if (!p){
    const twin = H.players.find(q => q.name.toLowerCase() === name.toLowerCase());
    // same name: give the seat back if it's the same device, or the old connection has gone quiet
    if (twin && isOnline(twin.pid) && twin.pid !== H.hostPid && !(m.dev && twin.dev === m.dev))
      return c.send({ t:"error", msg:`Someone named ${name} is already in this game. Pick another name.` });
    if (twin && twin.pid !== H.hostPid){ renamePid(twin.pid, m.pid); p = twin; }
    else if (twin) return c.send({ t:"error", msg:`${name} is the host’s name. Pick another name.` });
  }
  if (!p){
    if (H.players.length >= 12) return c.send({ t:"error", msg:"This game is full (12 players)." });
    const color = COLORS.includes(m.color) && !H.players.some(q=>q.color===m.color) ? m.color : freeColor();
    const av = AVATARS[m.av] && !H.players.some(q=>q.av===m.av) ? m.av : freeAv();
    p = { pid:m.pid, name, color, av, score:0 };
    H.players.push(p);
    // Late joiners play every turn but don't get a clue-giver turn: adding them to the rotation
    // mid-game would shift who's up next and give some players two turns and others none.
    sfx.join();
  }
  if (m.dev) p.dev = String(m.dev).slice(0,20);
  const old = conns.get(p.pid); if (old && old !== c) try { old.close(); } catch(e){}
  c.pid = p.pid; conns.set(p.pid, c);
  hostBroadcast();
}
function hostAction(a, m){
  if (a === "start" && H.phase === "lobby" && H.players.length >= (hostKind === "local" ? 2 : 3)) return startGame();
  if (a === "set" && H.phase === "lobby"){ applySetting(m.k, m.v); return hostBroadcast(); }
  if (a === "custom-add" && H.phase === "lobby"){ addCustom(m.topic); return hostBroadcast(); }
  if (a === "custom-del" && H.phase === "lobby"){
    H.custom.splice(+m.i, 1);
    if (!H.custom.length && H.settings.packs){ H.settings.packs = H.settings.packs.filter(p => p !== "custom"); if (!H.settings.packs.length) H.settings.packs = PACKS.map(p=>p.id); }
    return hostBroadcast();
  }
  if (a === "kick" && H.phase === "lobby") return kickPlayer(m.pid);
  if (a === "drop"){ if (H.phase === "guess") return doReveal(); if (H.phase === "plot") return startPlace(); if (H.phase === "place") return finishPlace(); if (H.phase === "preveal") return nextRevealStep(); }
  if (a === "skip" && !["lobby","end"].includes(H.phase)) return skipTurn();
  if (a === "next" && ["reveal","presult"].includes(H.phase)) return nextTurn();
  if (a === "lobby"){ H.phase = "lobby"; H.players.forEach(p=>p.score=0); return hostBroadcast(); }
  if (a === "again" && H.phase === "end") return startGame();
  if (a === "close") return closeRoom();
}
function applySetting(k, v){
  const S = H.settings;
  if (k === "game" && ["classic","plot"].includes(v)) S.game = v;
  if (k === "vote" && VOTE_INFO[v]) S.vote = v;
  if (k === "rounds" && [1,2,3].includes(+v)) S.rounds = +v;
  if (k === "limit" && [0,20,30,45,60].includes(+v)) S.limit = +v;
  if (k === "read" && [0,5,10,15].includes(+v)) S.read = +v;
  if (k === "plotLimit" && [45,60,90,120].includes(+v)) S.plotLimit = +v;
  if (k === "placeLimit" && [60,90,120,180].includes(+v)) S.placeLimit = +v;
  if (k === "plotRounds" && [3,4,5,6,8].includes(+v)) S.plotRounds = +v;
  if (k === "squares" && ["random","free"].includes(v)) S.squares = v;
  if (k === "pick") S.pick = !!v;
  if (k === "ideas") S.ideas = v === true || v === "true";
  if (k === "pack"){
    const all = PACKS.map(p=>p.id).concat(H.custom.length ? ["custom"] : []);
    const cur = new Set(S.packs || all);
    if (cur.has(v)) cur.delete(v); else if (all.includes(v)) cur.add(v);
    if (cur.size) S.packs = all.filter(id => cur.has(id));   // always keep at least one pack on
  }
  if (k === "packs-all") S.packs = PACKS.map(p=>p.id).concat(H.custom.length ? ["custom"] : []);
}
function addCustom(t){
  if (!t) return;
  const name = String(t.name || "").trim().slice(0,40);
  const scales = (t.scales || []).map(s => [String(s[0]||"").trim().slice(0,32), String(s[1]||"").trim().slice(0,32)]).filter(s => s[0] && s[1]);
  if (!name || scales.length < 2) return;
  H.custom.push({ name, scales });
  const S = H.settings; S.packs = S.packs || PACKS.map(p=>p.id);
  if (!S.packs.includes("custom")) S.packs.push("custom");   // new custom topics are switched on
}
function kickPlayer(pid){
  if (pid === H.hostPid) return;
  const c = conns.get(pid); if (c){ try { c.send({ t:"kicked" }); } catch(e){} setTimeout(()=>{ try{c.close()}catch(e){} }, 200); conns.delete(pid); }
  H.players = H.players.filter(p => p.pid !== pid); hostBroadcast();
}
function closeRoom(){
  clearTimeout(hostRetryT); try { hostPeer.destroy(); } catch(e){} hostPeer = null; clearInterval(hostTickT);
  store.del("cgo.host"); store.del("cgo.hostKind"); H = null; hostKind = null; conns.clear();
  phoneLocal = false; V = null; phoneKey = ""; renderLanding();
}

/* ---------- what each phone gets to see ---------- */
function viewFor(pid){
  const S = H.settings, lead = leaderPid(), isLeader = pid === lead, ph = H.phase;
  const v = { t:"state", code:H.code, phase:ph, you:pid, hostPid:H.hostPid, settings:S, turn:H.turn, total:H.total,
    players:H.players.map(p => ({ pid:p.pid, name:p.name, color:p.color, av:p.av, score:p.score, online:isOnline(p.pid) })),
    leader:lead, next:nextLeaderPid(), cat:catView(), clue:["guess","reveal"].includes(ph) ? H.clue : "",
    readLeft: ph==="read" && H.readUntil ? Math.max(0, H.readUntil - now()) : null,
    left: H.deadline ? Math.max(0, H.deadline - now()) : null,
    gains:H.gains, lastGains:H.lastGains || null, bonus:H.bonus, custom:H.phase==="lobby" ? H.custom : null };
  if (S.game === "classic"){
    v.target = ph === "reveal" || (isLeader && ["pick","read","guess"].includes(ph)) ? H.target : null;
    const showAll = ph === "reveal" || (S.vote !== "secret" && ph === "guess");
    v.votes = Object.entries(H.votes).filter(([q]) => showAll || q === pid).map(([q,x]) => ({ pid:q, x:x.x, y:x.y, locked:x.locked }));
    v.voteCount = Object.keys(H.votes).length; v.lockCount = Object.values(H.votes).filter(x=>x.locked).length;
    v.allPlaced = allVotesPlaced();
    v.myBet = H.bets[pid] === undefined ? undefined : H.bets[pid];
    if (ph === "reveal"){ v.closest = H.closest; v.betWinners = H.betWinners; }
    const last = H.history[H.history.length-1];
    if (ph === "pick" && last && last.type === "classic" && last.leader !== pid && !isLeader)
      v.rate = { clue:last.clue, giver:last.leader, mine:last.ratings[pid] || 0 };
  } else {
    v.squares = S.squares;
    if (ph === "plot"){ const a = H.answers[pid]; v.myAnswer = a || null; v.answerCount = Object.values(H.answers).filter(a=>a.locked).length; v.plotterCount = activePlotters().length; v.allPlaced = allAnswersPlaced(); }
    if (["place","preveal","presult"].includes(ph)){
      // authors and squares stay hidden until each answer is revealed
      v.answers = H.aorder.map((a, i) => ({ id:a, n:i+1, text:H.answers[a].text, mine:a===pid }));
      const mine = H.answers[pid]; v.myAnswer = mine && H.aorder.includes(pid) ? { text:mine.text, x:mine.x, y:mine.y } : null;
    }
    if (ph === "place"){
      v.myGuesses = H.pg[pid] || {}; v.myLocked = !!H.pglock[pid];
      v.lockCount = Object.keys(H.pglock).length; v.placerCount = placers().length; v.allGuessed = allGuessesPlaced();
    }
    if ((ph === "preveal" || ph === "presult") && H.rres){
      const upto = ph === "presult" ? H.rres.per.length : H.rstep + 1;
      v.rstep = ph === "presult" ? H.rres.per.length : H.rstep;
      v.stepLeft = ph === "preveal" ? Math.max(0, RULES.plotStep - (now() - H.stepAt)) : null;
      v.revealed = H.rres.per.slice(0, upto).map(r => ({ id:r.a, x:H.answers[r.a].x, y:H.answers[r.a].y, guesses:r.guesses, dist:r.dist, gains:r.gains, bonus:r.bonus }));
      if (ph === "presult") v.roundGains = H.rres.gains;
    }
  }
  if (ph === "pick" && isLeader) v.topics = allTopics().map(t => t.name);
  if (ph === "end") v.awards = H.awards;
  if (pid === H.hostPid){ v.isHost = true; v.joinUrl = joinUrl(H.code); v.online = hostOnline; }
  return v;
}
function hostBroadcast(){
  if (!H) return;
  if (hostKind !== "local") for (const [pid, c] of conns){ if (c.open) try { c.send(viewFor(pid)); } catch(e){} }
  saveHost(); renderHostScreen();
}

/* ---------- awards ---------- */
function computeAwards(){
  const out = [], name = pid => (P(pid) || {}).name || "?";
  const classic = H.history.filter(h => h.type === "classic"), plot = H.history.filter(h => h.type === "plot");
  const add = (title, who, why) => { if (who) out.push({ title, who, name:name(who), why }); };
  const bestBy = (scores, min=1) => { let best = null, bv = -Infinity; for (const [k,v] of Object.entries(scores)) if (v > bv){ bv = v; best = k; } return bv >= min ? [best, bv] : [null, 0]; };
  if (classic.length){
    const exact = {}, giver = {}, bets = {};
    let wild = null;
    for (const h of classic){
      for (const [pid,d] of Object.entries(h.dist)){ if (d === 0) exact[pid] = (exact[pid]||0) + 1; if (!wild || d > wild.d) wild = { pid, d, h }; }
      giver[h.leader] = (giver[h.leader]||0) + (h.gains[h.leader]||0);
      for (const w of h.betWinners) bets[w] = (bets[w]||0) + 1;
    }
    let [b, bv] = bestBy(exact); add("Bullseye", b, `${bv} exact hit${bv>1?"s":""}`);
    [b, bv] = bestBy(giver); add("Best Clue Giver", b, `${bv} points from clues`);
    // Clue of the Night: best average rating
    let cl = null;
    for (const h of classic){ const r = Object.values(h.ratings); if (!r.length) continue; const avg = r.reduce((a,c)=>a+c,0)/r.length; if (!cl || avg > cl.avg) cl = { h, avg }; }
    if (cl) add("Clue of the Night", cl.h.leader, `${cl.h.clue ? `“${cl.h.clue}”` : "a spoken clue"} · ${cl.avg.toFixed(1)} stars`);
    // Mind Readers: two players whose votes landed closest to each other on average
    const pair = {};
    for (const h of classic){ const ks = Object.keys(h.votes); for (let i=0;i<ks.length;i++) for (let j=i+1;j<ks.length;j++){ const k = [ks[i],ks[j]].sort().join("~"); const d = cheb(h.votes[ks[i]], h.votes[ks[j]]); (pair[k] = pair[k] || []).push(d); } }
    let mr = null; for (const [k, ds] of Object.entries(pair)){ if (ds.length < 2) continue; const avg = ds.reduce((a,c)=>a+c,0)/ds.length; if (!mr || avg < mr.avg) mr = { k, avg }; }
    if (mr){ const [a, c] = mr.k.split("~"); out.push({ title:"Mind Readers", who:a, who2:c, name:`${name(a)} & ${name(c)}`, why:`votes ${mr.avg.toFixed(1)} squares apart on average` }); }
    if (wild && wild.d >= 4) add("Wildest Guess", wild.pid, `${wild.d} squares off on “${wild.h.clue || wild.h.cat.name}”`);
    [b, bv] = bestBy(bets); add("Oracle", b, `${bv} winning side bet${bv>1?"s":""}`);
  }
  if (plot.length){
    const exact = {}, auth = {}, clear = {};
    let best = null, lost = null;
    for (const h of plot) for (const r of h.per || []){
      for (const [q,d] of Object.entries(r.dist)) if (d === 0) exact[q] = (exact[q]||0) + 1;
      auth[r.a] = (auth[r.a]||0) + (r.gains[r.a]||0);
      const ds = Object.values(r.dist); if (!ds.length) continue;
      const avg = ds.reduce((a,c)=>a+c,0) / ds.length, text = (h.answers[r.a]||{}).text || "";
      if (!best || avg < best.avg) best = { a:r.a, avg, text };
      if (!lost || avg > lost.avg) lost = { a:r.a, avg, text };
    }
    let [b, bv] = bestBy(exact); add("Sharpest Eye", b, `${bv} answer${bv>1?"s":""} placed on the exact square`);
    [b, bv] = bestBy(auth); add("Best Plotter", b, `${bv} points from people finding their answers`);
    if (best && best.avg <= 1) add("Crystal Clear", best.a, `“${best.text}” · everyone landed within ${best.avg.toFixed(1)} squares`);
    if (lost && lost.avg >= 4 && (!best || lost.a !== best.a || lost.text !== best.text)) add("Lost in Space", lost.a, `“${lost.text}” · guesses averaged ${lost.avg.toFixed(1)} squares away`);
  }
  return out;
}

/* ---------- big-screen rendering ---------- */
function renderHostScreen(){
  if ((hostKind !== "screen" && hostKind !== "local") || !H) return;
  if (H.phase === "lobby") return hostKind === "local" ? renderLocalLobby() : renderLobbyScreen();
  if (H.phase === "end") return renderEndScreen();
  renderGameScreen();
}
function statusDot(){ return `<span class="status ${hostOnline?"on":""}"><i></i>${hostOnline?"Room open":"Connecting…"}</span>`; }

function settingsHTML(){
  const S = H.settings, sel = (k, opts) => `<select data-set="${k}">${opts.map(([v,l])=>`<option value="${v}" ${String(S[k])===String(v)?"selected":""}>${l}</option>`).join("")}</select>`;
  const seg = (k, opts) => `<div class="seg">${opts.map(([v,l])=>`<button data-set="${k}" data-v="${v}" class="${S[k]===v?"on":""}">${l}</button>`).join("")}</div>`;
  const plot = S.game === "plot", local = hostKind === "local";
  const packs = PACKS.concat(H.custom.length ? [{ id:"custom", name:"Custom" }] : []), on = S.packs || packs.map(p=>p.id);
  const count = id => id === "custom" ? H.custom.length : TOPICS.filter(t => t.pack === id).length;
  const total = packs.filter(p => on.includes(p.id)).reduce((a,p) => a + count(p.id), 0);
  return `
    <div class="toggle" style="display:block"><div><b>Topic packs</b><small>${total} topics switched on. Tap a pack to turn it on or off.</small></div>
      <div class="packs">${packs.map(p=>`<button data-set="pack" data-v="${p.id}" class="${on.includes(p.id)?"on":""}">${esc(p.name)} <span>${count(p.id)}</span></button>`).join("")}
        ${on.length < packs.length ? `<button data-set="packs-all" data-v="1" class="all">All packs</button>` : ""}</div></div>
    ${local ? "" : `<div class="toggle"><div><b>Game type</b><small>${plot ? "Plot It: everyone gets a secret square and names something that belongs there. Then everyone places everyone else’s answers." : "Classic: one clue giver, everyone else finds the secret square."}</small></div>${seg("game", [["classic","Classic"],["plot","Plot It"]])}</div>`}
    ${plot ? `<div class="toggle"><div><b>Rounds</b><small>Everyone plays every round, with a new category each time.</small></div>${sel("plotRounds", [[3,"3"],[4,"4"],[5,"5"],[6,"6"],[8,"8"]])}</div>
             <div class="toggle"><div><b>Secret squares</b><small>${S.squares === "free" ? "Each player picks their own square for their answer." : "Each player is given a random square. Corners make it tricky."}</small></div>${seg("squares", [["random","Random"],["free","Pick your own"]])}</div>`
           : `<div class="toggle"><div><b>Turns per player</b><small>Each player gives a clue this many times.</small></div>${sel("rounds", [[1,"1"],[2,"2"],[3,"3"]])}</div>`}
    ${plot ? "" : `<div class="toggle"><div><b>Voting style</b><small>${local ? {open:"Share squares and see everyone’s guesses.", claim:"One player per square.", secret:"Guesses stay hidden until the reveal. Squares can be shared."}[S.vote] : VOTE_INFO[S.vote][1]}</small></div>${seg("vote", Object.entries(VOTE_INFO).map(([k,v])=>[k,v[0]]))}</div>`}
    <div class="toggle"><div><b>Suggestions</b><small>${plot ? "Players can tap “Need an idea?” while writing to see ideas for the category." : "The clue giver can tap “Need an idea?” to see ideas, pick one, and put their square where it belongs."}</small></div><label class="sw"><input type="checkbox" data-set="ideas" ${S.ideas?"checked":""}><span></span></label></div>
    ${local ? "" : `<div class="toggle"><div><b>Reading time</b><small>Pause to read the category before ${plot ? "plotting" : "the clue"}.</small></div>${sel("read", [[0,"None"],[5,"5s"],[10,"10s"],[15,"15s"]])}</div>`}
    ${plot ? `<div class="toggle"><div><b>Time to write</b><small>How long everyone has to name something for their square.</small></div>${sel("plotLimit", [[45,"45s"],[60,"60s"],[90,"90s"],[120,"2 min"]])}</div>
              <div class="toggle"><div><b>Time to place</b><small>How long everyone has to place the other answers.</small></div>${sel("placeLimit", [[60,"60s"],[90,"90s"],[120,"2 min"],[180,"3 min"]])}</div>`
           : `<div class="toggle"><div><b>Vote timer</b><small>Drop the star automatically when time runs out.</small></div>${sel("limit", [[0,"Off"],[20,"20s"],[30,"30s"],[45,"45s"],[60,"60s"]])}</div>
              <div class="toggle"><div><b>Clue giver picks the square</b><small>Off: random square, which they can re-roll.</small></div><label class="sw"><input type="checkbox" data-set="pick" ${S.pick?"checked":""}><span></span></label></div>`}`;
}
function customHTML(){
  return `<div class="label">Custom topics</div>
    <div class="plist" id="customlist">${customListHTML()}</div>
    <details class="customform" ${H.custom.length?"":"open"}>
      <summary>${ic("plus")} Add a topic</summary>
      <div class="stack" style="margin-top:10px">
        <input type="text" id="ct-name" maxlength="40" placeholder="Topic, e.g. People in this room">
        ${[0,1,2,3].map(i=>`<div class="scale-row"><input type="text" id="ct-lo${i}" maxlength="32" placeholder="${["Least likely to text back","Worst cook","",""][i] || "Low end (optional)"}"><span>→</span><input type="text" id="ct-hi${i}" maxlength="32" placeholder="${["Replies instantly","Should open a restaurant","",""][i] || "High end (optional)"}"></div>`).join("")}
        <p class="muted" style="margin:0;font-size:.82rem">Needs a name and at least two scales.</p>
        <button class="btn" id="ct-add">${ic("plus")} Add topic</button>
      </div>
    </details>
    ${H.custom.length ? `<p class="muted small customnote" style="margin:8px 0 0">Your topics are in the <b>Custom</b> pack. To play only these, turn the other packs off in Settings.</p>` : ""}`;
}
const customListHTML = () => H.custom.map((c,i)=>`<div class="pl"><span class="ico-sm">${ic("pencil")}</span><div style="min-width:0"><div>${esc(c.name)}</div><small class="muted">${c.scales.map(s=>`${esc(s[0])} → ${esc(s[1])}`).join(" · ")}</small></div>
  <button class="kick" data-cdel="${i}" aria-label="Remove topic">${ic("x")}</button></div>`).join("");
function readCustomForm(){
  const name = ($("#ct-name")||{}).value || "";
  const scales = [0,1,2,3].map(i => [($("#ct-lo"+i)||{}).value || "", ($("#ct-hi"+i)||{}).value || ""]);
  return { name, scales };
}
function clearCustomForm(){ ["#ct-name","#ct-lo0","#ct-hi0","#ct-lo1","#ct-hi1","#ct-lo2","#ct-hi2","#ct-lo3","#ct-hi3"].forEach(s => { const el = $(s); if (el) el.value = ""; }); }

// settings and custom-topic controls work the same on the big screen and on a host-and-play phone
function hostControl(a, extra={}){
  if (hostKind === "play") psend({ t:"host", a, ...extra });
  else hostAction(a, extra);
}
document.addEventListener("click", e => {
  if (!hostKind) return;
  const segB = e.target.closest("button[data-set]");
  if (segB){ hostControl("set", { k:segB.dataset.set, v:segB.dataset.v }); return; }
  if (e.target.closest("#ct-add")){
    const t = readCustomForm(), ok = t.name.trim() && t.scales.filter(s=>s[0].trim()&&s[1].trim()).length >= 2;
    if (!ok) return toast("Add a topic name and at least two scales.");
    hostControl("custom-add", { topic:t }); clearCustomForm(); toast("Topic added");
    return;
  }
  const del = e.target.closest("[data-cdel]"); if (del) return hostControl("custom-del", { i:+del.dataset.cdel });
});
document.addEventListener("change", e => {
  if (!hostKind) return;
  const el = e.target.closest("select[data-set], input[data-set]");
  if (el) hostControl("set", { k:el.dataset.set, v: el.type === "checkbox" ? el.checked : el.value });
});

function renderLobbyScreen(){
  if (!$("#lobby-shell")){
    $("#app").innerHTML = `<section class="lobby" id="lobby-shell">
      <div class="card joinbox">${brand()}<div id="joinbox" style="display:contents"></div></div>
      <div class="stack" style="min-width:0">
        <div class="card"><div class="label" id="pcount"></div><div class="plist" id="lplayers"></div></div>
        <div class="card"><div class="label">Settings</div><div id="lsettings"></div></div>
        <div class="card" id="lcustom"></div>
        <button class="btn primary lg block" id="start"></button>
        <button class="btn block" id="endhost">Close this room</button>
      </div></section>`;
    $("#start").onclick = () => { tone(1,.01); hostAction("start"); };
    armTwoTap($("#endhost"), "Tap again to close the room", closeRoom);
    $("#lplayers").addEventListener("click", e => {
      const b = e.target.closest("[data-kick]"); if (!b) return;
      const pid = b.dataset.kick;
      if (kickArmed !== pid){ kickArmed = pid; renderLobbyScreen(); setTimeout(()=>{ if (kickArmed===pid){ kickArmed=null; renderLobbyScreen(); } }, 3000); return; }
      kickArmed = null; kickPlayer(pid);
    });
    $("#lcustom").innerHTML = customHTML();
  }
  const url = joinUrl(H.code), qr = qrSvg(url), can = H.players.length >= 3;
  patch("#joinbox", `<div class="how">Grab your phone and go to</div><div class="url">${esc(shortUrl())}</div>
    <div class="how">and enter the room code</div><div class="code">${H.code}</div>
    ${qr ? `<div class="qr">${qr}</div><div class="muted">or scan to join</div>` : ""}${statusDot()}`);
  patch("#pcount", `Players · ${H.players.length}/12`);
  patch("#lplayers", H.players.map(p=>`<div class="pl ${isOnline(p.pid)?"":"off"}">${chipFor(p)}${esc(p.name)}
      <span class="st">${isOnline(p.pid)?"Joined":"Offline"}</span>
      <button class="kick ${kickArmed===p.pid?"armed":""}" data-kick="${p.pid}" aria-label="Remove ${esc(p.name)}">${ic("x")}</button></div>`).join("")
      || `<div class="empty">Waiting for players to join…</div>`);
  patch("#lsettings", settingsHTML());
  patch("#customlist", customListHTML());
  const lc = $("#lcustom"); if (lc && (!!H.custom.length) !== !!lc.querySelector(".customnote")) lc.innerHTML = customHTML();
  const st = $("#start"); st.disabled = !can;
  st.innerHTML = can ? `Start ${GAME_LABEL[H.settings.game]} with ${H.players.length} players ${ic("arrowr")}` : "Need at least 3 players";
}

const ordinal = n => n + (n%100>=11&&n%100<=13 ? "th" : ["th","st","nd","rd"][n%10] || "th");
// players tied on points share a place
function rankOf(players, pid){ const me = players.find(p=>p.pid===pid); return me ? players.filter(p => p.score > me.score).length + 1 : 0; }
// The standings as a climb: each player's track of 10 squares fills in their color, scaled to the leader.
// Squares earned this round pop in, and anyone who moved up or down the order gets an arrow.
function standingsHTML(players, gains, leader, you, label="Standings"){
  const order = players.slice().sort((a,b)=>b.score-a.score);
  const top = Math.max(1, order.length ? order[0].score : 1), CELLS = 10;
  const before = players.map(p => ({ pid:p.pid, score:p.score - ((gains && gains[p.pid]) || 0) }));
  // arrows only mean something once there was an order to move in (not when everyone started tied)
  const anyGain = gains && Object.values(gains).some(v => v > 0) && new Set(before.map(b => b.score)).size > 1;
  const role = ((H && H.settings) || (V && V.settings) || {}).game === "plot" ? "picker" : "clue giver";
  return `<div class="label">${label}</div><div class="climb">` + order.map((p, k) => {
    const g = (gains && gains[p.pid]) || 0, now_ = Math.round(p.score / top * CELLS), was = Math.min(now_, Math.round(Math.max(0, p.score - g) / top * CELLS));
    const move = anyGain ? rankOf(before, p.pid) - rankOf(players, p.pid) : 0;
    const cells = Array.from({length:CELLS}, (_, i) => i < was ? `<i style="background:${p.color}"></i>`
      : i < now_ ? `<i class="new" style="background:${p.color};animation-delay:${.15 + k*.05 + (i-was)*.07}s"></i>` : `<i></i>`).join("");
    return `<div class="cr ${p.online===false?"off":""} ${p.pid===you?"is-me":""}"><div class="rk">${rankOf(players,p.pid)}</div>${chipFor(p,"sm")}
      <div class="cm"><div class="nm">${esc(p.name)}${move>0?`<span class="mv up">▲${move}</span>`:move<0?`<span class="mv dn">▼${-move}</span>`:""}${p.pid===you?"<small>you</small>":""}${p.pid===leader?`<small>${role}</small>`:""}${p.online===false?"<small>offline</small>":""}</div>
        <div class="track">${cells}</div></div>
      <div class="cs"><div class="sc">${p.score}</div>${g ? `<div class="gain">+${g}</div>` : ""}</div></div>`; }).join("") + `</div>`;
}
const hostPlayersView = () => H.players.map(p => ({ ...p, online:isOnline(p.pid) }));

function renderGameScreen(){
  const S = H.settings, lead = leaderPid(), L = P(lead) || { name:"?", color:"#999", av:"fox" }, ph = H.phase, cat = catView();
  const plot = S.game === "plot", local = hostKind === "local";
  let head = "", side = "", grid, gopts, overlay = "", shuffling = false, clue = "", clueLabel = "";
  const timer = `<div class="timer" id="htimer"></div>`;
  const shown = local && ph === "pick" && localShownTurn === H.turn;
  if (local && ph === "pick"){
    head = shown ? "" : `<div class="waiting">Pass the device to ${chipFor(L,"sm")} ${esc(L.name)}</div>`;
    side = localPickSide(L);
    gopts = { cat, target:H.target, items:[], mode:"plain", edit:true, clickable:S.pick || !!localIdeaPicked };
    if (!shown) overlay = passOverlay(L);
  } else if (ph === "pick"){
    shuffling = true;
    head = `<div class="waiting">${chipFor(L,"sm")} ${esc(L.name)} is choosing the category <span class="dots"><i></i><i></i><i></i></span></div>`;
    const last = H.history[H.history.length-1];
    side = `<div class="card"><div class="label">${plot?"Category picker":"Clue giver"}</div>
      <p style="margin:0 0 12px;font-size:1.05rem"><b>${esc(L.name)}</b> is shuffling the category on their phone. Everyone sees it once they lock it in.</p>
      ${last && last.type==="classic" ? `<p class="muted" style="margin:0 0 12px">Meanwhile, rate the last clue on your phone.</p>` : ""}
      ${isOnline(lead) ? "" : `<p class="conn">${ic("wifi")} ${esc(L.name)} is offline</p>`}
      <button class="btn block" id="skip">Skip ${esc(L.name)}’s turn</button></div>`;
    gopts = { cat:{ x:["",""], y:["",""] }, items:[], mode:"plain" };
  } else if (ph === "read"){
    head = `<div class="waiting">Read the scales… ${plot ? "writing starts in" : `${esc(L.name)} gives the clue in`} ${timer}</div>`;
    side = `<div class="card"><div class="label">Get ready</div>${axesHTML(cat)}</div>`;
    gopts = { cat, items:[], mode:"plain" };
  } else if (ph === "guess" || ph === "reveal"){
    const showAll = ph === "reveal" || S.vote !== "secret";
    const items = showAll ? Object.entries(H.votes).filter(([q])=>P(q)).map(([q,v]) => ({ x:v.x, y:v.y, color:P(q).color, html:personLabel(P(q)),
      tentative: local ? false : !v.locked, mine: local && ph === "guess" && q === localActive })) : [];
    if (H.clue){ clue = H.clue; clueLabel = `Clue from ${esc(L.name)}`; }
    else head = `<div class="waiting">${esc(L.name)} is saying the clue out loud</div>`;
    if (ph === "guess" && local){
      side = localGuessSide(timer);
    } else if (ph === "guess"){
      const gs = guesserPids(), done = gs.filter(q => H.votes[q] && H.votes[q].locked).length;
      side = `<div class="card">
        <div class="row" style="justify-content:space-between;margin-bottom:10px"><div class="label" style="margin:0">${VOTE_INFO[S.vote][0]} voting · ${done}/${gs.length} locked</div>${H.deadline?timer:""}</div>
        <div class="plist">${gs.map(q => { const p = P(q), v = H.votes[q];
          return `<div class="pl ${isOnline(q)?"":"off"}">${chipFor(p)}${esc(p.name)}<span class="st">${v&&v.locked?`<span class="badge ok">Locked</span>`:v?"Deciding…":"Thinking…"}</span></div>`; }).join("")}</div>
        <button class="btn primary lg block" id="drop" style="margin-top:12px" ${Object.keys(H.votes).length?"":"disabled"}>Drop the star</button></div>`;
    } else {
      const R = RULES.classic;
      const rows = guesserPids().map((q,k) => { const p = P(q), v = H.votes[q], d = v ? cheb([v.x,v.y],H.target) : null;
        const b = d===0?`<span class="badge b0">Exact</span>`:d===1?`<span class="badge b1">1 away</span>`:d===2?`<span class="badge b2">2 away</span>`:`<span class="badge">${v?"Miss":"No vote"}</span>`;
        const bet = H.betWinners.includes(q) ? `<span class="badge bonus">Bet +${R.betWin}</span>` : "";
        return `<div class="sr" style="animation-delay:${revealImpact(H.target)/1000+.3+k*.08}s"><div></div>${chipFor(p,"sm")}<div class="nm">${esc(p.name)}</div><span>${bet} ${b}</span><div class="sc" style="color:${H.gains[q]?"var(--ok)":"var(--faint)"}">+${H.gains[q]||0}</div></div>`; }).join("");
      const base = (H.gains[lead]||0) - H.bonus, nx = P(nextLeaderPid()), last = H.turn >= H.total-1;
      side = `<div class="card res"><div class="label">The answer · ${H.target[0]}, ${H.target[1]}</div>${rows}
        <div class="sr" style="animation-delay:${revealImpact(H.target)/1000+.3+guesserPids().length*.08}s"><div></div>${chipFor(L,"sm")}<div class="nm">${esc(L.name)}<small>clue giver</small></div>
          <span>${H.bonus?`<span class="badge bonus">Bonus +${H.bonus}</span> `:""}<span class="badge">${base} close</span></span><div class="sc" style="color:${H.gains[lead]?"var(--ok)":"var(--faint)"}">+${H.gains[lead]||0}</div></div>
        <button class="btn primary lg block" id="next" style="margin-top:14px">${last?"Final results":`Next: ${esc(nx?nx.name:"")}`} ${ic("arrowr")}</button></div>`;
    }
    gopts = { cat, target: ph==="reveal" ? H.target : null, items, mode: ph==="reveal"?"reveal":"plain", drop:hostDrop, pop:hostPop, clickable: local && ph === "guess" };
  } else if (ph === "plot"){
    const locked = H.players.filter(p => H.answers[p.pid] && H.answers[p.pid].locked).length;
    head = `<div class="waiting">${fixedSquares() ? "Everyone has a secret square. Name something that belongs on yours" : "Everyone is naming something and picking its square"} <span class="dots"><i></i><i></i><i></i></span></div>`;
    side = `<div class="card"><div class="row" style="justify-content:space-between;margin-bottom:10px"><div class="label" style="margin:0">Writing · ${locked}/${H.players.length} locked</div>${timer}</div>
      <div class="plist">${H.players.map(p => { const a = H.answers[p.pid];
        return `<div class="pl ${isOnline(p.pid)?"":"off"}">${chipFor(p)}${esc(p.name)}<span class="st">${a&&a.locked?`<span class="badge ok">Locked</span>`:a&&a.text?"Writing…":"Thinking…"}</span></div>`; }).join("")}</div>
      <button class="btn primary lg block" id="drop" style="margin-top:12px" ${Object.values(H.answers).some(a=>a.text)?"":"disabled"}>Start placing now</button></div>`;
    gopts = { cat, items:[], mode:"plain" };
  } else if (ph === "place"){
    const ps = placers(), locked = ps.filter(q => H.pglock[q]).length;
    head = `<div class="waiting">On your phone: put every answer where you think it belongs ${timer}</div>`;
    side = `<div class="card"><div class="label">${H.aorder.length} answers</div>
        <ol class="alist">${H.aorder.map((a,i)=>`<li style="animation-delay:${i*.06}s"><b>${i+1}</b> ${esc(H.answers[a].text)}</li>`).join("")}</ol></div>
      <div class="card"><div class="label">Placing · ${locked}/${ps.length} locked</div>
      <div class="plist">${ps.map(q => { const p = P(q), n = Object.keys(H.pg[q]||{}).length, need = H.aorder.filter(a => a !== q).length;
        return `<div class="pl ${isOnline(q)?"":"off"}">${chipFor(p)}${esc(p.name)}<span class="st">${H.pglock[q]?`<span class="badge ok">Locked</span>`:`${n}/${need}`}</span></div>`; }).join("")}</div>
      <button class="btn primary lg block" id="drop" style="margin-top:12px" ${Object.keys(H.pg).length?"":"disabled"}>Reveal now</button></div>`;
    gopts = { cat, items:[], mode:"plain" };
  } else if (ph === "preveal"){
    const k = H.rstep, n = H.aorder.length, r = H.rres.per[k], au = P(r.a) || { name:"?", color:"#5b6574", av:"fox" }, text = H.answers[r.a].text;
    const imp = revealImpact(answerSq(r.a), RULES.plotPre) / 1000, R = RULES.plot, pm = pmapHost();
    clue = text; clueLabel = `Answer ${k+1} of ${n}`;
    const rows = Object.keys(r.guesses).sort((a,b) => r.dist[a]-r.dist[b]).map((q,i) => { const p = P(q); if (!p) return "";
      return `<div class="sr" style="animation-delay:${imp+.35+i*.07}s"><div></div>${chipFor(p,"sm")}<div class="nm">${esc(p.name)}</div><span>${distBadge(r.dist[q])}</span><div class="sc" style="color:${r.gains[q]?"var(--ok)":"var(--faint)"}">+${r.gains[q]||0}</div></div>`; }).join("");
    side = `<div class="card res"><div class="row" style="justify-content:space-between;margin-bottom:8px"><div class="label" style="margin:0">Answer ${k+1} of ${n} · ${answerSq(r.a).join(", ")}</div><div class="stepdots">${H.aorder.map((_,i)=>`<i class="${i<k?"done":i===k?"on":""}"></i>`).join("")}</div></div>
      <div class="sr authrow" style="animation-delay:${imp+.15}s"><div></div>${chipFor(au,"sm")}<div class="nm">${esc(au.name)}<small>wrote it</small></div>
        <span>${r.bonus?`<span class="badge bonus">Bonus +${r.bonus}</span>`:""}</span><div class="sc" style="color:${r.gains[r.a]?"var(--ok)":"var(--faint)"}">+${r.gains[r.a]||0}</div></div>
      ${rows || `<p class="muted" style="margin:8px 0 0">Nobody placed this one.</p>`}
      <button class="btn primary lg block" id="drop" style="margin-top:14px">${k >= n-1 ? "Round results" : "Next answer"} ${ic("arrowr")}</button></div>`;
    gopts = { cat, target:answerSq(r.a), items: plotMapItems(H.rres.per.map(q => ({ id:q.a, x:H.answers[q.a].x, y:H.answers[q.a].y, guesses:q.guesses })).slice(0, k+1), a => H.answers[a].text, pm, k, false),
      mode:"reveal", drop:hostDrop, pre:RULES.plotPre, key:"step"+k };
  } else if (ph === "presult"){
    const gains = H.gains || {}, pm = pmapHost(), nx = P(nextLeaderPid()), last = H.turn >= H.total-1;
    head = `<div class="waiting">${H.aorder.length ? "The finished map" : "Not enough answers this round"}</div>`;
    const order = H.players.slice().sort((a,b) => (gains[b.pid]||0) - (gains[a.pid]||0));
    side = `<div class="card res"><div class="label">This round</div>
      ${order.map((p,i) => { const a = H.answers[p.pid] && H.aorder.includes(p.pid) ? H.answers[p.pid].text : "";
        return `<div class="sr" style="animation-delay:${.15+i*.06}s"><div class="rk">${rankOf(order.map(q=>({ pid:q.pid, score:gains[q.pid]||0 })), p.pid)}</div>${chipFor(p,"sm")}<div class="nm">${esc(p.name)}${a?`<small>“${esc(a)}”</small>`:""}</div><span></span><div class="sc" style="color:${gains[p.pid]?"var(--ok)":"var(--faint)"}">+${gains[p.pid]||0}</div></div>`; }).join("")}
      <button class="btn primary lg block" id="next" style="margin-top:14px">${last?"Final results":`Next picker: ${esc(nx?nx.name:"")}`} ${ic("arrowr")}</button></div>`;
    gopts = { cat, items: plotMapItems(H.aorder.map(a => ({ id:a, x:H.answers[a].x, y:H.answers[a].y, guesses:{} })), a => H.answers[a].text, pm, -1, false), mode:"plain" };
  }
  grid = gridHTML(gopts);
  // If the board hasn't changed (e.g. someone's connection blinked during the reveal), keep the one on screen
  // so its animation isn't cut off, and the iPad doesn't redraw 100 squares for nothing.
  const boardKey = gridHTML({ ...gopts, drop:false, pop:null }) + (gopts.key || "") + (shuffling ? "s" : "");
  const oldArea = $("#game .board-area");
  const pct = Math.round((H.turn + (["reveal","presult"].includes(ph)?1:0)) / Math.max(1,H.total) * 100);
  $("#app").innerHTML = `<section id="game">
    <div class="card main">
      <div class="cathead">${ph==="pick" && !shown ? topicSmall({ ic:"dice", name:GAME_LABEL[S.game] }, "Game") : topicSmall(cat)}${head}</div>
      ${clue ? `<div class="cluebar"><small>${clueLabel}</small><div class="t">${esc(clue)}</div></div>` : ""}
      <div class="board-area ${shuffling?"shuffling":""}">${grid}</div>
    </div>
    <div class="side">
      ${local ? `<div class="card joinchip">${brand()}<span class="badge">One device</span></div>`
              : `<div class="card joinchip"><div><small>Join · ${esc(shortUrl())}</small><div class="c">${H.code}</div></div>${statusDot()}</div>`}
      <div class="row prog">Turn ${Math.min(H.turn+1,H.total)} of ${H.total}<div class="bar"><i style="width:${pct}%"></i></div></div>
      ${side}<div class="card">${standingsHTML(hostPlayersView(), ["reveal","presult"].includes(ph) ? H.gains : H.lastGains, lead, null, ["reveal","presult"].includes(ph) || !H.lastGains ? "Standings" : "Standings · last round")}</div>
      <button class="btn sm" id="tolobby">${ic("x")} End game</button>
    </div>
  </section>${overlay}`;
  const newArea = $("#game .board-area");
  if (newArea){
    if (oldArea && oldArea.dataset.key === boardKey && !gopts.pop) newArea.replaceWith(oldArea);
    else newArea.dataset.key = boardKey;
  }
  hostDrop = false; hostPop = null;
  if (local){
    const ts = $("#ltsel"); if (ts) ts.onchange = () => { localIdeas = null; localIdeaPicked = null; onHostMsg(conns.get(leaderPid()), { t:"act", a:"topic", v:+ts.value }); };
    const cl = $("#lclue"); if (cl) cl.oninput = () => localClue = cl.value;
  }
  const on = (id, fn) => { const el = $(id); if (el) el.onclick = fn; };
  on("#drop", () => hostAction("drop"));
  on("#next", nextTurn);
  armTwoTap($("#skip"), "Tap again to skip", skipTurn);
  armTwoTap($("#tolobby"), "Tap again to end the game", () => hostAction("lobby"));
  hostTick();
}

function awardsHTML(awards, players){
  if (!awards || !awards.length) return "";
  const byPid = Object.fromEntries(players.map(p=>[p.pid,p]));
  return `<div class="awards">${awards.map(a => { const p = byPid[a.who], q = a.who2 ? byPid[a.who2] : null;
    return `<div class="award"><div class="aw-ic">${ic("award")}</div><div style="min-width:0"><div class="label" style="margin:0 0 2px">${esc(a.title)}</div>
      <div class="aw-who">${p?chipFor(p,"sm"):""}${q?chipFor(q,"sm"):""} ${esc(a.name)}</div><small class="muted">${esc(a.why)}</small></div></div>`; }).join("")}</div>`;
}
function podiumHTML(players){
  const order = players.slice().sort((a,b)=>b.score-a.score);
  const pod = (p,h,m) => p ? `<div class="pod"><div class="n">${chipFor(p,"sm")} ${esc(p.name)}</div><div class="s">${p.score}</div><div class="b" style="height:${h}px;background:${p.color};color:${textOn(p.color)}">${m}</div></div>` : "";
  return `<div class="podium">${pod(order[1],120,"2")}${pod(order[0],170,"1")}${pod(order[2],85,"3")}</div>`;
}
function renderEndScreen(){
  const order = H.players.slice().sort((a,b)=>b.score-a.score), tied = order.filter(p => p.score === order[0].score);
  $("#app").innerHTML = `<section class="landing endwrap">
    <div style="display:flex;justify-content:center">${brand()}</div>
    <div class="label" style="margin-top:26px;text-align:center">Final results</div>
    <h1 style="font-size:clamp(2rem,6vw,3.2rem);margin:0;text-align:center">${tied.length>1?`Tie: ${tied.map(p=>esc(p.name)).join(" & ")}`:`${esc(order[0].name)} wins`}</h1>
    ${podiumHTML(H.players)}
    ${awardsHTML(H.awards, H.players)}
    <div class="row" style="justify-content:center;margin-top:26px"><button class="btn primary lg" id="again">Play again</button><button class="btn lg" id="lobbyb">Back to lobby</button></div>
  </section>`;
  $("#again").onclick = () => hostAction("again");
  $("#lobbyb").onclick = () => hostAction("lobby");
}
function confetti(colors){
  for (let i=0;i<90;i++){ const c=document.createElement("div"); c.className="confetti"; c.style.left=Math.random()*100+"vw"; c.style.background=colors[i%colors.length]||"#f5b301";
    c.style.animationDuration=2.6+Math.random()*2.4+"s"; c.style.animationDelay=Math.random()*1.2+"s"; document.body.appendChild(c); setTimeout(()=>c.remove(),7000); }
}

/* =====================================================================
   PHONE
   ===================================================================== */
const PH = {
  pid: store.get("cgo.pid","session") || (() => { const id = "p" + Math.random().toString(36).slice(2,10); store.set("cgo.pid", id, "session"); return id; })(),
  name: store.get("cgo.name") || "", color: store.get("cgo.color") || null, av: store.get("cgo.av") || null, code: "",
};
let V = null, phoneLocal = false;
let phonePeer = null, phoneConn = null, phoneConnected = false, everJoined = false, phoneRetryT = null, joinTimeout = null;
let phoneKey = "", readEnd = null, leftEnd = null, phoneTickT = null, drafts = {}, dropAnim = false, hostToolsOpen = false, placeSel = null;
let ideaList = null, ideaPicked = null;   // Suggestions: the ideas on screen, and the one the player chose
// Suggestions on a phone: open/shuffle/close the ideas, and use one as your clue (Classic) or answer (Plot It)
document.addEventListener("click", e => {
  if (mode !== "phone" || !V || !V.settings || !V.settings.ideas || !V.cat) return;
  if (e.target.closest("[data-idea-open],[data-idea-more]")){ ideaList = ideasFor(V.cat.name, 6, ideaList || []); return renderPhone(); }
  if (e.target.closest("[data-idea-close]")){ ideaList = null; return renderPhone(); }
  const b = e.target.closest("[data-idea]"); if (!b) return;
  const idea = b.dataset.idea;
  if (V.phase === "read"){ drafts.clue = idea; const c = $("#clue"); if (c) c.value = idea; ideaPicked = idea; renderPhone(); }
  else if (V.phase === "plot"){
    if (V.myAnswer && V.myAnswer.locked) return toast("Tap Change to edit your answer.");
    drafts.ptext = idea; const t = $("#ptext"); if (t) t.value = idea; ideaPicked = idea;
    psend({ t:"answer", text:idea }); renderPhone();
  }
});

/* Joining takes two steps: register this phone with the PeerJS server, then open a direct link to the host.
   The first step starts as soon as the join screen shows (while the player types their name), so tapping
   Join only has to do the second. A slow link is never reported as "no game": only the server saying the
   code doesn't exist does that. */
let phoneWantConn = false, joinStart = 0, lastHostMsg = 0, phonePingT = null;
const JOIN_GIVE_UP_MS = 30000;
function ensurePhonePeer(){
  if (phonePeer && !phonePeer.destroyed){
    if (phonePeer.disconnected){ try { phonePeer.reconnect(); } catch(e){} }
    return phonePeer;
  }
  const peer = phonePeer = new Peer(PEER_OPTS);
  peer.on("open", () => { if (phonePeer === peer && phoneWantConn) openPhoneConn(); });
  peer.on("disconnected", () => setTimeout(() => { try { if (phonePeer === peer && !peer.destroyed && peer.disconnected) peer.reconnect(); } catch(e){} }, 1000));
  peer.on("error", e => {
    if (phonePeer !== peer || !phoneWantConn) return;
    if (e.type === "peer-unavailable") return noGame();
    if (!phoneConnected) scheduleRetry();
  });
  return peer;
}
function phoneConnect(){
  clearTimeout(phoneRetryT); phoneWantConn = true;
  if (!everJoined && !joinStart) joinStart = now();
  const peer = ensurePhonePeer();
  if (peer.open) openPhoneConn();
  clearInterval(phonePingT); phonePingT = setInterval(phoneHeartbeat, PING_MS);
}
function openPhoneConn(){
  if (phoneConnected && phoneConn && phoneConn.open) return;
  try { if (phoneConn) phoneConn.close(); } catch(e){}
  const c = phoneConn = phonePeer.connect(PREFIX + PH.code, { reliable:true, serialization:"json" });
  clearTimeout(joinTimeout);
  joinTimeout = setTimeout(() => { if (phoneConn === c && !c.open) joinSlow(); }, 5000);
  c.on("open", () => {
    if (phoneConn !== c) return;
    phoneConnected = true; lastHostMsg = now(); clearTimeout(joinTimeout);
    c.send({ t:"join", pid:PH.pid, dev:DEV, name:PH.name, color:PH.color, av:PH.av });
  });
  c.on("data", m => { if (phoneConn === c) onPhoneMsg(m); });
  c.on("close", () => { if (phoneConn !== c) return; phoneConnected = false; renderPhone(); scheduleRetry(); });
  c.on("error", () => {});
}
function joinSlow(){
  if (everJoined || !phoneWantConn) return;
  if (now() - joinStart > JOIN_GIVE_UP_MS){
    stopPhoneConn();
    return renderJoin(`Couldn’t reach room ${PH.code}. Make sure the host’s screen is still open, then try again. If you’re on Wi-Fi, switching to mobile data can help.`);
  }
  const b = $("#joinb"); if (b) b.textContent = "Still connecting…";
  // keep the same attempt alive (restarting would throw away the progress); check again shortly
  clearTimeout(joinTimeout); joinTimeout = setTimeout(() => { if (!phoneConnected) joinSlow(); }, 5000);
}
function noGame(){
  if (everJoined) return scheduleRetry();   // the host is probably reloading: keep trying
  stopPhoneConn();
  renderJoin(`No game found with code ${PH.code}. Check the code on the host’s screen.`);
}
function stopPhoneConn(){
  phoneWantConn = false; phoneConnected = false; joinStart = 0;
  clearTimeout(joinTimeout); clearTimeout(phoneRetryT); clearInterval(phonePingT);
  try { if (phoneConn) phoneConn.close(); } catch(e){} phoneConn = null;
}
function forceReconnect(){
  phoneConnected = false;
  try { if (phoneConn) phoneConn.close(); } catch(e){} phoneConn = null;
  renderPhone(); phoneConnect();
}
// ping the host every few seconds; if it goes quiet, the link is dead even if it still looks open
function phoneHeartbeat(){
  if (phoneLocal || !phoneWantConn) return;
  if (phoneConnected && phoneConn && phoneConn.open){
    if (everJoined && now() - lastHostMsg > STALE_MS) return forceReconnect();
    try { phoneConn.send({ t:"ping" }); } catch(e){}
  }
  if (!everJoined && joinStart && !phoneConnected && now() - joinStart > JOIN_GIVE_UP_MS) joinSlow();
}
function scheduleRetry(){ clearTimeout(phoneRetryT); phoneRetryT = setTimeout(() => { if (!phoneConnected && phoneWantConn && mode === "phone") phoneConnect(); }, everJoined ? 1500 : 2500); }
function psend(m){
  if (phoneLocal){ const c = conns.get(PH.pid); if (c) onHostMsg(c, m); return; }
  if (phoneConn && phoneConn.open) phoneConn.send(m); else toast("Reconnecting… try again in a moment");
}
function onPhoneMsg(m){
  if (!m) return;
  lastHostMsg = now();
  if (m.t === "pong") return;
  if (m.t === "error"){ if (!everJoined && !phoneLocal){ stopPhoneConn(); renderJoin(m.msg); } else toast(m.msg); return; }
  if (m.t === "kicked"){ everJoined = false; stopPhoneConn(); renderJoin("The host removed you from this game."); return; }
  if (m.t !== "state") return;
  if (!everJoined && !phoneLocal) stat("join");
  everJoined = true; joinStart = 0; mode = "phone";
  if (V && ((V.phase === "guess" && m.phase === "reveal"))) dropAnim = true;
  V = m;
  readEnd = m.readLeft !== null ? now() + m.readLeft : null;
  leftEnd = m.left !== null ? now() + m.left : null;
  const me = V.players.find(p => p.pid === V.you);
  if (me){ PH.color = me.color; PH.av = me.av; store.set("cgo.color", me.color); store.set("cgo.av", me.av); }
  if (!phoneLocal) store.set("cgo.code", V.code);
  renderPhone();
}

/* ---------- join / host-and-play setup ---------- */
function renderJoin(err, hosting){
  mode = "join";
  const code = PH.code || (location.hash.slice(1).toUpperCase().replace(/[^A-Z]/g,"").slice(0,4)) || "";
  $("#app").innerHTML = `<section class="phone">
    <div class="hero">${brand()}<p style="margin-top:10px">${hosting ? "You’ll host the game from this phone and play too." : "Join the game on the host’s screen."}</p></div>
    <form class="card stack" id="joinf">
      ${hosting ? "" : `<label class="stack" style="gap:6px"><span class="label" style="margin:0">Room code</span>
        <input type="text" id="code" value="${esc(code)}" maxlength="4" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ABCD" class="codein"></label>`}
      <label class="stack" style="gap:6px"><span class="label" style="margin:0">Your name</span>
        <input type="text" id="name" value="${esc(PH.name)}" maxlength="16" autocomplete="nickname" placeholder="Name"></label>
      ${err ? `<p class="conn" style="margin:0">${esc(err)}</p>` : ""}
      <button class="btn primary lg block" id="joinb">${hosting ? "Create room" : "Join game"} ${ic("arrowr")}</button>
    </form>
    <p class="muted" style="text-align:center;margin:0">You can pick your character and color in the lobby.</p>
    <button class="btn block" id="back">Back</button>
  </section>`;
  $("#joinf").onsubmit = e => {
    e.preventDefault();
    const n = $("#name").value.trim(); if (!n) return toast("Type your name.");
    PH.name = n; store.set("cgo.name", n);
    if (hosting){ tone(1,.01); startHosting("play", false, { name:n, color:PH.color, av:PH.av }); return; }
    const c = $("#code").value.toUpperCase().replace(/[^A-Z]/g,"");
    if (c.length !== 4) return toast("Room codes are 4 letters.");
    PH.code = c; $("#joinb").disabled = true; $("#joinb").textContent = "Joining…";
    everJoined = false; joinStart = 0; mode = "phone"; phoneConnect();
  };
  $("#back").onclick = () => { stopPhoneConn(); history.replaceState(null, "", location.pathname); renderLanding(); };
  // start talking to the connection server now, while the player types
  if (!hosting) try { ensurePhonePeer(); } catch(e){}
}

/* ---------- phone screens ----------
   Each screen is built once (its "shell"), then later updates only patch the parts that change,
   so typing in a text box isn't interrupted when someone else does something. */
function renderPhone(){
  if (mode !== "phone" || !V) return;
  const me = V.players.find(p => p.pid === V.you) || { name:PH.name, color:"#999", av:"fox", score:0 };
  const isLeader = V.leader === V.you, plot = V.settings.game === "plot";
  const role = ["lobby","end"].includes(V.phase) ? "" : isLeader ? "lead" : "play";
  const k = [V.phase, V.turn, role, V.code, V.settings.game].join("|");
  if (k !== phoneKey){
    phoneKey = k; drafts = {}; ideaList = null; ideaPicked = null;
    $("#app").innerHTML = `<section class="phone"><div id="ph-head"></div><div id="ph-host"></div><div id="ph-body" class="stack"></div></section>`;
    shellFor(role, plot);
  }
  const playing = !["lobby"].includes(V.phase), rank = rankOf(V.players, V.you);
  patch("#ph-head", `<div class="phead"><div class="me">${chipFor(me)}<span>${esc(me.name)}</span></div>
    ${!phoneConnected ? `<div class="conn">${ic("wifi")} Reconnecting…</div>`
      : playing ? `<div class="pscore"><span class="place">${ordinal(rank)} of ${V.players.length}</span> ${me.score} pts</div>` : ""}</div>`);
  updateHostCard();
  updatePhone(me, isLeader, plot);
  // standings stay at the bottom of every in-game screen (results screens have their own, with this round's points)
  const body = $("#ph-body");
  if (body && playing && !$("#stand")){
    if (!$("#stand-w")) body.insertAdjacentHTML("beforeend", `<div class="card" id="stand-w"></div>`);
    patch("#stand-w", standingsHTML(V.players, V.lastGains, V.leader, V.you, V.lastGains ? "Standings · last round" : "Standings"));
  }
  dropAnim = false;
}
const pmap = () => Object.fromEntries(V.players.map(p => [p.pid, p]));
const leaderP = () => pmap()[V.leader] || { name:"", color:"#999", av:"fox" };

function updateHostCard(){
  const box = $("#ph-host"); if (!box) return;
  if (!V.isHost){ box.innerHTML = ""; return; }
  if (V.phase === "lobby"){
    if (!box.querySelector("#hc-lobby")){
      box.innerHTML = `<div class="card stack" id="hc-lobby"><div class="label" style="margin:0">You’re hosting</div><div id="hc-join"></div>
        <div id="hc-settings"></div><div id="hc-custom"></div>
        <button class="btn primary lg block" id="hc-start"></button>
        <button class="btn block" id="hc-close">Close this room</button></div>`;
      $("#hc-start").onclick = () => psend({ t:"host", a:"start" });
      armTwoTap($("#hc-close"), "Tap again to close the room", () => psend({ t:"host", a:"close" }));
      $("#hc-custom").innerHTML = customHTML();
    }
    const qr = qrSvg(V.joinUrl);
    patch("#hc-join", `<div class="hostjoin"><div><div class="muted">Friends go to</div><div class="url sm">${esc(shortUrl())}</div><div class="muted">and enter</div><div class="code sm">${esc(V.code)}</div>
      <span class="status ${V.online?"on":""}"><i></i>${V.online?"Room open":"Connecting…"}</span></div>${qr?`<div class="qr sm">${qr}</div>`:""}</div>`);
    patch("#hc-settings", settingsHTML());
    patch("#customlist", customListHTML());
    const hc = $("#hc-custom"); if (hc && (!!H.custom.length) !== !!hc.querySelector(".customnote")) hc.innerHTML = customHTML();
    const can = V.players.length >= 3, st = $("#hc-start");
    st.disabled = !can; st.innerHTML = can ? `Start ${GAME_LABEL[V.settings.game]} with ${V.players.length} players ${ic("arrowr")}` : `Need at least 3 players (${V.players.length} joined)`;
    return;
  }
  if (V.phase === "end"){
    box.innerHTML = `<div class="card row" style="justify-content:space-between"><span class="label" style="margin:0">Host</span>
      <div class="row"><button class="btn primary" id="hc-again">Play again</button><button class="btn" id="hc-lobby">Lobby</button></div></div>`;
    $("#hc-again").onclick = () => psend({ t:"host", a:"again" });
    $("#hc-lobby").onclick = () => psend({ t:"host", a:"lobby" });
    return;
  }
  if (!box.querySelector("#hc-tools")){
    box.innerHTML = `<details class="card hosttools" id="hc-tools" ${hostToolsOpen?"open":""}><summary>${ic("menu")} Host tools · room <b>${esc(V.code)}</b></summary>
      <div class="rr" style="margin-top:10px"><button class="btn sm" id="hc-drop">End this step now</button><button class="btn sm" id="hc-skip">Skip turn</button>
      <button class="btn sm" id="hc-end" style="grid-column:1/-1">End game</button></div></details>`;
    $("#hc-tools").addEventListener("toggle", e => hostToolsOpen = e.target.open);
    $("#hc-drop").onclick = () => psend({ t:"host", a:"drop" });
    armTwoTap($("#hc-skip"), "Tap again to skip", () => psend({ t:"host", a:"skip" }));
    armTwoTap($("#hc-end"), "Tap again to end the game", () => psend({ t:"host", a:"lobby" }));
  }
}

function shellFor(role, plot){
  const b = $("#ph-body"), ph = V.phase;
  clearInterval(phoneTickT); phoneTickT = setInterval(phoneTick, 250);
  const card = (inner, cls="") => `<div class="card ${cls}">${inner}</div>`;
  if (ph === "lobby"){
    b.innerHTML = card(`<div class="label">${V.isHost ? "Lobby" : `Room ${esc(V.code)}`}</div><h1 class="ph-title">You’re in</h1><p class="muted" style="margin:0">${V.isHost ? "Start the game when everyone has joined." : "Waiting for the host to start the game."}</p>`, "hero")
      + card(`<div class="label">Your character</div><div class="avgrid" id="avs"></div><div class="label" style="margin-top:16px">Your color</div><div class="palette" id="pal"></div>`)
      + card(`<div class="label" id="pl-count"></div><div class="plist" id="plist"></div>`);
    b.addEventListener("click", e => {
      const a = e.target.closest("[data-av]"); if (a && !a.classList.contains("used")) return psend({ t:"look", av:a.dataset.av });
      const c = e.target.closest("[data-c]"); if (c && !c.classList.contains("used")) return psend({ t:"look", color:c.dataset.c });
      const k = e.target.closest("[data-kick]"); if (k && V.isHost) psend({ t:"host", a:"kick", pid:k.dataset.kick });
    });
    return;
  }
  if (ph === "end"){ b.innerHTML = card("", "result") .replace('class="card result"', 'class="card result" id="endbox"') + `<div id="awards"></div>` + card(`<div id="stand"></div>`); return; }

  if (ph === "pick" && role === "lead"){
    b.innerHTML = card(`<div class="label">${plot ? "You pick the category" : "You’re the clue giver"}</div><div id="l-cat"></div>`)
      + card(`<div id="l-grid"></div><p class="muted small" id="l-hint"></p>`, "gridcard")
      + card(`<div class="rr"><button class="btn sm" data-act="rb">${ic("shuffle")} Both scales</button><button class="btn sm" data-act="rt">${ic("dice")} New topic</button>
          ${plot ? "" : `<button class="btn sm" data-act="square" style="grid-column:1/-1">${ic("target")} New random square</button>`}</div>
          <select id="tsel" style="margin-top:10px"></select>
          <button class="btn primary lg block" data-act="lockcat" style="margin-top:12px">${ic("check")} Lock this category</button>`);
    $("#tsel").onchange = e => psend({ t:"act", a:"topic", v:+e.target.value });
    b.addEventListener("click", e => {
      const a = e.target.closest("[data-act]"); if (a){ psend({ t:"act", a:a.dataset.act }); return; }
      const c = e.target.closest(".cell"); if (c && V.settings.pick && !plot) psend({ t:"act", a:"cell", x:+c.dataset.x, y:+c.dataset.y });
    });
    return;
  }
  if (ph === "pick"){
    b.innerHTML = card(`<div class="label">Get ready</div><h1 class="ph-title" id="w-name"></h1><p class="muted" style="margin:0">is choosing the category <span class="dots"><i></i><i></i><i></i></span></p>`, "hero")
      + `<div id="rate"></div>`;
    b.addEventListener("click", e => { const s = e.target.closest("[data-star]"); if (s) psend({ t:"rate", stars:+s.dataset.star }); });
    return;
  }
  if (ph === "read"){
    b.innerHTML = card(`<div class="row" style="justify-content:space-between;align-items:flex-start;flex-wrap:nowrap"><div id="r-cat" style="min-width:0"></div><div class="timer" id="ptimer"></div></div>`)
      + card(`<div id="r-grid"></div>`, "gridcard")
      + (role === "lead" && !plot ? card(`<div class="label">Your clue</div>
          <input type="text" id="clue" maxlength="60" placeholder="Type it, or just say it out loud">
          <div id="ideabox" style="margin-top:10px"></div>
          <button class="btn primary lg block" id="sendclue" style="margin-top:10px"></button>`) : card(`<p class="muted" style="margin:0" id="r-msg"></p>`));
    const cl = $("#clue"); if (cl) cl.oninput = e => drafts.clue = e.target.value;
    // after picking an idea, the clue giver taps the grid to put their square where it belongs
    b.addEventListener("click", e => { const c = e.target.closest(".cell"); if (c && role === "lead" && !plot && ideaPicked) psend({ t:"ideasq", x:+c.dataset.x, y:+c.dataset.y }); });
    const sc = $("#sendclue"); if (sc) sc.onclick = () => psend({ t:"clue", clue: drafts.clue || "" });
    return;
  }
  if (ph === "guess" && role === "lead"){
    b.innerHTML = card(`<div class="label">Your clue is out</div><div id="gg-clue" class="big-clue"></div>`)
      + card(`<div id="gg-grid"></div>`, "gridcard")
      + card(`<div class="row" style="justify-content:space-between"><div class="label" style="margin:0" id="gg-count"></div><div class="timer" id="ptimer"></div></div>
          <button class="btn primary lg block" id="dropb" style="margin-top:12px">Drop the star</button><p class="muted small" id="gg-note" style="margin:8px 0 0"></p>`);
    $("#dropb").onclick = () => psend({ t:"drop" });
    return;
  }
  if (ph === "guess"){
    b.innerHTML = card(`<div class="row" style="justify-content:space-between;flex-wrap:nowrap"><div id="q-cat" style="min-width:0"></div><div class="timer" id="ptimer"></div></div>
        <div class="label" id="q-who" style="text-align:center;margin:14px 0 2px"></div><div id="q-clue" class="big-clue"></div><div id="q-axes" style="margin-top:12px"></div>`)
      + card(`<div id="q-grid"></div>`, "gridcard") + `<div id="q-act"></div><div id="q-bet"></div>`;
    b.addEventListener("click", e => {
      const c = e.target.closest(".cell");
      if (c){
        const mine = (V.votes||[]).find(v => v.pid === V.you);
        if (mine && mine.locked) return toast("Tap Change to move your vote.");
        if (c.classList.contains("taken")) return toast("Someone already has that square.");
        return psend({ t:"vote", x:+c.dataset.x, y:+c.dataset.y });
      }
      if (e.target.closest("#lockb")) return psend({ t:"lock" });
      if (e.target.closest("#unlockb")) return psend({ t:"unlock" });
      const bet = e.target.closest("[data-bet]"); if (bet) return psend({ t:"bet", on: bet.dataset.bet === "none" ? null : bet.dataset.bet });
    });
    return;
  }
  if (ph === "reveal"){
    b.innerHTML = card(`<div id="rv-box"></div>`, "result rvwait") + card(`<div id="rv-grid"></div>`, "gridcard") + `<div id="rv-next"></div>` + card(`<div id="stand"></div>`);
    b.addEventListener("click", e => { if (e.target.closest("#nextb")) psend({ t:"next" }); });
    return;
  }
  const head = id => card(`<div class="row" style="justify-content:space-between;align-items:flex-start;flex-wrap:nowrap"><div id="${id}" style="min-width:0"></div><div class="timer" id="ptimer"></div></div>`);
  if (ph === "plot"){
    const fixed = V.squares !== "free";
    b.innerHTML = head("p-cat")
      + card(`<div id="p-sq"></div><input type="text" id="ptext" maxlength="40" placeholder="${fixed ? "Something that belongs on your square" : "Name something that fits"}" autocomplete="off">
          <div id="ideabox" style="margin-top:10px"></div>
          <p class="muted small" style="margin:8px 0 0">${fixed ? "Everyone else will try to place it, so make it findable. You score when they land close." : "Then tap the square where it belongs. Everyone else will try to find it."}</p>`)
      + card(`<div id="p-grid"></div>`, "gridcard") + `<div id="p-act"></div>`;
    const t = $("#ptext"); let tT;
    t.oninput = e => { drafts.ptext = e.target.value; clearTimeout(tT); tT = setTimeout(() => psend({ t:"answer", text:drafts.ptext }), 350); };
    b.addEventListener("click", e => {
      const c = e.target.closest(".cell");
      if (c && !fixed){ if (V.myAnswer && V.myAnswer.locked) return toast("Tap Change to edit your answer."); return psend({ t:"answer", text: drafts.ptext ?? (V.myAnswer && V.myAnswer.text) ?? "", x:+c.dataset.x, y:+c.dataset.y }); }
      if (e.target.closest("#plockb")){ if (drafts.ptext !== undefined) psend({ t:"answer", text:drafts.ptext }); return psend({ t:"plock" }); }
      if (e.target.closest("#punlockb")) return psend({ t:"punlock" });
      if (e.target.closest("#pdropb")) return psend({ t:"drop" });
    });
    return;
  }
  if (ph === "place"){
    placeSel = null;
    b.innerHTML = head("g-cat") + card(`<div id="g-pick"></div>`, "placer") + card(`<div id="g-grid"></div>`, "gridcard") + `<div id="g-act"></div>`;
    b.addEventListener("click", e => {
      const ch = e.target.closest("[data-pick]"); if (ch){ placeSel = ch.dataset.pick; return renderPhone(); }
      const c = e.target.closest(".cell");
      if (c){
        if (V.myLocked) return toast("Tap Change to move your answers.");
        if (!placeSel) return toast("Pick an answer first.");
        const on = placeSel, x = +c.dataset.x, y = +c.dataset.y;
        V.myGuesses = { ...V.myGuesses, [on]: [x, y] };   // show it right away; the host confirms
        const next = V.answers.find(a => !a.mine && !V.myGuesses[a.id]); if (next) placeSel = next.id;
        psend({ t:"guess", on, x, y }); return renderPhone();
      }
      if (e.target.closest("#glockb")) return psend({ t:"glock" });
      if (e.target.closest("#gunlockb")) return psend({ t:"gunlock" });
      if (e.target.closest("#gdropb")) return psend({ t:"drop" });
    });
    return;
  }
  if (ph === "preveal"){
    b.innerHTML = card(`<div id="pv-box"></div>`, "result") + card(`<div id="pv-grid"></div>`, "gridcard") + `<div id="pv-next"></div>`;
    b.addEventListener("click", e => { if (e.target.closest("#pvnextb")) psend({ t:"drop" }); });
    return;
  }
  if (ph === "presult"){
    b.innerHTML = card(`<div id="pr-box"></div>`, "result") + card(`<div id="pr-grid"></div>`, "gridcard") + card(`<div id="pr-list"></div>`) + `<div id="rv-next"></div>` + card(`<div id="stand"></div>`);
    b.addEventListener("click", e => { if (e.target.closest("#nextb")) psend({ t:"next" }); });
  }
}

function phoneTick(){
  const el = $("#ptimer"); if (!el || !V) return;
  const end = V.phase === "read" ? readEnd : leftEnd;
  if (!end){ el.textContent = ""; }
  else { const left = end - now(); el.textContent = secs(left) + "s"; el.classList.toggle("low", left < 6000); }
  const sc = $("#sendclue");
  if (sc){ const left = readEnd ? readEnd - now() : 0; sc.disabled = left > 0; sc.innerHTML = left > 0 ? `Send clue in ${secs(left)}s` : `Send clue &amp; open voting ${ic("arrowr")}`; }
}

function nextButton(me, isLeader){
  const last = V.turn >= V.total - 1, nx = pmap()[V.next], mine = V.next === V.you;
  return mine || isLeader || V.isHost
    ? `<button class="btn primary lg block" id="nextb">${last ? "Show final results" : mine ? (V.settings.game==="plot" ? "Start my turn picking" : "Start my turn as clue giver") : `Next: ${esc(nx?nx.name:"")}`} ${ic("arrowr")}</button>`
    : `<div class="card muted" style="text-align:center">${last ? "Final results are coming up." : `${esc(nx?nx.name:"")} is up next.`}</div>`;
}

function updatePhone(me, isLeader, plot){
  const ph = V.phase, players = pmap(), L = leaderP(), cat = V.cat;
  if (ph === "lobby"){
    const others = V.players.filter(p => p.pid !== V.you);
    patch("#avs", AV_KEYS.map(a => `<button data-av="${a}" class="${a===me.av?"cur":""} ${others.some(p=>p.av===a)?"used":""}" style="--pc:${me.color};--fg:${textOn(me.color)}" aria-label="${a}">${avSvg(a)}</button>`).join(""));
    patch("#pal", COLORS.map(c => `<button data-c="${c}" class="${c===me.color?"cur":""} ${others.some(p=>p.color===c)?"used":""}" style="background:${c}" aria-label="Color ${c}"></button>`).join(""));
    patch("#pl-count", `Players · ${V.players.length}`);
    patch("#plist", V.players.map(p => `<div class="pl ${p.online?"":"off"}">${chipFor(p)}${esc(p.name)}<span class="st">${p.pid===V.you?"you":p.pid===V.hostPid?"host":""}</span>
      ${V.isHost && p.pid !== V.you ? `<button class="kick" data-kick="${p.pid}" aria-label="Remove ${esc(p.name)}">${ic("x")}</button>` : ""}</div>`).join(""));
    return;
  }
  if (ph === "end"){
    const order = V.players.slice().sort((a,b)=>b.score-a.score), rank = order.findIndex(p=>p.pid===V.you) + 1;
    patch("#endbox", `<div class="label">Final results</div><div class="pts">#${rank}</div><p class="muted" style="margin:6px 0 0">${me.score} points · ${esc(order[0].name)} wins</p>`);
    patch("#awards", V.awards && V.awards.length ? `<div class="card"><div class="label">Awards</div>${awardsHTML(V.awards, V.players)}</div>` : "");
    patch("#stand", standingsHTML(V.players, null, null, V.you));
    return;
  }
  if (ph === "pick" && isLeader){
    patch("#l-cat", topicHTML(cat) + `<div style="margin-top:10px">${axesHTML(cat)}</div>`);
    patch("#l-grid", gridHTML({ cat, target: plot ? null : V.target, items:[], mode:"plain", edit:true, clickable: V.settings.pick && !plot }));
    patch("#l-hint", plot ? "Shuffle a scale with the buttons on the grid’s edges. When it looks good, lock it in and everyone gets to read it."
                          : `Your secret square is <b>${V.target[0]}, ${V.target[1]}</b>.${V.settings.pick?" Tap the grid to move it.":""} Nobody sees the category until you lock it in.`);
    const ts = $("#tsel");
    if (ts && ts.dataset.t !== cat.name){ ts.innerHTML = (V.topics||[]).map((t,i)=>`<option value="${i}" ${t===cat.name?"selected":""}>${esc(t)}</option>`).join(""); ts.dataset.t = cat.name; }
    return;
  }
  if (ph === "pick"){
    patch("#w-name", `${chipFor(L)} <span style="color:${L.color}">${esc(L.name)}</span>`);
    patch("#rate", V.rate ? `<div class="card"><div class="label">While you wait: rate the last clue</div>
      <div class="big-clue left" style="margin-bottom:10px">${V.rate.clue ? `“${esc(V.rate.clue)}”` : `<span class="muted" style="font-size:1rem">${esc((players[V.rate.giver]||{}).name||"")}’s spoken clue</span>`}</div>
      <div class="stars">${[1,2,3].map(s=>`<button data-star="${s}" class="${V.rate.mine>=s?"on":""}" aria-label="${s} stars">${ic("star2")}</button>`).join("")}</div>
      <p class="muted small" style="margin:8px 0 0">The best-rated clue wins Clue of the Night.</p></div>`
      : `<div class="card muted">Think about what’s coming: a topic and two scales. ${plot ? "You’ll each name something and place it." : "Then a clue."}</div>`);
    return;
  }
  if (ph === "read"){
    patch("#r-cat", topicHTML(cat) + `<div style="margin-top:10px">${axesHTML(cat)}</div>`);
    patch("#r-grid", gridHTML({ cat, target: isLeader && !plot ? V.target : null, items:[], mode:"plain", clickable: isLeader && !plot && !!ideaPicked }));
    if (isLeader && !plot) patch("#ideabox", !V.settings.ideas ? "" : ideaBoxHTML(cat.name, ideaList,
      ideaPicked ? `Now tap the grid to put “${esc(ideaPicked)}” where it belongs. Your secret square moves there.` : "Tap one to use it as your clue."));
    const m = $("#r-msg"); if (m) m.textContent = plot ? "Plotting starts when the timer ends. Think of something that fits." : `${L.name} sends the clue when the timer ends. Voting opens then.`;
    phoneTick();
    return;
  }
  if (ph === "guess" && isLeader){
    const n = V.players.length - 1;
    patch("#gg-clue", V.clue ? esc(V.clue) : `<span class="muted" style="font-size:1rem">Say your clue out loud</span>`);
    patch("#gg-grid", gridHTML({ cat, target:V.target, items: voteItems(true), mode:"plain" }));
    patch("#gg-count", `${V.voteCount}/${n} voted · ${V.lockCount} locked`);
    const d = $("#dropb"); if (d) d.disabled = !V.allPlaced;
    patch("#gg-note", V.allPlaced ? "Everyone has voted. You can drop the star now, or wait for everyone to lock in." : "You can drop the star once everyone has placed a vote. It drops by itself when everyone locks in.");
    return;
  }
  if (ph === "guess"){
    const mine = (V.votes||[]).find(v => v.pid === V.you), mode_ = V.settings.vote;
    patch("#q-cat", topicSmall(cat));
    patch("#q-who", `Clue from ${esc(L.name)} · ${VOTE_INFO[mode_][0]} voting`);
    patch("#q-clue", V.clue ? esc(V.clue) : `<span class="muted" style="font-size:1rem">Listen for the clue</span>`);
    patch("#q-axes", axesHTML(cat));
    const blocked = mode_ === "claim" ? new Set((V.votes||[]).filter(v => v.pid !== V.you).map(v => v.x+","+v.y)) : null;
    patch("#q-grid", gridHTML({ cat, items: voteItems(false), mode:"plain", clickable: !(mine && mine.locked), blocked }));
    let act;
    if (!mine) act = `<div class="card muted">Tap a square to vote.${mode_==="claim"?" Squares other people are on are blocked.":mode_==="secret"?" Nobody can see your vote until the star drops.":""}</div>`;
    else if (!mine.locked) act = `<button class="btn primary lg block" id="lockb">${ic("check")} Lock in ${mine.x}, ${mine.y}</button><p class="muted small" style="text-align:center;margin:6px 0 0">Tap another square to move your vote.</p>`;
    else act = `<div class="card row" style="justify-content:space-between"><span class="badge ok">${ic("check")} Locked in at ${mine.x}, ${mine.y}</span><button class="btn sm" id="unlockb">Change</button></div>`;
    patch("#q-act", act);
    const others = V.players.filter(p => p.pid !== V.you && p.pid !== V.leader);
    patch("#q-bet", mine && mine.locked && others.length ? `<div class="card"><div class="label">Side bet: who will be closest?</div>
      <div class="betlist">${others.map(p=>`<button data-bet="${p.pid}" class="${V.myBet===p.pid?"on":""}">${chipFor(p,"sm")}${esc(p.name)}</button>`).join("")}
      <button data-bet="none" class="${V.myBet===null?"on":""}">No bet</button></div><p class="muted small" style="margin:8px 0 0">Right call: +${RULES.classic.betWin} point.</p></div>` : "");
    return;
  }
  if (ph === "reveal"){
    const mine = (V.votes||[]).find(v => v.pid === V.you), gain = (V.gains && V.gains[V.you]) || 0;
    let line;
    if (isLeader) line = `${V.bonus ? `Includes a +${V.bonus} bonus for everyone landing close. ` : ""}Points for votes near your square.`;
    else if (!mine) line = "You didn’t vote this time.";
    else { const d = cheb([mine.x,mine.y], V.target); line = d===0 ? "Exact square!" : d===1 ? "One square away." : d===2 ? "Two squares away." : "Not close this time."; }
    if (V.betWinners && V.betWinners.includes(V.you)) line += ` Your side bet paid off (+${RULES.classic.betWin}).`;
    patch("#rv-box", `<div class="label">Answer ${V.target[0]}, ${V.target[1]}</div><div class="pts" style="color:${gain?"var(--ok)":"var(--faint)"}">+${gain}</div><p class="muted" style="margin:6px 0 0">${line}</p>`);
    const rb = $("#rv-box"); if (rb && rb.parentElement) rb.parentElement.style.animationDelay = (revealImpact(V.target)/1000 + .25) + "s";
    const rg = $("#rv-grid"); if (rg && !rg.dataset.done){ rg.innerHTML = gridHTML({ cat, target:V.target, items: voteItems(false), mode:"reveal", drop:true }); rg.dataset.done = "1"; }
    patch("#rv-next", nextButton(me, isLeader));
    patch("#stand", standingsHTML(V.players, V.gains, V.leader, V.you));
    return;
  }
  if (ph === "plot"){
    const a = V.myAnswer, fixed = V.squares !== "free";
    patch("#p-cat", topicHTML(cat) + `<div style="margin-top:10px">${axesHTML(cat)}</div>`);
    patch("#p-sq", fixed && a ? `<div class="mysq"><span class="smark"></span><div><div class="label" style="margin:0">Your secret square</div><div class="c">${a.x}, ${a.y}</div></div></div>`
                              : `<div class="label">Your answer</div>`);
    const t = $("#ptext"); if (t && document.activeElement !== t && drafts.ptext === undefined && a) t.value = a.text || "";
    if (t) t.disabled = !!(a && a.locked);
    patch("#ideabox", !V.settings.ideas || (a && a.locked) ? "" : ideaBoxHTML(cat.name, ideaList,
      ideaPicked ? (fixed ? `Using “${esc(ideaPicked)}”. Lock it in when you’re happy.` : `Now tap the grid to place “${esc(ideaPicked)}” where it belongs.`)
                 : fixed ? "Tap one to use it as your answer." : "Tap one to use it, then tap the grid to place it."));
    // fixed squares: show the square with the answer frame; free: show where you put it
    patch("#p-grid", fixed ? gridHTML({ cat, target: a && a.x ? [a.x, a.y] : null, items:[], mode:"plain" })
      : gridHTML({ cat, items: a && a.x ? [{ x:a.x, y:a.y, color:me.color, html:`<span class="nm">${avSvg(me.av)}</span>`, mine:true, tentative:!a.locked }] : [], mode:"plain", clickable: !(a && a.locked) }));
    const text = drafts.ptext ?? (a && a.text) ?? "";
    let act;
    if (a && a.locked) act = `<div class="card row" style="justify-content:space-between"><span class="badge ok">${ic("check")} “${esc(a.text)}” at ${a.x}, ${a.y}</span><button class="btn sm" id="punlockb">Change</button></div>`;
    else act = `<button class="btn primary lg block" id="plockb" ${text.trim() && a && a.x ? "" : "disabled"}>${ic("check")} Lock in my answer</button>`;
    if (isLeader || V.isHost) act += `<button class="btn block" id="pdropb" style="margin-top:8px" ${V.allPlaced || V.isHost ?"":"disabled"}>Start placing now</button>
      <p class="muted small" style="text-align:center;margin:6px 0 0">${V.answerCount}/${V.plotterCount || V.players.length} locked in.</p>`;
    patch("#p-act", act);
    const pl = $("#plockb"); if (pl && t) t.oninput = (e => { drafts.ptext = e.target.value; pl.disabled = !(e.target.value.trim() && a && a.x); clearTimeout(t._tt); t._tt = setTimeout(() => psend({ t:"answer", text:drafts.ptext }), 350); });
    return;
  }
  if (ph === "place"){
    patch("#g-cat", topicHTML(cat) + `<div style="margin-top:10px">${axesHTML(cat)}</div>`);
    const todo = V.answers.filter(a => !a.mine), G = V.myGuesses || {};
    if (!placeSel || !todo.some(a => a.id === placeSel)) placeSel = (todo.find(a => !G[a.id]) || todo[0] || {}).id || null;
    const sel = todo.find(a => a.id === placeSel), done = todo.filter(a => G[a.id]).length;
    patch("#g-pick", `<div class="label" style="margin:0 0 4px">${V.myLocked ? "Locked in" : sel ? `Place answer ${sel.n} of ${V.answers.length}` : "Nothing to place"}</div>
      <div class="pick-ans">${sel ? `“${esc(sel.text)}”` : ""}</div>
      <div class="pickrow">${V.answers.map(a => `<button data-pick="${a.id}" class="${a.mine?"mine":""} ${G[a.id]?"set":""} ${a.id===placeSel?"on":""}" ${a.mine?"disabled":""} style="${a.mine?`background:${me.color};color:${textOn(me.color)}`:""}" aria-label="Answer ${a.n}">${a.mine ? avSvg(me.av) : a.n}</button>`).join("")}</div>
      <p class="muted small" style="margin:8px 0 0">Tap a number to pick an answer, then tap the grid.${V.myAnswer ? " Your own answer is on the board for reference." : ""}</p>`);
    const items = todo.filter(a => G[a.id]).map(a => ({ x:G[a.id][0], y:G[a.id][1], color: a.id === placeSel ? "#111318" : "#5b6574", html:`<span class="nm"><b>${a.n}</b></span>`, mine: a.id === placeSel }));
    if (V.myAnswer) items.push({ x:V.myAnswer.x, y:V.myAnswer.y, color:me.color, html:`<span class="nm">${avSvg(me.av)}</span>` });
    patch("#g-grid", gridHTML({ cat, items, mode:"plain", clickable: !V.myLocked }));
    let act = V.myLocked
      ? `<div class="card row" style="justify-content:space-between"><span class="badge ok">${ic("check")} ${done}/${todo.length} placed and locked</span><button class="btn sm" id="gunlockb">Change</button></div>`
      : `<button class="btn primary lg block" id="glockb" ${done ? "" : "disabled"}>${ic("check")} ${done < todo.length ? `Lock in (${done}/${todo.length} placed)` : "Lock in my answers"}</button>`;
    if (isLeader || V.isHost) act += `<button class="btn block" id="gdropb" style="margin-top:8px" ${V.allGuessed || V.isHost ? "" : "disabled"}>Start the reveal</button>
      <p class="muted small" style="text-align:center;margin:6px 0 0">${V.lockCount}/${V.placerCount} locked in.</p>`;
    patch("#g-act", act);
    return;
  }
  if (ph === "preveal"){
    const k = V.rstep, r = V.revealed[k], ans = V.answers.find(a => a.id === r.id) || { text:"" }, au = players[r.id] || { name:"?", color:"#5b6574", av:"fox" };
    const imp = revealImpact([r.x, r.y], RULES.plotPre) / 1000, mine = r.id === V.you, d = r.dist[V.you], gain = (r.gains||{})[V.you] || 0;
    const line = mine ? `That’s yours! ${Object.keys(r.guesses).filter(q => r.dist[q] <= 1).length} of ${Object.keys(r.guesses).length} landed close.${r.bonus ? ` Bonus +${r.bonus}.` : ""}`
      : d === undefined ? "You didn’t place this one." : d === 0 ? "Exact square!" : d === 1 ? "One square away." : d === 2 ? "Two squares away." : `${d} squares away.`;
    const box = $("#pv-box"), key = "s" + k;
    if (box && box.dataset.k !== key){
      box.dataset.k = key;
      box.innerHTML = `<div class="label">Answer ${k+1} of ${V.answers.length}</div><div class="pick-ans big">“${esc(ans.text)}”</div>
        <div class="late-in" style="animation-delay:${imp+.1}s"><div class="byline">${chipFor(au,"sm")} by ${esc(au.name)} · ${r.x}, ${r.y}</div>
        <div class="pts" style="color:${gain?"var(--ok)":"var(--faint)"}">+${gain}</div><p class="muted" style="margin:4px 0 0">${line}</p></div>`;
      const pm = pmap();
      $("#pv-grid").innerHTML = gridHTML({ cat, target:[r.x, r.y], items: plotMapItems(V.revealed.map(q => ({ id:q.id, x:q.x, y:q.y, guesses:q.guesses })), id => (V.answers.find(a => a.id === id)||{}).text || "", pm, k, true), mode:"reveal", drop:true, pre:RULES.plotPre });
    }
    patch("#pv-next", (isLeader || V.isHost) ? `<button class="btn primary lg block" id="pvnextb">${k >= V.answers.length-1 ? "Round results" : "Next answer"} ${ic("arrowr")}</button>`
      : `<p class="muted small" style="text-align:center;margin:0">The next answer comes up by itself.</p>`);
    return;
  }
  if (ph === "presult"){
    const gains = V.roundGains || V.gains || {}, gain = gains[V.you] || 0, pm = pmap();
    const mineR = (V.revealed||[]).find(r => r.id === V.you);
    const authorPts = mineR ? (mineR.gains[V.you]||0) : 0;
    patch("#pr-box", `<div class="label">This round</div><div class="pts" style="color:${gain?"var(--ok)":"var(--faint)"}">+${gain}</div>
      <p class="muted" style="margin:6px 0 0">${mineR ? `${authorPts} from people finding your answer, ${gain - authorPts} from your guesses.` : (V.answers||[]).length ? "Your points came from your guesses." : "Not enough answers this round."}</p>`);
    const pg = $("#pr-grid");
    if (pg && !pg.dataset.done){ pg.innerHTML = gridHTML({ cat, items: plotMapItems((V.revealed||[]).map(r => ({ id:r.id, x:r.x, y:r.y, guesses:{} })), () => "", pm, -1, true), mode:"plain" }); pg.dataset.done = "1"; }
    patch("#pr-list", `<div class="label">The answers</div>` + (V.revealed||[]).map(r => { const p = pm[r.id], a = (V.answers||[]).find(x => x.id === r.id) || {};
      const ds = Object.values(r.dist), avg = ds.length ? ds.reduce((s,c)=>s+c,0)/ds.length : null;
      return `<div class="sr">${p?chipFor(p,"sm"):"<div></div>"}<div class="nm" style="grid-column:span 2">${esc(a.text||"")}<small>${p?esc(p.name):""} · ${r.x}, ${r.y}</small></div>
        <span class="badge">${avg === null ? "no guesses" : `avg ${avg.toFixed(1)} away`}</span><div class="sc">+${r.gains[r.id]||0}</div></div>`; }).join(""));
    patch("#rv-next", nextButton(me, isLeader));
    patch("#stand", standingsHTML(V.players, V.gains, V.leader, V.you));
  }
}
function voteItems(forLeader){
  const players = pmap();
  return (V.votes||[]).filter(v => players[v.pid]).map(v => { const p = players[v.pid];
    return { x:v.x, y:v.y, color:p.color, html:`<span class="nm">${avSvg(p.av)}</span>`, mine: v.pid === V.you, tentative: !v.locked }; });
}

/* =====================================================================
   ONE DEVICE (pass and play)
   The same host engine runs with every player plugged in locally. The clue giver takes the device
   to see the secret square, then it goes in the middle: tap your name, tap a square.
   ===================================================================== */
let localActive = null, localShownTurn = -1, localClue = "", localIdeas = null, localIdeaPicked = null;
const localConn = pid => ({ pid, open:true, local:true, send: m => { if (m && m.t === "error") toast(m.msg); }, close(){} });
function startLocal(resume){
  hostKind = "local"; mode = "host";
  if (!resume){ H = freshHost(); H.code = "LOCAL"; stat("host-local"); } else upgradeSaved();
  H.settings.game = "classic";
  conns.clear(); H.players.forEach(p => conns.set(p.pid, localConn(p.pid)));
  store.set("cgo.hostKind", "local"); saveHost(); requestWake();
  clearInterval(hostTickT); hostTickT = setInterval(hostTick, 250);
  hostBroadcast();
}
function localAddPlayer(raw){
  const name = String(raw || "").trim().slice(0,16);
  if (!name) return toast("Type a name.");
  if (H.players.length >= 12) return toast("12 players max.");
  if (H.players.some(p => p.name.toLowerCase() === name.toLowerCase())) return toast(`${name} is already playing.`);
  const p = { pid:"L" + Math.random().toString(36).slice(2,9), name, color:freeColor(), av:freeAv(), score:0 };
  H.players.push(p); conns.set(p.pid, localConn(p.pid)); sfx.join(); hostBroadcast();
}
function localCycle(pid, field){
  const p = P(pid); if (!p) return;
  const list = field === "av" ? AV_KEYS : [...new Set(DEFAULT_ORDER.concat(COLORS))];
  const used = new Set(H.players.filter(q => q !== p).map(q => q[field]));
  const i = list.indexOf(p[field]);
  for (let k=1; k<=list.length; k++){ const v = list[(i+k) % list.length]; if (!used.has(v)){ p[field] = v; break; } }
  hostBroadcast();
}
function renderLocalLobby(){
  if (!$("#local-shell")){
    $("#app").innerHTML = `<section class="lobby" id="local-shell">
      <div class="stack" style="min-width:0">
        <div class="card"><div class="row" style="justify-content:space-between;flex-wrap:nowrap">${brand()}<span class="badge">One device</span></div>
          <p class="muted" style="margin:10px 0 14px;line-height:1.45">Add everyone who’s playing. Each turn, pass this device to the clue giver so they can see the secret square, then set it in the middle for guessing.</p>
          <form class="row" id="laddf" style="flex-wrap:nowrap"><input type="text" id="lname" maxlength="16" placeholder="Player name" autocomplete="off" enterkeyhint="done"><button class="btn primary" type="submit">${ic("plus")} Add</button></form>
          <div class="label" id="lpcount" style="margin-top:16px"></div><div class="plist" id="lplayers"></div>
          <p class="muted small" style="margin:8px 0 0">Tap a character or a color to change it.</p></div>
        <button class="btn primary lg block" id="start"></button>
        <button class="btn block" id="endhost">Quit</button>
      </div>
      <div class="stack" style="min-width:0">
        <div class="card"><div class="label">Settings</div><div id="lsettings"></div></div>
        <div class="card" id="lcustom"></div>
      </div></section>`;
    $("#laddf").onsubmit = e => { e.preventDefault(); const inp = $("#lname"); localAddPlayer(inp.value); inp.value = ""; inp.focus(); };
    $("#start").onclick = () => { tone(1,.01); hostAction("start"); };
    armTwoTap($("#endhost"), "Tap again to quit", closeRoom);
    $("#lplayers").addEventListener("click", e => {
      const k = e.target.closest("[data-kick]"); if (k) return kickPlayer(k.dataset.kick);
      const a = e.target.closest("[data-restyle]"); if (a) return localCycle(a.dataset.restyle, "av");
      const c = e.target.closest("[data-recolor]"); if (c) return localCycle(c.dataset.recolor, "color");
    });
    $("#lcustom").innerHTML = customHTML();
  }
  patch("#lpcount", `Players · ${H.players.length}/12`);
  patch("#lplayers", H.players.map(p => `<div class="pl"><button class="restyle" data-restyle="${p.pid}" aria-label="Change ${esc(p.name)}’s character">${chipFor(p)}</button>${esc(p.name)}
      <button class="swatch" data-recolor="${p.pid}" style="background:${p.color}" aria-label="Change ${esc(p.name)}’s color"></button>
      <button class="kick" data-kick="${p.pid}" aria-label="Remove ${esc(p.name)}">${ic("x")}</button></div>`).join("")
    || `<div class="empty">No players yet. Add at least 2.</div>`);
  patch("#lsettings", settingsHTML());
  patch("#customlist", customListHTML());
  const lc = $("#lcustom"); if (lc && (!!H.custom.length) !== !!lc.querySelector(".customnote")) lc.innerHTML = customHTML();
  const can = H.players.length >= 2, st = $("#start");
  st.disabled = !can; st.innerHTML = can ? `Start with ${H.players.length} players ${ic("arrowr")}` : "Add at least 2 players";
}
const passOverlay = L => `<div class="overlay"><div class="ov-in"><div class="ov-ic">${ic("eyeoff")}</div>
  <div class="label" style="margin:0">Everyone else, look away</div>
  <h1 style="color:${L.color}">${chipFor(L)} ${esc(L.name)}</h1>
  <p class="muted">Take the device. You’re the clue giver this turn.</p>
  <button class="btn primary lg" id="lshow">${ic("eye")} Show me the secret square</button>
  <button class="btn sm" id="lskip">Skip ${esc(L.name)}’s turn</button></div></div>`;
function localPickSide(L){
  const topics = allTopics();
  return `<div class="card"><div class="label">${esc(L.name)} · your secret square</div>
    <div class="secret"><span class="smark"></span><div class="c">${H.target[0]}, ${H.target[1]}</div>
      <button class="btn sm" data-lact="square" style="margin-left:auto">${ic("shuffle")} New square</button></div>
    <p class="muted small" style="margin:10px 0;line-height:1.45">${H.settings.pick ? "Tap the grid to move your square. " : ""}Shuffle the topic or scales until you like them, think of something that belongs on your square, then hide it and say your clue.</p>
    <div class="rr"><button class="btn sm" data-lact="rb">${ic("shuffle")} Both scales</button><button class="btn sm" data-lact="rt">${ic("dice")} New topic</button></div>
    <select id="ltsel" style="margin-top:8px">${topics.map((t,i)=>`<option value="${i}" ${i===H.cat.t?"selected":""}>${esc(t.name)}</option>`).join("")}</select>
    <input type="text" id="lclue" maxlength="60" placeholder="Type the clue (optional)" value="${esc(localClue)}" style="margin-top:8px">
    ${H.settings.ideas ? `<div style="margin-top:8px">${ideaBoxHTML(allTopics()[H.cat.t].name, localIdeas,
      localIdeaPicked ? `Now tap the grid to put “${esc(localIdeaPicked)}” where it belongs. Your square moves there.` : "Tap one to use it as your clue.")}</div>` : ""}
    <button class="btn primary lg block" id="lgo" style="margin-top:12px">${ic("eyeoff")} Hide square &amp; start guessing</button></div>`;
}
function localGuessSide(timer){
  const S = H.settings, gs = guesserPids(), done = gs.filter(q => H.votes[q]).length, secret = S.vote === "secret";
  if (!gs.includes(localActive)) localActive = gs.find(q => !H.votes[q]) || gs[0];
  return `<div class="card">
    <div class="row" style="justify-content:space-between;margin-bottom:6px"><div class="label" style="margin:0">Guessing · ${done}/${gs.length}</div>${H.deadline ? timer : ""}</div>
    <p class="muted small" style="margin:0 0 10px;line-height:1.45">Tap your name, then tap a square. Tap another square to move it.${S.vote==="claim" ? " One player per square." : ""}${secret ? " Guesses stay hidden until the reveal." : ""}</p>
    <div class="gl">${gs.map(q => { const p = P(q), v = H.votes[q];
      const st = v ? (secret ? `${ic("check")} In` : `${ic("check")} ${v.x}, ${v.y}`) : q === localActive ? "Tap a square" : "Waiting";
      return `<button class="gp ${q===localActive?"active":""} ${v?"done":""}" data-gp="${q}" style="--pc:${p.color}">${chipFor(p,"sm")}<span class="gn">${esc(p.name)}</span><span class="st">${st}</span></button>`; }).join("")}</div>
    <button class="btn primary lg block" id="drop" style="margin-top:12px" ${done?"":"disabled"}>${done < gs.length ? `Reveal early (${done}/${gs.length})` : "Reveal the answer"}</button></div>`;
}
function localStartGuessing(){
  if (H.phase !== "pick") return;
  const S = H.settings;
  Object.assign(H, { phase:"guess", clue:localClue.trim().slice(0,60), votes:{}, bets:{}, readUntil:null, deadline: S.limit ? now() + S.limit*1000 : null });
  localActive = null; localClue = ""; sfx.go(); hostBroadcast();
}
document.addEventListener("click", e => {
  if (hostKind !== "local" || !H) return;
  const lead = conns.get(leaderPid());
  if (e.target.closest("#lshow")){ localShownTurn = H.turn; return renderHostScreen(); }
  if (e.target.closest("#lskip")) return skipTurn();
  if (H.phase === "pick"){
    if (e.target.closest("#lgo")){ const cl = $("#lclue"); if (cl) localClue = cl.value; return localStartGuessing(); }
    // Suggestions
    const name = allTopics()[H.cat.t].name;
    if (e.target.closest("[data-idea-open],[data-idea-more]")){ const cl = $("#lclue"); if (cl) localClue = cl.value; localIdeas = ideasFor(name, 6, localIdeas || []); return renderHostScreen(); }
    if (e.target.closest("[data-idea-close]")){ localIdeas = null; return renderHostScreen(); }
    const idea = e.target.closest("[data-idea]");
    if (idea){ localClue = idea.dataset.idea; localIdeaPicked = idea.dataset.idea; return renderHostScreen(); }
    const a = e.target.closest("[data-lact],[data-act]");
    if (a){ const cl = $("#lclue"); if (cl) localClue = cl.value;
      if (a.dataset.lact === "rt" || a.dataset.act === "rt") { localIdeas = null; localIdeaPicked = null; }   // new topic, new ideas
      return onHostMsg(lead, { t:"act", a: a.dataset.lact || a.dataset.act }); }
    const cell = e.target.closest(".cell");
    if (cell && (H.settings.pick || localIdeaPicked)){ const cl = $("#lclue"); if (cl) localClue = cl.value;
      return onHostMsg(lead, H.settings.pick ? { t:"act", a:"cell", x:+cell.dataset.x, y:+cell.dataset.y } : { t:"ideasq", x:+cell.dataset.x, y:+cell.dataset.y }); }
    return;
  }
  if (H.phase === "guess"){
    const gp = e.target.closest("[data-gp]"); if (gp){ localActive = gp.dataset.gp; return renderHostScreen(); }
    const cell = e.target.closest(".cell"); if (!cell) return;
    const who = localActive; if (!who) return toast("Tap your name first.");
    const had = !!H.votes[who];
    onHostMsg(conns.get(who), { t:"vote", x:+cell.dataset.x, y:+cell.dataset.y });
    // first guess placed: hand the board to the next person who hasn't guessed
    if (H.votes[who] && !had){ const nxt = guesserPids().find(q => !H.votes[q]); if (nxt) localActive = nxt; }
    renderHostScreen();
  }
});

/* =====================================================================
   LANDING
   ===================================================================== */
let mode = "landing";   // landing | host | join | phone
function renderLanding(){
  mode = "landing";
  const saved = store.get("cgo.host"), savedKind = store.get("cgo.hostKind");
  $("#app").innerHTML = `<section class="landing">
    ${brand()}
    <p class="lead">Give a clue, find the square. Play on everyone’s phones, or pass one device around.</p>
    <div class="choices">
      <button class="choice" id="hostb"><div class="ic">${ic("tv2")}</div><b>Host on a big screen</b><span>An iPad or TV everyone can see shows the board and the room code.</span></button>
      <button class="choice" id="playb"><div class="ic">${ic("users")}</div><b>Host and play</b><span>No big screen? Start the room on your phone and play along. Everyone sees the board on their own phone.</span></button>
      <button class="choice" id="joinb2"><div class="ic">${ic("mobile")}</div><b>Join with a code</b><span>Type the 4-letter code from the host’s screen.</span></button>
      <button class="choice" id="localb"><div class="ic">${ic("dice")}</div><b>Play on this device</b><span>No phones needed. Pass it to each clue giver, then put it in the middle for guessing.</span></button>
    </div>
    ${saved && saved.players && saved.players.length ? `<div class="card row" style="margin-top:16px;justify-content:space-between"><div><b>${savedKind === "local" ? "One-device game" : `Room ${esc(saved.code)}`}</b> <span class="muted">· ${saved.players.length} players${saved.phase!=="lobby"?" · game in progress":""}</span></div><button class="btn primary" id="resume">${savedKind === "local" ? "Resume" : "Resume hosting"}</button></div>` : ""}
  </section>`;
  $("#hostb").onclick = () => { mode = "host"; tone(1,.01); startHosting("screen", false); };
  $("#localb").onclick = () => { tone(1,.01); startLocal(false); };
  if (typeof Peer === "undefined"){
    const off = () => toast("Couldn’t load the online connection. Check this device is online and reload, or play on this device.");
    ["#hostb","#playb","#joinb2"].forEach(s => { const b = $(s); if (b){ b.onclick = off; b.style.opacity = .5; } });
  }
  $("#playb").onclick = () => renderJoin(null, true);
  $("#joinb2").onclick = () => renderJoin();
  const r = $("#resume"); if (r) r.onclick = () => {
    H = saved; tone(1,.01);
    if (savedKind === "local") startLocal(true);
    else if (savedKind === "play"){ PH.pid = H.hostPid; store.set("cgo.pid", PH.pid, "session"); startHosting("play", true); }
    else { mode = "host"; startHosting("screen", true); }
  };
}

// opening a link to a different room (only the #CODE part changes, so the page doesn't reload)
window.addEventListener("hashchange", () => {
  const c = location.hash.slice(1).toUpperCase().replace(/[^A-Z]/g,"");
  if (c.length !== 4 || hostKind || (mode === "phone" && c === PH.code && phoneConnected)) return;
  stopPhoneConn();
  everJoined = false; V = null; phoneKey = ""; PH.code = c; renderJoin();
});

/* ---------------- boot ---------------- */
(function boot(){
  if (typeof Peer === "undefined"){
    renderLanding();   // offline: one-device play still works (see the end of renderLanding)
    return;
  }
  const hashCode = location.hash.slice(1).toUpperCase().replace(/[^A-Z]/g,"");
  if (hashCode.length === 4){ PH.code = hashCode; return renderJoin(); }
  renderLanding();
})();
