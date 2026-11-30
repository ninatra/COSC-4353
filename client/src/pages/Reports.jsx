import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import Icon from '../components/Icon.jsx';
import { BarChart } from './QueueActivityReport.jsx';

const formatMinutes = minutes => minutes?.toFixed(1);
const BUSINESS_HOUR_START = 7;
const BUSINESS_HOUR_END = 22;
const serviceCategoryStyles = {
  Academic: { icon: 'graduation-cap', tint: 'lilac' },
  Financial: { icon: 'landmark', tint: 'sun' },
  Technology: { icon: 'laptop', tint: 'blue' },
  'Student support': { icon: 'id-card', tint: 'peach' },
};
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

function PopularTimesChart({ counts, onHourClick }) {
  const max = Math.max(...counts, 1);
  const peak = Math.max(...counts);
  return (
    <section className="panel report-chart report-time-chart">
      <h3>Popular times · 7 AM–10 PM</h3>
      {peak ? (
        <div className="popular-times-plot">
          <div className="popular-times-bars">
            {counts.map((count, hour) => (
              <button
                type="button"
                className="popular-times-column"
                key={hour}
                aria-label={`Show entries from ${formatHour(hour + BUSINESS_HOUR_START)} to ${formatHour(hour + BUSINESS_HOUR_START + 1)}: ${count}`}
                onClick={() => onHourClick(hour + BUSINESS_HOUR_START)}
              >
                <span className="popular-times-value">{count || ''}</span>
                <span className="popular-times-track" aria-hidden="true">
                  <span style={{ height: `${count ? Math.max(count / max * 100, 4) : 1}%` }} />
                </span>
                <span className="popular-times-hour" aria-hidden="true">{hour % 2 === 0 ? formatHour(hour + BUSINESS_HOUR_START) : ''}</span>
              </button>
            ))}
          </div>
        </div>
      ) : (
        <p>No queue entries in this date range.</p>
      )}
    </section>
  );
}

function formatVisitTime(value) {
  return value ? new Date(value).toLocaleString() : '—';
}

