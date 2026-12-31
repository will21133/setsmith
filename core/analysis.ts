// From the project to the results: memberships, necessity, truth tables, solutions, robustness.
import { UserError, setOf, type Analysis, type Data, type Project, type SetDef } from './model.ts';
import { calibrate, core, necessity, not, quantile, solve, truthTable, type Expect, type Model, type Part, type Solved, type Term, type TruthTable, TooMany } from './qca.ts';
import { chance, nca, seeded, type Nca } from './nca.ts';

export type Side = 'yes' | 'no';
export interface Note { level: 'error' | 'warning' | 'info'; en: string; zh: string }

// ---------- Memberships ----------

/** Numbers of a column, or the mean of several items (of those answered, if at least half are) */
export function items(d: Data, s: Pick<SetDef, 'from' | 'reverse' | 'scale'>): (number | null)[][] {
  const miss = new Set(d.missingCodes);
  return s.from.map((f) => {
    const c = d.columns.find((x) => x.name === f), turn = s.reverse?.includes(f) && s.scale ? s.scale.low + s.scale.high : null;
    if (!c) throw new UserError(`The data has no column “${f}”.`, `数据里没有“${f}”这一列。`);
    return c.values.map((v) => (typeof v === 'number' && !miss.has(v) ? (turn === null ? v : turn - v) : null));
  });
}
export function numbers(d: Data, s: Pick<SetDef, 'from' | 'reverse' | 'scale'>): (number | null)[] {
  const cols = items(d, s);
  if (cols.length === 1) return cols[0];
  return cols[0].map((_, i) => { const v = cols.map((c) => c[i]).filter((x): x is number => x !== null); return v.length * 2 >= cols.length ? v.reduce((a, b) => a + b, 0) / v.length : null; });
}
/** Cronbach's alpha of the items, from complete answers */
export function alpha(d: Data, s: SetDef): number | null {
  const cols = items(d, s), k = cols.length, rows = cols[0].map((_, i) => cols.map((c) => c[i])).filter((r): r is number[] => r.every((v) => v !== null));
  if (k < 2 || rows.length < 3) return null;
  const v = (l: number[]) => { const m = l.reduce((a, b) => a + b, 0) / l.length; return l.reduce((a, b) => a + (b - m) ** 2, 0) / (l.length - 1); }, all = v(rows.map((r) => r.reduce((a, b) => a + b, 0)));
  return all > 0 ? (k / (k - 1)) * (1 - cols.reduce((a, _, j) => a + v(rows.map((r) => r[j])), 0) / all) : null;
}
/** Items that run against the others: probably worded the other way round and not turned over yet */
export function againstTheRest(d: Data, s: SetDef): string[] {
  const cols = items(d, s), k = cols.length, rows = cols[0].map((_, i) => cols.map((c) => c[i])).filter((r): r is number[] => r.every((v) => v !== null));
  if (k < 3 || rows.length < 10) return [];
  const mean = cols.map((_, j) => rows.reduce((a, r) => a + r[j], 0) / rows.length), cov = (i: number, j: number) => rows.reduce((a, r) => a + (r[i] - mean[i]) * (r[j] - mean[j]), 0), sd = cols.map((_, j) => Math.sqrt(cov(j, j)));
  if (sd.some((v) => !(v > 0))) return [];
  // Clearly negative correlations with most of the other items
  const odd = s.from.filter((_, j) => { const c = cols.map((_, i) => (i === j ? 0 : cov(i, j) / (sd[i] * sd[j]))); return c.filter((v) => v < -0.2).length > (k - 1) / 2; });
  return odd.length < k / 2 ? odd : [];
}
/** Values such as -99 or 999 that lie far outside everything else in a column: usually "no answer". */
export function suspectCodes(d: Data, names?: string[]): { code: number; columns: { name: string; count: number }[] }[] {
  const miss = new Set(d.missingCodes);
  const out = new Map<number, { name: string; count: number }[]>();
  for (const c of d.columns) {
    if (names && !names.includes(c.name)) continue;
    const v = c.values.filter((x): x is number => typeof x === 'number' && !miss.has(x));
    for (const code of [-9, -99, -999, -9999, 99, 999, 9999]) {
      const n = v.filter((x) => x === code).length;
      if (!n || n > v.length / 2) continue;
      const rest = v.filter((x) => x !== code);
      if (!rest.length) continue;
      const mx = rest.reduce((a, b) => Math.max(a, Math.abs(b)), 0);
      const outside = code < 0 ? rest.every((x) => x >= 0) : true;
      if (outside && Math.abs(code) > (code < 0 ? 1 : 5) * mx) out.set(code, [...(out.get(code) ?? []), { name: c.name, count: n }]);
    }
  }
  return [...out].map(([code, columns]) => ({ code, columns }));
}
/** The column that names the cases, for new data: the same as before, or the first text column in which every value is different */
export function withCaseNames(data: Data, before?: Data | null): Data {
  const same = before?.caseColumn && data.columns.some((c) => c.name === before.caseColumn) ? before.caseColumn : undefined;
  const caseColumn = same ?? data.columns.find((c) => c.values.length > 0 && c.values.every((v) => typeof v === 'string') && new Set(c.values).size === c.values.length)?.name;
  return { ...data, ...(caseColumn ? { caseColumn } : {}), missingCodes: before?.missingCodes ?? data.missingCodes };
}
/** Columns whose names differ only in a number at the end (T1, T2, T3) measure one thing; other number columns stand alone */
export function suggestSets(d: Data): { name: string; from: string[] }[] {
  const nums = d.columns.filter((c) => c.name !== d.caseColumn && c.values.some((v) => typeof v === 'number') && !c.values.some((v) => typeof v === 'string'));
  const real = nums.filter((c) => !/^(id|no\.?|nr\.?|编号|序号|案例编号)$/i.test(c.name)), groups = new Map<string, string[]>();
  for (const c of real) { const stem = /\d$/.test(c.name) ? c.name.replace(/[\s_.-]*\d+$/, '') : ''; const key = stem || `=${c.name}`; groups.set(key, [...(groups.get(key) ?? []), c.name]); }
  // Years and the like (GDP2019, GDP2020) are not items of a scale
  return [...groups].flatMap(([k, l]) => (l.length > 1 && !k.startsWith('=') && l.every((n) => Number(n.match(/\d+$/)![0]) < 100) ? [{ name: k, from: l }] : l.map((n) => ({ name: n, from: [n] }))));
}
export const PERCENT = { full: 95, cross: 50, out: 5 };
/** The anchors in the units of the data */
export function anchorsOf(d: Data, s: SetDef): { full: number; cross: number; out: number } | null {
  if (s.how === 'direct') return s.anchors ?? null;
  if (s.how !== 'percentile') return null;
  const v = numbers(d, s).filter((x): x is number => x !== null), p = s.percentiles ?? PERCENT;
  return { full: quantile(v, p.full / 100), cross: quantile(v, p.cross / 100), out: quantile(v, p.out / 100) };
}
export interface Member { values: (number | null)[]; error?: Note }
const E = (en: string, zh: string): Note => ({ level: 'error', en, zh });
export const ODDS = { r: Math.log(19), fsqca: 3 };
export function memberships(d: Data, s: SetDef, odds: keyof typeof ODDS = 'r'): Member {
  const x = numbers(d, s), none = (n: Note): Member => ({ values: x.map(() => null), error: n });
  if (!x.some((v) => v !== null)) return none(E(`${s.name}: the column has no numbers.`, `${s.name}：这一列没有数字。`));
  if (s.how === 'asis') return x.some((v) => v !== null && (v < 0 || v > 1)) ? none(E(`${s.name}: memberships lie between 0 and 1, this column goes beyond. Calibrate it.`, `${s.name}：隶属度应在 0 到 1 之间，这一列超出了范围，需要先校准。`)) : { values: x };
  if (s.how === 'crisp') return s.threshold === undefined ? none(E(`${s.name}: give a threshold.`, `${s.name}：请填写阈值。`)) : { values: x.map((v) => (v === null ? null : v >= s.threshold! ? 1 : 0)) };
  const a = anchorsOf(d, s);
  if (!a) return none(E(`${s.name}: give three anchors.`, `${s.name}：请填写三个锚点。`));
  if (!(a.full > a.cross && a.cross > a.out) && !(a.full < a.cross && a.cross < a.out))
    return none(E(`${s.name}: the anchors must rise or fall in order; now they are ${a.full}, ${a.cross}, ${a.out}.${s.how === 'percentile' ? ' Too many cases have the same value for these percentiles.' : ''}`, `${s.name}：三个锚点必须依次变大或变小，现在是 ${a.full}、${a.cross}、${a.out}。${s.how === 'percentile' ? '相同的数值太多，无法用这些百分位。' : ''}`));
  return { values: x.map((v) => (v === null ? null : calibrate(v, a, ODDS[odds]))) };
}
/** A sensible start for a column: memberships stay as they are, anything else gets percentiles */
export function firstGuess(d: Data, from: string[]): Pick<SetDef, 'how' | 'percentiles'> {
  const v = numbers(d, { from }).filter((x): x is number => x !== null);
  return v.length && v.every((x) => x >= 0 && x <= 1) ? { how: 'asis' } : { how: 'percentile', percentiles: PERCENT };
}

