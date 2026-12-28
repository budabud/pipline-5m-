#!/usr/bin/env python3
"""Drive one lap with several drivers and print what each landed.
   python3 level_report.py <godot binary>"""
import json, subprocess, sys

godot = sys.argv[1]
totals = []
for offset in (-3.0, -1.5, 0.0, 1.5, 3.0):
    for pace in (0.8, 0.9, 1.0, 1.1, 1.2):
        out = subprocess.run([godot, "--headless", "--path", ".", "--fixed-fps", "60", "level.tscn", "--",
                              "--test", f"--offset={offset}", f"--pace={pace}"],
                             capture_output=True, text=True, timeout=300).stdout
        line = next((l for l in out.splitlines() if l.startswith("RUN ")), None)
        if line is None:
            print(f"line {offset:+.0f} pace {pace:.2f}: no result", out[-400:])
            continue
        r = json.loads(line[4:])
        tricks = []
        for j in r["jumps"]:
            total = (j["flip"] ** 2 + j["roll"] ** 2 + j["spin"] ** 2) ** 0.5
            if total >= 300:
                tricks.append("ok" if j["upright"] > 0.6 else "WRECK")
        other = [j for j in r["jumps"] if (j["flip"] ** 2 + j["roll"] ** 2 + j["spin"] ** 2) ** 0.5 < 300]
        totals.append((tricks.count("ok"), tricks.count("WRECK"), r["lap"]))
        print(f"line {offset:+.1f} m, pace {pace:.2f}: lap {'done' if r['lap'] else 'NOT done'} in {r['time']}s, "
              f"tricks landed {tricks.count('ok')}/7, wrecked {tricks.count('WRECK')}, short jumps {len(other)}, "
              f"end upright {r['upright']}")
print(f"TOTAL: {sum(a for a, _, _ in totals)} of {7 * len(totals)} stations paid, {sum(b for _, b, _ in totals)} wrecks, "
      f"{sum(c for _, _, c in totals)} of {len(totals)} laps finished, {sum(a >= 7 for a, _, _ in totals)} perfect laps")
