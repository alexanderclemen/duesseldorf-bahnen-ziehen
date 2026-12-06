#!/usr/bin/env python3
"""What the ticket readings show so far.

  python3 ticket_report.py               all pools
  python3 ticket_report.py rheinbad      one pool

1. Usual load: places sold per weekday and hour (median over the weeks),
   from each finished slot's last reading (many tickets are sold after the start).
2. Group bookings: one hour in which a slot gained many tickets at once.
3. Till check: whether slots keep selling after they have started.
"""
import os, sqlite3, statistics, sys
from collections import defaultdict
from datetime import datetime, timedelta

DB = os.environ.get("TICKETS_DB", "/var/lib/baeder/tickets.db")
DAYS = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"]
con = sqlite3.connect(f"file:{DB}?mode=ro", uri=True)
pools = sys.argv[1:] or [p for (p,) in con.execute("SELECT DISTINCT pool FROM readings ORDER BY pool")]
first, last = con.execute("SELECT min(fetched_at), max(fetched_at) FROM runs").fetchone()
print(f"Readings from {first} to {last}\n")

for pool in pools:
    rows = con.execute("SELECT slot_start, fetched_at, price, total, free, slot_end FROM readings "
                       "WHERE pool=? ORDER BY slot_start, fetched_at", (pool,)).fetchall()
    slots, ends = defaultdict(list), {}
    for s, f, p, t, fr, e in rows:
        slots[s].append((f, p, t, fr))
        ends[s] = e
    rows = [r[:5] for r in rows]
    low = min((p for _, _, p, _, _ in rows), default=0)

    # 1. usual load: last reading of each finished slot
    grid = defaultdict(list)
    now = datetime.now().strftime("%Y-%m-%d %H:%M")
    for s, rs in slots.items():
        if ends[s] > now or not any(r[0] < s for r in rs):
            continue
        f, p, t, fr = rs[-1]
        d = datetime.strptime(s, "%Y-%m-%d %H:%M")
        grid[(d.weekday(), d.hour)].append((t - fr, t, p))
    print(f"=== {pool}")
    if not grid:
        print("  no finished slots yet\n")
        continue
    hours = sorted({h for _, h in grid})
    print("  Sold by the end of the slot (median, % of places); * = price above the lowest")
    print("       " + "".join(f"{h:>6}" for h in hours))
    for wd in range(7):
        line = ""
        for h in hours:
            v = grid.get((wd, h))
            if not v:
                line += f"{'':>6}"
                continue
            sold = statistics.median(x[0] for x in v)
            pct = round(100 * sold / statistics.median(x[1] for x in v))
            star = "*" if statistics.median(x[2] for x in v) > low else ""
            line += f"{str(pct) + star:>6}"
        print(f"  {DAYS[wd]:<5}" + line)
    weeks = max(len(v) for v in grid.values())
    print(f"  (up to {weeks} week(s) per cell; regulars show as the same high cells week after week)")

    # 2. group bookings: a jump of many tickets between two readings
    jumps = []
    for s, rs in slots.items():
        for a, b in zip(rs, rs[1:]):
            if b[0] >= s:                 # after the start: people arriving, not a group booking
                break
            gain = (a[3] - b[3])          # free places that went in one step
            if gain >= max(8, 0.15 * b[2]):
                jumps.append((s, b[0], gain, b[2]))
    print("  Group bookings (8+ tickets, or 15 % of the places, in one hour before the slot starts):")
    for s, f, g, t in sorted(jumps)[-15:] or []:
        print(f"    {DAYS[datetime.strptime(s, '%Y-%m-%d %H:%M').weekday()]} {s}: +{g} of {t}, seen {f}")
    if not jumps:
        print("    none yet")

    # 3. till check
    later = sum(1 for s, rs in slots.items()
                if any(r[0] < s for r in rs) and any(r[0] >= s for r in rs)
                and [r for r in rs if r[0] >= s][-1][3] < [r for r in rs if r[0] < s][-1][3])
    lastrun = con.execute("SELECT max(fetched_at) FROM runs WHERE pool=? AND error IS NULL", (pool,)).fetchone()[0]
    started = sum(1 for s, rs in slots.items() if s < lastrun and any(r[0] < s for r in rs))
    print(f"  Slots that kept selling after they started: {later} of {started}\n")
