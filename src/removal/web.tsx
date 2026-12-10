import { useState } from 'react';
import type { ReactNode } from 'react';
import { PRODUCTS } from '../data';
import { KIND_LABEL, isDue, REASONS, SAMPLE, expiredUnits, isExpired, lineKey, removalStore, skuLabel, split, taskExpired, totalStock, useRemoval } from './store';
import type { RSku, RTask, Reason } from './store';
import './removal.css';

const S = ({ children, size = 16 }: { children: ReactNode; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {children}
  </svg>
);
const I = {
  back: <S><path d="M19 12H5M11 6l-6 6 6 6" /></S>,
  close: <S size={18}><path d="M5 5l14 14M19 5L5 19" /></S>,
  up: <S size={18}><path d="M6 15l6-6 6 6" /></S>,
  down: <S size={18}><path d="M6 9l6 6 6-6" /></S>,
  minus: <S size={14}><path d="M5 12h14" /></S>,
  plus: <S size={14}><path d="M12 5v14M5 12h14" /></S>,
  skus: <S size={18}><path d="M12 3l9 5-9 5-9-5 9-5zM3 13l9 5 9-5" /></S>,
  units: <S size={18}><path d="M4 8h14v12H4zM7 5h14v12" /></S>,
  batch: <S size={18}><path d="M10 3h4v4l2 3v11H8V10l2-3V3z" /></S>,
  dl: <S size={16}><path d="M12 4v11M7 11l5 5 5-5M5 20h14" /></S>,
  img: <S size={20}><rect x="4" y="5" width="16" height="14" rx="2" /><circle cx="9" cy="10" r="1.5" /><path d="M5 18l5-5 4 4 2-2 3 3" /></S>,
  prev: <S size={14}><path d="M15 6l-6 6 6 6" /></S>,
  next: <S size={14}><path d="M9 6l6 6-6 6" /></S>,
};

const Thumb = ({ s }: { s: RSku }) => (
  <span className="rm-thumb">
    <img src={PRODUCTS[s.product].image} alt="" />
  </span>
);

/** Step 2 of "Create a Removal Task": summary, steppers and collapsible batches (IM15). */
export function CreateRemoval({ onClose, onBack, onCreated }: { onClose: () => void; onBack: () => void; onCreated: (n: number) => void }) {
  const [nSkus, setNSkus] = useState(5);
  const [nBatches, setNBatches] = useState(2);
  const [open, setOpen] = useState<number | null>(0);
  const skus = SAMPLE.slice(0, nSkus);
  const nb = Math.min(nBatches, skus.length);
  // 5 SKUs in 2 batches → 3 + 2 (same split rule as the counting flow)
  const batches: RSku[][] = Array.from({ length: nb }, () => []);
  skus.forEach((s, i) => batches[Math.min(nb - 1, Math.floor((i * nb) / skus.length))].push(s));
  const units = skus.reduce((n, s) => n + expiredUnits(s), 0);
  const Stepper = ({ icon, label, value, min, max, onChange }: { icon: ReactNode; label: string; value: number; min: number; max: number; onChange: (n: number) => void }) => (
    <div className="rm-step">
      {icon}
      <b>{label}</b>
      <div className="rm-step__ctl">
        <button type="button" aria-label={`Decrease ${label}`} disabled={value <= min} onClick={() => onChange(value - 1)}>{I.minus}</button>
        <span>{value}</span>
        <button type="button" aria-label={`Increase ${label}`} disabled={value >= max} onClick={() => onChange(value + 1)}>{I.plus}</button>
      </div>
    </div>
  );
  return (
    <div className="im-modal-wrap" onClick={onClose}>
      <div className="rm-create" role="dialog" aria-label="Create a Removal Task" onClick={(e) => e.stopPropagation()}>
        <header className="rm-create__head">
          <h2>Create a Removal Task</h2>
          <button type="button" aria-label="Close" onClick={onClose}>{I.close}</button>
        </header>
        <div className="rm-create__steppers">
          <Stepper icon={I.skus} label="SKUs to be removed" value={nSkus} min={1} max={SAMPLE.length} onChange={(n) => { setNSkus(n); setNBatches((b) => Math.min(b, n)); }} />
          <Stepper icon={I.batch} label="Number of Batches" value={nb} min={1} max={skus.length} onChange={setNBatches} />
        </div>
        <div className="rm-create__body">
          <div className="rm-create__title">
            <button type="button" aria-label="Back" onClick={onBack}>{I.back}</button>
            <h3>2. Batches and Summary</h3>
            <span className="ct__pager ct__pager--2" aria-hidden><i /><i /></span>
          </div>
          <div className="rm-sum">
            <h4>Removal Sample</h4>
            <div className="rm-sum__cards">
              <div><span>{I.skus}Total expired SKUs</span><b>{skus.length}</b></div>
              <div><span>{I.units}Total expired units</span><b>{units}</b></div>
              <div className="rm-sum__on"><span>{I.batch}Total batches</span><b>{nb}</b></div>
            </div>
          </div>
          <div className="rm-batches">
            {batches.map((b, i) => (
              <section key={i} className="rm-batch">
                <header>
                  <span className="rm-batch__tag">Batch {i + 1}</span>
                  <span className="rm-batch__n">{I.skus}{b.length}</span>
                  <span className="rm-batch__n">{I.units}{b.reduce((n, s) => n + expiredUnits(s), 0)}</span>
                  <button type="button" aria-label={open === i ? `Collapse batch ${i + 1}` : `Expand batch ${i + 1}`} aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)}>
                    {open === i ? I.up : I.down}
                  </button>
                </header>
                {open === i && (
                  <div className="rm-tbl">
                    <div className="rm-tbl__head"><span>SKUs</span><span>Exp. Date</span><span>Expired units</span></div>
                    {b.flatMap((s) =>
                      s.lines.filter((l) => isExpired(l.exp)).map((l) => (
                        <div key={s.id + l.exp} className="rm-tbl__row">
                          <div className="rm-sku">
                            <Thumb s={s} />
                            <div>
                              <div>{s.name}</div>
                              <div><b>Category:</b> {s.category} - SKU: {s.sku}</div>
                              <div><b>Location:</b> {s.loc}</div>
                            </div>
                          </div>
                          <span>{l.exp}</span>
                          <span><em className="rm-pill">{l.stock}</em></span>
                        </div>
                      )),
                    )}
                  </div>
                )}
              </section>
            ))}
          </div>
        </div>
        <div className="rm-create__foot">
          <button
            type="button"
            className="rm-create__go"
            onClick={() => {
              removalStore.create(batches);
              onCreated(batches.length);
            }}
          >
            Create
          </button>
        </div>
      </div>
    </div>
  );
}