function ReportEntryDetails({ detail, entries, onClose }) {
  const dialogRef = useRef(null);
  const [page, setPage] = useState(1);
  const pageSize = 15;
  const pageCount = Math.max(1, Math.ceil(entries.length / pageSize));
  const start = (page - 1) * pageSize;
  const visibleEntries = entries.slice(start, start + pageSize);
  const isCustomers = detail.filter === 'servedCustomers';

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
    };
  }, []);

  return (
    <dialog
      ref={dialogRef}
      className="report-entry-dialog"
      aria-labelledby="report-entry-title"
      onCancel={event => { event.preventDefault(); onClose(); }}
      onClick={event => { if (event.target === dialogRef.current) onClose(); }}
    >
      <header className="report-entry-detail-header">
        <div>
          <h2 id="report-entry-title">{detail.title}</h2>
          <p className="muted">{entries.length.toLocaleString()} {isCustomers ? 'customers' : 'entries'}</p>
        </div>
        <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>Close</button>
      </header>
      {visibleEntries.length ? (
        <ul className="report-entry-list">
          {visibleEntries.map(entry => (
            <li key={entry.id} className="report-entry-row">
              <div className="report-entry-person">
                <strong>{entry.customer.name}</strong>
                {entry.ticketId && <span className="muted">{entry.ticketId}</span>}
              </div>
              <div className="report-entry-service">{entry.serviceName}</div>
              <div className="report-entry-facts">
                <time dateTime={entry.joinedAt}>{formatVisitTime(entry.joinedAt)}</time>
                <span>{entry.status}{entry.outcome ? ` · ${entry.outcome}` : ''}</span>
                {!isCustomers && (
                  <span>
                    Wait: {entry.waitMinutes == null ? '—' : `${entry.waitMinutes.toFixed(1)} min`}
                    {entry.serviceMinutes != null && ` · Service: ${entry.serviceMinutes.toFixed(1)} min`}
                  </span>
                )}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p>No entries match this selection.</p>
      )}
      {pageCount > 1 && (
        <nav className="report-entry-pagination" aria-label="Entry detail pages">
          <button type="button" className="btn btn-secondary btn-sm" disabled={page === 1} onClick={() => setPage(current => current - 1)}>Previous</button>
          <span>Page {page} of {pageCount}</span>
          <button type="button" className="btn btn-secondary btn-sm" disabled={page === pageCount} onClick={() => setPage(current => current + 1)}>Next</button>
        </nav>
      )}
    </dialog>
  );
}

export default function Reports() {
  const [report, setReport] = useState(null);
  const [metrics, setMetrics] = useState(null);
  const [error, setError] = useState('');
  const [dateRange, setDateRange] = useState({ from: '', to: '' });
  const [serviceId, setServiceId] = useState('');
  const [detail, setDetail] = useState(null);
  const today = localDateValue(new Date());
  const isTodaySelected = dateRange.from === today && dateRange.to === today;
  const isAllTimeSelected = !dateRange.from && !dateRange.to;

  useEffect(() => {
    let active = true;
    if (dateRange.from && dateRange.to && dateRange.from > dateRange.to) {
      setReport(null);
      setMetrics(null);
      setError('Start date must be on or before end date');
      return () => { active = false; };
    }

    const makeReportPath = (selectedServiceId = '') => {
      const params = new URLSearchParams();
      if (dateRange.from) params.set('from', localDateBoundary(dateRange.from));
      if (dateRange.to) params.set('to', localDateBoundary(dateRange.to, 1));
      if (selectedServiceId) params.set('serviceId', selectedServiceId);
      return `/reports/queue-activity${params.size ? `?${params}` : ''}`;
    };

    setReport(null);
    setMetrics(null);
    setError('');
    const chartRequest = api(makeReportPath());
    const metricsRequest = serviceId ? api(makeReportPath(serviceId)) : chartRequest;
    Promise.all([chartRequest, metricsRequest])
      .then(([chartData, metricsData]) => {
        if (active) {
          setReport(chartData);
          setMetrics(metricsData.metrics);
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
    .map(service => [service.name, service.joined, String(service.id)]);

  const waitBars = report?.services
    .filter(service => service.averageWaitMinutes !== null)
    .sort((a, b) => b.averageWaitMinutes - a.averageWaitMinutes || a.name.localeCompare(b.name))
    .map(service => [service.name, service.averageWaitMinutes, String(service.id)]);
  const outcomeBars = report?.outcomes && [
    ['Completed', report.outcomes.completed, 'completed'],
    ['Referred', report.outcomes.referred, 'referred'],
    ['Unresolved', report.outcomes.unresolved, 'unresolved'],
    ['Follow-up', report.outcomes['follow-up'], 'follow-up'],
  ];
  const hasOutcomes = outcomeBars?.some(([, count]) => count > 0);
  const popularTimeCounts = report
    ? report.customers.flatMap(customer => customer.visits).reduce((counts, visit) => {
      const hour = new Date(visit.joinedAt).getHours();
      if (hour >= BUSINESS_HOUR_START && hour < BUSINESS_HOUR_END) {
        counts[hour - BUSINESS_HOUR_START] += 1;
      }
      return counts;
    }, Array(BUSINESS_HOUR_END - BUSINESS_HOUR_START).fill(0))
    : [];
  const reportEntries = report
    ? report.customers.flatMap(customer => customer.visits.map(visit => ({ ...visit, customer })))
    : [];
  let detailEntries = reportEntries;
  if (detail?.scope === 'metrics' && serviceId) {
    detailEntries = detailEntries.filter(entry => String(entry.serviceId) === serviceId);
  }
  if (detail) {
    switch (detail.filter) {
      case 'joined':
        break;
      case 'servedCustomers': {
        const served = detailEntries.filter(entry => entry.status === 'served');
        detailEntries = [...new Map(served.map(entry => [entry.customer.id, entry])).values()];
        break;
      }
      case 'averageWait':
        detailEntries = detailEntries.filter(entry => entry.status === 'served' && entry.waitMinutes != null);
        break;
      case 'averageService':
        detailEntries = detailEntries.filter(entry => entry.serviceMinutes != null);
        break;
      case 'left':
        detailEntries = detailEntries.filter(entry => entry.status === 'left');
        break;
      case 'removed':
        detailEntries = detailEntries.filter(entry => entry.status === 'removed');
        break;
      case 'serviceEntries':
        detailEntries = detailEntries.filter(entry => String(entry.serviceId) === detail.serviceId);
        break;
      case 'serviceWait':
        detailEntries = detailEntries.filter(entry =>
          String(entry.serviceId) === detail.serviceId && entry.status === 'served' && entry.waitMinutes != null
        );
        break;
      case 'outcome':
        detailEntries = detailEntries.filter(entry => entry.status === 'served' && entry.outcome === detail.outcome);
        break;
      case 'hour':
        detailEntries = detailEntries.filter(entry => new Date(entry.joinedAt).getHours() === detail.hour);
        break;
      default:
        detailEntries = [];
    }
  }
  const selectedService = report?.services.find(service => String(service.id) === serviceId);
  const selectedServiceStyle = selectedService
    ? serviceCategoryStyles[selectedService.category] ?? { icon: 'building-2', tint: 'mint' }
    : { icon: 'layout-grid', tint: 'blue' };
  const openMetricDetail = (filter, title) => setDetail({ filter, title, scope: 'metrics' });
  const openChartDetail = (filter, title, options = {}) => setDetail({ filter, title, scope: 'charts', ...options });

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
          <div className="report-service-options" role="listbox" aria-label="Filter metrics by service">
            <button type="button" role="option" aria-selected={!serviceId} onClick={event => { setServiceId(''); event.currentTarget.closest('details').open = false; }}>
              <span className="tile tile-sm tint-blue"><Icon name="layout-grid" /></span>
              <span>All services</span>
            </button>
            {report?.services.map(service => {
              const style = serviceCategoryStyles[service.category] ?? { icon: 'building-2', tint: 'mint' };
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
      <section className="report-summary" aria-label="Queue usage summary" aria-busy={!metrics && !error}>
        <dl className="report-summary-primary">
          {[
            ['joined', 'Queue entries', metrics?.joined.toLocaleString(), 'blue'],
            ['servedCustomers', 'Customers served', metrics?.customersServed.toLocaleString(), 'mint'],
          ].map(([filter, label, value, tint]) => (
            <div key={label} className={`is-${tint}`}>
              <dt>{label}</dt>
              <dd className="report-summary-value">
                <button type="button" className="report-metric-trigger" disabled={!metrics} aria-label={`View ${label.toLowerCase()}`} onClick={() => openMetricDetail(filter, label)}>
                  {value ?? (metrics ? 'No data' : '—')}
                </button>
              </dd>
            </div>
          ))}
        </dl>
        <dl className="report-summary-secondary">
          {[
            ['averageWait', 'Average wait', formatMinutes(metrics?.averageWaitMinutes), 'lilac', 'min'],
            ['averageService', 'Average service time', formatMinutes(metrics?.averageServiceMinutes), 'peach', 'min'],
            ['left', 'Left queue', metrics?.left.toLocaleString(), 'sun'],
            ['removed', 'Removed from queue', metrics?.removed.toLocaleString(), 'blue'],
          ].map(([filter, label, value, tint, unit]) => (
            <div key={label} className={`is-${tint}`}>
              <dt>{label}</dt>
              <dd className="report-summary-secondary-value">
                <button type="button" className="report-metric-trigger" disabled={!metrics} aria-label={`View ${label.toLowerCase()}`} onClick={() => openMetricDetail(filter, label)}>
                  {value ?? (metrics ? 'No data' : '—')}
                  {value != null && unit && <> <span className="report-metric-unit">{unit}</span></>}
                </button>
              </dd>
            </div>
          ))}
        </dl>
      </section>
      {detail && (
        <ReportEntryDetails
          key={`${detail.scope}-${detail.filter}-${detail.serviceId ?? ''}-${detail.hour ?? ''}-${detail.outcome ?? ''}-${serviceId}-${dateRange.from}-${dateRange.to}`}
          detail={detail}
          entries={detailEntries}
          onClose={() => setDetail(null)}
        />
      )}
      {error && <p role="alert">{error}</p>}
      {serviceBars && (
        <section className="report-popular-times" aria-label="Popular queue times">
          <PopularTimesChart counts={popularTimeCounts} onHourClick={hour => openChartDetail('hour', `Entries from ${formatHour(hour)} to ${formatHour(hour + 1)}`, { hour })} />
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
                onBarClick={(id, name) => openChartDetail('serviceEntries', `${name} entries`, { serviceId: id })}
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
                onBarClick={(id, name) => openChartDetail('serviceWait', `${name} measured waits`, { serviceId: id })}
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
                onBarClick={(outcome, label) => openChartDetail('outcome', `${label} visits`, { outcome })}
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
    </>
  );
}