// ---------- One analysis ----------

export interface Path {
  /** 1, 2 or, with the same core conditions, 1a, 1b */
  label: string;
  part: Part;
  core: boolean[];
  /** Cases that belong to the path but are out of the outcome (exactly 0.5 is neither) */
  against: number[];
}
export interface SideResult {
  side: Side;
  y: number[];
  table: TruthTable;
  solved: Solved | null;
  /** Of the intermediate solution that was chosen */
  model: Model | null;
  parsimonious: Model | null;
  paths: Path[];
  /** Cases of the outcome that no path explains */
  unexplained: number[];
  notes: Note[];
}
export interface NecessityRow { set: number; present: boolean; yes: { consistency: number; coverage: number; ron: number }; no: { consistency: number; coverage: number; ron: number } }
export interface Run {
  analysis: Analysis;
  outcome: string;
  names: string[];
  /** Rows of the data that are used, and their names */
  index: number[];
  cases: string[];
  data: number[][];
  y: number[];
  missing: number;
  /** Memberships of exactly 0.5 in the conditions that were moved */
  moved: number;
  necessity: NecessityRow[];
  yes: SideResult;
  no: SideResult;
  notes: Note[];
}
const flip: Record<Expect, Expect> = { present: 'absent', absent: 'present', any: 'any' };

