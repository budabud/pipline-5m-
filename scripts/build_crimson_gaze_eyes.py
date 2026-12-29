"""
BC Eyeball Build — Crimson Gaze series
Convex iris under a clear cornea dome, sealed edge to edge.

The original Crimson Gaze texture images were never added to this repository, so this script
draws its own: one iris image per colorway and one shared image for the white of the eye.

Outputs: eyeballs/crimson_gaze_{colorway}.obj + .mtl
         eyeballs/crimson_gaze_iris_{colorway}.png, eyeballs/crimson_gaze_sclera.png

Standard library only. The front of the eye is +Z. Sizes are in millimetres.
Run:   python3 scripts/build_crimson_gaze_eyes.py
Check: python3 scripts/check_models.py
"""

import math
import os
import random
import struct
import zlib

from build_eyeballs import CORNEA_ALPHA, EYE_RADIUS, OUT, SCLERA_COLOR, eye_parts, sclera_uv_radius
from mesh_kit import TAU, tri_count, write_obj

COLORWAYS = {
    "brown": {
        "iris":   (0.38, 0.22, 0.08),
        "pupil":  (0.04, 0.02, 0.01),
        "label":  "Buda brown",
    },
    "baby_blue": {
        "iris":   (0.53, 0.78, 0.92),
        "pupil":  (0.05, 0.05, 0.10),
        "label":  "Girls baby blue",
    },
    "dark_brown": {
        "iris":   (0.18, 0.09, 0.03),
        "pupil":  (0.03, 0.01, 0.01),
        "label":  "Dark brown / near-black",
    },
    "green": {
        "iris":   (0.20, 0.55, 0.25),
        "pupil":  (0.04, 0.07, 0.04),
        "label":  "Emerald green",
    },
    "hazel": {
        "iris":   (0.58, 0.42, 0.12),
        "pupil":  (0.05, 0.04, 0.02),
        "label":  "Hazel / amber",
    },
}
CORNEA_COLOR = (0.98, 0.99, 1.00)  # near-white, very slight blue
IRIS_ANGLE = math.radians(32)
PUPIL_R = 0.14 * EYE_RADIUS
IRIS_PX, SCLERA_PX = 256, 512


# ---------------------------------------------------------------------------
# Textures
# ---------------------------------------------------------------------------

def write_png(path, size, pixel):
    """pixel(u, v) -> (r, g, b) from 0 to 1, with v pointing up as in OBJ."""
    raw = bytearray()
    for y in range(size):
        row = bytearray()
        for x in range(size):
            row += bytes(min(255, max(0, round(255 * c)))
                         for c in pixel((x + 0.5) / size, 1 - (y + 0.5) / size))
        raw.append(1)                       # PNG "sub" filter, packs smaller
        raw += row[:3] + bytes((row[i] - row[i - 3]) & 255 for i in range(3, len(row)))

    def chunk(tag, data):
        return struct.pack('>I', len(data)) + tag + data + struct.pack('>I', zlib.crc32(tag + data))
    with open(path, 'wb') as fh:
        fh.write(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', size, size, 8, 2, 0, 0, 0))
                 + chunk(b'IDAT', zlib.compress(bytes(raw), 9)) + chunk(b'IEND', b''))


