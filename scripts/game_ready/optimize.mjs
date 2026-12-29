// optimize.mjs - the one optimizer every builder goes through (jewelry, eyes, rims, anything made of triangles).
//
//   optimizeModel(parts) -> { lods: [{ dist, parts: [{ mat, verts, tris, ... }] }], stats }
//
// part = { mat, pos: [x,y,z,...] metres, uv: [u,v,...], idx: [...], crease: degrees, see: true if see-through,
//          levels: optional [Med, Low, Vlow] shapes made by the builder itself, used as they are; null = keep the one before }
//
// Builders should give their own levels when parts of one piece are separate models that lie on each other (stones on metal):
// only the builder can simplify those together, so that the metal never swallows the stones.
//
// The rule for every level: nothing may move by more than about one screen pixel at the distance where it is shown.
import { MeshoptSimplifier, MeshoptEncoder } from 'meshoptimizer';
import { rayBlocker } from './blocked.mjs';

await MeshoptSimplifier.ready; await MeshoptEncoder.ready;

export const PIXEL = 0.00065;                    // size of about one pixel, per metre of distance (sharper than 1080p)
export const LEVELS = ['High', 'Med', 'Low', 'Vlow'];
export const SWITCH = [1.2, 4, 12];               // metres: where Med, Low and Vlow take over (your own player is 2 to 3 m from the camera)
const CLOSE_ERROR = 0.0001;                       // metres: High may differ from the original by 0.1 mm
const KEEP_AREA = 0.7;                            // every material keeps at least this share of its surface, so stones and thin hoops never vanish
const MIN_SAVING = 0.8;                           // a level that keeps more than this share of the last one is not worth having

/** Distance at which a thing of this size has shrunk to a pixel or two and need not be drawn at all. */
export const cullDistance = (size) => Math.round(Math.min(Math.max(120, Math.min(600, 25 * size)), Math.max(20, size / (1.5 * PIXEL))));

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const unit = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const at = (p, i) => [p[3 * i], p[3 * i + 1], p[3 * i + 2]];

/** Merge corners that share a place and a texture point; drop triangles without any area. */
export function* weld(part) {
  const map = new Map(), pos = [], uv = [], idx = [], ids = [];
  const n = part.pos.length / 3;
  for (let i = 0; i < n; i++) {
    if (i % 2048 === 2047) yield; const p = at(part.pos, i), t = part.uv ? [part.uv[2 * i], part.uv[2 * i + 1]] : [0.5, 0.5];
    const key = p.map(x => Math.round(x * 1e7)).join() + '|' + t.map(x => Math.round(x * 1e4)).join();
    let id = map.get(key);
    if (id === undefined) { id = pos.length / 3; map.set(key, id); pos.push(...p); uv.push(...t); }
    ids.push(id);
  }
  for (let k = 0; k < part.idx.length; k += 3) {
    if (k % 6144 === 6141) yield; const [a, b, c] = [ids[part.idx[k]], ids[part.idx[k + 1]], ids[part.idx[k + 2]]];
    if (a === b || b === c || a === c) continue;
    if (len(cross(sub(at(pos, b), at(pos, a)), sub(at(pos, c), at(pos, a)))) < 1e-13) continue;
    idx.push(a, b, c);
  }
  return { ...part, pos, uv, idx };
}

/** Remove triangles nobody can ever see: stone bottoms inside their settings, joints buried in metal. */
export function* removeHidden(parts) {
  const solid = parts.filter(p => !p.see), all = [];
  for (const p of solid) for (const i of p.idx) all.push(p.pos[3 * i] * 1000, p.pos[3 * i + 1] * 1000, p.pos[3 * i + 2] * 1000);
  if (!all.length) return parts;
  const blocked = yield* rayBlocker(all), DIRS = 64, dirs = [];
  for (let k = 0; k < DIRS; k++) {                 // evenly spread over a half ball
    const z = (k + 0.5) / DIRS, r = Math.sqrt(1 - z * z), a = k * 2.399963; dirs.push([r * Math.cos(a), r * Math.sin(a), z]);
  }
  const visible = (a, b, c) => {
    const n = unit(cross(sub(b, a), sub(c, a))), t = unit(Math.abs(n[2]) < 0.9 ? cross([0, 0, 1], n) : cross([1, 0, 0], n)), s = cross(n, t);
    const longest = Math.max(len(sub(b, a)), len(sub(c, b)), len(sub(a, c))), steps = Math.min(8, Math.max(3, Math.ceil(longest / 0.5)));
    for (let i = 0; i < steps; i++) for (let j = 0; j < steps - i; j++) {      // a grid of points that reaches into the corners
      const u = 0.02 + 0.94 * i / (steps - 1), v = 0.02 + 0.94 * j / (steps - 1), w = 1 - u - v;
      const p = [0, 1, 2].map(k => a[k] * w + b[k] * u + c[k] * v + n[k] * 0.002);
      for (let q = 0; q < DIRS; q++) { const d = dirs[q]; if (!blocked(p[0], p[1], p[2], t[0] * d[0] + s[0] * d[1] + n[0] * d[2], t[1] * d[0] + s[1] * d[1] + n[1] * d[2], t[2] * d[0] + s[2] * d[1] + n[2] * d[2], q)) return true; }
    }
    return false;
  };
  const out = [];
  for (const p of parts) {
    if (p.see) { out.push(p); continue; }
    const idx = [], q = (i) => at(p.pos, i).map(x => x * 1000);
    for (let k = 0; k < p.idx.length; k += 3) { if (visible(q(p.idx[k]), q(p.idx[k + 1]), q(p.idx[k + 2]))) idx.push(p.idx[k], p.idx[k + 1], p.idx[k + 2]); if (k % 48 === 45) yield; }
    out.push({ ...p, idx }); yield;
  }
  return out;
}

