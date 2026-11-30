import { useEffect, useState } from 'react';
import { api } from '../api.js';
import Icon from '../components/Icon.jsx';
import {
  BarChart, CustomerHistory, ServiceDetails, printQueueReport,
} from './QueueActivityReport.jsx';

const formatMinutes = minutes => minutes?.toFixed(1);
const BUSINESS_HOUR_START = 7;
const BUSINESS_HOUR_END = 22;
const serviceCategoryStyles = {
  Academic: { icon: 'graduation-cap', tint: 'lilac' },
  Financial: { icon: 'landmark', tint: 'sun' },
  Technology: { icon: 'laptop', tint: 'blue' },
  'Student support': { icon: 'id-card', tint: 'peach' },
};
const serviceStyle = service => serviceCategoryStyles[service.category] ?? { icon: 'building-2', tint: 'mint' };
const localDateValue = date => [
  date.getFullYear(),
  String(date.getMonth() + 1).padStart(2, '0'),
  String(date.getDate()).padStart(2, '0'),
].join('-');

function localDateBoundary(value, offsetDays = 0) {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day + offsetDays).toISOString();
}

function formatDate(value) {
  return new Date(`${value}T00:00:00`).toLocaleDateString();
}

function formatHour(hour) {
  return new Date(2000, 0, 1, hour).toLocaleTimeString([], { hour: 'numeric' });
}

