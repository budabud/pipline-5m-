extends RefCounted
## The game's counting: each axis of the truck on its own, a turn from 300
## degrees, or a cartwheel (roll of 145 with 125 of spin).


static func paid(r: Dictionary) -> bool:
	var flip := absf(r.flip)
	var roll := absf(r.roll)
	var spin := absf(r.spin)
	return maxf(flip, maxf(roll, spin)) >= 300.0 or (roll >= 145.0 and spin >= 125.0)
