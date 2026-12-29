import { useState } from 'react';
import type { FormEvent } from 'react';
import { ArrowRight, Check, Search } from 'lucide-react';
import { services, stageLabels, stages } from '../shared/orders.ts';
import type { CustomerStatus, Stage } from '../shared/orders.ts';
import { Brand, dateLabel, errorMessage, post, StageBadge } from './ui';

const explanations: Record<Stage, string> = {
  RECEIVED: 'We’ve received your order. Our team will check the documents you sent.',
  DOCS_CHECKED: 'We’ve checked your documents. Your order is ready to be submitted for processing.',
  SUBMITTED: 'Your order has been submitted for processing. We’re waiting for the document to be ready.',
  ISSUED: 'Your document is ready. We’ll arrange delivery.',
  DELIVERED: 'Your document has been delivered.',
  ON_HOLD: 'Your order is temporarily paused. If we need anything from you, our team will get in touch.',
};

export function Tracker() {
  const [reference, setReference] = useState('');
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState<CustomerStatus | null>(null);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);

  async function lookup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setStatus(null);
    setError('');
    setPending(true);
    try { setStatus(await post<CustomerStatus>('/track', { reference, email })); }
    catch (problem) { setError(errorMessage(problem)); }
    finally { setPending(false); }
  }

  function clearResult() { setError(''); setStatus(null); }

  const currentStep = status && status.stage !== 'ON_HOLD' ? stages.indexOf(status.stage) : -1;

  return <div className="tracker-page">
    <header className="tracker-header"><Brand /></header>
    <main className="tracker-main">
      <section className="panel tracking-card" aria-labelledby="tracker-title">
        <span className="metric-icon blue tracker-icon"><Search size={24} /></span>
        <h1 id="tracker-title">Track your order</h1>
        <p className="muted">Enter the order reference and email address from your confirmation.</p>
        <form onSubmit={lookup} className="stacked-form">
          <label>Order reference<input required maxLength={40} placeholder="PT-1000" value={reference} disabled={pending} onChange={(event) => { setReference(event.target.value); clearResult(); }} /></label>
          <label>Email address<input required maxLength={320} type="email" autoComplete="email" placeholder="you@example.com" value={email} disabled={pending} onChange={(event) => { setEmail(event.target.value); clearResult(); }} /></label>
          <button className="button primary" disabled={pending}>{pending ? 'Looking up order…' : 'Check status'} <ArrowRight size={16} /></button>
        </form>
        {error && <p className="error banner" role="alert">{error}</p>}
      </section>

      <div aria-live="polite" aria-atomic="true">
        {status && <section className="panel tracking-result" aria-labelledby="status-title">
          <div className="status-heading"><div><p className="eyebrow">{status.reference}</p><h2 id="status-title">{services[status.service].label}</h2></div><StageBadge stage={status.stage} /></div>
          <p>{explanations[status.stage]}</p>
          <p className="muted">Status updated {dateLabel(status.stageSince, true)}</p>
          {status.stage !== 'ON_HOLD' && <ol className="progress-list" aria-label="Order progress">
            {stages.map((stage, index) => {
              const done = index < currentStep || status.stage === 'DELIVERED';
              return <li key={stage} className={done ? 'done' : index === currentStep ? 'active' : ''} aria-current={index === currentStep ? 'step' : undefined}>
                <span className="step-mark" aria-hidden="true">{done ? <Check size={14} /> : index + 1}</span>{stageLabels[stage]}
              </li>;
            })}
          </ol>}
        </section>}
      </div>
    </main>
  </div>;
}