def step(a, b, x):
    t = min(1.0, max(0.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def iris_pixel(rgb):
    """Radial fibres, a lighter ring near the pupil and a dark outer ring."""
    rng = random.Random(7)
    waves = [(rng.randint(9, 80), rng.uniform(0, TAU), rng.uniform(-4, 4)) for _ in range(14)]
    inner = PUPIL_R / (EYE_RADIUS * math.sin(IRIS_ANGLE))

    def pixel(u, v):
        x, y = u - 0.5, v - 0.5
        t, a = 2 * math.hypot(x, y), math.atan2(y, x)
        fibre = sum(math.sin(n * a + p + w * t) for n, p, w in waves) / math.sqrt(len(waves))
        ring = math.exp(-((t - inner - 0.13) / 0.09) ** 2)
        shade = (0.95 + 0.24 * fibre + 0.45 * ring) * (1 - 0.72 * step(0.78, 1.0, t))
        shade *= 0.55 + 0.45 * step(inner, inner + 0.07, t)
        return tuple(c * shade + 0.05 * ring for c in rgb)
    return pixel


def sclera_pixel():
    """Warm white that turns pink towards the back, with fine red veins."""
    rng = random.Random(11)
    size, veins = SCLERA_PX, {}

    def grow(phi, a, stop, strength, branch):
        drift = 0.0
        start = phi
        while phi > stop:
            r = sclera_uv_radius(phi)
            fade = strength * min(1.0, (phi - stop) / (0.5 * (start - stop)))
            fx, fy = (0.5 + r * math.cos(a)) * size - 0.5, (0.5 + r * math.sin(a)) * size - 0.5
            for ix in (math.floor(fx), math.floor(fx) + 1):
                for iy in (math.floor(fy), math.floor(fy) + 1):
                    k = fade * (1 - abs(fx - ix)) * (1 - abs(fy - iy))
                    veins[ix, iy] = max(veins.get((ix, iy), 0), k)
            drift = 0.93 * drift + rng.uniform(-0.0016, 0.0016)
            a += drift
            phi -= 0.004
            if branch and rng.random() < 0.012:
                grow(phi, a + rng.choice((-1, 1)) * 0.012, stop + rng.uniform(0.05, 0.35), fade * 0.8, False)

    for i in range(30):
        grow(math.radians(rng.uniform(95, 125)), TAU * (i + rng.random()) / 30,
             math.radians(rng.uniform(38, 62)), rng.uniform(0.45, 0.95), True)

    def pixel(u, v):
        r = math.hypot(u - 0.5, v - 0.5)
        phi = math.pi * min(1.0, 2 * r) ** (1 / 0.6)
        pink = 0.30 * step(math.radians(60), math.radians(130), phi)
        shade = 1 - 0.22 * (1 - step(IRIS_ANGLE, IRIS_ANGLE + 0.16, phi))     # soft edge at the iris
        base = [c * shade for c in SCLERA_COLOR]
        base = [b + (p - b) * pink for b, p in zip(base, (0.86, 0.52, 0.48))]
        k = 0.75 * veins.get((round(u * size - 0.5), round(v * size - 0.5)), 0)
        return [b + (p - b) * k for b, p in zip(base, (0.70, 0.12, 0.11))]
    return pixel


# ---------------------------------------------------------------------------
# Materials
# ---------------------------------------------------------------------------

def make_mtl(pupil_rgb, key):
    def mat(name, kd, ks, ns, ni, d=1.0, illum=2, map_kd=None):
        lines = [f"newmtl {name}", f"Ns {ns:.1f}", "Ka 0.05 0.05 0.05",
                 f"Kd {kd[0]:.4f} {kd[1]:.4f} {kd[2]:.4f}",
                 f"Ks {ks[0]:.4f} {ks[1]:.4f} {ks[2]:.4f}",
                 "Ke 0.0 0.0 0.0", f"Ni {ni:.4f}", f"d {d:.2f}", f"illum {illum}"]
        if map_kd:
            lines.append(f"map_Kd {map_kd}")
        return "\n".join(lines) + "\n"

    # The colour is in the images. Kd multiplies them, so it stays white here.
    white = (1.0, 1.0, 1.0)
    return "\n".join([
        mat("sclera", white, (0.35, 0.35, 0.35), 90, 1.40, map_kd="crimson_gaze_sclera.png"),
        mat("iris", white, (0.50, 0.50, 0.50), 220, 1.45, map_kd=f"crimson_gaze_iris_{key}.png"),
        mat("pupil", pupil_rgb, (0.08, 0.08, 0.08), 600, 1.50),
        mat("cornea", CORNEA_COLOR, (0.95, 0.97, 1.00), 950, 1.376, d=CORNEA_ALPHA, illum=4),
    ])


def build_eye():
    return eye_parts(IRIS_ANGLE, PUPIL_R, 0.7, segs=32, globe_rings=12, cornea_rings=4)


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    write_png(os.path.join(OUT, "crimson_gaze_sclera.png"), SCLERA_PX, sclera_pixel())
    for key, data in COLORWAYS.items():
        parts = build_eye()
        write_png(os.path.join(OUT, f"crimson_gaze_iris_{key}.png"), IRIS_PX, iris_pixel(data["iris"]))
        write_obj(os.path.join(OUT, f"crimson_gaze_{key}.obj"), parts, make_mtl(data["pupil"], key))
        print(f"  crimson_gaze_{key}.obj  {tri_count(parts)} tris  — {data['label']}")
