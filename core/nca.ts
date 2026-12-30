// Necessary condition analysis (Dul 2016): how much of a condition is needed for how much of the outcome.
// Compared with the R package NCA in tests/nca.test.ts.

export interface Scope { x0: number; x1: number; y0: number; y1: number }
export interface Ceiling {
  /** 0 to 1; 0.1 and more counts as a medium effect */
  effect: number;
  slope: number | null;
  intercept: number | null;
  /** Share of the cases on or below the line */
  accuracy: number;
}
export interface Nca { scope: Scope; /** Corners of the step line, from left to right */ peers: [number, number][]; ce: Ceiling; cr: Ceiling }

const range = (v: number[]) => { let a = Infinity, b = -Infinity; for (const x of v) { if (x < a) a = x; if (x > b) b = x; } return [a, b]; };
export function empirical(x: number[], y: number[]): Scope { const [x0, x1] = range(x), [y0, y1] = range(y); return { x0, x1, y0, y1 }; }

/** Highest cases seen so far, going from low to high x */
export function peersOf(x: number[], y: number[]): [number, number][] {
  const o = x.map((_, i) => i).sort((a, b) => x[a] - x[b] || y[b] - y[a]), out: [number, number][] = [];
  let top = -Infinity;
  for (const i of o) if (y[i] > top) (top = y[i]), out.push([x[i], y[i]]);
  return out;
}
/** Area above a straight line within the scope */
function above(a: number, b: number, s: Scope): number {
  const f = (x: number) => Math.min(s.y1, Math.max(s.y0, a + b * x)), cut = [s.x0, s.x1];
  if (b !== 0) for (const y of [s.y0, s.y1]) { const x = (y - a) / b; if (x > s.x0 && x < s.x1) cut.push(x); }
  cut.sort((p, q) => p - q);
  let area = 0;
  for (let i = 1; i < cut.length; i++) area += (cut[i] - cut[i - 1]) * (s.y1 - (f(cut[i]) + f(cut[i - 1])) / 2);
  return area;
}
export function nca(x: number[], y: number[], scope?: Scope): Nca {
  const s = scope ?? empirical(x, y), size = (s.x1 - s.x0) * (s.y1 - s.y0), peers = peersOf(x, y);
  let zone = 0, at = s.x0, level = s.y0;
  for (const [px, py] of peers) (zone += (px - at) * (s.y1 - level)), (at = px), (level = py);
  zone += (s.x1 - at) * (s.y1 - level);
  const ce: Ceiling = { effect: size > 0 ? zone / size : 0, slope: null, intercept: null, accuracy: 1 };
  let cr: Ceiling = { effect: 0, slope: null, intercept: null, accuracy: 1 };
  if (peers.length > 1 && size > 0) {
    // Several cases on the same corner count as often as they occur
    const corner = new Set(peers.map((p) => p.join())), l = x.map((v, i) => [v, y[i]]).filter((p) => corner.has(p.join()));
    const n = l.length, mx = l.reduce((t, p) => t + p[0], 0) / n, my = l.reduce((t, p) => t + p[1], 0) / n;
    const slope = l.reduce((t, p) => t + (p[0] - mx) * (p[1] - my), 0) / l.reduce((t, p) => t + (p[0] - mx) ** 2, 0), intercept = my - slope * mx;
    cr = { effect: above(intercept, slope, s) / size, slope, intercept, accuracy: x.filter((v, i) => y[i] <= intercept + slope * v + 1e-9).length / x.length };
  }
  return { scope: s, peers, ce, cr };
}
/** The least x at which y is possible; null: not necessary at this level. NaN: not reached by any case */
export function needed(r: Nca, line: 'ce' | 'cr', y: number): number | null {
  if (line === 'ce') { const p = r.peers.find((q) => q[1] >= y - 1e-12); return !p ? NaN : p[0] <= r.scope.x0 ? null : p[0]; }
  if (r.cr.slope === null || r.cr.slope <= 0) return null;
  const x = (y - r.cr.intercept!) / r.cr.slope;
  return x <= r.scope.x0 ? null : x > r.scope.x1 ? NaN : x;
}
export const size = (d: number): 'none' | 'small' | 'medium' | 'large' | 'very large' => (d <= 0 ? 'none' : d < 0.1 ? 'small' : d < 0.3 ? 'medium' : d < 0.5 ? 'large' : 'very large');

/** Share of random pairings with an effect at least as large. `random` gives numbers from 0 to 1. */
export function chance(x: number[], y: number[], times: number, random: () => number, scope?: Scope): { ce: number; cr: number } {
  const s = scope ?? empirical(x, y), is = nca(x, y, s), n = x.length, full = (s.x1 - s.x0) * (s.y1 - s.y0), z = y.slice();
  if (!(full > 0) || !times) return { ce: 1, cr: 1 };
  // x stays in order, only y is dealt anew
  const order = x.map((_, i) => i).sort((a, b) => x[a] - x[b]), sx = order.map((i) => x[i]);
  let ce = 0, cr = 0;
  for (let t = 0; t < times; t++) {
    for (let i = n - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)), q = z[i]; z[i] = z[j]; z[j] = q; }
    let top = -Infinity, at = s.x0, level = s.y0, zone = 0, w = 0, mx = 0, my = 0, xx = 0, xy = 0, corners = 0;
    for (let i = 0; i < n; ) {
      let j = i, best = -Infinity, many = 0;
      for (; j < n && sx[j] === sx[i]; j++) if (z[j] > best) (best = z[j]), (many = 1); else if (z[j] === best) many++;
      if (best > top) {
        top = best; zone += (sx[i] - at) * (s.y1 - level); at = sx[i]; level = best; corners++;
        w += many; const dx = sx[i] - mx, dy = best - my; mx += (dx * many) / w; my += (dy * many) / w; xx += many * dx * (sx[i] - mx); xy += many * dx * (best - my);
      }
      i = j;
    }
    zone += (s.x1 - at) * (s.y1 - level);
    if (zone / full >= is.ce.effect - 1e-12) ce++;
    if ((corners > 1 ? above(my - (xy / xx) * mx, xy / xx, s) / full : 0) >= is.cr.effect - 1e-12) cr++;
  }
  return { ce: ce / times, cr: cr / times };
}
/** Same numbers every time for the same seed (mulberry32) */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
