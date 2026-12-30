// End-to-end: an MCP client works on a project over stdio, as Claude would.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { Store } from '../app/store.ts';
import { seeded } from '../core/nca.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
let dir: string;
let client: Client;
let store: Store;

before(async () => {
  dir = mkdtempSync(join(tmpdir(), 'setsmith-mcp-'));
  store = new Store(join(dir, 'data'));
  client = new Client({ name: 'test', version: '1.0.0' });
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [join(ROOT, 'mcp', 'main.ts')],
      env: { ...process.env, SETSMITH_DATA_DIR: join(dir, 'data'), SETSMITH_EXPORT_DIR: join(dir, 'exports') } as Record<string, string>,
      stderr: 'pipe',
    }),
  );
});
after(async () => {
  await client.close();
  rmSync(dir, { recursive: true, force: true });
});

async function call(name: string, args: Record<string, unknown>) {
  const r: any = await client.callTool({ name, arguments: args });
  const text = r.content?.find((c: any) => c.type === 'text')?.text ?? '';
  let data: any = text;
  try {
    data = JSON.parse(text);
  } catch {
    /* plain text */
  }
  return { isError: !!r.isError, data, text };
}

/** Answers of 160 people: trust and support raise loyalty, price does so without them. T3 is worded the other way round, one answer is −99. */
function survey(): string {
  const r = seeded(11), n = () => r() + r() + r() - 1.5, seven = (v: number) => Math.min(7, Math.max(1, Math.round(4 + v * 2.2)));
  const rows = Array.from({ length: 160 }, (_, i) => {
    const [t, s, p] = [n(), n(), n()], l = Math.max(Math.min(t, s), p) + 0.15 * n();
    return [i + 1, seven(t + 0.3 * n()), seven(t + 0.3 * n()), 8 - seven(t + 0.3 * n()), seven(s + 0.3 * n()), seven(s + 0.3 * n()), i === 4 ? -99 : seven(p), seven(l + 0.3 * n()), seven(l + 0.3 * n())];
  });
  return ['ID,T1,T2,T3,S1,S2,Price,L1,L2', ...rows.map((x) => x.join(','))].join('\n');
}

test('tools are listed with descriptions', async () => {
  const { tools } = await client.listTools();
  assert.equal(tools.length, 16);
  for (const t of tools) assert.ok((t.description ?? '').length > 30, t.name);
  assert.match(client.getInstructions() ?? '', /fsQCA/);
});

test('an assistant takes a questionnaire from the file to the report', async () => {
  const file = join(dir, 'survey.csv');
  writeFileSync(file, survey());
  await call('create_project', { name: 'Loyalty' });
  let r = await call('import_data', { project: 'loyalty', path: file });
  assert.match(r.data.warning, /-99 in Price/);
  r = await call('import_data', { project: 'Loyalty', path: file, missing_codes: [-99] });
  assert.equal(r.data.cases, 160); assert.equal(r.data.warning, undefined);
  assert.deepEqual(r.data.suggested_sets.map((x: any) => x.name), ['T', 'S', 'Price', 'L']);
  r = await call('describe_data', { project: 'Loyalty', columns: ['price'] });
  assert.equal(r.data[0].missing, 1);
  // Three sets at once, one wrong column: nothing is saved, and the answer helps
  r = await call('set_sets', { project: 'Loyalty', sets: [{ name: 'Trust', columns: ['T1', 'T9'] }] });
  assert.ok(r.isError); assert.match(r.text, /No column “T9”/);
  r = await call('set_sets', { project: 'Loyalty', sets: [{ name: 'Trust', columns: ['T1', 'T2', 'T3'] }] });
  const without = r.data[0].cronbach_alpha;
  assert.match(r.data[0].warning, /^T3 runs against/);
  r = await call('set_sets', { project: 'Loyalty', sets: [{ name: 'Trust', reversed_items: ['T3'], scale: { low: 1, high: 7 } }, { name: 'Support', columns: ['S1', 'S2'] }, { name: 'Fair price', columns: ['Price'], method: 'direct', anchors: { fully_in: 6, crossover: 4, fully_out: 2 }, reason: 'words of the scale' }, { name: 'Loyal', columns: ['L1', 'L2'] }] });
  assert.ok(!r.isError, r.text);
  assert.equal(r.data[0].warning, undefined);
  assert.ok(without < 0.2 && r.data[0].cronbach_alpha > 0.8, `${without} ${r.data[0].cronbach_alpha}`);
  r = await call('set_analysis', { project: 'Loyalty', name: 'Main', outcome: 'Loyal', conditions: ['Trust', 'Support', 'fair price'], expect: { Trust: 'present', Support: 'present', 'Fair price': 'present' }, frequency_threshold: 3, pri_threshold: 0.6 });
  assert.ok(!r.isError, r.text);
  r = await call('necessity', { project: 'Loyalty' });
  assert.equal(r.data.cases, 159); assert.equal(r.data.conditions.length, 6);
  r = await call('nca', { project: 'Loyalty', permutations: 500 });
  assert.equal(r.data.results.length, 3);
  r = await call('truth_table', { project: 'Loyalty' });
  assert.equal(r.data.rows.reduce((a: number, x: any) => a + x.cases, 0), 159);
  r = await call('configurations', { project: 'Loyalty' });
  // The pattern the answers were made from is found again
  assert.deepEqual(r.data.solution.formula.split(' + ').sort(), ['Fair price', 'Trust * Support'].sort(), r.text);
  r = await call('robustness', { project: 'Loyalty' });
  assert.ok(r.data.runs.length >= 6);
  r = await call('report', { project: 'Loyalty', language: 'zh', tables: true });
  assert.match(r.text, /fsQCA/); assert.match(r.text, /words of the scale/); assert.doesNotMatch(r.text, /NaN|undefined/);
  r = await call('export', { project: 'Loyalty', kind: 'docx' });
  assert.ok(existsSync(r.data.saved));
  // The raw answers are never given away
  assert.equal(store.read(store.list()[0].id).analyses[0].createdBy, 'AI');
});
test('mistakes are answered with words that help', async () => {
  let r = await call('set_analysis', { project: 'Loyalty', name: 'B', outcome: 'Loyal', conditions: ['Trust', 'Loyal'] });
  assert.match(r.text, /cannot be one of the conditions/);
  r = await call('set_analysis', { project: 'Loyalty', name: 'Main', rows: { 99: 1 } });
  assert.match(r.text, /rows 1 to 8/);
  r = await call('set_sets', { project: 'Loyalty', sets: [{ name: 'Fair price', anchors: { fully_in: 4, crossover: 5, fully_out: 2 } }] });
  assert.match(r.text, /rise or fall/);
  r = await call('set_analysis', { project: 'Loyalty', name: 'Main', consistancy: 0.9 });
  assert.ok(r.isError);
  r = await call('truth_table', { project: 'Nope' });
  assert.match(r.text, /No project/);
  r = await call('remove_sets', { project: 'Loyalty', names: ['Support'] });
  assert.deepEqual(r.data.changed_analyses, ['Main']);
  r = await call('configurations', { project: 'Loyalty' });
  assert.ok(!r.isError, r.text);
});
