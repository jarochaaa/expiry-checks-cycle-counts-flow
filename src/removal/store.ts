import { useSyncExternalStore } from 'react';
import { PRODUCTS } from '../data';
import type { ProductId } from '../data';

/** Today in the prototype: dates before this one are expired. */
export const TODAY = '04/12/2026';
export const REASONS = ['Product Expired', 'Donation', 'Product Damaged', 'Supplier Return', 'Other', 'Quality Issue'] as const;
export type Reason = (typeof REASONS)[number];

export interface RLine {
  exp: string; // dd/mm/yyyy
  stock: number;
}
export interface RSku {
  id: string;
  product: ProductId;
  name: string;
  category: string;
  sku: string;
  loc: string;
  lines: RLine[];
  /** freshness guarantee in days, from PIM (FG Removal only) */
  fg?: number;
}
export type RKind = 'expiry' | 'fg';
export type RStatus = 'unassigned' | 'inprogress' | 'completed' | 'adjusted';
export interface RTask {
  id: string;
  kind: RKind;
  date: string; // dd/mm/yyyy – hh:mm
  status: RStatus;
  picker: string | null;
  skus: RSku[];
  /** units the picker confirmed per SKU (absent = not checked yet) */
  removed: Record<string, number>;
  /** adjustment per SKU line, as a positive number of units taken out of stock */
  adj: Record<string, number>;
  reason: Record<string, Reason>;
  completedAt: string | null;
}

const key = (sku: string, exp: string) => `${sku}|${exp}`;
export const lineKey = key;
const toTime = (d: string) => {
  const [dd, mm, yy] = d.split('/').map(Number);
  return new Date(yy, mm - 1, dd).getTime();
};
export const isExpired = (exp: string) => toTime(exp) < toTime(TODAY);

/** The five SKUs of the removal sample (same products as the creation flow). */
export const SAMPLE: RSku[] = [
  { id: 'sita', product: 'sita', name: 'SitaSpices Ground Cinnamon 36 g', category: 'Food/Drink', sku: PRODUCTS.sita.sku, loc: 'a11-131-120', lines: [{ exp: '12/11/2026', stock: 2 }, { exp: '21/11/2026', stock: 4 }, { exp: '15/03/2027', stock: 12 }] },
  { id: 'burine', product: 'burine', name: 'Chao Sua Burine Griessbrei Keks', category: 'Food/Drink', sku: PRODUCTS.burine.sku, loc: 'a22-154-100', lines: [{ exp: '05/03/2026', stock: 4 }, { exp: '09/04/2027', stock: 10 }] },
  { id: 'chao', product: 'chao', name: 'Chao Tuoi Oat Meal', category: 'Food/Drink', sku: PRODUCTS.chao.sku, loc: 'a22-154-112', lines: [{ exp: '07/08/2026', stock: 4 }, { exp: '20/05/2027', stock: 9 }] },
  { id: 'avocado', product: 'avocado', name: 'Hass Avocado', category: 'Fruit/Veg', sku: '002021042710157', loc: 'b03-210-044', lines: [{ exp: '18/11/2026', stock: 5 }, { exp: '12/12/2026', stock: 7 }] },
  { id: 'ginger', product: 'ginger', name: 'Fresh Ginger', category: 'Fruit/Veg', sku: '002021042710169', loc: 'b03-210-051', lines: [{ exp: '25/11/2026', stock: 4 }, { exp: '10/01/2027', stock: 6 }] },
];

export const expiredUnits = (s: RSku) => s.lines.filter((l) => isExpired(l.exp)).reduce((n, l) => n + l.stock, 0);
export const totalStock = (s: RSku) => s.lines.reduce((n, l) => n + l.stock, 0);
export const taskExpired = (t: { skus: RSku[] }) => t.skus.reduce((n, s) => n + expiredUnits(s), 0);

/** Splits the units the picker removed over the SKU's expiry dates, oldest first (to be confirmed with tech). */
export function split(s: RSku, removed: number): Record<string, number> {
  const out: Record<string, number> = {};
  let left = removed;
  for (const l of [...s.lines].sort((a, b) => toTime(a.exp) - toTime(b.exp))) {
    const take = Math.min(left, l.stock);
    out[l.exp] = take;
    left -= take;
  }
  return out;
}

