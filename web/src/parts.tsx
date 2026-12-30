// Pieces the pages share: signs, tables, notes, copying.
import type { ReactNode } from 'react';
import { AlertTriangle, Copy, Info, OctagonAlert } from 'lucide-react';
import type { Note, Side } from '../../core/analysis.ts';
import type { Table } from '../../core/report.ts';
import { INK } from '../../core/figure.ts';
import { L, loc, t } from './i18n.ts';
import { Segmented, toast } from './ui.tsx';

export const copyText = (s: string) => navigator.clipboard?.writeText(s).then(() => toast(t('copied')), () => toast(t('copyFailed'), 'error'));

/** Filled: present. Crossed: absent. Large: core condition. */
export function Sign({ on, big = true, size = 20 }: { on: boolean; big?: boolean; size?: number }) {
  const r = big ? 8 : 4.4, d = r * 0.7;
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" role="img" aria-label={big ? (on ? L('core, present', '核心条件存在') : L('core, absent', '核心条件缺失')) : on ? L('peripheral, present', '边缘条件存在') : L('peripheral, absent', '边缘条件缺失')}>
      {on ? <circle cx="10" cy="10" r={r} fill={INK} /> : <g fill="none" stroke={INK} strokeWidth={big ? 1.6 : 1.2}><circle cx="10" cy="10" r={r} /><path d={`M${10 - d} ${10 - d}L${10 + d} ${10 + d}M${10 + d} ${10 - d}L${10 - d} ${10 + d}`} /></g>}
    </svg>
  );
}
export function Notes({ list }: { list: Note[] }) {
  if (!list.length) return null;
  return (
    <ul className="notes" style={{ maxWidth: 860 }}>
      {list.map((n, i) => (
        <li key={i} className={n.level === 'warning' ? 'warn' : n.level}>
          {n.level === 'error' ? <OctagonAlert size={14} /> : n.level === 'warning' ? <AlertTriangle size={14} /> : <Info size={14} />}
          <span>{loc(n)}</span>
        </li>
      ))}
    </ul>
  );
}
export function TableView({ x, cell }: { x: Table; cell?: (text: string, row: number, col: number) => ReactNode }) {
  // Tab-separated, so it pastes into Word and Excel as a table
  const tsv = [x.title, ...x.rows.map((r) => r.join('\t'))].join('\n');
  const nums = x.rows[0].map((_, j) => j > 0 && x.rows.slice(1).filter((r) => r[j]).every((r) => /^([−<>≥.\d–]|NN$|NA$)/.test(r[j])));
  return (
    <section className="result-table">
      <header>
        <h3>{x.title}</h3>
        <button type="button" className="icon-btn" title={L('Copy the table', '复制表格')} aria-label={L('Copy the table', '复制表格')} onClick={() => copyText(tsv)}>
          <Copy size={13} />
        </button>
      </header>
      <div className="table-wrap">
        <table className="table">
          <thead><tr>{x.rows[0].map((c, j) => <th key={j} className={nums[j] ? 'num' : ''}>{c}</th>)}</tr></thead>
          <tbody>{x.rows.slice(1).map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className={nums[j] ? 'num' : ''}>{cell?.(c, i, j) ?? c}</td>)}</tr>)}</tbody>
        </table>
      </div>
      {x.note && <p className="hint">{x.note}</p>}
    </section>
  );
}
export const SideSwitch = ({ side, set, name }: { side: Side; set: (s: Side) => void; name: string }) => (
  <span className="field">
    <span>{L('Explain', '解释什么')}</span>
    <Segmented value={side} onChange={set} options={[{ value: 'yes', label: name }, { value: 'no', label: L(`not ${name}`, `非${name}`) }]} />
  </span>
);
export const Svg = ({ text }: { text: string }) => <div dangerouslySetInnerHTML={{ __html: text }} />;
/** SVG as PNG with a white background, for Word and for saving */
export async function toPng(svg: string, scale = 3): Promise<{ data: string; w: number; h: number }> {
  const [, w, h] = svg.match(/width="([\d.]+)" height="([\d.]+)"/)!.map(Number), img = new Image();
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  await img.decode();
  const k = Math.min(scale, 8000 / Math.max(w, h)), c = document.createElement('canvas');
  c.width = Math.round(w * k); c.height = Math.round(h * k);
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  return { data: c.toDataURL('image/png').split(',')[1], w, h };
}
