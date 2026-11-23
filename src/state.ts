import { LOCS, LOC_BY_ID, LOC_ORDER, PRODUCTS, batchHas, batchTotal, defaultBatches, fmtDate, productLocs, round3, weightTotal } from './data';
import type { Batch, LocId, ProductId } from './data';
import type { Lang } from './i18n';

export type Tab = 'todo' | 'done';
export type Screen = 'audits' | 'language' | 'skus' | 'summary';
export type AuditsTab = 'count' | 'removal';
export type Pill = 'counting' | 'recount' | null;

export interface LocState {
  done: boolean;
  count: number;
  /** kg counted (weighable and weight-only products) */
  weight: number;
  oos: boolean;
  /** processing order, newest = highest (drives the Processed tab order) */
  seq: number;
  /** expiry-date batches counted at this location (kept, zeroed, when the product goes back to recount) */
  batches: Batch[];
}

export type PdpSheet =
  | null
  | { kind: 'qty'; date: string; isNew: boolean; value: string; /** kg typed, as text */ weight: string; /** input in focus */ field: 'qty' | 'weight' }
  | { kind: 'calendar'; viewY: number; viewM: number; y: number; m: number; d: number; /** date of the card being edited (pencil); absent = adding a new expiry date */ edit?: string };

/** Product detail page of a location: one card per expiry date. */
export interface Pdp {
  loc: LocId;
  batches: Batch[];
  /** Stock Discrepancy banner (a recount that starts on this very location) */
  banner: boolean;
  sheet: PdpSheet;
}

export interface Alert {
  id: number;
  text: string;
}

export interface State {
  /** UI language; survives restarts and jumps */
  lang: Lang;
  screen: Screen;
  auditsTab: AuditsTab;
  /** task the tester picked on the Audits list */
  taskId: string;
  /** products in the task the tester opened (a task can hold 1–3 of the Pelican products) */
  scope: ProductId[];
  sheet: null | 'start' | 'send';
  sending: boolean;
  tab: Tab;
  locs: Record<LocId, LocState>;
  /** products currently in recount mode */
  recount: Record<ProductId, boolean>;
  /** location the recount starts with (shown first in the list) */
  recountFirst: Partial<Record<ProductId, LocId>>;
  /** units counted the first time a product was completed, kept when it goes back to recount (sent to Inventory Management) */
  firstCount: Partial<Record<ProductId, number>>;
  /** discrepancy banner on the product list */
  banner: boolean;
  /** how many products ever triggered a discrepancy (red chip on the summary) */
  discrepancies: number;
  pdp: Pdp | null;
  /** locations that only appear after another one was counted, and already have */
  unlocked: Partial<Record<LocId, boolean>>;
  /** "How to check Expiry Dates" hint closed */
  hintClosed: boolean;
  detail: ProductId | null;
  /** location whose card is slid open to reveal "Out of Stock" */
  swipe: LocId | null;
  alert: Alert | null;
  /** monotonic counters */
  events: number;
  seq: number;
  alertId: number;
}

const emptyLoc = (id: LocId): LocState => ({ done: false, count: 0, weight: 0, oos: false, seq: 0, batches: defaultBatches(id) });
const zeroed = (b: Batch[]): Batch[] => b.map((x) => ({ ...x, qty: 0, weight: 0 }));

export const initialState: State = {
  lang: 'en',
  screen: 'audits',
  auditsTab: 'count',
  taskId: '67891',
  scope: ['sita', 'burine', 'chao'],
  sheet: null,
  sending: false,
  tab: 'todo',
  locs: Object.fromEntries(LOC_ORDER.map((id) => [id, emptyLoc(id)])) as Record<LocId, LocState>,
  recount: { sita: false, burine: false, chao: false, avocado: false, ginger: false },
  recountFirst: {},
  firstCount: {},
  banner: false,
  discrepancies: 0,
  pdp: null,
  unlocked: {},
  hintClosed: false,
  detail: null,
  swipe: null,
  alert: null,
  events: 0,
  seq: 0,
  alertId: 0,
};

