// test.mjs - proves the optimizer on shapes with known answers, one of them a five-spoke rim at real size.
import { optimizeModel, SWITCH, PIXEL } from './optimize.mjs';

let bad = 0; const check = (ok, text) => { console.log(`${ok ? '  ok    ' : '  FAIL  '}${text}`); if (!ok) bad++; };

function spin(profile, n, mat, crease) {                    // closed profile (r, z) turned round z
  const pos = [], idx = [], m = profile.length;
  for (let s = 0; s < n; s++) for (const [r, z] of profile) pos.push(r * Math.cos(2 * Math.PI * s / n), r * Math.sin(2 * Math.PI * s / n), z);
  for (let s = 0; s < n; s++) for (let k = 0; k < m; k++) { const a = s * m + k, b = ((s + 1) % n) * m + k, c = ((s + 1) % n) * m + (k + 1) % m, d = s * m + (k + 1) % m; idx.push(a, b, c, a, c, d); }
  return { mat, pos, idx, crease };
}
function box(lo, hi, mat, turn = 0) {
  const pos = []; for (let k = 0; k < 8; k++) { const x = k & 1 ? hi[0] : lo[0], y = k & 2 ? hi[1] : lo[1]; pos.push(x * Math.cos(turn) - y * Math.sin(turn), x * Math.sin(turn) + y * Math.cos(turn), k & 4 ? hi[2] : lo[2]); }
  return { mat, pos, idx: [0, 2, 1, 1, 2, 3, 4, 5, 6, 5, 7, 6, 0, 1, 4, 1, 5, 4, 2, 6, 3, 3, 6, 7, 0, 4, 2, 2, 4, 6, 1, 3, 5, 3, 7, 5], crease: 30 };
}
const join = (list) => { const out = { ...list[0], pos: [], idx: [] }; for (const p of list) { const n = out.pos.length / 3; out.pos.push(...p.pos); out.idx.push(...p.idx.map(i => i + n)); } return out; };

// 1. a box inside a box can never be seen
const hidden = optimizeModel([box([-1, -1, -1], [1, 1, 1], 'a'), box([-0.5, -0.5, -0.5], [0.5, 0.5, 0.5], 'b')]);
check(hidden.tris[0] === 12 && hidden.lods[0].parts.length === 1, 'a box hidden inside another box is removed');

// 2. a rim: barrel with lips, five spokes, hub
const ring = Array.from({ length: 24 }, (_, k) => { const a = 2 * Math.PI * k / 24; return [0.235 + 0.012 * Math.cos(a) * (1 + 0.6 * Math.sin(a) ** 2), 0.11 * Math.sin(a)]; });
const rim = join([spin(ring, 128, 'alloy', 40), spin([[0.02, 0.06], [0.055, 0.06], [0.055, 0.09], [0.02, 0.09]], 64, 'alloy', 40), ...[0, 1, 2, 3, 4].map(k => box([0.05, -0.018, 0.062], [0.236, 0.018, 0.086], 'alloy', k * 2 * Math.PI / 5))]);
const m = optimizeModel([rim]);
console.log(`        rim: ${m.before} -> ${m.tris.join(' / ')} triangles, shown to ${m.lods.map(l => l.dist).join(' / ')} m`);
check(m.lods.length >= 3 && m.tris.every((t, k) => !k || t < m.tris[k - 1]), 'the rim gets at least three levels, each lighter than the last');
check(m.tris.at(-1) < 0.1 * m.before, 'the farthest rim has under a tenth of the triangles');
const verts = (l) => l.parts.flatMap(p => p.verts);
check(m.lods.every(l => verts(l).every(v => [...v.p, ...v.n, ...v.uv, ...v.t].every(Number.isFinite) && Math.abs(Math.hypot(...v.n) - 1) < 0.01)), 'all numbers are valid and normals have length 1');
check(m.lods.every((l, k) => { const r = Math.max(...verts(l).map(v => Math.hypot(v.p[0], v.p[1]))); return Math.abs(r - 0.247) < Math.max(0.001, 1.5 * (k ? l.from * PIXEL : 0)); }), 'the rim keeps its size at every level');
check(m.lods.every(l => l.parts.every(p => { let good = 0, all = 0; for (let t = 0; t < p.tris.length; t += 3) { const [a, b, c] = [0, 1, 2].map(k => p.verts[p.tris[t + k]]), e = b.p.map((x, k) => x - a.p[k]), f = c.p.map((x, k) => x - a.p[k]), n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]]; all++; if (n.reduce((s, x, k) => s + x * (a.n[k] + b.n[k] + c.n[k]), 0) > 0) good++; } return good / all > 0.995; })), 'triangles face the way they are lit');

// 3. levels made by the builder are used as they are
const own = optimizeModel([{ ...box([-1, -1, -1], [1, 1, 1], 'a'), levels: [box([-1, -1, -1], [1, 1, 1.01], 'a'), null, null] }]);
check(own.lods.length === 2 && Math.abs(own.lods[1].from - SWITCH[0] - 1.7) < 0.1 && own.lods[1].parts[0].verts.some(v => Math.abs(v.p[2] - 1.01) < 1e-4), "a builder's own levels are kept");
const later = optimizeModel([{ ...box([-1, -1, -1], [1, 1, 1], 'a'), levels: [{ mat: 'a', pos: [], uv: [], idx: [] }, null, null] }, { mat: 'far', pos: [], uv: [], idx: [], levels: [box([-1, -1, 1.1], [1, 1, 1.2], 'far'), null, null] }]);
check(later.lods[0].parts.length === 1 && later.lods[1].parts.some(p => p.mat === 'far' && p.tris.length === 36), 'a part that exists only at a distance appears there');
const heavy = optimizeModel([{ ...box([-1, -1, -1], [1, 1, 1], 'a'), levels: [join([box([-1, -1, -1], [1, 1, 1], 'a'), box([1, 1, 1], [2, 2, 2], 'a')]), null, null] }]);
check(heavy.lods.every((l, k) => !k || heavy.tris[k] <= heavy.tris[k - 1]) && heavy.tris[0] === 12, "a builder's far level that is heavier than the near one is skipped");

console.log(bad ? `FAILED: ${bad}` : 'Optimizer: all checks passed.'); process.exit(bad ? 1 : 0);
