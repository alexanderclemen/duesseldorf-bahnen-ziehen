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
/* ----- people in the water -----
   A ticket only fixes when someone enters: anywhere in the entry window (e.g. 18:00-18:59), and in most
   baths the stay is not limited. So we spread each window's tickets evenly over the window and assume a
   stay of STAY minutes (90 where the ticket is a 1.5-hour ticket). People in the water at minute t =
   sum over windows of tickets x share of that window's entrants who are in the water at t. */
const STAY = 60, STAY_15 = {"benrath": 90, "duesselstrand": 90};
const toM = t => Number(t.slice(11, 13)) * 60 + Number(t.slice(14, 16));
const wdOf = date => (new Date(date + "T12:00:00Z").getUTCDay() + 6) % 7;
function windows(P, k, date){
  const wd = wdOf(date);
  return P.upcoming.filter(x => x[0].slice(0, 10) === date).map(x => {
    const [st, en, price, tier, total, sold] = x;
    const u = P.usual[`${wd}-${Number(st.slice(11, 13))}`];
    const known = !!(u && u[1] >= 2);
    const basePct = known ? u[0] : TIER_EST[tier];
    return {a: toM(st), b: toM(en), st, en, price, tier, total, sold, usual: basePct / 100 * total, known};
  });
}
function inWater(W, t, stay){
  let now = 0, usual = 0;
  for (const w of W){
    const lo = Math.max(w.a, t - stay), hi = Math.min(w.b, t);   // entry times that are in the water at t
    if (hi <= lo) continue;
    const f = (hi - lo) / (w.b - w.a);
    now += w.sold * f; usual += Math.max(w.usual, w.sold) * f;
  }
  return {now, usual};
}
/* crowd during a swim from minute m for dur minutes (average over the swim), or null */
function crowdSwim(p, date, m, dur){
  if (!D) return null;
  const k = ticketKey(p.id), P = D.pools[k];
  if (!P) return null;
  const W = windows(P, k, date);
  const entry = W.find(w => w.a <= m && m < w.b);
  if (!entry) return null;
  const stay = STAY_15[k] || STAY;
  let now = 0, usual = 0, n = 0;
  for (let t = m + 7; t < m + dur; t += 15){ const x = inWater(W, t, stay); now += x.now; usual += x.usual; n++; }
  now /= n || 1; usual /= n || 1;
  const cap = entry.total;                         // places of one window: the scale for "how full"
  const cur = 100 * now / cap, base = 100 * usual / cap;
  return {now, usual, cap, cur, base, pct: base, lv: crowdLv(base), known: entry.known,
    from: entry.known ? "übliche Woche" : "Preisstufe", slot: `${hm(entry.st)}–${hm(entry.en)}`,
    sold: entry.sold, total: entry.total, price: entry.price, key: k};
}
// kept for the card: crowd of the entry window that contains m
function crowdAt(p, date, m){ return crowdSwim(p, date, m, 60); }
const shopLink = k => `https://shop.baeder-duesseldorf.de/article/${SHOP[k]}`;
function miniTxt(c){
  return `im Wasser jetzt ≈ ${Math.round(c.now)}, üblich <span class="cmini" style="color:${CROWD[c.lv][2]}">≈ ${Math.round(c.usual)} (${CROWD[c.lv][1]})</span>`;
}
function crowdBadge(c){ const [, t, fg, bg] = CROWD[c.lv]; return `<span class="cb" style="color:${fg};background:${bg}">${t}</span>`; }

/* ----- Belegungsplan: per hour a bar from the right, like Google's popular times turned 90°:
   grey = usually in the water, pink = in the water with the tickets booked so far ----- */
