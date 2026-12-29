"""
Checks the generated models with code. Exits with an error if anything fails.
Needs: pip install numpy scipy trimesh python-fcl networkx rtree
Run:   python3 scripts/check_models.py
"""

import glob
import itertools
import os
import sys

import networkx as nx
import numpy as np
import trimesh

import generate_objs as jewelry

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PIECES = {'necklace': 1, 'bracelet_stack': 3, 'earrings': 2, 'ring': 1}
MAX_PLAY = 0.2      # mm, largest gap allowed between hanging links
failures = []


def check(ok, text):
    print(('  ok    ' if ok else '  FAIL  ') + text)
    if not ok:
        failures.append(text)


def linking_number(p, q):
    """How often closed loop q passes through closed loop p (Gauss integral)."""
    p, q = np.array(p), np.array(q)
    p2, q2 = np.roll(p, -1, 0), np.roll(q, -1, 0)
    a, b = p[:, None] - q[None], p[:, None] - q2[None]
    c, d = p2[:, None] - q2[None], p2[:, None] - q[None]

    def solid(u, v, w):
        n = [np.linalg.norm(x, axis=-1) for x in (u, v, w)]
        num = np.einsum('...i,...i', u, np.cross(v, w))
        den = (n[0] * n[1] * n[2] + np.einsum('...i,...i', u, v) * n[2]
               + np.einsum('...i,...i', v, w) * n[0] + np.einsum('...i,...i', w, u) * n[1])
        return 2 * np.arctan2(num, den)
    return int(round((solid(a, b, c) + solid(a, c, d)).sum() / (4 * np.pi)))


def check_jewelry(name, parts):
    print(name)
    mesh = [trimesh.Trimesh(m.points, [[v for v, _ in t] for t in m.tris], process=False) for m in parts]
    check(all(m.is_watertight and m.is_winding_consistent and m.volume > 0 for m in mesh),
          '%d parts are closed and face outwards' % len(mesh))
    check(all(m.area_faces.min() > 1e-4 for m in mesh), 'no zero-size triangles')

    manager = trimesh.collision.CollisionManager()
    for i, m in enumerate(mesh):
        manager.add_object(str(i), m)
    _, hits = manager.in_collision_internal(return_names=True)
    hits = {tuple(sorted(map(int, h))) for h in hits}
    joined = nx.Graph()
    joined.add_nodes_from(range(len(parts)))
    joined.add_edges_from(hits)

    # Interlocking links: must pass through each other, close but not cutting in
    links = [i for i, m in enumerate(parts) if m.kind == 'link']
    gaps = []
    for i, j in itertools.combinations(links, 2):
        if np.linalg.norm(mesh[i].centroid - mesh[j].centroid) > 60:
            continue
        if linking_number(parts[i].path, parts[j].path):
            joined.add_edge(i, j)
            one = trimesh.collision.CollisionManager()
            one.add_object('a', mesh[i])
            gaps.append(one.min_distance_single(mesh[j]))
            check_pair = (i, j) not in hits
            if not check_pair:
                check(False, 'links %d and %d cut into each other' % (i, j))
        elif (i, j) in hits:
            check(False, 'links %d and %d touch but do not interlock' % (i, j))
    if links:
        check(min(gaps) > 0 and max(gaps) <= MAX_PLAY,
              '%d interlocks, gaps %.3f to %.3f mm' % (len(gaps), min(gaps), max(gaps)))
    if name == 'necklace':
        ring = [linking_number(parts[i].path, parts[(i + 1) % 60].path) for i in range(60)]
        check(all(abs(k) == 1 for k in ring), 'all 60 chain links hold the next one, all the way round')

    # Stones: only touch their own setting, and only by a hair
    bad = [h for h in hits if 'gem' in (parts[h[0]].kind, parts[h[1]].kind)
           and parts[h[0]].group != parts[h[1]].group]
    check(not bad, 'no stone cuts into another stone or into the base metal')
    gems = [i for i, m in enumerate(parts) if m.kind == 'gem']
    held = [i for i in gems if any(parts[j].kind == 'solid' for j in joined[i])]
    check(len(held) == len(gems), 'all %d stones are held by metal' % len(gems))
    worst = 0
    for i in gems:
        for j in joined[i]:
            depth = trimesh.proximity.signed_distance(mesh[j], mesh[i].vertices).max()
            worst = max(worst, depth / np.ptp(mesh[i].bounds, axis=0).max())
    check(worst < 0.05, 'stones sit at most %.1f%% of their width into the metal' % (100 * worst))

    pieces = nx.number_connected_components(joined)
    check(pieces == PIECES[name], 'everything is attached: %d separate piece(s), expected %d' % (pieces, PIECES[name]))


