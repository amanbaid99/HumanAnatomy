// Which side of the body is each muscle best seen from?
//
// Projects the atlas from the two angles the app frames a muscle at (front and
// back, swung toward the muscle's own side) and counts how much of each muscle
// is left uncovered by other muscles and by bone. Needs no browser.
//
//   node tools/muscle-sides.mjs            table of every muscle
//   node tools/muscle-sides.mjs --check    fail if the app picks a clearly worse side
import fs from 'node:fs';
import zlib from 'node:zlib';
import { MUSCLES } from '../src/anatomy/muscles.js';
import { seenFrom } from '../src/anatomy/sides.js';

const dir = new URL('../assets/anatomy/', import.meta.url);
const manifest = JSON.parse(fs.readFileSync(new URL('atlas.json', dir)));
const packed = zlib.gunzipSync(fs.readFileSync(new URL('atlas.bin.gz', dir)));
const binary = packed.buffer.slice(packed.byteOffset, packed.byteOffset + packed.length);
const parts = manifest.filter((e) => e.kind === 'muscle' || e.kind === 'bone').map((e) => ({
  name: e.kind === 'muscle' ? e.name : null,
  p: new Float32Array(binary, e.positionOffset, e.vertexCount * 3),
  idx: new Uint32Array(binary, e.indexOffset, e.indexCount),
}));

const CELL = 0.004;
const W = 400, H = 520;
/** Uncovered cells per part, looking from `theta` (0 is square from the front). */
function uncovered(theta) {
  const depth = new Float32Array(W * H).fill(-Infinity);
  const owner = new Int32Array(W * H).fill(-1);
  const s = Math.sin(theta), c = Math.cos(theta);
  parts.forEach(({ p, idx }, part) => {
    const put = (x, y, z) => {
      const u = Math.round((x * c - z * s) / CELL) + W / 2, v = Math.round(y / CELL) + 20;
      if (u < 0 || v < 0 || u >= W || v >= H) return;
      const d = x * s + z * c, k = v * W + u;
      if (d > depth[k]) { depth[k] = d; owner[k] = part; }
    };
    for (let i = 0; i < idx.length; i += 3) {
      const a = idx[i] * 3, b = idx[i + 1] * 3, q = idx[i + 2] * 3;
      const span = Math.max(...[0, 1, 2].map((n) => Math.max(Math.abs(p[a + n] - p[b + n]), Math.abs(p[a + n] - p[q + n]), Math.abs(p[b + n] - p[q + n]))));
      const steps = Math.min(24, Math.ceil(span / CELL));
      for (let m = 0; m <= steps; m++) for (let n = 0; n <= steps - m; n++) {
        const f = steps ? m / steps : 0, g = steps ? n / steps : 0, h = 1 - f - g;
        put(p[a] * h + p[b] * f + p[q] * g, p[a + 1] * h + p[b + 1] * f + p[q + 1] * g, p[a + 2] * h + p[b + 2] * f + p[q + 2] * g);
      }
    }
  });
  const counts = new Array(parts.length).fill(0);
  for (const part of owner) if (part >= 0) counts[part]++;
  return counts;
}

const FRONT = 0.85, BACK = Math.PI - 0.85 * 0.6;
const view = { front: { 1: uncovered(FRONT), '-1': uncovered(-FRONT) }, back: { 1: uncovered(BACK), '-1': uncovered(-BACK) } };
const rows = [];
parts.forEach(({ name, p }, i) => {
  if (!name || name.endsWith('.left')) return;
  const id = name.replace(/\.right$/, '');
  if (!MUSCLES.some((m) => m.id === id)) return;
  const lo = [Infinity, Infinity, Infinity], hi = lo.map((v) => -v);
  for (let k = 0; k < p.length; k++) { lo[k % 3] = Math.min(lo[k % 3], p[k]); hi[k % 3] = Math.max(hi[k % 3], p[k]); }
  const side = lo[0] + hi[0] >= 0 ? 1 : -1, z = (lo[2] + hi[2]) / 2;
  rows.push({ id, front: view.front[side][i], back: view.back[side][i], byCentre: z >= 0 ? 'front' : 'back', app: seenFrom(id, z) });
});

if (process.argv.includes('--check')) {
  // Deep muscles can be hidden from both sides; only a clear difference counts.
  // These two show a sliver from the front, but belong to the back of the neck
  // and thigh, which is where they are looked for.
  const deliberate = ['levator-scapulae', 'biceps-femoris-short'];
  const wrong = rows.filter((r) => !deliberate.includes(r.id) && r[r.app] * 2 < r[r.app === 'front' ? 'back' : 'front'] && Math.max(r.front, r.back) > 25);
  wrong.forEach((r) => console.log(`  FAIL  ${r.id} opens from the ${r.app}: ${r.front} cells uncovered in front, ${r.back} behind`));
  console.log(`${rows.length - wrong.length} of ${rows.length} muscles open from a side that shows them`);
  // The source model names the top and bottom of the trapezius the wrong way
  // round; the export swaps them back. The upper fibres reach the skull.
  const top = (id) => Math.max(...parts.filter((x) => x.name === `${id}.right`).flatMap(({ p }) => [...p].filter((_, k) => k % 3 === 1)));
  const trapezius = top('trapezius-upper') > 1.55 && top('trapezius-lower') < 1.5;
  console.log(`  ${trapezius ? 'PASS' : 'FAIL'}  the upper trapezius is the part that reaches the skull`);
  process.exitCode = wrong.length || !trapezius ? 1 : 0;
} else {
  rows.forEach((r) => {
    const better = r.front > r.back * 1.3 ? 'front' : r.back > r.front * 1.3 ? 'back' : 'either';
    console.log(`${r.id.padEnd(32)} front ${String(r.front).padStart(5)}  back ${String(r.back).padStart(5)}  better ${better.padEnd(6)} centre ${r.byCentre.padEnd(5)} app ${r.app}${better !== 'either' && better !== r.app ? '  <--' : ''}`);
  });
}