export type Action =
  | { type: 'auditsTab'; tab: AuditsTab }
  | { type: 'openLanguage' }
  | { type: 'setLang'; lang: Lang; leave?: boolean }
  | { type: 'openTicket'; id: string; scope?: ProductId[] }
  | { type: 'closeSheet' }
  | { type: 'start' }
  | { type: 'back' }
  | { type: 'tab'; tab: Tab }
  | { type: 'scan'; loc: LocId }
  | { type: 'pdpBack' }
  | { type: 'androidBack' }
  | { type: 'closeHint' }
  | { type: 'openQty'; date: string; field?: 'qty' | 'weight' }
  | { type: 'qtyType'; value: string; field?: 'qty' | 'weight' }
  | { type: 'qtyField'; field: 'qty' | 'weight' }
  | { type: 'qtyDone' }
  | { type: 'openCalendar' }
  | { type: 'editBatchDate'; date: string }
  | { type: 'deleteBatch'; date: string }
  | { type: 'calSelect'; y: number; m: number; d: number }
  | { type: 'calMonth'; delta: number }
  | { type: 'calApply' }
  | { type: 'sheetCancel' }
  | { type: 'confirm' }
  | { type: 'swipe'; loc: LocId | null }
  | { type: 'oos'; loc: LocId }
  | { type: 'detail'; product: ProductId | null }
  | { type: 'complete' }
  | { type: 'send' }
  | { type: 'sent' }
  | { type: 'reset' }
  | { type: 'alert'; text: string | null }
  | { type: 'jump'; preset: string };

/** Alert keys; the text is translated where it is shown (see i18n.tsx, `alert.*`). */
export const ALERTS = { network: 'network', wrong: 'wrong', error: 'error' } as const;

/* ---------- selectors ---------- */

/** A location is listed unless it is created later (after another location is counted) and hasn't been yet. */
export const isListed = (s: State, id: LocId) => !LOC_BY_ID[id].unlockedBy || !!s.unlocked[id];

/** Locations of the products in the task being counted, in route order. */
export const scopedLocs = (s: State): LocId[] => LOC_ORDER.filter((id) => s.scope.includes(LOC_BY_ID[id].product));

export const pendingLocs = (s: State): LocId[] => {
  const base = scopedLocs(s).filter((id) => isListed(s, id) && !s.locs[id].done);
  const rank = (id: LocId) => {
    const p = LOC_BY_ID[id].product;
    if (!s.recount[p]) return 1000 + LOC_ORDER.indexOf(id);
    // products in recount come first; the location the recount starts with leads
    const first = s.recountFirst[p] === id ? -1 : 0;
    return first + LOC_ORDER.indexOf(id) / 100;
  };
  return base.sort((a, b) => rank(a) - rank(b));
};

export const doneLocs = (s: State): LocId[] =>
  scopedLocs(s).filter((id) => s.locs[id].done).sort((a, b) => s.locs[b].seq - s.locs[a].seq);

export const pillFor = (s: State, id: LocId): Pill => {
  const p = LOC_BY_ID[id].product;
  const all = productLocs(p);
  const done = all.filter((l) => s.locs[l].done).length;
  if (s.recount[p] && done < all.length) return 'recount';
  if (!s.recount[p] && done > 0 && done < all.length) return 'counting';
  return null;
};

export const allDone = (s: State) => scopedLocs(s).every((id) => s.locs[id].done);

const productComplete = (s: State, p: ProductId) => productLocs(p).every((l) => s.locs[l].done);
const productTotal = (s: State, p: ProductId) => round3(productLocs(p).reduce((n, l) => n + (PRODUCTS[p].kind === 'weight' ? s.locs[l].weight : s.locs[l].count), 0));
const firstField = (p: ProductId): 'qty' | 'weight' => (PRODUCTS[p].kind === 'weight' ? 'weight' : 'qty');

/* ---------- reducer ---------- */

/**
 * A location was just counted (or marked out of stock). If it completed a product for the first time and the
 * units don't match what the system expects, the whole product goes back to recount. `viaPdp` keeps the
 * product page open on the location that triggered it ("starting with this one").
 */
