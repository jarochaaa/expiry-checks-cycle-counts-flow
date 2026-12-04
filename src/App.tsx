import { useEffect, useReducer, useRef, useState } from 'react';
import { PrototypeShell } from 'proto-shell';
import type { ShellConfig } from 'proto-shell';
import 'proto-shell/style.css';
import { DetailModal } from './components/DetailModal';
import { SendSheet, StartSheet } from './components/Sheets';
import { TesterNotes } from './components/TesterNotes';
import { TaskBanner } from './components/TaskBanner';
import { Toast } from './components/ui';
import { LOCS, LOC_BY_ID } from './data';
import { SkuList } from './screens/SkuList';
import { Summary } from './screens/Summary';
import { Audits } from './screens/Audits';
import { Language } from './screens/Language';
import { InventoryManagement } from './web/InventoryManagement';
import type { TaskResult, WebCommand } from './web/InventoryManagement';
import type { CreatedTask } from './web/CreateTask';
import './web/web.css';
import { I18nProvider, LANGS, makeI18n } from './i18n';
import { PdpScreen } from './screens/Pdp';
import { PRESETS, codeFor, initialState, reducer } from './state';
import { SHOW_TASK_BANNER, taskFor } from './tasks';
import { PelicanRemoval } from './removal/pelican';
import type { RNav } from './removal/pelican';
import { removalStore, useRemoval } from './removal/store';

