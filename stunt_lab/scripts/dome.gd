extends AnimatableBody3D
## PUNCH DOME: a round, low dome that can be hit from any side, on the floor, a
## wall or the roof. As the truck crosses it, it punches straight out of the
## surface. Hit dead centre it tips for a flip; hit on
## a flank it tips sideways for a roll; in between gives a corkscrew.
## Contact does all the work.

var radius := 7.0
var base_height := 0.7
var rise := 3.3
var rise_s := 0.26
var flip_deg := 22.0
var roll_deg := 38.0
var color := Color(1.0, 0.2, 0.35)
var fires := 0
var only: Node = null   # test lanes: react to this truck alone

var _home := Transform3D()
var _t := -1.0
var _cool := 0.0
var _dir := Vector3.FORWARD
var _side := 0.0


func _ready() -> void:
	sync_to_physics = false
	collision_layer = 1
	collision_mask = 0
	var sphere := (radius * radius + base_height * base_height) / (2.0 * base_height)
	var points := PackedVector3Array()
	for ring in 5:
		var r := radius * ring / 4.0
		var y := sqrt(sphere * sphere - r * r) - (sphere - base_height)
		for k in 28:
			var a := TAU * k / 28.0
			points.append(Vector3(r * cos(a), y, r * sin(a)))
	for k in 28:
		var a := TAU * k / 28.0
		points.append(Vector3(radius * cos(a), -1.2, radius * sin(a)))
	var shape := ConvexPolygonShape3D.new()
	shape.points = points
	var cs := CollisionShape3D.new()
	cs.shape = shape
	add_child(cs)
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	for ring in 4:
		for k in 28:
			var quad := [points[ring * 28 + k], points[(ring + 1) * 28 + k], points[(ring + 1) * 28 + (k + 1) % 28], points[ring * 28 + (k + 1) % 28]]
			var tint := color if (k / 2) % 2 == 0 else color.darkened(0.45)
			for i in [0, 1, 2, 0, 2, 3]:
				st.set_color(tint)
				st.add_vertex(quad[i])
	st.generate_normals()
	var mi := MeshInstance3D.new()
	mi.mesh = st.commit()
	var m := StandardMaterial3D.new()
	m.vertex_color_use_as_albedo = true
	m.cull_mode = BaseMaterial3D.CULL_DISABLED
	m.emission_enabled = true
	m.emission = color
	m.emission_energy_multiplier = 0.25
	mi.material_override = m
	add_child(mi)
	_home = transform
	set_meta("ground_v", Vector3.ZERO)
	set_meta("ground_w", Vector3.ZERO)


func _lift(t: float) -> float:
	if t < 0.0:
		return 0.0
	if t < rise_s:
		return t / rise_s
	if t < rise_s + 0.15:
		return 1.0
	return maxf(0.0, 1.0 - (t - rise_s - 0.15) / 0.6)


func _pose(t: float) -> Transform3D:
	var k := _lift(t)
	var right := _dir.cross(Vector3.UP).normalized()
	var side := smoothstep(0.2, 0.5, absf(_side) / radius)
	var rot := Basis(_dir, deg_to_rad(roll_deg) * side * signf(_side) * k) * Basis(right, deg_to_rad(flip_deg) * (1.0 - side) * k)
	return Transform3D(rot, Vector3(0, rise * k, 0))


func _physics_process(delta: float) -> void:
	_cool = maxf(0.0, _cool - delta)
	if _t < 0.0 and _cool == 0.0:
		_watch()
	var before := _pose(_t)
	if _t >= 0.0:
		_t += delta
		if _t > rise_s + 0.75:
			_t = -1.0
			_cool = 0.5
	var now := _pose(_t)
	transform = _home * now
	var turn := (now.basis * before.basis.inverse()).get_rotation_quaternion()
	var out: Basis = (get_parent() as Node3D).global_transform.basis * _home.basis
	var w := Vector3.ZERO
	if turn.get_angle() > 0.00001:
		w = out * turn.get_axis() * turn.get_angle() / delta
	set_meta("ground_w", w)
	set_meta("ground_v", out * ((now.origin - before.origin) / delta))


func _watch() -> void:
	for truck in [only] if only else get_tree().get_nodes_in_group("trick_target"):
		# Everything here is in the dome's own frame: +Y is out of the surface.
		var to: Vector3 = -(global_transform.affine_inverse() * (truck as Node3D).global_position)
		var v: Vector3 = global_transform.basis.inverse() * (truck as RigidBody3D).linear_velocity
		var flat := Vector3(v.x, 0, v.z)
		if flat.length() < 8.0 or absf(to.y) > 3.0:
			continue
		var d := flat.normalized()
		var ahead := to.dot(d)
		var across := -to.dot(d.cross(Vector3.UP))
		if ahead > -1.0 and ahead <= flat.length() * rise_s * 0.7 and absf(across) < radius * 0.85:
			_dir = d
			_side = across
			_t = 0.0
			fires += 1
			return
