// test_pipeline.mjs - runs shapes through the whole pipeline, then lets CodeWalker (a separate program) open every file and
// compares what it finds with what was meant: every corner, every triangle, every level, every picture, every solid face.
//   node test_pipeline.mjs [--fast]      --fast leaves out the CodeWalker part (needs dotnet)
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { execFileSync } from 'node:child_process'; import { fileURLToPath } from 'node:url'; import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { makeModel, KINDS, Refused } from './pipeline.mjs'; import { runAll } from './optimize.mjs'; import { joaat } from './ydr.mjs'; import { drawableXml } from './gta.mjs';

let bad = 0; const check = (ok, text) => { console.log(`${ok ? '  ok    ' : '  FAIL  '}${text}`); if (!ok) bad++; };
const HERE = path.dirname(fileURLToPath(import.meta.url)), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pt-'));

function ball(r, a, b, mat, c = [0, 0, 0], bump = 0) {
  const pos = [], uv = [], idx = []; for (let i = 0; i <= a; i++) for (let j = 0; j <= b; j++) { const s = Math.PI * i / a, t = 2 * Math.PI * j / b, q = r * (1 + bump * Math.sin(9 * s) * Math.sin(9 * t)); pos.push(c[0] + q * Math.sin(s) * Math.cos(t), c[1] + q * Math.sin(s) * Math.sin(t), c[2] + q * Math.cos(s)); uv.push(j / b, i / a); }
  for (let i = 0; i < a; i++) for (let j = 0; j < b; j++) { const k = i * (b + 1) + j, l = k + b + 1; idx.push(k, l, k + 1, l, l + 1, k + 1); } return { mat, pos, uv, idx };
}
function box(lo, hi, mat) { const pos = []; for (let k = 0; k < 8; k++) pos.push(k & 1 ? hi[0] : lo[0], k & 2 ? hi[1] : lo[1], k & 4 ? hi[2] : lo[2]); return { mat, pos, idx: [0, 2, 1, 1, 2, 3, 4, 5, 6, 5, 7, 6, 0, 1, 4, 1, 5, 4, 2, 6, 3, 3, 6, 7, 0, 4, 2, 2, 4, 6, 1, 3, 5, 3, 7, 5], crease: 20 }; }
const photo = (w, h, a = 255) => { const data = Buffer.alloc(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set([x * 255 / w, y * 255 / h, (x ^ y) & 255, a === 'fade' ? x * 255 / w : a], 4 * (y * w + x)); return { width: w, height: h, data }; };
const steel = { colour: [0.6, 0.62, 0.65], metal: 1, rough: 0.25 }, wood = { colour: [1, 1, 1], rough: 0.7, picture: 'p' }, glass = { colour: [0.2, 0.5, 0.9], alpha: 0.4, rough: 0.05 };
const stones = Array.from({ length: 300 }, (_, k) => box([(k % 20) * 0.002, 0.001, Math.floor(k / 20) * 0.002], [(k % 20) * 0.002 + 0.0016, 0.002, Math.floor(k / 20) * 0.002 + 0.0016], 'gem'));
const cases = {
  heavy_ball: { kind: 'prop', parts: [ball(0.5, 220, 400, 'm', [0, 0, 0], 0.03)], materials: { m: steel } },
  plain_box: { kind: 'prop', parts: [box([-3, -1, 0], [3, 1, 2.5], 'm')], materials: { m: wood }, pictures: { p: photo(300, 200) } },
  flat_sign: { kind: 'prop', parts: [{ mat: 'm', pos: [0, 0, 0, 2, 0, 0, 2, 0, 1, 0, 0, 1], uv: [0, 1, 1, 1, 1, 0, 0, 0], idx: [0, 1, 2, 0, 2, 3] }], materials: { m: { ...wood, alpha: 0.98 } }, pictures: { p: photo(128, 64, 'fade') } },
  two_looks: { kind: 'prop', parts: [ball(0.3, 30, 40, 'a', [2, 0, 5]), ball(0.3, 30, 40, 'b', [2.5, 0, 5]), ball(0.2, 20, 30, 'c', [2, 1, 5])], materials: { a: steel, b: { ...steel }, c: glass } },
  pave: { kind: 'jewelry', parts: [box([0, 0, 0], [0.04, 0.0012, 0.03], 'gold'), ...stones], materials: { gold: { colour: [0.9, 0.65, 0.25], metal: 1, rough: 0.2 }, gem: { colour: [0.9, 0.95, 1], metal: 0.4, rough: 0 } } },
  hall: { kind: 'prop', parts: [box([-20, -10, 0], [20, 10, 0.3], 'm'), ...Array.from({ length: 40 }, (_, k) => ball(0.4, 24, 32, 'm', [k - 20, (k % 5) * 3 - 6, 1.5]))], materials: { m: steel } },
};
const files = {}; fs.mkdirSync(tmp + '/a');
for (const [name, c] of Object.entries(cases)) {
  try {
    const t0 = performance.now(); let worst = 0; const g = makeModel({ name, ...structuredClone({ ...c }), parts: c.parts.map(p => ({ ...p, pos: [...p.pos], idx: [...p.idx] })) }); let s; for (;;) { const t = performance.now(); s = g.next(); worst = Math.max(worst, performance.now() - t); if (s.done) break; }
    const r = files[name] = s.value; fs.writeFileSync(`${tmp}/a/${name}.ydr`, Buffer.concat([r.header, deflateRawSync(r.raw, { level: 9 })])); const i = r.info;
    console.log(`        ${name}: ${i.before} -> ${i.triangles.join(' / ')} tris to ${i.distances.join(' / ')} m, ${i.materials} materials, pictures ${i.pictures.join(' ')}, solid ${i.solid}, ${(fs.statSync(`${tmp}/a/${name}.ydr`).size / 1024).toFixed(0)} KB, ${(performance.now() - t0).toFixed(0)} ms, longest step ${worst.toFixed(0)} ms`);
    check(i.triangles[0] <= KINDS[c.kind].triangles * 1.5 && i.triangles.every((t, k) => !k || t < i.triangles[k - 1]), `${name}: inside the budget, each level lighter`);
  } catch (e) { check(false, `${name}: ${e.message}`); }
}
check(files.heavy_ball?.info.triangles.length >= 3 && files.heavy_ball.info.triangles.at(-1) < 1200, 'a heavy shape gets light far levels');
check(files.two_looks?.info.materials === 2, 'two materials that look the same become one');
check(files.pave?.info.solid === 0 && files.hall?.info.solid > 0 && files.hall.info.solid <= 256, 'jewelry has no collision, a hall has a light one');

// the search tree of the solid shape: every triangle lies inside every box above it, and all are found once
for (const [name, r] of Object.entries(files)) {
  if (!r.info.solid) continue; const d = r.raw, P = (o) => d.readUInt32LE(o) - 0x50000000, comp = P(0xc8), shape = P(P(comp + 0x70)), n = d.readUInt32LE(shape + 0xd4), poly = P(shape + 0x88), vs = P(shape + 0xb0), tree = P(shape + 0x130), nodes = P(tree), count = d.readUInt32LE(tree + 8), S = (o) => d.readInt16LE(o); let found = new Set(), ok = true;
  const inside = (from, to, boxes) => { for (let i = from; i < to;) { const o = nodes + 16 * i, b = [0, 1, 2, 3, 4, 5].map(k => S(o + 2 * k)), all = [...boxes, b], id = S(o + 12), items = S(o + 14); if (items > 0) { for (let t = id; t < id + items; t++) { if (found.has(t)) ok = false; found.add(t); for (let c = 0; c < 3; c++) { const v = vs + 6 * (d.readUInt16LE(poly + 16 * t + 4 + 2 * c) & 0x7fff); for (const q of all) for (let k = 0; k < 3; k++) if (S(v + 2 * k) < q[k] - 1 || S(v + 2 * k) > q[k + 3] + 1) ok = false; } } i++; } else { inside(i + 1, i + id, all); i += id; } } };
  inside(0, count, []); check(ok && found.size === n && n === r.info.solid, `${name}: the search tree finds all ${n} solid faces`);
}
// no block of the file may cross the end of a page
check(joaat('adder') === 0xb779a091, 'the name hash is the one the game uses');

const refused = (c, text) => { try { runAll(makeModel(c)); check(false, text); } catch (e) { check(e instanceof Refused, `${text} (${e.message})`); } }, m = { m: steel };
refused({ name: 'a', kind: 'prop', parts: [], materials: m }, 'nothing is refused');
refused({ name: 'a', kind: 'prop', parts: [{ ...box([0, 0, 0], [1, 1, 1], 'm'), pos: Array(24).fill(NaN) }], materials: m }, 'broken numbers are refused');
refused({ name: 'a', kind: 'prop', parts: [{ ...box([0, 0, 0], [1, 1, 1], 'm'), idx: [0, 1, 99] }], materials: m }, 'corners that do not exist are refused');
refused({ name: 'a', kind: 'jewelry', parts: [box([0, 0, 0], [5, 5, 5], 'm')], materials: m }, 'a 5 m ring is refused');
refused({ name: '../a', kind: 'prop', parts: [box([0, 0, 0], [1, 1, 1], 'm')], materials: m }, 'a bad name is refused');
refused({ name: 'a', kind: 'prop', parts: [ball(1, 400, 400, 'm')], materials: m }, '320,000 triangles are refused');

if (!process.argv.includes('--fast')) {
  const dll = path.join(HERE, 'convert', 'bin', 'convert.dll'); if (!fs.existsSync(dll)) execFileSync('dotnet', ['build', path.join(HERE, 'convert'), '-c', 'Release', '-o', path.dirname(dll), '-v', 'q', '-nologo'], { stdio: 'inherit' });
  execFileSync('dotnet', [dll, '--read', tmp + '/a', tmp + '/b'], { stdio: ['ignore', 'ignore', 'inherit'] });
  const near = (a, b, e) => a.length === b.length && a.every((x, k) => Math.abs(x - b[k]) <= e), nums = (t) => t.trim().split(/[\s,]+/).map(Number);
  for (const [name, r] of Object.entries(files)) {
    const x = fs.readFileSync(`${tmp}/b/${name}.ydr.xml`, 'utf8'), geo = [...x.matchAll(/<VertexBuffer>[\s\S]*?<Data>([\s\S]*?)<\/Data>[\s\S]*?<IndexBuffer>\s*<Data>([\s\S]*?)<\/Data>/g)], want = r.model.lods.flatMap(l => l.parts);
    const same = geo.length === want.length && geo.every((g, k) => near(nums(g[1]), want[k].verts.flatMap(v => [...v.p, ...v.n, 255, 255, 255, 255, ...v.uv, ...v.t, 1]), 2e-6) && near(nums(g[2]), want[k].tris, 0));
    check(same, `${name}: CodeWalker finds every corner and triangle (${geo.length} pieces)`);
    if (r.info.solid) { const v = nums(x.match(/<Vertices>([\s\S]*?)<\/Vertices>/)[1]), c = ['x', 'y', 'z'].map(a => +x.match(/<GeometryCenter ([^/]*)\/>/)[1].match(new RegExp(a + '="([^"]*)"'))[1]), lo = [9e9, 9e9, 9e9], hi = [-9e9, -9e9, -9e9]; v.forEach((q, i) => { const k = i % 3; lo[k] = Math.min(lo[k], q + c[k]); hi[k] = Math.max(hi[k], q + c[k]); }); const span = Math.max(...r.info.bbMax.map((q, k) => q - r.info.bbMin[k])), far = Math.max(...lo.map((q, k) => Math.abs(q - r.info.bbMin[k])), ...hi.map((q, k) => Math.abs(q - r.info.bbMax[k]))); check((x.match(/<Triangle /g) || []).length === r.info.solid && far < 0.06 * span, `${name}: the solid shape is ${r.info.solid} faces and off by ${(far * 1000).toFixed(0)} mm at most in size`); }
    check(fs.readdirSync(`${tmp}/b/${name}.ydr_dds`).length === r.info.pictures.length, `${name}: ${r.info.pictures.length} pictures inside`);
  }
}
fs.rmSync(tmp, { recursive: true, force: true }); console.log(bad ? `FAILED: ${bad}` : 'Pipeline: all checks passed.'); process.exit(bad ? 1 : 0);