const SEND_MS = 1400;
const CHANGELOG = import.meta.glob('./changelog/*.md', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

/** ?view=E12&lang=es opens that view: a Pelican preset code, or an Inventory Management one (IM…). */
const LINK = new URLSearchParams(window.location.search);
const LINK_VIEW = LINK.get('view');
const LINK_LANG = LINK.get('lang');

/** Website views reachable from the navigator (codes are derived in InventoryManagement). */
const WEB_VIEWS: { id: WebCommand['id']; group: string; label: string }[] = [
  { id: 'IM1', group: 'Cycle Count History', label: 'Regular Counts' },
  { id: 'IM2', group: 'Cycle Count History', label: 'Wall to Wall Counts' },
  { id: 'IM3', group: 'Create Count Task', label: 'Select the SKUs to be added' },
  { id: 'IM4', group: 'Create Count Task', label: 'Expiry Checks selected' },
  { id: 'IM5', group: 'Create Count Task', label: 'Batches' },
  { id: 'IM6', group: 'Create Count Task', label: 'Batches · 3 batches, one expanded' },
  { id: 'IM7', group: 'Expiry Checks tasks', label: 'Expiry Checks list' },
  { id: 'IM8', group: 'Expiry Checks tasks', label: 'Task expanded · waiting for Pelican' },
  { id: 'IM9', group: 'Expiry Checks tasks', label: 'Task completed in Pelican · discrepancies' },
  { id: 'IM10', group: 'Expiry Checks tasks', label: 'Manual Adjust Batch (pencil · pop up)' },
  { id: 'IM11', group: 'Expiry Checks tasks', label: 'Task after the manual adjustment' },
  { id: 'IM12', group: 'Expiry Checks tasks', label: 'Recount List (black circle · pop up)' },
  { id: 'IM13', group: 'Expiry Checks tasks', label: 'Recount List · more products (reference)' },
  { id: 'IM14', group: 'Create Removal Task', label: 'Select the type of task · Removal Tasks' },
  { id: 'IM15', group: 'Create Removal Task', label: 'Batches and Summary' },
  { id: 'IM16', group: 'Removal tasks', label: 'Removal list · Unassigned' },
  { id: 'IM17', group: 'Removal tasks', label: 'Task expanded · waiting for Pelican' },
  { id: 'IM18', group: 'Removal tasks', label: 'Task completed in Pelican · Adjustment' },
  { id: 'IM19', group: 'Removal tasks', label: 'Adjustments will be sent (pop up)' },
  { id: 'IM20', group: 'Removal tasks', label: 'Task adjusted · Completed' },
];
/** Inventory Management use cases: a titled (blue) row, then the views it goes through. */
const WEB_CASES: { title: string; hint: string; ids: WebCommand['id'][] }[] = [
  { title: 'USE CASE 1 · Browse the history', hint: 'Regular Counts and Wall to Wall', ids: ['IM1', 'IM2'] },
  { title: 'USE CASE 2 · Create Count Tasks', hint: 'Type → strategy → batches → Create', ids: ['IM3', 'IM4', 'IM5', 'IM6'] },
  { title: 'USE CASE 3 · Follow a task from Pelican', hint: 'Sent, waiting, completed', ids: ['IM7', 'IM8', 'IM9'] },
  { title: 'USE CASE 4 · Adjust discrepancies', hint: 'Pencil → Manual Adjust Batch → Adjust', ids: ['IM9', 'IM10', 'IM11'] },
  { title: 'USE CASE 5 · Recount list', hint: 'Black circle → Request recount', ids: ['IM9', 'IM12', 'IM13'] },
  { title: 'USE CASE 6 · Remove expired units', hint: 'Create → Pelican picks → Adjust and complete', ids: ['IM14', 'IM15', 'IM16', 'IM17', 'IM18', 'IM19', 'IM20'] },
];
/** Edge cases: each one starts with a titled row, followed by the states it goes through (preset ids from state.ts). */
const USE_CASES: { title: string; hint: string; steps: string[] }[] = [
  { title: 'EDGE CASE 1 · Add an expiry date not listed', hint: 'Add Expiry Date → pick a date → type units', steps: ['pdp-hint-closed', 'calendar', 'qty-new-empty', 'pdp-new-batch'] },
  { title: 'EDGE CASE 2 · Force a recount', hint: 'Type a wrong total, e.g. Sita 6 + 3', steps: ['pdp-hint-closed', 'pdp-entered', 'pdp-discrepancy', 'pdp-recount', 'processed-recount'] },
  { title: 'EDGE CASE 3 · Out of Stock', hint: 'Slide a card to the left', steps: ['chao2-created', 'chao2-swipe', 'chao-banner', 'chao-swipe2'] },
  { title: 'EDGE CASE 5 · Weighable product', hint: 'Task 67892 · Avocado: kg only', steps: ['wk-skus', 'wk-avocado', 'wk-qty-avocado', 'wk-avocado-entered', 'wk-avocado-done'] },
  { title: 'EDGE CASE 6 · Weight-only product', hint: 'Task 67892 · Ginger: kg only', steps: ['wk-ginger', 'wk-qty-ginger', 'wk-ginger-entered'] },
  { title: 'EDGE CASE 7 · Delete an expiry date', hint: 'Slide an expiry card to the left', steps: ['pdp-three'] },
  { title: 'EDGE CASE 8 · Same product, two locations', hint: 'Chao Tuoi 1 and 2 add up to 24', steps: ['chao2-created', 'pdp-three-loc2'] },
  { title: 'EDGE CASE 4 · Errors', hint: 'Cannot be triggered by tapping', steps: ['alert-network', 'alert-wrong', 'alert-complete', 'alert-send'] },
];
/** Pelican removal flow: each view of the Removal Tasks tab. */
const REMOVAL_PRESETS = [
  { id: 'R1', code: 'R1', group: 'Removal Tasks', label: 'Removal Tasks list' },
  { id: 'R2', code: 'R2', group: 'Removal Tasks', label: 'Start task (bottom sheet)' },
  { id: 'R3', code: 'R3', group: 'Removal Tasks', label: 'Task view · To check' },
  { id: 'R4', code: 'R4', group: 'Removal Tasks', label: 'Product page · Remove units' },
  { id: 'R5', code: 'R5', group: 'Removal Tasks', label: 'Quantity keypad' },
  { id: 'R6', code: 'R6', group: 'Removal Tasks', label: 'Keypad · more than available (error)' },
  { id: 'R7', code: 'R7', group: 'Removal Tasks', label: 'Checked tab · one product checked' },
  { id: 'R8', code: 'R8', group: 'Removal Tasks', label: 'All checked · Finish Task' },
  { id: 'R9', code: 'R9', group: 'FG Removal', label: 'Task view · To check' },
  { id: 'R10', code: 'R10', group: 'FG Removal', label: 'Product page · today + FG days' },
  { id: 'R11', code: 'R11', group: 'FG Removal', label: 'Quantity keypad' },
  { id: 'R12', code: 'R12', group: 'FG Removal', label: 'All checked · Finish Task' },
];
const SAMPLE_TASK: CreatedTask = { id: '67893', date: '', skus: 3, products: ['sita', 'burine', 'chao'] };

export default function App() {
  const [s, dispatch] = useReducer(reducer, initialState, (init) => {
    const lang = LANGS.some((l) => l.id === LINK_LANG) ? (LINK_LANG as typeof init.lang) : init.lang;
    const preset = LINK_VIEW ? PRESETS.find((p) => p.code === LINK_VIEW) : undefined;
    const base = { ...init, lang };
    return preset ? reducer(base, { type: 'jump', preset: preset.id }) : base;
  });
  // Tasks created in Inventory Management arrive in Pelican's Audits list
  const [created, setCreated] = useState<CreatedTask[]>([]);
  // Counts finished in Pelican flow back to the same task in Inventory Management
  const [results, setResults] = useState<Record<string, TaskResult>>({});
  const [webCmd, setWebCmd] = useState<WebCommand | null>(null);
  const [webCode, setWebCode] = useState('IM1');
  const [rnav, setRnav] = useState<RNav | null>(null);
  const { tasks: rTasks } = useRemoval();
  const webRef = useRef<HTMLElement>(null);
  const appRef = useRef<HTMLElement>(null);
  const show = (el: HTMLElement | null) => el?.scrollIntoView({ behavior: 'smooth', inline: 'start', block: 'nearest' });
  const goWeb = (id: WebCommand['id']) => {
    if ((id === 'IM7' || id === 'IM8') && created.length === 0) {
      const d = new Date();
      const p2 = (n: number) => String(n).padStart(2, '0');
      setCreated([{ ...SAMPLE_TASK, date: `${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${d.getFullYear()} – ${p2(d.getHours())}:${p2(d.getMinutes())}` }]);
    }
    if (['IM9', 'IM10', 'IM11', 'IM12', 'IM13'].includes(id)) {
      // these views need Pelican's counts: if the task has none yet, fake a finished run with one discrepancy
      const tk = created[0] ?? { ...SAMPLE_TASK, date: '' };
      const d = new Date();
      const p2 = (n: number) => String(n).padStart(2, '0');
      if (!created[0]) setCreated([{ ...tk, date: `${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${d.getFullYear()} – ${p2(d.getHours())}:${p2(d.getMinutes())}` }]);
      if (!results[tk.id]) {
        const counted: TaskResult['counted'] = {};
        for (const l of LOCS.filter((x) => tk.products.includes(x.product))) counted[l.id] = Object.fromEntries(l.dates.map((dt, i) => [dt.replace(/\./g, '/'), l.pass[i]]));
        const first = LOCS.find((x) => tk.products.includes(x.product))!;
        const k = first.dates[0].replace(/\./g, '/');
        counted[first.id]![k] = Math.max(0, counted[first.id]![k] - 1);
        const products: TaskResult['products'] = {};
        for (const p of tk.products) products[p] = { first: LOCS.filter((l) => l.product === p).reduce((n, l) => n + Object.values(counted[l.id] ?? {}).reduce((x, y) => x + y, 0), 0), recount: null };
        setResults((r) => ({ ...r, [tk.id]: { at: `${p2(d.getDate())}.${p2(d.getMonth() + 1)}.${d.getFullYear()} – ${p2(d.getHours())}:${p2(d.getMinutes())}`, counted, products } }));
      }
    }
    if (id === 'IM16') removalStore.seed('unassigned');
    if (id === 'IM17') removalStore.seed('inprogress');
    if (id === 'IM18' || id === 'IM19') removalStore.seed('completed');
    if (id === 'IM20') removalStore.seed('adjusted');
    setWebCmd((c) => ({ id, n: (c?.n ?? 0) + 1 }));
    show(webRef.current);
  };

  const jumpRemoval = (id: string) => {
    const kinds: Record<string, Parameters<typeof removalStore.seed>[0]> = { R1: 'unassigned', R2: 'unassigned', R3: 'inprogress', R4: 'inprogress', R5: 'inprogress', R6: 'inprogress', R7: 'checking', R8: 'allchecked' };
    const fg = ['R9', 'R10', 'R11', 'R12'].includes(id);
    if (fg) removalStore.seedFg(id === 'R12' ? 'allchecked' : 'inprogress');
    else removalStore.seed(kinds[id]);
    dispatch({ type: 'jump', preset: 'removal' });
    if (fg) {
      const b = { taskId: '78001', tab: 'check' as const };
      setRnav(id === 'R9' ? { ...b, screen: 'task' } : id === 'R12' ? { ...b, screen: 'task', tab: 'checked' } : { ...b, screen: 'product', skuId: 'fgavocado', keypad: id === 'R11', value: id === 'R11' ? '5' : '' });
      setTimeout(() => show(appRef.current), 50);
      return;
    }
    const base = { taskId: '78000', tab: 'check' as const };
    setRnav(
      id === 'R1' ? null
      : id === 'R2' ? { ...base, screen: 'start' }
      : id === 'R3' ? { ...base, screen: 'task' }
      : id === 'R7' ? { ...base, screen: 'task', tab: 'checked' }
      : id === 'R8' ? { ...base, screen: 'task' }
      : { ...base, screen: 'product', skuId: id === 'R4' ? 'sita' : 'sita', keypad: id === 'R5' || id === 'R6', value: id === 'R6' ? '99' : id === 'R5' ? '3' : '' },
    );
    setTimeout(() => show(appRef.current), 50);
  };
  const rcode = (() => {
    if (!rnav) return s.screen === 'audits' && s.auditsTab === 'removal' ? 'R1' : null;
    if (rnav.screen === 'start') return 'R2';
    if (rnav.taskId === '78001') {
      const t = rTasks.find((x) => x.id === '78001');
      return rnav.screen === 'product' ? (rnav.keypad ? 'R11' : 'R10') : t && t.skus.every((x) => t.removed[x.id] != null) ? 'R12' : 'R9';
    }
    if (rnav.screen === 'product') {
      const t = rTasks.find((x) => x.id === rnav.taskId);
      const sk = t?.skus.find((x) => x.id === rnav.skuId);
      return rnav.keypad ? (sk && Number(rnav.value || 0) > sk.lines.reduce((n, l) => n + l.stock, 0) ? 'R6' : 'R5') : 'R4';
    }
    const t = rTasks.find((x) => x.id === rnav.taskId);
    return t && t.skus.every((x) => t.removed[x.id] != null) ? 'R8' : rnav.tab === 'checked' ? 'R7' : 'R3';
  })();
  const rBack = () => {
    if (!rnav) return dispatch({ type: 'androidBack' });
    if (rnav.screen === 'product') setRnav(rnav.keypad ? { ...rnav, keypad: false } : { ...rnav, screen: 'task' });
    else setRnav(null);
  };

  // Opening a shared link: land on that view (website views via the same command the navigator sends)
  useEffect(() => {
    if (!LINK_VIEW) return;
    if (/^IM\d+$/.test(LINK_VIEW) && WEB_VIEWS.some((v) => v.id === LINK_VIEW)) goWeb(LINK_VIEW as WebCommand['id']);
    else if (REMOVAL_PRESETS.some((p) => p.id === LINK_VIEW)) jumpRemoval(LINK_VIEW);
    else if (PRESETS.some((p) => p.code === LINK_VIEW)) setTimeout(() => show(appRef.current), 50);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (s.screen !== 'summary' || !created.some((c) => c.id === s.taskId)) return;
    const counted: TaskResult['counted'] = {};
    const products: TaskResult['products'] = {};
    for (const l of LOCS.filter((x) => s.scope.includes(x.product))) {
      const byDate: Record<string, number> = {};
      for (const d of l.dates) byDate[d.replace(/\./g, '/')] = 0;
      if (!s.locs[l.id].oos) for (const b of s.locs[l.id].batches) byDate[b.date.replace(/\./g, '/')] = (byDate[b.date.replace(/\./g, '/')] ?? 0) + b.qty;
      counted[l.id] = byDate;
    }
    for (const p of s.scope) {
      const final = LOCS.filter((l) => l.product === p).reduce((n, l) => n + Object.values(counted[l.id] ?? {}).reduce((x, y) => x + y, 0), 0);
      const first = s.firstCount[p];
      products[p] = first != null ? { first, recount: final } : { first: final, recount: null };
    }
    const now = new Date();
    const p2 = (n: number) => String(n).padStart(2, '0');
    const at = `${p2(now.getDate())}.${p2(now.getMonth() + 1)}.${now.getFullYear()} – ${p2(now.getHours())}:${p2(now.getMinutes())}`;
    setResults((r) => ({ ...r, [s.taskId]: { at, counted, products } }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.screen, s.taskId]);

  // Alerts auto-dismiss; a new alert (new id) restarts the timer.
  useEffect(() => {
    if (!s.alert) return;
    const t = setTimeout(() => dispatch({ type: 'alert', text: null }), 3500);
    return () => clearTimeout(t);
  }, [s.alert]);

  // "Send" shows a spinner, then lands on the summary.
  useEffect(() => {
    if (!s.sending) return;
    const t = setTimeout(() => dispatch({ type: 'sent' }), SEND_MS);
    return () => clearTimeout(t);
  }, [s.sending]);

  const i18n = makeI18n(s.lang);
  const code = codeFor(s);
  const linkTo = (view: string, lang?: string) => () => `${window.location.origin}${window.location.pathname}?view=${view}${lang && lang !== 'en' ? `&lang=${lang}` : ''}`;

  const androidFrame = (content: React.ReactNode) => (
    <div className="android" aria-label="Android device">
      <div className="android__screen">
        <div className="android__status" aria-hidden>
          <span className="android__time">13:07</span>
          <span className="android__cam" />
          <span className="android__icons">
            <svg width="16" height="12" viewBox="0 0 16 12" fill="#fff"><path d="M8 11.5 0.5 3.6a10.7 10.7 0 0 1 15 0z" /></svg>
            <svg width="12" height="12" viewBox="0 0 12 12" fill="#fff"><path d="M12 12V0L0 12z" /></svg>
            <svg width="20" height="12" viewBox="0 0 20 12" fill="none"><rect x="0.5" y="1" width="16" height="10" rx="2.5" stroke="#fff" /><rect x="2" y="2.5" width="11" height="7" rx="1.2" fill="#fff" /><rect x="17.5" y="4" width="2" height="4" rx="1" fill="#fff" /></svg>
          </span>
        </div>
        {content}
        <nav className="android__nav" aria-label="Android navigation">
          <button type="button" aria-label="Back" onClick={rBack}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="#fff"><path d="M18 3v18L4 12z" /></svg>
          </button>
          <button type="button" aria-label="Home" onClick={() => (setRnav(null), dispatch({ type: 'reset' }))}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.4"><circle cx="12" cy="12" r="8" /></svg>
          </button>
          <button type="button" aria-label="Recent apps" disabled>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.4"><rect x="4" y="4" width="16" height="16" rx="3" /></svg>
          </button>
        </nav>
      </div>
    </div>
  );

  const config: ShellConfig = {
    changelog: CHANGELOG,
    startExpanded: false,
    products: [
      {
        id: 'web',
        title: 'Inventory Management - Creation & Adjustment Flow',
        personas: ['Store Manager', 'Inventory Controllers'],
        tags: ['Web', 'Back-office', 'Desktop'],
        viewTag: (
          <>
            View <b>{webCode}</b>
          </>
        ),
        copyLink: linkTo(webCode),
        toggles: { dark: false, phone: false },
        flows: {
          presets: WEB_VIEWS.map((v) => ({ id: v.id, code: v.id, group: v.group, label: v.label })),
          activeCode: webCode,
          onJump: (id) => goWeb(id as WebCommand['id']),
          allLabel: 'Inventory Management',
          sections: [{ name: 'Use cases', items: WEB_CASES.map((u) => ({ title: u.title, hint: u.hint, presetIds: u.ids })) }],
        },
        render: () => (
          <InventoryManagement created={created} results={results} command={webCmd} onCode={setWebCode} onCreateTasks={(t) => setCreated((c) => [...t.map((x, i) => ({ ...x, id: String(67893 + c.length + i) })), ...c])} />
        ),
      },
      {
        id: 'app',
        kind: 'app',
        title: 'Pelican',
        personas: ['Pickers'],
        tags: ['Mobile app', 'Cycle Counts'],
        viewTag: (
          <>
            View <b>{rcode ?? code ?? '·'}</b>
          </>
        ),
        copyLink: linkTo(rcode ?? code, s.lang),
        toggles: { dark: false },
        initialDark: true,
        frame: (content) => androidFrame(content),
        flows: {
          presets: [...PRESETS.map((p) => ({ id: p.id, code: p.code, group: p.group, label: p.label })), ...REMOVAL_PRESETS],
          activeCode: rcode ?? code,
          onJump: (id) => (id.startsWith('R') && /^R\d$/.test(id) ? jumpRemoval(id) : (setRnav(null), dispatch({ type: 'jump', preset: id }))),
          allLabel: 'Pelican',
          sections: [{ name: 'Use cases', items: [{ title: 'USE CASE · Remove expired units', hint: 'Start → remove → keypad → Finish Task', presetIds: ['R1', 'R2', 'R3', 'R4', 'R5', 'R6', 'R7', 'R8'] }, { title: 'USE CASE · FG Removal', hint: 'Fresh units past their freshness guarantee (today + FG days)', presetIds: ['R1', 'R9', 'R10', 'R11', 'R12'] }] }, { name: 'Edge cases', items: USE_CASES.map((u) => ({ title: u.title, hint: u.hint, presetIds: u.steps })) }],
        },
        language: { value: s.lang, options: LANGS.map((l) => ({ id: l.id, label: l.label })), onChange: (id) => dispatch({ type: 'setLang', lang: id as typeof s.lang }) },
        sidebar: <TesterNotes s={s} code={code} />,
        render: () => (
          <div className={SHOW_TASK_BANNER ? 'app' : 'app app--no-banner'}>
            {SHOW_TASK_BANNER && <TaskBanner task={taskFor(s)} code={code} />}

            <div className="app__view" dir={i18n.rtl ? 'rtl' : 'ltr'} lang={s.lang}>
              {s.screen === 'audits' && <Audits tab={s.auditsTab} created={created} dispatch={dispatch} onOpenRemoval={(id) => setRnav({ screen: 'start', taskId: id, tab: 'check' })} />}
              {s.screen === 'language' && <Language dispatch={dispatch} />}
              {s.screen === 'skus' && <SkuList s={s} dispatch={dispatch} />}
              {s.screen === 'summary' && <Summary taskId={s.taskId} skus={s.scope.length} alerts={s.discrepancies} dispatch={dispatch} />}

              {s.sheet === 'start' && <StartSheet taskId={s.taskId} dispatch={dispatch} />}
              {s.sheet === 'send' && <SendSheet taskId={s.taskId} skus={s.scope.length} alerts={s.discrepancies} dispatch={dispatch} />}
              {s.pdp && <PdpScreen pdp={s.pdp} recount={s.recount[LOC_BY_ID[s.pdp.loc].product]} hintClosed={s.hintClosed} dispatch={dispatch} />}
              {rnav && <PelicanRemoval nav={rnav} setNav={setRnav} />}
              {s.detail && <DetailModal product={s.detail} dispatch={dispatch} />}
              {s.sending && (
                <div className="spinner-wrap" role="status" aria-label="Sending">
                  <div className="spinner" />
                </div>
              )}

              {s.alert && (
                <Toast key={s.alert.id} onClick={() => dispatch({ type: 'alert', text: null })}>
                  {i18n.t(`alert.${s.alert.text}` as 'alert.error')}
                </Toast>
              )}
            </div>
          </div>
        ),
      },
    ],
  };

  return (
    <I18nProvider value={i18n}>
      <PrototypeShell config={config} />
    </I18nProvider>
  );
}
