#!/usr/bin/env python3
"""Summarise a lab sweep. `-v` prints every trial.

A trick LANDS when the truck turned at least 300 degrees in total and finished
the run on its wheels."""
import json, sys
from collections import defaultdict

args = [a for a in sys.argv[1:] if a != "-v"]
rows = json.load(open(args[0] if args else "out/sweep.json"))
groups = defaultdict(list)
for r in rows:
    j = max(r["jumps"], key=lambda j: j["air"], default=None)
    r["j"] = j
    turn = (j["flip"] ** 2 + j["roll"] ** 2 + j["spin"] ** 2) ** 0.5 if j else 0
    r["ok"] = bool(j) and turn >= 300 and j["upright"] > 0.6 and r["end_upright"] > 0.8
    groups[r["shape"]].append(r)
    if "-v" in sys.argv and j:
        print(f"{r['shape']:<13} v{r['v']:<3.0f} off{r['off']:>5.1f} air {j['air']:.2f} high {j['height']:>4.1f} "
              f"dist {j['dist']:>5.1f} flip {j['flip']:>5.0f} roll {j['roll']:>5.0f} spin {j['spin']:>5.0f} "
              f"land {j['upright']:>5.2f} {'OK' if r['ok'] else ''}")
print(f"{'piece':<13}{'landed':>8}{'air s':>7}{'high m':>7}{'far m':>7}{'flip':>7}{'roll':>7}")
for shape, rs in groups.items():
    js = [r["j"] for r in rs if r["j"]]
    if not js:
        print(f"{shape:<13}   no jumps")
        continue
    mid = lambda k: sorted(abs(j[k]) for j in js)[len(js) // 2]
    ok = sum(r["ok"] for r in rs)
    print(f"{shape:<13}{ok:>4}/{len(rs):<3}{mid('air'):>7.2f}{mid('height'):>7.1f}{mid('dist'):>7.1f}"
          f"{mid('flip'):>7.0f}{mid('roll'):>7.0f}")
