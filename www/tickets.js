/* "Wie voll ist es?" card for the pool planner.
   Reads tickets.json (written hourly by /opt/baeder/ticket_load.py) and shows, per bath:
   - the next days: tickets sold per entry window and the price tier,
   - the usual week: how full each weekday and hour was by the end of the slot, over the past weeks,
   - group bookings: many tickets for one window bought within one hour.
   It also weaves the ticket data into "Wohin jetzt?" and "Gute Zeiten": at the same lane level the
   bath with fewer people wins, and both show how many people to expect, with a link to the shop.
   Loaded by <script src="tickets.js"></script> before </body>; hides itself if tickets.json is missing. */
(function(){
"use strict";
const DAYS = ["Mo","Di","Mi","Do","Fr","Sa","So"];
const TIER = ["", "günstig", "mittel", "teurer", "am teuersten"];
const TIER_COLOR = ["", "#69b34c", "#fab733", "#ff8a4c", "#e3401a"];
// slug in the Belegungsplan (bf-sel ids like "muenstertherme:15") -> key in tickets.json
const SLUG = [["muenster","muenster-therme"],["bilk","schwimm-in-bilk"],["rheinbad","rheinbad"],["flingern","flingern"],
  ["allwetter","flingern"],["benrath","benrath"],["duesselstrand","duesselstrand"],["niederheid","niederheid"],
  ["rheinblick","rheinblick"],["unterrath","unterrath"]];
const esc = s => String(s).replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const get = (k, d) => { try { const v = localStorage.getItem("bf-" + k); return v === null ? d : JSON.parse(v); } catch(e){ return d; } };
const put = (k, v) => { try { localStorage.setItem("bf-" + k, JSON.stringify(v)); } catch(e){} };
const euro = c => (c / 100).toFixed(2).replace(".", ",") + " €";
const hm = s => s.slice(11, 16);
let D = null, pool = get("tk-pool", null);

const css = `
#tk h2 small{font-size:13px;color:var(--muted);font-weight:500;margin-left:6px}
#tk .tkchips{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:16px}
#tk .tkhead{font-size:15px;font-weight:600;color:var(--pool);margin:18px 0 8px}
#tk .tkday{display:grid;grid-template-columns:64px 1fr;gap:10px;align-items:end;margin-bottom:10px}
#tk .tkday .d{font-size:13px;color:var(--muted);padding-bottom:16px;line-height:1.2}
#tk .tkday .d b{display:block;color:var(--text);font-size:14px}
#tk .bars{display:grid;grid-template-columns:repeat(15,minmax(0,1fr));gap:3px}
#tk .bar{position:relative;height:58px;border-radius:6px;background:#f1f5f9;overflow:hidden;cursor:default}
#tk .bar.none{background:repeating-linear-gradient(135deg,#e7edf3 0 4px,#f8fafc 4px 8px)}
#tk .bar i{position:absolute;left:0;right:0;bottom:0;border-radius:4px 4px 0 0}
#tk .bar span{position:absolute;left:0;right:0;top:3px;text-align:center;font-size:10px;font-weight:700;color:#334155;font-variant-numeric:tabular-nums}
#tk .bar.past{opacity:.45}
#tk .bar.nowbar{outline:2px solid var(--red);outline-offset:1px}
#tk .hrs{display:grid;grid-template-columns:repeat(15,minmax(0,1fr));gap:3px;font-size:10px;color:var(--muted);text-align:center;margin-top:3px}
#tk .heat{display:grid;grid-template-columns:30px repeat(15,minmax(0,1fr));gap:3px;font-variant-numeric:tabular-nums}
#tk .heat .h{font-size:10px;color:var(--muted);text-align:center}
#tk .heat .w{font-size:12px;font-weight:600;color:#475569;display:flex;align-items:center}
#tk .heat .c{height:30px;border-radius:6px;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:600;position:relative}
#tk .heat .c.reg::after{content:"";position:absolute;top:3px;right:3px;width:6px;height:6px;border-radius:50%;background:#fff;box-shadow:0 0 0 1.5px var(--pool)}
#tk .heat .c.empty{background:#f8fafc}
#tk .tkleg{display:flex;gap:14px;flex-wrap:wrap;font-size:12px;color:#475569;margin-top:10px}
#tk .tkleg i{display:inline-block;width:12px;height:12px;border-radius:3px;vertical-align:-2px;margin-right:5px}
#tk .groups{display:grid;gap:6px}
#tk .grp{display:flex;justify-content:space-between;gap:10px;padding:8px 12px;border:1px solid var(--line);border-radius:10px;font-size:14px}
#tk .grp b{color:var(--pool)}
#tk .grp small{color:var(--muted)}
.crowd{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-top:12px;padding-top:12px;border-top:1px dashed #bae6fd;font-size:14px;color:#475569}
.crowd .cb{display:inline-flex;align-items:center;gap:6px;border-radius:999px;padding:4px 11px;font-size:13px;font-weight:600}
.crowd .cb::before{content:"";width:8px;height:8px;border-radius:50%;background:currentColor}
.crowd a.tkbook{margin-left:auto;display:inline-flex;align-items:center;padding:8px 14px;border-radius:10px;background:var(--pool);color:#fff;font-weight:600;text-decoration:none;white-space:nowrap}
.cmini{font-weight:600;white-space:nowrap}
.crowd .two{flex:1 1 240px;display:grid;gap:8px;font-size:13px}
.crowd .two .r{display:flex;justify-content:space-between;gap:10px;margin-bottom:3px}
.crowd .two .m{height:8px;border-radius:99px;background:#e2e8f0;overflow:hidden}
.crowd .two .m i{display:block;height:100%;border-radius:99px}
.crowd .two .m i.cur{background:#e8457a}
.crowd .foot{display:flex;align-items:center;gap:10px;width:100%;font-size:13px}
.tt .tkbar{position:absolute;right:0;width:48%;z-index:1;cursor:pointer;pointer-events:auto}
.tt .tkbar .u,.tt .tkbar .l{position:absolute;right:0;border-radius:6px 0 0 6px}
.tt .tkbar .u{top:2px;bottom:2px;background:rgba(15,40,70,.16)}
.tt .tkbar .l{top:30%;bottom:30%;background:#e8457a;border-radius:4px 0 0 4px;box-shadow:0 0 0 1.5px rgba(255,255,255,.8)}
.tt .tkbar.past{opacity:.4}
.tt .tkbar:hover .u{background:rgba(15,40,70,.26)}
.legend .tkleg3 i{background:rgba(15,40,70,.16)}
.legend .tkleg4 i{background:#e8457a;height:6px;vertical-align:2px}
#tk .wait{padding:14px;border-radius:12px;background:#f0f9ff;border:1px dashed #7dd3fc;color:#075985;font-size:14px}
@media(max-width:560px){#tk .bars,#tk .hrs{gap:2px}#tk .bar span{font-size:9px}#tk .heat .c{font-size:9px;height:26px}#tk .tkday{grid-template-columns:44px 1fr}}
`;

// shop page per bath, for the "Ticket buchen" links
const SHOP = {"flingern":1029,"benrath":1030,"schwimm-in-bilk":1031,"duesselstrand":1032,"muenster-therme":1033,
  "niederheid":1034,"rheinbad":1035,"rheinblick":1036,"unterrath":1037};
// people level: share of the window's places expected to be sold
const CROWD = [[30,"wenig Andrang","#3f8a26","#ecf7e7"],[55,"mäßiger Andrang","#a16207","#fef9c3"],[80,"viel Andrang","#c2410c","#ffedd5"],[101,"sehr voll","#b91c1c","#fee2e2"]];
const crowdLv = p => CROWD.findIndex(c => p < c[0]);
// until there are two weeks of readings, the price tier is the best guess (it is the shop's own forecast)
const TIER_EST = [0, 10, 35, 60, 85];
function ticketKey(id){
  const slug = String(id).split(":")[0], hit = SLUG.find(([s]) => slug.includes(s));
  return hit ? hit[1] : null;
}
/* expected crowd for a swim starting at minute m on date in a pool of the page (or null) */
function crowdAt(p, date, m){
  if (!D) return null;
  const k = ticketKey(p.id), P = D.pools[k];
  if (!P) return null;
  const t = `${date} ${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  const s = P.upcoming.find(x => x[0] <= t && t < x[1]);
  if (!s) return null;
  const [st, , price, tier, total, sold] = s;
  const cur = total ? 100 * sold / total : 0;
  const u = P.usual[`${(new Date(date + "T12:00:00Z").getUTCDay() + 6) % 7}-${Number(st.slice(11, 13))}`];
  const base = u && u[1] >= 2 ? u[0] : TIER_EST[tier];
  const pct = Math.max(cur, base);
  return {pct, base, cur, lv: crowdLv(pct), sold, total, price, tier, from: u && u[1] >= 2 ? "übliche Woche" : "Preisstufe",
    slot: `${hm(st)}–${hm(s[1])}`, key: k};
}
const shopLink = k => `https://shop.baeder-duesseldorf.de/article/${SHOP[k]}`;
function miniTxt(c){
  return `jetzt ${c.sold}/${c.total} gebucht, üblich <span class="cmini" style="color:${CROWD[c.lv][2]}">${Math.round(c.base)} % (${CROWD[c.lv][1]})</span>`;
}
function crowdBadge(c){ const [, t, fg, bg] = CROWD[c.lv]; return `<span class="cb" style="color:${fg};background:${bg}">${t}</span>`; }

/* ----- Belegungsplan: a narrow strip at the right of each column, one block per entry window.
   Border colour = expected crowd, fill from the bottom = booked now, number = booked / places. ----- */
function stripPlan(){
  const tt = document.getElementById("tt");
  if (!tt || !D || typeof state === "undefined" || !state.data) return;
  const date = state.data.dates[state.day].date, now = berlin();
  for (const col of tt.querySelectorAll(".col")){
    col.querySelectorAll(".tkstrip").forEach(x => x.remove());
    const cells = col.querySelectorAll(".cell[data-p]");
    if (!cells.length) continue;
    const id = cells[0].dataset.p, P = D.pools[ticketKey(id)];
    if (!P) continue;
    const lo = Number(cells[0].dataset.m), hi = Number(cells[cells.length - 1].dataset.m) + 15;
    const px = cells[0].offsetHeight || 11;
    for (const s of P.upcoming){
      if (s[0].slice(0, 10) !== date) continue;
      const toM = t => Number(t.slice(11, 13)) * 60 + Number(t.slice(14, 16));
      const a = Math.max(lo, toM(s[0])), b = Math.min(hi, toM(s[1]));
      if (b <= a) continue;
      const c = crowdAt({id}, date, toM(s[0]));
      if (!c) continue;
      const [, txt, fg, bg] = CROWD[c.lv];
      // skip windows where this pool is closed the whole time (e.g. Rheinbad 50 in 25-m hours)
      const open = [...cells].some(x => !x.classList.contains("closed") && Number(x.dataset.m) >= a && Number(x.dataset.m) < b);
      if (!open) continue;
      const el = document.createElement("div");
      el.className = "tkbar" + (s[1] <= now ? " past" : "");
      el.style.cssText = `top:${(a - lo) / 15 * px}px;height:${(b - a) / 15 * px}px`;
      el.innerHTML = `<span class="u" style="width:${Math.max(3, c.base)}%"></span>` +
        (c.sold ? `<span class="l" style="width:${Math.max(3, c.cur)}%"></span>` : "");
      el.title = `Einlass ${c.slot}: jetzt ${c.sold} von ${c.total} Tickets gebucht (${Math.round(c.cur)} %). ` +
        `Üblich zu dieser Zeit: ${Math.round(c.base)} %${c.from === "Preisstufe" ? " (geschätzt aus der Preisstufe, bis zwei Wochen Messungen da sind)" : ""}. ${euro(c.price)}. Klick öffnet den Ticketshop.`;
      el.addEventListener("click", e => { e.stopPropagation(); window.open(shopLink(c.key), "_blank", "noopener"); });
      col.appendChild(el);
    }
  }
  const leg = document.querySelector(".plan .legend");
  if (leg && !leg.querySelector(".tkleg3")){
    leg.insertAdjacentHTML("beforeend", `<span class="tkleg3"><i></i>Üblich so voll (Tickets)</span>
      <span class="tkleg4"><i></i>Jetzt gebucht</span>`);
  }
}
const tt0 = document.getElementById("tt");
if (tt0) new MutationObserver(stripPlan).observe(tt0, {childList: true});

/* ----- weave into the page: ranked(), renderPick(), renderWins() are the page's global functions ----- */
function weave(){
  if (typeof window.ranked !== "function" || window.ranked.tk) return;
  const LEVELS = {frei:2, ruhig:1, voll:0};
  const origRanked = window.ranked, origPick = window.renderPick, origWins = window.renderWins;
  // lanes first (as before), then fewer people, then the user's order of baths
  window.ranked = function(date, m){
    const opts = origRanked(date, m);
    for (const o of opts) o.crowd = crowdAt(o.pool, date, m);
    const cl = o => o.crowd ? o.crowd.lv : 1;
    return opts.sort((a, b) => LEVELS[b.lv] - LEVELS[a.lv] || cl(a) - cl(b) || a.pool.pref - b.pool.pref);
  };
  window.ranked.tk = true;
  window.renderPick = function(date, starts, isToday){
    origPick(date, starts, isToday);
    if (state.start === null) return;
    const opts = window.ranked(date, state.start), box = document.querySelector("#pick .pick");
    if (!opts.length || !box) return;
    const w = opts[0], c = w.crowd;
    if (c){
      const free = Math.max(1, Math.round(w.first.free));
      const per = Math.round(c.pct / 100 * c.total / free);
      const div = document.createElement("div"); div.className = "crowd";
      const nowPct = Math.round(c.cur), exp = Math.round(c.base);
      const expN = Math.round(c.base / 100 * c.total), fg = CROWD[c.lv][2];
      div.innerHTML = `${crowdBadge(c)}
        <div class="two">
          <div><div class="r"><span>Jetzt gebucht</span><span><b>${c.sold}</b> von ${c.total} · ${nowPct} %</span></div>
            <div class="m"><i class="cur" style="width:${Math.max(2, nowPct)}%"></i></div></div>
          <div><div class="r"><span>Üblich so voll</span><span><b>≈ ${expN}</b> von ${c.total} · ${exp} %</span></div>
            <div class="m"><i style="width:${Math.max(2, exp)}%;background:${fg}"></i></div></div>
        </div>
        <div class="foot"><span>Einlass ${c.slot} · ${euro(c.price)}${per ? ` · ≈ ${per} Leute pro freie Bahn` : ""}</span>
          <a class="tkbook" href="${shopLink(c.key)}" target="_blank" rel="noopener">Ticket buchen →</a></div>`;
      div.title = `Üblich: aus der ${c.from}${c.from === "Preisstufe" ? " (bis zwei Wochen Messungen da sind)" : ""}. Viele kaufen erst an der Kasse, darum liegt „üblich“ meist über dem jetzigen Stand.`;
      box.appendChild(div);
    }
    const rows = document.querySelectorAll("#pick .others .other");
    opts.slice(1).forEach((o, i) => {
      if (!o.crowd || !rows[i]) return;
      const sm = rows[i].querySelector("small");
      if (sm) sm.insertAdjacentHTML("beforeend", " · " + miniTxt(o.crowd));
    });
  };
  window.renderWins = function(date, starts, isToday){
    origWins(date, starts, isToday);
    for (const b of document.querySelectorAll("#wins .win")){
      const m = Number(b.dataset.go), o = window.ranked(date, m)[0];
      const sm = b.querySelector("small");
      if (!o || !o.crowd || !sm) continue;
      sm.insertAdjacentHTML("beforeend", " · " + miniTxt(o.crowd));
    }
  };
}

function berlin(){
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Berlin",year:"numeric",month:"2-digit",
    day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(new Date()).map(x => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;
}
function chosen(){
  const keys = [];
  for (const id of get("sel", [])){
    const slug = String(id).split(":")[0];
    const hit = SLUG.find(([s]) => slug.includes(s));
    if (hit && D.pools[hit[1]] && !keys.includes(hit[1])) keys.push(hit[1]);
  }
  return keys;
}
function hours(){
  // 06..20: the entry windows of all baths start between 06:00 and 20:00
  return Array.from({length:15}, (_, i) => i + 6);
}
function tipText(s){
  const [st, en, price, tier, total, sold] = s;
  return `${hm(st)}–${hm(en)} Uhr · ${sold} von ${total} Online-Tickets verkauft · ${euro(price)} (${TIER[tier]})`;
}

function nextDays(P){
  const now = berlin(), byDay = {};
  for (const s of P.upcoming) (byDay[s[0].slice(0, 10)] ||= []).push(s);
  const dates = Object.keys(byDay).sort().slice(0, 4);
  if (!dates.length) return `<div class="wait">Gerade keine buchbaren Einlassfenster.</div>`;
  let h = "";
  for (const d of dates){
    const dt = new Date(d + "T12:00:00Z"), wd = DAYS[(dt.getUTCDay() + 6) % 7];
    const label = d === now.slice(0, 10) ? "Heute" : wd;
    h += `<div class="tkday"><div class="d"><b>${label}</b>${d.slice(8)}.${d.slice(5, 7)}.</div><div><div class="bars">`;
    for (const hr of hours()){
      const s = byDay[d].find(x => Number(x[0].slice(11, 13)) === hr);
      if (!s){ h += `<div class="bar none" title="kein Einlassfenster"></div>`; continue; }
      const pct = s[4] ? s[5] / s[4] : 0;
      const past = s[1] <= now, cur = s[0] <= now && now < s[1];
      h += `<div class="bar ${past ? "past" : ""} ${cur ? "nowbar" : ""}" title="${esc(tipText(s))}">
        <i style="height:${Math.max(4, Math.round(pct * 100))}%;background:${TIER_COLOR[s[3]]}"></i><span>${s[5] || ""}</span></div>`;
    }
    h += `</div><div class="hrs">${hours().map(x => `<span>${x}</span>`).join("")}</div></div></div>`;
  }
  return h + `<div class="tkleg">${[1,2,3,4].map(t => `<span><i style="background:${TIER_COLOR[t]}"></i>${TIER[t]}</span>`).join("")}
    <span>Zahl = verkaufte Online-Tickets · Höhe = Anteil der Plätze</span></div>`;
}

function usualWeek(P){
  const cells = Object.values(P.usual), weeks = cells.length ? Math.max(...cells.map(c => c[1])) : 0;
  const since = D.since ? `${D.since.slice(8, 10)}.${D.since.slice(5, 7)}.` : "";
  if (weeks < 2) return `<div class="wait">Die Messung läuft seit ${since}. Ein typisches Wochenbild braucht mindestens zwei Wochen,
    verlässlich wird es nach vier bis sechs. Bis dahin zeigt die Karte oben die nächsten Tage.</div>`;
  let h = `<div class="heat"><span></span>${hours().map(x => `<span class="h">${x}</span>`).join("")}`;
  for (let wd = 0; wd < 7; wd++){
    h += `<span class="w">${DAYS[wd]}</span>`;
    for (const hr of hours()){
      const c = P.usual[`${wd}-${hr}`];
      if (!c){ h += `<span class="c empty"></span>`; continue; }
      const [pct, n, tier] = c, a = Math.min(1, pct / 100);
      const reg = n >= 3 && pct >= 40;
      h += `<span class="c ${reg ? "reg" : ""}" title="${DAYS[wd]} ${hr}:00 · im Mittel ${pct} % der Online-Plätze verkauft · ${n} Woche(n) · meist ${TIER[tier]}"
        style="background:rgba(0,126,178,${(0.07 + 0.93 * a).toFixed(2)});color:${a > .45 ? "#fff" : "#0c4a6e"}">${pct}</span>`;
    }
  }
  return h + `</div><div class="tkleg"><span><i style="background:rgba(0,126,178,.15)"></i>leer</span>
    <span><i style="background:rgba(0,126,178,1)"></i>voll</span><span>Zahl = % verkauft bis zum Ende des Fensters, Mittel über ${weeks} Wochen</span>
    <span><i style="background:#fff;border:1.5px solid var(--pool);border-radius:50%"></i>Stammzeit: jede Woche gut besucht</span></div>`;
}

function groupList(P){
  if (!P.groups.length) return `<div class="wait">Noch keine Gruppen gesehen.</div>`;
  return `<div class="groups">` + P.groups.slice().reverse().slice(0, 8).map(([st, seen, gain, total]) => {
    const dt = new Date(st.slice(0, 10) + "T12:00:00Z"), wd = DAYS[(dt.getUTCDay() + 6) % 7];
    return `<div class="grp"><span><b>+${gain} Tickets</b> für ${wd} ${st.slice(8, 10)}.${st.slice(5, 7)}. ${hm(st)} Uhr</span>
      <small>${Math.round(100 * gain / total)} % der Plätze · gesehen ${seen.slice(8, 10)}.${seen.slice(5, 7)}. ${hm(seen)}</small></div>`;
  }).join("") + `</div>`;
}

function render(){
  const box = document.getElementById("tk");
  if (!box || !D) return;
  const keys = Object.keys(D.pools), mine = chosen();
  const order = [...mine, ...keys.filter(k => !mine.includes(k))];
  if (!pool || !D.pools[pool]) pool = order[0];
  const P = D.pools[pool];
  box.innerHTML = `<h2>Wie voll ist es?<small>Stand ${hm(D.updated)} Uhr</small></h2>
    <div class="tkchips">${order.map(k => `<button class="chip" data-tk="${k}" aria-pressed="${k === pool}">${esc(D.pools[k].name)}</button>`).join("")}</div>
    <div class="tkhead">Die nächsten Tage</div>${nextDays(P)}
    <div class="tkhead">Eine normale Woche</div>${usualWeek(P)}
    <div class="tkhead">Gruppen</div>${groupList(P)}
    <p class="note">Aus dem Ticketshop der Bädergesellschaft, stündlich um :55 gelesen (ohne Kauf). Gezählt werden die Online-Tickets
      je Einlassfenster; der Preis steigt mit der erwarteten Auslastung. Viele Tickets kommen erst nach Beginn des Fensters dazu, vermutlich an der Kasse.</p>`;
}

async function load(){
  try {
    const r = await fetch("tickets.json?ts=" + Date.now(), {cache:"no-store"});
    if (!r.ok) return;
    D = await r.json();
  } catch(e){ return; }
  let box = document.getElementById("tk");
  if (!box){
    const st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);
    box = document.createElement("section"); box.className = "card"; box.id = "tk"; box.style.marginTop = "16px";
    const plan = document.querySelector("section.card.plan");
    plan ? plan.after(box) : document.querySelector("main").appendChild(box);
    box.addEventListener("click", e => {
      const b = e.target.closest("[data-tk]");
      if (b){ pool = b.dataset.tk; put("tk-pool", pool); render(); }
    });
    // follow the bath choice in the "Bäder" panel
    document.getElementById("poolbox")?.addEventListener("click", () => setTimeout(render, 50));
  }
  render();
  weave();
  if (typeof window.render === "function" && typeof state !== "undefined" && state.data) window.render();
  stripPlan();
}
load();
setInterval(load, 10 * 60 * 1000);
})();
