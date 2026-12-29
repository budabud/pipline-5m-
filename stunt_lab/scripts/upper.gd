extends RefCounted
## Hits on the walls and roof. A route leaves the floor at an angle, climbs, and
## meets one flip plate: either on the wall, or just past the top of the curve
## into the roof, where every truck that got up there is still touching.
## `t0` is where round the ellipse the route reaches the foot of the curve, `dir`
## which way round it goes, `ang` how steeply it climbs.

const Shell := preload("res://scripts/shell.gd")
const Shapes := preload("res://scripts/shapes.gd")
const Plate := preload("res://scripts/plate.gd")
const Dome := preload("res://scripts/dome.gd")

## Settings found by searching in upper_lab. "ang" is the climb angle the route
## was tuned for and "strip" how far short of the curve its boost strip sits.
const HITS := {
	"wall_roll": {"kind": "wall", "ang": 18.0, "strip": 14.0, "name": "WALL ROLL", "color": Color(0.15, 0.75, 1.0),
		"spec": {"mode": "left", "deg": 52, "sweet": 0.76, "rise_s": 0.41, "hinge_x": -1.8, "width": 9.0, "v": 32.0, "time_k": 0.5, "soft_k": 0.0}},
	"wall_back": {"kind": "wall", "ang": 52.0, "strip": 22.0, "name": "WALL BACKFLIP", "color": Color(1.0, 0.75, 0.05),
		"spec": {"mode": "nose", "deg": 36.0, "sweet": 1.14, "rise_s": 0.34, "v": 32.0, "time_k": 0.5, "soft_k": 0.0}},
	"wall_cork": {"kind": "wall", "ang": 18.0, "strip": 3.0, "name": "WALL CORKSCREW", "color": Color(0.75, 0.3, 1.0),
		"spec": {"mode": "cork", "deg": 49.0, "sweet": 0.3, "rise_s": 0.14, "skew": 47.0, "hinge_x": -1.8, "width": 12.0, "v": 32.0, "time_k": 0.5, "soft_k": 0.0}},
	"wall_double": {"kind": "wall", "ang": 52.0, "strip": 18.0, "name": "WALL DOUBLE FLIP", "color": Color(1.0, 0.45, 0.05),
		"spec": {"mode": "nose", "deg": 36.0, "sweet": 0.64, "rise_s": 0.22, "v": 32.0, "time_k": 1.0, "soft_k": 0.0}},
	"roof_triple": {"kind": "crown", "ang": 44.0, "strip": 3.0, "name": "ROOF TRIPLE ROLL", "color": Color(1.0, 0.2, 0.35),
		"spec": {"mode": "left", "deg": 50.0, "sweet": 0.46, "rise_s": 0.18, "hinge_x": -1.8, "width": 12.0, "v": 37.0, "time_k": 0.5, "soft_k": 0.5}},
	"roof_roll": {"kind": "crown", "ang": 42.0, "strip": 3.0, "name": "ROOF ROLL", "color": Color(0.3, 1.0, 0.4),
		"spec": {"mode": "cork", "deg": 35.0, "sweet": 1.2, "rise_s": 0.36, "skew": 78, "hinge_x": -1.8, "width": 9.0, "v": 32.0, "time_k": 0.5, "soft_k": 0.5}},
	"roof_front": {"kind": "crown", "ang": 41.0, "strip": 18.0, "name": "ROOF FRONT FLIP", "color": Color(1.0, 0.4, 0.85),
		"spec": {"mode": "tail", "deg": 38.0, "sweet": 1.14, "rise_s": 0.33, "v": 32.0, "time_k": 1.0, "soft_k": 0.5}},
}
## [hit, metres round the ellipse from the west end to where its plate starts].
## Metres run the way the floor lap goes. The other half of the arena is the same
## seven turned half way round.
const STATIONS := [
	["wall_roll", 110.0], ["roof_triple", 193.0], ["wall_back", 260.0], ["roof_roll", 450.0],
	["roof_front", 403.0], ["wall_cork", 480.0], ["wall_double", 545.0],
]
const ROOF_DOMES := [Vector2(0, 0), Vector2(60, 30), Vector2(-60, 30), Vector2(60, -30), Vector2(-60, -30)]

const SPEED := 37.0     # flat out: the boost strip and the climb ask for this
const RUN_IN := 45.0    # metres of floor before the curve starts
const STRIP_LENGTH := 12.0
const LENGTH := {"wall": 12.0, "crown": 12.0}


## Spot on the surface `u` metres along a route, `side` metres to its right.
static func spot(r: Dictionary, u: float, side := 0.0) -> Array:
	var a := deg_to_rad(r.ang)
	var s: float = u * sin(a) - side * cos(a) * r.dir
	var arc: float = u * cos(a) + side * sin(a) * r.dir
	var t: float = r.t0
	var left := arc
	while absf(left) > 0.001:
		var step := clampf(left, -4.0, 4.0)
		t += r.dir * step / Shell.rate(t)
		left -= step
	return [Shell.point(t, s), Shell.normal(t, s)]