function afterCount(s: State, loc: LocId, viaPdp: boolean): State {
  const p = LOC_BY_ID[loc].product;
  if (s.recount[p]) {
    // recount finished for this product → pills disappear, discrepancy resolved
    if (productComplete(s, p)) {
      const n = { ...s, recount: { ...s.recount, [p]: false }, banner: false };
      return { ...n, tab: nextTab(n) };
    }
    return { ...s, banner: false, tab: nextTab(s) };
  }
  if (productComplete(s, p) && productTotal(s, p) !== PRODUCTS[p].expected) {
    const locs = { ...s.locs };
    for (const l of productLocs(p)) locs[l] = { ...emptyLoc(l), batches: zeroed(s.locs[l].batches) };
    return {
      ...s,
      locs,
      recount: { ...s.recount, [p]: true },
      recountFirst: { ...s.recountFirst, [p]: loc },
      firstCount: { ...s.firstCount, [p]: s.firstCount[p] ?? productTotal(s, p) },
      discrepancies: s.discrepancies + 1,
      banner: !viaPdp,
      tab: 'todo',
      pdp: viaPdp ? { loc, batches: locs[loc].batches, banner: true, sheet: null } : null,
    };
  }
  return { ...s, tab: nextTab(s) };
}

/** After a product is finished the tester moves on to the next one (To be processed); Checked only when nothing is left. */
const nextTab = (s: State): Tab => (allDone(s) ? 'done' : 'todo');

/** Counting a location creates the locations that depend on it. */
const unlockAfter = (s: State, loc: LocId) => ({
  ...s.unlocked,
  ...Object.fromEntries(LOCS.filter((l) => l.unlockedBy === loc).map((l) => [l.id, true])),
});

const withSheet = (s: State, sheet: PdpSheet): State => (s.pdp ? { ...s, pdp: { ...s.pdp, sheet } } : s);

