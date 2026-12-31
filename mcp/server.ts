// Setsmith MCP server: qualitative comparative analysis for AI assistants.
// The assistant sets up and runs the analysis; the user sees the same project and numbers in the app.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { basename, extname, isAbsolute } from 'node:path';
import { APP_VERSION, UserError, analysisSchema, emptyProject, findAnalysis, newId, setSchema, type Analysis, type Project, type SetDef } from '../core/model.ts';
import { againstTheRest, alpha, anchorsOf, firstGuess, memberships, ncaRows, numbers, PERCENT, robustness, run, suggestSets, suspectCodes, withCaseNames, type Run, type Side } from '../core/analysis.ts';
import { bottleneckTable, ncaTable, outcomeName, reportText, type Table } from '../core/report.ts';
import { quantile, write } from '../core/qca.ts';
import { Store } from '../app/store.ts';
import { DATA_EXT, importData } from '../app/importers.ts';
import { allTables, EXPORT_KINDS, makeExport, type ExportKind } from '../app/exporters.ts';
import { saveFile } from '../app/server.ts';

const r3 = (v: number | null | undefined, d = 3) => (v === null || v === undefined || !Number.isFinite(v) ? null : Number(v.toFixed(d)));
const r4 = (v: number) => Number(v.toPrecision(4));

