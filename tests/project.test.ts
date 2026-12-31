import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { applyChange, emptyProject, parseProject, type Project } from '../core/model.ts';
import { exampleProject } from '../core/example.ts';
import { memberships, robustness, run } from '../core/analysis.ts';
import { calibrationTable, configTable, necessityTable, reportText, robustTable, rScript, solutionsTable, truthTableOf } from '../core/report.ts';
import { write } from '../core/qca.ts';
import { seeded } from '../core/nca.ts';
const ref = JSON.parse(readFileSync(new URL('./fixtures/reference.json', import.meta.url), 'utf8'));

test('the example gives the published sets and the published solution', () => {
  const p = parseProject(exampleProject('en')), lf = ref.sets.LF;
  for (const s of p.sets) memberships(p.data!, s).values.forEach((v, i) => assert.ok(Math.abs(v! - lf[s.id][i]) <= 0.0101, `${s.id} ${i}: ${v} ${lf[s.id][i]}`));
  const r = run(p, p.analyses[0]);
  assert.deepEqual(r.yes.paths.map((x) => write(x.part.term, ['DEV', 'URB', 'LIT', 'IND', 'STB'])).sort(), ['DEV*LIT*~IND*STB', 'DEV*URB*LIT*STB']);
  // Core conditions are those of DEV*~IND + URB*STB
  const byName = Object.fromEntries(r.yes.paths.map((x) => [write(x.part.term, ['D', 'U', 'L', 'I', 'S']), x.core]));
  assert.deepEqual(byName['D*U*L*S'], [false, true, false, false, true]);
  assert.deepEqual(byName['D*L*~I*S'], [true, false, false, true, false]);
});
test('with the anchors of the program fsQCA the published memberships come out to the digit', () => {
  // Rihoux and Ragin (2009) calibrated these with the program and printed two decimals
  const e = exampleProject('en'), p = parseProject({ ...e, options: { ...e.options, odds: 'fsqca' } }), lf = ref.sets.LF, off: string[] = [];
  for (const s of p.sets) memberships(p.data!, s, p.options.odds).values.forEach((v, i) => { if (Math.abs(v! - lf[s.id][i]) > 0.00501) off.push(`${s.id} ${i}: ${v} ${lf[s.id][i]}`); });
  assert.deepEqual(off, []);
  const r = run(p, p.analyses[0]);
  assert.match(reportText(p, r, 'en'), /log odds of 3/); assert.match(rScript(p, r), /idm = 0\.9525741/);
  assert.doesNotMatch(rScript(e, run(e, e.analyses[0])), /idm/);
});
test('tables and text in both languages', () => {
  for (const l of ['en', 'zh'] as const) {
    const p = exampleProject(l), r = run(p, p.analyses[0]), t = [calibrationTable(p, r, l), necessityTable(r, l), truthTableOf(r, r.yes, l), truthTableOf(r, r.no, l), configTable(r, l)!, solutionsTable(r, r.yes, l)!, robustTable(r, r.yes, robustness(p, p.analyses[0], 'yes'), l)];
    for (const x of t) { assert.ok(x.rows.length > 1, x.title); assert.ok(x.rows.every((q) => q.length === x.rows[0].length), x.title); assert.doesNotMatch(JSON.stringify(x), /NaN|undefined|Infinity/); }
    assert.ok(reportText(p, r, l).length > 400);
    assert.doesNotMatch(reportText(p, r, l), /NaN|undefined/);
  }
  const p = exampleProject('zh'), s = rScript(p, run(p, p.analyses[0]));
  assert.match(s, /COND1/); assert.match(s, /thresholds = c\(400, 550, 900\)/);
});
test('the text says the right thing about necessary conditions', () => {
  // Literacy and stability reach 0.9 for the outcome, nothing does for its absence
  const p = exampleProject('en'), t = reportText(p, run(p, p.analyses[0]), 'en');
  assert.match(t, /Literate \(0\.991.*reached 0\.9\. No single condition was necessary for its absence/);
  assert.doesNotMatch(t, /The same held/);
});
test('changes and their undoing', () => {
  const p = parseProject(exampleProject()), a = p.analyses[0];
  // A set that goes takes its place in the analysis with it, and comes back with an undo
  const r = applyChange(p, { set: { sets: p.sets.filter((s) => s.id !== 'LIT') } });
  assert.deepEqual(r.project.analyses[0].conditions, ['DEV', 'URB', 'IND', 'STB']);
  assert.deepEqual(applyChange(r.project, r.inverse).project, p);
  const q = applyChange(p, { upsert: [{ ...a, consistency: 0.7 }], set: { name: 'x' } });
  assert.deepEqual(applyChange(q.project, q.inverse).project, p);
});
test('what cannot be calculated is said in words', () => {
  const p = exampleProject(), a = p.analyses[0], bad = (q: Project, re: RegExp) => assert.throws(() => run(q, q.analyses[0]), (e: any) => re.test(e.message) && !!e.zh);
  bad({ ...p, data: null }, /Import data/);
  bad({ ...p, analyses: [{ ...a, outcome: null }] }, /outcome/);
  bad({ ...p, sets: p.sets.map((s) => (s.id === 'DEV' ? { ...s, anchors: { full: 1, cross: 5, out: 2 } } : s)) }, /rise or fall/);
  bad({ ...p, sets: p.sets.map((s) => (s.id === 'DEV' ? { ...s, how: 'asis' as const } : s)) }, /between 0 and 1/);
  bad({ ...p, sets: p.sets.map((s) => (s.id === 'DEV' ? { ...s, from: ['Country'] } : s)) }, /no numbers/);
  // Nothing reaches the threshold: no solution, no crash
  const r = run({ ...p, analyses: [{ ...a, consistency: 1, pri: 1 }] }, { ...a, consistency: 1, pri: 1 });
  assert.equal(r.yes.model, null); assert.equal(configTable(r, 'en', ['yes']), null);
});
test('rows decided by hand', () => {
  const p = exampleProject(), a = p.analyses[0], without = run(p, a);
  const r = run(p, { ...a, rows: { yes: { 30: 0 }, no: {} } });
  assert.notDeepEqual(r.yes.paths.map((x) => x.part.term), without.yes.paths.map((x) => x.part.term));
  assert.ok(!r.yes.solved!.intermediate.helped.includes(30));
});
test('a noisy survey with seven conditions gets an answer, and quickly', () => {
  const r = seeded(2100), n = 300, p = emptyProject('Survey'), cols = Array.from({ length: 7 }, (_, i) => ({ name: `C${i}`, values: Array.from({ length: n }, () => Math.round(r() * 60) / 10 + 1) }));
  const v = cols.map((c) => c.values), y = v[0].map((_, i) => Math.max(Math.min(v[0][i], v[1][i]), Math.min(v[2][i], v[3][i], 8 - v[4][i])) + 1.8 * (r() - 0.5));
  p.data = { source: 'x', columns: [...cols, { name: 'Y', values: y }], missingCodes: [] };
  p.sets = p.data.columns.map((c) => ({ id: c.name, name: c.name, from: [c.name], how: 'percentile' as const }));
  const a = { ...p.analyses[0], outcome: 'Y', conditions: cols.map((c) => c.name), frequency: 2 }, t = Date.now(), q = run(p, a);
  assert.ok(Date.now() - t < 5000, `${Date.now() - t} ms`);
  assert.ok(q.yes.paths.length > 0);
  assert.equal(new Set(q.yes.paths.map((x) => x.label)).size, q.yes.paths.length);
  // Every row that counts is explained, no row that does not count is touched
  const inside = (term: (0 | 1 | null)[], config: (0 | 1)[]) => term.every((x, i) => x === null || x === config[i]);
  for (const w of q.yes.table.rows) assert.equal(q.yes.paths.some((x) => inside(x.part.term, w.config as (0 | 1)[])), w.out === 1, String(w.id));
});
