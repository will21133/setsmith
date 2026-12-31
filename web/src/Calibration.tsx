// Turning columns into sets: which columns, which anchors, and what comes out of it.
import { useMemo, useRef, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { newId, type Data, type SetDef } from '../../core/model.ts';
import { againstTheRest, alpha, anchorsOf, ODDS, firstGuess, memberships, numbers, PERCENT, suggestSets } from '../../core/analysis.ts';
import { calibrate } from '../../core/qca.ts';
import { INK, MAIN, SOFT, WARM } from '../../core/figure.ts';
import { L } from './i18n.ts';
import { Modal, NumberInput, Segmented, Select, TextInput, toast } from './ui.tsx';
import { Notes } from './parts.tsx';
import type { Ctx } from './Workspace.tsx';

const short = (v: number) => String(Number(v.toPrecision(4))).replace('-', '−');
const isNumber = (d: Data, name: string) => d.columns.find((c) => c.name === name)!.values.some((v) => typeof v === 'number');

export function CalibrationPage({ ctx }: { ctx: Ctx }) {
  const { p, setSets, dialog } = ctx, d = p.data!, [picked, pick] = useState<string | null>(null);
  const s = p.sets.find((x) => x.id === picked) ?? p.sets[0];
  const state = useMemo(() => new Map(p.sets.map((x) => { try { return [x.id, memberships(d, x, p.options.odds)]; } catch (e) { const q = e as { message: string; zh?: string }; return [x.id, { values: [], error: { level: 'error' as const, en: q.message, zh: q.zh ?? q.message } }]; } })), [p.sets, d, p.options.odds]);
  const add = () => dialog(<ColumnsDialog ctx={ctx} onClose={() => dialog(null)} onDone={(l) => { const q = l.map((x) => ({ id: newId(), ...x, name: free(p.sets, x.name), ...firstGuess(d, x.from) })); setSets([...p.sets, ...q], L('Add sets', '添加变量')); pick(q[0].id); dialog(null); }} />);
  if (!p.sets.length)
    return (
      <div className="center">
        <h2>{L('Choose what to analyse', '选出要分析的变量')}</h2>
        <p>{L('fsQCA works with sets: each case belongs to “high trust” by a degree between 0 and 1. Choose the columns; a questionnaire scale with several items becomes one set.', 'fsQCA 分析的是集合：每个案例以 0 到 1 的程度属于“高信任”。请选出要用的列；由几道题测量的量表会合成一个变量。')}</p>
        <button type="button" className="btn primary" onClick={add}><Plus size={14} /> {L('Choose columns', '选择数据列')}</button>
      </div>
    );
  return (
    <div className="cal">
      <div className="cal-list">
        <button type="button" className="btn small" onClick={add}><Plus size={13} /> {L('Add', '添加变量')}</button>
        {p.sets.map((x) => {
          const m = state.get(x.id)!, v = m.values.filter((q) => q !== null);
          return (
            <button key={x.id} type="button" className={`set${x.id === s.id ? ' on' : ''}`} onClick={() => pick(x.id)} title={x.from.join(', ')}>
              <span className="n">{x.name}</span>
              {m.error ? <small className="bad">{L('check', '有问题')}</small> : <small>{Math.round((v.filter((q) => q > 0.5).length / v.length) * 100)}%</small>}
            </button>
          );
        })}
        <p className="hint" style={{ padding: '8px 8px 0' }}>{L('%: share of cases above 0.5', '百分比：隶属度大于 0.5 的案例占比')}</p>
        <label className="field likewise"><span>{L('Same numbers as', '算法与谁一致')}</span><Select value={p.options.odds} onChange={(v) => ctx.setOptions({ odds: v })} options={[{ value: 'r', label: L('R package QCA', 'R 软件包 QCA') }, { value: 'fsqca', label: L('Program fsQCA', 'fsQCA 软件') }]} /></label>
        <p className="hint" style={{ padding: '0 8px' }}>{L('The two place the outer anchors a little differently (0.950 or 0.953). Name the one you used in your paper.', '两者对两端锚点的取法略有不同（0.950 或 0.953）。论文里请写明用的是哪一种。')}</p>
      </div>
      <SetPage key={s.id} ctx={ctx} s={s} error={state.get(s.id)!.error} values={state.get(s.id)!.values} />
    </div>
  );
}
const free = (sets: SetDef[], name: string) => { let n = name.slice(0, 90); for (let k = 2; sets.some((s) => s.name === n); k++) n = `${name.slice(0, 90)} ${k}`; return n; };

function SetPage({ ctx, s, error, values }: { ctx: Ctx; s: SetDef; error?: Parameters<typeof Notes>[0]['list'][0]; values: (number | null)[] }) {
  const { p, setSets, dialog } = ctx, d = p.data!;
  const put = (o: Partial<SetDef>, label = L('Calibration', '校准'), merge?: string) => setSets(p.sets.map((x) => (x.id === s.id ? { ...x, ...o } : x)), label, merge);
  const gone = s.from.filter((f) => !d.columns.some((c) => c.name === f)), raw = useMemo(() => (gone.length ? [] : numbers(d, s).filter((x): x is number => x !== null)), [d, s]);
  const a = gone.length ? null : anchorsOf(d, s), pc = s.percentiles ?? PERCENT, al = useMemo(() => (gone.length ? null : alpha(d, s)), [d, s]), odd = useMemo(() => (gone.length ? [] : againstTheRest(d, s)), [d, s]);
  const turn = (l: string[]) => { const all = s.from.flatMap((n) => numbers(d, { from: [n] }).filter((v): v is number => v !== null)); put({ reverse: l.length ? l : undefined, scale: l.length ? (s.scale ?? { low: all.reduce((x, y) => Math.min(x, y)), high: all.reduce((x, y) => Math.max(x, y)) }) : undefined }, L('Reverse an item', '反向计分')); };
  const mean = raw.reduce((x, y) => x + y, 0) / raw.length, sd = Math.sqrt(raw.reduce((x, y) => x + (y - mean) ** 2, 0) / Math.max(1, raw.length - 1)), lo = raw.reduce((x, y) => Math.min(x, y), Infinity), hi = raw.reduce((x, y) => Math.max(x, y), -Infinity);
  const m = values.filter((v): v is number => v !== null), same = p.sets.filter((x) => x.id !== s.id && x.how === 'percentile' && JSON.stringify(x.percentiles ?? PERCENT) !== JSON.stringify(pc)).length;
  const how = (h: SetDef['how']) => {
    const o: Partial<SetDef> = { how: h };
    if (h === 'direct' && !s.anchors) { const q = anchorsOf(d, { ...s, how: 'percentile' })!, r = (v: number) => Number(v.toPrecision(4)); o.anchors = { full: r(q.full), cross: r(q.cross), out: r(q.out) }; }
    if (h === 'crisp' && s.threshold === undefined) o.threshold = Number((s.anchors?.cross ?? anchorsOf(d, { ...s, how: 'percentile' })!.cross).toPrecision(4));
    put(o);
  };
  const names = { full: L('Fully in (0.95)', '完全隶属（0.95）'), cross: L('Crossover (0.5)', '交叉点（0.5）'), out: L('Fully out (0.05)', '完全不隶属（0.05）') } as const;
  const [low, high] = [Number.isFinite(lo) ? lo : 1, Number.isFinite(hi) ? hi : 7];
  return (
    <div className="cal-main">
      <div className="top">
        <label className="field"><span>{L('Name of the set', '变量名称')}</span><TextInput value={s.name} onChange={(v) => { const n = v.trim(); if (!n) return; if (p.sets.some((x) => x.id !== s.id && x.name === n)) return toast(L('Another set has this name.', '已有同名变量。'), 'error'); put({ name: n.slice(0, 100) }, L('Rename', '重命名')); }} /></label>
        <button type="button" className="btn ghost" style={{ marginBottom: 9 }} onClick={() => setSets(p.sets.filter((x) => x.id !== s.id), L(`Remove ${s.name}`, `移除${s.name}`))}><Trash2 size={13} /> {L('Remove', '移除')}</button>
      </div>
      <div className="field">
        <span>{s.from.length > 1 ? L('Mean of these items (click one that is worded the other way round)', '由这些题目取均值（反向题请点一下）') : L('From the column', '来自数据列')}</span>
        <span className="chips">
          {s.from.map((f) => { const on = !!s.reverse?.includes(f); return s.from.length > 1 ? <button key={f} type="button" className={`chip${on ? ' on' : ''}`} aria-pressed={on} onClick={() => turn(on ? s.reverse!.filter((x) => x !== f) : [...(s.reverse ?? []), f])}>{f}{on && ` ↺`}</button> : <span key={f} className="chip still">{f}</span>; })}
          {s.reverse?.length && s.scale ? <span className="scale">{L('scale from', '量表从')} <NumberInput value={s.scale.low} onChange={(v) => v !== null && put({ scale: { ...s.scale!, low: v } })} /> {L('to', '到')} <NumberInput value={s.scale.high} onChange={(v) => v !== null && put({ scale: { ...s.scale!, high: v } })} /></span> : null}
          <button type="button" className="link small" onClick={() => dialog(<ColumnsDialog ctx={ctx} now={s.from} onClose={() => dialog(null)} onDone={(l) => { put({ from: l[0].from, reverse: undefined, scale: undefined }, L('Change the columns', '更换数据列')); dialog(null); }} />)}>{L('Change', '更换')}</button>
        </span>
      </div>
      {odd.length > 0 && <><Notes list={[{ level: 'warning', en: `${odd.join(', ')} runs against the other items. If it is worded the other way round, it has to be reversed before the mean is taken.`, zh: `${odd.join('、')} 与其他题目方向相反。如果是反向题，取均值前必须先反向计分。` }]} /><button type="button" className="btn small" style={{ marginBottom: 12 }} onClick={() => turn([...(s.reverse ?? []), ...odd])}>{L(`Reverse ${odd.join(', ')}`, `把 ${odd.join('、')} 反向计分`)}</button></>}
      {gone.length > 0 ? null : (
        <>
          <span className="how field"><span>{L('How to calibrate', '校准方式')}</span>
            <Segmented value={s.how} onChange={how} options={[{ value: 'percentile', label: L('Percentiles', '按百分位') }, { value: 'direct', label: L('Own anchors', '自定锚点') }, { value: 'crisp', label: L('0 or 1', '只分 0 和 1') }, { value: 'asis', label: L('Already 0–1', '已是隶属度') }]} />
          </span>
          {s.how === 'percentile' && <div className="anchors">{(['full', 'cross', 'out'] as const).map((k) => <label key={k} className="field"><span>{names[k]}</span><NumberInput value={pc[k]} min={0} max={100} step={5} suffix="%" onChange={(v) => v !== null && put({ percentiles: { ...pc, [k]: v } })} /><span className="under">= {a ? short(a[k]) : '–'}</span></label>)}</div>}
          {s.how === 'direct' && a && <div className="anchors">{(['full', 'cross', 'out'] as const).map((k) => <label key={k} className="field"><span>{names[k]}</span><NumberInput value={a[k]} onChange={(v) => v !== null && put({ anchors: { ...s.anchors!, [k]: v } })} /></label>)}</div>}
          {s.how === 'crisp' && <div className="anchors"><label className="field"><span>{L('1 from', '达到多少算 1')}</span><NumberInput value={s.threshold ?? null} onChange={(v) => v !== null && put({ threshold: v })} /></label></div>}
          {s.how === 'percentile' && same > 0 && <button type="button" className="link small" onClick={() => setSets(p.sets.map((x) => (x.how === 'percentile' ? { ...x, percentiles: pc } : x)), L('Same percentiles for all', '统一百分位'))}>{L(`Use ${pc.full}/${pc.cross}/${pc.out}% for all sets`, `所有变量都用 ${pc.full}/${pc.cross}/${pc.out}%`)}</button>}
          {error && <Notes list={[error]} />}
          {s.how !== 'asis' && raw.length > 0 && <Curve raw={raw} s={s} a={a} odds={ODDS[p.options.odds]} move={(k, v) => (s.how === 'crisp' ? put({ threshold: v }, undefined, `drag${s.id}`) : put({ how: 'direct', anchors: { ...a!, [k]: v } }, undefined, `drag${s.id}`))} />}
          <p className="stats">
            <span>N <b>{raw.length}</b></span><span>{L('mean', '均值')} <b>{short(mean)}</b></span><span>{L('SD', '标准差')} <b>{short(sd)}</b></span><span>{L('range', '范围')} <b>{short(low)} – {short(high)}</b></span>
            {al !== null && <span>{L('Cronbach’s α', '信度 α')} <b>{al.toFixed(2)}</b></span>}
            {!error && <span>{L('above 0.5', '隶属度大于 0.5')} <b>{m.filter((v) => v > 0.5).length}</b></span>}
            {!error && m.some((v) => v === 0.5) && <span>{L('exactly 0.5', '正好 0.5')} <b>{m.filter((v) => v === 0.5).length}</b></span>}
          </p>
          <label className="field"><span>{L('Why these anchors? (for the paper)', '为什么选这些锚点？（写论文时要交代）')}</span><TextInput value={s.reason ?? ''} placeholder={L('e.g. theory, an official limit, or percentiles because no outside standard exists', '例如：依据理论、官方标准，或因缺少外部标准而采用百分位')} onChange={(v) => put({ reason: v.slice(0, 5000) || undefined }, L('Note', '说明'))} /></label>
        </>
      )}
      {gone.length > 0 && <Notes list={[{ level: 'error', en: `The data no longer has ${gone.join(', ')}. Choose other columns.`, zh: `数据里已经没有 ${gone.join('、')}，请更换数据列。` }]} />}
    </div>
  );
}

/** Histogram of the values with the calibration curve; the anchors can be dragged */
function Curve({ raw, s, a, odds, move }: { odds: number; raw: number[]; s: SetDef; a: ReturnType<typeof anchorsOf>; move: (k: 'full' | 'cross' | 'out', v: number) => void }) {
  const W = 760, H = 270, l = 40, r = 40, t = 26, b = 34, ref = useRef<SVGSVGElement>(null), drag = useRef<'full' | 'cross' | 'out' | null>(null), frozen = useRef<[number, number] | null>(null);
  const marks = s.how === 'crisp' ? [['cross', s.threshold ?? 0] as const] : a ? ([['out', a.out], ['cross', a.cross], ['full', a.full]] as const) : [];
  const all = [...raw, ...marks.map((m) => m[1])], [mn, mx] = [all.reduce((x, y) => Math.min(x, y)), all.reduce((x, y) => Math.max(x, y))], pad = (mx - mn || 1) * 0.04;
  // While an anchor is dragged the axis stands still
  const [lo, hi] = frozen.current ?? [mn - pad, mx + pad];
  const X = (v: number) => l + ((v - lo) / (hi - lo)) * (W - l - r), Y = (v: number) => t + (1 - v) * (H - t - b);
  const kinds = new Set(raw).size, n = Math.min(30, Math.max(6, kinds <= 25 ? kinds * 2 - 1 : Math.round(Math.sqrt(raw.length) * 1.6))), bins = new Array<number>(n).fill(0), w = (hi - lo) / n;
  for (const v of raw) bins[Math.min(n - 1, Math.max(0, Math.floor((v - lo) / w)))]++;
  const top = Math.max(...bins), ok = a && ((a.full > a.cross && a.cross > a.out) || (a.full < a.cross && a.cross < a.out));
  const curve = s.how === 'crisp' ? `M${l} ${Y(0)}H${X(s.threshold ?? 0)}V${Y(1)}H${W - r}` : ok ? Array.from({ length: 121 }, (_, i) => { const v = lo + ((hi - lo) * i) / 120; return `${i ? 'L' : 'M'}${X(v).toFixed(1)} ${Y(calibrate(v, a, odds)).toFixed(1)}`; }).join('') : '';
  const at = (e: React.PointerEvent) => { const q = ref.current!.getBoundingClientRect(), x = ((e.clientX - q.left) / q.width) * W, v = lo + ((x - l) / (W - l - r)) * (hi - lo), step = 10 ** Math.floor(Math.log10((hi - lo) / 100)); return Number((Math.round(v / step) * step).toPrecision(6)); };
  const word = { full: L('fully in', '完全隶属'), cross: s.how === 'crisp' ? L('threshold', '阈值') : L('crossover', '交叉点'), out: L('fully out', '完全不隶属') };
  return (
    <svg ref={ref} className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={L('Distribution and calibration curve', '数据分布与校准曲线')}
      onPointerMove={(e) => drag.current && move(drag.current, at(e))} onPointerUp={() => ((drag.current = null), (frozen.current = null))} onPointerCancel={() => ((drag.current = null), (frozen.current = null))}>
      {bins.map((q, i) => q > 0 && <rect key={i} x={X(lo + i * w) + 0.5} width={Math.max(1, X(lo + (i + 1) * w) - X(lo + i * w) - 1)} y={Y((q / top) * 0.86)} height={Y(0) - Y((q / top) * 0.86)} fill="#cfdde4"><title>{L(`${q} cases`, `${q} 个案例`)}</title></rect>)}
      {[0, 0.5, 1].map((v) => <g key={v}><path d={`M${l} ${Y(v)}H${W - r}`} stroke="#d5dbe1" strokeWidth="0.7" strokeDasharray={v === 0.5 ? '4 3' : undefined} /><text x={l - 7} y={Y(v) + 4} fontSize="11" fill={SOFT} textAnchor="end">{v}</text></g>)}
      <path d={curve} fill="none" stroke={MAIN} strokeWidth="2.2" />
      {[mn, (mn + mx) / 2, mx].map((v, i) => <text key={i} x={X(v)} y={H - 10} fontSize="11" fill={SOFT} textAnchor="middle">{short(v)}</text>)}
      {marks.map(([k, v], i) => {
        // Labels of anchors close together stand on two lines
        const near = i > 0 && Math.abs(X(v) - X(marks[i - 1][1])) < 80;
        return (
          <g key={k} className="grab" onPointerDown={(e) => { e.preventDefault(); frozen.current = [lo, hi]; drag.current = k; ref.current!.setPointerCapture(e.pointerId); }}>
            <path d={`M${X(v)} ${t}V${Y(0)}`} stroke={WARM} strokeWidth="1.4" strokeDasharray={k === 'cross' ? undefined : '3 3'} />
            <path d={`M${X(v)} ${t}V${Y(0)}`} stroke="transparent" strokeWidth="16" />
            <circle cx={X(v)} cy={Y(s.how === 'crisp' ? 0.5 : k === 'full' ? 0.95 : k === 'cross' ? 0.5 : 0.05)} r="5" fill="#fff" stroke={WARM} strokeWidth="2" />
            <text x={Math.min(W - 34, Math.max(34, X(v)))} y={near && i % 2 ? 22 : 11} fontSize="11" fill={INK} textAnchor="middle">{word[k]}</text>
          </g>
        );
      })}
    </svg>
  );
}

function ColumnsDialog({ ctx, onClose, onDone, now }: { ctx: Ctx; onClose: () => void; onDone: (l: { name: string; from: string[] }[]) => void; now?: string[] }) {
  const { p } = ctx, d = p.data!, [on, set] = useState<string[]>(now ?? []), [name, setName] = useState('');
  const used = new Set(p.sets.flatMap((s) => s.from)), ideas = useMemo(() => suggestSets(d).filter((x) => !x.from.some((f) => used.has(f))), [d]), scales = ideas.filter((x) => x.from.length > 1);
  const stem = on.length > 1 ? on.reduce((a, b) => { let i = 0; while (i < a.length && a[i] === b[i]) i++; return a.slice(0, i); }).replace(/[\d_.\-\s]+$/, '') : '';
  const mean = () => onDone([{ name: name.trim() || stem || on[0], from: on }]);
  return (
    <Modal title={now ? L('Which columns?', '用哪些数据列？') : L('Choose columns', '选择数据列')} onClose={onClose} width={620}
      footer={now ? <button type="button" className="btn primary" disabled={!on.length} onClick={() => onDone([{ name: '', from: on }])}>{on.length > 1 ? L(`Use the mean of ${on.length} items`, `用这 ${on.length} 题的均值`) : L('Use this column', '用这一列')}</button> : (
        <>
          <button type="button" className="btn" disabled={on.length < 2} onClick={mean}>{L('One set from their mean', '合成一个变量（取均值）')}</button>
          <button type="button" className="btn primary" disabled={!on.length} onClick={() => onDone(on.map((n) => ({ name: n, from: [n] })))}>{on.length > 1 ? L(`${on.length} separate sets`, `各成一个变量（${on.length} 个）`) : L('Add', '添加')}</button>
        </>
      )}>
      {!now && ideas.length > 0 && (
        <div className="suggest">
          <p>{scales.length ? L(`These look like scales: ${scales.map((x) => `${x.name} (${x.from[0]}–${x.from.at(-1)})`).join(', ')}.`, `这些看起来是量表：${scales.map((x) => `${x.name}（${x.from[0]}–${x.from.at(-1)}）`).join('、')}。`) : L(`${ideas.length} columns with numbers are not used yet.`, `还有 ${ideas.length} 列数字没有用到。`)}</p>
          <button type="button" className="btn small primary" onClick={() => onDone(ideas)}>{scales.length ? L(`Make all ${ideas.length} sets, scales by their mean`, `一次建好全部 ${ideas.length} 个变量（量表取均值）`) : L('Add all', '全部添加')}</button>
        </div>
      )}
      <p className="hint">{L('Or tick the columns yourself.', '也可以自己勾选。')}</p>
      <div className="columns">
        {d.columns.map((c) => { const ok = isNumber(d, c.name); return <label key={c.name} className={ok ? '' : 'off'} title={ok ? c.name : L('Text, cannot be calibrated', '文字列，不能校准')}><input type="checkbox" disabled={!ok} checked={on.includes(c.name)} onChange={(e) => set(e.target.checked ? [...on, c.name] : on.filter((x) => x !== c.name))} /><span>{c.name}</span></label>; })}
      </div>
      {!now && on.length > 1 && <label className="field"><span>{L('Name, if you combine them', '合成后的名称')}</span><input className="input" value={name} placeholder={stem || on[0]} onChange={(e) => setName(e.target.value)} /></label>}
    </Modal>
  );
}
