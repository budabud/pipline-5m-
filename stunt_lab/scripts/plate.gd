extends AnimatableBody3D
## FLIP PLATE: a flush floor plate that snaps up as a truck crosses it. Which edge
## stays hinged picks the trick. Contact does all the work; nothing is written to
## the truck.
##   "nose"  hinge at the entry edge, the far end kicks up: backflip
##   "tail"  hinge at the far edge, the near end kicks up: front flip
##   "right" the slats under the truck's right wheels kick up: barrel roll left
##   "left"  the slats under its left wheels kick up: barrel roll right
##   "cork"  slanted hinge, the far right corner kicks highest: flip and roll at once
## Side plates lift only the lane slats beside the truck's own line, so the roll
## works wherever across the plate it drives.
## Local frame: the truck arrives driving toward -Z; the plate covers z 0..-length.

var mode := "nose"
var width := 9.0
var length := 12.0
var degrees := 22.0
var rise_s := 0.26
var hold_s := 0.25
var back_s := 0.9
var sweet := 0.7        # where along the plate the truck should be at full rise
var tuned_v := 25.0     # the speed the plate was tuned for, m/s
var time_k := 0.0       # faster truck: snap quicker by (tuned_v / v) ^ time_k
var soft_k := 0.0       # faster truck: tilt less by (tuned_v / v) ^ soft_k
var _rise := 0.26
var _deg := 22.0
var hinge_x := -1.0     # side plates: hinge line, metres from the truck's centre
var skew := 45.0        # cork only: 0 is a pure backflip, 90 a pure roll
var mirrored := false   # cork only: kick the far left corner instead
var _line := 0.0        # where across the plate the truck is that fired it
var _slab: Array[Node3D] = []
var color := Color(1.0, 0.75, 0.05)
var fires := 0
var only: Node = null   # test lanes: react to this truck alone

var _home := Transform3D()
var _t := -1.0
var _cool := 0.0


func _ready() -> void:
	sync_to_physics = false
	collision_layer = 1
	collision_mask = 0
	var size := Vector3(width, 0.7, length)
	var shape := BoxShape3D.new()
	shape.size = size
	var shift := _shift()
	var cs := CollisionShape3D.new()
	cs.shape = shape
	cs.position = Vector3(shift, 0.02 - 0.35, -length * 0.5)
	add_child(cs)
	var mi := MeshInstance3D.new()
	var bm := BoxMesh.new()
	bm.size = size
	mi.mesh = bm
	mi.material_override = _mat(color.darkened(0.35), 0.35)
	mi.position = cs.position
	add_child(mi)
	# A bright bar along the edge that jumps.
	var bar := MeshInstance3D.new()
	var bbm := BoxMesh.new()
	var along_x := mode == "nose" or mode == "tail" or mode == "cork"
	bbm.size = Vector3(width if along_x else 0.7, 0.1, 0.7 if along_x else length)
	bar.mesh = bbm
	bar.material_override = _mat(color, 1.6)
	bar.position = {"nose": Vector3(0, 0.06, -length + 0.35), "tail": Vector3(0, 0.06, -0.35),
		"right": Vector3(shift + width * 0.5 - 0.35, 0.06, -length * 0.5),
		"left": Vector3(shift - width * 0.5 + 0.35, 0.06, -length * 0.5),
		"cork": Vector3(shift, 0.06, -length + 0.35)}[mode]
	add_child(bar)
	_slab = [cs, mi, bar]
	_home = transform
	set_meta("ground_v", Vector3.ZERO)
	set_meta("ground_w", Vector3.ZERO)


func _mat(c: Color, glow: float) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = c
	m.roughness = 0.6
	if glow > 0.0:
		m.emission_enabled = true
		m.emission = c
		m.emission_energy_multiplier = glow
	return m


func _shift() -> float:
	if mode == "right" or (mode == "cork" and not mirrored):
		return _line + hinge_x + width * 0.5
	if mode == "left" or mode == "cork":
		return _line - hinge_x - width * 0.5
	return 0.0


func _hinge() -> Array:
	match mode:
		"cork":
			var a := deg_to_rad(skew)
			if mirrored:
				return [Vector3(_line - hinge_x, 0, 0), Vector3(cos(a), 0, -sin(a))]
			return [Vector3(_line + hinge_x, 0, 0), Vector3(cos(a), 0, sin(a))]
		"tail":
			return [Vector3(0, 0, -length), Vector3.LEFT]
		"right":
			return [Vector3(_line + hinge_x, 0, 0), Vector3.BACK]
		"left":
			return [Vector3(_line - hinge_x, 0, 0), Vector3.FORWARD]
	return [Vector3.ZERO, Vector3.RIGHT]


func _angle(t: float) -> float:
	if t < 0.0:
		return 0.0
	if t < _rise:
		var k := t / _rise
		return deg_to_rad(_deg) * k * k * (3.0 - 2.0 * k)
	if t < _rise + hold_s:
		return deg_to_rad(_deg)
	return deg_to_rad(_deg) * maxf(0.0, 1.0 - (t - _rise - hold_s) / back_s)


func _physics_process(delta: float) -> void:
	_cool = maxf(0.0, _cool - delta)
	if _t < 0.0 and _cool == 0.0:
		_watch()
	var hinge: Array = _hinge()
	var pivot: Vector3 = hinge[0]
	var axis: Vector3 = hinge[1]
	var before := _angle(_t)
	if _t >= 0.0:
		_t += delta
		if _t > _rise + hold_s + back_s:
			_t = -1.0
			_cool = 0.5
	var now := _angle(_t)
	var rot := Basis(axis, now)
	transform = _home * Transform3D(rot, pivot - rot * pivot)
	# Speed of the moving surface, so the springs feel it coming up.
	var up_to_world: Transform3D = (get_parent() as Node3D).global_transform
	var w: Vector3 = up_to_world.basis * (_home.basis * axis) * ((now - before) / delta)
	set_meta("ground_w", w)
	set_meta("ground_v", w.cross(global_position - up_to_world * (_home * pivot)))


## Fire early enough that the truck is at the sweet spot when the plate tops out.
func _watch() -> void:
	for truck in [only] if only else get_tree().get_nodes_in_group("trick_target"):
		var p: Vector3 = global_transform.affine_inverse() * (truck as Node3D).global_position
		var v: Vector3 = global_transform.basis.inverse() * (truck as RigidBody3D).linear_velocity
		if -v.z < 8.0 or absf(p.x) > maxf(width * 0.5, 8.0) or absf(p.y) > 2.0:
			continue
		var spot := -length * sweet
		var ratio := tuned_v / maxf(-v.z, tuned_v)
		var rise := rise_s * pow(ratio, time_k)
		if p.z > spot and p.z + v.z * rise <= spot:
			_rise = rise
			_deg = degrees * pow(ratio, soft_k)
			# Choose the slats from where the truck will be, then lift them.
			var before := _shift()
			_line = p.x + v.x * rise
			for part in _slab:
				part.position.x += _shift() - before
			_t = 0.0
			fires += 1
			return
