// game_ready.mjs - any OBJ in, a finished FiveM resource out: optimized, four detail levels, compressed textures, checked.
//
//   node game_ready.mjs <resource name> <out folder> [--front=+y|-y|+z] [--obj=<folder>] <model.obj>...
//
// Used by build_all.py for the jewelry and the eyes. Works the same for rims, props or anything else saved as OBJ.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { execFileSync } from 'node:child_process'; import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { optimizeModel } from './optimize.mjs';
import { drawableXml, textureListXml, typesXml, dds } from './gta.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
// game space: x to the right, +y forwards, z up
const TURN = { '+y': (x, y, z) => [x, y, z], '-y': (x, y, z) => [-x, -y, z], '+z': (x, y, z) => [-x, z, y] };

export function readObj(file, turn) {
  const v = [], vt = [], byMat = new Map(), dir = path.dirname(file), mtl = {}; let cur, m;
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    const s = line.trim().split(/\s+/);
    if (s[0] === 'v') v.push(turn(+s[1], +s[2], +s[3]));
    else if (s[0] === 'vt') vt.push([+s[1], 1 - +s[2]]);
    else if (s[0] === 'usemtl') { if (!byMat.has(s[1])) byMat.set(s[1], { mat: s[1], pos: [], uv: [], idx: [] }); cur = byMat.get(s[1]); }
    else if (s[0] === 'mtllib') for (const l of fs.readFileSync(path.join(dir, s[1]), 'utf8').split('\n')) {
      const q = l.trim().split(/\s+/); if (q[0] === 'newmtl') m = mtl[q[1]] = { d: 1, Kd: [0.8, 0.8, 0.8], Ns: 100 };
      else if (q[0] === 'Kd') m.Kd = q.slice(1, 4).map(Number); else if (q[0] === 'd') m.d = +q[1]; else if (q[0] === 'Ns') m.Ns = +q[1]; else if (q[0] === 'map_Kd') m.map = path.join(dir, q.at(-1));
    } else if (s[0] === 'f') {
      const c = s.slice(1).map(x => x.split('/').map(Number));
      for (let k = 1; k + 1 < c.length; k++) for (const [pi, ti] of [c[0], c[k], c[k + 1]]) {
        cur.idx.push(cur.pos.length / 3); cur.pos.push(...v[pi - 1]); cur.uv.push(...(ti && mtl[cur.mat].map ? vt[ti - 1] : [0.5, 0.5]));
      }
    }
  }
  return { parts: [...byMat.values()].map(p => ({ ...p, see: mtl[p.mat].d < 1, crease: /saph|gem|stone|diamond/i.test(p.mat) ? 8 : 50 })), mtl };
}

export function convert(xml, stream, report) {
  const dll = path.join(HERE, 'convert', 'bin', 'convert.dll');
  if (!fs.existsSync(dll)) execFileSync('dotnet', ['build', path.join(HERE, 'convert'), '-c', 'Release', '-o', path.dirname(dll), '-v', 'q', '-nologo'], { stdio: 'inherit' });
  execFileSync('dotnet', [dll, xml, stream, report], { stdio: ['ignore', 'ignore', 'inherit'] });
  return new Map(fs.readFileSync(report, 'utf8').trim().split('\n').map(l => l.split('\t')).map(([n, size, ...rest]) => [n, { size: +size, rest }]));
}