export function reducer(s: State, a: Action): State {
  switch (a.type) {
    case 'auditsTab':
      return { ...s, auditsTab: a.tab };
    case 'openLanguage':
      return { ...s, screen: 'language' };
    case 'setLang':
      return { ...s, lang: a.lang, screen: a.leave ? 'audits' : s.screen };
    case 'openTicket':
      return { ...initialState, lang: s.lang, alertId: s.alertId, auditsTab: s.auditsTab, taskId: a.id, scope: a.scope ?? initialState.scope, sheet: 'start' };
    case 'closeSheet':
      return { ...s, sheet: null };
    case 'start':
      return { ...s, sheet: null, screen: 'skus', tab: 'todo' };
    case 'back':
      return { ...s, screen: 'audits', sheet: null, pdp: null, detail: null, swipe: null, alert: null };
    case 'tab':
      return { ...s, tab: a.tab, swipe: null };
    case 'scan':
      return { ...s, pdp: { loc: a.loc, batches: s.locs[a.loc].batches.map((b) => ({ ...b })), banner: false, sheet: null }, swipe: null, alert: null };
    case 'androidBack': {
      // the system Back button: closes whatever is on top, one layer per press
      if (s.sending) return s;
      if (s.alert) return { ...s, alert: null };
      if (s.detail) return { ...s, detail: null };
      if (s.pdp) return s.pdp.sheet ? withSheet(s, null) : { ...s, pdp: null };
      if (s.sheet) return { ...s, sheet: null };
      if (s.swipe) return { ...s, swipe: null };
      if (s.screen === 'skus' || s.screen === 'language' || s.screen === 'summary') return reducer(s, { type: 'back' });
      return s; // Cycle Counts is the root: nothing to go back to
    }
    case 'pdpBack':
      return { ...s, pdp: null };
    case 'closeHint':
      return { ...s, hintClosed: true };
    case 'openQty': {
      if (!s.pdp) return s;
      const cur = s.pdp.batches.find((b) => b.date === a.date);
      return withSheet(s, { kind: 'qty', date: a.date, isNew: false, value: cur && cur.qty ? String(cur.qty) : '', weight: cur && cur.weight ? String(cur.weight) : '', field: a.field ?? firstField(LOC_BY_ID[s.pdp.loc].product) });
    }
    case 'qtyField': {
      const sh = s.pdp?.sheet;
      if (!sh || sh.kind !== 'qty') return s;
      return withSheet(s, { ...sh, field: a.field });
    }
    case 'qtyType': {
      const sh = s.pdp?.sheet;
      if (!sh || sh.kind !== 'qty') return s;
      if ((a.field ?? sh.field) === 'weight') {
        // kg: digits and one decimal separator, up to 3 decimals
        const v = a.value.replace(',', '.').replace(/[^\d.]/g, '');
        return /^\d{0,3}(\.\d{0,3})?$/.test(v) ? withSheet(s, { ...sh, weight: v }) : s;
      }
      return withSheet(s, { ...sh, value: a.value.replace(/\D/g, '').slice(0, 5) });
    }
    case 'qtyDone': {
      const sh = s.pdp?.sheet;
      if (!s.pdp || !sh || sh.kind !== 'qty') return s;
      const kind = PRODUCTS[LOC_BY_ID[s.pdp.loc].product].kind;
      const qty = kind !== 'weight' && sh.value ? parseInt(sh.value, 10) : 0;
      const weight = kind !== 'unit' && sh.weight ? round3(parseFloat(sh.weight) || 0) : 0;
      const exists = s.pdp.batches.some((b) => b.date === sh.date);
      const prev = s.pdp.batches.find((b) => b.date === sh.date);
      const batches = exists ? s.pdp.batches.map((b) => (b.date === sh.date ? { ...b, qty, weight } : b)) : [...s.pdp.batches, { date: sh.date, qty, weight }];
      // First time a date is captured → the same sheet moves on to the next date still to capture (one tap less)
      let sheet: PdpSheet = null;
      if (!sh.isNew && (qty > 0 || weight > 0) && (!prev || !batchHas(prev))) {
        const i = batches.findIndex((b) => b.date === sh.date);
        const order = [...batches.slice(i + 1), ...batches.slice(0, i)];
        const next = order.find((b) => !batchHas(b));
        if (next) sheet = { kind: 'qty', date: next.date, isNew: false, value: '', weight: '', field: firstField(LOC_BY_ID[s.pdp.loc].product) };
      }
      return { ...s, hintClosed: true, pdp: { ...s.pdp, batches, banner: false, sheet } };
    }
    case 'deleteBatch': {
      // swipe left on any expiry card removes that batch
      if (!s.pdp) return s;
      return { ...s, pdp: { ...s.pdp, batches: s.pdp.batches.filter((b) => b.date !== a.date) } };
    }
    case 'openCalendar':
      return withSheet(s, { kind: 'calendar', viewY: 2026, viewM: 7, y: 2026, m: 7, d: 17 });
    case 'editBatchDate': {
      // pencil on a card: the calendar opens on that card's date
      const [d, m, y] = a.date.split('.').map(Number);
      return withSheet(s, { kind: 'calendar', viewY: y, viewM: m - 1, y, m: m - 1, d, edit: a.date });
    }
    case 'calSelect': {
      const sh = s.pdp?.sheet;
      if (!sh || sh.kind !== 'calendar') return s;
      return withSheet(s, { ...sh, y: a.y, m: a.m, d: a.d });
    }
    case 'calMonth': {
      const sh = s.pdp?.sheet;
      if (!sh || sh.kind !== 'calendar') return s;
      const t = sh.viewY * 12 + sh.viewM + a.delta;
      return withSheet(s, { ...sh, viewY: Math.floor(t / 12), viewM: ((t % 12) + 12) % 12 });
    }
    case 'calApply': {
      const sh = s.pdp?.sheet;
      if (!sh || sh.kind !== 'calendar') return s;
      const date = fmtDate(sh.y, sh.m, sh.d);
      if (sh.edit) {
        // move the edited card to the new date, keeping its units (merged if that date already has a card)
        const moved = s.pdp!.batches.find((b) => b.date === sh.edit)!;
        if (date === sh.edit) return withSheet(s, null);
        const rest = s.pdp!.batches.filter((b) => b.date !== sh.edit);
        const hit = rest.find((b) => b.date === date);
        const batches = hit ? rest.map((b) => (b.date === date ? { ...b, qty: b.qty + moved.qty, weight: round3(b.weight + moved.weight) } : b)) : s.pdp!.batches.map((b) => (b.date === sh.edit ? { ...b, date } : b));
        return { ...s, pdp: { ...s.pdp!, batches, sheet: null } };
      }
      const cur = s.pdp!.batches.find((b) => b.date === date);
      return withSheet(s, { kind: 'qty', date, isNew: !cur, value: cur && cur.qty ? String(cur.qty) : '', weight: cur && cur.weight ? String(cur.weight) : '', field: firstField(LOC_BY_ID[s.pdp!.loc].product) });
    }
    case 'sheetCancel':
      return withSheet(s, null);
    case 'confirm': {
      if (!s.pdp || s.pdp.sheet || !s.pdp.batches.some(batchHas)) return s;
      const { loc, batches } = s.pdp;
      const seq = s.seq + 1;
      const next: State = {
        ...s,
        pdp: null,
        unlocked: unlockAfter(s, loc),
        events: s.events + 1,
        seq,
        locs: { ...s.locs, [loc]: { done: true, count: batchTotal(batches), weight: weightTotal(batches), oos: false, seq, batches } },
      };
      return afterCount(next, loc, true);
    }
    case 'swipe':
      return { ...s, swipe: a.loc };
    case 'oos': {
      const seq = s.seq + 1;
      const next: State = {
        ...s,
        swipe: null,
        unlocked: unlockAfter(s, a.loc),
        events: s.events + 1,
        seq,
        locs: { ...s.locs, [a.loc]: { done: true, count: 0, weight: 0, oos: true, seq, batches: zeroed(s.locs[a.loc].batches) } },
      };
      return afterCount(next, a.loc, false);
    }
    case 'detail':
      return { ...s, detail: a.product };
    case 'complete':
      return { ...s, sheet: 'send', alert: null };
    case 'send':
      return { ...s, sending: true, sheet: null };
    case 'sent':
      return { ...s, sending: false, screen: 'summary' };
    case 'reset':
      return { ...initialState, lang: s.lang, alertId: s.alertId };
    case 'alert':
      return a.text ? { ...s, alert: { id: s.alertId + 1, text: a.text }, alertId: s.alertId + 1 } : { ...s, alert: null };
    case 'jump': {
      const p = PRESETS.find((x) => x.id === a.preset);
      if (!p) return s;
      return p.actions.reduce(reducer, { ...initialState, lang: s.lang, alertId: s.alertId });
    }
  }
}

