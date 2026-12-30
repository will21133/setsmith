// Data, necessity, truth table, configurations, robustness and report.
import { useMemo, useState } from 'react';
import { Download, FileUp } from 'lucide-react';
import type { Data } from '../../core/model.ts';
import { suspectCodes, type Fate, type Run, type Side } from '../../core/analysis.ts';
import { bottleneckTable, calibrationTable, configTable, necessityTable, ncaTable, num, outcomeName, reportText, robustTable, rScript, solutionsTable } from '../../core/report.ts';
import { membership, write } from '../../core/qca.ts';
import { configSvg, ncaSvg, xySvg } from '../../core/figure.ts';
import { errText, getLang, L } from './i18n.ts';
import { Check, NumberInput, Segmented, Select, TextInput } from './ui.tsx';
import { copyText, Notes, SideSwitch, Sign, Svg, TableView } from './parts.tsx';
import { useJob } from './calc.ts';
import type { Ctx } from './Workspace.tsx';

// ---------- Data ----------

export function DataPage({ ctx }: { ctx: Ctx }) {
  const { p, apply } = ctx, d = p.data;
  if (!d)
    return (
      <div className="center">
        <h2>{L('Start with your data', '先导入数据')}</h2>
        <p>{L('One row per case (firm, country, person), one column per variable, names in the first row. Excel, CSV or SPSS.', '每行一个案例（企业、国家或受访者），每列一个变量，第一行是变量名。支持 Excel、CSV 和 SPSS。')}</p>
        <button type="button" className="btn primary" onClick={ctx.importFile}><FileUp size={14} /> {L('Import data', '导入数据')}</button>
        <p className="hint">{L('You can also drop the file here.', '也可以把文件拖到这里。')}</p>
      </div>
    );
  const n = d.columns[0]?.values.length ?? 0, sus = suspectCodes(d), miss = new Set(d.missingCodes), set = (o: Partial<Data>, label: string) => apply({ set: { data: { ...d, ...o } } }, label);
  return (
    <div className="page">
      <div className="page-head"><h2>{d.source}</h2><span className="muted">{L(`${n} cases, ${d.columns.length} columns`, `${n} 个案例，${d.columns.length} 列`)}</span><span className="spacer" /><button type="button" className="btn small" onClick={ctx.importFile}><FileUp size={13} /> {L('Replace the data', '更换数据')}</button></div>
      <div className="bar">
        <label className="field"><span>{L('Names of the cases', '案例名称在哪一列')}</span><Select value={d.caseColumn ?? ''} onChange={(v) => set({ caseColumn: v || undefined }, L('Case names', '案例名称'))} options={[{ value: '', label: L('Row numbers', '用行号') }, ...d.columns.map((c) => ({ value: c.name, label: c.name }))]} /></label>
        <label className="field"><span>{L('Numbers that mean “missing”', '代表缺失的数字')}</span><TextInput value={d.missingCodes.join(', ')} placeholder="-99, 999" onChange={(v) => set({ missingCodes: v.split(/[,，;；\s]+/).filter(Boolean).map((x) => Number(x.replace('−', '-'))).filter(Number.isFinite).slice(0, 20) }, L('Missing values', '缺失值'))} /></label>
      </div>
      {sus.map((x) => <div key={x.code}><Notes list={[{ level: 'warning', en: `${x.code} occurs in ${x.columns.map((c) => c.name).slice(0, 5).join(', ')} and lies far from the other values. It is probably a code for a missing answer.`, zh: `${x.columns.map((c) => c.name).slice(0, 5).join('、')} 里有 ${x.code}，离其他数值很远，很可能是缺失值代码。` }]} /><button type="button" className="btn small" style={{ marginBottom: 10 }} onClick={() => set({ missingCodes: [...d.missingCodes, x.code] }, L('Missing values', '缺失值'))}>{L(`Treat ${x.code} as missing`, `把 ${x.code} 当作缺失`)}</button></div>)}
      <div className="data-view">
        <table className="table">
          <thead><tr><th className="num">#</th>{d.columns.map((c) => <th key={c.name} className={c.values.some((v) => typeof v === 'string') ? '' : 'num'}>{c.name}</th>)}</tr></thead>
          <tbody>{Array.from({ length: Math.min(n, 300) }, (_, i) => <tr key={i}><td className="num soft">{i + 1}</td>{d.columns.map((c) => { const v = c.values[i]; return <td key={c.name} className={`${typeof v === 'number' ? 'num' : ''}${v === null || (typeof v === 'number' && miss.has(v)) ? ' miss' : ''}`}>{v === null ? '–' : typeof v === 'number' ? Number(v.toPrecision(8)) : v}</td>; })}</tr>)}</tbody>
        </table>
      </div>
      {n > 300 && <p className="hint" style={{ marginTop: 6 }}>{L(`The first 300 of ${n} rows are shown; all are used.`, `这里只显示前 300 行，共 ${n} 行，计算时全部使用。`)}</p>}
    </div>
  );
}

