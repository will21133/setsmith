// Tables and text for the paper, and an R script that repeats the analysis.
import type { Project, SetDef } from './model.ts';
import { APP_VERSION, setOf } from './model.ts';
import { anchorsOf, numbers, PERCENT, type NcaRow, type Run, type Side, type SideResult, type Variant } from './analysis.ts';
import { needed, size } from './nca.ts';
import { write } from './qca.ts';

export type Lang = 'en' | 'zh';
export interface Table { title: string; rows: string[][]; note?: string; sheet: string; /** Cells are signs of a configuration table */ signs?: boolean }
export const num = (v: number, d = 3) => (Number.isFinite(v) ? v.toFixed(d).replace('-', '−') : '–');
const tidy = (v: number) => String(Number(v.toPrecision(6))).replace('-', '−');
const T = (l: Lang, en: string, zh: string) => (l === 'zh' ? zh : en);
/** ● core and present, ⊗ core and absent, • and × the same for peripheral conditions */
export const SIGN = { P: '●', A: '⊗', p: '•', a: '×' } as const;
export const signNote = (l: Lang) => T(l, '● core condition present, ⊗ core condition absent, • peripheral condition present, × peripheral condition absent. Blank: the condition does not matter.', '● 表示核心条件存在，⊗ 表示核心条件缺失，• 表示边缘条件存在，× 表示边缘条件缺失，空白表示该条件可有可无。');

