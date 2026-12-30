// Results that follow the project: every change is calculated again in the background.
import { useEffect, useRef, useState } from 'react';
import type { NcaRow, Run, Side, Variant } from '../../core/analysis.ts';
import type { Analysis, Data, Project } from '../../core/model.ts';
import type { Kind, Reply, Request } from './worker.ts';

type Value = { run: Run; nca: NcaRow[]; robust: Variant[] };
export interface Job<T> { value: T | null; error: { message: string; zh?: string } | null; /** An answer to the present question is still on its way */ running: boolean }

let seq = 0;
/** One question to a worker of its own, which ends with the answer */
export function ask<K extends Kind>(kind: K, project: Project, analysis: Analysis, side: Side = 'yes'): { answer: Promise<Value[K]>; stop: () => void } {
  const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }), id = ++seq;
  const answer = new Promise<Value[K]>((ok, fail) => {
    w.onmessage = (e: MessageEvent<Reply>) => { w.terminate(); if (e.data.ok) ok(e.data.value as Value[K]); else fail({ message: e.data.en, zh: e.data.zh }); };
    w.onerror = (e) => { w.terminate(); fail({ message: e.message || 'The calculation stopped unexpectedly.', zh: '计算意外中断。' }); };
  });
  w.postMessage({ id, kind, project, analysis, side } satisfies Request);
  return { answer, stop: () => w.terminate() };
}
/** What the numbers depend on; names of the analysis, notes and reasons do not matter */
const keyOf = (kind: Kind, p: Project, a: Analysis, side: Side) => JSON.stringify([kind, side, p.sets.map(({ reason: _, ...s }) => s), { ...a, name: '', notes: '' }, p.options]);
const kept: { data: Data | null; key: string; value: unknown }[] = [];
export function useJob<K extends Kind>(kind: K, p: Project, a: Analysis | undefined, side: Side = 'yes', on = true): Job<Value[K]> {
  const key = a && on ? keyOf(kind, p, a, side) : '', data = p.data;
  const [st, set] = useState<{ key: string; data: Data | null; value: Value[K] | null; error: Job<Value[K]>['error'] } | null>(null), last = useRef<Value[K] | null>(null);
  const hit = key ? kept.find((x) => x.key === key && x.data === data) : undefined;
  useEffect(() => {
    if (!key || !a || hit) return;
    let live = true, stop = () => {};
    // A short pause, so that typing and dragging do not start a calculation at every step
    const timer = setTimeout(() => {
      const q = ask(kind, p, a, side); stop = q.stop;
      q.answer.then((value) => { if (!live) return; kept.push({ data, key, value }); if (kept.length > 12) kept.shift(); set({ key, data, value, error: null }); }, (error) => live && set({ key, data, value: null, error }));
    }, 60);
    return () => { live = false; clearTimeout(timer); stop(); };
  }, [key, data]);
  const now = hit ? { value: hit.value as Value[K], error: null } : st && st.key === key && st.data === data ? st : null;
  if (now) last.current = now.value;
  return now ? { value: now.value, error: now.error, running: false } : { value: key ? last.current : null, error: null, running: !!key };
}