/* ---------- navigator presets (pure replays of the real flow) ---------- */

export interface Preset {
  id: string;
  /** view letter + use-case number, e.g. B3 */
  code: string;
  group: string;
  label: string;
  actions: Action[];
}

const START: Action[] = [{ type: 'openTicket', id: '67891' }, { type: 'start' }];
const scan = (loc: LocId): Action[] => [{ type: 'scan', loc }];
const qty = (date: string, v: string): Action[] => [{ type: 'openQty', date }, { type: 'qtyType', value: v }, { type: 'qtyDone' }];
/** Opens the product page and types a quantity for each expiry date of the location. */
const filled = (loc: LocId, ...vals: string[]): Action[] => [...scan(loc), ...LOC_BY_ID[loc].dates.flatMap((d, i) => qty(d, vals[i] ?? '0'))];
const fill = (loc: LocId, ...vals: string[]): Action[] => [...filled(loc, ...vals), { type: 'confirm' }];
const oos = (loc: LocId): Action[] => [{ type: 'swipe', loc }, { type: 'oos', loc }];
// Weighable products live in their own task (67892): Avocado captures units + kg, Ginger captures kg only.
const START_W: Action[] = [{ type: 'openTicket', id: '67892', scope: ['avocado', 'ginger'] }, { type: 'start' }];
const qtyW = (date: string, units: string | null, kg: string): Action[] => [
  { type: 'openQty', date },
  ...(units != null ? [{ type: 'qtyType', value: units, field: 'qty' } as Action] : []),
  { type: 'qtyType', value: kg, field: 'weight' },
  { type: 'qtyDone' },
];
const filledW = (loc: LocId): Action[] => {
  const l = LOC_BY_ID[loc];
  return [...scan(loc), ...l.dates.flatMap((d, i) => qtyW(d, l.product === 'avocado' ? String(l.pass[i]) : null, String(l.passW![i])))];
};
const todo: Action = { type: 'tab', tab: 'todo' };
const done: Action = { type: 'tab', tab: 'done' };
const hint: Action = { type: 'closeHint' };
const newBatch: Action[] = [{ type: 'openCalendar' }, { type: 'calApply' }];

