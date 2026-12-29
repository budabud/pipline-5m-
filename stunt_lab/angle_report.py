#!/usr/bin/env python3
"""How forgiving is each wall and roof hit to a driver who climbs at the wrong angle?
   python3 angle_report.py <godot binary>

Each hit gets nine runs, from 6 degrees shallow to 6 degrees steep, with mixed
speeds and side offsets. It runs on the bare wall, without the floor pieces."""
import json, subprocess, sys
from score import paid, upright

NAMES = ["wall roll", "roof triple roll", "wall backflip", "roof roll", "roof front flip",
         "wall corkscrew", "wall double flip"]
# (climb angle error, speed, side offset)
RUNS = [(-6, 37, 0.0), (-3, 35, -1.5), (-3, 39, 1.5), (0, 35, 0.0), (0, 37, -1.5),
        (0, 39, 1.5), (3, 35, 1.5), (3, 39, -1.5), (6, 37, 0.0)]


def landed(row):
    after = [j for j in row["jumps"] if j["after_hit"]]
    if not row["hit"] or not after:
        return False
    j = after[0]
    return (paid(j) and upright(j, row.get("end_upright", 0.0))
            and j["land_y"] < 3.5 and j["impact"] <= 40.0)


subprocess.run(["mkdir", "-p", "out"])
total = 0
for i, name in enumerate(NAMES):
    with open("out/angle.json", "w") as f:
        json.dump([{"station": i, "turn": t, "v": v, "off": o} for t, v, o in RUNS], f)
    subprocess.run([sys.argv[1], "--headless", "--path", ".", "--fixed-fps", "60", "--quit-after", "900",
                    "upper_lab.tscn", "--", "--grid=out/angle.json", "--out=out/angle_out.json"],
                   capture_output=True, timeout=300, check=True)
    with open("out/angle_out.json") as f:
        rows = json.load(f)
    ok = [landed(r) for r in rows]
    total += sum(ok)
    marks = "  ".join(f"{t:+d}:{'yes' if k else 'no '}" for (t, _, _), k in zip(RUNS, ok))
    print(f"{name:<18} landed {sum(ok)}/9    {marks}")
print(f"TOTAL landed {total}/{len(NAMES) * len(RUNS)}")
