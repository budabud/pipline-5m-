// gta.mjs - writes optimized models as CodeWalker XML and textures as DDS. convert/ turns both into the game's own files.
import { LEVELS, runAll } from './optimize.mjs';

const f = (x) => (Math.abs(x) < 5e-8 ? 0 : x).toFixed(7), row = (a) => a.map(x => x.toFixed(18).replace(/\.?0+$/, '')).join(' ');
const v3 = (t, a) => `<${t} x="${f(a[0])}" y="${f(a[1])}" z="${f(a[2])}" />`;

// mat = { d, n, s: texture names, shine: [strength, sharpness, fresnel], see: true for see-through }
function shader(m) {
  const [i, fall, fr] = m.shine, vec = (n, x) => `<Item name="${n}" type="Vector" x="${x}" y="0" z="0" w="0" />`, name = m.see ? 'normal_spec_alpha' : 'normal_spec';
  const tex = (n, t) => `<Item name="${n}" type="Texture"><Name>${t}</Name><Unk32 value="0" /></Item>`;
  return `<Item><Name>${name}</Name><FileName>${name}.sps</FileName><RenderBucket value="${m.see ? 1 : 0}" /><Parameters>
${tex('DiffuseSampler', m.d)}${tex('BumpSampler', m.n)}${tex('SpecSampler', m.s)}
${vec('HardAlphaBlend', m.see ? 0 : 1)}${vec('useTessellation', 0)}${vec('wetnessMultiplier', 1)}${vec('bumpiness', 1)}${vec('specMapIntMask', 1)}${vec('specularIntensityMult', i)}${vec('specularFalloffMult', fall)}${vec('specularFresnel', fr)}
</Parameters></Item>`;
}

function box(verts) { const lo = [0, 1, 2].map(k => Math.min(...verts.map(v => v.p[k]))), hi = [0, 1, 2].map(k => Math.max(...verts.map(v => v.p[k]))); return [lo, hi]; }

function geometry(p, si) {
  if (p.verts.length > 65535) throw new Error(`${p.mat}: more than 65535 vertices in one geometry`);
  const [lo, hi] = box(p.verts);
  return `<Item><ShaderIndex value="${si}" />${v3('BoundingBoxMin', lo)}${v3('BoundingBoxMax', hi)}
<VertexBuffer><Flags value="0" /><Layout type="GTAV1"><Position /><Normal /><Colour0 /><TexCoord0 /><Tangent /></Layout><Data>
${p.verts.map(v => `${row(v.p)} ${row(v.n)} 255 255 255 255 ${row(v.uv)} ${row(v.t)} 1`).join('\n')}
</Data></VertexBuffer>
<IndexBuffer><Data>${p.tris.join(' ')}</Data></IndexBuffer></Item>`;
}

/** model = result of optimizeModel, mats = { name: mat } */
export function drawableXml(name, model, mats) {
  const used = [...new Set(model.lods.flatMap(l => l.parts.map(p => p.mat)))], b = model.bounds, tag = ['High', 'Medium', 'Low', 'VeryLow'];
  const levels = LEVELS.map((_, k) => model.lods[k]);
  return `<?xml version="1.0" encoding="UTF-8"?>
<Drawable>
<Name>${name}</Name>
${v3('BoundingSphereCenter', b.mid)}<BoundingSphereRadius value="${f(b.r)}" />${v3('BoundingBoxMin', b.lo)}${v3('BoundingBoxMax', b.hi)}
${LEVELS.map((n, k) => `<LodDist${n} value="${(levels[k] || model.lods.at(-1)).dist}" />`).join('')}
${LEVELS.map((n, k) => `<Flags${n} value="${levels[k] ? levels[k].parts.length : 0}" />`).join('')}
<ShaderGroup><Unknown30 value="0" /><Shaders>
${used.map(m => shader(mats[m])).join('\n')}
</Shaders></ShaderGroup>
${levels.map((l, k) => !l ? '' : `<DrawableModels${tag[k]}><Item><RenderMask value="255" /><Flags value="1" /><HasSkin value="0" /><BoneIndex value="0" /><Unknown1 value="0" /><Geometries>
${l.parts.map(p => geometry(p, used.indexOf(p.mat))).join('\n')}
</Geometries></Item></DrawableModels${tag[k]}>`).join('\n')}
</Drawable>
`;
}

export const textureListXml = (textures) => `<?xml version="1.0" encoding="UTF-8"?>
<TextureDictionary>
${textures.map(t => `<Item><Name>${t.name}</Name><Unk32 value="0" /><Usage>${t.usage}</Usage><UsageFlags>NOT_HALF</UsageFlags><ExtraFlags value="0" /><Width value="${t.size}" /><Height value="${t.size}" /><MipLevels value="${t.mips}" /><Format>${t.format}</Format><FileName>${t.name}.dds</FileName></Item>`).join('\n')}
</TextureDictionary>
`;

/** models = [{ name, bounds, cull }] */
export const typesXml = (name, txd, models) => `<?xml version="1.0" encoding="UTF-8"?>
<CMapTypes>
<extensions />
<archetypes>
${models.map(m => `<Item type="CBaseArchetypeDef"><lodDist value="${m.cull}" /><flags value="32" /><specialAttribute value="0" />${v3('bbMin', m.bounds.lo)}${v3('bbMax', m.bounds.hi)}${v3('bsCentre', m.bounds.mid)}<bsRadius value="${f(m.bounds.r)}" /><hdTextureDist value="${Math.min(15, m.cull)}" /><name>${m.name}</name><textureDictionary>${txd}</textureDictionary><clipDictionary /><drawableDictionary /><physicsDictionary /><assetType>ASSET_TYPE_DRAWABLE</assetType><assetName>${m.name}</assetName><extensions /></Item>`).join('\n')}
</archetypes>
<name>${name}</name>
<dependencies />
<compositeEntityTypes />
</CMapTypes>
`;

