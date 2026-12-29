extends Node3D
## LEVEL 1, "THE SWEEP": seven trick stations on a fast ring near the walls of a
## 450 x 320 m arena with punch domes in the middle, plus fourteen hits up the
## walls and just over the edge of the roof (upper.gd).
##   godot --path . level.tscn                                   watch a floor lap
##   godot --path . level.tscn -- --station=3 --copy=0           one wall or roof hit
##   godot --headless --path . --fixed-fps 60 level.tscn -- --test --offset=1 --pace=1.0
##   godot --path . level.tscn -- --map      (or --map-upper)
##   godot --path . --write-movie out/run.avi --fixed-fps 30 level.tscn -- --film [--station=n]

const Car := preload("res://scripts/car.gd")
const Catalog := preload("res://scripts/catalog.gd")
const Shapes := preload("res://scripts/shapes.gd")
const Dome := preload("res://scripts/dome.gd")
const Shell := preload("res://scripts/shell.gd")
const Upper := preload("res://scripts/upper.gd")
const Score := preload("res://scripts/score.gd")

const HALF_X := 170.0          # the ring, inside the 225 x 160 half-axes of the arena
const HALF_Z := 112.0
const CORNER := 50.0
const CORNER_SPEED := 22.0
## side, metres along that side to the boost strip, piece, mirror
const STATIONS := [
	[0, 4.0, "barrel", 1.0], [0, 70.0, "uppercut", 1.0], [0, 170.0, "barrel", -1.0],
	[1, 6.0, "cork", 1.0],
	[2, 4.0, "tail_slapper", 1.0], [2, 104.0, "uppercut", 1.0],
	[3, 2.0, "triple", 1.0],
]
const DOMES := [Vector2(0, 0), Vector2(62, 26), Vector2(-62, 26), Vector2(62, -26), Vector2(-62, -26)]

var line: Array = []
var line_speed: Array = []
var sides: Array = []          # [start point, forward, length] of each straight
var mode := "play"
var offset := 0.0
var pace := 1.0
var clock := 0.0
var car: Car
var jumps: Array = []
var camera: Camera3D
var label: Label
var banner: Label
var combo := 0
var best := 0
var banner_time := 0.0
var station := -1              # >= 0: drive that wall or roof station instead of the lap
var station_copy := 0
var speed := Upper.SPEED
var pieces := {}
var hit_at := -1.0             # when the station's plate fired
var rest_at := -1.0            # two seconds after it came down


func _ready() -> void:
	for a in OS.get_cmdline_user_args():
		if a == "--test":
			mode = "test"
		elif a == "--film":
			mode = "film"
		elif a == "--map":
			mode = "map"
		elif a == "--map-upper":
			mode = "map-upper"
		elif a.begins_with("--offset="):
			offset = a.substr(9).to_float()
		elif a.begins_with("--pace="):
			pace = a.substr(7).to_float()
		elif a.begins_with("--station="):
			station = a.substr(10).to_int()
		elif a.begins_with("--copy="):
			station_copy = a.substr(7).to_int()
		elif a.begins_with("--speed="):
			speed = a.substr(8).to_float()
	_ring()
	_floor()
	var shell := Shell.build(not mode.begins_with("map"))
	add_child(shell)
	# Each picture shows one layer; driving has both.
	if mode != "map-upper":
		_pieces()
	if mode != "map":
		pieces = Upper.place_all(self)
	_add_truck()
	if mode != "test":
		_dress()


## A rounded rectangle driven anticlockwise seen from above, starting bottom left.
func _ring() -> void:
	var lx := (HALF_X - CORNER) * 2.0
	var lz := (HALF_Z - CORNER) * 2.0
	var corners := [Vector3(-HALF_X + CORNER, 0, HALF_Z - CORNER), Vector3(HALF_X - CORNER, 0, HALF_Z - CORNER),
		Vector3(HALF_X - CORNER, 0, -HALF_Z + CORNER), Vector3(-HALF_X + CORNER, 0, -HALF_Z + CORNER)]
	var dirs := [Vector3(1, 0, 0), Vector3(0, 0, -1), Vector3(-1, 0, 0), Vector3(0, 0, 1)]
	var out := [Vector3(0, 0, 1), Vector3(1, 0, 0), Vector3(0, 0, -1), Vector3(-1, 0, 0)]
	for i in 4:
		var fwd: Vector3 = dirs[i]
		var length: float = lx if i % 2 == 0 else lz
		var begin: Vector3 = corners[i] + out[i] * CORNER
		sides.append([begin, fwd, length])
		var s := 0.0
		while s < length:
			line.append(begin + fwd * s)
			line_speed.append(CORNER_SPEED if s > length - 20.0 else 25.0)
			s += 10.0
		var hub: Vector3 = corners[(i + 1) % 4]
		var next_out: Vector3 = out[(i + 1) % 4]
		for k in range(0, 6):
			var a := PI * 0.5 * k / 6.0
			line.append(hub + (out[i] * cos(a) + next_out * sin(a)) * CORNER)
			line_speed.append(CORNER_SPEED)


