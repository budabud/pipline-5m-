#!/usr/bin/env python3
"""Drive every wall and roof station in the full level with several drivers.
   python3 upper_report.py <godot binary> [station number ...]

Landed means: the plate fired, the jump counts by the game's rule, the truck came
down on the floor on its wheels no faster than 40 m/s, and was still on its wheels
at the end, including after any second launch off a floor piece."""
import json, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
from score import paid, upright

godot = sys.argv[1]
only = [int(a) for a in sys.argv[2:]] or list(range(7))
NAMES = ["wall roll", "roof triple roll", "wall backflip", "roof roll", "roof front flip",
         "wall corkscrew", "wall double flip"]
jobs = [(i, c, v, o) for i in only for c in (0, 1) for v in (35, 37, 39) for o in (-1.5, 0.0, 1.5)]


def run(job):
    i, c, v, o = job
    out = subprocess.run([godot, "--headless", "--path", ".", "--fixed-fps", "60", "level.tscn", "--", "--test",
                          f"--station={i}", f"--copy={c}", f"--speed={v}", f"--offset={o}"],
                         capture_output=True, text=True, timeout=300).stdout
    line = next((l for l in out.splitlines() if l.startswith("RUN ")), None)
    return (job, json.loads(line[4:]) if line else None)


with ThreadPoolExecutor(4) as pool:
    results = list(pool.map(run, jobs))
json.dump(results, open("out/upper_report.json", "w"))
total = 0
for i, name in ((i, NAMES[i]) for i in only):
    rows = [(j, r) for j, r in results if j[0] == i]
    ok = hit = 0
    for _, r in rows:
        if r is None:
            continue
        hit += r["hit"]
        after = [j for j in r["jumps"] if j["after_hit"]]
        if after:
            j = after[0]
            ok += paid(j) and upright(j, r["upright"]) and j["land_y"] < 3.5 and j["impact"] <= 40.0
    total += ok
    print(f"{name:<18} hit {hit:>2}/{len(rows)}   landed {ok:>2}/{len(rows)}")
print(f"TOTAL landed {total}/{len(results)}")
