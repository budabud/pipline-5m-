// ydr.mjs - writes the game's own model file (.ydr, GTA V Legacy) straight from an optimized model. Plain JavaScript:
// no CodeWalker, no .NET, no Blender. A game server can run it, so a new model needs no other program and no other PC.
//
//   writeYdr(name, model, mats, textures, collision) -> { raw, header }     file = header + deflateRaw(raw)
//   ydrFile(...) -> Buffer                                                   the same, packed and finished
//
// model = result of optimizeModel, mats = { name: { d, n, s, shine: [strength, sharpness, fresnel], see } } as in gta.mjs,
// textures = results of dds() from gta.mjs, collision = null or { verts: [[x,y,z]], tris: [a,b,c,...], material: 0 }
//
// The layout follows CodeWalker.Core (MIT). test_ydr.mjs loads the files with CodeWalker and compares every number.
import { deflateRawSync } from 'node:zlib';

const SYS = 0x50000000, GFX = 0x60000000, VERSION = 165;
const VFT = { drawable: 0x40573178, shaders: 0x406137f0, model: 0x40610a98, geometry: 0x40618798, vertices: 0x4061d3f8, indices: 0x4061d158, bvh: 0x4062fab8, composite: 0x4062baa8 };

/** The game's name hash. */
export function joaat(text) {
  let h = 0; for (const c of Buffer.from(text.toLowerCase())) { h = (h + c) >>> 0; h = (h + (h << 10)) >>> 0; h = (h ^ (h >>> 6)) >>> 0; }
  h = (h + (h << 3)) >>> 0; h = (h ^ (h >>> 11)) >>> 0; return (h + (h << 15)) >>> 0;
}

// ---------------------------------------------------------------- blocks and pages
// A block is a piece of the file that other blocks point at. Pointers are filled in once every block has its place.
class Block {
  constructor(size, gfx = false) { this.data = Buffer.alloc(size); this.gfx = gfx; this.links = []; this.at = -1; }
  u8(o, v) { this.data[o] = v; return this; }
  u16(o, v) { this.data.writeUInt16LE(v & 0xffff, o); return this; }
  u32(o, v) { this.data.writeUInt32LE(v >>> 0, o); return this; }
  f(o, ...v) { v.forEach((x, k) => this.data.writeFloatLE(x, o + 4 * k)); return this; }
  ptr(o, block, plus = 0) { if (block) this.links.push([o, block, plus]); return this; }
}
const pad16 = (n) => (n + 15) & ~15;

// Page sizes of one part of the file: 512 << shift, times 256, 128, ... 1, and how many of each the header can name.
const ROOM = [1, 3, 15, 63, 127, 1, 1, 1, 1], BITS = [4, 5, 7, 11, 17, 24, 25, 26, 27], MAX_PAGES = 128;
function layout(blocks) {
  if (!blocks.length) return { flags: 0, size: 0, pages: 0 };
  const big = Math.max(...blocks.map(b => pad16(b.data.length))); let best = null;
  for (let full = 8192; ; full *= 2) {
    if (full < big) continue;
    const pages = [], rest = blocks.slice(1).sort((a, b) => b.data.length - a.data.length);
    for (const b of [blocks[0], ...rest]) {                      // the first block has to stay at the very start
      const n = pad16(b.data.length); let p = pages.find(q => q.used + n <= full);
      if (!p) pages.push(p = { used: 0, items: [] });
      p.items.push([b, p.used]); p.used += n;
    }
    if (pages.length <= MAX_PAGES) for (let shift = 0; shift < 16; shift++) {
      const base = 512 * 2 ** shift; if (base * 256 < full || base > full) continue;
      const count = new Array(9).fill(0), fits = (k) => count[k] < ROOM[k];
      const order = pages.map((p, i) => ({ p, i, need: i ? p.used : full })).sort((a, b) => b.need - a.need || a.i - b.i); let ok = true, size = 0;
      for (const o of order) {                                   // big pages first, each as small as its content allows
        let k = 8; while (k >= 0 && (base * 2 ** (8 - k) < o.need || !fits(k))) k--;
        if (k < 0 || (o === order[0] && base * 2 ** (8 - k) < full)) { ok = false; break; }
        count[k]++; o.k = k; size += base * 2 ** (8 - k);
      }
      if (ok && (!best || size < best.size)) { order.sort((a, b) => a.k - b.k || a.i - b.i); if (order[0].i !== 0) continue; best = { size, base, count, shift, order: order.map(o => ({ items: o.p.items, k: o.k })) }; }
    }
    if (best && full >= big * 2) break; if (full > 2 ** 27) break;
  }
  if (!best) throw new Error('the model is too big for one file');
  let at = 0; for (const p of best.order) { for (const [b, o] of p.items) b.at = at + o; at += best.base * 2 ** (8 - p.k); }
  return { flags: best.count.reduce((v, n, k) => v + n * 2 ** BITS[k], best.shift), size: best.size, pages: best.order.length };
}

