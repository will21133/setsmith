// Set-theoretic analysis: calibration, necessity, truth table, minimisation. Pure functions; every result is compared
// with the R package QCA in tests/engine.test.ts.

export type Expect = 'present' | 'absent' | 'any';
/** One value for each condition: 1 present, 0 absent, null does not matter */
export type Term = (0 | 1 | null)[];

// ---------- Calibration ----------

export interface Anchors {
  /** Full membership, the point of maximum ambiguity, full non-membership */
  full: number;
  cross: number;
  out: number;
}
/** Direct method (Ragin 2008). `odds`: log odds at the outer anchors, ln 19 in the R package and 3 in Ragin's text. */
export function calibrate(x: number, a: Anchors, odds = Math.log(19)): number {
  const { full, cross, out } = a;
  if (full === cross || out === cross || full > cross !== cross > out) return NaN;
  if (x === cross) return 0.5;
  const upper = full > cross ? x > cross : x < cross;
  const k = upper ? odds / (full - cross) : odds / (cross - out);
  return 1 / (1 + Math.exp(-(x - cross) * k));
}
/** Quantile as R, Excel and SPSS users know it (type 7) */
export function quantile(values: number[], p: number): number {
  const v = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!v.length) return NaN;
  const h = (v.length - 1) * p, i = Math.floor(h);
  return v[i] + (h - i) * ((v[i + 1] ?? v[i]) - v[i]);
}

// ---------- Measures ----------

const sum = (v: ArrayLike<number>) => { let s = 0; for (let i = 0; i < v.length; i++) s += v[i]; return s; };
export const not = (v: number[]) => v.map((x) => 1 - x);
export interface Necessity { consistency: number; coverage: number; ron: number }
export function necessity(x: number[], y: number[]): Necessity {
  let both = 0, sx = 0, sy = 0, free = 0, open = 0;
  for (let i = 0; i < x.length; i++) { const m = Math.min(x[i], y[i]); both += m; sx += x[i]; sy += y[i]; free += 1 - x[i]; open += 1 - m; }
  return { consistency: both / sy, coverage: both / sx, ron: free / open };
}
export interface Sufficiency { consistency: number; pri: number; coverage: number }
export function sufficiency(x: number[], y: number[]): Sufficiency {
  let both = 0, sx = 0, sy = 0, amb = 0;
  for (let i = 0; i < x.length; i++) { const m = Math.min(x[i], y[i]); both += m; sx += x[i]; sy += y[i]; amb += Math.min(m, 1 - y[i]); }
  const d = sx - amb;
  return { consistency: both / sx, pri: d <= 1e-12 ? 0 : (both - amb) / d, coverage: both / sy };
}
export function membership(t: Term, data: number[][]): number[] {
  const n = data[0]?.length ?? 0, out = new Array<number>(n).fill(1);
  t.forEach((v, c) => { if (v !== null) for (let i = 0; i < n; i++) out[i] = Math.min(out[i], v ? data[c][i] : 1 - data[c][i]); });
  return out;
}
const union = (l: number[][], n: number) => { const o = new Array<number>(n).fill(0); for (const m of l) for (let i = 0; i < n; i++) o[i] = Math.max(o[i], m[i]); return o; };

// ---------- Truth table ----------

export interface Row {
  /** Number of the row as in fsQCA and R: 1 has every condition absent */
  id: number;
  config: (0 | 1)[];
  /** Which cases belong to it more than to any other (membership above 0.5) */
  cases: number[];
  consistency: number;
  pri: number;
  /** 1 and 0; null: too few cases, a logical remainder */
  out: 0 | 1 | null;
}
export interface TableOptions { frequency: number; consistency: number; pri: number; /** Rows decided by hand */ set?: Record<number, 0 | 1 | null> }
export interface TruthTable { rows: Row[]; remainders: number; /** Cases with exactly 0.5 somewhere belong to no row */ lost: number[] }

const EPS = 1e-9;
export function rowId(config: ArrayLike<number>): number { let n = 0; for (let i = 0; i < config.length; i++) n = n * 2 + config[i]; return n + 1; }
export const configOf = (id: number, k: number) => Array.from({ length: k }, (_, i) => (((id - 1) >> (k - 1 - i)) & 1) as 0 | 1);

