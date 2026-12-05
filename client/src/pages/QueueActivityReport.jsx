import { useId, useState } from 'react';
import Icon from '../components/Icon.jsx';
import StatusLabel from '../components/StatusLabel.jsx';

const statusMetrics = [
  ['served', 'Served'], ['waiting', 'Waiting'], ['left', 'Left'], ['removed', 'Removed'],
];
const outcomeMetrics = [
  ['completed', 'Completed'], ['referred', 'Referred'], ['unresolved', 'Unresolved'], ['follow-up', 'Follow-up'],
];
export const formatReportMinutes = value => value?.toFixed(2);
const formatMinutes = value => value == null ? '—' : `${formatReportMinutes(value)} min`;
const entryDateTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'short', timeStyle: 'short' });
const formatDate = value => value ? entryDateTime.format(new Date(value)) : '—';

export function BarChart({ title, bars, description, formatValue = value => value.toLocaleString(), heading: Heading = 'h3' }) {
  const max = bars.reduce((largest, [, count]) => Math.max(largest, count), 0) || 1;
  return (
    <section className="panel report-chart">
      <Heading>{title}</Heading>
      {description && <p className="muted">{description}</p>}
      <ul>
        {bars.map(([label, count], index) => (
          <li key={index}>
            <span>{label}</span><strong>{formatValue(count)}</strong>
            <div className="report-bar-track" aria-hidden="true"><span style={{ width: `${count / max * 100}%` }} /></div>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function CustomerHistory({ customers }) {
  const historyId = useId();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const term = search.trim().toLowerCase();
  const matching = customers.filter(({ name, email }) => name.toLowerCase().includes(term) || email.toLowerCase().includes(term));
  const pageSize = 10;
  const pages = Math.max(1, Math.ceil(matching.length / pageSize));

  if (!customers.length) return <p>No students joined a queue for the selected date and service filters.</p>;

  return (
    <>
      <div className="history-filters report-history-toolbar">
        <label>
          <span className="sr-only">Search students</span>
          <span className="history-search-input">
            <Icon name="search" />
            <input type="search" value={search} placeholder="Search by name or email" onChange={event => { setSearch(event.target.value); setPage(1); }} />
          </span>
        </label>
        <span className="muted" role="status">{matching.length} {matching.length === 1 ? 'student' : 'students'}</span>
      </div>
      {matching.length > 0 && <div className="panel report-customer-list">
        {matching.slice((page - 1) * pageSize, page * pageSize).map(customer => (
          <details name={historyId} className="report-customer" key={customer.id}>
            <summary>
              <span className="report-customer-summary">
                <span><strong>{customer.name}</strong> <span className="muted">{customer.email}</span></span>
                <span className="muted">{customer.visits.length} {customer.visits.length === 1 ? 'entry' : 'entries'}</span>
              </span>
            </summary>
            <div className="table-wrap">
              <table className="hist">
                <caption className="sr-only">Queue participation for {customer.name}</caption>
                <thead><tr>{['Service', 'Timing', 'Status', 'Wait'].map(label => <th scope="col" key={label}>{label}</th>)}</tr></thead>
                <tbody>
                  {customer.visits.map(visit => (
                    <tr key={visit.id}>
                      <td data-label="Service">{visit.serviceName}{visit.ticketId && <small className="muted">{visit.ticketId}</small>}</td>
                      <td data-label="Timing">
                        <small><span className="muted">Joined</span> {formatDate(visit.joinedAt)}</small>
                        {visit.endedAt && <small><span className="muted">Ended</span> {formatDate(visit.endedAt)}</small>}
                      </td>
                      <td data-label="Status">
                        <StatusLabel status={visit.outcome || visit.status} />
                      </td>
                      <td data-label="Wait">{formatMinutes(visit.waitMinutes)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        ))}
      </div>}
      {pages > 1 && <nav className="history-pagination" aria-label="Student history pages">
        <button type="button" className="btn btn-secondary btn-sm" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button>
        <span>Page {page} of {pages}</span>
        <button type="button" className="btn btn-secondary btn-sm" disabled={page === pages} onClick={() => setPage(page + 1)}>Next</button>
      </nav>}
    </>
  );
}

export function ReportMetrics({ metrics }) {
  return (
    <>
      <dl className="report-grid report-kpis" aria-label="Queue usage summary">
        {[
          ['Queue entries', metrics?.joined],
          ['Customers served', metrics?.customersServed],
          ['Served visits', metrics?.served],
          ['Average wait', metrics && formatMinutes(metrics.averageWaitMinutes)],
        ].map(([label, value]) => (
          <div key={label} className="panel"><dt>{label}</dt><dd>{value?.toLocaleString() ?? '—'}</dd></div>
        ))}
      </dl>
      {metrics && <p className="muted report-wait-note">Average wait uses {metrics.waitSamples} served visits with a recorded service time.</p>}
    </>
  );
}

const serviceDetailFields = [
  ['category', 'Category'], ['description', 'Description'],
  ['location', 'Location'], ['hours', 'Hours'], ['contact', 'Contact'], ['instructions', 'Instructions'],
  ['expectedDuration', 'Expected service duration (minutes)'], ['priority', 'Priority'], ['maxCapacity', 'Queue capacity'],
];
const queueStatusField = ['queueStatus', 'Current queue status'];
const serviceDisplayFields = [
  ['queueStatus', 'Status'], ['location', 'Location'], ['hours', 'Hours'], ['maxCapacity', 'Capacity'],
  ['category', 'Category'], ['contact', 'Contact'], ['expectedDuration', 'Duration'], ['priority', 'Priority'],
  ['description', 'Description'], ['instructions', 'Instructions'],
];
const queueActivityFields = [
  ['joined', 'Joined'], ...statusMetrics,
  ['averageWaitMinutes', 'Average wait (minutes)'], ['waitSamples', 'Measured visits'],
];

const serviceExportFields = [
  ['id', 'Service ID'], ['name', 'Service'], ...serviceDetailFields, queueStatusField, ...queueActivityFields,
];
function escapeHtml(value) {
  return String(value ?? '—').replace(/[&<>"']/g, character =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]
  );
}

function printFields(fields) {
  return `<dl>${fields.map(([label, value]) =>
    `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`
  ).join('')}</dl>`;
}

function printTable(headers, rows) {
  return `<table>
    <thead><tr>${headers.map(label => `<th scope="col">${escapeHtml(label)}</th>`).join('')}</tr></thead>
    <tbody>${rows.map(row => `<tr>${row.map(value => `<td>${escapeHtml(value)}</td>`).join('')}</tr>`).join('')}</tbody>
  </table>`;
}

export function printQueueReport(report) {
  const { metrics, outcomes, services, customers, query, generatedAt } = report;
  const dateFormatter = new Intl.DateTimeFormat('en-US', {
    month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC',
  });
  const printDate = value => value ? dateFormatter.format(new Date(value)) : null;
  const scope = [
    ['Service filter', query.has('serviceId') ? services[0]?.name ?? query.get('serviceId') : 'All services'],
    ['From (inclusive, UTC)', printDate(query.get('from'))],
    ['To (exclusive, UTC)', printDate(query.get('to'))],
    ['Generated on (UTC)', printDate(generatedAt)],
  ];
  const totals = [
    ...queueActivityFields.map(([key, label]) => [label, key === 'averageWaitMinutes' ? formatReportMinutes(metrics[key]) : metrics[key]]),
    ['Average service time (minutes)', formatReportMinutes(metrics.averageServiceMinutes)],
    ['Unique customers', metrics.customers],
    ['Unique customers served', metrics.customersServed],
    ...outcomeMetrics.map(([key, label]) => [`Outcome: ${label}`, outcomes[key]]),
  ];
  const serviceDetails = services.map(service => `
    <h3>${escapeHtml(service.name)}</h3>
    ${printFields(serviceExportFields.filter(([key]) => key !== 'name').map(([key, label]) => [
      label, key === 'expectedDuration' || key === 'averageWaitMinutes' ? formatReportMinutes(service[key]) : service[key],
    ]))}
  `).join('');
  const history = customers.map(customer => `
    <h3>${escapeHtml(customer.name)}</h3>
    <p class="customer">ID ${escapeHtml(customer.id)} · ${escapeHtml(customer.email)}</p>
    ${printTable(
      ['Service', 'Ticket', 'Joined (UTC)', 'Ended (UTC)', 'Status', 'Outcome', 'Wait (min)', 'Service (min)'],
      customer.visits.map(visit => [
        visit.serviceName, visit.ticketId, printDate(visit.joinedAt), printDate(visit.endedAt),
        visit.status, visit.outcome, formatReportMinutes(visit.waitMinutes), formatReportMinutes(visit.serviceMinutes),
      ]),
    )}
  `).join('');

  const frame = document.createElement('iframe');
  frame.title = 'Queue report print preview';
  frame.setAttribute('aria-hidden', 'true');
  frame.tabIndex = -1;
  frame.style.cssText = 'position: fixed; width: 0; height: 0; border: 0;';
  frame.addEventListener('load', () => {
    const preview = frame.contentWindow;
    if (!preview) {
      frame.remove();
      return;
    }
    preview.addEventListener('afterprint', () => frame.remove(), { once: true });
    preview.focus();
    preview.print();
  }, { once: true });
  frame.srcdoc = `<!doctype html>
    <html lang="en">
    <head>
      <meta charset="utf-8">
      <title>Queue report</title>
      <style>
        @page { margin: 15mm; }
        body { margin: 0; color: #17212c; font: 10pt/1.4 system-ui, sans-serif; }
        h1 { margin: 0 0 12pt; font-size: 24pt; }
        h2 { margin: 20pt 0 8pt; border-bottom: 1px solid #a8b4bf; font-size: 15pt; }
        h3 { margin: 12pt 0 4pt; font-size: 11pt; }
        h2, h3, .customer { break-after: avoid; }
        dl { columns: 2; column-gap: 24pt; margin: 0 0 10pt; }
        dl > div { break-inside: avoid; margin-bottom: 4pt; }
        dt { display: inline; font-weight: 600; }
        dd { display: inline; margin: 0 0 0 5pt; overflow-wrap: anywhere; white-space: pre-wrap; }
        .customer { margin: 0 0 5pt; color: #415163; }
        table { width: 100%; border-collapse: collapse; font-size: 8.5pt; }
        tr { break-inside: avoid; }
        th, td { padding: 4pt 3pt; border-bottom: 1px solid #cbd3da; text-align: left; vertical-align: top; overflow-wrap: anywhere; }
      </style>
    </head>
    <body>
      <h1>Queue report</h1>
      ${printFields(scope)}
      <h2>Queue metrics</h2>
      ${printFields(totals)}
      <h2>Service details and queue activity</h2>
      ${serviceDetails || '<p>No services match this report.</p>'}
      <h2>Student queue history</h2>
      ${history || '<p>No queue entries match this report.</p>'}
    </body>
    </html>`;
  document.body.append(frame);
}

function ServiceDetailFields({ service, fields }) {
  return (
    <dl className="report-service-details">
      {fields.map(([key, label]) => {
        const value = service[key];
        const priority = key === 'priority' ? value?.toLowerCase() : null;
        let displayValue = value ?? { queueStatus: 'No queue', maxCapacity: 'Unlimited' }[key] ?? '—';
        if (key === 'queueStatus' && value) displayValue = <StatusLabel status={value.toLowerCase()} />;
        if (key === 'expectedDuration') displayValue = formatMinutes(value);
        if (priority) displayValue = priority.charAt(0).toUpperCase() + priority.slice(1);

        return (
          <div key={key} className={key === 'description' || key === 'instructions' ? 'report-service-long-field' : undefined}>
            <dt>{label}</dt>
            <dd className={priority ? `priority priority-${priority}` : undefined}>{displayValue}</dd>
          </div>
        );
      })}
    </dl>
  );
}

export function ServiceDetails({ service }) {
  return <ServiceDetailFields service={service} fields={serviceDisplayFields} />;
}

function ServiceActivityDetails({ services }) {
  if (!services.length) return <p>No services match this report.</p>;

  return (
    <div className="panel report-service-list">
      {services.map(service => (
        <details className="report-record" key={service.id}>
          <summary><strong>{service.name}</strong> <span>{service.joined.toLocaleString()} queue {service.joined === 1 ? 'entry' : 'entries'}</span></summary>
          <div className="report-service-groups">
            <div>
              <h3>Queue activity</h3>
              <dl className="report-service-details">
                {queueActivityFields.map(([key, label]) => (
                  <div key={key}><dt>{key === 'averageWaitMinutes' ? 'Average wait' : label}</dt><dd>{key === 'averageWaitMinutes' ? formatMinutes(service[key]) : service[key] ?? 'No queue'}</dd></div>
                ))}
              </dl>
            </div>
            <div>
              <h3>Service details</h3>
              <ServiceDetailFields service={service} fields={[queueStatusField, ...serviceDetailFields]} />
            </div>
          </div>
        </details>
      ))}
    </div>
  );
}

export function QueueActivityReport({ report }) {
  const { metrics, services, customers } = report;
  return (
    <div className="report-content">
      <div className="report-grid">
        <BarChart title="Queue entry status" bars={statusMetrics.map(([key, label]) => [label, metrics[key]])} />
        {services.length > 0 && <BarChart title="Queue entries by service" bars={services.map(service => [service.name, service.joined])} />}
      </div>
      <details className="panel report-record">
        <summary><strong>Service details and queue activity</strong> <span>{services.length} services</span></summary>
        <div className="report-detail-content"><ServiceActivityDetails services={services} /></div>
      </details>
      <details className="panel report-record">
        <summary><strong>Student queue history</strong> <span>{customers.length} {customers.length === 1 ? 'student' : 'students'}</span></summary>
        <div className="report-detail-content"><CustomerHistory customers={customers} /></div>
      </details>
    </div>
  );
}
