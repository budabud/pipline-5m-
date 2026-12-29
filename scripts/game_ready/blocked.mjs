// blocked.mjs - one question, answered fast: is anything in the way of this ray? (Not what, or how far.)
// A tree of boxes over the triangles in flat number arrays, about ten times quicker here than a general nearest-hit search.

/** tri = 9 numbers per triangle. Returns blocked(ox, oy, oz, dx, dy, dz, way). Rays with the same way (0..63) that
 *  start near each other mostly stop at the same triangle, so that one is tried first. */
export function* rayBlocker(tri) {
  const n = tri.length / 9, LEAF = 4, order = new Uint32Array(n), mid = new Float64Array(3 * n), low = new Float64Array(3 * n), high = new Float64Array(3 * n);
  for (let i = 0; i < n; i++) { order[i] = i; for (let k = 0; k < 3; k++) { const a = tri[9 * i + k], b = tri[9 * i + 3 + k], c = tri[9 * i + 6 + k]; low[3 * i + k] = Math.min(a, b, c); high[3 * i + k] = Math.max(a, b, c); mid[3 * i + k] = low[3 * i + k] + high[3 * i + k]; } }
  const box = [], kids = [], jobs = [[0, n, -1, 0]]; let done = 0;               // kids: [left, right] or [-1 - first, count]
  while (jobs.length) {
    const [from, to, up, side] = jobs.pop(), id = kids.length / 2, b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity], m = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (let j = from; j < to; j++) { const i = 3 * order[j]; for (let k = 0; k < 3; k++) { if (low[i + k] < b[k]) b[k] = low[i + k]; if (high[i + k] > b[3 + k]) b[3 + k] = high[i + k]; const c = mid[i + k]; if (c < m[k]) m[k] = c; if (c > m[3 + k]) m[3 + k] = c; } }
    box.push(...b); kids.push(0, 0); if (up >= 0) kids[2 * up + side] = id;
    if (to - from <= LEAF) { kids[2 * id] = -1 - from; kids[2 * id + 1] = to - from; continue; }
    const s = [0, 1, 2].map(k => m[3 + k] - m[k]), axis = s[0] >= s[1] && s[0] >= s[2] ? 0 : s[1] >= s[2] ? 1 : 2, cut = (m[axis] + m[3 + axis]) / 2;
    let at = from; for (let j = from; j < to; j++) if (mid[3 * order[j] + axis] < cut) { const t = order[j]; order[j] = order[at]; order[at++] = t; }
    if (at === from || at === to) at = (from + to) >> 1;
    jobs.push([from, at, id, 0], [at, to, id, 1]); if ((done += to - from) > 60000) { done = 0; yield; }
  }
  const B = Float64Array.from(box, (x, i) => i % 6 < 3 ? x - 1e-6 : x + 1e-6), K = Int32Array.from(kids), T = new Float64Array(9 * n), stack = new Int32Array(128);
  for (let j = 0; j < n; j++) { const s = 9 * order[j], d = 9 * j; for (let k = 0; k < 3; k++) { T[d + k] = tri[s + k]; T[d + 3 + k] = tri[s + 3 + k] - tri[s + k]; T[d + 6 + k] = tri[s + 6 + k] - tri[s + k]; } }
  const far = Number.MAX_VALUE, last = new Int32Array(64);
  const hits = (t, ox, oy, oz, dx, dy, dz) => {
    const ax = T[t + 3], ay = T[t + 4], az = T[t + 5], bx = T[t + 6], by = T[t + 7], bz = T[t + 8], px = dy * bz - dz * by, py = dz * bx - dx * bz, pz = dx * by - dy * bx, det = ax * px + ay * py + az * pz; if (det === 0) return false;
    const inv = 1 / det, sx = ox - T[t], sy = oy - T[t + 1], sz = oz - T[t + 2], u = (sx * px + sy * py + sz * pz) * inv; if (u < 0 || u > 1) return false;
    const qx = sy * az - sz * ay, qy = sz * ax - sx * az, qz = sx * ay - sy * ax, v = (dx * qx + dy * qy + dz * qz) * inv; if (v < 0 || u + v > 1) return false;
    return (bx * qx + by * qy + bz * qz) * inv >= 0;
  };
  return (ox, oy, oz, dx, dy, dz, way = 0) => {
    if (!n) return false; if (hits(last[way], ox, oy, oz, dx, dy, dz)) return true;
    const ix = dx ? 1 / dx : far, iy = dy ? 1 / dy : far, iz = dz ? 1 / dz : far; let top = 0; stack[top++] = 0;
    while (top) {
      const id = stack[--top], b = 6 * id; let a = (B[b] - ox) * ix, c = (B[b + 3] - ox) * ix, t0 = a < c ? a : c, t1 = a < c ? c : a;
      a = (B[b + 1] - oy) * iy; c = (B[b + 4] - oy) * iy; if (a > c) { const t = a; a = c; c = t; } if (a > t0) t0 = a; if (c < t1) t1 = c;
      a = (B[b + 2] - oz) * iz; c = (B[b + 5] - oz) * iz; if (a > c) { const t = a; a = c; c = t; } if (a > t0) t0 = a; if (c < t1) t1 = c; if (t1 < 0 || t0 > t1) continue;
      const l = K[2 * id]; if (l >= 0) { stack[top++] = K[2 * id + 1]; stack[top++] = l; continue; }
      for (let j = -1 - l, e = j + K[2 * id + 1]; j < e; j++) if (hits(9 * j, ox, oy, oz, dx, dy, dz)) { last[way] = 9 * j; return true; }
    }
    return false;
  };
}
