// Against the R package NCA (tests/fixtures/nca.json).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chance, nca, needed, seeded } from '../core/nca.ts';
const ref = JSON.parse(readFileSync(new URL('./fixtures/nca.json', import.meta.url), 'utf8'));
const near = (a: number | null, b: number | null, what: string, tol = 1e-7) => { if (b === null) return; assert.ok(a !== null && Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${what}: ${a} instead of ${b}`); };
test('ceiling lines, effects, accuracy and bottlenecks', () => {
  assert.ok(ref.sets.length > 25);
  ref.sets.forEach((s: any, q: number) => {
    const y = s.data.at(-1) as number[], sc = s.scope ? { x0: s.scope[0], x1: s.scope[1], y0: s.scope[2], y1: s.scope[3] } : undefined;
    s.results.forEach((r: any, k: number) => {
      const m = nca(s.data[k], y, sc), what = `set ${q} condition ${k}`;
      near(m.ce.effect, r.ce.effect, `${what} CE`); near(m.cr.effect, r.cr.effect, `${what} CR`); near(m.cr.slope, r.cr.slope, `${what} slope`); near(m.cr.intercept, r.cr.intercept, `${what} intercept`); near(m.cr.accuracy * 100, r.cr.accuracy, `${what} accuracy`);
      for (const l of ['ce', 'cr'] as const) r[l].need.forEach((t: string, i: number) => {
        const v = needed(m, l, m.scope.y0 + ((m.scope.y1 - m.scope.y0) * i) / 10);
        if (t === 'NN') assert.equal(v, null, `${what} ${l} ${i * 10}%`); else if (t === 'NA') assert.ok(Number.isNaN(v), `${what} ${l} ${i * 10}%: ${v}`); else { const d = t.split('.')[1]?.length ?? 0; assert.ok(v !== null && Math.abs(v - Number(t)) <= (i ? 0.51 * 10 ** -d : 0.002), `${what} ${l} ${i * 10}%: ${v} instead of ${t}`); }
      });
    });
  });
});
test('chance: small for a real ceiling, the same with the same seed', () => {
  const s = ref.sets[0], y = s.data[2], a = chance(s.data[0], y, 2000, seeded(1)), b = chance(s.data[0], y, 2000, seeded(1));
  assert.deepEqual(a, b);
  assert.ok(a.ce > 0.05 && a.ce < 0.13, String(a.ce));
  // Without any relation, small values are as rare as they should be
  const r = seeded(5), p = Array.from({ length: 60 }, () => chance(Array.from({ length: 40 }, r), Array.from({ length: 40 }, r), 100, r).ce), low = p.filter((v) => v < 0.2).length;
  assert.ok(low > 3 && low < 23, String(low));
});
test('the fast way of dealing cards gives the same effects as the plain one', () => {
  // One order only: then the share is 0 or 1, and tells whether both ways agree on the effect
  const r = seeded(9);
  for (let q = 0; q < 200; q++) {
    const x = Array.from({ length: 25 }, () => Math.round(r() * 10) / 10).sort((a, b) => a - b), y = Array.from({ length: 25 }, () => Math.round(r() * 10) / 10), z = y.slice(), g = seeded(q);
    for (let i = z.length - 1; i > 0; i--) { const j = Math.floor(g() * (i + 1)); [z[i], z[j]] = [z[j], z[i]]; }
    const a = nca(x, y), b = nca(x, z), c = chance(x, y, 1, seeded(q));
    assert.equal(c.ce, b.ce.effect >= a.ce.effect - 1e-12 ? 1 : 0); assert.equal(c.cr, b.cr.effect >= a.cr.effect - 1e-12 ? 1 : 0);
  }
});