export function caseNames(d: Data): string[] {
  const c = d.caseColumn ? d.columns.find((x) => x.name === d.caseColumn) : undefined, n = d.columns[0]?.values.length ?? 0;
  return Array.from({ length: n }, (_, i) => (c && c.values[i] !== null ? String(c.values[i]) : String(i + 1)));
}
/** What is still to do before anything can be calculated; null: ready */
export function waiting(p: Project, a: Analysis): Note | null {
  if (!p.data) return E('Import data first.', '请先导入数据。');
  if (!a.outcome) return E('Choose the outcome.', '请选择结果变量。');
  if (a.conditions.length < 1) return E('Choose the conditions.', '请选择条件变量。');
  return null;
}
/** `only`: the other side is not worked out (its place holds the same side), for the many runs of the robustness check */
export function run(p: Project, a: Analysis, only?: Side): Run {
  const w = waiting(p, a);
  if (w) throw new UserError(w.en, w.zh);
  const d = p.data!, sets = a.conditions.map((c) => setOf(p, c)!), out = setOf(p, a.outcome)!;
  const m = [...sets, out].map((s) => memberships(d, s, p.options.odds)), bad = m.find((x) => x.error)?.error;
  if (bad) throw new UserError(bad.en, bad.zh);
  const names = caseNames(d), all = names.map((_, i) => i), index = all.filter((i) => m.every((x) => x.values[i] !== null));
  if (index.length < 2) throw new UserError('Fewer than two cases have values for all sets.', '所有变量都有数值的案例不足两个。');
  let moved = 0;
  const data = m.slice(0, -1).map((x) => index.map((i) => { const v = x.values[i]!; if (v !== 0.5 || p.options.half !== 'nudge') return v; moved++; return 0.501; }));
  const y = index.map((i) => m.at(-1)!.values[i]!), cases = index.map((i) => names[i]), expect = a.conditions.map((c): Expect => a.expect[c] ?? 'any');
  const necessityRows = data.flatMap((x, set) => [true, false].map((present): NecessityRow => { const v = present ? x : not(x); return { set, present, yes: necessity(v, y), no: necessity(v, not(y)) }; }));
  const side = (s: Side): SideResult => one(s, data, s === 'yes' ? y : not(y), a, s === 'yes' ? expect : expect.map((e) => flip[e]));
  const yes = side(only ?? 'yes'), no = only ? yes : side('no'), notes: Note[] = [], k = data.length;
  const share = y.filter((v) => v > 0.5).length / y.length;
  if (share > 0.85 || share < 0.15) notes.push({ level: 'warning', en: `${Math.round(share * 100)}% of the cases are in the outcome. With such a skewed outcome, consistency is high for almost anything; look at PRI.`, zh: `${Math.round(share * 100)}% 的案例属于结果集合。分布这么偏时，几乎什么条件的一致性都会很高，请重点看 PRI。` });
  data.forEach((x, i) => { const q = x.filter((v) => v > 0.5).length / x.length; if (q > 0.9 || q < 0.1) notes.push({ level: 'warning', en: `${sets[i].name}: ${Math.round(q * 100)}% of the cases are on the same side of 0.5, so the condition hardly varies. Check its anchors.`.replace(/^(.*): (\d)% /, '$1: $2% '), zh: `${sets[i].name}：${Math.round(q * 100)}% 的案例隶属度大于 0.5，这个条件几乎没有差别，请检查锚点。` }); });
  if (2 ** k > index.length) notes.push({ level: 'info', en: `${k} conditions make ${2 ** k} possible rows for ${index.length} cases. Many rows have no case; the solution depends more on assumptions about them.`, zh: `${k} 个条件有 ${2 ** k} 种组合，而案例只有 ${index.length} 个。很多组合没有案例，结论会更依赖对它们的假设。` });
  if (index.length >= 100 && a.frequency < 2) notes.push({ level: 'info', en: `With ${index.length} cases, a row with a single case may be chance. A threshold of 2 or 3 cases or more is usual, as long as at least 75–80% of the cases stay.`, zh: `有 ${index.length} 个案例时，只有一个案例的行可能是偶然。通常把“每行最少案例数”设为 2、3 或更高，只要能保留 75%～80% 以上的案例。` });
  if (yes.table.lost.length) notes.push({ level: 'warning', en: `${yes.table.lost.length} cases have a membership of exactly 0.5 and belong to no row.`, zh: `有 ${yes.table.lost.length} 个案例的隶属度正好是 0.5，不属于任何一行。` });
  const both = yes.solved && no.solved ? yes.solved.intermediate.helped.filter((r) => no.solved!.intermediate.helped.includes(r)) : [];
  if (both.length) notes.push({ level: 'warning', en: `${both.length} rows without cases are assumed to lead both to the outcome and to its absence. Such assumptions contradict each other; exclude the rows by setting them to 0.`, zh: `有 ${both.length} 个没有案例的组合，同时被假设为会导致结果出现和不出现，这两种假设互相矛盾。可以把它们设为 0 来排除。` });
  return { analysis: a, outcome: out.name, names: sets.map((s) => s.name), index, cases, data, y, missing: all.length - index.length, moved, necessity: necessityRows, yes, no, notes };
}