// ---------------------------------------------------------------- parts of the model
const boxOf = (points) => { const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; for (const p of points) for (let k = 0; k < 3; k++) { if (p[k] < lo[k]) lo[k] = p[k]; if (p[k] > hi[k]) hi[k] = p[k]; } return [lo, hi]; };
const text = (s) => { const b = new Block(Buffer.byteLength(s) + 1); b.data.write(s); return b; };
const FORMAT = { D3DFMT_DXT1: ['DXT1', 0.5], D3DFMT_DXT5: ['DXT5', 1] }, USAGE = { DEFAULT: 0x21, NORMAL: 0x36, SPECULAR: 0x37 };
const STRIDE = 52;                                                // position, normal, colour, texture point, tangent

function texture(t, add) {
  const [code, bytes] = FORMAT[t.format], pixels = add(new Block(t.data.length - 128, true)); t.data.copy(pixels.data, 0, 128);
  const b = add(new Block(144)).u32(4, 1).ptr(0x28, add(text(t.name))).u16(0x30, 1).u32(0x40, USAGE[t.usage]);
  b.u16(0x50, t.size).u16(0x52, t.size).u16(0x54, 1).u16(0x56, t.size * bytes).u8(0x5d, t.mips).ptr(0x70, pixels); b.data.write(code, 0x58); return b;
}

function shader(m, textures, add) {
  const [strength, sharp, fresnel] = m.shine, name = m.see ? 'normal_spec_alpha' : 'normal_spec', pics = [['DiffuseSampler', m.d], ['BumpSampler', m.n], ['SpecSampler', m.s]];
  const nums = [['HardAlphaBlend', m.see ? 0 : 1], ['useTessellation', 0], ['wetnessMultiplier', 1], ['bumpiness', 1], ['specMapIntMask', 1], ['specularIntensityMult', strength], ['specularFalloffMult', sharp], ['specularFresnel', fresnel]];
  const n = pics.length + nums.length, size = 16 * n + 16 * nums.length, whole = 32 + size + 4 * n, room = pad16(whole), p = add(new Block(whole + 4 * room));
  pics.forEach(([, t], k) => { const pic = textures.get(t); if (!pic) throw new Error(`no texture called ${t}`); p.u8(16 * k + 1, 2 + k).ptr(16 * k + 8, pic); });
  nums.forEach(([, v], k) => { const o = 16 * (pics.length + k), d = 16 * (n + k); p.u8(o, 1).u8(o + 1, 0xa7 - k).ptr(o + 8, p, d).f(d, v); });
  [...pics, ...nums].forEach(([t], k) => p.u32(size + 4 * k, joaat(t)));
  const bucket = m.see ? 1 : 0;
  return add(new Block(48)).ptr(0, p).u32(8, joaat(name)).u8(0x10, n).u8(0x11, bucket).u16(0x12, 0x8000).u16(0x14, size).u16(0x16, room)
    .u32(0x18, joaat(name + '.sps')).u32(0x20, 0xff00 | (1 << bucket)).u8(0x27, pics.length);
}

