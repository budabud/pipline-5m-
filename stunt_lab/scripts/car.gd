extends RigidBody3D
## Test truck with the game's stock handling numbers: 1520 kg, four ray springs,
## air gravity x1.3, spin x1.5 once at take-off, and nothing else turns it in the
## air. Forward is -Z. Plates and domes throw it by contact only.

signal jump_done(report: Dictionary)

const MOUNTS: Array[Vector3] = [Vector3(-0.822, 0.533, -1.5), Vector3(0.822, 0.533, -1.5),
	Vector3(-0.855, 0.528, 1.5), Vector3(0.855, 0.528, 1.5)]
const RADII := [0.371, 0.371, 0.368, 0.368]
const REST := 0.44
const TRAVEL := 0.26
const DROOP := 0.16           # wheels still count as touching this far past full reach
const SPRING := 39500.0
const DAMPER := 4250.0
const ANTI_ROLL := 6500.0
const ENGINE := 16850.0
const REST_Y := 0.184          # body origin height when parked on flat ground
const HULL := [Vector3(-.82, .48, -1.38), Vector3(.82, .48, -1.38), Vector3(-.82, .48, 1.38), Vector3(.82, .48, 1.38),
	Vector3(-.92, .84, -2.34), Vector3(.92, .84, -2.34), Vector3(-.92, .84, 2.34), Vector3(.92, .84, 2.34),
	Vector3(-.96, .82, -1.45), Vector3(.96, .82, -1.45), Vector3(-.96, .82, 1.45), Vector3(.96, .82, 1.45),
	Vector3(-.88, 1.30, -2.18), Vector3(.88, 1.30, -2.18), Vector3(-.88, 1.30, 2.22), Vector3(.88, 1.30, 2.22)]

var target_speed := 25.0
var downforce := 0.0          # N per (m/s)^2; the game's value is not known, 0 is the harder case
var inverted_time := 0.0
var _last_vy := 0.0
var path: Array = []
var path_index := 0
var grounded := 4
var air_time := 0.0
var boost_hold := 0.0
var visual_color := Color(0.95, 0.35, 0.1)
var _pad_cool := 0.0
var _jump := {}
var _was_air := false
var _wheel_nodes: Array[MeshInstance3D] = []


func _ready() -> void:
	mass = 1520.0
	inertia = Vector3(2875, 2750, 965)
	center_of_mass_mode = RigidBody3D.CENTER_OF_MASS_MODE_CUSTOM
	center_of_mass = Vector3(0, 0.36, -0.05)
	linear_damp_mode = RigidBody3D.DAMP_MODE_REPLACE
	angular_damp_mode = RigidBody3D.DAMP_MODE_REPLACE
	linear_damp = 0.032
	angular_damp = 0.0
	continuous_cd = true
	can_sleep = false
	contact_monitor = true
	max_contacts_reported = 6
	collision_layer = 2
	collision_mask = 1
	add_to_group("trick_target")
	var mat := PhysicsMaterial.new()
	mat.friction = 0.22
	mat.bounce = 0.04
	physics_material_override = mat
	var shape := ConvexPolygonShape3D.new()
	shape.points = PackedVector3Array(HULL)
	var col := CollisionShape3D.new()
	col.shape = shape
	add_child(col)
	_build_visual()


func _build_visual() -> void:
	_box(Vector3(1.85, 0.5, 4.6), Vector3(0, 0.75, 0), visual_color)
	_box(Vector3(1.7, 0.5, 1.9), Vector3(0, 1.2, 0.25), visual_color.lightened(0.3))
	_box(Vector3(1.6, 0.36, 0.05), Vector3(0, 1.22, -0.72), Color(0.08, 0.1, 0.16))
	_box(Vector3(1.9, 0.08, 0.55), Vector3(0, 1.38, 2.05), Color(0.04, 0.04, 0.05))
	for i in 4:
		var w := MeshInstance3D.new()
		var cyl := CylinderMesh.new()
		cyl.top_radius = 0.48
		cyl.bottom_radius = 0.48
		cyl.height = 0.42
		w.mesh = cyl
		w.material_override = _mat(Color(0.05, 0.05, 0.06))
		w.rotation_degrees = Vector3(0, 0, 90)
		w.position = Vector3(MOUNTS[i].x * 1.12, 0.3, MOUNTS[i].z)
		add_child(w)
		_wheel_nodes.append(w)


