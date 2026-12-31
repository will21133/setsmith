// The project: what is to be explained on the left, the steps of the analysis as tabs.
import { Boundary } from './Boundary.tsx';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Bot, ChevronDown, Database, Download, FileText, Grid3x3, Home as HomeIcon, Languages, Plug, Plus, Redo2, ShieldCheck, SlidersHorizontal, Table2, Undo2, Lock } from 'lucide-react';
import { emptyAnalysis, newId, type Analysis, type Change, type Options, type Project, type SetDef } from '../../core/model.ts';
import { ncaRows, suspectCodes, waiting, withCaseNames, type Note, type Run, type Side } from '../../core/analysis.ts';
import { configSvg, ncaSvg, xySvg } from '../../core/figure.ts';
import { membership } from '../../core/qca.ts';
import type { Expect } from '../../core/qca.ts';
import { api, fileBase64 } from './api.ts';
import { errText, getLang, L, setLang, t, useLang } from './i18n.ts';
import { clearToasts, Confirm, Menu, Select, toast } from './ui.tsx';
import { useProject, useProjectState, type ProjectState } from './state.ts';
import { AIDialog, Logo, savedToast } from './dialogs.tsx';
import { ask, useJob, type Job } from './calc.ts';
import { Sign, toPng } from './parts.tsx';
import { CalibrationPage } from './Calibration.tsx';
import { ConfigPage, DataPage, NecessityPage, ReportPage, RobustPage, TruthPage } from './Pages.tsx';
import { DesktopLink, ONLINE } from './online.tsx';

export type View = 'data' | 'sets' | 'necessity' | 'truth' | 'config' | 'robust' | 'report';
export interface Ctx {
  p: Project;
  a: Analysis;
  job: Job<Run>;
  /** What is still to be chosen before anything can be calculated */
  wait: Note | null;
  side: Side;
  setSide: (s: Side) => void;
  apply: (c: Change, label?: string, merge?: string) => boolean;
  change: (a: Analysis, label: string, merge?: string) => void;
  setSets: (s: SetDef[], label: string, merge?: string) => void;
  setOptions: (o: Partial<Options>) => void;
  dialog: (d: ReactNode) => void;
  exportFile: (kind: string) => void;
  importFile: () => void;
  go: (v: View) => void;
}

export function Workspace({ id, onClose }: { id: string; onClose: () => void }) {
  useLang();
  const { state, error } = useProjectState(id);
  if (error) return <div className="center-msg"><p className="error">{error}</p><button type="button" className="btn" onClick={onClose}>{L('All projects', '所有项目')}</button></div>;
  if (!state) return <div className="center-msg muted">{L('Loading…', '载入中…')}</div>;
  return <Loaded s={state} onClose={onClose} />;
}