func _floor() -> void:
	var body := StaticBody3D.new()
	body.set_meta("shell", true)
	var box := BoxShape3D.new()
	box.size = Vector3(470, 2, 340)
	var cs := CollisionShape3D.new()
	cs.shape = box
	body.add_child(cs)
	body.position.y = -1.0
	var mi := MeshInstance3D.new()
	var bm := BoxMesh.new()
	bm.size = box.size
	mi.mesh = bm
	mi.material_override = _floor_material()
	body.add_child(mi)
	add_child(body)


func _pieces() -> void:
	for st in STATIONS:
		var side: Array = sides[st[0]]
		var fwd: Vector3 = side[1]
		var basis := Basis.looking_at(fwd, Vector3.UP)
		var node := Node3D.new()
		# The catalog puts the strip 2..16 m before the plate's near edge.
		node.transform = Transform3D(basis, side[0] + fwd * (st[1] + Catalog.STRIP + 2.0))
		add_child(node)
		Catalog.make(st[2], node, st[3])
	for d in DOMES:
		var dome := Dome.new()
		dome.position = Vector3(d.x, 0, d.y)
		add_child(dome)


func _floor_material() -> StandardMaterial3D:
	var img := Image.create(64, 64, false, Image.FORMAT_RGB8)
	img.fill(Color(0.16, 0.17, 0.2))
	for i in 64:
		for k in 2:
			img.set_pixel(i, k, Color(0.34, 0.36, 0.42))
			img.set_pixel(k, i, Color(0.34, 0.36, 0.42))
	var m := StandardMaterial3D.new()
	m.albedo_texture = ImageTexture.create_from_image(img)
	m.uv1_triplanar = true
	m.uv1_world_triplanar = true
	m.uv1_scale = Vector3(0.125, 0.125, 0.125)
	m.roughness = 0.9
	return m


func _add_truck() -> void:
	car = Car.new()
	if station >= 0:
		_add_route_truck()
		return
	var fwd: Vector3 = sides[0][1]
	var right := fwd.cross(Vector3.UP)
	car.transform = Transform3D(Basis.looking_at(fwd, Vector3.UP), sides[0][0] + fwd * -2.0 + right * offset + Vector3(0, Car.REST_Y, 0))
	car.linear_velocity = fwd * CORNER_SPEED
	var path: Array = []
	for i in line.size():
		var here: Vector3 = line[i]
		var next: Vector3 = line[(i + 1) % line.size()]
		path.append(here + (next - here).normalized().cross(Vector3.UP) * offset)
	car.path = path + path.slice(0, 20)
	car.path_index = 0
	_watch_truck()


func _add_route_truck() -> void:
	var r := Upper.route(station, station_copy)
	var path := Upper.path(r, offset)
	var f: Vector3 = (path[1] - path[0]).normalized()
	car.transform = Shell.mount(path[0] + Vector3(0, Car.REST_Y, 0), Vector3.UP, f)
	car.linear_velocity = f * 30.0
	car.path = path
	car.target_speed = speed
	_watch_truck()


func _watch_truck() -> void:
	add_child(car)
	car.jump_done.connect(func(r: Dictionary) -> void:
		r.at = snappedf(clock, 0.01)
		r.after_hit = hit_at >= 0.0
		jumps.append(r)
		if mode != "test":
			_announce(r))


static func trick_name(r: Dictionary) -> String:
	if not Score.paid(r):
		return ""
	var f: float = r.flip
	var ro: float = r.roll
	var sp: float = r.spin
	var big := maxf(absf(f), maxf(absf(ro), absf(sp)))
	if big < 300.0:
		return "CARTWHEEL"
	var turns := int((big - 300.0) / 360.0) + 1
	var many: String = ["", "", "DOUBLE ", "TRIPLE ", "QUAD "][mini(turns, 4)]
	if absf(f) >= absf(ro) and absf(f) >= absf(sp):
		return many + ("BACKFLIP" if f > 0 else "FRONT FLIP")
	if absf(ro) >= absf(sp):
		return many + "BARREL ROLL"
	return many + "FLAT SPIN"