/** Corners where two materials meet stay put, so no gap can open between them. */
function seamLocks(parts) {
  if (parts.length === 1) return [new Uint8Array(parts[0].pos.length / 3)];
  const owner = new Map(), key = (p, i) => at(p.pos, i).map(x => Math.round(x * 1e7)).join();
  parts.forEach((p, k) => { for (const i of new Set(p.idx)) { const s = key(p, i); owner.set(s, owner.has(s) && owner.get(s) !== k ? -1 : k); } });
  return parts.map(p => { const lock = new Uint8Array(p.pos.length / 3); for (const i of new Set(p.idx)) lock[i] = owner.get(key(p, i)) === -1 ? 1 : 0; return lock; });
}

function surface(P, idx) {
  let s = 0; for (let k = 0; k < idx.length; k += 3) { const a = 3 * idx[k], b = 3 * idx[k + 1], c = 3 * idx[k + 2], ex = P[b] - P[a], ey = P[b + 1] - P[a + 1], ez = P[b + 2] - P[a + 2], fx = P[c] - P[a], fy = P[c + 1] - P[a + 1], fz = P[c + 2] - P[a + 2]; s += Math.hypot(ey * fz - ez * fy, ez * fx - ex * fz, ex * fy - ey * fx); }
  return s;
}
function reach(P, idx) { const r = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (let j = 0; j < idx.length; j++) for (let k = 0, i = 3 * idx[j]; k < 3; k++) { const x = P[i + k]; if (x < r[k]) r[k] = x; if (x > r[k + 3]) r[k + 3] = x; } return r; }
const packed = (part) => { const pos = new Float32Array(part.pos), idx = new Uint32Array(part.idx), flat = part.uv.every(x => x === 0.5); return { pos, idx, uv: flat ? null : new Float32Array(part.uv), area: surface(pos, idx), size: reach(pos, idx) }; };

/** A very heavy shape is first thinned out piece by piece, so that no single step takes long. */
const PIECE = 60000;                                        // corners
function* thinOut(part, lock, error) {
  if (part.idx.length <= 2 * PIECE) return part;
  const pos = new Float32Array(part.pos), uv = new Float32Array(part.uv), all = new Uint32Array(part.idx), out = [];
  for (let k = 0; k < all.length; k += PIECE) {
    yield; const [idx] = MeshoptSimplifier.simplifyWithAttributes(all.slice(k, k + PIECE), pos, 3, uv, 2, [0.02, 0.02], lock, 0, error, ['ErrorAbsolute', 'LockBorder', 'Sparse']);
    for (const i of idx) out.push(i);
  }
  return { ...part, idx: out };
}

function* simplify(part, q, lock, error, keep = KEEP_AREA) {
  if (!part.idx.length) return part;
  for (let e = error; e > error / 40; e *= 0.7) {         // too much gone? try again, gentler
    yield; const [idx] = q.uv ? MeshoptSimplifier.simplifyWithAttributes(q.idx, q.pos, 3, q.uv, 2, [0.02, 0.02], lock, 0, e, ['ErrorAbsolute', 'Prune']) : lock.includes(1) ? MeshoptSimplifier.simplifyWithAttributes(q.idx, q.pos, 3, new Float32Array(q.pos.length / 3), 1, [0], lock, 0, e, ['ErrorAbsolute', 'Prune'])
      : MeshoptSimplifier.simplify(q.idx, q.pos, 3, 0, e, ['ErrorAbsolute', 'Prune']);
    if (idx.length && surface(q.pos, idx) >= keep * q.area && reach(q.pos, idx).every((x, k) => Math.abs(x - q.size[k]) <= 1.5 * error)) return { ...part, idx: Array.from(idx) };
  }
  return part;
}

