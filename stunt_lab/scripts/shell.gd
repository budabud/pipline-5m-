extends RefCounted
## The arena shell: an ellipse with a flat floor, a curve up into the wall, the
## wall, a curve into the roof and a flat roof. All of it can be driven.
## A spot on the wall is (t, s): t is the angle round the ellipse, s the distance
## up the surface from where the floor starts to curve (negative = still floor).

const A := 225.0
const B := 160.0
const R1 := 16.0       # floor to wall
const R2 := 22.0       # wall to roof
const ROOF := 60.0
const S_WALL := R1 * PI * 0.5                  # s where the wall turns vertical
const S_TOP := S_WALL + ROOF - R1 - R2         # s where the roof curve starts
const S_ROOF := S_TOP + R2 * PI * 0.5          # s where the roof goes flat
## [distance in from the wall, height, inward part, upward part of the normal]
static func profile(s: float) -> Array:
	if s <= 0.0:
		return [R1 - s, 0.0, 0.0, 1.0]
	if s < S_WALL:
		var a := s / R1
		return [R1 - R1 * sin(a), R1 - R1 * cos(a), sin(a), cos(a)]
	if s < S_TOP:
		return [0.0, R1 + s - S_WALL, 1.0, 0.0]
	var b := minf((s - S_TOP) / R2, PI * 0.5)
	return [R2 - R2 * cos(b) + maxf(0.0, s - S_ROOF), ROOF - R2 + R2 * sin(b), cos(b), -sin(b)]


static func inward(t: float) -> Vector3:
	return -Vector3(cos(t) / A, 0, sin(t) / B).normalized()


static func point(t: float, s: float) -> Vector3:
	var p := profile(s)
	return Vector3(A * cos(t), 0, B * sin(t)) + inward(t) * p[0] + Vector3(0, p[1], 0)


static func normal(t: float, s: float) -> Vector3:
	var p := profile(s)
	return (inward(t) * p[2] + Vector3(0, p[3], 0)).normalized()


## Metres of ellipse per radian at t.
static func rate(t: float) -> float:
	return Vector2(A * sin(t), B * cos(t)).length()


## A place to mount a piece: up is the surface normal, -Z is the way you drive.
static func mount(at: Vector3, up: Vector3, forward: Vector3) -> Transform3D:
	var f := (forward - up * forward.dot(up)).normalized()
	return Transform3D(Basis(f.cross(up), up, -f), at)


static var _shared: ConcavePolygonShape3D


static func build(show_roof := true, show := true) -> StaticBody3D:
	var body := StaticBody3D.new()
	body.set_meta("shell", true)
	var rows: Array[float] = []
	for i in 13:
		rows.append(S_WALL * i / 12.0)
	for i in range(1, 5):
		rows.append(lerpf(S_WALL, S_TOP, i / 4.0))
	for i in range(1, 17):
		rows.append(lerpf(S_TOP, S_ROOF, i / 16.0))
	var around := 240
	var faces := PackedVector3Array()
	var walls := SurfaceTool.new()
	walls.begin(Mesh.PRIMITIVE_TRIANGLES)
	var roof := SurfaceTool.new()
	roof.begin(Mesh.PRIMITIVE_TRIANGLES)
	for k in around:
		var t0 := TAU * k / around
		var t1 := TAU * (k + 1) / around
		for i in rows.size() - 1:
			var quad := [point(t0, rows[i]), point(t0, rows[i + 1]), point(t1, rows[i + 1]), point(t1, rows[i])]
			var tone := Color(0.12, 0.2, 0.42) if (k / 3) % 2 == 0 else Color(0.09, 0.15, 0.32)
			if i % 6 == 0:
				tone = tone.lightened(0.18)
			for n in [0, 1, 2, 0, 2, 3]:
				faces.append(quad[n])
				walls.set_color(tone)
				walls.add_vertex(quad[n])
		for p in [Vector3(0, ROOF, 0), point(t0, S_ROOF), point(t1, S_ROOF)]:
			faces.append(p)
			roof.set_color(Color(0.07, 0.1, 0.2) if (k / 6) % 2 == 0 else Color(0.06, 0.08, 0.16))
			roof.add_vertex(p)
	if _shared == null:
		_shared = ConcavePolygonShape3D.new()
		_shared.backface_collision = true
		_shared.set_faces(faces)
	var cs := CollisionShape3D.new()
	cs.shape = _shared
	body.add_child(cs)
	if not show:
		return body
	for part in [walls, roof]:
		if part == roof and not show_roof:
			continue
		part.generate_normals()
		var mi := MeshInstance3D.new()
		mi.mesh = part.commit()
		var m := StandardMaterial3D.new()
		m.vertex_color_use_as_albedo = true
		m.cull_mode = BaseMaterial3D.CULL_DISABLED
		m.emission_enabled = true
		m.emission = Color(0.03, 0.05, 0.1)
		mi.material_override = m
		body.add_child(mi)
	return body