static func start_u(r: Dictionary) -> float:
	return -RUN_IN / sin(deg_to_rad(r.ang)) * 0.5


## The boost strip sits just short of the curve, clear of the floor lap.
static func strip_u(r: Dictionary) -> float:
	return -float(r.strip) / sin(deg_to_rad(r.ang))


## How far along the route the plate starts.
static func plate_u(r: Dictionary) -> float:
	var a := deg_to_rad(r.ang)
	var s: float = r.get("at", Shell.S_WALL + 4.0) if r.kind == "wall" else Shell.S_ROOF - 1.0
	return s / sin(a)


static func path(r: Dictionary, side := 0.0) -> Array:
	var pts := []
	var u := start_u(r)
	var end := Shell.S_ROOF / sin(deg_to_rad(r.ang)) + 40.0
	while u < end:
		pts.append(spot(r, u, side)[0])
		u += 3.0
	return pts


## The boost strip on the floor and the plate up the surface.
static func place(r: Dictionary, root: Node3D, spec: Dictionary, speed := SPEED) -> Node3D:
	var u := strip_u(r)
	var a := spot(r, u)
	var b := spot(r, u + 4.0)
	var strip := Shapes.boost_strip(STRIP_LENGTH, 9.0, speed)
	strip.transform = Shell.mount(a[0] + a[1] * 1.25, a[1], b[0] - a[0])
	root.add_child(strip)
	var pu := plate_u(r)
	var c := spot(r, pu)
	var d := spot(r, pu + LENGTH[r.kind])
	if spec.mode == "dome":
		var dome := Dome.new()
		var mid := spot(r, pu + 7.0)
		dome.flip_deg = spec.get("flip_deg", 22.0)
		dome.roll_deg = spec.get("roll_deg", 38.0)
		dome.rise = spec.get("rise", 3.3)
		dome.rise_s = spec.get("rise_s", 0.26)
		dome.transform = Shell.mount(mid[0], mid[1], d[0] - c[0])
		root.add_child(dome)
		return dome
	var plate := Plate.new()
	plate.mode = spec.mode
	# Side plates are written for a climb going one way round; swap for the other.
	if r.dir < 0 and spec.mode == "right":
		plate.mode = "left"
	elif r.dir < 0 and spec.mode == "left":
		plate.mode = "right"
	plate.mirrored = r.dir < 0 and spec.mode == "cork"
	plate.width = spec.get("width", 14.0)
	plate.length = LENGTH[r.kind]
	plate.degrees = spec.deg
	plate.sweet = spec.sweet
	plate.rise_s = spec.rise_s
	plate.hinge_x = spec.get("hinge_x", -1.0)
	plate.skew = spec.get("skew", 30.0)
	plate.tuned_v = spec.get("v", 32.0)
	plate.time_k = spec.get("time_k", 0.5)
	plate.soft_k = spec.get("soft_k", 0.5)
	plate.color = spec.get("color", Color(1.0, 0.75, 0.05))
	plate.transform = Shell.mount(c[0], c[1], d[0] - c[0])
	root.add_child(plate)
	return plate


## Angle round the ellipse, `m` metres on from the west end in the lap direction.
static func t_at(m: float) -> float:
	var t := PI
	var left := m
	while absf(left) > 0.001:
		var step := clampf(left, -2.0, 2.0)
		t -= step / Shell.rate(t)
		left -= step
	return t


## The route for station `i`; `copy` 1 is the same station across the arena.
static func route(i: int, copy := 0, ang := 0.0, at := -1000.0, strip := 0.0) -> Dictionary:
	var hit: Dictionary = HITS[STATIONS[i][0]]
	var r := {"kind": hit.kind, "ang": ang if ang > 0.0 else hit.ang, "dir": -1, "t0": 0.0,
		"strip": strip if strip > 0.0 else hit.get("strip", 9.0)}
	var arc0: float = (at if at > -1000.0 else STATIONS[i][1]) - plate_u(r) * cos(deg_to_rad(r.ang))
	r.t0 = t_at(arc0) + PI * copy
	return r


## Every wall and roof hit and the roof domes. Returns {"i:copy": piece}.
static func place_all(root: Node3D) -> Dictionary:
	var pieces := {}
	for copy in 2:
		for i in STATIONS.size():
			var hit: Dictionary = HITS[STATIONS[i][0]]
			var spec: Dictionary = hit.spec.duplicate()
			spec.color = hit.color
			pieces["%d:%d" % [i, copy]] = place(route(i, copy), root, spec)
	var n := 0
	for d in ROOF_DOMES:
		var dome := Dome.new()
		dome.roll_deg = 52.0
		dome.flip_deg = 50.0
		dome.rise_s = 0.34
		dome.transform = Shell.mount(Vector3(d.x, Shell.ROOF, d.y), Vector3.DOWN, Vector3.LEFT)
		root.add_child(dome)
		pieces["dome:%d" % n] = dome
		n += 1
	return pieces