func _announce(r: Dictionary) -> void:
	var trick := trick_name(r)
	if trick == "":
		return
	if station >= 0:
		trick = Upper.HITS[Upper.STATIONS[station][0]].name
	if r.upright > 0.6:
		combo += 1
		best = maxi(best, combo)
		banner.text = "%s   x%d" % [trick, combo]
	else:
		combo = 0
		banner.text = "WRECKED"
	banner_time = 2.0


func _station_tick() -> void:
	var piece = pieces["%d:%d" % [station, station_copy]]
	if hit_at < 0.0 and piece.fires > 0:
		hit_at = clock
	# Stop 2 s after the last landing, so a second launch gets to finish too.
	var after := jumps.filter(func(j: Dictionary) -> bool: return j.after_hit)
	if not after.is_empty() and car.air_time == 0.0:
		rest_at = after.back().at + 2.0
		car.path = []          # down again: hold the wheel straight
	if mode == "film" and (clock > 14.0 or (rest_at > 0.0 and clock >= rest_at - 0.6)):
		get_tree().quit()
	if mode == "test" and (clock > 15.0 or (rest_at > 0.0 and clock >= rest_at and car.air_time == 0.0)):
		print("RUN ", JSON.stringify({"station": station, "copy": station_copy, "hit": hit_at >= 0.0,
			"upright": snappedf(car.global_transform.basis.y.y, 0.01), "jumps": jumps}))
		get_tree().quit()


func _physics_process(delta: float) -> void:
	clock += delta
	if station >= 0:
		if camera:
			_follow(delta)
		_station_tick()
		return
	var i: int = mini(car.path_index + 1, car.path.size() - 1) % line.size()
	var want: float = line_speed[i]
	car.target_speed = want * pace
	if camera and not mode.begins_with("map"):
		_follow(delta)
	var lapped: bool = car.path_index >= line.size()
	if mode == "test" and (lapped or clock > 90.0):
		print("RUN ", JSON.stringify({"offset": offset, "pace": pace, "lap": lapped, "time": snappedf(clock, 0.1),
			"upright": snappedf(car.global_transform.basis.y.y, 0.01), "jumps": jumps}))
		get_tree().quit()
	if mode == "film" and station < 0 and (lapped or clock > 75.0):
		get_tree().quit()


func _dress() -> void:
	var env := Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = Color(0.04, 0.05, 0.1)
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color(0.55, 0.55, 0.72)
	env.ambient_light_energy = 0.75
	var we := WorldEnvironment.new()
	we.environment = env
	add_child(we)
	var sun := DirectionalLight3D.new()
	sun.rotation_degrees = Vector3(-55, 30, 0)
	sun.light_energy = 1.1
	add_child(sun)
	camera = Camera3D.new()
	camera.far = 1500.0
	add_child(camera)
	camera.make_current()
	var ui := CanvasLayer.new()
	add_child(ui)
	if mode == "map":
		_map_view(ui)
		return
	if mode == "map-upper":
		_upper_map_view(ui)
		return
	if station >= 0:
		# The sun cannot light a roof from underneath.
		var fill := DirectionalLight3D.new()
		fill.rotation_degrees = Vector3(60, -40, 0)
		fill.light_energy = 0.7
		add_child(fill)
	label = _text(ui, Vector2(20, 14), 22)
	banner = _text(ui, Vector2(0, 62), 46)
	banner.size = Vector2(960, 60)
	banner.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	camera.fov = 68.0
	var fwd := -car.global_transform.basis.z
	camera.position = car.position - fwd * 10.0 + Vector3(0, 5, 0)
	camera.look_at(car.position)


