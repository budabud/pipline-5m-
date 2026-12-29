"""
One command: builds every model, checks it, optimizes it and packs it for FiveM.

    python3 scripts/build_all.py

Results, ready to copy into a server's resources folder:
    mustang_set/fivem/mustang_jewelry
    eyeballs/fivem/bc_eyes

Needs Node 18+, .NET 8 SDK, and for the shape checks: pip install numpy scipy trimesh python-fcl networkx rtree
"""

import glob
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
TOOL = os.path.join(HERE, 'game_ready')
# resource name, model folder, which way the front of the model points
PACKS = [('mustang_jewelry', 'mustang_set', '-y'), ('bc_eyes', 'eyeballs', '+z')]


def run(*cmd, cwd=ROOT):
    print('>', ' '.join(os.path.relpath(c, ROOT) if os.path.isabs(c) else c for c in cmd[:3]), flush=True)
    subprocess.run(cmd, cwd=cwd, check=True)


if __name__ == '__main__':
    for script in ('generate_objs.py', 'build_eyeballs.py', 'build_crimson_gaze_eyes.py', 'check_models.py'):
        run(sys.executable, os.path.join(HERE, script))
    if not os.path.isdir(os.path.join(TOOL, 'node_modules')):
        run('npm', 'ci', '--silent', cwd=TOOL)
    run('node', os.path.join(TOOL, 'test.mjs'))
    for name, folder, front in PACKS:
        models = sorted(glob.glob(os.path.join(ROOT, folder, '*.obj')))
        run('node', os.path.join(TOOL, 'game_ready.mjs'), name, os.path.join(ROOT, folder, 'fivem', name), '--front=' + front, *models)
