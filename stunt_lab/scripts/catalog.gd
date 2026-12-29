extends RefCounted
## Level pieces by name: a boost strip feeding a flip plate, so every truck arrives
## at the same speed and lands in the same place. `make` builds one at `root`'s
## origin (truck arrives toward -Z).

const Shapes := preload("res://scripts/shapes.gd")
const Plate := preload("res://scripts/plate.gd")
const Dome := preload("res://scripts/dome.gd")

## Tuned in the lab (tune.py). "v" is the boost strip speed in m/s.
const TRICKS := {
	"uppercut": {"mode": "nose", "deg": 27.0, "sweet": 0.7, "rise_s": 0.34, "v": 25.0, "time_k": 0.5, "soft_k": 0.0, "color": Color(1.0, 0.75, 0.05)},
	"tail_slapper": {"mode": "tail", "deg": 22.0, "sweet": 0.7, "rise_s": 0.34, "v": 25.0, "time_k": 0.5, "soft_k": 0.75, "color": Color(1.0, 0.45, 0.05)},
	"barrel": {"mode": "right", "deg": 48.0, "sweet": 0.65, "rise_s": 0.3, "hinge_x": -1.8, "width": 6.0, "v": 25.0, "time_k": 0.5, "soft_k": 0.75, "color": Color(0.15, 0.75, 1.0)},
	"cork": {"mode": "cork", "deg": 42.0, "sweet": 0.75, "rise_s": 0.26, "skew": 55.0, "hinge_x": -1.5, "width": 8.0, "v": 25.0, "time_k": 0.5, "soft_k": 0.5, "color": Color(0.75, 0.3, 1.0)},
	"triple": {"mode": "nose", "deg": 30.0, "sweet": 0.7, "rise_s": 0.2, "v": 25.0, "time_k": 0.8, "soft_k": 0.75, "color": Color(1.0, 0.2, 0.35)},
}
const STRIP := 14.0
const DEFAULTS := {"width": 14.0, "length": 12.0, "rise_s": 0.26}


static func spec_of(name: String, override := {}) -> Dictionary:
	var spec: Dictionary = DEFAULTS.duplicate()
	spec.merge(TRICKS[name], true)
	spec.merge(override, true)
	return spec


static func make(name: String, root: Node3D, mirror := 1.0, override := {}) -> Array:
	if name == "dome":
		var dome := Dome.new()
		for key in override:
			dome.set(key, override[key])
		dome.position = Vector3(0, 0, -9)
		root.add_child(dome)
		return [Vector3(0, 0, 2), Vector3(0, 0, -9)]
	var spec := spec_of(name, override)
	var strip := Shapes.boost_strip(STRIP, 12.0, spec.v)
	strip.position = Vector3(0, 1.25, STRIP * 0.5 + 2.0)
	root.add_child(strip)
	var plate := Plate.new()
	plate.mode = spec.mode
	if mirror < 0.0 and spec.mode == "right":
		plate.mode = "left"
	elif mirror < 0.0 and spec.mode == "left":
		plate.mode = "right"
	plate.width = spec.width
	plate.length = spec.length
	plate.degrees = spec.deg
	plate.sweet = spec.sweet
	plate.rise_s = spec.rise_s
	plate.hinge_x = spec.get("hinge_x", -1.0)
	plate.skew = spec.get("skew", 45.0)
	plate.tuned_v = spec.v
	plate.time_k = spec.get("time_k", 0.0)
	plate.soft_k = spec.get("soft_k", 0.0)
	plate.color = spec.color
	root.add_child(plate)
	return [Vector3(0, 0, 2), Vector3(0, 0, -spec.length)]
