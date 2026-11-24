import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { BarChart } from './QueueActivityReport.jsx';

const formatMinutes = minutes => minutes?.toFixed(1);

export default function Reports() {
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    api('/reports/queue-activity')
      .then(data => { if (active) setReport(data); })
      .catch(err => { if (active) setError(err.message); });
    return () => { active = false; };
  }, []);

  const metrics = report?.metrics;
  const serviceBars = report?.services
    .filter(service => service.joined > 0)
    .sort((a, b) => b.joined - a.joined || a.name.localeCompare(b.name))
    .map(service => [service.name, service.joined]);

  const waitBars = report?.services
    .filter(service => service.averageWaitMinutes !== null)
    .sort((a, b) => b.averageWaitMinutes - a.averageWaitMinutes || a.name.localeCompare(b.name))
    .map(service => [service.name, service.averageWaitMinutes]);

  return (
    <>
      <h1 id="page-title" tabIndex={-1}>Reports</h1>
      <p className="muted">All time · All services</p>
      <dl className="report-grid report-kpis" aria-label="Queue usage summary" aria-busy={!metrics && !error}>
        {[
          ['Queue entries', metrics?.joined.toLocaleString(), 'Total times customers joined a queue', 'blue'],
          ['Customers served', metrics?.customersServed.toLocaleString(), 'Unique customers who received service', 'mint'],
          ['Average wait', formatMinutes(metrics?.averageWaitMinutes), 'From joining the queue to the start of service', 'lilac', 'min'],
          ['Average service time', formatMinutes(metrics?.averageServiceMinutes), 'From the start of service to opening the completion form', 'peach', 'min'],
          ['Left queue', metrics?.left.toLocaleString(), 'Queue entries that customers left on their own'],
          ['Removed from queue', metrics?.removed.toLocaleString(), 'Includes no-shows and other admin removals', 'sun'],
        ].map(([label, value, description, tint, unit]) => (
          <div key={label} className={`panel report-metric ${tint ? `tint-${tint}` : 'muted'}`}>
            <dt>{label}</dt>
            <dd className="report-metric-value">
              {value ?? (metrics ? 'No data' : '—')}
              {value != null && unit && <> <span className="report-metric-unit">{unit}</span></>}
            </dd>
            <dd className="report-metric-description">{description}</dd>
          </div>
        ))}
      </dl>
      {error && <p role="alert">{error}</p>}
      {serviceBars && (
        <div className="report-content report-grid">
          {serviceBars.length ? (
            <BarChart heading="h2" title="Most popular services" bars={serviceBars} description="All-time queue entries by service" />
          ) : (
            <section className="panel report-chart">
              <h2>Most popular services</h2>
              <p>No queue entries yet.</p>
            </section>
          )}
          {waitBars.length ? (
            <BarChart
              heading="h2"
              title="Average wait by service"
              description="Time from joining to the start of service"
              bars={waitBars}
              formatValue={value => `${formatMinutes(value)} min`}
            />
          ) : (
            <section className="panel report-chart">
              <h2>Average wait by service</h2>
              <p>No recorded waits yet.</p>
            </section>
          )}
        </div>
      )}
    </>
  );
}
