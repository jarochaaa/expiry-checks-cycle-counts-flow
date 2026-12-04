import { useEffect, useState } from 'react';
import carrot from '../assets/web/carrot.svg';
import { CreateTask } from './CreateTask';
import { AdjustModal, RecountModal, TaskDetail, taskTotals } from './TaskDetail';
import type { TaskResult } from './TaskDetail';
import type { CreateInitial, CreatedTask } from './CreateTask';
import { ConfirmAdjust, RemovalRows } from '../removal/web';
import { removalStore, useRemoval } from '../removal/store';

const KPIS = [
  { label: 'Count Task Completed', value: '450', icon: 'bottle' },
  { label: 'Total SKUs Counted', value: '3.850', icon: 'layers' },
  { label: 'Share of Assortment', value: '12%', icon: 'grid' },
  { label: 'SKUs Defect Rate', value: '40%', icon: 'archive' },
  { label: 'Unit Defect Rate', value: '80%', icon: 'archive' },
] as const;

const EXPIRY_KPIS = [
  { label: 'Expiry Audit completed', value: '450', icon: 'bottle' },
  { label: 'Total SKUs Checked', value: '3.850', icon: 'layers' },
  { label: 'Total Units Checked', value: '3.850', icon: 'layers' },
  { label: 'SKUs Defect Rate', value: '40%', icon: 'grid' },
  { label: 'Unit Defect Rate', value: '80%', icon: 'archive' },
] as const;

const ROWS = [
  { id: '59112207', name: 'Annual Count Task - Store 556683', sample: 'Full Store' },
  { id: '59112207', name: 'Full store count - Quarter 1 - Store 9995', sample: 'Partial Locations' },
  { id: '59112207', name: 'Annual Count Task - Store 123', sample: 'Full Store' },
  { id: '59112207', name: 'Annual Count Task - Store 556683', sample: 'Full Store' },
  { id: '59112207', name: 'Full store count - Quarter 1 - Store 9995', sample: 'Full Store' },
];

