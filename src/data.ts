import sita from './assets/products/sita.png';
import burine from './assets/products/burine.png';
import chao from './assets/products/chao.png';
import avocado from './assets/products/avocado.svg';
import ginger from './assets/products/ginger.svg';

export type ProductId = 'sita' | 'burine' | 'chao' | 'avocado' | 'ginger';
export type LocId = 'sita1' | 'burine' | 'chao1' | 'chao2' | 'avo1' | 'ginger1';

/** unit = captures quantity · weight = weight (kg) only (weighable products). 'weighable' (qty + kg) is still supported but unused */
export type ProductKind = 'unit' | 'weighable' | 'weight';

export interface Product {
  id: ProductId;
  kind: ProductKind;
  name: string;
  image: string;
  /** How the thumbnail sits inside the 82px white tile (Figma crops, px). */
  thumb: { x: number; y: number; w: number; h: number };
  sku: string;
  barcode: string;
  /** Units (kg for weight-only products) the system expects across all locations (a mismatch triggers a Stock Discrepancy). */
  expected: number;
}

export const PRODUCTS: Record<ProductId, Product> = {
  sita: {
    id: 'sita',
    kind: 'unit',
    name: 'SitaSpices Ground Cinammon 36 g',
    image: sita,
    thumb: { x: 5.86, y: 7.75, w: 70.29, h: 66.49 },
    sku: '002021042710113',
    barcode: '88725580516',
    expected: 10,
  },
  burine: {
    id: 'burine',
    kind: 'unit',
    name: 'Chao Süa Burine Grießbrei Keks',
    image: burine,
    thumb: { x: 7.03, y: 9.97, w: 67.94, h: 64.27 },
    sku: '002021042710131',
    barcode: '88725580530',
    expected: 20,
  },
  chao: {
    id: 'chao',
    kind: 'unit',
    name: 'Chao Tuoi Oat Meal',
    image: chao,
    thumb: { x: 2.35, y: 5.55, w: 76.14, h: 72.03 },
    sku: '002021042710145',
    barcode: '88725580547',
    expected: 24,
  },
  avocado: {
    id: 'avocado',
    kind: 'weight',
    name: 'Hass Avocado (loose)',
    image: avocado,
    thumb: { x: 6, y: 6, w: 70, h: 70 },
    sku: '002021042710201',
    barcode: '88725580601',
    expected: 2.5,
  },
  ginger: {
    id: 'ginger',
    kind: 'weight',
    name: 'Fresh Ginger Root (by weight)',
    image: ginger,
    thumb: { x: 6, y: 6, w: 70, h: 70 },
    sku: '002021042710215',
    barcode: '88725580618',
    expected: 4,
  },
};

export interface Loc {
  id: LocId;
  product: ProductId;
  code: string;
  /** 1 = primary location (shown first), 2 = secondary */
  num: 1 | 2;
  /** Product has several locations → "Product on Multiple Locations" header */
  multi: boolean;
  /** Expiry dates (batches) to check at this location, DD.MM.YYYY */
  dates: string[];
  /** Quantities per date (same order as `dates`) that add up to the expected total: no discrepancy */
  pass: number[];
  /** Weights (kg) per date for weighable / weight-only products */
  passW?: number[];
  /** Optional: the location only shows up in the list once this other location has been counted (not used now: every location is listed from the start) */
  unlockedBy?: LocId;
}

/** Route order. SKUs are listed by LOCATION, not by product. */
export const LOCS: Loc[] = [
  { id: 'sita1', product: 'sita', code: 'a11-131-120', num: 1, multi: false, dates: ['12.12.2027', '21.11.2027'], pass: [6, 4] },
  { id: 'burine', product: 'burine', code: 'a22-154-100', num: 1, multi: false, dates: ['05.03.2027'], pass: [20] },
  { id: 'chao1', product: 'chao', code: 'a22-154-112', num: 1, multi: true, dates: ['12.12.2027', '21.11.2027', '07.08.2026'], pass: [5, 4, 3] },
  { id: 'chao2', product: 'chao', code: 'a22-155-114', num: 2, multi: true, dates: ['12.12.2027', '21.11.2027', '07.08.2026'], pass: [6, 4, 2] },
  { id: 'avo1', product: 'avocado', code: 'a33-160-101', num: 1, multi: false, dates: ['18.12.2026', '02.01.2027'], pass: [0, 0], passW: [1.5, 1] },
  { id: 'ginger1', product: 'ginger', code: 'a33-160-110', num: 1, multi: false, dates: ['30.11.2026', '14.12.2026'], pass: [0, 0], passW: [2.5, 1.5] },
];

export const LOC_BY_ID = Object.fromEntries(LOCS.map((l) => [l.id, l])) as Record<LocId, Loc>;
export const LOC_ORDER = LOCS.map((l) => l.id);
export const productLocs = (p: ProductId) => LOCS.filter((l) => l.product === p).map((l) => l.id);

export const TASK_DATE = '31/07/2023 - 13:07';
export const TASK_DATE_DONE = '31/07/2023 - 13:09';

export const pad2 = (n: number) => String(n).padStart(2, '0');

/** A batch = one expiry date within a location, counted separately. Dates are DD.MM.YYYY. */
export interface Batch {
  date: string;
  qty: number;
  /** kg, for weighable and weight-only products */
  weight: number;
}
export const defaultBatches = (loc: LocId): Batch[] => LOC_BY_ID[loc].dates.map((date) => ({ date, qty: 0, weight: 0 }));
export const round3 = (n: number) => Math.round(n * 1000) / 1000;
export const fmtKg = (n: number) => String(round3(n));
export const weightTotal = (b: Batch[]) => round3(b.reduce((n, x) => n + x.weight, 0));
/** A batch has something captured (units and/or kg) */
export const batchHas = (b: Batch) => b.qty > 0 || b.weight > 0;
/** What the system compares against `expected`: kg for weight-only products, units otherwise */
export const metricOf = (kind: ProductKind, b: Batch[]) => (kind === 'weight' ? weightTotal(b) : batchTotal(b));
export const fmtDate = (y: number, m: number, d: number) => `${pad2(d)}.${pad2(m + 1)}.${y}`;
export const batchTotal = (b: Batch[]) => b.reduce((n, x) => n + x.qty, 0);

export interface Ticket {
  id: string;
  date: string;
  tag?: string;
  products?: number;
}
/**
 * Cycle Counts starts with one built-in test task (67891, all 3 products) so Pelican can be tried on its own.
 * Tasks sent from Inventory Management are listed above it.
 */
export const COUNT_TICKETS: { inProgress: Ticket[]; todo: Ticket[] } = {
  inProgress: [],
  todo: [
    { id: '67891', date: '25/09/2024 – 13:07', tag: 'Expiry Checks' },
    { id: '67892', date: '25/09/2024 – 13:20', tag: 'Expiry Checks' },
  ],
};
/** Built-in task with the weighable products (units + kg, kg only). */
export const WEIGHABLE_SCOPE: Record<string, ProductId[]> = { '67892': ['avocado', 'ginger'] };
export const REMOVAL_TICKETS: { inProgress: Ticket[]; todo: Ticket[] } = {
  inProgress: [{ id: '67890', date: '25/09/2024 – 13:07', products: 20 }],
  todo: [
    { id: '67891', date: '25/09/2024 – 13:07', products: 10 },
    { id: '67892', date: '25/09/2024 – 13:07', products: 8 },
  ],
};