// Reaching a given point of the flow, as the tester would.
// Expected units: Sita 10 (2 dates), Burine 20 (1 date), Chao Tuoi 24 across 2 locations (3 dates each).
const S1: Action[] = [...START, ...fill('sita1', '6', '4'), todo];
const S2: Action[] = [...S1, ...fill('burine', '20'), todo];
const S3: Action[] = [...S2, ...fill('chao1', '5', '4', '3'), todo]; // Chao Tuoi location 2 appears
const ALL: Action[] = [...S3, ...fill('chao2', '6', '4', '2')];
// Out of Stock on the new location → discrepancy banner on the list, recount
const RC1: Action[] = [...S3, ...oos('chao2')];
// Wrong total typed on the new location → discrepancy shown on the product page itself
const DM: Action[] = [...S3, ...filled('chao2', '6', '4', '1'), { type: 'confirm' }];

const AVO_OPEN: Action[] = [...START_W, ...scan('avo1'), hint];
const GINGER_OPEN: Action[] = [...START_W, ...scan('ginger1'), hint];

const CODES: Record<string, string> = {
  'wk-skus': 'C10', 'wk-avocado-done': 'C11',
  'wk-avocado': 'E10', 'wk-ginger': 'E11', 'wk-avocado-entered': 'E12', 'wk-ginger-entered': 'E13',
  'wk-qty-avocado': 'F5', 'wk-qty-ginger': 'F6',
  'audits': 'A1', 'removal': 'A2', 'language': 'A3', 'start': 'B1',
  'skus': 'C1', 'sita-done-todo': 'C2', 'burine-done-todo': 'C3', 'chao2-created': 'C4', 'chao2-swipe': 'C5', 'chao-banner': 'C6', 'chao-swipe2': 'C7', 'alert-network': 'C8', 'alert-wrong': 'C9',
  'processed-1': 'D1', 'processed-2': 'D2', 'processed-3': 'D3', 'processed-oos': 'D4', 'processed-recount': 'D5', 'all-done': 'D6', 'alert-complete': 'D7',
  'pdp-initial': 'E1', 'pdp-hint-closed': 'E2', 'pdp-entered': 'E3', 'pdp-new-batch': 'E4', 'pdp-recount': 'E5', 'pdp-discrepancy': 'E6',
  'pdp-single': 'E7', 'pdp-three': 'E8', 'pdp-three-loc2': 'E9',
  'qty-empty': 'F1', 'qty-entered': 'F2', 'qty-new-empty': 'F3', 'qty-new-entered': 'F4',
  'calendar': 'G1', 'detail': 'H1', 'send': 'I1', 'alert-send': 'I2', 'loading': 'J1', 'summary': 'K1',
};
const TITLES: Record<string, string> = {
  A: 'Cycle Counts', B: 'Start task sheet', C: 'SKU list · To be processed', D: 'SKU list · Checked', E: 'Product page · expiry batches',
  F: 'Quantity sheet', G: 'Expiry date calendar', H: 'Product image', I: 'Send sheet', J: 'Sending', K: 'Summary',
};
const P = (id: string, label: string, actions: Action[]): Preset => {
  const code = CODES[id];
  return { id, code, group: `${code[0]} · ${TITLES[code[0]]}`, label, actions };
};

const SITA_OPEN: Action[] = [...START, ...scan('sita1'), hint];

