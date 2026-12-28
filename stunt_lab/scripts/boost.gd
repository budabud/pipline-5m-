extends Area3D
## Drives every truck on it to `speed` along the strip (-Z of this node).

var speed := 26.0


func _physics_process(_delta: float) -> void:
	for body in get_overlapping_bodies():
		if body.has_method("speed_pad"):
			body.speed_pad(-global_transform.basis.z, speed)
