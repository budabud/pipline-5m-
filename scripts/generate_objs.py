"""
Standalone OBJ generator for Mustang's jewelry set.
No Blender required, standard library only.
Run:   python3 scripts/build_all.py  (models, checks and game files)
Check: python3 scripts/check_models.py

Sizes are in millimetres. -Y is the front of each piece and -Z is down.
"""

import math
import os

from mesh_kit import (TAU, add, bezel, brilliant_gem, briolette, circle_path, lathe, loop_path,
                      mul, oval, rod, small_gem, tri_count, tube, unit, vert_count, write_obj)

OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "mustang_set")

GOLD, SAPH = 'rg_gold', 'pink_saph'
X, Y, Z = (1.0, 0.0, 0.0), (0.0, 1.0, 0.0), (0.0, 0.0, 1.0)
FRONT = (0.0, -1.0, 0.0)
PLAY = 0.1          # gap between hanging links, so they touch by eye but never cut in

MTL = '''newmtl rg_gold
Ns 250.000000
Ka 1.000000 1.000000 1.000000
Kd 0.796000 0.498000 0.388000
Ks 0.980000 0.960000 0.900000
Ke 0.000000 0.000000 0.000000
Ni 1.450000
d 1.000000
illum 2
newmtl pink_saph
Ns 500.000000
Ka 1.000000 1.000000 1.000000
Kd 0.918000 0.412000 0.631000
Ks 0.990000 0.990000 0.990000
Ke 0.000000 0.000000 0.000000
Ni 1.770000
d 1.000000
illum 2'''


def set_stone(name, origin, out, along, r, wall, depth, lip, crown, pavilion):
    """Round stone in its own collar, facing out. origin is the girdle centre."""
    return [bezel(r, r, wall, depth, lip, GOLD).place(origin, out, along).tag(group=name),
            small_gem(r, r, crown, pavilion, SAPH).place(origin, out, along).tag(group=name)]


def around(radius, a, z=0.0):
    """Point, outward direction and running direction on a circle about Z."""
    out = (math.cos(a), math.sin(a), 0.0)
    return add(mul(out, radius), (0.0, 0.0, z)), out, (-math.sin(a), math.cos(a), 0.0)


def build_necklace():
    parts = []
    count, radius = 60, 230.0
    wire, half_w = 3.3, 7.5
    pitch = 2 * radius * math.sin(math.pi / count)
    # Each end hooks round its neighbour's end. The extra 0.4 makes up for the flat-sided
    # curves; check_models.py measures the real gap (about 0.1 mm).
    half_l = pitch / 2 + wire + (PLAY + 0.4) / 2
    straight = half_l - half_w
    for i in range(count):
        c, out, run = around(radius, TAU * i / count)
        roll = math.radians(45 if i % 2 == 0 else -45)      # 90 degrees between neighbours
        w = add(mul(out, math.cos(roll)), mul(Z, math.sin(roll)))
        n = add(mul(out, math.sin(roll)), mul(Z, -math.cos(roll)))      # run x w
        path = []
        for sx in (1, -1):
            for k in range(7):
                a = math.pi * k / 6 + (-math.pi / 2 if sx > 0 else math.pi / 2)
                path.append(add(c, add(mul(run, sx * straight + half_w * math.cos(a)),
                                       mul(w, half_w * math.sin(a)))))
        parts.append(tube(path, n, wire, wire, GOLD, sides=8).tag('link'))

    # Pendant: a bail round the lower wire of the front link, then a loop, then the stones.
    drop = half_w * math.sqrt(0.5)
    y, z_wire = -(radius + drop), -drop
    bail, loop, loop_r = 1.1, 1.0, 2.4
    r_top, r_low = wire + bail + PLAY, 2.4
    z_low = z_wire - 7.5
    parts.append(tube(loop_path((0, y, z_wire), r_top, (0, y, z_low), r_low, Y, Z, 8, 6),
                      X, bail, bail, GOLD, sides=8).tag('link'))
    z_loop = z_low - r_low + bail + PLAY + loop - loop_r
    parts.append(tube(circle_path((0, y, z_loop), X, mul(Z, -1), loop_r, 14), Y, loop, loop,
                      GOLD, sides=8).tag('link'))

    centre_r, petal_r, wall, sink = 4.8, 3.7, 0.75, 0.35
    spread = centre_r + petal_r + 2 * wall - sink
    z_mid = z_loop - loop_r - (loop - sink) - (petal_r + wall) - spread
    for k, (dx, dz, r) in enumerate([(0, 0, centre_r), (0, spread, petal_r), (spread, 0, petal_r),
                                     (0, -spread, petal_r), (-spread, 0, petal_r)]):
        o, name = (dx, y - 0.6, z_mid + dz), 'pendant%d' % k
        cup = lathe([(0, -2.6), (r + 0.4 * wall, -2.6), (r + wall, -1.8), (r + wall, 0.1),
                     (r + 0.3 * wall, 0.6), (0.985 * r, 0.0), (0.5 * r, -1.7), (0, -1.7)], 20, GOLD)
        parts.append(cup.place(o, FRONT, X).tag(group=name))
        parts.append(brilliant_gem(r, r, 0.42 * r, 1.4, SAPH).place(o, FRONT, X).tag(group=name))
    return parts