function buffers(p, add) {
  const n = p.verts.length; if (n > 65535) throw new Error(`${p.mat}: more than 65535 vertices in one geometry`);
  const v = add(new Block(n * STRIDE)), d = v.data;
  p.verts.forEach((x, i) => {
    const o = i * STRIDE; for (let k = 0; k < 3; k++) { d.writeFloatLE(x.p[k], o + 4 * k); d.writeFloatLE(x.n[k], o + 12 + 4 * k); d.writeFloatLE(x.t[k], o + 36 + 4 * k); }
    const c = x.c ?? [255, 255, 255, 255]; for (let k = 0; k < 4; k++) d[o + 24 + k] = c[k];
    d.writeFloatLE(x.uv[0], o + 28); d.writeFloatLE(x.uv[1], o + 32); d.writeFloatLE(1, o + 48);
  });
  const i = add(new Block(p.tris.length * 2)); p.tris.forEach((x, k) => i.data.writeUInt16LE(x, 2 * k));
  const form = add(new Block(16)).u32(0, 0x4059).u16(4, STRIDE).u8(7, 5).u32(8, 0x55996996).u32(12, 0x77555555);
  const vb = add(new Block(128)).u32(0, VFT.vertices).u32(4, 1).u16(8, STRIDE).ptr(0x10, v).u32(0x18, n).ptr(0x20, v).ptr(0x30, form);
  const ib = add(new Block(96)).u32(0, VFT.indices).u32(4, 1).u32(8, p.tris.length).ptr(0x10, i);
  return { v, vb, ib, n, count: p.tris.length, box: boxOf(p.verts.map(x => x.p)) };
}

/** All detail levels sit in one block, with their own small lists inside it. */
function levels(lods, shaderOf, add) {
  const sizes = lods.map(l => { const g = l.parts.length, map = 0x30, list = g === 1 ? map + 8 : pad16(map + 2 * g), box = pad16(list + 8 * g), first = box + 32 * (g > 1 ? g + 1 : 1); return { g, map, list, box, first, size: first + 160 * g - 8 }; });
  let end = 0; const start = sizes.map(s => { const o = pad16(end), m = o + 32; end = m + s.size; return { head: o, model: m }; });
  const b = add(new Block(end));
  lods.forEach((l, k) => {
    const s = sizes[k], { head, model: m } = start[k], made = l.parts.map(p => buffers(p, add)); if (s.g > 255) throw new Error('too many materials');
    b.ptr(head, b, head + 16).u16(head + 8, 1).u16(head + 10, 1).ptr(head + 16, b, m);
    b.u32(m, VFT.model).u32(m + 4, 1).ptr(m + 8, b, m + s.list).u16(m + 16, s.g).u16(m + 18, s.g).ptr(m + 24, b, m + s.box).ptr(m + 32, b, m + s.map).u16(m + 44, 0x01ff).u16(m + 46, s.g);
    const boxes = made.map(x => x.box), whole = boxOf(boxes.flat()); (s.g > 1 ? [whole, ...boxes] : boxes).forEach(([lo, hi], j) => b.f(m + s.box + 32 * j, ...lo, 0, ...hi, 0));
    made.forEach((x, j) => {
      const o = m + s.first + 160 * j; b.u16(m + s.map + 2 * j, shaderOf(l.parts[j].mat)).ptr(m + s.list + 8 * j, b, o);
      b.u32(o, VFT.geometry).u32(o + 4, 1).ptr(o + 0x18, x.vb).ptr(o + 0x38, x.ib).u32(o + 0x58, x.count).u32(o + 0x5c, x.count / 3).u16(o + 0x60, x.n).u16(o + 0x62, 3).u16(o + 0x70, STRIDE).ptr(o + 0x78, x.v);
    });
  });
  return { block: b, heads: start.map(s => s.head) };
}

// ---------------------------------------------------------------- collision: triangles in a search tree
const HITS = [0x3e, 0x07f3bec0];                                   // solid for people, cars, objects, shots and the camera, like map props
function tree(boxes) {                                             // at most 4 triangles in a leaf; halves along the longest side
  const nodes = [], order = [], tops = [];
  const grow = (list) => {
    const me = { lo: [0, 1, 2].map(k => Math.min(...list.map(i => boxes[i][0][k]))), hi: [0, 1, 2].map(k => Math.max(...list.map(i => boxes[i][1][k]))), at: nodes.length }; nodes.push(me);
    if (list.length <= 4) { me.id = order.length; me.items = list.length; order.push(...list); me.total = 1; return me; }
    const k = [0, 1, 2].sort((a, b) => (me.hi[b] - me.lo[b]) - (me.hi[a] - me.lo[a]))[0], s = [...list].sort((a, b) => (boxes[a][0][k] + boxes[a][1][k]) - (boxes[b][0][k] + boxes[b][1][k]) || a - b);
    let half = 4; while (half * 2 < s.length) half *= 2; half = Math.min(half, Math.ceil(s.length / 2 / 4) * 4);
    const l = grow(s.slice(0, half)), r = grow(s.slice(half)); me.items = 0; me.total = me.id = 1 + l.total + r.total; me.kids = [l, r]; return me;
  };
  const cut = (n) => n.total <= 127 ? tops.push(n) : n.kids.forEach(cut);
  cut(grow(boxes.map((_, i) => i))); return { nodes, order, tops };
}