export const outcomeName = (r: Run, s: Side) => (s === 'yes' ? r.outcome : `~${r.outcome}`);
/** How a set was made, in one line */
export function made(p: Project, s: SetDef, l: Lang): { from: string; full: string; cross: string; out: string } {
  const turned = (n: string) => (s.reverse?.includes(n) ? `${n} ${T(l, '(reversed)', '（反向）')}` : n);
  const from = s.from.length > 1 ? T(l, `mean of ${s.from.map(turned).join(', ')}`, `${s.from.map(turned).join('、')}的均值`) : turned(s.from[0]);
  const a = p.data ? anchorsOf(p.data, s) : null;
  if (a) return { from, full: tidy(a.full), cross: tidy(a.cross), out: tidy(a.out) };
  if (s.how === 'crisp') return { from, full: `≥ ${tidy(s.threshold ?? NaN)}`, cross: '–', out: `< ${tidy(s.threshold ?? NaN)}` };
  return { from, full: '1', cross: '0.5', out: '0' };
}
export function calibrationTable(p: Project, r: Run, l: Lang): Table {
  const sets = [...r.analysis.conditions, r.analysis.outcome!].map((c) => setOf(p, c)!), why = sets.some((s) => s.reason), least = (v: number[]) => v.reduce((a, b) => Math.min(a, b), Infinity);
  const rows = sets.map((s) => {
    const m = made(p, s, l), v = numbers(p.data!, s).filter((x): x is number => x !== null), mean = v.reduce((a, b) => a + b, 0) / v.length, sd = Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, v.length - 1));
    return [s.name, m.from, m.full, m.cross, m.out, tidy(Number(mean.toPrecision(4))), tidy(Number(sd.toPrecision(4))), tidy(least(v)), tidy(-least(v.map((x) => -x))), ...(why ? [s.reason ?? ''] : [])];
  });
  return { sheet: T(l, 'Calibration', '校准'), title: T(l, 'Calibration of the sets', '变量校准'), rows: [T(l, 'Set|From|Fully in|Crossover|Fully out|Mean|SD|Min|Max', '集合|来源|完全隶属|交叉点|完全不隶属|均值|标准差|最小值|最大值').split('|').concat(why ? [T(l, 'Grounds', '锚点依据')] : []), ...rows] };
}
export function necessityTable(r: Run, l: Lang): Table {
  const y = r.outcome;
  return { sheet: T(l, 'Necessity', '必要性'), title: T(l, 'Necessity of single conditions', '单个条件的必要性分析'), rows: [
    [T(l, 'Condition', '条件'), ...[y, `~${y}`].flatMap((n) => [T(l, `${n}: consistency`, `${n} 一致性`), T(l, `${n}: coverage`, `${n} 覆盖度`), T(l, `${n}: RoN`, `${n} RoN`)])],
    ...r.necessity.map((q) => [`${q.present ? '' : '~'}${r.names[q.set]}`, ...[q.yes, q.no].flatMap((v) => [num(v.consistency), num(v.coverage), num(v.ron)])]),
  ], note: T(l, '~ means the absence of a condition. A consistency of 0.9 or more is the usual sign of a necessary condition; a low RoN (relevance of necessity) shows that it is trivial.', '~ 表示条件缺失。一致性达到 0.9 通常视为必要条件；RoN（必要性相关度）很低则说明这种必要性没有实际意义。') };
}
export function truthTableOf(r: Run, s: SideResult, l: Lang): Table {
  const rows = [...s.table.rows].sort((a, b) => Number(b.out ?? -1) - Number(a.out ?? -1) || b.consistency - a.consistency);
  return { sheet: T(l, s.side === 'yes' ? 'Truth table' : 'Truth table ~', s.side === 'yes' ? '真值表' : '真值表 ~'), title: T(l, `Truth table for ${outcomeName(r, s.side)}`, `真值表：${outcomeName(r, s.side)}`), rows: [
    [...r.names, T(l, 'Cases', '案例数'), outcomeName(r, s.side), T(l, 'Consistency', '一致性'), 'PRI', T(l, 'Which cases', '案例')],
    ...rows.map((q) => [...q.config.map(String), String(q.cases.length), q.out === null ? '–' : String(q.out), num(q.consistency), num(q.pri), some(q.cases.map((c) => r.cases[c]), l)]),
  ] };
}
const some = (l: string[], lang: Lang, most = 12) => (l.length > most ? `${l.slice(0, most).join(', ')} ${T(lang, `and ${l.length - most} more`, `等 ${l.length} 个`)}` : l.join(', '));
export function configTable(r: Run, l: Lang, sides: Side[] = ['yes', 'no']): Table | null {
  const q = sides.map((s) => r[s]).filter((s) => s.paths.length);
  if (!q.length) return null;
  const cols = q.flatMap((s) => s.paths.map((x) => ({ s, x }))), name = (s: SideResult, label: string) => (q.length > 1 || s.side === 'no' ? `${s.side === 'yes' ? 'S' : 'N'}${label}` : label);
  const row = (h: string, f: (c: (typeof cols)[0]) => string) => [h, ...cols.map(f)];
  // Values of a whole solution stand in its first column
  const whole = (h: string, f: (s: SideResult) => string) => [h, ...cols.map(({ s, x }) => (s.paths[0] === x ? f(s) : ''))];
  return { sheet: T(l, 'Configurations', '组态'), signs: true, title: q.length > 1 ? T(l, `Configurations for ${r.outcome} (S) and its absence (N)`, `${r.outcome}出现（S）与不出现（N）的组态`) : T(l, `Configurations for ${outcomeName(r, q[0].side)}`, `${outcomeName(r, q[0].side)}的组态`), rows: [
    row(T(l, 'Condition', '条件'), ({ s, x }) => name(s, x.label)),
    ...r.names.map((n, i) => row(n, ({ x }) => { const v = x.part.term[i]; return v === null ? '' : x.core[i] ? (v ? SIGN.P : SIGN.A) : v ? SIGN.p : SIGN.a; })),
    row(T(l, 'Consistency', '一致性'), ({ x }) => num(x.part.consistency)), row('PRI', ({ x }) => num(x.part.pri)), row(T(l, 'Raw coverage', '原始覆盖度'), ({ x }) => num(x.part.coverage)), row(T(l, 'Unique coverage', '唯一覆盖度'), ({ x }) => num(x.part.unique)),
    whole(T(l, 'Solution consistency', '总体解的一致性'), (s) => num(s.model!.all.consistency)), whole(T(l, 'Solution PRI', '总体解的 PRI'), (s) => num(s.model!.all.pri)), whole(T(l, 'Solution coverage', '总体解的覆盖度'), (s) => num(s.model!.all.coverage)),
  ], note: signNote(l) };
}
export function solutionsTable(r: Run, s: SideResult, l: Lang): Table | null {
  if (!s.solved) return null;
  const kinds = [['complex', T(l, 'Complex', '复杂解')], ['intermediate', T(l, 'Intermediate', '中间解')], ['parsimonious', T(l, 'Parsimonious', '简约解')]] as const;
  return { sheet: T(l, s.side === 'yes' ? 'Solutions' : 'Solutions ~', s.side === 'yes' ? '三种解' : '三种解 ~'), title: T(l, `All solutions for ${outcomeName(r, s.side)}`, `${outcomeName(r, s.side)}的三种解`), rows: [
    T(l, 'Solution|Term|Consistency|PRI|Raw coverage|Unique coverage', '解|路径|一致性|PRI|原始覆盖度|唯一覆盖度').split('|'),
    ...kinds.flatMap(([k, n]) => s.solved![k].models.flatMap((m, i, all) => { const h = all.length > 1 ? `${n} ${i + 1}` : n; return [...m.parts.map((q) => [h, write(q.term, r.names, ' * '), num(q.consistency), num(q.pri), num(q.coverage), num(q.unique)]), [h, T(l, 'whole solution', '总体'), num(m.all.consistency), num(m.all.pri), num(m.all.coverage), '']]; })),
  ] };
}
export function ncaTable(rows: NcaRow[], outcome: string, times: number, l: Lang): Table {
  const word = { none: T(l, 'none', '无'), small: T(l, 'small', '小'), medium: T(l, 'medium', '中等'), large: T(l, 'large', '大'), 'very large': T(l, 'very large', '很大') };
  const p = (v: number | undefined) => (v === undefined ? '–' : v < 0.001 ? '< .001' : v.toFixed(3).replace(/^0/, ''));
  return { sheet: 'NCA', title: T(l, `Necessary condition analysis (NCA) for ${outcome}`, `必要条件分析（NCA）：${outcome}`), rows: [T(l, 'Condition|Method|Accuracy|Effect size d|p|Size', '条件|方法|精确度|效应量 d|p|大小').split('|'), ...rows.flatMap((q) => (['cr', 'ce'] as const).map((k) => [q.name, k === 'cr' ? 'CR-FDH' : 'CE-FDH', `${num(q.r[k].accuracy * 100, 1)}%`, num(q.r[k].effect), p(q.p?.[k]), word[size(q.r[k].effect)]]))], note: T(l, `d: 0.1 to 0.3 medium, 0.3 to 0.5 large. A condition counts as necessary if d is at least 0.1 and p is below .05${times ? ` (${times} random orders)` : ''}. CR-FDH draws a straight line, CE-FDH steps.`, `效应量 d 在 0.1～0.3 为中等，0.3～0.5 为大。d 不低于 0.1 且 p 小于 .05 时，才视为必要条件${times ? `（${times} 次随机置换）` : ''}。CR-FDH 为直线，CE-FDH 为阶梯线。`) };
}
export function bottleneckTable(rows: NcaRow[], outcome: string, l: Lang): Table {
  return { sheet: T(l, 'Bottleneck', '瓶颈水平'), title: T(l, 'Bottleneck levels (CR-FDH, % of the range)', '瓶颈水平（CR-FDH，占全距的百分比）'), rows: [[outcome, ...rows.map((q) => q.name)], ...Array.from({ length: 11 }, (_, i) => [`${i * 10}`, ...rows.map(({ r }) => { const s = r.scope, v = needed(r, 'cr', s.y0 + ((s.y1 - s.y0) * i) / 10); return v === null ? 'NN' : Number.isNaN(v) ? 'NA' : num(((v - s.x0) / (s.x1 - s.x0)) * 100, 1); })])], note: T(l, 'How much of each condition is needed for a level of the outcome. NN: not necessary. NA: no case reaches this level on the line.', '要达到某一结果水平，每个条件至少需要达到的水平。NN 表示不必要，NA 表示直线上没有对应的值。') };
}
export function robustTable(r: Run, s: SideResult, v: Variant[], l: Lang): Table {
  const word = { same: T(l, 'same', '相同'), narrower: T(l, 'subset', '子集'), wider: T(l, 'superset', '超集'), gone: T(l, 'not found', '消失') };
  return { sheet: T(l, 'Robustness', '稳健性'), title: T(l, `Robustness of the paths to ${outcomeName(r, s.side)}`, `${outcomeName(r, s.side)}各路径的稳健性检验`), rows: [
    [T(l, 'Change', '改动'), ...s.paths.map((x) => T(l, `Path ${x.label}`, `路径 ${x.label}`)), T(l, 'New paths', '新增路径'), T(l, 'Consistency', '总体一致性'), T(l, 'Coverage', '总体覆盖度')],
    ...v.map((q) => [T(l, q.en, q.zh), ...(q.model ? q.fate.map((f) => word[f]) : s.paths.map(() => '–')), q.model ? String(q.fresh) : '–', q.model ? num(q.model.all.consistency) : T(l, 'no solution', '无解'), q.model ? num(q.model.all.coverage) : '–']),
  ], note: T(l, 'Subset: the path is found again with additional conditions. Superset: with fewer. One change at a time; rows decided by hand are not used here.', '子集：该路径仍然出现，但多了条件；超集：条件变少。每次只改一项，手工指定的行在这里不使用。') };
}