def build_bracelet_stack():
    parts = []
    # A - pave band, stones facing outwards
    parts.append(tube(circle_path((0, 0, 20), X, Y, 87, 72), Z, 3.0, 5.0, GOLD, sides=12, e=3.5, crease=35))
    for i in range(36):
        o, out, run = around(91.2, TAU * (i + 0.5) / 36, 20)
        parts += set_stone('pave%d' % i, o, out, run, 3.0, 0.6, 1.9, 0.4, 1.0, 1.1)
    # B - tennis bracelet: oval stones, four prongs each, on a wire base
    parts.append(tube(circle_path((0, 0, 0), X, Y, 89, 60), Z, 1.8, 1.8, GOLD, sides=8))
    a, b = 5.4, 3.8
    for i in range(30):
        o, out, run = around(92.6, TAU * (i + 0.5) / 30)
        group = [bezel(a, b, 0.6, 2.6, 0.3, GOLD, n=12), small_gem(a, b, 1.3, 1.6, SAPH, n=12)]
        for k in range(4):
            q = math.pi / 4 + k * math.pi / 2
            ex, ey = oval(a, b, q)
            d = unit((ex, ey, 0))
            foot, bend = add((ex, ey, -1.9), mul(d, 0.65)), add((ex, ey, 0.35), mul(d, 0.45))
            group.append(rod([foot, bend, (0.80 * ex, 0.80 * ey, 1.0)],
                             (-d[1], d[0], 0), 0.5, GOLD))
        parts += [m.place(o, out, run).tag(group='tennis%d' % i) for m in group]
    # C - plain bangle
    parts.append(tube(circle_path((0, 0, -20), X, Y, 93, 72), Z, 7.0, 7.0, GOLD, sides=14))
    return parts


def build_earrings():
    parts = []
    for side, x in (('L', -40.0), ('R', 40.0)):
        # Dome: part of a ball (radius ball) on a flat back, facing the front
        base, rise, rim = 7.0, 4.4, 1.6
        ball = (base ** 2 + rise ** 2) / (2 * rise)
        edge = math.asin(base / ball)
        cap = [(ball * math.sin(edge * k / 6), rim + rise - ball * (1 - math.cos(edge * k / 6)))
               for k in range(6, 0, -1)]
        parts.append(lathe([(0, 0), (base - 0.3, 0), (base, 0.3)] + cap + [(0, rim + rise)], 32, GOLD)
                     .place((x, 0, 0), FRONT, X))
        parts.append(lathe([(0, -11), (0.35, -10.8), (0.5, -10.4), (0.5, 0.4), (0, 0.4)], 10, GOLD)
                     .place((x, 0, 0), FRONT, X))
        ball_c = (x, -(rim + rise - ball), 0)
        for k in range(7):
            tilt = 0 if k == 6 else math.radians(37.5)
            a = TAU * k / 6
            out = (math.sin(tilt) * math.cos(a), -math.cos(tilt), math.sin(tilt) * math.sin(a))
            r = 2.1 if k == 6 else 1.65
            o = add(ball_c, mul(out, ball + 0.72))
            parts += set_stone('ear%s%d' % (side, k), o, out, Z if k == 6 else (-math.sin(a), 0, math.cos(a)),
                               r, 0.42, 1.2, 0.25, 0.42 * r, 0.65)
        # Hanging parts: fixed loop, free ring, loop on the drop's cap
        wire, loop_r = 0.55, 1.6
        y, step = -rim / 2 - 0.1, 2 * wire + PLAY / 2
        z_a = -base - loop_r - 0.2
        parts.append(tube(circle_path((x, y, z_a), X, mul(Z, -1), loop_r, 14), Y, wire, wire,
                          GOLD, sides=6).tag('link'))
        ring_r = 2.4
        z_ring = z_a - loop_r + step - ring_r
        parts.append(tube(circle_path((x, y, z_ring), Y, Z, ring_r, 18), X, wire, wire,
                          GOLD, sides=6).tag('link'))
        z_b = z_ring - ring_r + step - loop_r
        parts.append(tube(circle_path((x, y, z_b), X, mul(Z, -1), loop_r, 14), Y, wire, wire,
                          GOLD, sides=6).tag('link'))
        # Teardrop stone, 12 mm wide and 19.2 mm long, held in a gold cap
        top = z_b - loop_r - 0.4
        name = 'drop' + side
        stone = briolette([(0, -19.2), (2.6, -18.3), (4.8, -16.2), (6.0, -12.8), (5.5, -9.2),
                           (4.0, -5.8), (2.3, -2.9), (0.9, -0.9), (0, -0.7)], SAPH)
        holder = lathe([(0, -0.4), (0.88, -0.86), (2.28, -2.9), (2.92, -4.0), (3.35, -4.0),
                        (2.75, -2.7), (1.45, -0.6), (0.8, 0.0), (0, 0.15)], 16, GOLD)
        parts += [m.place((x, y, top), Z, X).tag(group=name) for m in (holder, stone)]
    return parts