const STATUS: Record<RTask['status'], string> = { unassigned: 'Unassigned', inprogress: 'In progress', completed: 'Adjustment', adjusted: 'Completed' };
const Status = ({ t }: { t: RTask }) => (
  <span className={t.status === 'unassigned' ? 'im__status' : t.status === 'inprogress' ? 'im__status im__status--prog' : t.status === 'completed' ? 'im__status im__status--adj' : 'im__status im__status--done'}>
    <b>{STATUS[t.status]}</b>
    <i />
    <i />
    <i />
  </span>
);
const split2 = (d: string) => d.split(' – ');

/** Removal tasks listed under the Expiry Checks tab: row, and the opened task with its adjustments (IM16–IM18, IM20). */
export function RemovalRows({ openId, onOpen, onAdjust, rowsOnly }: { openId: string | null; onOpen: (id: string | null) => void; onAdjust: (id: string) => void; rowsOnly?: boolean }) {
  const { tasks } = useRemoval();
  const items = tasks.map((t) => {
        const isOpen = openId === t.id;
        const [d, tm] = split2(t.completedAt ?? t.date);
        const row = (
          <div className="im__row im__row--rm">
            <span>{t.id}</span>
            <span>{KIND_LABEL[t.kind]}</span>
            <Status t={t} />
            <span>{t.skus.length} SKU{t.skus.length === 1 ? '' : 's'}</span>
            <span>{d.replace(/\//g, '.')}<br />{tm}</span>
            <span>{t.picker ?? '-'}</span>
            <button type="button" className={isOpen ? 'im__expand im__expand--open' : 'im__expand'} aria-label={`${isOpen ? 'Collapse' : 'Expand'} task ${t.id}`} aria-expanded={isOpen} onClick={() => onOpen(isOpen ? null : t.id)}>
              {I.down}
            </button>
          </div>
        );
        return (
          <div key={t.id} className={isOpen ? 'im__task im__task--open' : 'im__task'}>
            {row}
            {isOpen && <RemovalDetail t={t} onAdjust={() => onAdjust(t.id)} />}
          </div>
        );
      });
  if (rowsOnly) return <>{items}</>;
  return (
    <section className="im__table rm-list" aria-label="Removal tasks">
      <div className="im__row im__row--rm im__row--head">
        <span>AUDIT ID</span>
        <span>TASK TYPE</span>
        <span>STATUS</span>
        <span>SKUS</span>
        <span>LAST UPDATE</span>
        <span>PICKER</span>
        <span />
      </div>
      {tasks.map((t) => {
        const isOpen = openId === t.id;
        const [d, tm] = split2(t.completedAt ?? t.date);
        const row = (
          <div className="im__row im__row--rm">
            <span>{t.id}</span>
            <span>{KIND_LABEL[t.kind]}</span>
            <Status t={t} />
            <span>{t.skus.length} SKU{t.skus.length === 1 ? '' : 's'}</span>
            <span>{d.replace(/\//g, '.')}<br />{tm}</span>
            <span>{t.picker ?? '-'}</span>
            <button type="button" className={isOpen ? 'im__expand im__expand--open' : 'im__expand'} aria-label={`${isOpen ? 'Collapse' : 'Expand'} task ${t.id}`} aria-expanded={isOpen} onClick={() => onOpen(isOpen ? null : t.id)}>
              {I.down}
            </button>
          </div>
        );
        return (
          <div key={t.id} className={isOpen ? 'im__task im__task--open' : 'im__task'}>
            {row}
            {isOpen && <RemovalDetail t={t} onAdjust={() => onAdjust(t.id)} />}
          </div>
        );
      })}
    </section>
  );
}

const PAGE = 3;
function RemovalDetail({ t, onAdjust }: { t: RTask; onAdjust: () => void }) {
  const [page, setPage] = useState(0);
  const ready = t.status === 'completed';
  const done = t.status === 'adjusted';
  const pages = Math.ceil(t.skus.length / PAGE);
  const removedTotal = t.skus.reduce((n, s) => n + (t.removed[s.id] ?? 0), 0);
  const totalUnits = t.skus.reduce((n, s) => n + totalStock(s), 0);
  const date = (t.completedAt ?? '').split(' – ')[0].replace(/\//g, '.') || '-';
  return (
    <div className="rm-detail">
      <div className="rm-detail__top">
        <div className="rm-detail__cards">
          <div><span>{I.skus}Total SKUs</span><b>{t.skus.length}</b></div>
          <div><span>{I.units}Total Units</span><b>{totalUnits}</b></div>
          <div><span>{I.units}Total Units Removed</span><b>{t.status === 'unassigned' || t.status === 'inprogress' ? '-' : removedTotal}</b></div>
        </div>
        <div className="rm-detail__side">
          <span className="rm-detail__picker">Picker: {t.picker ?? '-'}</span>
          <div className="rm-detail__acts">
            <button type="button" className="rm-btn rm-btn--ghost">{I.dl}Download</button>
            <button type="button" className="rm-btn" disabled={!ready} onClick={onAdjust}>Adjust and complete</button>
          </div>
        </div>
      </div>

      {t.skus.slice(page * PAGE, page * PAGE + PAGE).map((s) => {
        const removed = t.removed[s.id];
        const has = removed != null && (ready || done);
        const rows = s.lines.map((l) => ({ l, k: lineKey(s.sku, l.exp), parts: split(s, removed ?? 0) }));
        const adjSum = rows.reduce((n, r) => n + (has ? (t.adj[r.k] ?? 0) : 0), 0);
        return (
          <article key={s.id} className="rm-card">
            <div className="rm-card__head">
              <span>Image</span><span>SKU</span><span>Location</span><span>Expiry Date</span><span>Stock on Hand</span><span>Removed</span><span>Date</span><span>Adjustment</span><span />
            </div>
            {rows.map(({ l, k, parts }, i) => {
              const hit = has && (parts[l.exp] ?? 0) > 0;
              const adj = t.adj[k] ?? 0;
              return (
                <div key={k} className="rm-card__row">
                  <span>{i === 0 && <Thumb s={s} />}</span>
                  <span>{i === 0 && (<><b>{s.name}</b><br />{skuLabel(s)}</>)}</span>
                  <span>{s.loc}</span>
                  <span className={isDue(t.kind, s, l.exp) ? 'rm-red' : ''}>{l.exp}</span>
                  <span>{l.stock}</span>
                  <span>{hit ? parts[l.exp] : '-'}</span>
                  <span>{hit ? date : '-'}</span>
                  <span>
                    {hit ? (
                      <span className="rm-adj">
                        <button type="button" aria-label="Decrease adjustment" disabled={done || adj <= 0} onClick={() => removalStore.setAdj(t.id, k, adj - 1)}>{I.minus}</button>
                        <b>-{adj}</b>
                        <button type="button" aria-label="Increase adjustment" disabled={done || adj >= l.stock} onClick={() => removalStore.setAdj(t.id, k, adj + 1)}>{I.plus}</button>
                      </span>
                    ) : '-'}
                  </span>
                  <span>
                    {hit && (
                      <select aria-label="Reason" disabled={done} value={t.reason[k] ?? (t.kind === 'fg' ? 'Quality Issue' : 'Product Expired')} onChange={(e) => removalStore.setReason(t.id, k, e.target.value as Reason)}>
                        {REASONS.map((r) => <option key={r}>{r}</option>)}
                      </select>
                    )}
                  </span>
                </div>
              );
            })}
            <div className="rm-card__row rm-card__total">
              <span /><span>TOTAL</span><span /><span />
              <span>{totalStock(s)}</span>
              <span>{has ? removed : '-'}</span>
              <span />
              <span>{has ? `-${adjSum}` : '-'}</span>
              <span />
            </div>
          </article>
        );
      })}

      {pages > 1 && (
        <nav className="rm-pager" aria-label="Pagination">
          <button type="button" aria-label="Previous page" disabled={page === 0} onClick={() => setPage(page - 1)}>{I.prev}</button>
          {Array.from({ length: pages }, (_, i) => (
            <button key={i} type="button" aria-current={i === page} className={i === page ? 'rm-pager__on' : ''} onClick={() => setPage(i)}>{i + 1}</button>
          ))}
          <button type="button" aria-label="Next page" disabled={page === pages - 1} onClick={() => setPage(page + 1)}>{I.next}</button>
        </nav>
      )}
    </div>
  );
}

/** "Adjustments will be sent" (IM19). */
export function ConfirmAdjust({ onCancel, onApply }: { onCancel: () => void; onApply: () => void }) {
  return (
    <div className="im-modal-wrap" onClick={onCancel}>
      <div className="rm-confirm" role="dialog" aria-label="Adjustments will be sent" onClick={(e) => e.stopPropagation()}>
        <h2>Adjustments will be sent</h2>
        <p>If more units are removed than the system has as expired, the system takes the difference from the next closest expiry date.</p>
        <p>If the units removed exceed the total stock on hand, the system sets the stock to 0.</p>
        <p>If fewer units are removed than the system has as expired, the remaining expired units move to the next closest expiry date.</p>
        <b>Are you sure you want to apply the adjustments?</b>
        <div className="rm-confirm__acts">
          <button type="button" className="rm-confirm__cancel" onClick={onCancel}>Cancel</button>
          <button type="button" className="rm-confirm__apply" onClick={onApply}>Apply</button>
        </div>
      </div>
    </div>
  );
}

export { taskExpired };
