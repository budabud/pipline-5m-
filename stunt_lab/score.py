"""The game's counting: each axis of the truck on its own, a turn from 300
degrees, or a cartwheel (roll of 145 with 125 of spin)."""


def paid(j):
    flip, roll, spin = abs(j["flip"]), abs(j["roll"]), abs(j["spin"])
    return max(flip, roll, spin) >= 300 or (roll >= 145 and spin >= 125)


def upright(j, end):
    """Landed on its wheels and stayed there."""
    return j["upright"] > 0.6 and end > 0.8