function one(side: Side, data: number[][], y: number[], a: Analysis, expect: Expect[]): SideResult {
  const set = Object.fromEntries(Object.entries(a.rows[side]).map(([k, v]) => [Number(k), v]));
  const table = truthTable(data, y, { frequency: a.frequency, consistency: a.consistency, pri: a.pri, set }), notes: Note[] = [];
  let solved: Solved | null = null;
  try {
    solved = solve(table, data, y, expect, Object.entries(set).filter(([, v]) => v === 0).map(([k]) => Number(k)));
  } catch (e) {
    if (!(e instanceof TooMany)) throw e;
    notes.push(E('There are too many equally good solutions to list. Use fewer conditions or a higher frequency threshold.', '同样好的解太多，无法全部列出。请减少条件，或提高案例数阈值。'));
  }
  const i = solved ? Math.min(a.choice[side], solved.intermediate.models.length - 1) : 0, model = solved?.intermediate.models[i] ?? null, parsimonious = solved ? solved.parsimonious.models[solved.from[i]] ?? solved.parsimonious.models[0] : null;
  if (!solved && !notes.length) notes.push({ level: 'warning', en: 'No row of the truth table reaches the thresholds, so there is no solution.', zh: '真值表里没有一行达到阈值，所以没有解。' });
  if (solved?.intermediate.more) notes.push({ level: 'warning', en: `Very many solutions fit the truth table equally well; ${solved.intermediate.models.length} of them are listed. The data do not decide between them. Raise the PRI, consistency or frequency threshold, or use fewer conditions.`, zh: `同样符合真值表的解非常多，这里只列出 ${solved.intermediate.models.length} 个，数据无法在它们之间作出取舍。请提高 PRI、一致性或案例数阈值，或减少条件。` });
  else if (solved && solved.intermediate.models.length > 1) notes.push({ level: 'info', en: `${solved.intermediate.models.length} solutions fit the truth table equally well. One is shown; name the others in the paper.`, zh: `有 ${solved.intermediate.models.length} 个解同样符合真值表。这里显示其中一个，论文里应说明还有其他解。` });
  const paths = model && parsimonious ? label(model.parts.map((part) => ({ label: '', part, core: core(part.term, parsimonious), against: part.cases.filter((c) => y[c] < 0.5) }))) : [];
  if (paths.length > 10) notes.push({ level: 'warning', en: `${paths.length} paths are too many to interpret. Higher thresholds or fewer conditions give a clearer picture.`, zh: `有 ${paths.length} 条路径，多到难以解释。提高阈值或减少条件会更清楚。` });
  const weak = paths.filter((q) => q.part.pri < 0.5).map((q) => q.label);
  if (weak.length) notes.push({ level: 'warning', en: `PRI below 0.5: path ${weak.length > 8 ? `${weak.slice(0, 8).join(', ')} and ${weak.length - 8} more` : weak.join(', ')}. Such a path leads as much to the opposite of the outcome. Set a PRI threshold in the truth table.`, zh: `PRI 低于 0.5：路径 ${weak.length > 8 ? `${weak.slice(0, 8).join('、')} 等 ${weak.length} 条` : weak.join('、')}。这样的路径同样会导致相反的结果，请在真值表里设置 PRI 阈值。` });
  const inside = new Set(paths.flatMap((q) => q.part.cases));
  return { side, y, table, solved, model, parsimonious, paths, unexplained: y.map((v, c) => (v > 0.5 && !inside.has(c) ? c : -1)).filter((c) => c >= 0), notes };
}
const letters = (n: number): string => (n < 26 ? '' : letters(Math.floor(n / 26) - 1)) + String.fromCharCode(97 + (n % 26));
/** Paths with the same core conditions stand together (neutral permutations), the widest first */
function label(l: Path[]): Path[] {
  const key = (q: Path) => q.part.term.map((v, i) => (q.core[i] ? v : '-')).join(), groups = new Map<string, Path[]>();
  for (const q of [...l].sort((a, b) => b.part.coverage - a.part.coverage)) groups.set(key(q), [...(groups.get(key(q)) ?? []), q]);
  return [...groups.values()].flatMap((g, i) => g.map((q, j) => ({ ...q, label: g.length > 1 ? `${i + 1}${letters(j)}` : String(i + 1) })));
}

