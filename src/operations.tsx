import { useCallback, useEffect, useState } from 'react';
import { ArrowRight, ArrowUpRight, CalendarDays, ChevronRight, CircleAlert, CircleCheck, ClipboardList, Clock3, Filter, ListOrdered, Search } from 'lucide-react';
import { services, stageLabels, stages } from '../shared/orders.ts';
import type { Order, OrdersResponse, Stage, Urgency } from '../shared/orders.ts';
import { Brand, dateLabel, errorMessage, request, StageBadge, UrgencyBadge } from './ui';
import { OrderDrawer } from './order-drawer';

const metrics = [
  { key: 'all', label: 'Total orders', icon: ClipboardList, className: 'blue' },
  { key: 'late', label: 'Late', icon: CircleAlert, className: 'red' },
  { key: 'at-risk', label: 'At risk', icon: Clock3, className: 'amber' },
  { key: 'complete', label: 'Delivered', icon: CircleCheck, className: 'green' },
] as const;

export function Operations() {
  const [data, setData] = useState<OrdersResponse | null>(null);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [stage, setStage] = useState<Stage | ''>('');
  const [urgency, setUrgency] = useState<Urgency | ''>('');
  const [selected, setSelected] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setError('');
    try { setData(await request<OrdersResponse>('/orders')); }
    catch (problem) { setError(errorMessage(problem)); }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);

  const allOrders = data?.orders ?? [];
  const term = search.trim().toLowerCase();
  const visible = allOrders.filter((order) =>
    (!stage || order.stage === stage) && (!urgency || order.urgency === urgency)
    && (!term || `${order.reference} ${order.customerName} ${services[order.service].label}`.toLowerCase().includes(term)),
  );
  const orderByReference = new Map(allOrders.map((order) => [order.reference, order]));

  function clearFilters() { setSearch(''); setStage(''); setUrgency(''); }

  return <div className="workspace">
    <aside className="sidebar">
      <a href="/" aria-label="PaperTrail home"><Brand /></a>
      <nav aria-label="Workspace">
        <a className="nav-item current" href="/" aria-current="page"><ClipboardList size={18} /> Orders</a>
        <a className="nav-item" href="/track"><Search size={18} /> Customer tracker <ArrowUpRight className="nav-arrow" size={14} /></a>
      </nav>
    </aside>

    <main className="dashboard">
      <header className="page-header">
        <div><p className="eyebrow">OPERATIONS</p><h1>Orders</h1><p className="muted">Track document orders, deadlines, and progress.</p></div>
        {data && <span className="date-chip"><CalendarDays size={16} />{dateLabel(data.today, true)}</span>}
      </header>

      {error && <div className="error banner" role="alert">{error} <button className="text-button" onClick={() => void refresh()}>Retry</button></div>}
      {!data && !error && <p role="status" className="panel empty">Loading orders…</p>}

      {data && <>
        <div className="metrics" aria-label="Order summary">
          {metrics.map(({ key, label, icon: Icon, className }) => <button key={key} type="button" className="metric panel"
            aria-pressed={key === 'all' ? !stage && !urgency && !term : urgency === key} onClick={() => {
              if (key === 'all') clearFilters();
              else { setStage(''); setSearch(''); setUrgency(key); }
            }}>
            <span className={`metric-icon ${className}`}><Icon size={18} /></span>
            <span className="metric-label">{label}</span>
            <strong>{key === 'all' ? allOrders.length : allOrders.filter((order) => order.urgency === key).length}</strong>
          </button>)}
        </div>

        <div className="dashboard-grid">
          <section className="panel orders-panel" aria-labelledby="orders-heading">
            <div className="panel-heading"><div><h2 id="orders-heading">Order list</h2><p className="muted">Select an order to update its stage or view its history.</p></div></div>
            <div className="filters">
              <label className="search-field"><Search size={16} /><input type="search" aria-label="Search orders" placeholder="Search orders…" value={search} onChange={(e) => setSearch(e.target.value)} /></label>
              <label className="select-field"><Filter size={14} /><select aria-label="Filter by stage" value={stage} onChange={(e) => setStage(e.target.value as Stage | '')}>
                <option value="">All stages</option>
                {[...stages, 'ON_HOLD' as const].map((value) => <option key={value} value={value}>{stageLabels[value]}</option>)}
              </select></label>
              <label className="select-field"><select aria-label="Filter by urgency" value={urgency} onChange={(e) => setUrgency(e.target.value as Urgency | '')}>
                <option value="">All urgency</option><option value="late">Late</option><option value="at-risk">At risk</option><option value="on-track">On track</option><option value="complete">Complete</option>
              </select></label>
            </div>
            {visible.length ? <div className="table-scroll"><table>
              <thead><tr><th scope="col">Order</th><th scope="col">Service</th><th scope="col">Stage</th><th scope="col">Due date</th><th scope="col">Urgency</th></tr></thead>
              <tbody>{visible.map((order) => <OrderRow key={order.reference} order={order} open={() => setSelected(order.reference)} />)}</tbody>
            </table></div> : <div className="empty"><strong>No matching orders</strong><p>Try a different search or clear the filters.</p><button className="button secondary" onClick={clearFilters}>Clear filters</button></div>}
            <footer className="table-footer">Showing {visible.length} of {allOrders.length} orders</footer>
          </section>

          <section className="panel queue-panel" aria-labelledby="queue-heading">
            <div className="queue-heading"><span className="metric-icon blue"><ListOrdered size={20} /></span><div><h2 id="queue-heading">Today’s priority queue</h2><p className="muted">Up to 10 active orders by earliest deadline.</p></div></div>
            {data.priorities.length ? <ol className="queue-list">
              {data.priorities.map((item) => {
                const order = orderByReference.get(item.reference)!;
                return <li key={item.reference}><button className="queue-item" onClick={() => setSelected(item.reference)}>
                  <span className="queue-rank" aria-hidden="true" />
                  <span className="queue-copy"><strong>{order.customerName}</strong><small>{item.reference} · {item.source === 'customer' ? 'Needed' : 'Due'} {dateLabel(item.deadline)}</small></span>
                  <ChevronRight size={16} className="queue-arrow" />
                </button></li>;
              })}
            </ol> : <p className="empty">No active orders to prioritize.</p>}
          </section>
        </div>
      </>}
      {selected && <OrderDrawer key={selected} reference={selected} onClose={() => setSelected(null)} onChange={refresh} />}
    </main>
  </div>;
}

function OrderRow({ order, open }: { order: Order; open: () => void }) {
  return <tr>
    <td><button className="order-link" onClick={open}><strong>{order.reference}</strong><ArrowRight size={13} /></button><div className="muted customer-name">{order.customerName}</div></td>
    <td>{services[order.service].label}</td>
    <td><StageBadge stage={order.stage} /></td>
    <td><time dateTime={order.dueOn} title={dateLabel(order.dueOn, true)}>{dateLabel(order.dueOn)}</time></td>
    <td><UrgencyBadge urgency={order.urgency} /></td>
  </tr>;
}