function stripPlan(){
  const tt = document.getElementById("tt");
  if (!tt || !D || typeof state === "undefined" || !state.data) return;
  const date = state.data.dates[state.day].date, now = berlin();
  for (const col of tt.querySelectorAll(".col")){
    col.querySelectorAll(".tkbar").forEach(x => x.remove());
    const cells = col.querySelectorAll(".cell[data-p]");
    if (!cells.length) continue;
    const id = cells[0].dataset.p;
    const lo = Number(cells[0].dataset.m), hi = Number(cells[cells.length - 1].dataset.m) + 15;
    const px = cells[0].offsetHeight || 11;
    for (let h = Math.ceil(lo / 60) * 60; h < hi; h += 60){
      // only hours in which this pool is open
      if (![...cells].some(x => !x.classList.contains("closed") && Number(x.dataset.m) >= h && Number(x.dataset.m) < h + 60)) continue;
      const c = crowdSwim({id}, date, h, 60);
      if (!c) continue;
      const el = document.createElement("div");
      const hh = String(h / 60).padStart(2, "0"), endTxt = String(h / 60 + 1).padStart(2, "0");
      el.className = "tkbar" + (`${date} ${endTxt}:00` <= now ? " past" : "");
      el.style.cssText = `top:${(h - lo) / 15 * px}px;height:${Math.min(60, hi - h) / 15 * px}px`;
      el.innerHTML = `<span class="u" style="width:${Math.min(100, Math.max(3, c.base))}%"></span>` +
        (c.now >= 0.5 ? `<span class="l" style="width:${Math.min(100, Math.max(3, c.cur))}%"></span>` : "");
      el.title = `${hh}–${endTxt} Uhr im Wasser: mit den bisher gebuchten Tickets ≈ ${Math.round(c.now)} Leute, ` +
        `üblich ≈ ${Math.round(c.usual)}${c.known ? "" : " (geschätzt aus der Preisstufe, bis zwei Wochen Messungen da sind)"}. ` +
        `Tickets für Einlass ${c.slot}: ${c.sold} von ${c.total}, ${euro(c.price)}. Klick öffnet den Ticketshop.`;
      el.addEventListener("click", e => { e.stopPropagation(); window.open(shopLink(c.key), "_blank", "noopener"); });
      col.appendChild(el);
    }
  }
  const leg = document.querySelector(".plan .legend");
  if (leg && !leg.querySelector(".tkleg3")){
    leg.insertAdjacentHTML("beforeend", `<span class="tkleg3"><i></i>Üblich im Wasser</span>
      <span class="tkleg4"><i></i>Schon gebucht</span>`);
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
    for (const o of opts) o.crowd = crowdSwim(o.pool, date, m, state.dur);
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
      const per = Math.round(c.usual / free);
      const div = document.createElement("div"); div.className = "crowd";
      const fg = CROWD[c.lv][2], scale = Math.max(c.cap, c.usual, c.now);
      div.innerHTML = `${crowdBadge(c)}
        <div class="two">
          <div><div class="r"><span>Schon gebucht</span><span>≈ <b>${Math.round(c.now)}</b> Leute im Wasser</span></div>
            <div class="m"><i class="cur" style="width:${Math.max(2, 100 * c.now / scale)}%"></i></div></div>
          <div><div class="r"><span>Üblich</span><span>≈ <b>${Math.round(c.usual)}</b> Leute im Wasser</span></div>
            <div class="m"><i style="width:${Math.max(2, 100 * c.usual / scale)}%;background:${fg}"></i></div></div>
        </div>
        <div class="foot"><span>Während deiner ${state.dur} min${per ? ` · ≈ ${per} pro freie Bahn` : ""} · Einlass ${c.slot}: ${c.sold}/${c.total} Tickets, ${euro(c.price)}</span>
          <a class="tkbook" href="${shopLink(c.key)}" target="_blank" rel="noopener">Ticket buchen →</a></div>`;
      div.title = `Leute im Wasser während deiner Schwimmzeit, geschätzt aus den Tickets der Einlassfenster (Einlass über die Stunde verteilt, ` +
        `etwa ${STAY_15[c.key] || STAY} min Aufenthalt). „Üblich“ aus der ${c.from}${c.known ? "" : " (bis zwei Wochen Messungen da sind)"}. Viele kaufen erst an der Kasse.`;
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

function render(){
  const box = document.getElementById("tk");
  if (!box || !D) return;
  // only the normal week is left here (the next days are in the Belegungsplan); hidden until two weeks of readings
  const weeks = Math.max(0, ...Object.values(D.pools).flatMap(P => Object.values(P.usual).map(c => c[1])));
  box.hidden = weeks < 2;
  if (box.hidden) return;
  const keys = Object.keys(D.pools), mine = chosen();
  const order = [...mine, ...keys.filter(k => !mine.includes(k))];
  if (!pool || !D.pools[pool]) pool = order[0];
  const P = D.pools[pool];
  box.innerHTML = `<h2>Eine normale Woche<small>Tickets je Einlass, Mittel über ${weeks} Wochen</small></h2>
    <div class="tkchips">${order.map(k => `<button class="chip" data-tk="${k}" aria-pressed="${k === pool}">${esc(D.pools[k].name)}</button>`).join("")}</div>
    ${usualWeek(P)}
    <p class="note">Aus dem Ticketshop der Bädergesellschaft, stündlich um :55 gelesen (ohne Kauf). Je Wochentag und Einlassstunde:
      Anteil der Plätze, der bis zum Ende des Einlassfensters verkauft war.</p>`;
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