func _map_view(ui: CanvasLayer) -> void:
	car.visible = false
	car.freeze = true
	camera.projection = Camera3D.PROJECTION_ORTHOGONAL
	camera.size = 345.0
	camera.position = Vector3(0, 400, 0)
	camera.rotation_degrees = Vector3(-90, 0, 0)
	var title := _text(ui, Vector2(16, 6), 26)
	title.text = "LEVEL 1: THE SWEEP (floor)"
	# The driving line.
	for i in line.size():
		_stripe(line[i], line[(i + 1) % line.size()], 1.1, Color(0.85, 0.88, 1.0), 0.3)
	# Each jump: a coloured flight from the plate to where the truck lands.
	var flights := [22.0, 54.0, 22.0, 72.0, 49.0, 53.0, 63.0]     # measured in a test lap
	var names := {"barrel": "ROLL", "uppercut": "BACKFLIP", "cork": "DOUBLE BACKFLIP",
		"tail_slapper": "FRONT FLIP", "triple": "TRIPLE FLIP"}
	for i in 8:
		await get_tree().process_frame
	var n := 0
	for st in STATIONS:
		n += 1
		var side: Array = sides[st[0]]
		var fwd: Vector3 = side[1]
		var lift: Vector3 = side[0] + fwd * (st[1] + Catalog.STRIP + 10.0)
		var land: Vector3 = lift + fwd * flights[n - 1]
		var color: Color = Catalog.TRICKS[st[2]].color
		_stripe(lift, land, 3.6, color, 2.0)
		var dot := MeshInstance3D.new()
		var disc := CylinderMesh.new()
		disc.top_radius = 5.0
		disc.bottom_radius = 5.0
		disc.height = 0.5
		dot.mesh = disc
		dot.material_override = Shapes.material(color, 1.0)
		dot.position = land + Vector3(0, 2.0, 0)
		add_child(dot)
		var inward := fwd.cross(Vector3.UP)
		if inward.dot(-lift) < 0:
			inward = -inward
		var p := camera.unproject_position((lift + land) * 0.5 + inward * (17.0 if absf(fwd.x) > 0.5 else 52.0))
		var l := _text(ui, p + Vector2(-90, -12), 16)
		l.size = Vector2(180, 20)
		l.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		l.text = "%d %s" % [n, names[st[2]]]
		l.add_theme_color_override("font_color", color.lightened(0.35))
	var mid := camera.unproject_position(Vector3(0, 0, -46))
	var d := _text(ui, mid + Vector2(-130, -12), 16)
	d.size = Vector2(260, 20)
	d.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	d.text = "PUNCH DOMES: hit any side"
	var key := _text(ui, camera.unproject_position(Vector3(0, 0, 48)) + Vector2(-190, -10), 14)
	key.size = Vector2(380, 20)
	key.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	key.text = "blue pad = boost    colour bar = flight    dot = landing"
	# Which way to drive.
	for side in sides:
		var f: Vector3 = side[1]
		var q := camera.unproject_position(side[0] + f * side[2] * 0.96)
		var arrow := _text(ui, q + Vector2(-10, -18), 26)
		arrow.text = "→" if f.x > 0.5 else "←" if f.x < -0.5 else "↑" if f.z < -0.5 else "↓"
	for i in 4:
		await get_tree().process_frame
	await RenderingServer.frame_post_draw
	DirAccess.make_dir_recursive_absolute("res://out")
	get_viewport().get_texture().get_image().save_png("res://out/map.png")
	get_tree().quit()


func _upper_map_view(ui: CanvasLayer) -> void:
	car.visible = false
	car.freeze = true
	camera.projection = Camera3D.PROJECTION_ORTHOGONAL
	camera.size = 360.0
	camera.position = Vector3(66, 400, 0)          # room for a legend on the right
	camera.rotation_degrees = Vector3(-90, 0, 0)
	var column := 1280.0 * get_viewport().get_visible_rect().size.x / 1600.0
	for i in 8:
		await get_tree().process_frame
	for copy in 2:
		for i in Upper.STATIONS.size():
			var hit: Dictionary = Upper.HITS[Upper.STATIONS[i][0]]
			var r := Upper.route(i, copy)
			var u := Upper.strip_u(r) - 8.0
			var last: Vector3 = Upper.spot(r, u)[0]
			while u < Upper.plate_u(r):
				u = minf(u + 4.0, Upper.plate_u(r))
				var next: Vector3 = Upper.spot(r, u)[0]
				_stripe(last, next, 1.4, hit.color, 80.0 - last.y)
				last = next
			var roof: bool = hit.kind == "crown"
			var mark := MeshInstance3D.new()
			if roof:
				var disc := CylinderMesh.new()
				disc.top_radius = 6.0
				disc.bottom_radius = 6.0
				disc.height = 0.5
				mark.mesh = disc
			else:
				var square := BoxMesh.new()
				square.size = Vector3(11, 0.5, 11)
				mark.mesh = square
			mark.material_override = Shapes.material(hit.color, 1.0)
			mark.position = Vector3(last.x, 90.0, last.z)
			add_child(mark)
			var inward := Vector3(-last.x / Shell.A, 0, -last.z / Shell.B).normalized()
			var tag := _text(ui, camera.unproject_position(mark.position + inward * 15.0) + Vector2(-10, -14), 20)
			tag.text = str(i + 1)
			tag.add_theme_color_override("font_color", hit.color.lightened(0.35))
	for d in Upper.ROOF_DOMES:
		_stripe(Vector3(d.x - 5, 0, d.y), Vector3(d.x + 5, 0, d.y), 10.0, Color(1.0, 0.2, 0.35), 80.0)
	var width := get_viewport().get_visible_rect().size
	_text(ui, Vector2(column, width.y * 0.04), 26).text = "LEVEL 1\nTHE SWEEP\nwalls + roof"
	for i in Upper.STATIONS.size():
		var hit: Dictionary = Upper.HITS[Upper.STATIONS[i][0]]
		var row := _text(ui, Vector2(column, width.y * (0.24 + i * 0.036)), 16)
		row.text = "%d  %s" % [i + 1, hit.name]
		row.add_theme_color_override("font_color", hit.color.lightened(0.35))
	_text(ui, Vector2(column, width.y * 0.54), 14).text = "square = on the wall\ncircle = on the roof\nline = climb to it\nblue pad = boost\nred blocks = roof domes\n\nSame number = same\nstunt on both sides.\n\nClimb the same way\nround as the floor lap."
	for i in 4:
		await get_tree().process_frame
	await RenderingServer.frame_post_draw
	DirAccess.make_dir_recursive_absolute("res://out")
	get_viewport().get_texture().get_image().save_png("res://out/map_upper.png")
	get_tree().quit()


