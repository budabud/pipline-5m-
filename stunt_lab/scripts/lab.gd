extends Node3D
## Runs many versions of the flip plates at once, one lane each.
##   godot --headless --path . --fixed-fps 60 -- --grid=out/grid.json --out=out/sweep.json
## The grid file is a list of {shape, v, off, set:{...plate overrides}}. Without one,
## every trick is run across a range of entry speeds and driving lines.

const Car := preload("res://scripts/car.gd")
const Catalog := preload("res://scripts/catalog.gd")

const LANE := 110.0
const APPROACH := 34.0

var seconds := 7.0
var out_path := "out/sweep.json"
var grid_path := ""
var trials: Array = []
var clock := 0.0


func _ready() -> void:
	for a in OS.get_cmdline_user_args():
		if a.begins_with("--out="):
			out_path = a.substr(6)
		elif a.begins_with("--grid="):
			grid_path = a.substr(7)
	var jobs: Array = []
	if grid_path != "":
		jobs = JSON.parse_string(FileAccess.get_file_as_string("res://" + grid_path))
	else:
		for n in Catalog.TRICKS.keys() + ["dome"]:
			var lines: Array = [-3.0, -1.5, 0.0, 1.5, 3.0] if n == "dome" else [-2.0, -1.0, 0.0, 1.0, 2.0]
			for v in [14.0, 20.0, 25.0, 28.0, 31.0, 34.0]:
				for off in lines:
					jobs.append({"shape": n, "v": v, "off": off, "set": {}})
	for i in jobs.size():
		_spawn(i, jobs[i])


func _spawn(i: int, job: Dictionary) -> void:
	var lane := Node3D.new()
	lane.position.x = i * LANE
	add_child(lane)
	var floor_body := StaticBody3D.new()
	var box := BoxShape3D.new()
	box.size = Vector3(LANE, 2.0, 700.0)
	var cs := CollisionShape3D.new()
	cs.shape = box
	floor_body.add_child(cs)
	floor_body.position = Vector3(0, -1.0, -250.0)
	lane.add_child(floor_body)
	var path := Catalog.make(job.shape, lane, 1.0, job.set)
	var car := Car.new()
	car.target_speed = job.v
	for p in path:
		car.path.append(lane.position + p + Vector3(job.off, 0, 0))
	car.position = lane.position + Vector3(job.off, Car.REST_Y, APPROACH)
	car.linear_velocity = Vector3(0, 0, -job.v)
	add_child(car)
	var t := {"job": job, "jumps": [], "car": car, "lane_x": lane.position.x}
	car.jump_done.connect(func(r: Dictionary) -> void:
		r.land_x = snappedf(r.land_x - t.lane_x, 0.1)
		t.jumps.append(r))
	trials.append(t)


func _physics_process(delta: float) -> void:
	clock += delta
	if clock < seconds:
		return
	var rows: Array = []
	for t in trials:
		var car: RigidBody3D = t.car
		var row: Dictionary = t.job.duplicate()
		row.jumps = t.jumps
		row.end_upright = snappedf(car.global_transform.basis.y.y, 0.01)
		rows.append(row)
	DirAccess.make_dir_recursive_absolute("res://out")
	var f := FileAccess.open("res://" + out_path, FileAccess.WRITE)
	f.store_string(JSON.stringify(rows))
	f.close()
	print("LAB_DONE ", rows.size(), " trials")
	get_tree().quit()
