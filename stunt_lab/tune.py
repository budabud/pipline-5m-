#!/usr/bin/env python3
"""Search plate settings in the lab and print the best for each trick.
   python3 tune.py <godot binary> [trick ...]"""
import itertools, json, subprocess, sys

godot = sys.argv[1]
tricks = sys.argv[2:] or ["uppercut", "tail_slapper", "barrel"]
BARREL = {"deg": [28, 32, 36, 40], "sweet": [0.55, 0.65, 0.75], "rise_s": [0.22, 0.27, 0.32], "hinge_x": [-1.8, -1.1, -0.5], "width": [6.0]}
FLIP = {"deg": [14, 18, 22, 26, 30], "sweet": [0.4, 0.55, 0.7, 0.85], "rise_s": [0.2, 0.26, 0.34]}
CORK = {"deg": [28, 34, 40], "sweet": [0.55, 0.7], "rise_s": [0.22, 0.3], "skew": [30, 45, 60], "hinge_x": [-1.8, -0.6], "width": [8.0]}
speeds, offs = [23, 27], [-1.2, 0.0, 1.2]
jobs = []
for name in tricks:
    space = BARREL if name.startswith("barrel") else CORK if name == "cork" else FLIP
    for combo in itertools.product(*space.values()):
        for v in speeds:
            for off in offs:
                st = dict(zip(space, combo))
                st["v"] = 25
                jobs.append({"shape": name, "v": v, "off": off, "set": st})
import os
os.makedirs("out", exist_ok=True)
rows = []
for i in range(0, len(jobs), 540):
    json.dump(jobs[i:i + 540], open("out/grid.json", "w"))
    subprocess.run([godot, "--headless", "--path", ".", "--fixed-fps", "60", "--",
                    "--grid=out/grid.json", "--out=out/tune.json"], check=True, capture_output=True, timeout=600)
    rows += json.load(open("out/tune.json"))

def score(r):
    j = max(r["jumps"], key=lambda j: j["air"], default=None)
    if not j:
        return False, None
    turn = (j["flip"] ** 2 + j["roll"] ** 2 + j["spin"] ** 2) ** 0.5
    return turn >= 300 and j["upright"] > 0.6 and r["end_upright"] > 0.8, j

best = {}
for r in rows:
    key = (r["shape"], tuple(sorted((k, v) for k, v in r["set"].items() if k != "v")))
    best.setdefault(key, []).append(score(r))
for name in tricks:
    ranked = sorted(((sum(o for o, _ in v), k, v) for k, v in best.items() if k[0] == name),
                    key=lambda t: t[0], reverse=True)
    print(f"== {name}: top settings (landed of {len(speeds) * len(offs)})")
    for n, k, v in ranked[:6]:
        js = [j for _, j in v if j]
        mid = lambda f: sorted(j[f] for j in js)[len(js) // 2] if js else 0
        print(f"  {dict(k[1])}: {n}  air {mid('air'):.2f} high {mid('height'):.1f} "
              f"dist {mid('dist'):.0f} flip {mid('flip'):.0f} roll {mid('roll'):.0f} spin {mid('spin'):.0f}")
