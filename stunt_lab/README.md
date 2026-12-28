# Stunt Lab

A Godot 4.7 test bench and a level layout for a stunt-truck game.

- **Flip plates** (`scripts/plate.gd`): back flip, front flip, barrel roll, corkscrew, triple flip.
- **Punch dome** (`scripts/dome.gd`): can be hit from any direction.
- **Boost strips** before each plate, so every truck arrives at about the same speed.
- **The Sweep** (`scripts/level.gd`): seven stations on one lap.

All throws come from moving bodies touching the truck. No code adds spin or impulses
to the truck. There are no landing ramps.

## Run

    godot --path . level.tscn                                   # watch a lap (computer driver)
    godot --path . level.tscn -- --map                          # save out/map.png
    godot --headless --path . --fixed-fps 60                    # test every piece
    python3 report.py out/sweep.json
    python3 level_report.py <godot binary>                      # 25 laps

## Results

A landing counts with at least 300 degrees of turn, finishing on the wheels.

| Piece | Landed (30 tries, 14 to 34 m/s) |
|---|---|
| Back flip | 25 |
| Front flip | 30 |
| Barrel roll | 30 |
| Corkscrew | 30 |
| Triple flip | 25 |
| Punch dome | 24 |

Whole laps: 165 of 175 stations paid, 5 wrecks, 25 of 25 laps finished, 17 perfect.

## Limits

- The truck is a stand-in and the driver is a script. No person has driven this.
- No wings or air control.
- Walls and ceiling are not built; only the curve at the foot of the wall.
- The domes were tested alone, not during a lap.