func _box(size: Vector3, pos: Vector3, color: Color) -> void:
	var mi := MeshInstance3D.new()
	var bm := BoxMesh.new()
	bm.size = size
	mi.mesh = bm
	mi.material_override = _mat(color)
	mi.position = pos
	add_child(mi)


func _mat(color: Color) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = color
	m.roughness = 0.55
	return m


func forward_speed() -> float:
	return linear_velocity.dot(-global_transform.basis.z)


## A boost strip: only ever raises speed, and only when the truck points along it.
func speed_pad(dir: Vector3, speed: float) -> void:
	if _pad_cool > 0.0 or grounded == 0:
		return
	var fwd := -global_transform.basis.z
	if fwd.dot(dir) < 0.85:
		return
	var have := linear_velocity.dot(fwd)
	if have < speed:
		linear_velocity += fwd * (speed - have)
	_pad_cool = 0.65
	boost_hold = 1.0


func _physics_process(delta: float) -> void:
	var space := get_world_3d().direct_space_state
	var xf := global_transform
	var up := xf.basis.y
	var com := xf * center_of_mass
	var steer := _steer_angle()
	var hits: Array = [{}, {}, {}, {}]
	var comp := [0.0, 0.0, 0.0, 0.0]
	grounded = 0
	for i in 4:
		var mount: Vector3 = xf * MOUNTS[i]
		var q := PhysicsRayQueryParameters3D.create(mount + up * 0.3, mount - up * (REST + RADII[i] + DROOP))
		q.collision_mask = 1
		var hit := space.intersect_ray(q)
		var spring_len := REST
		if not hit.is_empty() and (hit.normal as Vector3).dot(up) > 0.25:
			hits[i] = hit
			grounded += 1
			spring_len = (mount - (hit.position as Vector3)).dot(up) - RADII[i]
			comp[i] = clampf(REST - spring_len, 0.0, TRAVEL + 0.12)
		_wheel_nodes[i].position.y = MOUNTS[i].y - clampf(spring_len, 0.0, REST)

	for i in 4:
		var hit: Dictionary = hits[i]
		if hit.is_empty():
			continue
		var mount: Vector3 = xf * MOUNTS[i]
		var point: Vector3 = hit.position
		var n: Vector3 = hit.normal
		var ground_vel := Vector3.ZERO
		var floor_node: Object = hit.collider
		if floor_node.has_meta("ground_v"):
			var gw: Vector3 = floor_node.get_meta("ground_w")
			ground_vel = floor_node.get_meta("ground_v") + gw.cross(point - (floor_node as Node3D).global_position)
		var v: Vector3 = linear_velocity + angular_velocity.cross(point - com) - ground_vel
		var other: int = i ^ 1
		var load_n: float = SPRING * comp[i] - DAMPER * v.dot(up) + ANTI_ROLL * (comp[i] - comp[other])
		load_n = clampf(load_n, 0.0, mass * 9.8 * 3.0)
		apply_force(up * load_n, mount - global_position)

		var fwd := -xf.basis.z
		if i < 2:
			fwd = fwd.rotated(up, steer)
		fwd = (fwd - n * fwd.dot(n)).normalized()
		var side := n.cross(fwd).normalized()
		var mu := 1.30 if i < 2 else 1.44
		var stiff := 13.7 if i < 2 else 15.6
		var slip := atan2(v.dot(side), maxf(absf(v.dot(fwd)), 4.0))
		var f_side := -mu * load_n * tanh(stiff * slip)
		var want := (target_speed - forward_speed()) * mass * 1.2
		var brake := 0.0 if boost_hold > 0.0 else -mass * 9.0
		want = clampf(want, brake, ENGINE)
		var f_fwd := clampf(want * (0.175 if i < 2 else 0.325), -mu * load_n, mu * load_n)
		# Tyre forces act partway up to the centre of mass so grip alone does not roll it.
		var lever := point + up * (com - point).dot(up) * 0.6 - global_position
		apply_force(side * f_side + fwd * f_fwd, lever)

	_press(hits, up, delta)
	_pad_cool = maxf(0.0, _pad_cool - delta)
	boost_hold = maxf(0.0, boost_hold - delta)
	_belly_guard()
	_track_jump(delta)


func _belly_guard() -> void:
	# The game limits roll while the belly drags; keep that so results match.
	if get_contact_count() == 0 or grounded < 2 or global_transform.basis.y.y < 0.5:
		return
	var local := global_transform.basis.inverse() * angular_velocity
	if absf(local.z) > 0.15:
		local.z = signf(local.z) * 0.15
		angular_velocity = global_transform.basis * local


