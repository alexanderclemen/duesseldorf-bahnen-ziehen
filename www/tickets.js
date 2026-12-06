/* "Wie voll ist es?" card for the pool planner.
   Reads tickets.json (written hourly by /opt/baeder/ticket_load.py) and shows, per bath:
   - the next days: tickets sold per entry window and the price tier,
   - the usual week: how full each weekday and hour was by the end of the slot, over the past weeks,
   - group bookings: many tickets for one window bought within one hour.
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
#tk .wait{padding:14px;border-radius:12px;background:#f0f9ff;border:1px dashed #7dd3fc;color:#075985;font-size:14px}
@media(max-width:560px){#tk .bars,#tk .hrs{gap:2px}#tk .bar span{font-size:9px}#tk .heat .c{font-size:9px;height:26px}#tk .tkday{grid-template-columns:44px 1fr}}
`;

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
}
load();
setInterval(load, 10 * 60 * 1000);
})();