def build_ring():
    parts = []
    # Band: 16.5 mm hole (US 6) with a channel in the outer face for the stones
    half = [(8.25, 1.2), (8.5, 1.75), (9.9, 1.75), (10.4, 1.45), (10.4, 1.08), (9.9, 0.92)]
    profile = [(r, -z) for r, z in half] + [(r, z) for r, z in reversed(half)]
    parts.append(lathe(profile, 64, GOLD, loop=True))
    # Stones all the way round the outside, from one side of the centre stone to the other
    count, start = 32, 32.0
    for i in range(count):
        a = -math.pi / 2 + math.radians(start + (360 - 2 * start) * i / (count - 1))
        o, out, run = around(10.45, a)
        parts += set_stone('ring%d' % i, o, out, run, 0.66, 0.16, 0.75, 0.12, 0.3, 0.45)
    # Box setting, tapered down into the band, with an oval stone facing out
    o, (sx, sz) = (0, -13.2, 0), (4.6, 3.4)
    box = [(0, 0, -4.6, 5.0), (3.6, 1.5, -4.6, 5.0), (4.4, 2.6, -2.8, 5.0), (5.1, 3.9, -1.2, 5.0),
           (5.1, 3.9, 0.15, 5.0), (4.9, 3.7, 0.35, 5.0), (sx + 0.08, sz + 0.08, 0.3, 2.0),
           (0.985 * sx, 0.985 * sz, 0.0, 2.0), (0.6 * sx, 0.6 * sz, -1.9, 2.0), (0, 0, -1.9, 2.0)]
    parts.append(lathe(box, 32, GOLD).place(o, FRONT, X).tag(group='centre'))
    parts.append(brilliant_gem(sx, sz, 1.7, 1.7, SAPH).place(o, FRONT, X).tag(group='centre'))
    for qx in (-1, 1):
        for qz in (-1, 1):
            d = unit((sx * qx, sz * qz, 0))
            ex, ey = oval(sx, sz, math.atan2(qz, qx))
            path = [add((ex, ey, 0), add(mul(d, u), (0, 0, h)))
                    for u, h in ((0.55, -0.1), (0.35, 0.55), (-0.65, 0.95))]
            parts.append(rod(path, (-d[1], d[0], 0), 0.42, GOLD, sides=6)
                         .place(o, FRONT, X).tag(group='centre'))
    return parts


BUILDERS = {'necklace': build_necklace, 'bracelet_stack': build_bracelet_stack,
            'earrings': build_earrings, 'ring': build_ring}

if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    for name, fn in BUILDERS.items():
        parts = fn()
        write_obj(os.path.join(OUT, name + '.obj'), parts, MTL)
        print('%s: %d tris, %d verts' % (name, tri_count(parts), vert_count(parts)))