function Loaded({ s, onClose }: { s: ProjectState; onClose: () => void }) {
  useProject(s);
  const p = s.project;
  // Page and analysis survive a reload
  const where = useMemo((): { view?: View; aid?: string } => { try { return JSON.parse(sessionStorage.getItem(`where:${s.id}`) ?? '{}'); } catch { return {}; } }, [s.id]);
  const [view, go] = useState<View>(() => (!p.data ? 'data' : (where.view ?? (!p.sets.length ? (suspectCodes(p.data).length ? 'data' : 'sets') : waiting(p, p.analyses[0] ?? emptyAnalysis()) ? 'sets' : 'config'))));
  const [aid, setAid] = useState<string | null>(where.aid ?? null), [side, setSide] = useState<Side>('yes'), [dialogNode, dialog] = useState<ReactNode>(null), fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => { try { sessionStorage.setItem(`where:${s.id}`, JSON.stringify({ view, aid })); } catch { /* not important */ } clearToasts(); }, [s.id, view, aid]);
  const blank = useMemo(() => emptyAnalysis(L('Analysis 1', '分析 1')), []), a = p.analyses.find((x) => x.id === aid) ?? p.analyses[0] ?? blank;
  const wait = waiting(p, a), job = useJob('run', p, a, 'yes', !wait);
  useEffect(() => { s.onExternal = () => toast(L('Updated by an AI assistant or another window', '已由 AI 助手或另一个窗口更新')); return () => { s.onExternal = undefined; }; }, [s]);

  const apply = useCallback((c: Change, label = '', merge?: string) => s.apply(c, label, merge), [s]);
  const change = useCallback((x: Analysis, label: string, merge?: string) => void s.apply({ upsert: [x] }, label, merge), [s]);
  const setSets = useCallback((sets: SetDef[], label: string, merge?: string) => void s.apply({ set: { sets } }, label, merge), [s]);
  const setOptions = useCallback((o: Partial<Options>) => void s.apply({ set: { options: { ...s.project.options, ...o } } }, L('Settings', '设置')), [s]);
  // Files are made from what is saved, so wait until it is
  const saved = async () => { for (let i = 0; s.status === 'saving' && i < 100; i++) await new Promise((r) => setTimeout(r, 50)); };

  const exportFile = async (kind: string) => {
    try {
      await saved();
      const l = getLang();
      if (kind !== 'project' && wait) return toast(L(wait.en, wait.zh), 'error');
      const base = p.analyses.length > 1 ? `${p.name} ${a.name}` : p.name;
      if (kind === 'png') {
        const svg = configSvg(await ask('run', p, a).answer, l);
        if (!svg) return toast(L('There is no solution to draw.', '没有解，无法画组态表。'), 'error');
        return savedToast(await api.saveImage({ fileName: `${base} ${L('configurations', '组态表')}`, png: (await toPng(svg, 4)).data }));
      }
      const pictures: { title: string; data: string; w: number; h: number }[] = [];
      if (kind === 'docx') {
        const r = await ask('run', p, a).answer;
        for (const k of ['yes', 'no'] as const) if (r[k].paths.length) { const m = r[k].paths.map((q) => membership(q.part.term, r.data)); pictures.push({ title: L(`Cases in the solution for ${k === 'yes' ? '' : '~'}${r.outcome}`, `${k === 'yes' ? '' : '~'}${r.outcome}的解与案例分布`), ...(await toPng(xySvg(r, r[k], r.y.map((_, i) => Math.max(...m.map((q) => q[i]))), L('Membership in the solution', '对解的隶属度')))) }); }
        for (const q of ncaRows({ ...p, options: { ...p.options, permutations: 0 } }, a, 'yes')) pictures.push({ title: L(`NCA: ${q.name}`, `NCA：${q.name}`), ...(await toPng(ncaSvg(q, r.outcome, l, 320))) });
      }
      savedToast(await api.export(s.id, { kind, lang: l, analysis: a.id, pictures }));
    } catch (e) {
      toast(errText(e), 'error');
    }
  };

  const importData = async (f: File) => {
    try {
      const { data } = await api.readData(f.name, await fileBase64(f));
      // A project that has no name of its own yet takes that of the file
      const own = /^(New project|新项目|新建项目)( \(?\d+\)?)?$/.test(p.name) ? { name: data.source.replace(/\.[^.]+$/, '').slice(0, 200) || p.name } : {};
      const next = withCaseNames(data, p.data);
      apply({ set: { data: next, ...own } }, L('Import data', '导入数据'));
      const n = data.columns[0]?.values.length ?? 0, sus = suspectCodes(next);
      if (sus.length) (go('data'), toast(L(`Check first: ${sus.map((x) => x.code).join(', ')} may be a code for missing values`, `请先检查：${sus.map((x) => x.code).join('、')} 可能是缺失值代码`), 'error'));
      else { toast(L(`${n} cases, ${data.columns.length} columns`, `${n} 个案例，${data.columns.length} 列`)); if (!p.sets.length) go('sets'); }
    } catch (e) {
      toast(errText(e), 'error');
    }
  };

  const ctx: Ctx = { p, a, job, wait, side, setSide, apply, change, setSets, setOptions, dialog, exportFile: (k) => void exportFile(k), importFile: () => fileRef.current?.click(), go };

  useEffect(() => {
    const cmd = (c: string) => {
      if (c === 'undo') s.undo();
      else if (c === 'redo') s.redo();
      else if (c === 'import') fileRef.current?.click();
      else if (c === 'exportResults') void exportFile('docx');
      else if (c === 'exportProject') void exportFile('project');
    };
    (window as any).__setsmithEditor = cmd;
    const key = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable || document.querySelector('.modal')) return;
      const mod = e.metaKey || e.ctrlKey, k = e.key.toLowerCase();
      if (mod && k === 'z') (e.preventDefault(), e.shiftKey ? s.redo() : s.undo());
      else if (mod && k === 'y') (e.preventDefault(), s.redo());
    };
    window.addEventListener('keydown', key);
    return () => { window.removeEventListener('keydown', key); (window as any).__setsmithEditor = undefined; };
  });

  const tabs: { id: View; label: string; icon: ReactNode }[] = [
    { id: 'data', label: L('Data', '数据'), icon: <Database size={14} /> },
    { id: 'sets', label: L('Calibration', '校准'), icon: <SlidersHorizontal size={14} /> },
    { id: 'necessity', label: L('Necessity', '必要性'), icon: <Lock size={14} /> },
    { id: 'truth', label: L('Truth table', '真值表'), icon: <Table2 size={14} /> },
    { id: 'config', label: L('Configurations', '组态'), icon: <Grid3x3 size={14} /> },
    { id: 'robust', label: L('Robustness', '稳健性'), icon: <ShieldCheck size={14} /> },
    { id: 'report', label: L('Report', '报告'), icon: <FileText size={14} /> },
  ];
  return (
    <div className="ws" onDragOver={(e) => e.dataTransfer.types.includes('Files') && e.preventDefault()} onDrop={(e) => { if (!e.dataTransfer.files.length) return; e.preventDefault(); void importData(e.dataTransfer.files[0]); }}>
      <header className="topbar">
        <button type="button" className="icon-btn" title={L('All projects', '所有项目')} aria-label={L('All projects', '所有项目')} onClick={onClose}><HomeIcon size={15} /></button>
        <Logo small />
        <ProjectName p={p} apply={apply} />
        <button type="button" className="icon-btn" title={`${L('Undo', '撤销')}${s.undoLabel ? ': ' + s.undoLabel : ''}`} aria-label={L('Undo', '撤销')} disabled={!s.canUndo} onClick={() => s.undo()}><Undo2 size={15} /></button>
        <button type="button" className="icon-btn" title={L('Redo', '重做')} aria-label={L('Redo', '重做')} disabled={!s.canRedo} onClick={() => s.redo()}><Redo2 size={15} /></button>
        <span className={`save-status ${s.status}`}>{s.status === 'saving' ? L('Saving…', '保存中…') : s.status === 'error' ? t('saveFailed') : L('Saved', '已保存')}</span>
        <span className="spacer" />
        {ONLINE ? <DesktopLink app="setsmith" className="btn ghost" size={14} /> : (<button type="button" className="btn ghost" onClick={() => dialog(<AIDialog onClose={() => dialog(null)} />)}><Plug size={14} /> {L('Connect AI', '连接 AI')}</button>)}
        <Menu align="right" trigger={(open) => <button type="button" className="btn ghost" onClick={open}><Download size={14} /> {L('Export', '导出')}</button>}
          items={[
            { label: L('Report with all tables and plots (Word)', '报告：文字、全部表格和图（Word）'), run: () => ctx.exportFile('docx') },
            { label: L('All tables (Excel)', '所有表格（Excel）'), run: () => ctx.exportFile('xlsx') },
            { label: L('Configuration table (PNG, high resolution)', '组态表（PNG，高分辨率）'), run: () => ctx.exportFile('png') },
            { label: L('Configuration table (SVG, editable)', '组态表（SVG，可编辑）'), run: () => ctx.exportFile('svg') },
            { label: L('Memberships of all cases (CSV)', '所有案例的隶属度（CSV）'), run: () => ctx.exportFile('memberships') },
            { label: L('R script (QCA, NCA)', 'R 脚本（QCA、NCA）'), run: () => ctx.exportFile('r') },
            { label: L('Project file (.setsmith)', '项目文件（.setsmith）'), run: () => ctx.exportFile('project') },
          ]} />
        <button type="button" className="icon-btn" title={L('Language: 中文', '语言：English')} aria-label={L('Language', '语言')} onClick={() => setLang(getLang() === 'zh' ? 'en' : 'zh')}><Languages size={15} /></button>
      </header>
      <div className="ws-body">
        <Setup ctx={ctx} />
        <main className="main">
          <nav className="tabs" role="tablist">{tabs.map((x) => <button key={x.id} type="button" role="tab" aria-selected={view === x.id} className={`tab${view === x.id ? ' on' : ''}`} onClick={() => go(x.id)}>{x.icon}{x.label}</button>)}</nav>
          {view !== 'data' && view !== 'sets' && <AnalysisBar p={p} a={a} apply={apply} pick={setAid} dialog={dialog} />}
          <div className="view">
            <Boundary key={`${view}${a.id}`}>
              {view === 'data' || !p.data ? <DataPage ctx={ctx} /> : view === 'sets' ? <CalibrationPage ctx={ctx} /> : view === 'necessity' ? <NecessityPage ctx={ctx} /> : view === 'truth' ? <TruthPage ctx={ctx} /> : view === 'config' ? <ConfigPage ctx={ctx} /> : view === 'robust' ? <RobustPage ctx={ctx} /> : <ReportPage ctx={ctx} />}
            </Boundary>
          </div>
        </main>
      </div>
      <input ref={fileRef} type="file" accept=".csv,.tsv,.txt,.xlsx,.sav,.zsav" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void importData(f); }} />
      {dialogNode}
    </div>
  );
}