function collisionBlocks(c, add) {
  const count = c.tris.length / 3; if (!count) return null; if (count > 4096 || c.verts.length > 32767) throw new Error('collision is too detailed');
  const tri = Array.from({ length: count }, (_, i) => [0, 1, 2].map(k => c.tris[3 * i + k])), boxes = tri.map(t => boxOf(t.map(i => c.verts[i]))), t = tree(boxes), sorted = t.order.map(i => tri[i]);
  let [lo, hi] = boxOf(c.verts); lo = lo.map((x, k) => Math.min(x, (x + hi[k]) / 2 - 0.001)); hi = hi.map((x, k) => Math.max(x, (lo[k] + x) / 2 + 0.001));
  const mid = lo.map((x, k) => Math.fround((x + hi[k]) / 2)), half = lo.map((x, k) => Math.max(mid[k] - x, hi[k] - mid[k])), step = half.map(x => x / 32766), r = Math.hypot(...half), vol = 8 * half[0] * half[1] * half[2];
  const q = (p, round) => p.map((x, k) => Math.max(-32767, Math.min(32767, round((x - mid[k]) / step[k]))));

  const v = add(new Block(c.verts.length * 6)); c.verts.forEach((p, i) => q(p, Math.round).forEach((x, k) => v.data.writeInt16LE(x, 6 * i + 2 * k)));
  const edge = new Map(), key = (a, b) => a < b ? a * 65536 + b : b * 65536 + a;   // which triangle lies on the other side of each edge
  sorted.forEach((s, i) => s.forEach((a, k) => { const e = key(a, s[(k + 1) % 3]); if (!edge.has(e)) edge.set(e, []); edge.get(e).push(i); }));
  const poly = add(new Block(16 * count));
  sorted.forEach((s, i) => {
    const [a, b, d] = s.map(j => c.verts[j]), e = b.map((x, k) => x - a[k]), f = d.map((x, k) => x - a[k]), o = 16 * i;
    poly.f(o, Math.hypot(e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]) / 2); poly.data[o] &= 0xf8;
    s.forEach((j, k) => { const other = edge.get(key(j, s[(k + 1) % 3])).find(x => x !== i); poly.u16(o + 4 + 2 * k, j).u16(o + 10 + 2 * k, other ?? 0xffff); });
  });
  const nodes = add(new Block(16 * t.nodes.length)), tops = add(new Block(16 * t.tops.length));
  const put = (b, o, n, x, y) => { [...q(n.lo, Math.floor), ...q(n.hi, Math.ceil), x, y].forEach((w, k) => b.data.writeInt16LE(w, o + 2 * k)); };
  t.nodes.forEach((n, i) => put(nodes, 16 * i, n, n.id, n.items)); t.tops.forEach((n, i) => put(tops, 16 * i, n, n.at, n.at + n.total));
  const search = add(new Block(128)).ptr(0, nodes).u32(8, t.nodes.length).u32(12, t.nodes.length).ptr(0x70, tops).u16(0x78, t.tops.length).u16(0x7a, t.tops.length);
  [lo, hi, mid, step.map(x => 1 / x), step].forEach((p, k) => search.f(0x20 + 16 * k, ...p).u32(0x2c + 16 * k, 0xffc00000));

  const common = (b, vft, type, margin) => b.u32(0, vft).u32(4, 1).u8(0x10, type).f(0x14, r).f(0x20, ...hi, margin).f(0x30, ...lo).u32(0x3c, 1).f(0x40, ...mid).f(0x50, ...mid).f(0x60, 1, 1, 1, vol);
  const which = add(new Block(count)), stuff = add(new Block(32)).u32(0, c.material ?? 0);
  const shape = common(add(new Block(0x150)), VFT.bvh, 8, 0.04).u32(0x84, c.verts.length).ptr(0x88, poly).f(0x90, ...step).f(0xa0, ...mid).ptr(0xb0, v)
    .u32(0xd0, c.verts.length).u32(0xd4, count).ptr(0xf0, stuff).ptr(0x118, which).u8(0x120, 1).ptr(0x130, search).u16(0x140, 0xffff);
  const turn = add(new Block(64)); [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0].forEach((x, k) => turn.f(4 * k, x)); turn.u32(0x1c, 1).u32(0x2c, 1).u32(0x0c, 0).u32(0x3c, 0);
  const flags = () => add(new Block(8)).u32(0, HITS[0]).u32(4, HITS[1]), space = add(new Block(32)).f(0, ...lo).u32(12, 1).f(16, ...hi, 0.04);
  return common(add(new Block(0xb0)), VFT.composite, 10, 0).ptr(0x70, add(new Block(8)).ptr(0, shape)).ptr(0x78, turn).ptr(0x80, turn).ptr(0x88, space).ptr(0x90, flags()).ptr(0x98, flags()).u16(0xa0, 1).u16(0xa2, 1);
}

