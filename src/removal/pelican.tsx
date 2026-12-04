import { useEffect, useRef } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import { PRODUCTS } from '../data';
import { icons } from '../components/icons';
import { Header, LocPin, cx } from '../components/ui';
import { KIND_LABEL, removalStore, ruleDate, ruleText, totalStock, useRemoval } from './store';
import type { RSku, RTask } from './store';
import './removal.css';

export interface RNav {
  screen: 'start' | 'task' | 'product';
  taskId: string;
  tab: 'check' | 'checked';
  skuId?: string;
  keypad?: boolean;
  value?: string;
}
type SetNav = Dispatch<SetStateAction<RNav | null>>;

const tagClass = (t: RTask) => (t.kind === 'fg' ? 'ptag ptag--fg' : 'ptag ptag--exp');

/** Removal Tasks tab of the Audits list: In progress and To do, one card per batch. */
export function RemovalList({ onOpen }: { onOpen: (id: string) => void }) {
  const { tasks } = useRemoval();
  const open = tasks.filter((t) => t.status === 'inprogress');
  const todo = tasks.filter((t) => t.status === 'unassigned');
  const card = (t: RTask) => (
    <button key={t.id} type="button" className="ticket" onClick={() => onOpen(t.id)}>
      <div className="ticket__line">
        <span className="ticket__id">{t.id}</span>
        <span className="ticket__date">{t.date}</span>
      </div>
      <div className="ticket__second">
        <span className={tagClass(t)}>{KIND_LABEL[t.kind]}</span>
        <span className="ticket__products">{t.skus.length} products</span>
      </div>
    </button>
  );
  return (
    <>
      {open.length > 0 && <p className="audits__section">In progress</p>}
      {open.map(card)}
      <p className="audits__section">To do</p>
      {todo.map(card)}
    </>
  );
}

const byLoc = (a: RSku, b: RSku) => a.loc.localeCompare(b.loc);

/** SKU card of the legacy expiry-checks list, with the removal rule instead of the scan button. */
function RemovalCard({ task, s, onOpen }: { task: RTask; s: RSku; onOpen: () => void }) {
  const p = PRODUCTS[s.product];
  const t = p.thumb;
  const removed = task.removed[s.id];
  return (
    <article className={cx('card', 'card--single', removed != null && 'card--done')} onClick={onOpen} style={{ cursor: 'pointer' }}>
      <div className="card__top">
        <div className="card__scan" />
        <div className="card__info" />
        <div className="card__content">
          <div className="card__row">
            <button type="button" className="thumb" aria-label={`Open ${s.name}`}>
              <img src={p.image} alt="" style={{ left: t.x, top: t.y, width: t.w, height: t.h }} />
            </button>
            <div className="card__text">
              <h2 className="card__title">{s.name}</h2>
              <div className="card__pills">
                <span className={tagClass(task)}>Expiry before {ruleDate(task.kind, s)}</span>
              </div>
              <div className="loc">
                <LocPin num={1} />
                <bdi>{s.loc}</bdi>
              </div>
            </div>
          </div>
        </div>
        {removed != null ? (
          <div className="card__count">
            <img src={icons.allInbox} alt="" />
            {String(removed).padStart(2, '0')}
          </div>
        ) : (
          <button type="button" className="card__scanbtn" aria-label={`Remove ${s.name}`}>
            <img src={icons.qrScan} alt="" />
          </button>
        )}
      </div>
    </article>
  );
}