export function buildResource(name, out, files, front = '+y', objOut = null) {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'gr-')), textures = new Map(), models = [];
  const texture = (key, make) => { if (!textures.has(key)) textures.set(key, make(`${name}_${key}`)); return textures.get(key).name; };
  for (const file of files) {
    const base = path.basename(file, '.obj').toLowerCase(), id = `${name}_${base}`, { parts, mtl } = readObj(file, TURN[front]), mats = {};
    for (const p of parts) {
      const m = mtl[p.mat], see = m.d < 1, rgb = m.Kd.map(c => c * 255);
      const key = m.map ? path.basename(m.map, '.png').toLowerCase() : `c${rgb.map(c => Math.round(c).toString(16).padStart(2, '0')).join('')}${see ? '_a' : ''}`;
      const d = texture(key, (n) => {
        if (!m.map) return dds(n, 4, () => rgb, { alpha: see ? m.d : null });
        const png = PNG.sync.read(fs.readFileSync(m.map)); if (png.width !== png.height || png.width & (png.width - 1)) throw new Error(`${m.map}: pictures must be square with a size like 256 or 512`);
        return dds(n, png.width, (x, y) => [...png.data.subarray(4 * (y * png.width + x), 4 * (y * png.width + x) + 3)]);
      });
      mats[p.mat] = { d, n: texture('flat_n', (n) => dds(n, 4, () => [128, 128, 255], { usage: 'NORMAL' })), s: texture('spec', (n) => dds(n, 4, () => [240, 240, 240], { usage: 'SPECULAR' })), shine: [1, Math.min(200, Math.max(20, m.Ns * 0.4)), 0.97], see };
    }
    const model = optimizeModel(parts); models.push({ name: id, ...model });
    if (objOut) {                                           // every level as OBJ, to look at or to test
      fs.mkdirSync(objOut, { recursive: true }); fs.copyFileSync(file.replace(/\.obj$/, '.mtl'), path.join(objOut, id + '.mtl'));
      model.lods.forEach((l, k) => { let n = 1; const t = [`mtllib ${id}.mtl`]; for (const p of l.parts) { for (const v of p.verts) t.push(`v ${v.p.map(x => x.toFixed(7)).join(' ')}`, `vt ${v.uv[0].toFixed(5)} ${(1 - v.uv[1]).toFixed(5)}`, `vn ${v.n.map(x => x.toFixed(4)).join(' ')}`); t.push(`usemtl ${p.mat}`); for (let i = 0; i < p.tris.length; i += 3) t.push('f ' + p.tris.slice(i, i + 3).map(x => `${n + x}/${n + x}/${n + x}`).join(' ')); n += p.verts.length; } fs.writeFileSync(path.join(objOut, `${id}_${k}.obj`), t.join('\n') + '\n'); });
    }
    fs.writeFileSync(path.join(work, id + '.ydr.xml'), drawableXml(id, model, mats));
  }
  const list = [...textures.values()]; for (const t of list) fs.writeFileSync(path.join(work, t.name + '.dds'), t.data);
  fs.writeFileSync(path.join(work, name + '.ytd.xml'), textureListXml(list)); fs.writeFileSync(path.join(work, name + '.ytyp.xml'), typesXml(name, name, models));
  const stream = path.join(out, 'stream'); fs.rmSync(stream, { recursive: true, force: true }); fs.mkdirSync(stream, { recursive: true });
  const got = convert(work, stream, path.join(work, 'report.tsv'));

  // the finished files must hold exactly what was made
  const fail = (t) => { throw new Error('check failed: ' + t); };
  for (const m of models) {
    const want = m.lods.map((l, k) => `${l.dist}:${m.tris[k]}:${m.verts[k]}:${l.parts.length}`).join(' '), have = got.get(m.name + '.ydr')?.rest.join(' ');
    if (want !== have) fail(`${m.name}: wanted ${want}, file has ${have}`);
  }
  if (got.get(name + '.ytd').rest.length !== list.length) fail('textures'); if (got.get(name + '.ytyp').rest.length !== models.length) fail('model list');
  fs.writeFileSync(path.join(out, 'fxmanifest.lua'), `-- made by scripts/build_all.py, do not edit\nfx_version 'cerulean'\ngame 'gta5'\n\nfile 'stream/${name}.ytyp'\ndata_file 'DLC_ITYP_REQUEST' 'stream/${name}.ytyp'\nclient_script 'client.lua'\n`);
  fs.writeFileSync(path.join(out, 'client.lua'), fs.readFileSync(path.join(HERE, 'preview.lua'), 'utf8').replace('MODELS', models.map(m => `'${m.name}'`).join(', ')).replaceAll('RESOURCE', name));
  const rows = models.map(m => ({ name: m.name, before: m.before, tris: m.tris, verts: m.verts, dist: m.lods.map(l => l.dist), kb: got.get(m.name + '.ydr').size / 1024 }));
  fs.writeFileSync(path.join(out, 'REPORT.md'), `# ${name}\n\nMade automatically. Each number is triangles, and the distance up to which that level is shown.\n\n| Model | Original | Close | Medium | Far | Very far | File |\n|---|---|---|---|---|---|---|\n${rows.map(r => `| ${r.name} | ${r.before} | ${[0, 1, 2, 3].map(k => r.tris[k] ? `${r.tris[k]} (${r.dist[k]} m)` : '-').join(' | ')} | ${r.kb.toFixed(0)} KB |`).join('\n')}\n\nTextures: ${(got.get(name + '.ytd').size / 1024).toFixed(0)} KB in one shared file.\n`);
  fs.rmSync(work, { recursive: true, force: true });
  return { rows, models };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const opt = process.argv.slice(2).filter(a => a.startsWith('--')), [name, out, ...files] = process.argv.slice(2).filter(a => !a.startsWith('--'));
  const front = opt.find(o => o.startsWith('--front='))?.slice(8) ?? '+y';
  if (!files.length || !/^[a-z0-9_]+$/.test(name) || !TURN[front]) { console.error('usage: node game_ready.mjs <resource_name> <out folder> [--front=+y|-y|+z] <model.obj>...'); process.exit(2); }
  for (const r of buildResource(name, out, files, front, opt.find(o => o.startsWith('--obj='))?.slice(6)).rows) console.log(`${r.name}: ${r.before} -> ${r.tris.join(' / ')} tris, shown to ${r.dist.join(' / ')} m, ${r.kb.toFixed(0)} KB`);
}
