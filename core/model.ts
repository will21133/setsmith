// Project format of Setsmith (.setsmith, JSON) and the changes that can be applied to it.
import { z } from 'zod';

export const APP_VERSION = '0.2.0';
export const FILE_EXT = '.setsmith';

/** An error whose message is meant for the user (English and Chinese). */
export class UserError extends Error {
  zh?: string;
  status?: number;
  constructor(message: string, zh?: string) {
    super(message);
    this.zh = zh;
  }
}

// ---------- Data ----------

const columnSchema = z.object({
  name: z.string().min(1).max(200),
  /** Numbers, or labels for text columns; null = missing. */
  values: z.array(z.union([z.number(), z.string(), z.null()])),
  /** Value labels (from SPSS), e.g. {"1": "Female"} */
  labels: z.record(z.string(), z.string()).optional(),
});
export type Column = z.infer<typeof columnSchema>;

export const dataSchema = z.object({
  source: z.string().max(500).default(''),
  columns: z.array(columnSchema).max(2000),
  /** Column with the names of the cases */
  caseColumn: z.string().optional(),
  /** Numbers that mean "missing" (e.g. -99, 999). */
  missingCodes: z.array(z.number()).max(20).default([]),
  /** Single values corrected by hand; the columns already hold the new value */
  edits: z.array(z.object({ row: z.number().int().min(0), column: z.string(), from: z.union([z.number(), z.string(), z.null()]), to: z.union([z.number(), z.string(), z.null()]) })).max(5000).optional(),
});
export type Data = z.infer<typeof dataSchema>;

// ---------- Sets: columns turned into memberships ----------

const id = z.string().min(1).max(64);
const three = z.object({ full: z.number(), cross: z.number(), out: z.number() });
export const setSchema = z.object({
  id,
  name: z.string().min(1).max(100),
  /** One column, or several items whose mean is used */
  from: z.array(z.string()).min(1).max(100),
  /** Items worded the other way round, turned over before the mean: low + high − value */
  reverse: z.array(z.string()).max(100).optional(),
  scale: z.object({ low: z.number(), high: z.number() }).optional(),
  /** direct: three anchors in the units of the data; percentile: anchors taken from the data; crisp: 1 from a threshold on; asis: the column holds memberships already */
  how: z.enum(['direct', 'percentile', 'crisp', 'asis']),
  anchors: three.optional(),
  percentiles: three.optional(),
  threshold: z.number().optional(),
  /** What the researcher bases the anchors on */
  reason: z.string().max(5000).optional(),
});
export type SetDef = z.infer<typeof setSchema>;

// ---------- Analyses ----------

const decided = z.record(z.string().regex(/^\d+$/), z.union([z.literal(0), z.literal(1), z.null()])).default({});
export const analysisSchema = z.object({
  id,
  name: z.string().min(1).max(200),
  outcome: id.nullable().default(null),
  conditions: z.array(id).max(12).default([]),
  frequency: z.number().int().min(1).max(1000).default(1),
  consistency: z.number().min(0.5).max(1).default(0.8),
  pri: z.number().min(0).max(1).default(0),
  /** What theory expects of each condition for the outcome; the opposite is expected for its absence */
  expect: z.record(z.string(), z.enum(['present', 'absent', 'any'])).default({}),
  /** Rows of the truth table decided by hand, for the outcome and for its absence */
  rows: z.object({ yes: decided, no: decided }).prefault({}),
  /** Which one, where several solutions fit equally well */
  choice: z.object({ yes: z.number().int().min(0).default(0), no: z.number().int().min(0).default(0) }).prefault({}),
  notes: z.string().max(20000).default(''),
  createdBy: z.string().max(100).optional(),
});
export type Analysis = z.infer<typeof analysisSchema>;

export const optionsSchema = z.object({
  /** Anchors stand for memberships of exactly 0.95 and 0.05 (R package QCA), or for log odds of ±3 (the program fsQCA) */
  odds: z.enum(['r', 'fsqca']).default('r'),
  /** Memberships of exactly 0.5 belong to no row: move them by 0.001, or leave the cases out */
  half: z.enum(['nudge', 'drop']).default('nudge'),
  /** Random orders for the test of the necessity effect */
  /** Necessary condition analysis with memberships or with the values of the data */
  nca: z.enum(['calibrated', 'raw']).default('calibrated'),
  permutations: z.number().int().min(0).max(100000).default(10000),
  seed: z.number().int().min(1).max(2147483646).default(20260101),
});
export type Options = z.infer<typeof optionsSchema>;

export const projectSchema = z.object({
  app: z.literal('setsmith'),
  format: z.number().int().default(1),
  version: z.string().default(APP_VERSION),
  name: z.string().min(1).max(200),
  notes: z.string().max(100000).default(''),
  data: dataSchema.nullable().default(null),
  sets: z.array(setSchema).max(500).default([]),
  analyses: z.array(analysisSchema).max(100).default([]),
  options: optionsSchema.prefault({}),
});
export type Project = z.infer<typeof projectSchema>;

export const newId = () => crypto.randomUUID().slice(0, 13);