/** The rows that have cases. `data` is one list of memberships for each condition. */
export function truthTable(data: number[][], y: number[], o: TableOptions): TruthTable {
  const k = data.length, n = y.length, at = new Map<number, number[]>(), lost: number[] = [];
  for (let i = 0; i < n; i++) {
    if (data.some((c) => c[i] === 0.5)) { lost.push(i); continue; }
    const id = rowId(data.map((c) => (c[i] > 0.5 ? 1 : 0)));
    at.set(id, [...(at.get(id) ?? []), i]);
  }
  const rows = [...at].sort((a, b) => a[0] - b[0]).map(([id, cases]): Row => {
    const config = configOf(id, k), s = sufficiency(membership(config, data), y);
    const auto = cases.length < o.frequency ? null : s.consistency >= o.consistency - EPS && s.pri >= o.pri - EPS ? 1 : 0;
    return { id, config, cases, consistency: s.consistency, pri: s.pri, out: o.set?.[id] !== undefined ? o.set[id] : auto };
  });
  return { rows, remainders: 2 ** k - rows.filter((r) => r.out !== null).length, lost };
}

// ---------- Minimisation ----------
// A term is two bit masks: which conditions matter, and which of these are present.
interface Cube { care: number; val: number }
const covers = (a: Cube, row: number) => ((row ^ a.val) & a.care) === 0;
const inside = (small: Cube, big: Cube) => (big.care & ~small.care) === 0 && ((small.val ^ big.val) & big.care) === 0;

/**
 * Prime implicants of `on` with the help of `free`: every largest term that touches no row of `off`.
 * Grown from each row to be explained, which stays fast when nearly all rows are remainders.
 */
function primes(on: number[], off: number[], k: number): Cube[] {
  const found = new Map<string, Cube>();
  for (const r of on) {
    if (found.size > 200_000) throw new TooMany();
    // Each contradicting row must differ from the term in at least one condition: minimal hitting sets
    const need = [...new Set(off.map((q) => q ^ r))];
    const sets = need.filter((a) => !need.some((b) => b !== a && (b & ~a) === 0)).sort((a, b) => bits(a) - bits(b));
    let l = [0];
    for (const d of sets) {
      const hit = l.filter((m) => m & d), miss = l.filter((m) => !(m & d)), more: number[] = [];
      for (const m of miss) for (let b = 0; b < k; b++) if (d & (1 << b)) { const c = m | (1 << b); if (!hit.some((h) => (h & ~c) === 0)) more.push(c); }
      const u = [...new Set(more)];
      l = [...hit, ...u.filter((a) => !u.some((b) => b !== a && (b & ~a) === 0))];
      if (l.length > 50_000) throw new TooMany();
    }
    for (const care of l) found.set(`${care},${r & care}`, { care, val: r & care });
  }
  return [...found.values()];
}
export class TooMany extends Error {
  constructor() { super('There are too many possible solutions. Use fewer conditions.'); }
}
const bits = (n: number) => { let c = 0; for (; n; n &= n - 1) c++; return c; };