// ---------------------------------------------------------------- textures
const c565 = (c) => ((c[0] * 31 / 255 + 0.5) << 11) | ((c[1] * 63 / 255 + 0.5) << 5) | (c[2] * 31 / 255 + 0.5);
const from565 = (v) => [((v >> 11) & 31) * 255 / 31, ((v >> 5) & 63) * 255 / 63, (v & 31) * 255 / 31];
const dist2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;

function colourBlock(px, out, o) {                          // 4 x 4 pixels -> 8 bytes, end points along the main colour axis
  const mean = [0, 1, 2].map(k => px.reduce((s, p) => s + p[k], 0) / 16); let ax = [1, 1, 1];
  for (let r = 0; r < 6; r++) { const s = [0, 0, 0]; for (const p of px) { const d = [0, 1, 2].map(k => p[k] - mean[k]), w = d[0] * ax[0] + d[1] * ax[1] + d[2] * ax[2]; for (let k = 0; k < 3; k++) s[k] += d[k] * w; } const l = Math.hypot(...s); if (l < 1e-6) break; ax = s.map(x => x / l); }
  const pr = px.map(p => (p[0] - mean[0]) * ax[0] + (p[1] - mean[1]) * ax[1] + (p[2] - mean[2]) * ax[2]), end = (t) => c565(mean.map((m, k) => Math.max(0, Math.min(255, m + ax[k] * t))));
  let a = end(Math.max(...pr)), b = end(Math.min(...pr)); if (a < b) [a, b] = [b, a];
  const A = from565(a), B = from565(b), pal = [A, B, A.map((x, k) => (2 * x + B[k]) / 3), A.map((x, k) => (x + 2 * B[k]) / 3)];
  let bits = 0; if (a !== b) px.forEach((p, i) => { let best = 0; for (let k = 1; k < 4; k++) if (dist2(p, pal[k]) < dist2(p, pal[best])) best = k; bits |= best << (2 * i); });
  out.writeUInt16LE(a, o); out.writeUInt16LE(b, o + 2); out.writeUInt32LE(bits >>> 0, o + 4);
}

function alphaBlock(px, out, o) {                           // eight steps between the lowest and highest value of the block
  const a = px.map(p => Math.round(p[3])), hi = Math.max(...a), lo = Math.min(...a); out[o] = hi; out[o + 1] = lo; if (hi === lo) return;
  let bits = 0n; a.forEach((v, i) => { const t = Math.round((hi - v) * 7 / (hi - lo)); bits |= BigInt(t === 0 ? 0 : t === 7 ? 1 : t + 1) << BigInt(3 * i); }); for (let k = 0; k < 6; k++) out[o + 2 + k] = Number((bits >> BigInt(8 * k)) & 255n);
}

/** pixel(x, y) -> [r, g, b] 0..255. alpha: one value for the whole picture, or true when pixel gives a fourth number.
 *  Compressed, with every smaller size included. */
export function* ddsSteps(name, size, pixel, { usage = 'DEFAULT', alpha = null } = {}) {
  let w = size, cur = []; for (let y = 0; y < w; y++) { for (let x = 0; x < w; x++) cur.push(pixel(x, y)); if (y % 16 === 15) yield; }
  const own = alpha === true, block = alpha === null ? 8 : 16, levels = [];
  for (;;) {
    const n = Math.max(1, w / 4), out = Buffer.alloc(n * n * block);
    for (let by = 0; by < n; by++) { for (let bx = 0; bx < n; bx++) {
      const px = []; for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) px.push(cur[Math.min(w - 1, by * 4 + y) * w + Math.min(w - 1, bx * 4 + x)]);
      let o = (by * n + bx) * block; if (own) { alphaBlock(px, out, o); o += 8; } else if (alpha !== null) { const a = Math.round(alpha * 255); out[o] = a; out[o + 1] = a; o += 8; } colourBlock(px, out, o);
    } if (by % 4 === 3) yield; }
    levels.push(out); if (w <= 4) break;
    const h = w / 2, nx = []; for (let y = 0; y < h; y++) { for (let x = 0; x < h; x++) nx.push((own ? [0, 1, 2, 3] : [0, 1, 2]).map(k => (cur[2 * y * w + 2 * x][k] + cur[2 * y * w + 2 * x + 1][k] + cur[(2 * y + 1) * w + 2 * x][k] + cur[(2 * y + 1) * w + 2 * x + 1][k]) / 4)); if (y % 16 === 15) yield; } cur = nx; w = h;
  }
  const h = Buffer.alloc(128); h.write('DDS ', 0); h.writeUInt32LE(124, 4); h.writeUInt32LE(0xA1007, 8); h.writeUInt32LE(size, 12); h.writeUInt32LE(size, 16); h.writeUInt32LE(levels[0].length, 20); h.writeUInt32LE(levels.length, 28);
  h.writeUInt32LE(32, 76); h.writeUInt32LE(4, 80); h.write(alpha === null ? 'DXT1' : 'DXT5', 84); h.writeUInt32LE(0x401008, 108);
  return { name, size, usage, mips: levels.length, format: alpha === null ? 'D3DFMT_DXT1' : 'D3DFMT_DXT5', data: Buffer.concat([h, ...levels]) };
}
export const dds = (...args) => runAll(ddsSteps(...args));