/** Pages that need results: says what is missing, or shows them */
export function WithRun({ ctx, children }: { ctx: Ctx; children: (r: Run) => React.ReactNode }) {
  const { job, wait, go } = ctx;
  if (wait) return <div className="center"><p>{L(wait.en, wait.zh)}</p>{wait.level === 'error' && !ctx.p.data ? <button type="button" className="btn primary" onClick={() => go('data')}>{L('To the data', '去导入数据')}</button> : !ctx.p.sets.length ? <button type="button" className="btn primary" onClick={() => go('sets')}>{L('To the calibration', '去校准变量')}</button> : <p className="hint">{L('Choose on the left.', '在左侧选择。')}</p>}</div>;
  if (job.error) return <div className="page"><Notes list={[{ level: 'error', en: job.error.message, zh: job.error.zh ?? job.error.message }]} /></div>;
  if (!job.value) return <div className="center"><span className="spinner" /></div>;
  return <div className={`page${job.running ? ' stale' : ''}`}>{children(job.value)}</div>;
}

// ---------- Necessity ----------

export function NecessityPage({ ctx }: { ctx: Ctx }) {
  return <WithRun ctx={ctx}>{(r) => <Necessity ctx={ctx} r={r} />}</WithRun>;
}
function Necessity({ ctx, r }: { ctx: Ctx; r: Run }) {
  const { p, a, setOptions } = ctx, l = getLang(), [side, setSide] = useState<Side>('yes'), nca = useJob('nca', p, a, side), name = side === 'yes' ? r.outcome : `~${r.outcome}`;
  const found = [...r.necessity].filter((q) => q.yes.consistency >= 0.9 || q.no.consistency >= 0.9);
  return (
    <>
      <TableView x={necessityTable(r, l)} cell={(c, i, j) => { if (j !== 1 && j !== 4) return null; const q = r.necessity[i][j === 1 ? 'yes' : 'no']; return q.consistency >= 0.9 ? <span className="good">{c}</span> : null; }} />
      <p className="hint" style={{ marginTop: 8 }}>{found.length ? L('Green: consistency of 0.9 or more, a candidate for a necessary condition. Look at RoN too.', '绿色：一致性达到 0.9，可能是必要条件，还要看 RoN。') : L('No condition reaches 0.9.', '没有条件的一致性达到 0.9。')}</p>
      <h3 className="block">{L('How much of a condition is needed: NCA', '条件至少要达到多高：NCA')}</h3>
      <div className="bar">
        <SideSwitch side={side} set={setSide} name={r.outcome} />
        <span className="field"><span>{L('Calculate with', '用什么数据计算')}</span><Segmented value={p.options.nca} onChange={(v) => setOptions({ nca: v })} options={[{ value: 'calibrated', label: L('Memberships', '校准后的隶属度') }, { value: 'raw', label: L('Values of the data', '原始数值') }]} /></span>
        <label className="field"><span>{L('Random orders for p', '置换检验次数')}</span><NumberInput value={p.options.permutations} min={0} max={100000} step={1000} onChange={(v) => v !== null && setOptions({ permutations: Math.round(v) })} /></label>
      </div>
      {nca.error && <Notes list={[{ level: 'error', en: nca.error.message, zh: errText(nca.error) }]} />}
      {!nca.value && nca.running && <span className="spinner" />}
      {nca.value && (
        <div className={nca.running ? 'stale' : ''}>
          <TableView x={ncaTable(nca.value, name, p.options.permutations, l)} cell={(c, i, j) => { const q = nca.value![i >> 1], k = i % 2 ? 'ce' : 'cr'; return j === 3 && q.r[k].effect >= 0.1 && q.p && q.p[k] < 0.05 ? <span className="good">{c}</span> : null; }} />
          <div className="plots">{nca.value.map((q) => <Svg key={q.name} text={ncaSvg(q, name, l)} />)}</div>
          <TableView x={bottleneckTable(nca.value, name, l)} />
        </div>
      )}
    </>
  );
}