export function reportText(p: Project, r: Run, l: Lang): string {
  const a = r.analysis, out: string[] = [], sets = [...a.conditions, a.outcome!].map((c) => setOf(p, c)!), same = sets.filter((s) => s.how === 'percentile'), pc = same[0]?.percentiles ?? PERCENT;
  const one = same.length === sets.length && same.every((s) => JSON.stringify(s.percentiles ?? PERCENT) === JSON.stringify(pc));
  const n = r.cases.length;
  out.push(T(l,
    `${n} cases were analysed with fuzzy-set qualitative comparative analysis (fsQCA). ${one ? `All sets were calibrated with the direct method; the ${pc.full}th, ${pc.cross}th and ${pc.out}th percentiles served as anchors for full membership, the crossover point and full non-membership.` : 'The sets were calibrated with the anchors in the calibration table.'}${p.options.odds === 'fsqca' ? ' The outer anchors correspond to log odds of 3 and −3, as in the program fsQCA.' : ''}${r.moved ? ' A constant of 0.001 was added to condition memberships of exactly 0.5, so that no case was lost.' : ''}`,
    `本研究采用模糊集定性比较分析（fsQCA），共分析 ${n} 个案例。${one ? `所有变量均用直接法校准，分别以 ${pc.full}%、${pc.cross}%、${pc.out}% 分位数作为完全隶属、交叉点和完全不隶属的锚点。` : '各变量的校准锚点见校准表。'}${p.options.odds === 'fsqca' ? '两端锚点对应的对数几率为 3 和 −3，与 fsQCA 软件一致。' : ''}${r.moved ? '条件隶属度恰好为 0.5 的，加 0.001 处理，以免丢失案例。' : ''}`));
  const nec = (k: Side) => r.necessity.filter((q) => q[k].consistency >= 0.9).map((q) => `${q.present ? '' : '~'}${r.names[q.set]} (${num(q[k].consistency)}, RoN ${num(q[k].ron)})`), top = (k: Side) => Math.max(...r.necessity.map((q) => q[k].consistency));
  const [ny, nn] = [nec('yes'), nec('no')];
  out.push(T(l,
    `${ny.length ? `The consistency of ${ny.join(', ')} as a necessary condition for ${r.outcome} reached 0.9.` : `No single condition was necessary for ${r.outcome}: the highest consistency was ${num(top('yes'))}, below 0.9.`} ${nn.length ? `For its absence, ${nn.join(', ')} reached 0.9.` : ny.length ? `No single condition was necessary for its absence (highest consistency ${num(top('no'))}).` : `The same held for its absence (highest ${num(top('no'))}).`}`,
    `${ny.length ? `${ny.join('、')} 作为${r.outcome}必要条件的一致性达到 0.9。` : `没有单个条件是${r.outcome}的必要条件，一致性最高为 ${num(top('yes'))}，低于 0.9。`}${nn.length ? `对于其不出现，${nn.join('、')}的一致性达到 0.9。` : ny.length ? `对于其不出现，没有单个条件达到 0.9（最高 ${num(top('no'))}）。` : `对于其不出现也是如此（最高 ${num(top('no'))}）。`}`));
  out.push(T(l,
    `The truth table used a frequency threshold of ${a.frequency}, a consistency threshold of ${a.consistency.toFixed(2)}${a.pri ? ` and a PRI threshold of ${a.pri.toFixed(2)}` : ''}. The intermediate solution is reported; conditions that are also part of the parsimonious solution are core conditions.${Object.keys(a.rows.yes).length + Object.keys(a.rows.no).length ? ' Some rows were decided by hand; reasons should be given.' : ''}`,
    `真值表的案例数阈值为 ${a.frequency}，一致性阈值为 ${a.consistency.toFixed(2)}${a.pri ? `，PRI 阈值为 ${a.pri.toFixed(2)}` : ''}。本文报告中间解，同时出现在简约解中的条件为核心条件。${Object.keys(a.rows.yes).length + Object.keys(a.rows.no).length ? '部分行由手工指定，应说明理由。' : ''}`));
  for (const k of ['yes', 'no'] as const) {
    const s = r[k];
    if (!s.model) { out.push(T(l, `For ${outcomeName(r, k)}, no row reached the thresholds, so there is no solution.`, `对于 ${outcomeName(r, k)}，没有组合达到阈值，因此没有解。`)); continue; }
    const m = s.model.all, words = s.paths.map((x) => { const t = x.part.term, list = (c: boolean) => t.map((v, i) => (v === null || x.core[i] !== c ? '' : `${v ? '' : '~'}${r.names[i]}`)).filter(Boolean); const [c, q] = [list(true), list(false)]; return T(l, `path ${x.label} (${[c.length ? `core: ${c.join(', ')}` : '', q.length ? `peripheral: ${q.join(', ')}` : ''].filter(Boolean).join('; ')}; consistency ${num(x.part.consistency)}, raw coverage ${num(x.part.coverage)}, unique coverage ${num(x.part.unique)})`, `路径 ${x.label}（${[c.length ? `核心条件：${c.join('、')}` : '', q.length ? `边缘条件：${q.join('、')}` : ''].filter(Boolean).join('；')}；一致性 ${num(x.part.consistency)}，原始覆盖度 ${num(x.part.coverage)}，唯一覆盖度 ${num(x.part.unique)}）`); });
    out.push(T(l,
      `${s.paths.length === 1 ? 'One configuration leads' : `${s.paths.length} configurations lead`} to ${outcomeName(r, k)}, with a solution consistency of ${num(m.consistency)} and a solution coverage of ${num(m.coverage)}: ${words.join('; ')}.${s.solved!.intermediate.models.length > 1 ? ` The data allow ${s.solved!.intermediate.models.length} equally good solutions; this is one of them.` : ''}`,
      `导致 ${outcomeName(r, k)}的组态有 ${s.paths.length} 条，总体解的一致性为 ${num(m.consistency)}，覆盖度为 ${num(m.coverage)}：${words.join('；')}。${s.solved!.intermediate.models.length > 1 ? `数据同时支持 ${s.solved!.intermediate.models.length} 个同样好的解，这里报告其中一个。` : ''}`));
  }
  const text = out.join('\n\n');
  // No blank between Chinese characters where a name was put in
  return l === 'zh' ? text.replace(/([\u4e00-\u9fff]) (?=[\u4e00-\u9fff])/g, '$1') : text;
}