function PopularTimesChart({ counts }) {
  const max = Math.max(...counts, 1);
  const peak = Math.max(...counts);
  return (
    <div className="panel report-chart">
      {peak ? (
        <div className="popular-times-plot">
          <ul className="popular-times-bars" role="list">
            {counts.map((count, hour) => (
              <li className="popular-times-column" key={hour}>
                <span className="sr-only">
                  {formatHour(hour + BUSINESS_HOUR_START)} to {formatHour(hour + BUSINESS_HOUR_START + 1)}: {count} {count === 1 ? 'entry' : 'entries'}
                </span>
                <span className="popular-times-value" aria-hidden="true">{count || ''}</span>
                <span className="popular-times-track" aria-hidden="true">
                  <span style={{ height: `${count ? Math.max(count / max * 100, 4) : 1}%` }} />
                </span>
                <span className="popular-times-hour" aria-hidden="true">{hour % 2 === 0 ? formatHour(hour + BUSINESS_HOUR_START) : ''}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p>No queue entries match the selected filters.</p>
      )}
    </div>
  );
}

export default function Reports() {
  const [report, setReport] = useState(null);
  const [filteredReport, setFilteredReport] = useState(null);
  const metrics = filteredReport?.metrics;
  const [error, setError] = useState('');
  const [dateRange, setDateRange] = useState({ from: '', to: '' });
  const [serviceId, setServiceId] = useState('');
  const today = localDateValue(new Date());
  const isTodaySelected = dateRange.from === today && dateRange.to === today;
  const isAllTimeSelected = !dateRange.from && !dateRange.to;

  useEffect(() => {
    let active = true;
    if (dateRange.from && dateRange.to && dateRange.from > dateRange.to) {
      setReport(null);
      setFilteredReport(null);
      setError('Start date must be on or before end date');
      return () => { active = false; };
    }

    const params = new URLSearchParams();
    if (dateRange.from) params.set('from', localDateBoundary(dateRange.from));
    if (dateRange.to) params.set('to', localDateBoundary(dateRange.to, 1));
    const query = new URLSearchParams(params);
    if (serviceId) query.set('serviceId', serviceId);
    const fetchReport = params => api(`/reports/queue-activity${params.size ? `?${params}` : ''}`);

    setReport(null);
    setFilteredReport(null);
    setError('');
    const chartRequest = fetchReport(params);
    const filteredRequest = serviceId ? fetchReport(query) : chartRequest;
    Promise.all([chartRequest, filteredRequest])
      .then(([chartData, filteredData]) => {
        if (active) {
          setReport(chartData);
          setFilteredReport({ ...filteredData, query, generatedAt: new Date() });
        }
      })
      .catch(err => { if (active) setError(err.message); });
    return () => { active = false; };
  }, [dateRange, serviceId]);

  function showToday() {
    const today = localDateValue(new Date());
    setDateRange({ from: today, to: today });
  }

  function showAllTime() {
    setDateRange({ from: '', to: '' });
  }

  const periodLabel = dateRange.from && dateRange.to
    ? dateRange.from === dateRange.to
      ? `Showing activity for ${formatDate(dateRange.from)}`
      : `Showing activity from ${formatDate(dateRange.from)} to ${formatDate(dateRange.to)}`
    : dateRange.from
      ? `Showing activity since ${formatDate(dateRange.from)}`
      : dateRange.to
        ? `Showing activity through ${formatDate(dateRange.to)}`
        : 'Showing all-time activity';
  const serviceBars = report?.services
    .filter(service => service.joined > 0)
    .sort((a, b) => b.joined - a.joined || a.name.localeCompare(b.name))
    .map(service => [service.name, service.joined]);

  const waitBars = report?.services
    .filter(service => service.averageWaitMinutes !== null)
    .sort((a, b) => b.averageWaitMinutes - a.averageWaitMinutes || a.name.localeCompare(b.name))
    .map(service => [service.name, service.averageWaitMinutes]);
  const outcomeBars = report?.outcomes && [
    ['Completed', report.outcomes.completed],
    ['Referred', report.outcomes.referred],
    ['Unresolved', report.outcomes.unresolved],
    ['Follow-up', report.outcomes['follow-up']],
  ];
  const hasOutcomes = outcomeBars?.some(([, count]) => count > 0);
  const popularTimeCounts = filteredReport
    ? filteredReport.customers.flatMap(customer => customer.visits).reduce((counts, visit) => {
      const hour = new Date(visit.joinedAt).getHours();
      if (hour >= BUSINESS_HOUR_START && hour < BUSINESS_HOUR_END) {
        counts[hour - BUSINESS_HOUR_START] += 1;
      }
      return counts;
    }, Array(BUSINESS_HOUR_END - BUSINESS_HOUR_START).fill(0))
    : [];
  const selectedService = report?.services.find(service => String(service.id) === serviceId);
  const selectedServiceStyle = selectedService
    ? serviceStyle(selectedService)
    : { icon: 'layout-grid', tint: 'blue' };

  return (
    <>
      <p className="eyebrow">Administrator</p>
      <h1 id="page-title" tabIndex={-1}>Reports</h1>
      <div className="report-date-filter">
        <label>
          From
          <input
            type="date"
            value={dateRange.from}
            max={dateRange.to || undefined}
            onChange={event => setDateRange(range => ({ ...range, from: event.target.value }))}
          />
        </label>
        <label>
          To
          <input
            type="date"
            value={dateRange.to}
            min={dateRange.from || undefined}
            onChange={event => setDateRange(range => ({ ...range, to: event.target.value }))}
          />
        </label>
        <button type="button" className={`btn ${isTodaySelected ? 'btn-primary' : 'btn-secondary'} btn-sm`} aria-pressed={isTodaySelected} onClick={showToday}>Today</button>
        <button type="button" className={`btn ${isAllTimeSelected ? 'btn-primary' : 'btn-secondary'} btn-sm`} aria-pressed={isAllTimeSelected} onClick={showAllTime}>All time</button>
        <details className="report-service-filter">
          <summary aria-label={`Service filter: ${selectedService?.name ?? 'All services'}`}>
            <span className={`tile tile-sm tint-${selectedServiceStyle.tint}`}><Icon name={selectedServiceStyle.icon} /></span>
            <span>{selectedService?.name ?? 'All services'}</span>
            <Icon name="chevron-down" className="service-filter-chevron" />
          </summary>
          <div className="report-service-options" role="listbox" aria-label="Filter by service">
            <button type="button" role="option" aria-selected={!serviceId} onClick={event => { setServiceId(''); event.currentTarget.closest('details').open = false; }}>
              <span className="tile tile-sm tint-blue"><Icon name="layout-grid" /></span>
              <span>All services</span>
            </button>
            {report?.services.map(service => {
              const style = serviceStyle(service);
              return (
                <button
                  type="button"
                  role="option"
                  aria-selected={String(service.id) === serviceId}
                  key={service.id}
                  onClick={event => { setServiceId(String(service.id)); event.currentTarget.closest('details').open = false; }}
                >
                  <span className={`tile tile-sm tint-${style.tint}`}><Icon name={style.icon} /></span>
                  <span>{service.name}</span>
                </button>
              );
            })}
          </div>
        </details>
      </div>
      <p className="muted report-period">{periodLabel}</p>
      <section className="report-summary" aria-labelledby="queue-metrics-title" aria-busy={!metrics && !error}>
        <h2 className="report-visualizations-title" id="queue-metrics-title">Queue metrics</h2>
        <dl className="report-summary-primary">
          {[
            ['Queue entries', metrics?.joined.toLocaleString()],
            ['Customers served', metrics?.customersServed.toLocaleString()],
          ].map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd className="report-summary-value">
                {value ?? (metrics ? 'No data' : '—')}
              </dd>
            </div>
          ))}
        </dl>
        <dl className="report-summary-secondary">
          {[
            ['Average wait', formatMinutes(metrics?.averageWaitMinutes), 'min'],
            ['Average service time', formatMinutes(metrics?.averageServiceMinutes), 'min'],
            ['Left queue', metrics?.left.toLocaleString()],
            ['Removed from queue', metrics?.removed.toLocaleString()],
          ].map(([label, value, unit]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd className="report-summary-secondary-value">
                {value ?? (metrics ? 'No data' : '—')}
                {value != null && unit && <> <span className="report-metric-unit">{unit}</span></>}
              </dd>
            </div>
          ))}
        </dl>
      </section>
      {filteredReport && (
        <section className="report-service-section" aria-labelledby="service-details-title">
          <h2 className="report-visualizations-title" id="service-details-title">Service details</h2>
          {filteredReport.services.length ? (
            <div className="report-service-cards">
              {filteredReport.services.map(service => {
                const { icon, tint } = serviceStyle(service);
                return (
                  <details className="panel report-service-card" key={service.id} open={Boolean(serviceId)}>
                    <summary>
                      <span className={`tile tile-sm tint-${tint}`}><Icon name={icon} /></span>
                      <strong>{service.name}</strong>
                      <Icon name="chevron-down" className="report-service-card-chevron" />
                    </summary>
                    <ServiceDetails service={service} />
                  </details>
                );
              })}
            </div>
          ) : <p>No services match this report.</p>}
        </section>
      )}
      {error && <p role="alert">{error}</p>}
      {filteredReport && (
        <section className="report-visualizations" aria-labelledby="student-history-title">
          <h2 className="report-visualizations-title" id="student-history-title">Customers queue history</h2>
          <CustomerHistory customers={filteredReport.customers} />
        </section>
      )}
      {filteredReport && (
        <section className="report-popular-times" aria-labelledby="popular-times-title">
          <h2 className="report-visualizations-title" id="popular-times-title">Popular times · 7 AM–10 PM</h2>
          <PopularTimesChart counts={popularTimeCounts} />
        </section>
      )}
      {serviceBars && (
        <section className="report-visualizations" aria-label="Queue breakdown">
          <h2 className="report-visualizations-title">Queue breakdown</h2>
          <div className="report-content report-breakdown-grid">
            {serviceBars.length ? (
              <BarChart
                heading="h3"
                title="Most popular services"
                bars={serviceBars}
              />
            ) : (
              <section className="panel report-chart">
                <h3>Most popular services</h3>
                <p>No queue entries yet.</p>
              </section>
            )}
            {waitBars.length ? (
              <BarChart
                title="Average wait by service"
                bars={waitBars}
                formatValue={value => `${formatMinutes(value)} min`}
              />
            ) : (
              <section className="panel report-chart">
                <h3>Average wait by service</h3>
                <p>No recorded waits yet.</p>
              </section>
            )}
            {hasOutcomes ? (
              <BarChart
                title="Served visit outcomes"
                bars={outcomeBars}
              />
            ) : (
              <section className="panel report-chart">
                <h3>Served visit outcomes</h3>
                <p>No served visits in this date range.</p>
              </section>
            )}
          </div>
        </section>
      )}
      {filteredReport && (
        <div className="report-export-footer">
          <button type="button" className="btn btn-primary" onClick={() => printQueueReport(filteredReport)}>Export report PDF</button>
        </div>
      )}
    </>
  );
}
