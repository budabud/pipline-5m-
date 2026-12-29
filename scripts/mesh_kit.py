"""
Shared geometry helpers for the model generators. Standard library only.

Dimensions are in millimetres; the OBJ files are written in metres.
Every solid is a closed surface with outward-facing triangles.
"""

import math
import os

TAU = 2 * math.pi


def add(a, b): return (a[0] + b[0], a[1] + b[1], a[2] + b[2])
def sub(a, b): return (a[0] - b[0], a[1] - b[1], a[2] - b[2])
def mul(a, s): return (a[0] * s, a[1] * s, a[2] * s)
def dot(a, b): return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]


def cross(a, b):
    return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])


def unit(a):
    n = math.sqrt(dot(a, a))
    return mul(a, 1 / n) if n else (0.0, 0.0, 0.0)


class Mesh:
    """Triangles with per-corner UVs.

    crease : edges sharper than this many degrees stay sharp (0 = flat facets)
    kind   : 'solid', 'gem' or 'link' (links hang from each other, never fused)
    group  : a gem may only touch metal that has the same group
    path   : centreline of a closed tube, used to prove that links interlock
    """

    def __init__(self, mat, crease=40.0):
        self.mat, self.crease = mat, crease
        self.points, self.tris = [], []
        self.kind, self.group, self.path = 'solid', None, None

    def poly(self, corners):
        """Add a convex polygon given as [(vertex index, uv), ...]."""
        for k in range(1, len(corners) - 1):
            self.tris.append((corners[0], corners[k], corners[k + 1]))

    def tag(self, kind=None, group=None):
        self.kind, self.group = kind or self.kind, group or self.group
        return self

    def place(self, origin, z_axis, x_hint):
        """Move local XYZ so that Z points along z_axis and X close to x_hint."""
        z = unit(z_axis)
        x = unit(sub(x_hint, mul(z, dot(x_hint, z))))
        y = cross(z, x)
        self.points = [add(origin, add(mul(x, p[0]), add(mul(y, p[1]), mul(z, p[2]))))
                       for p in self.points]
        return self


def oval(rx, ry, a, e=2.0):
    """Point on an ellipse (e=2) or a rounded box (e>2)."""
    c, s = math.cos(a), math.sin(a)
    k = (abs(c) ** e + abs(s) ** e) ** (-1 / e)
    return rx * c * k, ry * s * k


def tube(path, normal, ra, rb, mat, sides=8, e=2.0, crease=62.0):
    """Closed tube along a flat loop that runs counter-clockwise about normal.
    ra = half size in the plane of the loop, rb = half size along normal."""
    m = Mesh(mat, crease)
    m.path = list(path)
    n, k = unit(normal), len(path)
    for i, p in enumerate(path):
        t = unit(add(unit(sub(path[(i + 1) % k], p)), unit(sub(p, path[i - 1]))))
        out = cross(t, n)
        for j in range(sides):
            u, v = oval(ra, rb, TAU * (j + 0.5) / sides, e)
            m.points.append(add(p, add(mul(out, u), mul(n, v))))
    for i in range(k):
        for j in range(sides):
            i2, j2 = (i + 1) % k, (j + 1) % sides
            m.poly([(i * sides + j, (i / k, j / sides)),
                    (i2 * sides + j, ((i + 1) / k, j / sides)),
                    (i2 * sides + j2, ((i + 1) / k, (j + 1) / sides)),
                    (i * sides + j2, (i / k, (j + 1) / sides))])
    return m


def rod(path, side, r, mat, sides=4):
    """Short capped wire along an open path; side is any vector across it."""
    m = Mesh(mat, crease=60)
    k = len(path)
    for i, p in enumerate(path):
        t = unit(sub(path[min(i + 1, k - 1)], path[max(i - 1, 0)]))
        n = unit(sub(side, mul(t, dot(side, t))))
        out = cross(t, n)
        for j in range(sides):
            a = TAU * (j + 0.5) / sides
            m.points.append(add(p, add(mul(out, r * math.cos(a)), mul(n, r * math.sin(a)))))
    for i in range(k - 1):
        for j in range(sides):
            j2 = (j + 1) % sides
            m.poly([(i * sides + j, (0, j / sides)), ((i + 1) * sides + j, (1, j / sides)),
                    ((i + 1) * sides + j2, (1, (j + 1) / sides)), (i * sides + j2, (0, (j + 1) / sides))])
    end = (k - 1) * sides
    m.poly([(j, (0, 0)) for j in range(sides)])
    m.poly([(end + j, (1, 1)) for j in reversed(range(sides))])
    return m