// ---------- Outcome and conditions ----------

function Setup({ ctx }: { ctx: Ctx }) {
  const { p, a, change } = ctx;
  const again = { rows: { yes: {}, no: {} }, choice: { yes: 0, no: 0 } };
  const outcome = (v: string) => change({ ...a, ...again, outcome: v || null, conditions: a.conditions.filter((c) => c !== v) }, L('Outcome', '结果变量'));
  const toggle = (id: string, on: boolean) => {
    if (on && a.conditions.length >= 12) return toast(L('At most 12 conditions.', '最多 12 个条件。'), 'error');
    // Conditions keep the order of the list
    const l = on ? [...a.conditions, id] : a.conditions.filter((c) => c !== id);
    change({ ...a, ...again, conditions: p.sets.filter((s) => l.includes(s.id)).map((s) => s.id) }, L('Conditions', '条件变量'));
  };
  const expect = (id: string, e: Expect) => change({ ...a, choice: { yes: 0, no: 0 }, expect: { ...a.expect, [id]: e } }, L('Expectation', '理论预期'));
  const rest = p.sets.filter((s) => s.id !== a.outcome);
  return (
    <aside className="sidebar">
      <div className="setup">
        <div className="side-head">{L('Outcome', '结果变量')}</div>
        {p.sets.length ? <div className="pad"><Select value={a.outcome ?? ''} onChange={outcome} options={[{ value: '', label: L('Choose…', '请选择…') }, ...p.sets.map((s) => ({ value: s.id, label: s.name }))]} /></div> : <p className="hint">{L('Sets appear here after the calibration.', '校准之后，变量会出现在这里。')}</p>}
        {p.sets.length > 0 && a.outcome && (
          <>
            <div className="side-head"><span>{L('Conditions', '条件变量')}</span><span className="spacer" />{a.conditions.length > 0 && <span title={L('What theory expects of the condition for the outcome', '理论上，这个条件怎样有利于结果出现')}>{L('Expected', '理论预期')}</span>}</div>
            {rest.map((s) => { const on = a.conditions.includes(s.id), e = a.expect[s.id] ?? 'any'; return (
              <div key={s.id} className="cond">
                <label title={s.name}><input type="checkbox" checked={on} onChange={(q) => toggle(s.id, q.target.checked)} /><span className="name">{s.name}</span></label>
                {on && <span className="expect" role="radiogroup" aria-label={L(`Expectation for ${s.name}`, `${s.name}的理论预期`)}>{([['present', L('Its presence should favour the outcome', '存在时应有利于结果'), <Sign key="p" on size={13} />], ['absent', L('Its absence should favour the outcome', '缺失时应有利于结果'), <Sign key="a" on={false} size={13} />], ['any', L('No expectation', '没有预期，两种都可能'), <span key="n">–</span>]] as const).map(([v, title, icon]) => <button key={v} type="button" role="radio" aria-checked={e === v} aria-label={title} title={title} className={e === v ? 'on' : ''} onClick={() => expect(s.id, v)}>{icon}</button>)}</span>}
              </div>
            ); })}
            {!rest.length && <p className="hint">{L('Add more sets on the calibration page.', '请在“校准”页再添加变量。')}</p>}
            {a.conditions.length > 0 && <p className="hint">{L('Expectations shape the intermediate solution: rows without cases may only be used in line with them.', '理论预期决定中间解：没有案例的组合，只有符合预期时才会被利用。')}</p>}
            {a.conditions.length > 7 && <p className="hint">{L(`${a.conditions.length} conditions are many. 4 to 7 are usual.`, `${a.conditions.length} 个条件偏多，常见的是 4～7 个。`)}</p>}
          </>
        )}
      </div>
    </aside>
  );
}