func _stripe(a: Vector3, b: Vector3, width: float, color: Color, height: float) -> void:
	var mi := MeshInstance3D.new()
	var bm := BoxMesh.new()
	bm.size = Vector3(width, 0.2, a.distance_to(b))
	mi.mesh = bm
	mi.material_override = Shapes.material(color, 0.8)
	mi.transform = Transform3D(Basis.looking_at(b - a, Vector3.UP), (a + b) * 0.5 + Vector3(0, height, 0))
	add_child(mi)


func _text(parent: Node, pos: Vector2, size: int) -> Label:
	var l := Label.new()
	l.position = pos
	l.add_theme_font_size_override("font_size", size)
	l.add_theme_color_override("font_outline_color", Color.BLACK)
	l.add_theme_constant_override("outline_size", 7)
	parent.add_child(l)
	return l


## Chase camera for the walls and roof: ride on the surface's side of the truck,
## and in the air swing out toward the middle of the arena.
func _follow_upper(delta: float) -> void:
	var vel := car.linear_velocity
	var at := car.position
	var air: bool = car.air_time > 0.12
	var forward := vel.normalized() if vel.length() > 3.0 else -car.global_transform.basis.z
	var want: Vector3
	if air:
		var centre := Vector3(-at.x, 0, -at.z).normalized()
		var flat := Vector3(vel.x, 0, vel.z).normalized()
		want = at + centre * 17.0 - flat * 7.0 + Vector3(0, 4.0 if at.y < 30.0 else -5.0, 0)
	else:
		want = at - forward * 12.0 + car.global_transform.basis.y * 6.0
	want.y = clampf(want.y, 2.5, Shell.ROOF - 3.0)
	var edge := Vector2(want.x / (Shell.A - 4.0), want.z / (Shell.B - 4.0)).length()
	if edge > 1.0:
		want.x /= edge
		want.z /= edge
	camera.position = camera.position.lerp(want, 1.0 - exp(-5.0 * delta))
	camera.look_at(at + forward * 2.0)
	# The camera crosses in front of the plate as it swings round: do not let it block the shot.
	var piece: Node3D = pieces["%d:%d" % [station, station_copy]]
	piece.visible = camera.position.distance_to(piece.global_position) > 0.6 * camera.position.distance_to(at)
	banner_time -= delta
	banner.visible = banner_time > 0.0
	var hit: Dictionary = Upper.HITS[Upper.STATIONS[station][0]]
	label.text = "%s     %d mph     %d m up" % [hit.name, int(vel.length() * 2.237), int(at.y)]


func _follow(delta: float) -> void:
	if station >= 0:
		_follow_upper(delta)
		return
	var vel := car.linear_velocity
	var flat := Vector3(vel.x, 0, vel.z)
	if flat.length() < 3.0:
		return
	flat = flat.normalized()
	var right := flat.cross(Vector3.UP)
	# Ride behind; pull out to the side and back while the truck is in the air.
	var air: bool = car.air_time > 0.12
	var want := car.position - flat * (9.0 if air else 9.5) + right * (10.0 if air else 2.5) + Vector3(0, 2.0 if air else 4.2, 0)
	want.y = maxf(want.y, 2.5)
	camera.position = camera.position.lerp(want, 1.0 - exp(-6.0 * delta))
	camera.look_at(car.position + flat * 2.5 + Vector3(0, 0.6, 0))
	banner_time -= delta
	banner.visible = banner_time > 0.0
	label.text = "THE SWEEP     %d mph     combo x%d" % [int(vel.length() * 2.237), combo]