// ---------- Truth table ----------

export function TruthPage({ ctx }: { ctx: Ctx }) {
  return <WithRun ctx={ctx}>{(r) => <Truth ctx={ctx} r={r} />}</WithRun>;
}
function Truth({ ctx, r }: { ctx: Ctx; r: Run }) {
  const { a, change, side, setSide } = ctx, s = r[side], set = a.rows[side], n = r.cases.length;
  const rows = [...s.table.rows].sort((x, y) => Number(x.cases.length < a.frequency) - Number(y.cases.length < a.frequency) || y.consistency - x.consistency);
  const kept = s.table.rows.filter((q) => q.cases.length >= a.frequency).reduce((x, q) => x + q.cases.length, 0);
  // The widest step between neighbouring consistencies is a natural place for the threshold
  const list = rows.filter((q) => q.cases.length >= a.frequency).map((q) => q.consistency), gaps = list.slice(1).map((c, i) => ({ d: list[i] - c, at: list[i], low: c })).filter((g) => g.at >= 0.75 && g.at <= 0.97).sort((x, y) => y.d - x.d), gap = gaps[0]?.d > 0.02 ? gaps[0] : null;
  const press = (id: number, auto: 0 | 1 | null) => {
    // Automatic → the opposite → excluded or included by hand → automatic
    const now = set[id], next = { ...set };
    if (now === undefined) next[id] = auto === 1 ? 0 : 1; else delete next[id];
    change({ ...a, rows: { ...a.rows, [side]: next } }, L('Decide a row', '指定一行'));
  };
  const hand = Object.keys(set).length;
  return (
    <>
      <div className="bar">
        <SideSwitch side={side} set={setSide} name={r.outcome} />
        <label className="field"><span>{L('Cases per row, at least', '每行最少案例数')}</span><NumberInput value={a.frequency} min={1} max={1000} step={1} live onChange={(v) => v !== null && change({ ...a, frequency: Math.round(v) }, L('Frequency threshold', '案例数阈值'), 'freq')} /></label>
        <label className="field"><span>{L('Consistency, at least', '一致性阈值')}</span><NumberInput value={a.consistency} min={0.5} max={1} step={0.01} onChange={(v) => v !== null && change({ ...a, consistency: v }, L('Consistency threshold', '一致性阈值'), 'cons')} /></label>
        <label className="field"><span>{L('PRI, at least (0: off)', 'PRI 阈值（0 为不用）')}</span><NumberInput value={a.pri} min={0} max={1} step={0.05} onChange={(v) => v !== null && change({ ...a, pri: v }, L('PRI threshold', 'PRI 阈值'), 'pri')} /></label>
        <p className="hint">{L(`${Math.round((kept / n) * 100)}% of the cases are kept (usual minimum: 75–80%).`, `保留了 ${Math.round((kept / n) * 100)}% 的案例（一般要求不低于 75%～80%）。`)}{gap && <><br />{L(`Widest gap in consistency: ${num(gap.low)} to ${num(gap.at)}.`, `一致性最明显的断点：${num(gap.low)} 到 ${num(gap.at)} 之间。`)}</>}</p>
      </div>
      <Notes list={[...r.notes, ...s.notes.filter((q) => !/path/i.test(q.en))]} />
      <div className="table-wrap">
        <table className="table truth">
          <thead><tr>{r.names.map((q) => <th key={q} className="c" title={q}>{q}</th>)}<th className="num">{L('Cases', '案例数')}</th><th className="num">{L('Consistency', '一致性')}</th><th className="num">PRI</th><th className="c">{outcomeName(r, side)}</th><th>{L('Which cases', '案例')}</th></tr></thead>
          <tbody>
            {rows.map((q) => { const few = q.cases.length < a.frequency, auto = few ? null : q.consistency >= a.consistency - 1e-9 && q.pri >= a.pri - 1e-9 ? 1 : 0; return (
              <tr key={q.id} className={q.out === null ? 'rest' : q.out === 1 ? 'yes' : ''}>
                {q.config.map((v, i) => <td key={i} className="c">{v === 1 ? <Sign on size={17} /> : <Sign on={false} size={17} />}</td>)}
                <td className="num">{q.cases.length}</td>
                <td className="num"><span className="meter"><i className={q.consistency >= a.consistency - 1e-9 ? 'pass' : ''} style={{ width: `${q.consistency * 100}%` }} /></span>{num(q.consistency)}</td>
                <td className={`num${q.pri < 0.5 && q.consistency >= a.consistency ? ' bad' : ''}`}>{num(q.pri)}</td>
                <td className="c"><button type="button" className={`out${q.out === 1 ? ' y' : ''}${set[q.id] !== undefined ? ' hand' : ''}`} title={set[q.id] !== undefined ? L('Decided by hand; click to go back to the thresholds', '手工指定；再点一次恢复按阈值判断') : L('Click to decide by hand', '点击可手工指定')} onClick={() => press(q.id, auto)}>{q.out === null ? '?' : q.out}</button></td>
                <td className="cases"><Cases r={r} list={q.cases} odd={(c) => q.out === 1 && s.y[c] < 0.5} /></td>
              </tr>
            ); })}
          </tbody>
        </table>
      </div>
      <p className="hint" style={{ marginTop: 10 }}>{L('Orange: the case is in a row coded 1 but does not show the outcome.', '橙色：所在的行被判为 1，但这个案例并没有出现该结果。')} {s.table.remainders > 0 ? L(`${s.table.remainders} of ${2 ** r.names.length} combinations have too few cases or none.`, `${2 ** r.names.length} 种组合中有 ${s.table.remainders} 种没有案例或案例太少。`) : L('Every possible combination has enough cases.', '每种组合都有足够的案例。')}{hand > 0 && ` ${L(`${hand} row(s) decided by hand.`, `有 ${hand} 行是手工指定的。`)}`}</p>
      {r.moved > 0 && <p className="hint">{L(`${r.moved} memberships of exactly 0.5 were raised by 0.001, otherwise their cases would belong to no row.`, `有 ${r.moved} 个隶属度正好是 0.5，已加 0.001，否则这些案例不属于任何一行。`)}</p>}
      <Check checked={ctx.p.options.half === 'nudge'} onChange={(v) => ctx.setOptions({ half: v ? 'nudge' : 'drop' })} label={L('Raise memberships of exactly 0.5 by 0.001', '隶属度正好为 0.5 时加 0.001')} />
    </>
  );
}
function Cases({ r, list, odd }: { r: Run; list: number[]; odd: (c: number) => boolean }) {
  const [all, setAll] = useState(false), sorted = [...list].sort((x, y) => Number(odd(y)) - Number(odd(x))), show = all ? sorted : sorted.slice(0, 10);
  return <>{show.map((c, i) => <span key={c}>{i > 0 && ', '}{odd(c) ? <b className="odd">{r.cases[c]}</b> : r.cases[c]}</span>)}{sorted.length > show.length && <> <button type="button" className="link small" onClick={() => setAll(true)}>{L(`+${sorted.length - show.length} more`, `还有 ${sorted.length - show.length} 个`)}</button></>}</>;
}