const stamp = () => {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} – ${p(d.getHours())}:${p(d.getMinutes())}`;
};

export interface RState {
  tasks: RTask[];
}

/** Fresh SKUs of the FG Removal sample: the FG days come from PIM. */
export const FG_SAMPLE: RSku[] = [
  { id: 'fgavocado', product: 'avocado', name: 'Hass Avocado', category: 'Fruit/Veg', sku: '002021042710157', loc: 'b03-210-044', fg: 3, lines: [{ exp: '06/12/2026', stock: 5 }, { exp: '14/12/2026', stock: 7 }] },
  { id: 'fgginger', product: 'ginger', name: 'Fresh Ginger', category: 'Fruit/Veg', sku: '002021042710169', loc: 'b03-210-051', fg: 5, lines: [{ exp: '08/12/2026', stock: 4 }, { exp: '20/12/2026', stock: 6 }] },
];
const addDays = (d: string, n: number) => {
  const t = new Date(toTime(d) + n * 864e5);
  const p = (x: number) => String(x).padStart(2, '0');
  return `${p(t.getDate())}/${p(t.getMonth() + 1)}/${t.getFullYear()}`;
};
/** Removal date of a SKU: today for Expiry Removal, today + the FG days of the product for FG Removal. */
export const ruleDate = (kind: RKind, s: RSku) => (kind === 'fg' ? addDays(TODAY, s.fg ?? 0) : TODAY);
export const isDue = (kind: RKind, s: RSku, exp: string) => toTime(exp) < toTime(ruleDate(kind, s));
export const ruleText = (kind: RKind, s: RSku) => `Remove all units with an expiry before ${ruleDate(kind, s)}`;
export const KIND_LABEL: Record<RKind, string> = { expiry: 'Expiry Removal', fg: 'FG Removal' };

const blank = (id: string, skus: RSku[], date = '25/09/2024 – 13:07', kind: RKind = 'expiry'): RTask => ({ id, kind, date, status: 'unassigned', picker: null, skus, removed: {}, adj: {}, reason: {}, completedAt: null });
const initial = (): RState => ({ tasks: [blank('78000', SAMPLE.slice(0, 3)), blank('78001', FG_SAMPLE, '04/12/2026 – 07:30', 'fg')] });

let state: RState = initial();
const subs = new Set<() => void>();
const set = (next: RState) => {
  state = next;
  subs.forEach((f) => f());
};
const upd = (id: string, f: (t: RTask) => RTask) => set({ tasks: state.tasks.map((t) => (t.id === id ? f(t) : t)) });

/** Sets the adjustment of every line from what the picker removed (called when the picker finishes). */
const prepare = (t: RTask): RTask => {
  const adj: Record<string, number> = {};
  const reason: Record<string, Reason> = {};
  for (const s of t.skus) {
    const parts = split(s, t.removed[s.id] ?? 0);
    for (const l of s.lines) {
      adj[key(s.sku, l.exp)] = parts[l.exp] ?? 0;
      reason[key(s.sku, l.exp)] = t.kind === 'fg' ? 'Quality Issue' : 'Product Expired';
    }
  }
  return { ...t, adj, reason };
};

export const removalStore = {
  get: () => state,
  subscribe: (f: () => void) => {
    subs.add(f);
    return () => subs.delete(f);
  },
  /** Step 2 of Create a Removal Task: one task per batch, sent to Pelican. */
  create(batches: RSku[][], kind: RKind = 'expiry') {
    const base = Math.max(78001, ...state.tasks.map((t) => Number(t.id))) + 1;
    const date = stamp();
    set({ tasks: [...batches.map((b, i) => blank(String(base + i), b, date, kind)), ...state.tasks] });
  },
  start: (id: string) => upd(id, (t) => ({ ...t, status: 'inprogress', picker: 'Pelican user' })),
  setRemoved: (id: string, skuId: string, qty: number) => upd(id, (t) => ({ ...t, removed: { ...t.removed, [skuId]: qty } })),
  finish: (id: string) => upd(id, (t) => ({ ...prepare(t), status: 'completed', completedAt: stamp() })),
  setAdj: (id: string, k: string, v: number) => upd(id, (t) => ({ ...t, adj: { ...t.adj, [k]: v } })),
  setReason: (id: string, k: string, r: Reason) => upd(id, (t) => ({ ...t, reason: { ...t.reason, [k]: r } })),
  apply: (id: string) => upd(id, (t) => ({ ...t, status: 'adjusted', completedAt: t.completedAt ?? stamp() })),
  /** Puts the first task in a known state, for the navigator. */
  seed(kind: 'unassigned' | 'inprogress' | 'checking' | 'allchecked' | 'completed' | 'adjusted') {
    let t = blank('78000', SAMPLE.slice(0, 3));
    const qty: Record<string, number> = { sita: 3, burine: 4, chao: 4 };
    if (kind !== 'unassigned') t = { ...t, status: 'inprogress', picker: 'Pelican user' };
    if (kind === 'checking') t = { ...t, removed: { sita: qty.sita } };
    if (kind === 'allchecked' || kind === 'completed' || kind === 'adjusted') t = { ...t, removed: qty };
    if (kind === 'completed' || kind === 'adjusted') t = { ...prepare(t), status: 'completed', completedAt: stamp() };
    if (kind === 'adjusted') t = { ...t, status: 'adjusted' };
    set({ tasks: [t, ...state.tasks.filter((x) => x.id !== '78000')] });
  },
  /** Puts the FG Removal task in a known state, for the navigator. */
  seedFg(kind: 'inprogress' | 'allchecked') {
    let t = { ...blank('78001', FG_SAMPLE, '04/12/2026 – 07:30', 'fg'), status: 'inprogress' as const, picker: 'Pelican user' };
    if (kind === 'allchecked') t = { ...t, removed: { fgavocado: 5, fgginger: 4 } };
    set({ tasks: state.tasks.map((x) => (x.id === '78001' ? t : x)) });
  },
  reset: () => set(initial()),
};

export const useRemoval = () => useSyncExternalStore(removalStore.subscribe, removalStore.get);

export const skuLabel = (s: RSku) => s.sku.slice(-8);