// ---------- Robustness ----------

export type Fate = 'same' | 'narrower' | 'wider' | 'gone';
export interface Variant { en: string; zh: string; model: Model | null; error?: Note; /** What became of each path */ fate: Fate[]; /** Paths that are new */ fresh: number }
const within = (a: Term, b: Term) => b.every((v, i) => v === null || v === a[i]);
export function robustness(p: Project, a: Analysis, side: Side): Variant[] {
  const base = run(p, a, side)[side], out: Variant[] = [], plain = { ...a, rows: { yes: {}, no: {} } };
  const add = (en: string, zh: string, q: Project, b: Analysis) => {
    let model: Model | null = null, error: Note | undefined;
    try { model = run(q, b, side)[side].model; } catch (e) { if (!(e instanceof UserError)) throw e; error = E(e.message, e.zh ?? e.message); }
    const terms = model?.parts.map((x) => x.term) ?? [];
    const fate = base.paths.map((x): Fate => { const t = x.part.term; return terms.some((u) => within(u, t) && within(t, u)) ? 'same' : terms.some((u) => within(u, t)) ? 'narrower' : terms.some((u) => within(t, u)) ? 'wider' : 'gone'; });
    out.push({ en, zh, model, error, fate, fresh: terms.filter((u) => !base.paths.some((x) => within(u, x.part.term) || within(x.part.term, u))).length });
  };
  const r2 = (v: number) => Math.round(v * 100) / 100;
  for (const c of [r2(a.consistency - 0.05), r2(a.consistency + 0.05)]) if (c >= 0.7 && c <= 0.95) add(`Consistency ${c.toFixed(2)}`, `一致性阈值 ${c.toFixed(2)}`, p, { ...plain, consistency: c });
  for (const c of a.pri > 0 ? [r2(a.pri - 0.05), r2(a.pri + 0.05)] : [0.65]) if (c > 0 && c < 1) add(`PRI ${c.toFixed(2)}`, `PRI 阈值 ${c.toFixed(2)}`, p, { ...plain, pri: c });
  add(`At least ${a.frequency + 1} cases in a row`, `每行至少 ${a.frequency + 1} 个案例`, p, { ...plain, frequency: a.frequency + 1 });
  const used = new Set([...a.conditions, a.outcome]), soft = p.sets.filter((s) => used.has(s.id) && s.how === 'percentile');
  if (soft.length) for (const [f, o] of [[90, 10], [80, 20]] as const) add(`Anchors at ${f}/50/${o}%`, `锚点改为 ${f}/50/${o}%`, { ...p, sets: p.sets.map((s) => (soft.includes(s) ? { ...s, percentiles: { full: f, cross: (s.percentiles ?? PERCENT).cross, out: o } } : s)) }, plain);
  const fixed = p.sets.filter((s) => used.has(s.id) && s.how === 'direct' && s.anchors);
  if (fixed.length) for (const k of [-0.1, 0.1]) add(`Crossover points moved ${k > 0 ? 'up' : 'down'} by 10% of the range`, `交叉点${k > 0 ? '上移' : '下移'}全距的 10%`, { ...p, sets: p.sets.map((s) => (fixed.includes(s) ? { ...s, anchors: { ...s.anchors!, cross: s.anchors!.cross + k * Math.abs(s.anchors!.full - s.anchors!.out) } } : s)) }, plain);
  return out;
}
// ---------- Necessary condition analysis ----------

