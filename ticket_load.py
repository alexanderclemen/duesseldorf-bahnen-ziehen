#!/usr/bin/env python3
"""Read price and free places per entry window from the Bäder Düsseldorf ticket shop.

Read only: it asks the shop's calendar for the slots, as the shop page does
when you pick a ticket. Nothing goes into a cart, nothing is bought.
Runs at :55 (baeder-tickets.timer) and writes /var/lib/baeder/tickets.db.
"""
import json, os, sqlite3, statistics, sys, urllib.parse, urllib.request
from collections import defaultdict
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

TZ = ZoneInfo("Europe/Berlin")
DB = os.environ.get("TICKETS_DB", "/var/lib/baeder/tickets.db")
JSON_OUT = os.environ.get("TICKETS_JSON", "/var/www/baeder/tickets.json")
USER_AGENT = "duesseldorf-bahnen-ziehen-tickets/1.0 (+https://github.com/alexanderclemen/duesseldorf-bahnen-ziehen; hourly)"
URL = "https://shop.baeder-duesseldorf.de/ui/dps/fullcalendar-data"
# One adult article per pool (shop page /article/<n>). Pools with a 1.5 h and a
# day ticket share one counter, so one article is enough.
NAMES = {
    "muenster-therme": "Münster-Therme", "schwimm-in-bilk": "Schwimm' in Bilk", "rheinbad": "Rheinbad",
    "flingern": "Allwetterbad Flingern", "benrath": "Badehaus Benrath", "duesselstrand": "Düsselstrand",
    "niederheid": "Familienbad Niederheid", "rheinblick": "Rheinblick 741", "unterrath": "Gartenhallenbad Unterrath",
}
POOLS = {
    "muenster-therme": "1827",
    "schwimm-in-bilk": "1834",
    "rheinbad": "1851",
    "flingern": "1831",
    "benrath": "1853",
    "duesselstrand": "1844",
    "niederheid": "1852",
    "rheinblick": "1835",
    "unterrath": "1841",
}
SCHEMA = """
CREATE TABLE IF NOT EXISTS readings(
  fetched_at TEXT NOT NULL,   -- local time of the reading, 'YYYY-MM-DD HH:MM'
  pool TEXT NOT NULL,
  slot_start TEXT NOT NULL,   -- local time, as the shop gives it
  slot_end TEXT NOT NULL,
  price INTEGER NOT NULL,     -- cents, adult
  total INTEGER NOT NULL,     -- places in the slot
  free INTEGER NOT NULL,      -- places still free
  PRIMARY KEY(pool, slot_start, fetched_at));
CREATE TABLE IF NOT EXISTS runs(
  fetched_at TEXT NOT NULL, pool TEXT NOT NULL, slots INTEGER, error TEXT,
  PRIMARY KEY(fetched_at, pool));
"""
# A reading is stored only when it differs from the slot's last one, so the
# 'runs' table says which runs saw the slot unchanged.

def fetch(article, start, end):
    q = urllib.parse.urlencode({
        "articles": json.dumps([{"id": article, "quantity": 1}]),
        "start": start.astimezone(ZoneInfo("UTC")).strftime("%Y-%m-%dT%H:%M:%S.000Z"),
        "end": end.astimezone(ZoneInfo("UTC")).strftime("%Y-%m-%dT%H:%M:%S.000Z"),
    })
    req = urllib.request.Request(URL + "?" + q, headers={
        "User-Agent": USER_AGENT,
        "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.load(r)

def main():
    now = datetime.now(TZ)
    stamp = now.strftime("%Y-%m-%d %H:%M")
    day0 = now.replace(hour=0, minute=0, second=0, microsecond=0)
    con = sqlite3.connect(DB)
    con.executescript(SCHEMA)
    failed = 0
    for pool, article in POOLS.items():
        try:
            slots = fetch(article, day0, day0 + timedelta(days=4))
            rows = [(stamp, pool, e["start"], e["end"], int(e["price"]),
                     int(e["totalAvailable"]), int(e["currentlyAvailable"])) for e in slots]
        except Exception as ex:  # network or format change: note it, go on
            failed += 1
            con.execute("INSERT OR REPLACE INTO runs VALUES(?,?,?,?)", (stamp, pool, None, str(ex)[:300]))
            print(f"{pool}: {ex}", file=sys.stderr)
            continue
        new = 0
        for r in rows:
            last = con.execute("SELECT price,total,free FROM readings WHERE pool=? AND slot_start=? "
                               "ORDER BY fetched_at DESC LIMIT 1", (pool, r[2])).fetchone()
            if last != r[4:]:
                con.execute("INSERT OR REPLACE INTO readings VALUES(?,?,?,?,?,?,?)", r)
                new += 1
        con.execute("INSERT OR REPLACE INTO runs VALUES(?,?,?,?)", (stamp, pool, len(rows), None))
        print(f"{pool}: {len(rows)} slots, {new} changed")
    con.commit()
    export(con, now)
    con.close()
    if failed == len(POOLS):
        sys.exit("all pools failed")

def tier(price, low):
    """Price tier 1-4 from the ratio to the pool's lowest price (4.80/5.44/6.40/7.04 = 1/1.13/1.33/1.47)."""
    r = price / low if low else 1
    return 1 if r < 1.05 else 2 if r < 1.22 else 3 if r < 1.4 else 4

def export(con, now):
    """Summary for the pool planner page: tickets.json next to plan.json."""
    today = now.strftime("%Y-%m-%d")
    nowtxt = now.strftime("%Y-%m-%d %H:%M")
    since = con.execute("SELECT min(fetched_at) FROM runs").fetchone()[0]
    out = {"updated": nowtxt, "since": since, "pools": {}}
    for pool in POOLS:
        rows = con.execute("SELECT slot_start, slot_end, fetched_at, price, total, free FROM readings "
                           "WHERE pool=? AND slot_start >= ? ORDER BY slot_start, fetched_at",
                           (pool, (now - timedelta(days=84)).strftime("%Y-%m-%d"))).fetchall()
        if not rows:
            continue
        low = min(r[3] for r in rows)
        slots = defaultdict(list)
        for r in rows:
            slots[(r[0], r[1])].append(r[2:])
        upcoming, usual, groups = [], defaultdict(list), []
        for (st, en), rs in slots.items():
            f, p, t, fr = rs[-1]
            if st[:10] >= today:
                upcoming.append([st, en, p, tier(p, low), t, t - fr])
            # finished slots: the last reading inside the slot, because many tickets
            # are sold after the slot has started (at the till, as people arrive)
            if en <= nowtxt and any(r[0] < st for r in rs):
                f, p, t, fr = rs[-1]
                d = datetime.strptime(st, "%Y-%m-%d %H:%M")
                usual[f"{d.weekday()}-{d.hour}"].append(((t - fr) / t if t else 0, tier(p, low)))
            for a, b in zip(rs, rs[1:]):
                if b[0] >= st:   # after the start it is people arriving, not a group booking
                    break
                gain = a[3] - b[3]
                if gain >= max(8, 0.15 * b[2]):
                    groups.append([st, b[0], gain, b[2]])
        out["pools"][pool] = {
            "name": NAMES[pool], "low": low, "upcoming": upcoming,
            "usual": {k: [round(100 * statistics.median(x[0] for x in v)), len(v),
                          round(statistics.median(x[1] for x in v))] for k, v in usual.items()},
            "groups": sorted(groups)[-20:],
        }
    tmp = JSON_OUT + ".tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(out, fh, ensure_ascii=False, separators=(",", ":"))
    os.replace(tmp, JSON_OUT)

if __name__ == "__main__":
    main()