export function PelicanRemoval({ nav, setNav }: { nav: RNav; setNav: SetNav }) {
  const { tasks } = useRemoval();
  const task = tasks.find((t) => t.id === nav.taskId);
  // A task already in progress skips the Start sheet
  useEffect(() => {
    if (task && nav.screen === 'start' && task.status !== 'unassigned') setNav({ screen: 'task', taskId: task.id, tab: 'check' });
  }, [task, nav.screen]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!task) return null;
  const sku = task.skus.find((s) => s.id === nav.skuId);
  const checked = task.skus.filter((s) => task.removed[s.id] != null).sort(byLoc);
  const toCheck = task.skus.filter((s) => task.removed[s.id] == null).sort(byLoc);

  if (nav.screen === 'start') {
    if (task.status !== 'unassigned') return null;
    return (
      <div className="p-overlay pl" onClick={() => setNav(null)}>
        <div className="p-sheet" role="dialog" aria-label="Start task" onClick={(e) => e.stopPropagation()}>
          <img className="p-sheet__illustration" src={icons.startIllustration} alt="" />
          <p className="p-sheet__title">Do you want to start this task?</p>
          <button type="button" className="p-sheet__close" aria-label="Close" onClick={() => setNav(null)}>
            <img src={icons.xWhite} alt="" />
          </button>
          <div className="ticket" style={{ width: '100%' }}>
            <div className="ticket__line">
              <span className="ticket__id">{task.id}</span>
              <span className="ticket__date">{task.date}</span>
            </div>
          </div>
          <button
            type="button"
            className="p-btn"
            onClick={() => {
              removalStore.start(task.id);
              setNav({ screen: 'task', taskId: task.id, tab: 'check' });
            }}
          >
            Start
          </button>
        </div>
      </div>
    );
  }

  if (nav.screen === 'product' && sku) return <Product task={task} sku={sku} nav={nav} setNav={setNav} left={toCheck.length} />;

  const todoTab = nav.tab === 'check';
  const list = todoTab ? toCheck : checked;
  const finished = toCheck.length === 0;
  return (
    <div className="rmp pl">
      <div className="screen screen-enter">
        <Header title={task.id} onBack={() => setNav(null)} />
        <div className="tabs" role="tablist">
          <button type="button" role="tab" aria-selected={todoTab} aria-label={`To check (${toCheck.length})`} className="tabs__tab" onClick={() => setNav({ ...nav, tab: 'check' })}>
            <img src={icons.tabTodo} alt="" />
          </button>
          <button type="button" role="tab" aria-selected={!todoTab} aria-label={`Checked (${checked.length})`} className="tabs__tab" onClick={() => setNav({ ...nav, tab: 'checked' })}>
            <img src={icons.tabDone} alt="" />
          </button>
        </div>
        <div className="panel">
          <div className={cx('panel__scroll', finished && 'panel__scroll--cta')}>
            <p className={cx('panel__label', todoTab ? 'panel__label--todo' : 'panel__label--done')}>
              {todoTab ? `To check (${toCheck.length})` : `Checked (${checked.length})`}
            </p>
            <div className="list">
              {list.map((s) => (
                <RemovalCard key={s.id} task={task} s={s} onOpen={() => setNav({ ...nav, screen: 'product', skuId: s.id, keypad: false, value: '' })} />
              ))}
            </div>
          </div>
          {finished && (
            <button
              type="button"
              className="btn btn--primary cta"
              onClick={() => {
                removalStore.finish(task.id);
                setNav(null);
              }}
            >
              Finish Task
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/** Legacy expiry-checks product page, without batches: one quantity for the units removed. */
function Product({ task, sku, nav, setNav, left }: { task: RTask; sku: RSku; nav: RNav; setNav: SetNav; left: number }) {
  const p = PRODUCTS[sku.product];
  const removed = task.removed[sku.id] ?? 0;
  const value = nav.value ?? '';
  const available = totalStock(sku);
  const num = value === '' ? 0 : Number(value);
  const tooMany = num > available;
  const date = ruleDate(task.kind, sku);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (nav.keypad) ref.current?.focus();
  }, [nav.keypad]);
  const openKeypad = () => setNav({ ...nav, keypad: true, value: removed ? String(removed) : '' });
  const done = () => {
    if (value === '' || tooMany) return;
    const wasNew = task.removed[sku.id] == null;
    removalStore.setRemoved(task.id, sku.id, num);
    // Once every product is removed the picker lands on the Checked tab
    const all = wasNew && left <= 1;
    setNav({ ...nav, screen: 'task', tab: all ? 'checked' : nav.tab, keypad: false });
  };
  return (
    <div className="rmp pl">
      <div className="pdp pl">
        <div className="pdp__scroll">
          <div className="pdp__image">
            <button type="button" className="pdp__back" aria-label="Back" onClick={() => setNav({ ...nav, screen: 'task', keypad: false })}>
              <img src={icons.pdpBack} alt="" />
            </button>
            <div className="pdp__image-box">
              <img src={p.image} alt="" />
            </div>
          </div>
          <div className="pdp__body">
            <h2 className="pdp__name">{sku.name}</h2>
            <div className="hint" role="note">
              <img src={icons.infoCircle} alt="" />
              <div className="hint__text">
                <strong>{KIND_LABEL[task.kind]}</strong>
                <span>{ruleText(task.kind, sku)}</span>
              </div>
            </div>
            <div className="pdp__first">
              <div className="loc-tag"><bdi>{sku.loc}</bdi></div>
            </div>
            <section className="batch">
              <div className="batch__title">
                <span>Quantity removed</span>
                <span className="ptag">before {date}</span>
              </div>
              <div className="batch__line" />
              <div className="batch__qty">
                <span>Quantity</span>
                <button type="button" className="qty-field" aria-label="Quantity removed" onClick={openKeypad}>
                  {removed}
                </button>
              </div>
            </section>
          </div>
        </div>
        <div className="pdp__ctas">
          <button type="button" className="p-btn" onClick={openKeypad}>
            Input quantity
          </button>
        </div>

        {nav.keypad && (
          <div className="p-overlay pl" onClick={() => setNav({ ...nav, keypad: false })}>
            <div className="qsheet" role="dialog" aria-label="Quantity removed" onClick={(e) => e.stopPropagation()}>
              <div className="qsheet__slide">
                <div className="loc-tag"><bdi>{sku.loc}</bdi></div>
                <p className="qsheet__label">Enter the amount of units with an expiry before {date} that was removed</p>
                <input
                  ref={ref}
                  className="qsheet__input"
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  enterKeyHint="done"
                  autoComplete="off"
                  placeholder="0"
                  aria-label="Quantity removed"
                  aria-invalid={tooMany}
                  value={value}
                  onChange={(e) => setNav({ ...nav, value: e.target.value.replace(/\D/g, '').slice(0, 4) })}
                  onKeyDown={(e) => e.key === 'Enter' && done()}
                />
                {tooMany && (
                  <p className="rmp__err" role="alert">
                    Only {available} units available for this SKU, can't remove more than available
                  </p>
                )}
              </div>
              <button type="button" className="p-btn" disabled={value === '' || tooMany} onClick={done}>
                Done
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