export function emptyAnalysis(name = 'Analysis 1'): Analysis {
  return analysisSchema.parse({ id: newId(), name });
}
export function emptyProject(name = 'New project', first = 'Analysis 1'): Project {
  return { app: 'setsmith', format: 1, version: APP_VERSION, name, notes: '', data: null, sets: [], analyses: [emptyAnalysis(first)], options: optionsSchema.parse({}) };
}
/** References to sets that are gone are dropped, so a damaged file still opens. */
function repair(p: Project): Project {
  const has = new Set(p.sets.map((s) => s.id));
  const analyses = p.analyses.map((a) => {
    const conditions = [...new Set(a.conditions)].filter((c) => has.has(c) && c !== a.outcome), outcome = a.outcome && has.has(a.outcome) ? a.outcome : null;
    // Another set of conditions has another truth table
    const same = conditions.length === a.conditions.length && outcome === a.outcome;
    return same ? a : { ...a, conditions, outcome, rows: { yes: {}, no: {} }, choice: { yes: 0, no: 0 } };
  });
  return { ...p, analyses };
}
export function parseProject(raw: unknown): Project {
  if (raw && typeof raw === 'object' && (raw as any).app && (raw as any).app !== 'setsmith') throw new UserError('This is not a Setsmith project.', '这不是 Setsmith 项目。');
  if (raw && typeof raw === 'object' && Number((raw as any).format) > 1) throw new UserError('This project was made with a newer version of Setsmith.', '这个项目由更新版本的 Setsmith 创建。');
  const r = projectSchema.safeParse(raw);
  if (!r.success) {
    const i = r.error.issues[0];
    throw new UserError(`The project is not valid (${i?.path.join('.')}: ${i?.message}).`, `项目内容无效（${i?.path.join('.')}：${i?.message}）。`);
  }
  const p = r.data;
  if (p.data) {
    const n = p.data.columns[0]?.values.length ?? 0;
    if (p.data.columns.some((c) => c.values.length !== n)) throw new UserError('The data columns have different lengths.', '数据各列的长度不一致。');
  }
  return repair(p);
}

// ---------- Changes ----------

export const changeSchema = z.object({
  set: z
    .object({ name: z.string().min(1).max(200), notes: z.string().max(100000), data: dataSchema.nullable(), sets: z.array(setSchema).max(500), options: optionsSchema, order: z.array(id) })
    .partial()
    .optional(),
  upsert: z.array(analysisSchema).optional(),
  remove: z.array(id).optional(),
});
export type Change = z.infer<typeof changeSchema>;

export const isEmptyChange = (c: Change) => !(c.set && Object.keys(c.set).length) && !c.upsert?.length && !c.remove?.length;

/** Apply a change; returns the new project and the change that undoes it. */
export function applyChange(p: Project, c: Change): { project: Project; inverse: Change } {
  const next: Project = { ...p };
  const inverse: Change = {};
  if (c.set) {
    const back: NonNullable<Change['set']> = {};
    if (c.set.name !== undefined) (back.name = p.name), (next.name = c.set.name);
    if (c.set.notes !== undefined) (back.notes = p.notes), (next.notes = c.set.notes);
    if (c.set.data !== undefined) (back.data = p.data), (next.data = c.set.data);
    if (c.set.sets !== undefined) (back.sets = p.sets), (next.sets = c.set.sets);
    if (c.set.options !== undefined) (back.options = p.options), (next.options = c.set.options);
    inverse.set = back;
  }
  let models = p.analyses;
  if (c.upsert?.length || c.remove?.length) {
    const rm = new Set(c.remove ?? []);
    const up = new Map((c.upsert ?? []).map((m) => [m.id, m]));
    const undoUp: Analysis[] = [];
    const undoRm: string[] = [];
    for (const m of p.analyses) if (rm.has(m.id) || up.has(m.id)) undoUp.push(m);
    for (const k of up.keys()) if (!p.analyses.some((m) => m.id === k)) undoRm.push(k);
    models = p.analyses.filter((m) => !rm.has(m.id)).map((m) => up.get(m.id) ?? m);
    for (const m of up.values()) if (!models.some((x) => x.id === m.id) && !rm.has(m.id)) models.push(m);
    if (undoUp.length) inverse.upsert = undoUp;
    if (undoRm.length) inverse.remove = undoRm;
    if (rm.size) inverse.set = { ...inverse.set, order: p.analyses.map((m) => m.id) };
  }
  if (c.set?.order) {
    const pos = new Map(c.set.order.map((k, i) => [k, i]));
    if (!inverse.set?.order) inverse.set = { ...inverse.set, order: models.map((m) => m.id) };
    models = [...models].sort((a, b) => (pos.get(a.id) ?? 1e9) - (pos.get(b.id) ?? 1e9));
  }
  next.analyses = models;
  const fixed = repair(next);
  // What a removed set took with it comes back with an undo
  if (c.set?.sets) {
    const lost = p.analyses.filter((a) => fixed.analyses.find((x) => x.id === a.id) !== a && !inverse.upsert?.some((x) => x.id === a.id));
    if (lost.length) inverse.upsert = [...(inverse.upsert ?? []), ...lost];
  }
  return { project: fixed, inverse };
}

// ---------- Lookups ----------

export function findAnalysis(p: Project, ref?: string): Analysis {
  if (!p.analyses.length) throw new UserError('The project has no analysis yet.', '项目里还没有分析。');
  if (ref === undefined || ref === '') return p.analyses[p.analyses.length - 1];
  const m = p.analyses.find((x) => x.id === ref) ?? p.analyses.find((x) => x.name.toLowerCase() === ref.trim().toLowerCase());
  if (!m) throw new UserError(`No analysis named “${ref}”. Analyses: ${p.analyses.map((x) => x.name).join(', ')}.`, `没有叫“${ref}”的分析。现有：${p.analyses.map((x) => x.name).join('、')}。`);
  return m;
}
export const setOf = (p: Project, key: string | null) => p.sets.find((s) => s.id === key);
