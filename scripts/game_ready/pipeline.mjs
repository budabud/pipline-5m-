// pipeline.mjs - the one door into the game. Any shape goes in, one finished .ydr comes out: detail levels, a triangle budget,
// small compressed pictures, and a solid shape when it is needed. There is no way through that skips a step.
//
//   makeModel(input) -> generator; run it with runAll(), or a few steps per frame on a live server.
//
// input = {
//   name, kind: 'jewelry' | 'rim' | 'prop',
//   parts: [{ mat, pos, uv, idx, crease, levels }]        see optimize.mjs
//   materials: { name: { colour: [r,g,b] 0..1, metal: 0..1, rough: 0..1, alpha: 0..1, picture, bumps, shine } }
//   pictures: { name: { width, height, data: RGBA bytes } }   or { name: { draw: (u, v) => [r,g,b] 0..1, size } }
//   solid: true to make collision }
// result = { raw, header, info }   file = header + deflateRaw(raw)
import { optimizeSteps, collisionOf } from './optimize.mjs';
import { ddsSteps } from './gta.mjs';
import { writeYdr } from './ydr.mjs';

// What a thing of this kind may cost in the game: triangles close up, picture size, materials (each is one draw call).
export const KINDS = {
  jewelry: { triangles: 12000, picture: 256, materials: 8, solid: false, close: 0.0001, size: 1.2 },
  rim: { triangles: 12000, picture: 512, materials: 6, solid: true, close: 0.0003, size: 2 },
  prop: { triangles: 16000, picture: 1024, materials: 8, solid: true, close: 0.0005, size: 60 },
};
export const LIMITS = { triangles: 200000, parts: 2000, pictures: 16, pixels: 2048 };
export class Refused extends Error {}
const no = (t) => { throw new Refused(t); };
const finite = (a) => { for (let i = 0; i < a.length; i++) if (!Number.isFinite(a[i])) return false; return true; };
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const to8 = (c) => c.map(x => 255 * clamp(x, 0, 1));

function* check(input, kind) {
  const { parts, materials } = input; if (!Array.isArray(parts) || !parts.length) no('There is nothing to build.'); if (parts.length > LIMITS.parts) no('Too many separate parts.');
  let tris = 0; const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const p of parts) {
    if (!materials[p.mat]) no('A part has no material.');
    const n = p.pos.length / 3; if (!Number.isInteger(n) || p.idx.length % 3 || (p.uv && p.uv.length !== 2 * n)) no('The shape is damaged.');
    if (!finite(p.pos) || (p.uv && !finite(p.uv))) no('The shape is damaged.'); yield;
    for (let i = 0; i < p.idx.length; i++) { const v = p.idx[i]; if (!(Number.isInteger(v) && v >= 0 && v < n)) no('The shape is damaged.'); for (let k = 0; k < 3; k++) { const x = p.pos[3 * v + k]; if (x < lo[k]) lo[k] = x; if (x > hi[k]) hi[k] = x; } if (i % 8192 === 8191) yield; }
    tris += p.idx.length / 3;
  }
  if (!tris) no('There is nothing to build.'); if (tris > LIMITS.triangles) no(`Too many triangles to start from: ${tris}. The most is ${LIMITS.triangles}.`);
  const size = Math.max(...hi.map((x, k) => x - lo[k])); if (size > kind.size) no(`Too big: ${size.toFixed(1)} m. The most for this kind is ${kind.size} m.`); if (size < 0.001) no('Too small: under a millimetre.');
  return { size, tris };
}

const pow2 = (n) => 2 ** Math.ceil(Math.log2(n));
/** Any size in, a square power of two out, averaged so that nothing flickers. */
function fit(pic, most) {
  const { width: W, height: H, data } = pic; if (!(W > 0 && H > 0 && W <= LIMITS.pixels && H <= LIMITS.pixels && data.length === W * H * 4)) no('A picture is damaged or too big.');
  const size = clamp(pow2(Math.max(W, H)), 4, most);
  return { size, at: (x, y) => {
    const x0 = Math.min(W - 1, Math.floor(x * W / size)), x1 = Math.max(x0 + 1, Math.min(W, Math.ceil((x + 1) * W / size))), y0 = Math.min(H - 1, Math.floor(y * H / size)), y1 = Math.max(y0 + 1, Math.min(H, Math.ceil((y + 1) * H / size))), s = [0, 0, 0, 0];
    for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) for (let k = 0; k < 4; k++) s[k] += data[4 * (j * W + i) + k]; const n = (x1 - x0) * (y1 - y0); return s.map(v => v / n);
  } };
}

