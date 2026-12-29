"""
BC Eyeball Build — 5 colorways
Each eye: sclera + iris + pupil + clear cornea, sealed edge to edge.
Exports: eyeballs/{colorway}_eye.obj + .mtl

Standard library only. The front of the eye is +Z. Sizes are in millimetres.
Run:   python3 scripts/build_eyeballs.py
Check: python3 scripts/check_models.py
"""

import math
import os

from mesh_kit import lathe, tri_count, write_obj

OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "eyeballs")

COLORWAYS = {
    "brown": {
        "iris":    (0.38, 0.22, 0.08),
        "pupil":   (0.04, 0.02, 0.01),
        "label":   "Buda brown",
    },
    "baby_blue": {
        "iris":    (0.53, 0.78, 0.92),
        "pupil":   (0.05, 0.05, 0.10),
        "label":   "Girls baby blue",
    },
    "dark_brown": {
        "iris":    (0.18, 0.09, 0.03),
        "pupil":   (0.03, 0.01, 0.01),
        "label":   "Dark brown / near-black",
    },
    "green": {
        "iris":    (0.20, 0.55, 0.25),
        "pupil":   (0.04, 0.07, 0.04),
        "label":   "Emerald green",
    },
    "hazel": {
        "iris":    (0.58, 0.42, 0.12),
        "pupil":   (0.05, 0.04, 0.02),
        "label":   "Hazel / amber",
    },
}
SCLERA_COLOR = (0.96, 0.94, 0.90)   # slightly warm white
CORNEA_COLOR = (0.95, 0.98, 1.00)   # near-white with blue tint
CORNEA_ALPHA = 0.06                  # must stay low, or the cornea hides the iris
EYE_RADIUS = 12.0                    # standard FiveM eye prop scale


def sclera_uv_radius(phi):
    """Distance from the middle of the sclera texture; the front gets more pixels."""
    return 0.5 * (phi / math.pi) ** 0.6


def _flat_uv(mesh, radius_of):
    """Project UVs from the front, so there is no seam."""
    def uv(p):
        d = math.hypot(p[0], p[1])
        k = radius_of(p) / d if d else 0
        return 0.5 + p[0] * k, 0.5 + p[1] * k
    mesh.tris = [tuple((v, uv(mesh.points[v])) for v, _ in t) for t in mesh.tris]
    return mesh


def eye_parts(iris_angle, pupil_r, iris_bulge, segs, globe_rings, cornea_rings):
    """The white has a hole at the front. Iris, pupil and cornea share its rim, so nothing
    overlaps, nothing floats and the iris cannot sink inside the eye.

    iris_angle : half angle of the hole, seen from the centre of the eye
    iris_bulge : how far the middle of the iris stands proud of its rim (0 = flat)
    """
    r = EYE_RADIUS
    rim_r, rim_z = r * math.sin(iris_angle), r * math.cos(iris_angle)

    def on_globe(phi, scale=1.0):
        return (r * scale * math.sin(phi), r * scale * math.cos(phi))

    def on_iris(d):
        return (d, rim_z + iris_bulge * (1 - (d / rim_r) ** 2))

    sweep = math.pi - iris_angle
    white = [(0, -r)] + [on_globe(math.pi - sweep * k / globe_rings) for k in range(1, globe_rings + 1)]
    iris = [on_iris(rim_r + (pupil_r - rim_r) * k / 3) for k in range(4)]
    pupil = [on_iris(pupil_r), on_iris(pupil_r / 2), on_iris(0)]
    dome = []
    for k in range(cornea_rings + 1):       # leaves the rim flush, 1% proud in the middle
        t = 1 - k / cornea_rings
        dome.append(on_globe(iris_angle * t, 1 + 0.01 * (1 - t * t)) if t else (0, r * 1.01))

    def iris_uv(p):
        return 0.5 * math.hypot(p[0], p[1]) / rim_r

    return [
        _flat_uv(lathe(white, segs, 'sclera'),
                 lambda p: sclera_uv_radius(math.acos(max(-1, min(1, p[2] / r))))),
        _flat_uv(lathe(iris, segs, 'iris'), iris_uv),
        _flat_uv(lathe(pupil, segs, 'pupil'), iris_uv),
        _flat_uv(lathe(dome, segs, 'cornea'), iris_uv),
    ]


def make_mtl(iris_rgb, pupil_rgb):
    def mat(name, kd, ks=(0.1, 0.1, 0.1), ns=10, ni=1.5, d=1.0):
        return (f"newmtl {name}\n"
                f"Ns {ns:.1f}\nKa 0.1 0.1 0.1\n"
                f"Kd {kd[0]:.3f} {kd[1]:.3f} {kd[2]:.3f}\n"
                f"Ks {ks[0]:.3f} {ks[1]:.3f} {ks[2]:.3f}\n"
                f"Ke 0.0 0.0 0.0\nNi {ni:.2f}\nd {d:.2f}\nillum 2\n")

    return "\n".join([
        mat("sclera", SCLERA_COLOR, ks=(0.3, 0.3, 0.3), ns=80, ni=1.40),
        mat("iris", iris_rgb, ks=(0.4, 0.4, 0.4), ns=200, ni=1.45),
        mat("pupil", pupil_rgb, ks=(0.05, 0.05, 0.05), ns=500, ni=1.50),
        mat("cornea", CORNEA_COLOR, ks=(0.9, 0.9, 0.9), ns=900, ni=1.37, d=CORNEA_ALPHA),
    ])


def build_eye():
    iris_r = 0.42 * EYE_RADIUS              # iris fills ~42% of the eye front
    return eye_parts(math.asin(0.42), 0.42 * iris_r, 0.0, segs=24, globe_rings=10, cornea_rings=3)


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    for key, data in COLORWAYS.items():
        parts = build_eye()
        write_obj(os.path.join(OUT, f"{key}_eye.obj"), parts, make_mtl(data["iris"], data["pupil"]))
        print(f"  {key}_eye.obj  {tri_count(parts)} tris  — {data['label']}")