/** Smallest sets of terms that explain every row. `more`: there are others that are as good, or a smaller one could not be ruled out in time. */
interface Covers { list: number[][]; more: boolean }
function covers_all(rows: number[], terms: Cube[], most = 200): Covers {
  if (!rows.length) return { list: [], more: false };
  const by = rows.map((r) => terms.map((t, i) => (covers(t, r) ? i : -1)).filter((i) => i >= 0));
  // Terms that a row cannot do without
  const must = [...new Set(by.filter((l) => l.length === 1).map((l) => l[0]))], given = new Set(must);
  // A row is explained as soon as another one with fewer possibilities is
  const open = by.filter((l) => !l.some((i) => given.has(i))).sort((x, y) => x.length - y.length), need: number[][] = [], sets: Set<number>[] = [];
  for (const l of open) { const own = new Set(l); if (!sets.some((q) => q.size <= own.size && [...q].every((i) => own.has(i)))) (need.push(l), sets.push(own)); }
  let list = [must], more = false;
  // Rows without a common term are separate questions
  while (need.length) {
    const part = [need.shift()!], seen = new Set(part[0]);
    for (let grown = true; grown; ) { grown = false; for (let i = need.length - 1; i >= 0; i--) if (need[i].some((t) => seen.has(t))) { need[i].forEach((t) => seen.add(t)); part.push(...need.splice(i, 1)); grown = true; } }
    const c = smallest(part, most);
    more ||= c.more || list.length * c.list.length > most;
    list = list.flatMap((x) => c.list.map((y) => [...x, ...y])).slice(0, most);
  }
  return { list, more };
}
function smallest(rows: number[][], most: number): Covers {
  rows = [...rows].sort((a, b) => a.length - b.length);
  const at = new Map<number, number[]>();
  rows.forEach((l, r) => l.forEach((t) => at.set(t, [...(at.get(t) ?? []), r])));
  // Take the term that explains most until all is explained: an upper limit
  const quick: number[] = [], left = new Set(rows.map((_, r) => r));
  while (left.size) { let best = -1, n = 0; for (const [t, l] of at) { const c = l.reduce((a, r) => a + Number(left.has(r)), 0); if (c > n) (best = t), (n = c); } quick.push(best); at.get(best)!.forEach((r) => left.delete(r)); }
  const times = new Int32Array(rows.length), out = new Map<number, true>(), found: number[][] = [];
  let steps = 0, size = 1, full = false;
  // Rows that share no term need one term each: a lower limit
  const limit = () => { const used = new Set<number>(); let n = 0; for (let r = 0; r < rows.length; r++) { if (times[r]) continue; let free = 0, shared = false; for (const t of rows[r]) if (!out.has(t)) { free++; if (used.has(t)) { shared = true; break; } } if (!free) return Infinity; if (!shared) { n++; for (const t of rows[r]) used.add(t); } } return n; };
  const go = (have: number[]) => {
    if (full || ++steps > 60_000) { full = true; return; }
    const low = limit();
    if (!low) { found.push([...have]); if (found.length >= most) full = true; return; }
    if (have.length + low > size) return;
    let pick = -1, few = Infinity;
    for (let r = 0; r < rows.length; r++) if (!times[r]) { let n = 0; for (const t of rows[r]) if (!out.has(t)) n++; if (n < few) (few = n), (pick = r); }
    // A term that was tried does not come back beside the next one, so that no set is found twice
    const tried: number[] = [];
    for (const t of rows[pick]) {
      if (out.has(t)) continue;
      for (const r of at.get(t)!) times[r]++;
      go([...have, t]);
      for (const r of at.get(t)!) times[r]--;
      out.set(t, true); tried.push(t);
      if (full) break;
    }
    for (const t of tried) out.delete(t);
  };
  for (size = limit(); size <= quick.length && !found.length && !full; size++) go([]);
  return found.length ? { list: found, more: full } : { list: [quick], more: true };
}

export interface Part extends Sufficiency { term: Term; unique: number; /** Cases above 0.5 in this term */ cases: number[] }
export interface Model { parts: Part[]; all: Sufficiency }
export interface Solution { models: Model[]; /** Rows without cases that were used */ helped: number[]; /** There are more solutions than these */ more: boolean }
export interface Solved {
  complex: Solution;
  parsimonious: Solution;
  intermediate: Solution;
  /** Which parsimonious model each intermediate one came from */
  from: number[];
}

const toTerm = (c: Cube, k: number): Term => Array.from({ length: k }, (_, i) => { const b = 1 << (k - 1 - i); return c.care & b ? (c.val & b ? 1 : 0) : null; });
function sortTerms(l: Cube[]) { return [...l].sort((a, b) => bits(a.care) - bits(b.care) || b.care - a.care || b.val - a.val); }

export function fit(terms: Term[], data: number[][], y: number[]): Model {
  const m = terms.map((t) => membership(t, data)), n = y.length, sy = sum(y), whole = union(m, n), all = sufficiency(whole, y);
  // Largest membership among the terms, how many have it, and the next one below: gives the union of all others at once
  const next = new Float64Array(n), many = new Int32Array(n);
  for (const x of m) for (let q = 0; q < n; q++) if (x[q] === whole[q]) many[q]++; else if (x[q] > next[q]) next[q] = x[q];
  const part = m.map((x, i): Part => {
    const s = sufficiency(x, y);
    let shared = 0;
    for (let q = 0; q < n; q++) shared += Math.min(x[q], y[q], x[q] === whole[q] && many[q] === 1 ? next[q] : whole[q]);
    return { term: terms[i], ...s, unique: m.length === 1 ? s.coverage : s.coverage - shared / sy, cases: x.map((v, q) => (v > 0.5 ? q : -1)).filter((q) => q >= 0) };
  });
  return { parts: part, all };
}