const Svg = ({ children, size = 14 }: { children: React.ReactNode; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {children}
  </svg>
);

const Icon = {
  home: <Svg><path d="M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10" /></Svg>,
  refresh: <Svg><path d="M20 11a8 8 0 0 0-14-4M4 4v4h4M4 13a8 8 0 0 0 14 4M20 20v-4h-4" /></Svg>,
  globe: <Svg><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18" /></Svg>,
  pin: <Svg><path d="M12 21s7-6 7-11a7 7 0 0 0-14 0c0 5 7 11 7 11z" /><circle cx="12" cy="10" r="2.5" /></Svg>,
  search: <Svg size={14}><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></Svg>,
  down: <Svg size={14}><path d="M12 4v16M6 14l6 6 6-6" /></Svg>,
  chevron: <Svg size={14}><path d="M6 9l6 6 6-6" /></Svg>,
  filter: <Svg size={18}><path d="M3 4h18l-7 9v6l-4 2v-8L3 4z" /></Svg>,
  bottle: <Svg><path d="M10 3h4v4l2 3v11H8V10l2-3V3z" /></Svg>,
  layers: <Svg><path d="M12 3l9 5-9 5-9-5 9-5zM3 13l9 5 9-5" /></Svg>,
  grid: <Svg><rect x="4" y="4" width="7" height="7" /><rect x="13" y="4" width="7" height="7" /><rect x="4" y="13" width="7" height="7" /><rect x="13" y="13" width="7" height="7" /></Svg>,
  archive: <Svg><rect x="3" y="4" width="18" height="5" /><path d="M5 9v11h14V9M10 13h4" /></Svg>,
};

export type { TaskResult };

/** Jump requested from the left navigator: which view of the website to show. */
export interface WebCommand {
  id: 'IM1' | 'IM2' | 'IM3' | 'IM4' | 'IM5' | 'IM6' | 'IM7' | 'IM8' | 'IM9' | 'IM10' | 'IM11' | 'IM12' | 'IM13' | 'IM14' | 'IM15' | 'IM16' | 'IM17' | 'IM18' | 'IM19' | 'IM20';
  n: number;
}

export function InventoryManagement({ created, results, command, onCode, onCreateTasks }: { created: CreatedTask[]; results: Record<string, TaskResult>; command: WebCommand | null; onCode: (code: string) => void; onCreateTasks: (tasks: CreatedTask[]) => void }) {
  const [creating, setCreating] = useState(false);
  const [sent, setSent] = useState<number | null>(null);
  const [tab, setTab] = useState<'regular' | 'wall' | 'expiry' | 'removal'>('regular');
  const [open, setOpen] = useState<number | null>(null);
  const [openTask, setOpenTask] = useState<string | null>(null);
  const [initial, setInitial] = useState<CreateInitial | undefined>(undefined);
  const [popupCode, setPopupCode] = useState('IM3');
  const [reviewing, setReviewing] = useState<string | null>(null); // task whose "Manual Adjust Batch" is open
  const [recounting, setRecounting] = useState<string | null>(null); // task whose "Recount List" is open
  const [recountRef, setRecountRef] = useState(false); // IM13: the same list with every product, for reference
  const [note, setNote] = useState<string | null>(null);
  const [adjusted, setAdjusted] = useState<Record<string, boolean>>({});
  const [rOpen, setROpen] = useState<string | null>(null); // removal task opened in the list
  const [rConfirm, setRConfirm] = useState(false); // "Adjustments will be sent"
  const { tasks: rTasks } = useRemoval();
  const rTask = rTasks.find((x) => x.id === rOpen);

  // View codes: every state of the website has one (IM1…IM9), shown in the title and used by the navigator
  const code = creating ? popupCode : rConfirm ? 'IM19' : tab === 'removal' ? (rTask ? (rTask.status === 'adjusted' ? 'IM20' : rTask.status === 'completed' ? 'IM18' : 'IM17') : 'IM16') : reviewing ? 'IM10' : recounting ? (recountRef ? 'IM13' : 'IM12') : tab === 'regular' ? 'IM1' : tab === 'wall' ? 'IM2' : openTask ? (adjusted[openTask] ? 'IM11' : results[openTask] ? 'IM9' : 'IM8') : 'IM7';
  useEffect(() => {
    onCode(code);
  }, [code]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!command) return;
    const c = command.id;
    setSent(null);
    if (/^IM(1[4-9]|20)$/.test(c)) {
      setRConfirm(false);
      setRecounting(null);
      setReviewing(null);
      if (c === 'IM14' || c === 'IM15') {
        setInitial({ step: c === 'IM14' ? 1 : 2, tab: 'removal' });
        setCreating(true);
      } else {
        setCreating(false);
        setTab('removal');
        setOpenTask(null);
        const first = removalStore.get().tasks[0]?.id ?? null;
        setROpen(c === 'IM16' ? null : first);
        setRConfirm(c === 'IM19');
      }
      return;
    }
    if (c === 'IM1' || c === 'IM2' || c === 'IM7' || c === 'IM8' || c === 'IM9' || c === 'IM10' || c === 'IM11' || c === 'IM12' || c === 'IM13') {
      setRecountRef(c === 'IM13');
      setCreating(false);
      setReviewing(null);
      setRecounting(null);
      setTab(c === 'IM1' ? 'regular' : c === 'IM2' ? 'wall' : 'expiry');
      const first = created[0]?.id ?? null;
      setOpenTask(c === 'IM8' || c === 'IM9' || c === 'IM10' || c === 'IM11' || c === 'IM12' || c === 'IM13' ? first : null);
      if (c === 'IM10' && first) setReviewing(first);
      if ((c === 'IM12' || c === 'IM13') && first) setRecounting(first);
      if (first) setAdjusted((a) => ({ ...a, [first]: c === 'IM11' }));
    } else {
      setInitial(c === 'IM3' ? undefined : c === 'IM4' ? { step: 1, pick: true } : c === 'IM5' ? { step: 2 } : { step: 2, batches: 3, expand: true });
      setCreating(true);
    }
  }, [command]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="im" lang="en" dir="ltr">
      <header className="im__header">
        <div className="im__brand">
          <img src={carrot} alt="" width={24} height={24} />
          <h1>Cycle Count History</h1>
        </div>
        <label className="im__search">
          <input type="text" placeholder="Search by Cycle Count ID, Batch ID, SKU" aria-label="Search" />
          <span className="im__search-icon">{Icon.search}</span>
        </label>
        <div className="im__vendor" role="button" tabIndex={0} aria-label="Vendor">
          <b>Darkstores QA Vendor 001</b>
          <span className="im__down">{Icon.down}</span>
        </div>
        <button type="button" className="im__create" onClick={() => (setInitial(undefined), setCreating(true))}>
          Create Count Task
        </button>
      </header>

      <div className="im__body">
        <nav className="im__nav" aria-hidden>
          <div className="im__nav-pill">
            <span>{Icon.home}</span>
            <span className="im__nav--on">{Icon.refresh}</span>
            <span>{Icon.globe}</span>
            <span>{Icon.pin}</span>
          </div>
        </nav>

        <main className="im__main">
          <div className="im__kpis">
            {(tab === 'expiry' || tab === 'removal' ? EXPIRY_KPIS : KPIS).map((k) => (
              <div key={k.label} className="im__kpi">
                <span className="im__kpi-icon">{Icon[k.icon]}</span>
                <span className="im__kpi-label">{k.label}</span>
                <em>Monthly</em>
                <b>{k.value}</b>
              </div>
            ))}
          </div>

          <div className="im__tabs" role="tablist">
            <button type="button" role="tab" aria-selected={tab === 'regular'} onClick={() => (setTab('regular'))}>
              Regular Counts
            </button>
            <button type="button" role="tab" aria-selected={tab === 'wall'} onClick={() => (setTab('wall'))}>
              Wall to Wall Counts
            </button>
            <button type="button" role="tab" aria-selected={tab === 'expiry'} onClick={() => (setTab('expiry'))}>
              Expiry Checks
            </button>
            <button type="button" role="tab" aria-selected={tab === 'removal'} onClick={() => setTab('removal')}>
              Removals
            </button>
          </div>

          <div className="im__filter">
            <span>
              {Icon.filter}
              <b>Filter</b>
            </span>
            <span className="im__filter-btn">{Icon.down}</span>
          </div>

          {tab === 'removal' ? (
            <RemovalRows openId={rOpen} onOpen={setROpen} onAdjust={() => setRConfirm(true)} />
          ) : tab === 'expiry' ? (
            <>
            <section className="im__table">
              <div className="im__row im__row--exp im__row--head">
                <span>CYCLE COUNT ID</span>
                <span>STATUS</span>
                <span>PRODUCTS</span>
                <span>LAST UPDATED</span>
                <span>COMPLETED AT</span>
                <span>PICKER</span>
                <span />
              </div>
              {created.map((t) => {
                const isOpen = openTask === t.id;
                const res = results[t.id];
                const adj = !!adjusted[t.id];
                const [d, tm] = (res ? res.at : t.date).split(' – ');
                const tot = taskTotals(t, res, adj);
                const label = !res ? 'Unassigned' : tot.discrepancies ? 'Discrepancy' : 'Completed';
                const status = (
                  <span className={!res ? 'im__status' : tot.discrepancies ? 'im__status im__status--bad' : 'im__status im__status--done'}>
                    <b>{label}</b>
                    <i />
                    <i />
                    <i />
                  </span>
                );
                const stamp = (
                  <span>
                    {d.replace(/\//g, '.')}
                    <br />
                    {tm}
                  </span>
                );
                return (
                  <div key={t.id} className={isOpen ? 'im__task im__task--open' : 'im__task'}>
                    {isOpen ? (
                      <TaskDetail task={t} res={res} adjusted={adj} status={status} date={d.replace(/\//g, '.')} time={tm} onClose={() => setOpenTask(null)} onAdjust={() => setReviewing(t.id)} onRecount={() => setRecounting(t.id)} />
                    ) : (
                      <div className="im__row im__row--exp">
                        <span>{t.id}</span>
                        {status}
                        <span>
                          {t.skus} SKU{t.skus === 1 ? '' : 's'}
                        </span>
                        {stamp}
                        {res ? stamp : <span>-</span>}
                        <span>{res ? 'Pelican user' : '-'}</span>
                        <button type="button" className="im__expand" aria-label={`Expand task ${t.id}`} aria-expanded={false} onClick={() => setOpenTask(t.id)}>
                          {Icon.chevron}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
              {[0, 1].map((i) => (
                <div key={i} className="im__row im__row--exp">
                  <span>59112207</span>
                  <span className="im__status">
                    <b>Unassigned</b>
                    <i />
                    <i />
                    <i />
                  </span>
                  <span>120 SKUs</span>
                  <span>
                    20.03.2023
                    <br />
                    14:05:25
                  </span>
                  <span>-</span>
                  <span>-</span>
                  <span />
                </div>
              ))}
            </section>
            </>
          ) : (
          <section className="im__table">
            <div className="im__row im__row--head">
              <span>Wall to wall<br />ID</span>
              <span>Full store count<br />reference name</span>
              <span>status</span>
              <span>SKUs</span>
              <span>Location<br />sample</span>
              <span>locations<br />amount</span>
              <span>Place At</span>
              <span />
            </div>
            {tab !== 'regular' ? (
              ROWS.map((r, i) => (
                <div key={i} className="im__row">
                  <span>{r.id}</span>
                  <span>{r.name}</span>
                  <span className="im__status">
                    <b>Unassigned</b>
                    <i />
                    <i />
                    <i />
                  </span>
                  <span>120 SKUs</span>
                  <span>{r.sample}</span>
                  <span>250</span>
                  <span>
                    20.03.2023
                    <br />
                    14:05:25 AM
                  </span>
                  <button type="button" className={open === i ? 'im__expand im__expand--open' : 'im__expand'} aria-label="Expand row" aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)}>
                    {Icon.chevron}
                  </button>
                </div>
              ))
            ) : (
              <p className="im__empty">No regular counts to show.</p>
            )}
          </section>
          )}
        </main>
      </div>

      {reviewing && results[reviewing] && (
        <AdjustModal
          key={reviewing}
          task={created.find((t) => t.id === reviewing)!}
          res={results[reviewing]}
          onClose={() => setReviewing(null)}
          onAdjust={() => {
            setAdjusted((a) => ({ ...a, [reviewing]: true }));
            setReviewing(null);
          }}
        />
      )}
      {recounting && results[recounting] && (
        <RecountModal
          key={'rc' + recounting}
          task={created.find((t) => t.id === recounting)!}
          res={results[recounting]}
          reference={recountRef}
          onClose={() => setRecounting(null)}
          onRequest={(n) => {
            setRecounting(null);
            setNote(`Recount requested for ${n} product${n === 1 ? '' : 's'}`);
            setTimeout(() => setNote(null), 4000);
          }}
        />
      )}
      {rConfirm && rOpen && (
        <ConfirmAdjust
          onCancel={() => setRConfirm(false)}
          onApply={() => {
            removalStore.apply(rOpen);
            setRConfirm(false);
            setNote('Adjustments applied');
            setTimeout(() => setNote(null), 4000);
          }}
        />
      )}
      {creating && (
        <CreateTask
          onRemoval={(n) => {
            setCreating(false);
            setTab('removal');
            setROpen(null);
            setNote(`${n} Removal task${n === 1 ? '' : 's'} sent to Pelican`);
            setTimeout(() => setNote(null), 4000);
          }}
          key={command?.n ?? 0}
          initial={initial}
          onView={setPopupCode}
          onClose={() => setCreating(false)}
          onCreate={(tasks) => {
            setCreating(false);
            setTab('expiry');
            setSent(tasks.length);
            onCreateTasks(tasks);
            setTimeout(() => setSent(null), 4000);
          }}
        />
      )}
      {note && (
        <div className="im-toast" role="status">
          {note}
        </div>
      )}
      {sent != null && (
        <div className="im-toast" role="status">
          {sent} Expiry Checks task{sent > 1 ? 's' : ''} sent to Pelican
        </div>
      )}
    </div>
  );
}