/** Repeats the analysis with the R packages QCA and NCA */
export function rScript(p: Project, r: Run): string {
  const a = r.analysis, sets = [...a.conditions, a.outcome!].map((c) => setOf(p, c)!), q = (s: string) => JSON.stringify(s);
  // Names of R and of the package: letters, digits, no ~ * + . at the wrong place
  const used = new Set<string>(), names = sets.map((s, i) => { const b = s.name.normalize('NFKD').replace(/[^A-Za-z0-9]+/g, '').replace(/^\d+/, ''); let n = (b || (i === sets.length - 1 ? 'OUTCOME' : `COND${i + 1}`)).toUpperCase(); for (let k = 2; used.has(n); k++) n = `${b.toUpperCase()}${k}`; used.add(n); return n; });
  const v = (l: number[]) => `c(${l.map((x) => String(Number(x.toPrecision(12)))).join(', ')})`, d = p.data!, y = names.at(-1)!, conds = names.slice(0, -1);
  const line = sets.map((s, i) => {
    const x = numbers(d, s), raw = v(r.index.map((k) => x[k]!)), an = anchorsOf(d, s), t = `d$${names[i]}`;
    const made = an ? `${t} <- calibrate(${raw}, type = "fuzzy", thresholds = ${v([an.out, an.cross, an.full])}${p.options.odds === 'fsqca' ? ', idm = 0.952574126822' : ''})` : s.how === 'crisp' ? `${t} <- as.numeric(${raw} >= ${s.threshold})` : `${t} <- ${raw}`;
    return `${made}  # ${s.name.replace(/\s+/g, ' ')}${i < sets.length - 1 && r.moved ? `\n${t}[${t} == 0.5] <- 0.501` : ''}`;
  });
  const exp = (k: Side) => conds.map((_, i) => { const e = a.expect[a.conditions[i]] ?? 'any'; return e === 'any' ? '-' : (e === 'present') === (k === 'yes') ? '1' : '0'; });
  const solve = (k: Side) => {
    const o = k === 'yes' ? y : `~${y}`, s = k === 'yes' ? 'tt' : 'tn', by = Object.entries(a.rows[k]);
    return `# ---- ${o} ----
${s} <- truthTable(d, outcome = "${o}", conditions = ${`c(${conds.map(q).join(', ')})`}, incl.cut = ${a.consistency}, pri.cut = ${a.pri}, n.cut = ${a.frequency}, show.cases = TRUE)${by.length ? `\n# Rows decided by hand in Setsmith (not repeated here): ${by.map(([n, x]) => `${n} = ${x ?? '?'}`).join(', ')}` : ''}
${s}
minimize(${s}, details = TRUE)                                        # complex
minimize(${s}, include = "?", details = TRUE)                         # parsimonious
minimize(${s}, include = "?", dir.exp = c(${exp(k).map(q).join(', ')}), details = TRUE)  # intermediate`;
  };
  return `# ${p.name}: ${a.name}. Written by Setsmith ${APP_VERSION}; repeats the analysis with the R packages QCA and NCA.
# install.packages(c("QCA", "NCA"))
library(QCA)

d <- data.frame(row.names = c(${dedupe(r.cases).map(q).join(', ')}))
${line.join('\n')}

# ---- Necessity ----
pof(cbind(d[, 1:${conds.length}, drop = FALSE], setNames(1 - d[, 1:${conds.length}, drop = FALSE], paste0("~", names(d)[1:${conds.length}]))), d$${y}, relation = "necessity")

${solve('yes')}

${solve('no')}

# ---- NCA ----
# library(NCA)
# nca_output(nca_analysis(d, 1:${conds.length}, ${conds.length + 1}, ceilings = c("cr_fdh", "ce_fdh"), test.rep = ${p.options.permutations}))
`;
}
function dedupe(l: string[]) { const seen = new Map<string, number>(); return l.map((x) => { const n = seen.get(x) ?? 0; seen.set(x, n + 1); return n ? `${x} (${n + 1})` : x; }); }