const RAW: Preset[] = [
  P('audits', 'Count Tasks · Cycle Count', []),
  P('removal', 'Removal Tasks', [{ type: 'auditsTab', tab: 'removal' }]),
  P('language', 'Language', [{ type: 'openLanguage' }]),
  P('start', 'Do you want to start this task?', [{ type: 'openTicket', id: '67891' }]),

  P('skus', 'Nothing counted (3 products)', START),
  P('sita-done-todo', 'Sita counted · Burine + Chao Tuoi left', S1),
  P('burine-done-todo', 'Burine counted · Chao Tuoi left', S2),
  P('chao2-created', 'Chao Tuoi 1 counted · location 2 left', S3),
  P('chao2-swipe', 'Chao Tuoi 2 swiped (Out of Stock)', [...S3, { type: 'swipe', loc: 'chao2' }]),
  P('chao-banner', 'Stock Discrepancy · banner on list', RC1),
  P('chao-swipe2', 'Recount · Chao Tuoi 2 swiped again', [...RC1, { type: 'swipe', loc: 'chao2' }]),
  P('alert-network', 'Scan failed · no connection', [...START, { type: 'alert', text: ALERTS.network }]),
  P('alert-wrong', 'Wrong product scanned', [...S1, { type: 'alert', text: ALERTS.wrong }]),

  P('processed-1', 'Checked · 1 item (Sita)', [...S1.slice(0, -1), done]),
  P('processed-2', 'Checked · 2 items', [...S2.slice(0, -1), done]),
  P('processed-3', 'Checked · 3 items (Chao Tuoi Counting)', [...S3.slice(0, -1), done]),
  P('processed-oos', 'Checked · Chao Tuoi 2 out of stock (recount)', [...RC1, ...oos('chao2'), done]),
  P('processed-recount', 'Checked · all, after a real recount', [...RC1, ...fill('chao2', '6', '4', '2'), ...fill('chao1', '5', '4', '3')]),
  P('all-done', 'Checked · all, Complete enabled', ALL),
  P('alert-complete', 'Complete failed · connection', [...ALL, { type: 'alert', text: ALERTS.error }]),

  P('pdp-initial', 'Sita · first open (hint, 2 dates)', [...START, ...scan('sita1')]),
  P('pdp-hint-closed', 'Sita · hint closed', SITA_OPEN),
  P('pdp-entered', 'Sita · quantities entered', [...START, ...filled('sita1', '6', '4'), hint]),
  P('pdp-new-batch', 'Sita · expiry date added (3 dates)', [...SITA_OPEN, ...qty('12.12.2027', '6'), ...qty('21.11.2027', '4'), ...newBatch, { type: 'qtyType', value: '3' }, { type: 'qtyDone' }]),
  P('pdp-recount', 'Chao Tuoi 2 · recount (Recount tag, 0 / 0 / 0)', [...RC1, ...scan('chao2'), hint]),
  P('pdp-discrepancy', 'Stock Discrepancy · on the product page', DM),
  P('pdp-single', 'Burine · 1 expiry date', [...S1, ...scan('burine'), hint]),
  P('pdp-three', 'Chao Tuoi 1 · 3 expiry dates', [...S2, ...scan('chao1'), hint]),
  P('pdp-three-loc2', 'Chao Tuoi 2 · 3 expiry dates', [...S3, ...scan('chao2'), hint]),

  P('wk-skus', 'Weighable task · Avocado + Ginger', START_W),
  P('wk-avocado-done', 'Weighable task · Avocado counted', [...START_W, ...filledW('avo1'), { type: 'confirm' }, todo]),
  P('wk-avocado', 'Avocado · units + weight (kg)', [...START_W, ...scan('avo1')]),
  P('wk-avocado-entered', 'Avocado · units and kg entered', [...START_W, ...filledW('avo1'), hint]),
  P('wk-ginger', 'Ginger · weight only (kg)', [...START_W, ...scan('ginger1')]),
  P('wk-ginger-entered', 'Ginger · kg entered', [...START_W, ...filledW('ginger1'), hint]),
  P('wk-qty-avocado', 'Quantity sheet · units + weight', [...AVO_OPEN, { type: 'openQty', date: '18.12.2026' }]),
  P('wk-qty-ginger', 'Quantity sheet · weight only', [...GINGER_OPEN, { type: 'openQty', date: '30.11.2026' }]),

  P('qty-empty', 'Quantity sheet · empty', [...SITA_OPEN, { type: 'openQty', date: '12.12.2027' }]),
  P('qty-entered', 'Quantity sheet · value typed', [...SITA_OPEN, { type: 'openQty', date: '12.12.2027' }, { type: 'qtyType', value: '6' }]),
  P('qty-new-empty', 'Quantity sheet · added expiry date, empty', [...SITA_OPEN, ...newBatch]),
  P('qty-new-entered', 'Quantity sheet · added expiry date, value typed', [...SITA_OPEN, ...newBatch, { type: 'qtyType', value: '3' }]),

  P('calendar', 'Which expiry date you want to capture?', [...SITA_OPEN, { type: 'openCalendar' }]),
  P('detail', 'Product image tapped', [...START, { type: 'detail', product: 'sita' }]),

  P('send', 'Send inventory count', [...ALL, { type: 'complete' }]),
  P('alert-send', 'Send failed · connection', [...ALL, { type: 'complete' }, { type: 'alert', text: ALERTS.error }]),
  P('loading', 'Sending…', [...ALL, { type: 'complete' }, { type: 'send' }]),
  P('summary', 'Task completed · summary', [...ALL, { type: 'complete' }, { type: 'send' }, { type: 'sent' }]),
];

