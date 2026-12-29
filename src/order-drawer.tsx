import { useCallback, useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { ArrowRight, History, PauseCircle, X } from 'lucide-react';
import { services, stageLabels, stages } from '../shared/orders.ts';
import type { Action, HistoryEntry, Order } from '../shared/orders.ts';
import { ApiError, dateLabel, errorMessage, post, request, StageBadge, timestampLabel, UrgencyBadge } from './ui';

interface Detail { order: Order; history: HistoryEntry[] }

export function OrderDrawer({ reference, onClose, onChange }: {
  reference: string; onClose: () => void; onChange: () => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const [actor, setActor] = useState('');
  const [action, setAction] = useState<Action>('advance');
  const [reason, setReason] = useState('');
  const path = `/orders/${encodeURIComponent(reference)}`;

  const load = useCallback(async () => {
    setLoadError('');
    try {
      const result = await request<Detail>(path);
      setDetail(result);
      setAction(result.order.stage === 'ON_HOLD' ? 'resume' : 'advance');
    } catch (problem) { setLoadError(errorMessage(problem)); }
  }, [path]);

  useEffect(() => {
    dialog.current?.showModal();
    void load();
  }, [load]);

  const order = detail?.order;
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!order || saving) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      // Send the version the operator reviewed so a stale request cannot advance twice.
      const updated = await post<Order>(`${path}/changes`, { action, actor, reason, expectedVersion: order.version });
      setDetail((previous) => previous ? { ...previous, order: updated } : previous);
      setAction(updated.stage === 'ON_HOLD' ? 'resume' : 'advance');
      setReason('');
      setNotice(`Order updated to ${stageLabels[updated.stage]}.`);
      await Promise.all([load(), onChange()]);
    } catch (problem) {
      setError(errorMessage(problem));
      if (problem instanceof ApiError && problem.status === 409) await Promise.all([load(), onChange()]);
    } finally { setSaving(false); }
  }

  return <dialog className="order-drawer" ref={dialog} aria-labelledby="drawer-title" onClose={onClose}>
    <header className="drawer-header">
      <div><p className="eyebrow">{reference}</p><h2 id="drawer-title">{order?.customerName ?? 'Order details'}</h2>{order && <p className="muted">{services[order.service].label}</p>}</div>
      <button className="icon-button" type="button" aria-label="Close order details" onClick={() => dialog.current?.close()}><X size={22} /></button>
    </header>
    {loadError && <div className="error banner" role="alert">{loadError} <button className="text-button" onClick={() => void load()}>Retry</button></div>}
    {!order && !loadError && <p role="status" className="empty">Loading order…</p>}
    {order && detail && <div className="drawer-body">
      <div className="badge-row"><StageBadge stage={order.stage} /><UrgencyBadge urgency={order.urgency} /></div>
      <dl className="facts">
        <div><dt>Received</dt><dd>{dateLabel(order.receivedOn, true)}</dd></div>
        <div><dt>Service due</dt><dd>{dateLabel(order.dueOn, true)}</dd></div>
        <div><dt>Customer needs it by</dt><dd>{order.neededBy ? dateLabel(order.neededBy, true) : 'Not specified'}</dd></div>
        <div><dt>In this stage since</dt><dd>{dateLabel(order.stageSince, true)}</dd></div>
      </dl>

      {order.stage === 'ON_HOLD' && <div className="hold-note"><PauseCircle size={19} /><div><strong>Paused from {order.heldFrom && stageLabels[order.heldFrom]}</strong><p>{order.holdReason ?? 'No hold reason was recorded in the imported data.'}</p></div></div>}

      {notice && <p className="success banner" role="status">{notice}</p>}
      {error && <p className="error banner" role="alert">{error}</p>}
      {order.stage !== 'DELIVERED' && <section className="drawer-section">
        <h3>Update stage</h3>
        <form className="stacked-form" onSubmit={save}>
          <label>Your name<input required maxLength={100} autoComplete="name" placeholder="Enter your name" value={actor} onChange={(event) => setActor(event.target.value)} /></label>
          {order.stage === 'ON_HOLD' ? <p className="muted">Resume to {order.heldFrom && stageLabels[order.heldFrom]}.</p> :
            <label>Action<select value={action} onChange={(event) => setAction(event.target.value as Action)}>
              <option value="advance">Move to {stageLabels[stages[stages.indexOf(order.stage) + 1]]}</option>
              <option value="hold">Put on hold</option>
            </select></label>}
          {action === 'hold' && <label>Hold reason<textarea required maxLength={500} rows={3} placeholder="Why is this order paused?" value={reason} onChange={(event) => setReason(event.target.value)} /></label>}
          <button className="button primary" disabled={saving}>{saving ? 'Saving…' : order.stage === 'ON_HOLD' ? 'Resume order' : 'Save change'} <ArrowRight size={16} /></button>
        </form>
      </section>}

      <section className="drawer-section history">
        <h3><History size={18} /> Change history</h3>
        {detail.history.length ? <ol>{detail.history.map((entry) => <li key={entry.id}>
          <div className="history-change">{stageLabels[entry.fromStage]} <ArrowRight size={14} /> {stageLabels[entry.toStage]}</div>
          <p className="muted">{entry.actor} · <time dateTime={entry.changedAt}>{timestampLabel(entry.changedAt)}</time></p>
          {entry.action === 'hold' && entry.reason && <p className="history-reason">{entry.reason}</p>}
        </li>)}</ol> : <p className="muted">No changes recorded since this order was imported.</p>}
      </section>
    </div>}
  </dialog>;
}