def check_file(path):
    """Test the written file itself."""
    folder = os.path.dirname(path)
    v, vn, corners, used = [], [], [], set()
    for line in open(path):
        s = line.split()
        if s[0] == 'v':
            v.append([float(x) for x in s[1:]])
        elif s[0] == 'vn':
            vn.append([float(x) for x in s[1:]])
        elif s[0] == 'usemtl':
            used.add(s[1])
            mat = s[1]
        elif s[0] == 'mtllib':
            mtl = open(os.path.join(folder, s[1])).read().split('\n')
        elif s[0] == 'f':
            corners.append([mat] + [[int(k) - 1 for k in c.split('/')] for c in s[1:]])
    v, vn = np.array(v), np.array(vn)
    idx = np.array([[c[0] for c in f[1:]] for f in corners])
    p = v[idx]
    n = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])
    size = np.linalg.norm(n, axis=1)
    normals = vn[np.array([[c[2] for c in f[1:]] for f in corners])]
    agree = np.einsum('ij,ikj->ik', n / size[:, None], normals)
    maps = [l.split()[-1] for l in mtl if l.startswith(('map_', 'norm', 'bump'))]
    ok = (size.min() > 0 and agree.min() > 0.5 and used <= {l[7:] for l in mtl if l.startswith('newmtl')}
          and all(os.path.isfile(os.path.join(folder, m)) for m in maps))
    check(ok, '%s: %d tris, normals agree, materials and %d texture(s) found'
          % (os.path.basename(path), len(corners), len(maps)))
    return v, idx, np.array([f[0] for f in corners])


def check_eye(path):
    v, idx, mats = check_file(path)
    v = v * 1000
    body = trimesh.Trimesh(v, idx[mats != 'cornea'], process=False)
    body = trimesh.Trimesh(body.vertices.round(4), body.faces, process=True)
    check(body.is_watertight and body.volume > 0, '  eyeball is sealed and faces outwards')
    cornea = trimesh.Trimesh(v, idx[mats == 'cornea'], process=False)
    # Look straight in from the front: cornea first, then iris or pupil, then white
    solid = trimesh.Trimesh(v, idx, process=False)
    seen, over = {}, True
    for r in np.arange(0.35, 11.5, 0.5):
        for a in np.arange(0.1, 6.2, 0.7):
            hit, _, tri = solid.ray.intersects_location([[r * np.cos(a), r * np.sin(a), 30]], [[0, 0, -1]])
            order = [mats[t] for t in tri[np.argsort(-hit[:, 2])]]
            clear = order[0] == 'cornea'
            first = order[1] if clear else order[0]
            over &= clear == (first in ('iris', 'pupil'))
            seen.setdefault(first, []).append(r)
    check(over and set(seen) == {'pupil', 'iris', 'sclera'},
          '  from the front: pupil to %.1f mm, iris to %.1f mm, then white; cornea covers both'
          % (max(seen['pupil']), max(seen['iris'])))
    check(cornea.face_normals[:, 2].min() > 0, '  cornea faces outwards')


if __name__ == '__main__':
    for name, build in jewelry.BUILDERS.items():
        check_jewelry(name, build())
        check_file(os.path.join(ROOT, 'mustang_set', name + '.obj'))
    print('eyeballs')
    for path in sorted(glob.glob(os.path.join(ROOT, 'eyeballs', '*.obj'))):
        check_eye(path)
    print('\n%s' % ('FAILED: %d' % len(failures) if failures else 'All checks passed.'))
    sys.exit(bool(failures))
