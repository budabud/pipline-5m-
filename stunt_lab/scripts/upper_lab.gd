extends Node3D
## Runs wall and roof routes side by side, one copy of the arena each.
##   godot --headless --path . --fixed-fps 60 upper_lab.tscn -- --grid=out/u.json --out=out/u_out.json
## The grid is a list of {station, ang, strip, spec:{...plate}, v, off, turn};
## only station is required. `turn` is the driver's climb angle error in degrees.

const Shell := preload("res://scripts/shell.gd")
const Upper := preload("res://scripts/upper.gd")
const Car := preload("res://scripts/car.gd")
const LANE := 520.0

var trials: Array = []
var clock := 0.0
var seconds := 11.0
var out_path := "out/u_out.json"


func _ready() -> void:
	var jobs: Array = []
	for a in OS.get_cmdline_user_args():
		if a.begins_with("--grid="):
			jobs = JSON.parse_string(FileAccess.get_file_as_string("res://" + a.substr(7)))
		elif a.begins_with("--out="):
			out_path = a.substr(6)
	for i in jobs.size():
		_spawn(i, jobs[i])


func _spawn(i: int, job: Dictionary) -> void:
	var lane := Node3D.new()
	lane.position = Vector3((i % 16) * LANE, 0, (i / 16) * LANE)
	add_child(lane)
	var floor_body := StaticBody3D.new()
	floor_body.set_meta("shell", true)
	var box := BoxShape3D.new()
	box.size = Vector3(470, 2.0, 340)
	var cs := CollisionShape3D.new()
	cs.shape = box
	floor_body.add_child(cs)
	floor_body.position = Vector3(0, -1.0, 0)
	lane.add_child(floor_body)
	lane.add_child(Shell.build(true, false))
	var station := int(job.station)
	var r: Dictionary = Upper.route(station, 0, job.get("ang", 0.0), job.get("at", -1000.0), job.get("strip", 0.0))
	var v: float = job.get("v", Upper.SPEED)
	var spec: Dictionary = job.get("spec", Upper.HITS[Upper.STATIONS[station][0]].spec)
	var plate := Upper.place(r, lane, spec)
	var drive := _turned(r, job.get("turn", 0.0), lane, v)
	var car := Car.new()
	car.target_speed = v
	for p in Upper.path(drive, job.get("off", 0.0)):
		car.path.append(lane.position + p)
	var f: Vector3 = (car.path[1] - car.path[0]).normalized()
	car.transform = Shell.mount(car.path[0] + Vector3(0, Car.REST_Y, 0), Vector3.UP, f)
	car.linear_velocity = f * 30.0
	add_child(car)
	plate.only = car
	var t := {"job": job, "jumps": [], "car": car, "lane": lane.position, "plate": plate, "hit": false, "v_hit": 0.0}
	car.jump_done.connect(func(rep: Dictionary) -> void:
		rep.land_x = snappedf(rep.land_x - t.lane.x, 0.1)
		rep.land_z = snappedf(rep.land_z - t.lane.z, 0.1)
		rep.after_hit = t.hit
		t.jumps.append(rep)
		if t.hit and not t.has("rest"):
			t.rest = clock + 2.0
			t.car.path = [])
	trials.append(t)


## The route a driver takes who climbs `turn` degrees off the intended angle but
## still crosses the same point of the plate. It gets its own boost strip.
func _turned(r: Dictionary, turn: float, lane: Node3D, speed: float) -> Dictionary:
	if turn == 0.0:
		return r
	var drive: Dictionary = r.duplicate()
	drive.ang = r.ang + turn
	var reach: float = Upper.plate_u(r) * cos(deg_to_rad(r.ang)) \
		- Upper.plate_u(drive) * cos(deg_to_rad(drive.ang))
	var t: float = drive.t0
	while absf(reach) > 0.001:
		var step := clampf(reach, -2.0, 2.0)
		t += drive.dir * step / Shell.rate(t)
		reach -= step
	drive.t0 = t
	var u := Upper.strip_u(drive)
	var a := Upper.spot(drive, u)
	var b := Upper.spot(drive, u + 4.0)
	var strip := Upper.Shapes.boost_strip(Upper.STRIP_LENGTH, 9.0, speed)
	strip.transform = Shell.mount(a[0] + a[1] * 1.25, a[1], b[0] - a[0])
	lane.add_child(strip)
	return drive


func _physics_process(delta: float) -> void:
	clock += delta
	for t in trials:
		if not t.hit and t.plate.fires > 0:
			t.hit = true
			t.v_hit = t.car.linear_velocity.length()
		if t.has("rest") and clock >= t.rest and not t.has("end"):
			t.end = t.car.global_transform.basis.y.y
	if clock < seconds:
		return
	var rows: Array = []
	for t in trials:
		var row: Dictionary = t.job.duplicate()
		row.jumps = t.jumps
		row.hit = t.hit
		row.v_hit = snappedf(t.v_hit, 0.1)
		row.end_upright = snappedf(t.get("end", t.car.global_transform.basis.y.y), 0.01)
		rows.append(row)
	var f := FileAccess.open("res://" + out_path, FileAccess.WRITE)
	f.store_string(JSON.stringify(rows))
	f.close()
	get_tree().quit()
