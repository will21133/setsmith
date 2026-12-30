// Calculations run here, so that the interface stays responsive.
import { ncaRows, robustness, run, type Side } from '../../core/analysis.ts';
import type { Analysis, Project } from '../../core/model.ts';

export type Kind = 'run' | 'nca' | 'robust';
export interface Request { id: number; kind: Kind; project: Project; analysis: Analysis; side: Side }
export type Reply = { id: number; ok: true; value: unknown } | { id: number; ok: false; en: string; zh?: string };

self.onmessage = (e: MessageEvent<Request>) => {
  const q = e.data, post = (r: Reply) => (self as unknown as { postMessage: (x: Reply) => void }).postMessage(r);
  try {
    post({ id: q.id, ok: true, value: q.kind === 'run' ? run(q.project, q.analysis) : q.kind === 'nca' ? ncaRows(q.project, q.analysis, q.side) : robustness(q.project, q.analysis, q.side) });
  } catch (err) {
    const x = err as { message?: string; zh?: string };
    post({ id: q.id, ok: false, en: x.message ?? String(err), zh: x.zh });
  }
};
