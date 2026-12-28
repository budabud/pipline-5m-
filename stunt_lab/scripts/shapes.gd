extends RefCounted
## Meshes and trigger areas built in code.


static func material(color: Color, glow := 0.0) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = color
	m.roughness = 0.7
	m.cull_mode = BaseMaterial3D.CULL_DISABLED
	if glow > 0.0:
		m.emission_enabled = true
		m.emission = color
		m.emission_energy_multiplier = glow
	return m


## Turns a grid of surface points into a solid: top face, side skirts and back wall.
static func solid(fn: Callable, nu: int, nw: int, color: Color, lip_stripe := true) -> StaticBody3D:
	var faces := PackedVector3Array()
	var tints := PackedColorArray()
	var grid: Array = []
	for i in nu + 1:
		var row: Array = []
		for j in nw + 1:
			row.append(fn.call(float(i) / nu, float(j) / nw - 0.5))
		grid.append(row)
	for i in nu:
		var stripe := color if (i / 2) % 2 == 0 else color.darkened(0.25)
		if lip_stripe and i >= nu - 1:
			stripe = Color(1, 1, 1)
		for j in nw:
			_quad(faces, tints, grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1], stripe)
		for j in [0, nw]:
			var a: Vector3 = grid[i][j]
			var b: Vector3 = grid[i + 1][j]
			_quad(faces, tints, a, b, Vector3(b.x, 0, b.z), Vector3(a.x, 0, a.z), color.darkened(0.5))
	for j in nw:
		var a: Vector3 = grid[nu][j]
		var b: Vector3 = grid[nu][j + 1]
		_quad(faces, tints, a, b, Vector3(b.x, 0, b.z), Vector3(a.x, 0, a.z), color.darkened(0.55))
	return _body(faces, tints)


static func _quad(faces: PackedVector3Array, tints: PackedColorArray, a: Vector3, b: Vector3, c: Vector3, d: Vector3, col: Color) -> void:
	for p in [a, b, c, a, c, d]:
		faces.append(p)
		tints.append(col)


static func _body(faces: PackedVector3Array, tints: PackedColorArray) -> StaticBody3D:
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	for i in range(0, faces.size(), 3):
		var n := (faces[i + 2] - faces[i]).cross(faces[i + 1] - faces[i]).normalized()
		for k in 3:
			st.set_normal(n)
			st.set_color(tints[i + k])
			st.add_vertex(faces[i + k])
	var mi := MeshInstance3D.new()
	mi.mesh = st.commit()
	var m := material(Color.WHITE)
	m.vertex_color_use_as_albedo = true
	mi.material_override = m
	var body := StaticBody3D.new()
	body.add_child(mi)
	var shape := ConcavePolygonShape3D.new()
	shape.backface_collision = true
	shape.set_faces(faces)
	var cs := CollisionShape3D.new()
	cs.shape = shape
	body.add_child(cs)
	return body


## BOOST STRIP: brings every truck to the same speed, so the jump after it lands
## in the same place every time. That is what makes a chain of ramps line up.
static func boost_strip(length: float, width: float, speed: float) -> Area3D:
	var area := _trigger(Vector3(width, 2.5, length))
	var mi := MeshInstance3D.new()
	var bm := BoxMesh.new()
	bm.size = Vector3(width, 0.06, length)
	mi.mesh = bm
	mi.material_override = material(Color(0.1, 1.0, 0.7), 0.9)
	mi.position.y = -1.22
	area.add_child(mi)
	area.set_script(load("res://scripts/boost.gd"))
	area.speed = speed
	return area


static func _trigger(size: Vector3) -> Area3D:
	var area := Area3D.new()
	area.collision_layer = 0
	area.collision_mask = 2
	var shape := BoxShape3D.new()
	shape.size = size
	var cs := CollisionShape3D.new()
	cs.shape = shape
	area.add_child(cs)
	return area
