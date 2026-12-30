// Every number against the R package QCA. The reference is made by tests/fixtures/make_reference.R.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { calibrate, necessity, not, solve, sufficiency, truthTable, write, type Expect, type Model, type Term } from '../core/qca.ts';

const ref = JSON.parse(readFileSync(new URL('./fixtures/reference.json', import.meta.url), 'utf8'));
const near = (a: number, b: number | null, what: string) => { if (b === null || b === undefined) return; assert.ok(Math.abs(a - b) <= 1e-7 * Math.max(1, Math.abs(b)), `${what}: ${a} instead of ${b}`); };
const list = <T>(x: T | T[]): T[] => (Array.isArray(x) ? x : x === null || x === undefined ? [] : [x]);
/** R writes the conditions of a term in the order of the data, but the terms in any order */
const key = (l: string[]) => [...l].sort().join(' + ');
const problem = (r: any) => {
  const s = ref.sets[r.set], names = Object.keys(s).filter((k) => k !== 'case' && k !== r.outcome), data = names.map((n) => s[n] as number[]), y = r.negated ? not(s[r.outcome]) : (s[r.outcome] as number[]);
  return { names, data, y, expect: list<string>(r.dir).map((d): Expect => (d === '1' ? 'present' : d === '0' ? 'absent' : 'any')) };
};

test('calibration', () => {
  for (const c of ref.calibrate) c.x.forEach((x: number, i: number) => near(calibrate(x, { out: c.t[0], cross: c.t[1], full: c.t[2] }), c.y[i], `${x} ${c.t}`));
  ref.LR.DEV.forEach((x: number, i: number) => near(calibrate(x, { out: 400, cross: 550, full: 900 }), ref.LF_DEV[i], 'DEV'));
});

test('necessity and sufficiency of single conditions', () => {
  for (const r of ref.runs) {
    const { names, data, y } = problem(r);
    r.nec.terms.forEach((t: string, i: number) => {
      const c = data[names.indexOf(t.replace('~', ''))], x = t[0] === '~' ? not(c) : c, n = necessity(x, y), s = sufficiency(x, y);
      near(n.consistency, r.nec.inclN[i], `${r.set} ${t} inclN`); near(n.ron, r.nec.RoN[i], `${r.set} ${t} RoN`); near(n.coverage, r.nec.covN[i], `${r.set} ${t} covN`);
      near(s.consistency, r.nec.inclS[i], `${r.set} ${t} inclS`); near(s.pri, r.nec.PRI[i], `${r.set} ${t} PRI`); near(s.coverage, r.nec.covS[i], `${r.set} ${t} covS`);
    });
  }
});

test('truth tables', () => {
  for (const r of ref.runs) {
    const { data, y } = problem(r), t = truthTable(data, y, { frequency: r.n, consistency: r.incl, pri: r.pri });
    const mine = new Map(t.rows.map((x) => [x.id, x]));
    list<number>(r.tt.row).forEach((id, i) => {
      const x = mine.get(id)!, o = list<string>(r.tt.OUT)[i];
      assert.ok(x, `${r.set} row ${id}`);
      assert.equal(x.out === null ? '?' : String(x.out), o, `${r.set} row ${id} (${x.consistency}, ${x.pri})`);
      assert.equal(x.cases.length, list(r.tt.n)[i]);
      near(x.consistency, list<number>(r.tt.incl)[i], `${r.set} row ${id} consistency`); near(x.pri, list<number>(r.tt.PRI)[i], `${r.set} row ${id} PRI`);
    });
    assert.ok(t.rows.every((x) => x.out === null || list<number>(r.tt.row).includes(x.id)), r.set);
  }
});

function same(models: Model[], theirs: any[], names: string[], what: string) {
  const my = new Map(models.map((m) => [key(m.parts.map((p) => write(p.term, names))), m]));
  assert.deepEqual([...my.keys()].sort(), [...new Set(theirs.map((t) => key(list(t.solution))))].sort(), what);
  for (const t of theirs) {
    const m = my.get(key(list(t.solution)))!;
    list<string>(t.ic.terms).forEach((n, i) => {
      const p = m.parts.find((q) => write(q.term, names) === n);
      if (!p) return;
      near(p.consistency, list<number>(t.ic.inclS)[i], `${what} ${n} consistency`); near(p.pri, list<number>(t.ic.PRI)[i], `${what} ${n} PRI`); near(p.coverage, list<number>(t.ic.covS)[i], `${what} ${n} coverage`);
      if (theirs.length === 1 && m.parts.length > 1) near(p.unique, list<number>(t.ic.covU)[i], `${what} ${n} unique`);
    });
    if (theirs.length === 1) { near(m.all.consistency, t.ic.sol[0], `${what} whole`); near(m.all.pri, t.ic.sol[1], `${what} whole PRI`); near(m.all.coverage, t.ic.sol[2], `${what} whole coverage`); }
  }
}

for (const kind of ['complex', 'parsimonious', 'intermediate'] as const)
  test(`the ${kind} solution`, () => {
    let n = 0;
    for (const [q, r] of ref.runs.entries()) {
      const { names, data, y, expect } = problem(r), s = solve(truthTable(data, y, { frequency: r.n, consistency: r.incl, pri: r.pri }), data, y, expect), what = `${q} ${r.set} ${kind}`;
      if (!r.complex) { assert.ok(!s || s.complex.models[0].parts[0].term.every((v: Term[number]) => v === null), what); continue; }
      assert.ok(s, what);
      const theirs = kind === 'intermediate' ? (r.intermediate ? Object.values<any>(r.intermediate).flatMap((x) => x.models) : null) : r[kind];
      if (!theirs) continue;
      same(s[kind].models, theirs, names, what);
      n++;
    }
    assert.ok(n > 70, String(n));
  });