/** `never`: rows that may not be assumed to lead to the outcome */
export function solve(tt: TruthTable, data: number[][], y: number[], expect: Expect[], never: number[] = []): Solved | null {
  const k = data.length, num = (r: Row) => r.id - 1;
  const on = tt.rows.filter((r) => r.out === 1).map(num), off = [...new Set([...tt.rows.filter((r) => r.out === 0).map(num), ...never.map((r) => r - 1)])];
  if (!on.length) return null;
  const known = new Set([...on, ...off]), every = Array.from({ length: 2 ** k }, (_, i) => i), free = every.filter((i) => !known.has(i));
  const used = (l: Cube[]) => free.filter((r) => l.some((t) => covers(t, r))).map((r) => r + 1);
  const make = (l: Cube[][], more: boolean): Solution => {
    const seen = new Map(l.map((m) => [sortTerms(m).map((t) => `${t.care},${t.val}`).join(';'), sortTerms(m)]));
    const u = [...seen.values()].slice(0, 200);
    return { models: u.map((m) => fit(m.map((t) => toTerm(t, k)), data, y)), helped: used(u.flat()), more: more || seen.size > u.length };
  };
  const cTerms = primes(on, [...off, ...free], k), cc = covers_all(on, cTerms), cModels = cc.list.map((s) => s.map((i) => cTerms[i]));
  // Nothing contradicts: then nothing can be learned either
  const pTerms = primes(on, off, k), pc = covers_all(on, pTerms), pModels = pc.list.map((s) => s.map((i) => pTerms[i]));
  const good = expect.reduce((n, e, i) => (e === 'present' ? n | (1 << (k - 1 - i)) : n), 0), bad = expect.reduce((n, e, i) => (e === 'absent' ? n | (1 << (k - 1 - i)) : n), 0);
  const iModels: Cube[][] = [], from: number[] = [];
  let more = cc.more || pc.more;
  const put = (m: Cube[], p: number) => { iModels.push(m); from.push(p); }, asked = new Set<string>();
  for (const c of cModels) pModels.forEach((p, pi) => {
    const between: Cube[] = [];
    for (const a of c) for (const b of p) {
      if (!inside(a, b)) continue;
      // What speaks against the expectation goes, unless the parsimonious term has it as well: only easy counterfactuals
      const against = (a.val & bad) | (~a.val & a.care & good), care = (a.care & ~against) | b.care;
      between.push({ care, val: a.val & care });
    }
    // The remainders among these are the easy counterfactuals. With their help the table is minimised once more.
    const easy = new Set(free.filter((r) => between.some((t) => covers(t, r)))), key = [...easy].join();
    // Pairs that allow the same remainders have the same answer
    if (asked.has(key)) return;
    if (asked.size >= 60) { more = true; return; }
    asked.add(key);
    const u = primes(on, [...off, ...free.filter((r) => !easy.has(r))], k), found = covers_all(on, u);
    more ||= found.more;
    for (const s of found.list) put(s.map((i) => u[i]), pi);
  });
  const i = make(iModels, more), keys = new Map<string, number>();
  iModels.forEach((m, j) => { const q = sortTerms(m).map((t) => `${t.care},${t.val}`).join(';'); if (!keys.has(q)) keys.set(q, from[j]); });
  return { complex: make(cModels, cc.more), parsimonious: make(pModels, pc.more), intermediate: i, from: [...keys.values()] };
}

/** Core conditions stand in the parsimonious solution too, the others are peripheral (Fiss 2011). */
export function core(t: Term, parsimonious: Model): boolean[] {
  const own = parsimonious.parts.filter((p) => p.term.every((v, i) => v === null || v === t[i]));
  return t.map((v, i) => v !== null && own.some((p) => p.term[i] !== null));
}
export const write = (t: Term, names: string[], and = '*') => t.map((v, i) => (v === null ? '' : (v ? '' : '~') + names[i])).filter(Boolean).join(and) || '1';