// ---------- Configurations ----------

export function ConfigPage({ ctx }: { ctx: Ctx }) {
  return <WithRun ctx={ctx}>{(r) => <Config ctx={ctx} r={r} />}</WithRun>;
}
function Config({ ctx, r }: { ctx: Ctx; r: Run }) {
  const { a, change, exportFile } = ctx, l = getLang(), [picked, pick] = useState<{ side: Side; path: number } | null>(null);
  const sides = (['yes', 'no'] as const).filter((s) => r[s].paths.length), at = picked && r[picked.side].paths[picked.path] ? picked : null, side = at?.side ?? sides[0] ?? 'yes', s = r[side], path = at ? s.paths[at.path] : null;
  const member = useMemo(() => { const m = s.paths.map((q) => membership(q.part.term, r.data)); return path ? membership(path.part.term, r.data) : r.y.map((_, i) => Math.max(0, ...m.map((q) => q[i]))); }, [s, path, r]);
  if (!sides.length) return <><Notes list={[...r.yes.notes, ...r.no.notes]} /><p className="hint">{L('Lower the thresholds in the truth table, or check the calibration.', '可以在“真值表”里放宽阈值，或检查校准。')}</p></>;
  const cols = sides.map((k) => ({ k, s: r[k] })), row = (h: string, f: (q: (typeof s.paths)[0], k: Side) => React.ReactNode, cls = '') => <tr className={cls}><td className={cls.includes('soft') ? 'soft' : ''}>{h}</td>{cols.flatMap(({ k, s }, g) => [...(g ? [<td key="gap" className="gap" />] : []), ...s.paths.map((q, i) => <td key={k + i} className={`path${at?.side === k && at.path === i ? ' on' : ''}`} onClick={() => pick(at?.side === k && at.path === i ? null : { side: k, path: i })}>{f(q, k)}</td>)])}</tr>;
  const whole = (h: string, f: (s: Run['yes']) => string, cls = '') => <tr className={cls}><td className="soft">{h}</td>{cols.flatMap(({ k, s }, g) => [...(g ? [<td key="gap" className="gap" />] : []), <td key={k} colSpan={s.paths.length}>{f(s)}</td>])}</tr>;
  const label = (k: Side, q: string) => (sides.length > 1 ? `${k === 'yes' ? 'S' : 'N'}${q}` : q);
  const who = path ? path.part.cases : [...new Set(s.paths.flatMap((q) => q.part.cases))].sort((x, y) => x - y);
  return (
    <>
      <div className="page-head"><h2>{L('Configurations', '组态')}</h2><span className="muted">{L('intermediate solution', '中间解')}</span><span className="spacer" /><button type="button" className="btn small" onClick={() => exportFile('png')}><Download size={13} /> {L('Table as picture', '组态表存成图片')}</button><button type="button" className="btn small" onClick={() => exportFile('docx')}><Download size={13} /> Word</button><button type="button" className="btn small" onClick={() => exportFile('xlsx')}><Download size={13} /> Excel</button></div>
      <Notes list={[...r.notes.filter((n) => n.level === 'warning'), ...r.yes.notes, ...r.no.notes.filter((n) => !r.yes.notes.some((q) => q.en === n.en))]} />
      {cols.filter(({ s }) => s.solved!.intermediate.models.length > 1).map(({ k, s }) => <label key={k} className="field" style={{ maxWidth: 620 }}><span>{L(`Which solution for ${outcomeName(r, k)}?`, `${outcomeName(r, k)}用哪一个解？`)}</span><Select value={String(Math.min(a.choice[k], s.solved!.intermediate.models.length - 1))} onChange={(v) => change({ ...a, choice: { ...a.choice, [k]: Number(v) } }, L('Choose a solution', '选择解'))} options={s.solved!.intermediate.models.map((m, i) => ({ value: String(i), label: `${i + 1}: ${m.parts.map((q) => write(q.term, r.names)).join(' + ')}` }))} /></label>)}
      <div className="two">
        <div>
          <div className="table-wrap">
            <table className="config">
              <thead>
                <tr><th />{cols.flatMap(({ k, s }, g) => [...(g ? [<th key="gap" className="gap" />] : []), <th key={k} colSpan={s.paths.length}>{outcomeName(r, k)}</th>])}</tr>
                <tr><th />{cols.flatMap(({ k, s }, g) => [...(g ? [<th key="gap" className="gap" />] : []), ...s.paths.map((q) => <th key={k + q.label}>{label(k, q.label)}</th>)])}</tr>
              </thead>
              <tbody>
                {r.names.map((n, i) => <Keyed key={n}>{row(n, (q) => (q.part.term[i] === null ? null : <Sign on={q.part.term[i] === 1} big={q.core[i]} />))}</Keyed>)}
                {row(L('Consistency', '一致性'), (q) => num(q.part.consistency), 'rule soft')}
                {row('PRI', (q) => num(q.part.pri), 'soft')}
                {row(L('Raw coverage', '原始覆盖度'), (q) => num(q.part.coverage), 'soft')}
                {row(L('Unique coverage', '唯一覆盖度'), (q) => num(q.part.unique), 'soft')}
                {whole(L('Solution consistency', '总体一致性'), (q) => num(q.model!.all.consistency), 'rule')}
                {whole(L('Solution PRI', '总体 PRI'), (q) => num(q.model!.all.pri))}
                {whole(L('Solution coverage', '总体覆盖度'), (q) => num(q.model!.all.coverage))}
              </tbody>
            </table>
          </div>
          <p className="key"><span><Sign on /> {L('core, present', '核心条件存在')}</span><span><Sign on={false} /> {L('core, absent', '核心条件缺失')}</span><span><Sign on big={false} /> {L('peripheral, present', '边缘条件存在')}</span><span><Sign on={false} big={false} /> {L('peripheral, absent', '边缘条件缺失')}</span></p>
          <p className="hint" style={{ marginTop: 6 }}>{L('Blank: the condition does not matter. Click a path to see its cases.', '空白：该条件可有可无。点一条路径可以看它的案例。')}</p>
        </div>
        <div className="plot">
          <Svg text={xySvg(r, s, member, path ? L(`Path ${label(side, path.label)}`, `路径 ${label(side, path.label)}`) : L('All paths together', '全部路径合起来'))} />
          <p className="small" style={{ marginTop: 8, maxWidth: 420 }}><b>{L(`${who.length} cases`, `${who.length} 个案例`)}</b> <Cases r={r} list={who} odd={(c) => s.y[c] < 0.5} /></p>
          <p className="hint">{L('Orange: in the path, but without the outcome.', '橙色：符合路径，却没有出现该结果。')}{!path && s.unexplained.length > 0 && ` ${L(`${s.unexplained.length} cases show the outcome but fit no path: `, `另有 ${s.unexplained.length} 个案例出现了该结果，但不符合任何路径：`)}${s.unexplained.slice(0, 12).map((c) => r.cases[c]).join(', ')}${s.unexplained.length > 12 ? '…' : ''}`}</p>
        </div>
      </div>
      {cols.map(({ k, s }) => <TableView key={k} x={solutionsTable(r, s, l)!} cell={(c, _i, j) => (j === 1 && c !== L('whole solution', '总体') ? <span className="expr">{c}</span> : null)} />)}
    </>
  );
}
const Keyed = ({ children }: { children: React.ReactNode }) => <>{children}</>;