export interface NcaRow { set: number; name: string; r: Nca; p: { ce: number; cr: number } | null; x: number[]; y: number[]; cases: string[] }
export function ncaRows(p: Project, a: Analysis, side: Side): NcaRow[] {
  const w = waiting(p, a);
  if (w) throw new UserError(w.en, w.zh);
  const d = p.data!, raw = p.options.nca === 'raw', get = (s: SetDef) => { if (raw) return numbers(d, s); const m = memberships(d, s, p.options.odds); if (m.error) throw new UserError(m.error.en, m.error.zh); return m.values; };
  const out = get(setOf(p, a.outcome)!), names = caseNames(d);
  return a.conditions.map((c, set) => {
    const s = setOf(p, c)!, v = get(s), keep = v.map((x, i) => (x !== null && out[i] !== null ? i : -1)).filter((i) => i >= 0);
    // The absence of the outcome is its mirror image: in memberships 1 − y, in data the lowest plus the highest value − y
    const x = keep.map((i) => v[i]!), y0 = keep.map((i) => out[i]!), turn = raw ? Math.min(...y0) + Math.max(...y0) : 1, y = side === 'yes' ? y0 : y0.map((q) => turn - q);
    return { set, name: s.name, r: nca(x, y), p: p.options.permutations ? chance(x, y, p.options.permutations, seeded(p.options.seed + set)) : null, x, y, cases: keep.map((i) => names[i]) };
  });
}
