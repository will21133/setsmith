// Pictures as SVG text: the same on the screen, in the saved file and in the Word report.
import type { NcaRow, Run, Side, SideResult } from './analysis.ts';
import { num, outcomeName, type Lang } from './report.ts';
import { escapeXml as x } from './xml.ts';
export const INK = '#1d2733', SOFT = '#66727f', LINE = '#d5dbe1', MAIN = '#1b5e78', WARM = '#c2571a';
const FONT = `font-family="-apple-system, 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', Arial, sans-serif"`;
const wide = (s: string, size: number) => [...s].reduce((w, c) => w + (c > '\u2e7f' ? 1 : /[iljt.,'()| ]/.test(c) ? 0.32 : /[A-Zmw~●]/.test(c) ? 0.7 : 0.55), 0) * size;
const cut = (s: string, size: number, room: number) => { if (wide(s, size) <= room) return s; let t = s; while (t.length > 1 && wide(t + '…', size) > room) t = t.slice(0, -1); return t + '…'; };
const text = (s: string, X: number, Y: number, o: { size?: number; fill?: string; at?: 'start' | 'middle' | 'end'; bold?: boolean; more?: string } = {}) => `<text x="${X}" y="${Y}" font-size="${o.size ?? 12}" fill="${o.fill ?? INK}" text-anchor="${o.at ?? 'start'}"${o.bold ? ' font-weight="600"' : ''} ${o.more ?? ''}>${x(s)}</text>`;
const wrap = (w: number, h: number, body: string, name: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${x(name)}" ${FONT}><rect width="${w}" height="${h}" fill="#ffffff"/>${body}</svg>`;

/** Filled circle: present. Crossed circle: absent. Large: core condition. */
export function sign(present: boolean, big: boolean, X: number, Y: number): string {
  const r = big ? 9 : 4.8;
  if (present) return `<circle cx="${X}" cy="${Y}" r="${r}" fill="${INK}"/>`;
  const d = r * 0.7, w = big ? 1.8 : 1.3;
  return `<g stroke="${INK}" stroke-width="${w}" fill="none"><circle cx="${X}" cy="${Y}" r="${r}"/><path d="M${X - d} ${Y - d}L${X + d} ${Y + d}M${X + d} ${Y - d}L${X - d} ${Y + d}"/></g>`;
}
export function configSvg(r: Run, l: Lang, sides: Side[] = ['yes', 'no']): string | null {
  const T = (en: string, zh: string) => (l === 'zh' ? zh : en), use = sides.map((s) => r[s]).filter((s) => s.paths.length);
  if (!use.length) return null;
  const stats = [T('Consistency', '一致性'), 'PRI', T('Raw coverage', '原始覆盖度'), T('Unique coverage', '唯一覆盖度')], whole = [T('Solution consistency', '总体一致性'), T('Solution coverage', '总体覆盖度')];
  const left = Math.min(230, Math.max(...[...r.names, ...stats, ...whole].map((n) => wide(n, 13))) + 34), col = 74, gap = 18, n = use.reduce((a, s) => a + s.paths.length, 0);
  const heads = use.map((s) => Math.max(s.paths.length * col, Math.min(260, wide(outcomeName(r, s.side), 13) + 16)));
  const W = Math.max(left + heads.reduce((a, b) => a + b, 0) + gap * (use.length - 1) + 14, 430), rh = 28, top = 66, H = top + (r.names.length + stats.length + whole.length) * rh + 58, end = W - 12;
  let b = `<path d="M12 12H${end}" stroke="${INK}" stroke-width="1.6"/>`, X = left;
  const rowY = (i: number) => top + i * rh + rh / 2;
  r.names.forEach((q, i) => (b += text(cut(q, 13, left - 22), 14, rowY(i) + 4.5, { size: 13 })));
  [...stats, ...whole].forEach((q, i) => (b += text(q, 14, rowY(r.names.length + i) + 4.5, { size: 12, fill: SOFT })));
  use.forEach((s, g) => {
    const w = heads[g], each = w / s.paths.length;
    b += text(cut(outcomeName(r, s.side), 13, w - 6), X + w / 2, 33, { size: 13, at: 'middle', bold: true }) + `<path d="M${X + 6} 41H${X + w - 6}" stroke="${SOFT}" stroke-width="0.8"/>`;
    s.paths.forEach((q, j) => {
      const cx = X + each * (j + 0.5);
      b += text(`${use.length > 1 ? (s.side === 'yes' ? 'S' : 'N') : ''}${q.label}`, cx, 58, { size: 12, at: 'middle' });
      q.part.term.forEach((v, i) => { if (v !== null) b += sign(v === 1, q.core[i], cx, rowY(i)); });
      [q.part.consistency, q.part.pri, q.part.coverage, q.part.unique].forEach((v, i) => (b += text(num(v), cx, rowY(r.names.length + i) + 4.5, { at: 'middle' })));
    });
    [s.model!.all.consistency, s.model!.all.coverage].forEach((v, i) => (b += text(num(v), X + w / 2, rowY(r.names.length + stats.length + i) + 4.5, { at: 'middle' })));
    X += w + gap;
  });
  for (const [i, w] of [[0, 1], [r.names.length, 0.7], [r.names.length + stats.length, 0.7], [r.names.length + stats.length + whole.length, 1.6]] as const) b += `<path d="M12 ${top + i * rh}H${end}" stroke="${INK}" stroke-width="${w}"/>`;
  const y = H - 36, note = [[true, true, T('core, present', '核心条件存在')], [false, true, T('core, absent', '核心条件缺失')], [true, false, T('peripheral, present', '边缘条件存在')], [false, false, T('peripheral, absent', '边缘条件缺失')]] as const;
  note.forEach(([p, c, t], i) => { const cx = 24 + (i % 2) * Math.max(150, W * 0.42), cy = y + Math.floor(i / 2) * 20; b += sign(p, c, cx, cy) .replace(/r="9"/, 'r="7"') + text(t, cx + 14, cy + 4, { size: 11, fill: SOFT }); });
  void n;
  return wrap(Math.round(W), H, b, T('Configuration table', '组态表'));
}

const ticks = (a: number, b: number) => { const raw = (b - a) / 4, p = 10 ** Math.floor(Math.log10(raw || 1)), s = [1, 2, 2.5, 5, 10].map((m) => m * p).find((v) => v >= raw * 0.99) ?? raw, out: number[] = []; for (let v = Math.ceil(a / s - 1e-9) * s; v <= b + s * 1e-6; v += s) out.push(Number(v.toPrecision(8))); return out; };
interface Dot { x: number; y: number; name: string; hot?: boolean }
function plot(dots: Dot[], box: { x0: number; x1: number; y0: number; y1: number }, labels: { x: string; y: string; title?: string }, over: (X: (v: number) => number, Y: (v: number) => number) => string, size: number): string {
  const W = size, H = size + (labels.title ? 16 : 0), l = 46, t = labels.title ? 30 : 14, r = 14, b = 42, w = W - l - r, h = H - t - b, X = (v: number) => l + ((v - box.x0) / (box.x1 - box.x0 || 1)) * w, Y = (v: number) => t + h - ((v - box.y0) / (box.y1 - box.y0 || 1)) * h;
  let s = labels.title ? text(cut(labels.title, 12.5, W - 20), l, 18, { size: 12.5, bold: true }) : '';
  for (const v of ticks(box.x0, box.x1)) s += `<path d="M${X(v)} ${t}V${t + h}" stroke="${LINE}" stroke-width="0.6"/>` + text(String(v), X(v), t + h + 15, { size: 10.5, fill: SOFT, at: 'middle' });
  for (const v of ticks(box.y0, box.y1)) s += `<path d="M${l} ${Y(v)}H${l + w}" stroke="${LINE}" stroke-width="0.6"/>` + text(String(v), l - 6, Y(v) + 3.5, { size: 10.5, fill: SOFT, at: 'end' });
  s += over(X, Y) + dots.map((d) => `<circle cx="${X(d.x).toFixed(1)}" cy="${Y(d.y).toFixed(1)}" r="${dots.length > 150 ? 2.6 : 3.6}" fill="${d.hot ? WARM : MAIN}" fill-opacity="0.72" stroke="#fff" stroke-width="0.6"><title>${x(d.name)}</title></circle>`).join('');
  s += `<path d="M${l} ${t}V${t + h}H${l + w}" stroke="${SOFT}" fill="none"/>` + text(cut(labels.x, 12, w), l + w / 2, H - 8, { at: 'middle' }) + text(cut(labels.y, 12, h), 12, t + h / 2, { at: 'middle', more: `transform="rotate(-90 12 ${t + h / 2})"` });
  return wrap(W, H, s, labels.title ?? `${labels.x} / ${labels.y}`);
}
/** Membership in a path or a solution against membership in the outcome. Cases below the diagonal speak against sufficiency. */
export function xySvg(r: Run, s: SideResult, inPath: number[], label: string, size = 380): string {
  return plot(inPath.map((v, i) => ({ x: v, y: s.y[i], name: `${r.cases[i]}: ${num(v, 2)}, ${num(s.y[i], 2)}`, hot: v > 0.5 && s.y[i] < 0.5 })), { x0: 0, x1: 1, y0: 0, y1: 1 }, { x: label, y: outcomeName(r, s.side) }, (X, Y) => `<path d="M${X(0)} ${Y(0)}L${X(1)} ${Y(1)}" stroke="${SOFT}" stroke-dasharray="4 3"/><path d="M${X(0.5)} ${Y(0)}V${Y(1)}M${X(0)} ${Y(0.5)}H${X(1)}" stroke="${SOFT}" stroke-width="0.6"/>`, size);
}
/** The empty corner above the ceiling lines */
export function ncaSvg(q: NcaRow, outcome: string, l: Lang, size = 280): string {
  const s = q.r.scope, d = num(q.r.cr.effect, 2);
  return plot(q.x.map((v, i) => ({ x: v, y: q.y[i], name: q.cases[i] })), s, { x: q.name, y: outcome, title: `${q.name}  d = ${d}` }, (X, Y) => {
    let path = `M${X(s.x0)} ${Y(s.y0)}`, last = s.y0;
    for (const [px, py] of q.r.peers) { path += `L${X(px)} ${Y(last)}L${X(px)} ${Y(py)}`; last = py; }
    path += `L${X(s.x1)} ${Y(last)}`;
    let line = '';
    const { slope: m, intercept: k } = q.r.cr;
    if (m !== null && k !== null && m > 0) { const clip = (v: number) => Math.min(s.x1, Math.max(s.x0, v)), a = clip((s.y0 - k) / m), b = clip((s.y1 - k) / m); if (b > a) line = `<path d="M${X(a)} ${Y(m * a + k)}L${X(b)} ${Y(m * b + k)}" stroke="${WARM}" stroke-width="1.8"/>`; }
    void l;
    return `<path d="${path}" fill="none" stroke="${SOFT}" stroke-width="1.2" stroke-dasharray="3 2"/>${line}`;
  }, size);
}
