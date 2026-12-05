import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { formatWait } from '../utils/format.js';
import Icon from './Icon.jsx';

const weekdayNames = { Sun: 'Sundays', Mon: 'Mondays', Tue: 'Tuesdays', Wed: 'Wednesdays', Thu: 'Thursdays', Fri: 'Fridays', Sat: 'Saturdays' };
const formatHour = hour => `${hour % 12 || 12} ${hour % 24 < 12 ? 'AM' : 'PM'}`;

export default function BestTimeToVisit({ serviceId, liveWait }) {
  const [result, setResult] = useState(null);

  useEffect(() => {
    let active = true;
    api(`/services/${serviceId}/best-time`)
      .then(data => { if (active) setResult(data); })
      .catch(() => { if (active) setResult({ error: true }); });
    return () => { active = false; };
  }, [serviceId]);

  const recommendation = result?.recommendation;
  return (
    <section className="panel visit-planner" aria-labelledby="visit-planner-title">
      <h2 id="visit-planner-title"><Icon name="clock" /> Best time to visit</h2>
      {!result && <p className="hint" role="status">Checking recent visits…</p>}
      {result?.error && <p className="hint" role="status">Visit recommendations are unavailable right now.</p>}
      {result && !result.error && !recommendation && <p className="hint">More visits are needed to find a quieter time.</p>}
      {recommendation && (
        <>
          <p className="visit-window">
            {weekdayNames[recommendation.weekday]}, {formatHour(recommendation.hour)}–{formatHour(recommendation.hour + 1)} Central
          </p>
          <dl className="stats">
            <div>
              <dt>Current estimate</dt>
              <dd>{formatWait(liveWait)}</dd>
            </div>
            <div>
              <dt>Typical wait then</dt>
              <dd>{formatWait(recommendation.medianWaitMinutes)}</dd>
            </div>
          </dl>
          <p className="hint">Based on {recommendation.sampleCount} recent visits in this time window.</p>
        </>
      )}
    </section>
  );
}
