import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { importData } from '../app/importers.ts';
import { writeXlsx } from '../app/exporters.ts';
import { suggestSets, withCaseNames } from '../core/analysis.ts';

test('SPSS files, plain and compressed', () => {
  const [a, b] = ['sample.sav', 'sample.zsav'].map((f) => importData(f, readFileSync(new URL(`./fixtures/${f}`, import.meta.url))).data);
  assert.ok(a.columns.length > 1 && a.columns[0].values.length > 1);
  assert.deepEqual(a.columns.map((c) => c.values), b.columns.map((c) => c.values));
});
test('Excel and CSV, with case names, blanks and Chinese headings', () => {
  const rows = [['企业', '信任1', '信任2', '规模', '2020年营收'], ['甲', 5, 6, 120, 3.5], ['乙', null, 4, 80, 2.25], ['丙', 3, 2, 60, 1]];
  const csv = Buffer.from(rows.map((r) => r.map((v) => v ?? '').join(',')).join('\n'));
  for (const d of [importData('a.xlsx', writeXlsx([{ name: 'x', rows }])).data, importData('a.csv', csv).data].map((x) => withCaseNames(x))) {
    assert.equal(d.caseColumn, '企业');
    assert.deepEqual(d.columns[1].values, [5, null, 3]); assert.deepEqual(d.columns[4].values, [3.5, 2.25, 1]);
    assert.deepEqual(suggestSets(d), [{ name: '信任', from: ['信任1', '信任2'] }, { name: '规模', from: ['规模'] }, { name: '2020年营收', from: ['2020年营收'] }]);
  }
});