def lathe(profile, segs, mat, crease=40.0, loop=False):
    """Spin a profile about Z. Profile items are (r, z) or (rx, ry, z, e).

    Open profiles start at the bottom of the axis and end at the top of it;
    loop=True joins the last item to the first (outer wall going up).
    """
    m = Mesh(mat, crease)
    prof = [(p[0], p[0], p[1], 2.0) if len(p) == 2 else p for p in profile]
    rows = []
    for rx, ry, z, e in prof:
        base = len(m.points)
        if rx == 0:
            m.points.append((0.0, 0.0, z))
            rows.append([base] * (segs + 1))
        else:
            m.points += [oval(rx, ry, TAU * s / segs, e) + (z,) for s in range(segs)]
            rows.append([base + s % segs for s in range(segs + 1)])
    n = len(rows)
    for k in range(n if loop else n - 1):
        lo, hi = rows[k], rows[(k + 1) % n]
        for s in range(segs):
            quad = [(lo[s], (s / segs, k / n)), (lo[s + 1], ((s + 1) / segs, k / n)),
                    (hi[s + 1], ((s + 1) / segs, (k + 1) / n)), (hi[s], (s / segs, (k + 1) / n))]
            seen, corners = set(), []
            for c in quad:
                if c[0] not in seen:
                    seen.add(c[0])
                    corners.append(c)
            m.poly(corners)
    return m


def _gem(mat, points, faces, rx, ry):
    m = Mesh(mat, crease=0).tag('gem')
    m.points = points
    uv = [(0.5 + 0.5 * p[0] / rx, 0.5 + 0.5 * p[1] / ry) for p in points]
    for f in faces:
        m.poly([(i, uv[i]) for i in f])
    return m


def small_gem(rx, ry, crown, pavilion, mat, n=10, table=0.58):
    """Simple faceted stone. Its widest line (girdle) is at z=0, table up."""
    pts = [oval(rx, ry, TAU * i / n) + (0.0,) for i in range(n)]
    pts += [oval(rx * table, ry * table, TAU * (i + 0.5) / n) + (crown,) for i in range(n)]
    pts.append((0.0, 0.0, -pavilion))
    faces = [tuple(range(n, 2 * n))]
    for i in range(n):
        j = (i + 1) % n
        faces += [(i, j, n + i), (n + i, j, n + j), (j, i, 2 * n)]
    return _gem(mat, pts, faces, rx, ry)


def brilliant_gem(rx, ry, crown, pavilion, mat, table=0.56, mid=0.80):
    """Hero stone with table, star, kite and girdle facets."""
    pts = [oval(rx, ry, TAU * i / 16) + (0.0,) for i in range(16)]
    pts += [oval(rx * table, ry * table, TAU * i / 8) + (crown,) for i in range(8)]
    hz = crown * (1 - mid * math.cos(TAU / 16)) / (1 - table)   # keeps the kites flat
    pts += [oval(rx * mid, ry * mid, TAU * (i + 0.5) / 8) + (hz,) for i in range(8)]
    pts.append((0.0, 0.0, -pavilion))
    faces = [tuple(range(16, 24))]
    for k in range(8):
        t, t2, m0, m1 = 16 + k, 16 + (k + 1) % 8, 24 + (k - 1) % 8, 24 + k
        g = 2 * k
        faces += [(t, m1, t2), (t, m0, g, m1), (m1, g, g + 1), (m1, g + 1, (g + 2) % 16)]
    faces += [((i + 1) % 16, i, 32) for i in range(16)]
    return _gem(mat, pts, faces, rx, ry)


def briolette(profile, mat, n=12):
    """Drop stone; profile is (r, z) from bottom to top, ends on the axis."""
    pts, rows = [], []
    for k, (r, z) in enumerate(profile):
        rows.append(len(pts))
        if r == 0:
            pts.append((0.0, 0.0, z))
        else:
            pts += [(r * math.cos(TAU * (i + k % 2 / 2) / n), r * math.sin(TAU * (i + k % 2 / 2) / n), z)
                    for i in range(n)]
    faces = []
    for k in range(len(rows) - 1):
        lo, hi = rows[k], rows[k + 1]
        for i in range(n):
            j = (i + 1) % n
            if profile[k][0] == 0:
                faces.append((lo, hi + j, hi + i))
            elif profile[k + 1][0] == 0:
                faces.append((lo + i, lo + j, hi))
            elif k % 2:      # lower ring is the one turned by half a step
                faces += [(lo + i, hi + j, hi + i), (lo + i, lo + j, hi + j)]
            else:
                faces += [(lo + i, lo + j, hi + i), (lo + j, hi + j, hi + i)]
    r = max(p[0] for p in profile)
    return _gem(mat, pts, faces, r, r)