function ProjectName({ p, apply }: { p: Project; apply: Ctx['apply'] }) {
  const [v, setV] = useState(p.name), [editing, setEditing] = useState(false);
  useEffect(() => { if (!editing) setV(p.name); }, [p.name, editing]);
  return (
    <input className="project-title" value={v} aria-label={L('Project name', '项目名称')} title={p.name}
      style={{ width: `calc(${Math.min(48, Math.max(10, [...v].reduce((n, ch) => n + (/[　-鿿＀-￯]/.test(ch) ? 2 : 1), 0) + 2))}ch + 12px)` }}
      onFocus={() => setEditing(true)} onChange={(e) => setV(e.target.value)}
      onBlur={() => { setEditing(false); const n = v.trim(); if (n && n !== p.name) apply({ set: { name: n.slice(0, 200) } }, L('Rename', '重命名')); else setV(p.name); }}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === 'Escape') (e.target as HTMLInputElement).blur(); }} />
  );
}

// ---------- Several analyses in one project ----------

function AnalysisBar({ p, a, apply, pick, dialog }: { p: Project; a: Analysis; apply: Ctx['apply']; pick: (id: string) => void; dialog: (d: ReactNode) => void }) {
  const [renaming, setRenaming] = useState<string | null>(null);
  const start = (x: Analysis, label: string) => { apply({ upsert: [x] }, label); pick(x.id); setRenaming(x.id); };
  const free = (f: (k: number) => string) => { for (let k = 1; ; k++) if (!p.analyses.some((x) => x.name === f(k))) return f(k); };
  return (
    <div className="model-bar">
      {p.analyses.map((x) => renaming === x.id ? (
        <input key={x.id} className="input model-name" autoFocus defaultValue={x.name} onFocus={(e) => e.target.select()}
          onBlur={(e) => { const n = e.target.value.trim(); setRenaming(null); if (n && n !== x.name) { if (p.analyses.some((y) => y.name === n)) toast(L('Another analysis has this name.', '已有同名分析。'), 'error'); else apply({ upsert: [{ ...x, name: n.slice(0, 200) }] }, L('Rename', '重命名')); } }}
          onKeyDown={(e) => (e.key === 'Enter' || e.key === 'Escape') && (e.target as HTMLInputElement).blur()} />
      ) : (
        <span key={x.id} className={`model-tab${x.id === a.id ? ' on' : ''}`}>
          <button type="button" className="model-pick" onClick={() => pick(x.id)} onDoubleClick={() => setRenaming(x.id)} title={x.createdBy ? `${x.name} · ${x.createdBy}` : x.name}>{x.name}{x.createdBy && <Bot size={11} className="ai-ico" />}</button>
          {x.id === a.id && <Menu trigger={(open) => <button type="button" className="icon-btn tiny" aria-label={L('Options', '选项')} onClick={open}><ChevronDown size={12} /></button>} items={[
            { label: L('Duplicate, to try a change', '复制一份再改'), run: () => { const { createdBy: _, ...y } = x; start({ ...y, id: newId(), name: free((k) => `${x.name} ${L('copy', '副本')}${k > 1 ? ` ${k}` : ''}`) }, L('Duplicate', '复制')); } },
            { label: L('Rename', '重命名'), run: () => setRenaming(x.id) },
            { label: t('delete'), danger: true, run: () => dialog(<Confirm title={L(`Delete “${x.name}”?`, `删除“${x.name}”？`)} danger onClose={() => dialog(null)} onConfirm={() => apply({ remove: [x.id] }, L('Delete', '删除'))} />) },
          ]} />}
        </span>
      ))}
      <button type="button" className="icon-btn" title={L('New analysis with the same sets', '用同样的变量新建一个分析')} aria-label={L('New analysis', '新建分析')} onClick={() => start(emptyAnalysis(free((k) => `${L('Analysis', '分析')} ${k}`)), L('New analysis', '新建分析'))}><Plus size={14} /></button>
    </div>
  );
}