// ---------------------------------------------------------------- the whole file
export function writeYdr(name, model, mats, textures, collision = null) {
  const blocks = [], add = (b) => (blocks.push(b), b), root = add(new Block(0xd0)), info = add(new Block(16 + 8 * 2 * MAX_PAGES));
  const used = [...new Set(model.lods.flatMap(l => l.parts.map(p => p.mat)))], names = new Set(used.flatMap(m => [mats[m].d, mats[m].n, mats[m].s]));
  const pics = textures.filter(t => names.has(t.name)).map(t => ({ t, hash: joaat(t.name) })).sort((a, b) => a.hash - b.hash), made = new Map(pics.map(({ t }) => [t.name, texture(t, add)]));
  const hashes = add(new Block(4 * pics.length)), list = add(new Block(8 * pics.length)); pics.forEach((p, k) => { hashes.u32(4 * k, p.hash); list.ptr(8 * k, made.get(p.t.name)); });
  const dict = add(new Block(64)).u32(4, 1).u32(0x18, 1).ptr(0x20, hashes).u16(0x28, pics.length).u16(0x2a, pics.length).ptr(0x30, list).u16(0x38, pics.length).u16(0x3a, pics.length);
  const shaders = add(new Block(8 * used.length)); used.forEach((m, k) => shaders.ptr(8 * k, shader(mats[m], made, add)));
  const group = add(new Block(64)).u32(0, VFT.shaders).u32(4, 1).ptr(8, dict).ptr(16, shaders).u16(24, used.length).u16(26, used.length).u32(0x30, 4);
  const { block, heads } = levels(model.lods, (m) => used.indexOf(m), add), b = model.bounds, dist = [0, 1, 2, 3].map(k => (model.lods[k] ?? model.lods.at(-1)).dist);
  root.u32(0, VFT.drawable).u32(4, 1).ptr(8, info).ptr(0x10, group).f(0x20, ...b.mid, b.r, ...b.lo).u32(0x3c, 0x7f800001).f(0x40, ...b.hi).u32(0x4c, 0x7f800001);
  heads.forEach((h, k) => root.ptr(0x50 + 8 * k, block, h).u32(0x80 + 4 * k, 0xff00 | model.lods[k].parts.length)); root.f(0x70, ...dist);
  root.u16(0x9a, Math.ceil(block.data.length / 16)).ptr(0xa0, block).ptr(0xa8, add(text(name))).ptr(0xc8, collision && collisionBlocks(collision, add));

  const sys = blocks.filter(x => !x.gfx), gfx = blocks.filter(x => x.gfx), S = layout(sys), G = layout(gfx); info.u8(8, S.pages).u8(9, G.pages);
  const raw = Buffer.alloc(S.size + G.size);
  for (const x of blocks) {
    for (const [o, to, plus] of x.links) x.data.writeUInt32LE((to.gfx ? GFX : SYS) + to.at + plus, o);
    x.data.copy(raw, (x.gfx ? S.size : 0) + x.at);
  }
  const header = Buffer.alloc(16); header.write('RSC7'); header.writeUInt32LE(VERSION, 4); header.writeUInt32LE((S.flags + (VERSION >> 4) * 2 ** 28) >>> 0, 8); header.writeUInt32LE((G.flags + (VERSION & 15) * 2 ** 28) >>> 0, 12);
  return { raw, header };
}

export function ydrFile(...args) { const { raw, header } = writeYdr(...args); return Buffer.concat([header, deflateRawSync(raw, { level: 9 })]); }
