# Stunt Lab

A Godot 4.7 test bench and a level layout for a stunt-truck game.

- **Flip plates** (`scripts/plate.gd`): back flip, front flip, barrel roll, corkscrew, triple flip.
- **Punch dome** (`scripts/dome.gd`): can be hit from any direction.
- **Boost strips** before each plate, so every truck arrives at about the same speed.
- **The Sweep** (`scripts/level.gd`):
  - floor: seven stations on one lap, and five domes in the middle;
  - walls and roof (`scripts/upper.gd`): seven hits, each placed twice (8 on the walls,
    6 just over the edge of the roof), and five domes on the roof.

All throws come from moving bodies touching the truck. No code adds spin or impulses
to the truck. There are no landing ramps.

## Run

    godot --path . level.tscn                                 # watch a floor lap (computer driver)
    godot --path . level.tscn -- --station=2 --copy=0         # watch a wall or roof hit (0 to 6)
    godot --path . level.tscn -- --map                        # save out/map.png
    godot --path . level.tscn -- --map-upper                  # save out/map_upper.png
    godot --headless --path . --fixed-fps 60                  # test every floor piece
    python3 report.py out/sweep.json
    python3 level_report.py <godot binary>                    # 25 floor laps
    python3 upper_report.py <godot binary>                    # 126 wall and roof runs
    python3 angle_report.py <godot binary>                    # wrong climb angle

## What counts

As in the game: at least 300 degrees on one axis of the truck (flip, roll or spin),
or a cartwheel (145 of roll with 125 of spin). Landed also means finishing on the
wheels, and on the walls and roof touching down at no more than 40 m/s.

## Results

Floor pieces (30 tries each, 14 to 34 m/s):

| Piece | Landed |
|---|---|
| Back flip | 30 |
| Front flip | 30 |
| Barrel roll | 30 |
| Corkscrew | 30 |
| Triple flip | 25 |
| Punch dome | 23 |

The floor "corkscrew" is really a double back flip under this count: it has very little roll.

Floor laps: 163 of 175 stations paid, 7 wrecks, 25 of 25 laps finished, 15 perfect.

Wall and roof hits, in the full level. "Full level" is 18 runs on the intended line
(35 to 39 m/s). "Wrong angle" is 9 runs from 6 degrees shallow to 6 degrees steep,
on the bare wall.

| Hit | Full level | Wrong angle | Climb angle |
|---|---|---|---|
| Wall roll | 13/18 | 5/9 | 18 |
| Roof triple roll | 16/18 | 8/9 | 44 |
| Wall back flip | 18/18 | 9/9 | 52 |
| Roof roll | 17/18 | 7/9 | 42 |
| Roof front flip | 17/18 | 7/9 | 41 |
| Wall corkscrew | 15/18 | 7/9 | 18 |
| Wall double flip | 18/18 | 8/9 | 52 |

Roof domes: 6 of 9 landed when tested alone. They have not been tested during a level run.

## Limits

- The truck is a stand-in and the driver is a script. No person has driven this.
- No wings or air control.
- Holding the wall and roof copies the game's grip rule, but its downforce value is
  unknown and set to zero here. A wall or roof run only holds with speed.
- Roof hits touch down at 38 to 40 m/s, close to what wrecks the stock truck.