const codeKey = (c: string) => c.charCodeAt(0) * 100 + parseInt(c.slice(1), 10);
export const PRESETS: Preset[] = [...RAW].sort((a, b) => codeKey(a.code) - codeKey(b.code));

/**
 * View code (letter + use case) of the state the tester is looking at, derived from the state itself so it
 * never drops out during free play. Keep in sync with CODES above.
 */
export function codeFor(s: State): string {
  if (s.screen === 'summary') return 'K1';
  if (s.sending) return 'J1';
  if (s.sheet === 'send') return s.alert ? 'I2' : 'I1';
  if (s.detail) return 'H1';
  if (s.screen === 'language') return 'A3';
  if (s.screen === 'audits') return s.sheet === 'start' ? 'B1' : s.auditsTab === 'removal' ? 'A2' : 'A1';
  if (s.pdp) {
    const { sheet, batches, banner, loc } = s.pdp;
    if (sheet?.kind === 'calendar') return 'G1';
    if (sheet?.kind === 'qty' && !sheet.isNew && loc === 'avo1') return 'F5';
    if (sheet?.kind === 'qty' && !sheet.isNew && loc === 'ginger1') return 'F6';
    if (sheet?.kind === 'qty') return sheet.isNew ? (sheet.value ? 'F4' : 'F3') : sheet.value ? 'F2' : 'F1';
    if (banner) return 'E6';
    if (s.recount[LOC_BY_ID[loc].product]) return 'E5';
    if (loc === 'avo1' || loc === 'ginger1') return batches.some(batchHas) ? (loc === 'avo1' ? 'E12' : 'E13') : loc === 'avo1' ? 'E10' : 'E11';
    if (batches.length > LOC_BY_ID[loc].dates.length) return 'E4';
    if (batches.some(batchHas)) return 'E3';
    if (loc === 'burine') return 'E7';
    if (loc === 'chao1') return 'E8';
    if (loc === 'chao2') return 'E9';
    return s.hintClosed ? 'E2' : 'E1';
  }
  const done = LOC_ORDER.filter((id) => s.locs[id].done);
  if (s.tab === 'done') {
    if (s.alert) return 'D7';
    if (allDone(s)) return s.discrepancies > 0 ? 'D5' : 'D6';
    if (LOC_ORDER.some((id) => s.locs[id].oos)) return 'D4';
    return done.length >= 3 ? 'D3' : done.length === 2 ? 'D2' : 'D1';
  }
  if (s.alert) return s.alert.text === ALERTS.network ? 'C8' : 'C9';
  if (s.scope.includes('avocado') && !s.swipe) return done.length === 0 ? 'C10' : 'C11';
  if (s.swipe) return s.recount.chao ? 'C7' : 'C5';
  if (s.banner || Object.values(s.recount).some(Boolean)) return 'C6'; // recount: Stock Discrepancy banner on the list
  if (allDone(s)) return 'D6';
  return done.length === 0 ? 'C1' : done.length === 1 ? 'C2' : done.length === 2 ? 'C3' : 'C4';
}