// ---------- Robustness ----------

export function RobustPage({ ctx }: { ctx: Ctx }) {
  return <WithRun ctx={ctx}>{(r) => <Robust ctx={ctx} r={r} />}</WithRun>;
}
function Robust({ ctx, r }: { ctx: Ctx; r: Run }) {
  const { p, a, side, setSide } = ctx, l = getLang(), job = useJob('robust', p, a, side), s = r[side];
  const good = job.value ? s.paths.map((_, i) => job.value!.filter((v) => v.model && v.fate[i] !== 'gone').length) : [];
  return (
    <>
      <div className="bar"><SideSwitch side={side} set={setSide} name={r.outcome} /></div>
      {job.error ? <Notes list={[{ level: 'error', en: job.error.message, zh: errText(job.error) }]} /> : !job.value ? <span className="spinner" /> : !s.paths.length ? <Notes list={s.notes} /> : job.value[0] && job.value[0].fate.length !== s.paths.length ? <span className="spinner" /> : (
        <div className={job.running ? 'stale' : ''}>
          <p className="hint">{L('The analysis is repeated with one setting changed at a time.', '每次只改动一个设置，把整个分析重做一遍。')} {s.paths.map((q, i) => L(`Path ${q.label} is found again in ${good[i]} of ${job.value!.length} runs`, `路径 ${q.label} 在 ${job.value!.length} 次中有 ${good[i]} 次仍然出现`)).join(L('; ', '；'))}{L('.', '。')}</p>
          <TableView x={robustTable(r, s, job.value, l)} cell={(c, i, j) => (j >= 1 && j <= s.paths.length && job.value![i]?.model ? <span className={`fate ${job.value![i].fate[j - 1] as Fate}`}>{c}</span> : null)} />
        </div>
      )}
    </>
  );
}