/** Normals (smooth, but sharp at real edges) and tangents; then order everything for the graphics card. */
export function* finish(part) {
  const { pos, uv, idx } = part, n = pos.length / 3, tris = idx.length / 3, fn = [], area = [], around = Array.from({ length: n }, () => []);
  const place = new Map(), same = new Int32Array(n);     // normals flow across texture seams
  for (let i = 0; i < n; i++) { const k = at(pos, i).map(x => Math.round(x * 1e7)).join(); if (!place.has(k)) place.set(k, i); same[i] = place.get(k); }
  for (let t = 0; t < tris; t++) {
    if (t % 1024 === 1023) yield; const [a, b, c] = [0, 1, 2].map(k => at(pos, idx[3 * t + k])), x = cross(sub(b, a), sub(c, a));
    fn.push(unit(x)); area.push(len(x)); for (let k = 0; k < 3; k++) around[same[idx[3 * t + k]]].push(t);
  }
  const limit = Math.cos((part.crease ?? 50) * Math.PI / 180) - 1e-4, map = new Map(), verts = [], out = [];
  for (let t = 0; t < tris; t++) for (let k = 0; k < 3; k++) {
    if (t % 512 === 511 && !k) yield; const i = idx[3 * t + k]; let s = [0, 0, 0];
    for (const o of around[same[i]]) if (o === t || dot(fn[t], fn[o]) >= limit) s = s.map((x, j) => x + fn[o][j] * area[o]);
    const nn = unit(s).map(x => Math.round(x * 500) / 500), key = i + '|' + nn.join();
    let id = map.get(key); if (id === undefined) { id = verts.length; map.set(key, id); verts.push({ p: at(pos, i), n: unit(nn), uv: [uv[2 * i], uv[2 * i + 1]], tan: [0, 0, 0] }); }
    out.push(id);
  }
  for (let t = 0; t < out.length; t += 3) {              // tangents follow the texture's u direction
    const [a, b, c] = [verts[out[t]], verts[out[t + 1]], verts[out[t + 2]]], e = sub(b.p, a.p), f = sub(c.p, a.p);
    const du = b.uv[0] - a.uv[0], dv = b.uv[1] - a.uv[1], eu = c.uv[0] - a.uv[0], ev = c.uv[1] - a.uv[1], d = du * ev - eu * dv;
    if (Math.abs(d) < 1e-12) continue; const g = e.map((x, k) => (x * ev - f[k] * dv) / d); for (const v of [a, b, c]) v.tan = v.tan.map((x, k) => x + g[k]);
  }
  for (const v of verts) {
    let t = v.tan.map((x, k) => x - v.n[k] * dot(v.tan, v.n));
    if (len(t) < 1e-12) t = cross(Math.abs(v.n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], v.n);
    v.t = unit(t); delete v.tan;
  }
  if (!out.length) return { ...part, verts: [], tris: [] };
  const ord = new Uint32Array(out), [remap, count] = MeshoptEncoder.reorderMesh(ord, true, false), sorted = new Array(count);
  verts.forEach((v, i) => { if (remap[i] !== 0xffffffff) sorted[remap[i]] = tidy(v); });
  return { mat: part.mat, verts: sorted, tris: Array.from(ord) };
}

// Numbers on a fine grid (0.004 mm for positions) pack far smaller in the finished file than free ones.
const snap = (a, bits) => a.map(x => Math.round(x * 2 ** bits) / 2 ** bits + 0);
const tidy = (v) => ({ p: snap(v.p, 18), n: snap(v.n, 8), uv: snap(v.uv, 10), t: snap(v.t, 8) });

const total = (parts) => parts.reduce((s, p) => s + p.idx.length / 3, 0);

export function bounds(parts) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const p of parts) for (const v of p.verts) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], v.p[k]); hi[k] = Math.max(hi[k], v.p[k]); }
  return { lo, hi, mid: lo.map((x, k) => (x + hi[k]) / 2), r: Math.hypot(...lo.map((x, k) => (hi[k] - x) / 2)) };
}

/** Runs a job made of small steps to its end. A game server runs the same steps a few per frame instead. */
export function runAll(steps) { for (;;) { const s = steps.next(); if (s.done) return s.value; } }

const smaller = function* (parts, quick, locks, error, most) {      // the budget: loosen the error until the level is light enough
  for (let e = error, k = 0; ; e *= 1.6, k++) {
    const cut = []; for (let i = 0; i < parts.length; i++) { cut.push(yield* simplify(parts[i], quick[i], locks[i], e, k > 12 ? 0 : k > 6 ? 0.4 : KEEP_AREA)); yield; }
    if (total(cut) <= most || k > 18) return { cut, error: e };
  }
};

