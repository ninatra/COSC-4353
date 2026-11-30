import { useState } from 'react';
import StatusLabel from '../components/StatusLabel.jsx';

const statusMetrics = [
  ['served', 'Served'], ['waiting', 'Waiting'], ['left', 'Left'], ['removed', 'Removed'],
];
const outcomeMetrics = [
  ['completed', 'Completed'], ['referred', 'Referred'], ['unresolved', 'Unresolved'], ['follow-up', 'Follow-up'],
];
const formatMinutes = value => value === null ? '—' : `${value.toFixed(1)} min`;
const formatDate = value => value ? new Date(value).toLocaleString() : '—';

function csvCell(value) {
  let text = String(value ?? '');
  if (typeof value === 'string' && /^[\s\uFEFF]*[=+@-]|^[\t\r\n]/.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}

function downloadCsv(report, name, headers, rows) {
  const { query, generatedAt } = report;
  const scope = [query.get('serviceId') ?? 'All services', query.get('from'), query.get('to'), generatedAt.toISOString()];
  const csv = [
    ['Service filter', 'From (inclusive, UTC)', 'To (exclusive, UTC)', 'Generated at (UTC)', ...headers],
    ...rows.map(row => [...scope, ...row]),
  ].map(row => row.map(csvCell).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `queue-${name}-${generatedAt.toISOString().slice(0, 10)}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function BarChart({ title, bars, description, formatValue = value => value.toLocaleString(), heading: Heading = 'h3', onBarClick }) {
  const max = bars.reduce((largest, [, count]) => Math.max(largest, count), 0) || 1;
  return (
    <section className="panel report-chart">
      <Heading>{title}</Heading>
      {description && <p className="muted">{description}</p>}
      <ul>
        {bars.map(([label, count, key], index) => (
          <li key={index}>
            {onBarClick ? (
              <button type="button" className="report-bar-button" onClick={() => onBarClick(key ?? label, label, count)}>
                <span>{label}</span><strong>{formatValue(count)}</strong>
                <div className="report-bar-track" aria-hidden="true"><span style={{ width: `${count / max * 100}%` }} /></div>
              </button>
            ) : (
              <>
                <span>{label}</span><strong>{formatValue(count)}</strong>
                <div className="report-bar-track" aria-hidden="true"><span style={{ width: `${count / max * 100}%` }} /></div>
              </>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function CustomerHistory({ customers }) {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const term = search.trim().toLowerCase();
  const matching = customers.filter(({ name, email }) => name.toLowerCase().includes(term) || email.toLowerCase().includes(term));
  const pageSize = 15;
  const pages = Math.max(1, Math.ceil(matching.length / pageSize));

  return (
    <>
      <label className="panel history-filters report-search">
        Search customers
        <input type="search" value={search} placeholder="Name or email" onChange={event => { setSearch(event.target.value); setPage(1); }} />
      </label>
      <p className="muted" role="status">{matching.length} matching customers</p>
      <div className="report-records">
        {matching.slice((page - 1) * pageSize, page * pageSize).map(customer => (
          <details className="panel report-record" key={customer.id}>
            <summary><strong>{customer.name}</strong> <span>{customer.email} · {customer.visits.length} queue entries</span></summary>
            <div className="table-wrap">
              <table className="hist">
                <caption className="sr-only">Queue participation for {customer.name}</caption>
                <thead><tr>{['Service', 'Ticket', 'Joined', 'Ended', 'Status', 'Outcome', 'Wait'].map(label => <th scope="col" key={label}>{label}</th>)}</tr></thead>
                <tbody>
                  {customer.visits.map(visit => (
                    <tr key={visit.id}>
                      <td data-label="Service">{visit.serviceName}</td>
                      <td data-label="Ticket">{visit.ticketId ?? '—'}</td>
                      <td data-label="Joined">{formatDate(visit.joinedAt)}</td>
                      <td data-label="Ended">{formatDate(visit.endedAt)}</td>
                      <td data-label="Status"><StatusLabel status={visit.status} /></td>
                      <td data-label="Outcome">{visit.outcome ? <StatusLabel status={visit.outcome} /> : '—'}</td>
                      <td data-label="Wait">{formatMinutes(visit.waitMinutes)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        ))}
      </div>
      {pages > 1 && <nav className="history-pagination" aria-label="Customer pages">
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

export function ReportExport({ report }) {
  const { metrics, outcomes, services, customers } = report;
  const activityFields = [['joined', 'Joined'], ...statusMetrics, ['averageWaitMinutes', 'Average wait (minutes)'], ['waitSamples', 'Measured visits']];
  const customerFields = [
    ['serviceId', 'Service ID'], ['serviceName', 'Service'], ['ticketId', 'Ticket'], ['joinedAt', 'Joined (UTC)'],
    ['endedAt', 'Ended (UTC)'], ['status', 'Status'], ['outcome', 'Outcome'], ['waitMinutes', 'Wait (minutes)'],
  ];

  return (
    <details className="report-export">
      <summary className="btn btn-secondary">Export CSV</summary>
      <div className="panel report-export-options">
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => downloadCsv(report, 'summary', ['Metric', 'Value'], [
          ...activityFields.map(([key, label]) => [label, metrics[key]]),
          ['Unique customers', metrics.customers], ['Unique customers served', metrics.customersServed],
          ...outcomeMetrics.map(([key, label]) => [label, outcomes[key]]),
        ])}>Summary</button>
        <button type="button" className="btn btn-secondary btn-sm" disabled={!services.length} onClick={() => downloadCsv(report, 'services',
          serviceFields.map(([, label]) => label), services.map(service => serviceFields.map(([key]) => service[key]))
        )}>Services</button>
        <button type="button" className="btn btn-secondary btn-sm" disabled={!customers.length} onClick={() => downloadCsv(report, 'participation',
          ['Customer ID', 'Customer', 'Email', ...customerFields.map(([, label]) => label)],
          customers.flatMap(customer => customer.visits.map(visit => [
            customer.id, customer.name, customer.email, ...customerFields.map(([key]) => visit[key]),
          ]))
        )}>Participation</button>
      </div>
    </details>
  );
}

const serviceFields = [
  ['id', 'Service ID'], ['name', 'Service'], ['category', 'Category'], ['description', 'Description'],
  ['location', 'Location'], ['hours', 'Hours'], ['contact', 'Contact'], ['instructions', 'Instructions'],
  ['expectedDuration', 'Expected service duration (minutes)'], ['priority', 'Priority'], ['maxCapacity', 'Queue capacity'],
  ['queueStatus', 'Current queue status'], ['joined', 'Joined'], ...statusMetrics,
  ['averageWaitMinutes', 'Average wait (minutes)'], ['waitSamples', 'Measured visits'],
];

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
        {services.length === 0 ? <p>No services match this report.</p> : (
          <div className="report-records report-detail-content">
            {services.map(service => (
              <details className="panel report-record" key={service.id}>
                <summary><strong>{service.name}</strong> <span>{service.category} · {service.queueStatus ?? 'No queue'} · {service.joined} queue entries</span></summary>
                <dl className="report-service-details">
                  {serviceFields.slice(3).map(([key, label]) => (
                    <div key={key}><dt>{label}</dt><dd>{key === 'averageWaitMinutes' ? formatMinutes(service[key]) : service[key] ?? (key === 'maxCapacity' ? 'Unlimited' : '—')}</dd></div>
                  ))}
                </dl>
              </details>
            ))}
          </div>
        )}
      </details>
      <details className="panel report-record">
        <summary><strong>Customer participation history</strong> <span>{customers.length} customers</span></summary>
        <div className="report-detail-content"><CustomerHistory customers={customers} /></div>
      </details>
    </div>
  );
}