def bezel(rx, ry, wall, depth, lip, mat, n=10):
    """Metal collar for a stone whose girdle is at z=0. It reaches depth below
    the girdle and its lip closes over the stone's edge."""
    grip = 0.985                                   # the girdle sits 1.5% into the metal
    lean = (0.35 * wall + (1 - grip) * rx) / lip
    under = depth * lean + (1 - grip) * rx
    return lathe([(rx + wall, ry + wall, -depth, 2.0),
                  (rx + 0.35 * wall, ry + 0.35 * wall, lip, 2.0),
                  (rx - under, ry - under, -depth, 2.0)], n, mat, loop=True)


def circle_path(centre, x, y, r, n, start=0.0):
    """Circle counter-clockwise from x to y."""
    return [add(centre, add(mul(x, r * math.cos(start + TAU * i / n)),
                            mul(y, r * math.sin(start + TAU * i / n)))) for i in range(n)]


def loop_path(a, ra, b, rb, x, up, n_top, n_bottom):
    """Belt around two circles; b lies straight below a (against up)."""
    dist = dot(sub(a, b), up)
    psi = -math.asin((ra - rb) / dist)
    out = []
    for c, r, a0, a1, n in ((a, ra, psi, math.pi - psi, n_top),
                            (b, rb, math.pi - psi, TAU + psi, n_bottom)):
        for i in range(n + 1):
            t = a0 + (a1 - a0) * i / n
            out.append(add(c, add(mul(x, r * math.cos(t)), mul(up, r * math.sin(t)))))
    return out


# ---------------------------------------------------------------------------
# OBJ output
# ---------------------------------------------------------------------------

def corner_normals(m):
    """Smooth normals that keep edges sharper than m.crease sharp."""
    fn, area, around = [], [], [[] for _ in m.points]
    for ti, tri in enumerate(m.tris):
        a, b, c = (m.points[v] for v, _ in tri)
        n = cross(sub(b, a), sub(c, a))
        fn.append(unit(n))
        area.append(math.sqrt(dot(n, n)))
        for v, _ in tri:
            around[v].append(ti)
    limit = math.cos(math.radians(m.crease)) - 1e-6
    out = []
    for ti, tri in enumerate(m.tris):
        row = []
        for v, _ in tri:
            s = (0.0, 0.0, 0.0)
            for o in around[v]:
                if o == ti or (m.crease and dot(fn[ti], fn[o]) >= limit):
                    s = add(s, mul(fn[o], area[o]))
            row.append(unit(s))
        out.append(row)
    return out


def tri_count(parts):
    return sum(len(p.tris) for p in parts)


def vert_count(parts):
    return sum(len(p.points) for p in parts)


def write_obj(path, parts, mtl_text):
    """Write path and the matching .mtl, one block per material."""
    v_lines, vt, vn, blocks = [], {}, {}, {}
    base = 0

    def index(table, line):
        return table.setdefault(line, len(table) + 1)

    for m in parts:
        v_lines += ['v %.7f %.7f %.7f' % tuple(c / 1000 + 0.0 for c in p) for p in m.points]
        block = blocks.setdefault(m.mat, [])
        for tri, normals in zip(m.tris, corner_normals(m)):
            corners = []
            for (v, uv), n in zip(tri, normals):
                ti = index(vt, 'vt %.4f %.4f' % uv)
                ni = index(vn, 'vn %.4f %.4f %.4f' % tuple(round(c, 4) + 0.0 for c in n))
                corners.append('%d/%d/%d' % (base + v + 1, ti, ni))
            block.append('f ' + ' '.join(corners))
        base += len(m.points)
    name = os.path.splitext(os.path.basename(path))[0]
    lines = ['mtllib %s.mtl' % name] + v_lines + list(vt) + list(vn)
    for mat, faces in blocks.items():
        lines += ['usemtl ' + mat] + faces
    with open(path, 'w', newline='\n') as fh:
        fh.write('\n'.join(lines) + '\n')
    with open(os.path.splitext(path)[0] + '.mtl', 'w', newline='\n') as fh:
        fh.write(mtl_text.rstrip('\n') + '\n')