## The game's wall ride: downforce, plus extra push into anything steeper than
## about 39 degrees once over 18 m/s. On the shell it never fades; on a moving
## piece it lets go after 3 s upside down.
func _press(hits: Array, up: Vector3, delta: float) -> void:
	if grounded == 0:
		inverted_time = 0.0
		return
	var n := Vector3.ZERO
	var on_shell := false
	for hit in hits:
		if not hit.is_empty():
			n += hit.normal
			on_shell = on_shell or (hit.collider as Object).has_meta("shell")
	n = n.normalized()
	inverted_time = inverted_time + delta if n.y < -0.25 else 0.0
	var fade := 1.0 if on_shell else clampf(1.0 - (inverted_time - 3.0) / 0.8, 0.0, 1.0)
	var speed := linear_velocity.length()
	var push := speed * speed * downforce
	if n.y < 0.78 and speed > 18.0:
		var glue := clampf((speed - 16.0) / 32.0, 0.0, 1.6) * mass * 28.0
		apply_central_force(-n * (push + glue) * fade)
	else:
		apply_central_force(-up * push * fade)


## Pure pursuit: aim a set distance further along the line than where the truck is
## now, so a crooked landing eases back instead of circling a missed point.
func _steer_angle() -> float:
	if path.size() < 2:
		return 0.0
	var here := global_position
	while path_index + 1 < path.size() - 1:
		var seg: Vector3 = path[path_index + 1] - path[path_index]
		if (here - path[path_index]).dot(seg) > seg.length_squared():
			path_index += 1
		else:
			break
	var i := mini(path_index, path.size() - 2)
	var seg0: Vector3 = path[i + 1] - path[i]
	var along := clampf((here - path[i]).dot(seg0) / maxf(seg0.length_squared(), 0.01), 0.0, 1.0)
	var target: Vector3 = path[i] + seg0 * along
	var left := clampf(forward_speed() * 0.8, 14.0, 26.0)
	while i + 1 < path.size():
		var step: Vector3 = path[i + 1] - target
		var dist := step.length()
		if dist >= left:
			target += step / dist * left
			break
		left -= dist
		target = path[i + 1]
		i += 1
		if i + 1 >= path.size():
			# Past the last point: carry straight on instead of turning back for it.
			target += step_dir(path[i] - path[i - 1]) * left
	var local := global_transform.affine_inverse() * target
	return clampf(atan2(-local.x, -local.z) * 1.2, -0.45, 0.45)


func step_dir(v: Vector3) -> Vector3:
	return v.normalized() if v.length_squared() > 0.0001 else Vector3.ZERO


func _track_jump(delta: float) -> void:
	var com := global_transform * center_of_mass
	var airborne := grounded == 0 and get_contact_count() == 0
	if grounded == 0:
		apply_central_force(Vector3.DOWN * 9.8 * 0.3 * mass)
		if not _was_air:
			angular_velocity *= 1.5
	_was_air = grounded == 0
	if airborne:
		if air_time == 0.0:
			_jump = {"start": com, "impact": 0.0, "pitch": 0.0, "roll": 0.0, "yaw": 0.0, "peak": com.y, "speed": linear_velocity.length()}
		air_time += delta
		var w := global_transform.basis.inverse() * angular_velocity
		_jump.pitch += rad_to_deg(w.x * delta)
		_jump.roll += rad_to_deg(w.z * delta)
		_jump.yaw += rad_to_deg(w.y * delta)
		_jump.peak = max(_jump.peak, com.y)
		_last_vy = linear_velocity.y
	else:
		if air_time > 0.35:
			var start: Vector3 = _jump.start
			jump_done.emit({
				"air": snappedf(air_time, 0.01),
				"dist": snappedf(Vector2(com.x - start.x, com.z - start.z).length(), 0.1),
				"height": snappedf(_jump.peak - start.y, 0.1),
				"flip": snappedf(_jump.pitch, 1.0),
				"roll": snappedf(_jump.roll, 1.0),
				"spin": snappedf(_jump.yaw, 1.0),
				"upright": snappedf(global_transform.basis.y.y, 0.01),
				"speed": snappedf(_jump.speed, 0.1),
				"land_x": snappedf(com.x, 0.1),
				"land_z": snappedf(com.z, 0.1),
				"start_x": snappedf(start.x, 0.1),
				"start_z": snappedf(start.z, 0.1),
				"impact": snappedf(-_last_vy, 0.1),
				"land_y": snappedf(com.y, 0.1),
			})
		air_time = 0.0