// ---------- Report ----------

export function ReportPage({ ctx }: { ctx: Ctx }) {
  return <WithRun ctx={ctx}>{(r) => <Report ctx={ctx} r={r} />}</WithRun>;
}
function Report({ ctx, r }: { ctx: Ctx; r: Run }) {
  const { p, exportFile } = ctx, l = getLang(), text = reportText(p, r, l), code = useMemo(() => rScript(p, r), [p, r]), config = configTable(r, l);
  return (
    <>
      <div className="page-head"><h2>{L('For your paper', '写论文用')}</h2><span className="spacer" /><button type="button" className="btn small primary" onClick={() => exportFile('docx')}><Download size={13} /> {L('Word: text, all tables, plots', 'Word：文字、全部表格和图')}</button><button type="button" className="btn small" onClick={() => exportFile('xlsx')}><Download size={13} /> Excel</button><button type="button" className="btn small" onClick={() => exportFile('memberships')}><Download size={13} /> {L('Memberships (CSV)', '隶属度（CSV）')}</button></div>
      <section className="report-text"><header><h3>{L('Results in words', '结果文字')}</h3><span className="spacer" /><button type="button" className="btn small" onClick={() => copyText(text)}>{L('Copy', '复制')}</button></header>{text.split('\n\n').map((x, i) => <p key={i}>{x}</p>)}</section>
      <p className="hint">{L('A draft from your numbers. What the paths mean, and why you chose these conditions and anchors, is yours to write.', '这是根据你的数值写出的草稿。路径的含义，以及为什么选这些条件和锚点，需要你自己来写。')}</p>
      <TableView x={calibrationTable(p, r, l)} />
      {config && <><h3 className="block">{config.title}</h3><div style={{ maxWidth: 640 }}><Svg text={configSvg(r, l)!} /></div></>}
      <section><h3 className="block">{L('The same analysis in R', '在 R 里重复这个分析')}<button type="button" className="btn small" onClick={() => copyText(code)}>{L('Copy', '复制')}</button><button type="button" className="btn small" onClick={() => exportFile('r')}><Download size={13} /> .R</button></h3><pre className="r-script">{code}</pre></section>
    </>
  );
}