export function* makeModel(input) {
  const kind = KINDS[input.kind]; if (!kind) no('Unknown kind of item.');
  if (!/^[a-z][a-z0-9_]{0,59}$/.test(input.name)) no('Bad name.');
  const { size, tris } = yield* check(input, kind), pictures = input.pictures ?? {};
  if (Object.keys(pictures).length > LIMITS.pictures) no('Too many pictures.');

  // materials that look the same become one: every one left is a draw call
  const same = new Map(), nameOf = {}, mats = {}, made = new Map(), textures = [];
  for (const p of input.parts) if (!nameOf[p.mat]) { const m = input.materials[p.mat], k = JSON.stringify([m.colour, m.metal, m.rough, m.alpha, m.picture, m.bumps, m.shine, m.see]); if (!same.has(k)) same.set(k, p.mat); nameOf[p.mat] = same.get(k); }
  if (same.size > kind.materials) no(`Too many materials: ${same.size}. The most for this kind is ${kind.materials}.`);
  function* picture(key, usage, make) { if (!made.has(key)) { const t = yield* make(`${input.name.slice(0, 40)}_${textures.length}`, usage); made.set(key, t.name); textures.push(t); } return made.get(key); }
  for (const name of same.values()) {
    const m = input.materials[name], see = m.see ?? (m.alpha ?? 1) < 0.99, rough = clamp(m.rough ?? 0.5, 0, 1), metal = clamp(m.metal ?? 0, 0, 1), c = m.colour ?? [0.8, 0.8, 0.8];
    const src = (key) => { const p = pictures[key]; if (!p) no('A picture is missing.'); return p; };
    // metal has little colour of its own in the light; most of what you see is the reflection
    const tint = (rgb) => rgb.map(v => v * (1 - 0.15 * metal));
    const d = yield* picture(m.picture ? `d:${m.picture}:${see}:${m.alpha}:${metal}` : `c:${c}:${see ? m.alpha : 1}:${metal}`, 'DEFAULT', function* (n, usage) {
      if (!m.picture) return yield* ddsSteps(n, 4, () => tint(to8(c)), { usage, alpha: see ? clamp(m.alpha ?? 1, 0.05, 1) : null });
      const p = src(m.picture); if (p.draw) return yield* ddsSteps(n, Math.min(p.size, kind.picture), (x, y) => to8(p.draw((x + 0.5) / p.size, (y + 0.5) / p.size)), { usage, alpha: see ? clamp(m.alpha ?? 1, 0.05, 1) : null });
      const q = fit(p, kind.picture); return yield* ddsSteps(n, q.size, (x, y) => { const v = q.at(x, y); return see ? [...tint(v.slice(0, 3)), v[3] * (m.alpha ?? 1)] : tint(v.slice(0, 3)); }, { usage, alpha: see ? true : null });
    });
    const b = yield* picture(m.bumps ? `n:${m.bumps}` : 'flat', 'NORMAL', function* (n, usage) {
      if (!m.bumps) return yield* ddsSteps(n, 4, () => [128, 128, 255], { usage });
      const p = src(m.bumps); if (p.draw) return yield* ddsSteps(n, Math.min(p.size, kind.picture), (x, y) => to8(p.draw((x + 0.5) / p.size, (y + 0.5) / p.size)), { usage });
      const q = fit(p, kind.picture); return yield* ddsSteps(n, q.size, (x, y) => q.at(x, y).slice(0, 3), { usage });
    });
    const shiny = Math.round(255 * clamp(0.25 + 0.7 * metal + 0.5 * (1 - rough), 0, 1)), s = yield* picture(`s:${shiny}`, 'SPECULAR', function* (n, usage) { return yield* ddsSteps(n, 4, () => [shiny, shiny, shiny], { usage }); });
    mats[name] = { d, n: b, s, see, shine: m.shine ?? [clamp(0.15 + 0.85 * metal + 0.4 * (1 - rough), 0, 1), Math.round(10 + 190 * (1 - rough) ** 2), metal > 0.5 ? 0.8 : 0.97] };
  }

  const byMat = new Map(), loose = [];                            // one mesh per material, unless a part brings its own far levels
  for (const p of input.parts) {
    const mat = nameOf[p.mat], q = { mat, pos: Array.from(p.pos), uv: p.uv ? Array.from(p.uv) : new Array(p.pos.length / 3 * 2).fill(0.5), idx: Array.from(p.idx), crease: p.crease ?? 40, see: mats[mat].see, levels: p.levels }; yield;
    const key = `${mat}|${q.crease}`; if (p.levels || !byMat.has(key)) { if (!p.levels) byMat.set(key, q); loose.push(q); continue; }
    const to = byMat.get(key), n = to.pos.length / 3; for (const x of q.pos) to.pos.push(x); for (const x of q.uv) to.uv.push(x); for (const i of q.idx) to.idx.push(i + n);
  }
  const model = yield* optimizeSteps(loose, { closeError: kind.close, budget: kind.triangles, cull: input.cull });
  for (const l of model.lods) {                                   // parts of the same material in one level are drawn in one go
    const one = new Map(); for (const p of l.parts) { const to = one.get(p.mat); if (!to || to.verts.length + p.verts.length > 65535) { one.set(p.mat, p); continue; } const n = to.verts.length; for (const v of p.verts) to.verts.push(v); for (const i of p.tris) to.tris.push(i + n); p.gone = true; }
    l.parts = l.parts.filter(p => !p.gone); yield;
  }
  if (model.tris[0] > kind.triangles * 1.5) no(`This shape stays too heavy for the game: ${model.tris[0]} triangles after optimizing, and ${kind.triangles} is the aim. Use fewer small loose pieces.`);
  const solid = (input.solid ?? kind.solid) ? collisionOf(model.seen, 256, Math.max(0.005, size / 200)) : null; yield;
  const { raw, header } = writeYdr(input.name, model, mats, textures, solid && solid.tris.length ? solid : null);
  return { raw, header, info: { name: input.name, kind: input.kind, before: tris, triangles: model.tris, distances: model.lods.map(l => l.dist), materials: Object.keys(mats).length, pictures: textures.map(t => t.size), bbMin: model.bounds.lo, bbMax: model.bounds.hi, lodDist: model.cull, solid: solid ? solid.tris.length / 3 : 0 }, model };
}