export function createMcpServer(store: Store): McpServer {
  const server = new McpServer(
    { name: 'setsmith', version: APP_VERSION },
    {
      instructions: `Setsmith does fuzzy-set qualitative comparative analysis (fsQCA) like the R package QCA, and necessary condition analysis (NCA): which combinations of conditions lead to an outcome.
Flow: create_project or list_projects → import_data (a .csv, .xlsx or SPSS .sav file the user names) → describe_data → set_sets (calibrate columns into sets) → set_analysis (outcome, conditions, thresholds, expectations) → necessity and nca → truth_table → configurations → robustness → report or export. The user sees the same project and numbers in the Setsmith app.
Sets are named by the user's words; "~A" means the absence of A. Items of a questionnaire scale become one set through their mean.
Good practice: base the anchors on theory or outside standards where possible; percentiles (95/50/5) only when there is none, and say so in "reason". Test necessity before sufficiency (consistency at least 0.9, and RoN not low). Use a consistency threshold of at least 0.8 and look at PRI (below 0.5 a row or path leads as much to the opposite). Take the directional expectations from theory the user agrees with, not from the result. Analyse the absence of the outcome separately; it is not the mirror image. Report the consistency and coverage of every path, whether several solutions fit equally well, and the robustness. Do not tune thresholds until a nice result appears; tell the user when a setting was changed after seeing results. fsQCA shows which combinations go together with an outcome in these cases, it does not prove causes.
Names of cases, summaries and results are returned, never the raw values of the data.`,
    },
  );
  // Unknown arguments are refused, so that a misspelt option is not ignored in silence
  const register = server.registerTool.bind(server) as (name: string, def: any, fn: any) => any;
  server.registerTool = ((name: string, def: any, fn: any) => register(name, { ...def, inputSchema: z.strictObject(def.inputSchema ?? {}) }, fn)) as typeof server.registerTool;
  const wrap = <A,>(fn: (a: A) => unknown) => async (a: A) => {
    try {
      const data = fn(a);
      return { content: [{ type: 'text' as const, text: typeof data === 'string' ? data : JSON.stringify(data, null, 1) }] };
    } catch (e) {
      const text = e instanceof UserError ? e.message : `Unexpected error: ${(e as Error)?.message ?? e}`;
      return { isError: true, content: [{ type: 'text' as const, text }] };
    }
  };

  // ---------- Helpers ----------

  const open = (ref: string): { id: string; p: Project } => {
    if (store.exists(ref)) return { id: ref, p: store.read(ref) };
    const all = store.list(), hit = all.filter((x) => x.name === ref), near = hit.length ? hit : all.filter((x) => x.name.toLowerCase() === ref.trim().toLowerCase());
    if (near.length === 1) return { id: near[0].id, p: store.read(near[0].id) };
    if (near.length > 1) throw new UserError(`Several projects are named “${ref}”. Use the id: ${near.map((x) => x.id).join(', ')}.`);
    throw new UserError(`No project “${ref}”. Projects: ${all.map((x) => `${x.name} (${x.id})`).slice(0, 20).join('; ') || 'none yet; call create_project'}.`);
  };
  const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  /** The name as it is written in the project, or an error that names what is close */
  const pick = (ref: string, list: string[], what: string): string => {
    if (list.includes(ref)) return ref;
    const same = list.filter((x) => plain(x) === plain(ref));
    if (same.length === 1) return same[0];
    const near = list.filter((x) => plain(ref).length > 1 && (plain(x).includes(plain(ref)) || plain(ref).includes(plain(x)))).slice(0, 5);
    throw new UserError(`No ${what} “${ref}”.${near.length ? ` Did you mean ${near.join(', ')}?` : ''} There are: ${list.slice(0, 80).join(', ') || 'none yet'}${list.length > 80 ? ', …' : ''}.`);
  };
  const setByName = (p: Project, ref: string): SetDef => p.sets.find((s) => s.name === pick(ref, p.sets.map((x) => x.name), 'set'))!;
  const needData = (p: Project) => { if (!p.data) throw new UserError('The project has no data yet. Call import_data.'); return p.data; };
  const describeSet = (p: Project, s: SetDef) => {
    const a = p.data ? anchorsOf(p.data, s) : null, m = p.data ? memberships(p.data, s, p.options.odds) : null, v = m?.values.filter((x): x is number => x !== null) ?? [], al = p.data ? alpha(p.data, s) : null, odd = p.data ? againstTheRest(p.data, s) : [];
    return { name: s.name, from: s.from, reversed_items: s.reverse, method: s.how, ...(s.how === 'percentile' ? { percentiles: s.percentiles ?? PERCENT } : {}), anchors: a ? { fully_in: r4(a.full), crossover: r4(a.cross), fully_out: r4(a.out) } : undefined, threshold: s.threshold, reason: s.reason, cronbach_alpha: r3(al, 2) ?? undefined, ...(odd.length ? { warning: `${odd.join(', ')} runs against the other items; if worded the other way round, give it in reversed_items` } : {}), ...(m?.error ? { problem: m.error.en } : { cases: v.length, share_above_half: r3(v.filter((x) => x > 0.5).length / v.length, 2), exactly_half: v.filter((x) => x === 0.5).length || undefined }) };
  };
  const describeAnalysis = (p: Project, a: Analysis) => {
    const n = (id: string | null) => p.sets.find((s) => s.id === id)?.name ?? null;
    return { name: a.name, outcome: n(a.outcome), conditions: a.conditions.map((c) => ({ set: n(c), expected: a.expect[c] ?? 'any' })), frequency_threshold: a.frequency, consistency_threshold: a.consistency, pri_threshold: a.pri, rows_decided_by_hand: Object.keys(a.rows.yes).length + Object.keys(a.rows.no).length ? { outcome: a.rows.yes, absence: a.rows.no } : undefined, notes: a.notes || undefined };
  };
  const notes = (r: Run, s?: Side) => { const l = [...r.notes, ...(s ? r[s].notes : [...r.yes.notes, ...r.no.notes])].map((n) => `${n.level}: ${n.en}`); return l.length ? [...new Set(l)] : undefined; };
  const some = (l: string[]) => (l.length > 40 ? [...l.slice(0, 40), `… and ${l.length - 40} more`] : l);
  const tableText = (t: Table) => `${t.title}\n${t.rows.map((r) => r.join(' | ')).join('\n')}${t.note ? `\n${t.note}` : ''}`;
  const get = (project: string, analysis?: string) => { const { id, p } = open(project), a = findAnalysis(p, analysis); return { id, p, a }; };
  const sideOf = (absence?: boolean): Side => (absence ? 'no' : 'yes');

  const project = z.string().describe('Project name or id');
  const analysis = z.string().optional().describe('Analysis name or id; default: the most recent one');
  const absence = z.boolean().optional().describe('true: explain the absence of the outcome (~outcome); default false');
  const readOnly = { readOnlyHint: true };

  // ---------- Projects and data ----------

  server.registerTool('list_projects', { description: 'Setsmith projects on this computer, newest first.', inputSchema: {}, annotations: readOnly }, wrap(() => store.list().map((x) => ({ id: x.id, name: x.name, cases: x.rows, columns: x.variables, analyses: x.analyses, modified: new Date(x.modified).toISOString() }))));
  server.registerTool('create_project', { description: 'Create an empty project. Then call import_data.', inputSchema: { name: z.string().min(1).max(200), notes: z.string().max(5000).optional() } }, wrap(({ name, notes }: { name: string; notes?: string }) => {
    if (store.list().some((x) => x.name === name)) throw new UserError(`A project named “${name}” already exists. Use it, or choose another name.`);
    return { id: store.create({ ...emptyProject(name), analyses: [], notes: notes ?? '' }), name };
  }));
  server.registerTool('get_project', { description: 'Overview of a project: data, calibrated sets with their anchors, options, and every analysis with its settings.', inputSchema: { project }, annotations: readOnly }, wrap(({ project }: { project: string }) => {
    const { id, p } = open(project);
    return { id, name: p.name, notes: p.notes || undefined, data: p.data ? { source: p.data.source, cases: p.data.columns[0]?.values.length, columns: p.data.columns.map((c) => c.name), case_names: p.data.caseColumn ?? 'row numbers', missing_codes: p.data.missingCodes } : null, sets: p.sets.map((s) => describeSet(p, s)), analyses: p.analyses.map((a) => describeAnalysis(p, a)), options: p.options };
  }));
  server.registerTool('import_data', {
    description: `Import a data file into a project (replaces its data; sets and analyses stay). Give the absolute path of a ${DATA_EXT.map((x) => '.' + x).join(', ')} file: first row = column names, one row per case. Blank cells, NA and "." count as missing; numbers such as -99 must be given in missing_codes.`,
    inputSchema: { project, path: z.string().describe('Absolute path of the file'), missing_codes: z.array(z.number()).max(20).optional().describe('Numbers that mean missing, e.g. [-99, 999]'), case_column: z.string().optional().describe('Column with the names of the cases (firms, countries …)') },
  }, wrap(({ project, path, missing_codes, case_column }: { project: string; path: string; missing_codes?: number[]; case_column?: string }) => {
    const { id, p } = open(project), ext = extname(path).slice(1).toLowerCase();
    if (!isAbsolute(path)) throw new UserError('Give the absolute path of the file, e.g. /Users/me/data.csv or C:\\Users\\me\\data.csv.');
    if (!DATA_EXT.includes(ext)) throw new UserError(`Setsmith reads ${DATA_EXT.map((x) => '.' + x).join(', ')} files, not .${ext}.`);
    if (!existsSync(path) || !statSync(path).isFile()) throw new UserError(`No file at ${path}.`);
    const r = importData(basename(path), readFileSync(path)), names = r.data.columns.map((c) => c.name);
    const data = { ...withCaseNames(r.data, p.data), missingCodes: missing_codes ?? [], ...(case_column ? { caseColumn: pick(case_column, names, 'column') } : {}) };
    store.change(id, { set: { data } });
    const codes = suspectCodes(data), broken = p.sets.filter((s) => s.from.some((f) => !names.includes(f))).map((s) => s.name), text = r.data.columns.filter((c) => c.values.some((v) => typeof v === 'string')).map((c) => c.name);
    return { cases: r.rows, columns: names, case_names: data.caseColumn ?? 'row numbers', text_columns: text.length ? text : undefined, suggested_sets: suggestSets(data).slice(0, 60), warning: codes.length ? `Probably codes for missing values: ${codes.map((s) => `${s.code} in ${s.columns.map((c) => `${c.name} (${c.count} rows)`).join(', ')}`).join('; ')}. If so, call import_data again with missing_codes: [${codes.map((s) => s.code).join(', ')}].` : undefined, sets_with_unknown_columns: broken.length ? broken : undefined };
  }));
  server.registerTool('describe_data', { description: 'Summary of the columns with numbers: n, missing, mean, SD, minimum, maximum and the 5th, 10th, 50th, 90th and 95th percentiles, to choose anchors for the calibration. The values of single cases are not returned.', inputSchema: { project, columns: z.array(z.string()).max(200).optional().describe('Default: all') }, annotations: readOnly }, wrap(({ project, columns }: { project: string; columns?: string[] }) => {
    const d = needData(open(project).p), all = d.columns.map((c) => c.name), want = columns ? columns.map((c) => pick(c, all, 'column')) : all;
    return want.map((name) => {
      const v = numbers(d, { from: [name] }).filter((x): x is number => x !== null).sort((a, b) => a - b), n = v.length;
      if (!n) return { column: name, text: true, different_values: new Set(d.columns.find((c) => c.name === name)!.values).size };
      const mean = v.reduce((a, b) => a + b, 0) / n;
      return { column: name, n, missing: d.columns[0].values.length - n, mean: r4(mean), sd: r4(Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, n - 1))), min: v[0], max: v[n - 1], percentiles: Object.fromEntries([5, 10, 50, 90, 95].map((q) => [q, r4(quantile(v, q / 100))])) };
    });
  }));

  // ---------- Calibration ----------

  const anchor3 = (what: string) => z.object({ fully_in: z.number(), crossover: z.number(), fully_out: z.number() }).strict().optional().describe(what);
  server.registerTool('set_sets', {
    description: 'Create or change calibrated sets. Each set comes from one column, or from several items of a scale through their mean. A set with an existing name is changed: only what is given. Method: "direct" with anchors in the units of the data (fully_in > crossover > fully_out, or falling for a condition such as “few changes”), "percentile" (default 95/50/5), "crisp" with a threshold (1 from that value on), or "asis" if the column already holds memberships from 0 to 1.',
    inputSchema: { project, same_numbers_as: z.enum(['r', 'fsqca']).optional().describe('How the outer anchors are placed: like the R package QCA (memberships of exactly 0.95 and 0.05, default) or like the program fsQCA (log odds of 3 and −3). For all sets of the project'), sets: z.array(z.object({
      name: z.string().min(1).max(100).describe('Short name in the words of the study, e.g. "High trust"'),
      columns: z.array(z.string()).min(1).max(100).optional().describe('Needed for a new set'),
      reversed_items: z.array(z.string()).optional().describe('Items worded the other way round; needs scale'),
      scale: z.object({ low: z.number(), high: z.number() }).strict().optional().describe('Ends of the answer scale, e.g. 1 and 7'),
      method: z.enum(['direct', 'percentile', 'crisp', 'asis']).optional(),
      anchors: anchor3('For method direct'), percentiles: anchor3('For method percentile, e.g. 95, 50, 5'), threshold: z.number().optional().describe('For method crisp'),
      rename_to: z.string().min(1).max(100).optional(), reason: z.string().max(5000).optional().describe('What the anchors are based on; shown in the report'),
    }).strict()).min(1).max(100) },
  }, wrap(({ project, sets, same_numbers_as }: { project: string; sets: any[]; same_numbers_as?: 'r' | 'fsqca' }) => {
    const { id, p } = open(project), d = needData(p), all = d.columns.map((c) => c.name), next = [...p.sets], done: string[] = [];
    for (const q of sets) {
      const i = next.findIndex((s) => s.name === q.name), old = i >= 0 ? next[i] : undefined;
      if (!old && !q.columns) throw new UserError(`“${q.name}” is new: give its columns. Existing sets: ${next.map((s) => s.name).join(', ') || 'none'}.`);
      const from: string[] = q.columns ? q.columns.map((c: string) => pick(c, all, 'column')) : old!.from, reverse: string[] | undefined = q.reversed_items ? q.reversed_items.map((c: string) => pick(c, from, 'item of this set')) : old?.reverse?.filter((x) => from.includes(x)), scale = q.scale ?? old?.scale;
      if (reverse?.length && !scale) throw new UserError(`${q.name}: give scale (low, high) for the reversed items.`);
      const how = q.method ?? (q.anchors ? 'direct' : q.percentiles ? 'percentile' : q.threshold !== undefined ? 'crisp' : (old?.how ?? firstGuess(d, from).how)), three = (a: any) => (a ? { full: a.fully_in, cross: a.crossover, out: a.fully_out } : undefined);
      const s = setSchema.parse({ id: old?.id ?? newId(), name: q.rename_to ?? q.name, from, reverse: reverse?.length ? reverse : undefined, scale: reverse?.length ? scale : undefined, how, anchors: three(q.anchors) ?? old?.anchors, percentiles: three(q.percentiles) ?? old?.percentiles ?? (how === 'percentile' ? PERCENT : undefined), threshold: q.threshold ?? old?.threshold, reason: q.reason ?? old?.reason });
      const m = memberships(d, s);
      if (m.error) throw new UserError(m.error.en);
      if (next.some((x, j) => j !== i && x.name === s.name)) throw new UserError(`Another set is already named “${s.name}”.`);
      if (i >= 0) next[i] = s; else next.push(s);
      done.push(s.name);
    }
    const r = store.change(id, { set: { sets: next, ...(same_numbers_as ? { options: { ...p.options, odds: same_numbers_as } } : {}) } }).project;
    return r.sets.filter((s) => done.includes(s.name)).map((s) => describeSet(r, s));
  }));
  server.registerTool('remove_sets', { description: 'Remove calibrated sets. They also leave every analysis that uses them; the data columns stay.', inputSchema: { project, names: z.array(z.string()).min(1) }, annotations: { destructiveHint: true } }, wrap(({ project, names }: { project: string; names: string[] }) => {
    const { id, p } = open(project), gone = new Set(names.map((n) => setByName(p, n).id));
    const used = p.analyses.filter((a) => gone.has(a.outcome ?? '') || a.conditions.some((c) => gone.has(c))).map((a) => a.name);
    store.change(id, { set: { sets: p.sets.filter((s) => !gone.has(s.id)) } });
    return { removed: gone.size, changed_analyses: used.length ? used : undefined };
  }));

  // ---------- Analysis ----------

  server.registerTool('set_analysis', {
    description: 'Create or change an analysis: outcome, conditions (4 to 7 are usual, at most 12), what theory expects of each condition, and thresholds. With the name of an existing analysis only what is given is changed. Returns the settings; then call necessity, truth_table and configurations.',
    inputSchema: { project, name: z.string().min(1).max(200).describe('Name of the analysis'), outcome: z.string().optional().describe('Name of a set'), conditions: z.array(z.string()).min(1).max(12).optional().describe('Names of sets'),
      expect: z.record(z.string(), z.enum(['present', 'absent', 'any'])).optional().describe('Directional expectations by condition: "present" if its presence should favour the outcome. Only from theory; default any'),
      frequency_threshold: z.number().int().min(1).max(1000).optional().describe('Least number of cases in a row of the truth table; 1 for small samples, more for large ones so that at least 75–80% of the cases stay'),
      consistency_threshold: z.number().min(0.5).max(1).optional().describe('Default 0.8'), pri_threshold: z.number().min(0).max(1).optional().describe('Default 0 (off); 0.5 to 0.75 is usual'),
      rows: z.record(z.string().regex(/^\d+$/), z.union([z.literal(0), z.literal(1), z.null()])).optional().describe('Rows of the truth table decided by hand (row number → 0, 1, or null for undecided); {} removes all such decisions'), rows_for_absence: z.record(z.string().regex(/^\d+$/), z.union([z.literal(0), z.literal(1), z.null()])).optional().describe('The same for the truth table of the absence of the outcome'),
      choose_solution: z.number().int().min(1).optional().describe('Which one, when configurations says that several solutions fit equally well'), choose_solution_for_absence: z.number().int().min(1).optional(), notes: z.string().max(20000).optional() },
  }, wrap((q: any) => {
    const { id, p } = open(q.project), old = p.analyses.find((a) => a.name === q.name), a: Analysis = structuredClone(old ?? analysisSchema.parse({ id: newId(), name: q.name, createdBy: 'AI' }));
    if (q.outcome) a.outcome = setByName(p, q.outcome).id;
    if (q.conditions) a.conditions = [...new Set((q.conditions as string[]).map((c) => setByName(p, c).id))];
    if (a.outcome && a.conditions.includes(a.outcome)) throw new UserError('The outcome cannot be one of the conditions.');
    if (!old && (!a.outcome || !a.conditions.length)) throw new UserError('A new analysis needs outcome and conditions.');
    if (old && (a.outcome !== old.outcome || a.conditions.join() !== old.conditions.join())) (a.rows = { yes: {}, no: {} }), (a.choice = { yes: 0, no: 0 });
    for (const [k, v] of Object.entries(q.expect ?? {})) { const s = setByName(p, k); if (!a.conditions.includes(s.id)) throw new UserError(`“${s.name}” is not one of the conditions.`); a.expect[s.id] = v as 'present'; }
    if (q.frequency_threshold !== undefined) a.frequency = q.frequency_threshold;
    if (q.consistency_threshold !== undefined) a.consistency = q.consistency_threshold;
    if (q.pri_threshold !== undefined) a.pri = q.pri_threshold;
    for (const [k, side] of [['rows', 'yes'], ['rows_for_absence', 'no']] as const) if (q[k]) { const bad = Object.keys(q[k]).find((n) => Number(n) < 1 || Number(n) > 2 ** a.conditions.length); if (bad) throw new UserError(`There is no row ${bad}: the truth table has rows 1 to ${2 ** a.conditions.length}.`); a.rows[side] = q[k]; }
    if (q.choose_solution) a.choice.yes = q.choose_solution - 1;
    if (q.choose_solution_for_absence) a.choice.no = q.choose_solution_for_absence - 1;
    if (q.notes !== undefined) a.notes = q.notes;
    const r = store.change(id, { upsert: [a] }).project;
    return describeAnalysis(r, r.analyses.find((x) => x.id === a.id)!);
  }));
  server.registerTool('delete_analysis', { description: 'Delete an analysis from a project. It cannot be undone from here: ask first unless you made it yourself.', inputSchema: { project, analysis: z.string() }, annotations: { destructiveHint: true } }, wrap(({ project, analysis }: { project: string; analysis: string }) => {
    const { id, a } = get(project, analysis);
    store.change(id, { remove: [a.id] });
    return { deleted: a.name };
  }));
  server.registerTool('necessity', { description: 'Is a single condition, or its absence, necessary for the outcome and for its absence? Consistency, coverage and relevance of necessity (RoN) for each. 0.9 or more is the usual threshold; a low RoN means the finding is trivial.', inputSchema: { project, analysis }, annotations: readOnly }, wrap(({ project, analysis }: { project: string; analysis?: string }) => {
    const { p, a } = get(project, analysis), r = run(p, a), f = (v: { consistency: number; coverage: number; ron: number }) => ({ consistency: r3(v.consistency), coverage: r3(v.coverage), ron: r3(v.ron) });
    const name = (q: Run['necessity'][0]) => `${q.present ? '' : '~'}${r.names[q.set]}`;
    return { analysis: a.name, cases: r.cases.length, cases_left_out_for_missing_values: r.missing || undefined, conditions: r.necessity.map((q) => ({ condition: name(q), [`for ${r.outcome}`]: f(q.yes), [`for ~${r.outcome}`]: f(q.no) })), at_least_090: [...r.necessity.filter((q) => q.yes.consistency >= 0.9).map((q) => `${name(q)} for ${r.outcome}`), ...r.necessity.filter((q) => q.no.consistency >= 0.9).map((q) => `${name(q)} for ~${r.outcome}`)] };
  }));
  server.registerTool('nca', { description: 'Necessary condition analysis (NCA, Dul): how much of each condition is needed for the outcome. Effect size d with ceiling lines CR-FDH and CE-FDH, permutation p, and the table of bottleneck levels.', inputSchema: { project, analysis, absence, data: z.enum(['calibrated', 'raw']).optional().describe('Memberships (default) or values of the data; saved in the project'), permutations: z.number().int().min(0).max(100000).optional().describe('Default 10000; saved in the project') } }, wrap(({ project, analysis, absence, data, permutations }: { project: string; analysis?: string; absence?: boolean; data?: 'calibrated' | 'raw'; permutations?: number }) => {
    let { id, p, a } = get(project, analysis);
    const options = { ...p.options, ...(data ? { nca: data } : {}), ...(permutations !== undefined ? { permutations } : {}) };
    if (JSON.stringify(options) !== JSON.stringify(p.options)) p = store.change(id, { set: { options } }).project;
    const rows = ncaRows(p, a, sideOf(absence)), y = `${absence ? '~' : ''}${p.sets.find((s) => s.id === a.outcome)!.name}`;
    return { data: p.options.nca, results: rows.map((q) => ({ condition: q.name, ...Object.fromEntries((['cr', 'ce'] as const).map((k) => [`${k}_fdh`, { d: r3(q.r[k].effect), p: q.p ? r3(q.p[k], 4) : null, accuracy_percent: r3(q.r[k].accuracy * 100, 1) }])), necessary: q.p ? q.r.cr.effect >= 0.1 && q.p.cr < 0.05 : null })), reading: ncaTable(rows, y, p.options.permutations, 'en').note, bottleneck: tableText(bottleneckTable(rows, y, 'en')) };
  }));
  server.registerTool('truth_table', { description: 'The truth table: every combination of conditions that has cases, with its row number, cases, consistency, PRI and whether it counts as leading to the outcome under the thresholds. Rows to look at: high consistency but PRI below 0.5, and rows coded 1 that contain cases without the outcome (contradictions).', inputSchema: { project, analysis, absence }, annotations: readOnly }, wrap(({ project, analysis, absence }: { project: string; analysis?: string; absence?: boolean }) => {
    const { p, a } = get(project, analysis), r = run(p, a), side = sideOf(absence), s = r[side], hand = a.rows[side];
    return { outcome: outcomeName(r, side), conditions: r.names, thresholds: { cases: a.frequency, consistency: a.consistency, pri: a.pri }, rows: [...s.table.rows].sort((x, y) => y.consistency - x.consistency).map((q) => { const odd = q.out === 1 ? q.cases.filter((c) => s.y[c] < 0.5).map((c) => r.cases[c]) : []; return { row: q.id, combination: write(q.config, r.names, ' * '), cases: q.cases.length, outcome: q.out === null ? 'too few cases' : q.out, ...(hand[q.id] !== undefined ? { decided_by_hand: true } : {}), consistency: r3(q.consistency), pri: r3(q.pri), which: some(q.cases.map((c) => r.cases[c])), ...(odd.length ? { without_the_outcome: some(odd) } : {}) }; }), combinations_without_enough_cases: s.table.remainders, notes: notes(r, side) };
  }));
  server.registerTool('configurations', { description: 'The result of the analysis: the configurations (paths) of the intermediate solution for the outcome or its absence, with core and peripheral conditions, consistency, PRI, raw and unique coverage and the cases of each path, and the complex and parsimonious solutions.', inputSchema: { project, analysis, absence }, annotations: readOnly }, wrap(({ project, analysis, absence }: { project: string; analysis?: string; absence?: boolean }) => {
    const { p, a } = get(project, analysis), r = run(p, a), side = sideOf(absence), s = r[side], fit = (q: { consistency: number; pri: number; coverage: number }) => ({ consistency: r3(q.consistency), pri: r3(q.pri), coverage: r3(q.coverage) });
    if (!s.solved || !s.model) return { outcome: outcomeName(r, side), solution: null, notes: notes(r, side) };
    const names = (x: Run['yes']['paths'][0], c: boolean) => x.part.term.map((v, i) => (v === null || x.core[i] !== c ? '' : `${v ? '' : '~'}${r.names[i]}`)).filter(Boolean), models = s.solved.intermediate.models;
    return {
      outcome: outcomeName(r, side), solution: { formula: s.model.parts.map((q) => write(q.term, r.names, ' * ')).join(' + '), ...fit(s.model.all) },
      paths: s.paths.map((x) => ({ path: x.label, core: names(x, true), peripheral: names(x, false), consistency: r3(x.part.consistency), pri: r3(x.part.pri), raw_coverage: r3(x.part.coverage), unique_coverage: r3(x.part.unique), cases: some(x.part.cases.map((c) => r.cases[c])), ...(x.against.length ? { cases_without_the_outcome: some(x.against.map((c) => r.cases[c])) } : {}) })),
      cases_not_explained: some(s.unexplained.map((c) => r.cases[c])), ...(models.length > 1 ? { equally_good_solutions: models.map((m, i) => `${i + 1}: ${m.parts.map((q) => write(q.term, r.names)).join(' + ')}`) } : {}),
      complex: s.solved.complex.models.map((m) => m.parts.map((q) => write(q.term, r.names)).join(' + ')), parsimonious: s.solved.parsimonious.models.map((m) => m.parts.map((q) => write(q.term, r.names)).join(' + ')), rows_without_cases_used: s.solved.intermediate.helped, notes: notes(r, side),
    };
  }));
  server.registerTool('robustness', { description: 'Repeat the analysis with other thresholds and other anchors, one change at a time, and see which paths stay the same, become a subset or superset, or disappear.', inputSchema: { project, analysis, absence }, annotations: readOnly }, wrap(({ project, analysis, absence }: { project: string; analysis?: string; absence?: boolean }) => {
    const { p, a } = get(project, analysis), side = sideOf(absence), r = run(p, a), s = r[side], v = robustness(p, a, side);
    if (!s.paths.length) return { outcome: outcomeName(r, side), solution: null, notes: notes(r, side) };
    const word = { same: 'same', narrower: 'subset (more conditions)', wider: 'superset (fewer conditions)', gone: 'not found' };
    return { outcome: outcomeName(r, side), paths: Object.fromEntries(s.paths.map((x) => [x.label, write(x.part.term, r.names, ' * ')])), runs: v.map((q) => ({ change: q.en, ...(q.model ? { paths: Object.fromEntries(s.paths.map((x, i) => [x.label, word[q.fate[i]]])), new_paths: q.fresh, consistency: r3(q.model.all.consistency), coverage: r3(q.model.all.coverage) } : { result: q.error?.en ?? 'no solution' }) })) };
  }));

  // ---------- Output ----------

  server.registerTool('report', { description: 'Methods and results in words, and on request all tables as text, in English or Chinese. A draft: the meaning of the paths has to be added from theory and knowledge of the cases.', inputSchema: { project, analysis, language: z.enum(['en', 'zh']).optional(), tables: z.boolean().optional().describe('Include all tables (default false)') }, annotations: readOnly }, wrap(({ project, analysis, language, tables }: { project: string; analysis?: string; language?: 'en' | 'zh'; tables?: boolean }) => {
    const { p, a } = get(project, analysis), r = run(p, a), l = language ?? 'en';
    return [reportText(p, r, l), ...(tables ? allTables(p, a, r, l).map(tableText) : [])].join('\n\n');
  }));
  server.registerTool('export', { description: 'Save a file to the export folder (Downloads by default) and return its path: docx (report and all tables), xlsx (all tables), report-txt, r (an R script that repeats the analysis with the packages QCA and NCA), svg (configuration table with ● and ⊗), memberships (csv), project.', inputSchema: { project, analysis, kind: z.enum(EXPORT_KINDS as [string, ...string[]]), language: z.enum(['en', 'zh']).optional() } }, wrap(({ project, analysis, kind, language }: { project: string; analysis?: string; kind: string; language?: 'en' | 'zh' }) => {
    const { p } = open(project), a = kind === 'project' && !p.analyses.length ? emptyProject().analyses[0] : findAnalysis(p, analysis), f = makeExport(p, a, kind as ExportKind, { lang: language ?? 'en' }), s = saveFile(f.fileName, f.data);
    return { saved: s.path, ...(kind === 'docx' ? { note: 'The Word file made here has no plots; exporting from the app adds them.' } : {}) };
  }));
  return server;
}