const SHARE = [1, 0.45, 0.18, 0.07];                         // of the triangle budget, for each level

/** budget: the most triangles the closest level should have. Farther levels get a smaller share of it. */
export function* optimizeSteps(input, { hidden = true, closeError = CLOSE_ERROR, cull: fixedCull = 0, budget = Infinity } = {}) {
  let parts = []; for (const p of input) parts.push(yield* weld(p)); const before = total(parts);
  if (hidden) parts = yield* removeHidden(parts);
  parts = parts.filter(p => p.idx.length || p.levels?.some(l => l?.idx.length)); if (!total(parts))   // a part may exist only at a distance
    throw new Error('nothing of this model can be seen');
  const locks = seamLocks(parts), quick = []; yield; for (let i = 0; i < parts.length; i++) { const p = parts[i] = yield* thinOut(parts[i], locks[i], closeError / 2); yield; quick.push(packed(p)); yield; }
  // The game measures to the middle of a model. You can stand at the wall of a big one, so its levels change that much later.
  const [x0, y0, z0, x1, y1, z1] = quick.map(q => q.size).reduce((a, b) => a.map((x, k) => k < 3 ? Math.min(x, b[k]) : Math.max(x, b[k]))), reachOut = Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2, away = reachOut > 0.4 ? Math.round(reachOut * 10) / 10 : 0;
  const lods = []; let last = Infinity;
  for (let k = 0; k < LEVELS.length; k++) {
    const from = k ? SWITCH[k - 1] : 0, error = k ? from * PIXEL : closeError;
    const made = k && parts.some(p => p.levels);
    if (made && !parts.some(p => p.levels?.[k - 1])) continue;
    let cut = [];
    if (made) for (let i = 0; i < parts.length; i++) { const p = parts[i]; cut.push(p.levels ? yield* weld({ ...p, ...p.levels.slice(0, k).findLast(x => x) }) : yield* simplify(p, quick[i], locks[i], error)); yield; }
    else cut = (yield* smaller(parts, quick, locks, error, budget * SHARE[k])).cut;
    const n = total(cut); if (k && n > last * (made ? 1 : MIN_SAVING)) continue;      // never a farther level that is heavier, whoever made it
    last = n; const ready = []; for (const p of cut) { const f = yield* finish(p); if (f.tris.length) ready.push(f); } lods.push({ from: k ? from + away : 0, parts: ready });
  }
  const b = bounds(lods[0].parts), cull = fixedCull || Math.max(cullDistance(2 * b.r), Math.ceil(lods.at(-1).from * 1.5));
  lods.forEach((l, i) => { l.dist = i + 1 < lods.length ? lods[i + 1].from : cull; });
  return { lods, bounds: b, cull, before, seen: parts, tris: lods.map(l => l.parts.reduce((s, p) => s + p.tris.length / 3, 0)), verts: lods.map(l => l.parts.reduce((s, p) => s + p.verts.length, 0)) };
}
export const optimizeModel = (input, options) => runAll(optimizeSteps(input, options));

/** A light solid shape for walking on and driving into: at most `most` triangles, all materials as one. */
export function collisionOf(parts, most = 256, margin = 0.01) {
  const pos = [], idx = [], map = new Map();
  for (const p of parts) for (const i of p.idx) { const v = at(p.pos, i), k = v.map(x => Math.round(x * 1e4)).join(); let id = map.get(k); if (id === undefined) { id = pos.length / 3; map.set(k, id); pos.push(...v); } idx.push(id); }
  const whole = new Float32Array(pos), all = new Uint32Array(idx); let out = all, e = margin;
  for (let k = 0; k < 14 && out.length > most * 3; k++, e *= 1.5) [out] = MeshoptSimplifier.simplify(all, whole, 3, 0, e, ['ErrorAbsolute', 'Prune']);
  if (out.length > most * 3) [out] = MeshoptSimplifier.simplifySloppy(all, whole, 3, null, most * 3, 1);
  const verts = [], tris = [], use = new Map(); out = Array.from(out);
  for (let k = 0; k < out.length; k += 3) {
    const t = [out[k], out[k + 1], out[k + 2]]; if (len(cross(sub(at(pos, t[1]), at(pos, t[0])), sub(at(pos, t[2]), at(pos, t[0])))) < 1e-9) continue;
    for (const i of t) { if (!use.has(i)) { use.set(i, verts.length); verts.push(at(pos, i)); } tris.push(use.get(i)); }
  }
  return { verts, tris, material: 0 };
}
