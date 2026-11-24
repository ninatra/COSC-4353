export function addVisitDateRange(query, { period, from, to }) {
  if (period === 'all') return;
  const start = period === 'custom' ? new Date(`${from}T00:00:00`) : new Date();
  const end = period === 'custom' ? new Date(`${to}T00:00:00`) : new Date(start);
  if (period === 'custom' && (!from || !to || from > to)) {
    throw new Error('Choose a valid start and end date.');
  }
  start.setHours(0, 0, 0, 0);
  end.setHours(0, 0, 0, 0);
  end.setDate(end.getDate() + 1);
  if (period === 'yesterday') {
    start.setDate(start.getDate() - 1);
    end.setDate(end.getDate() - 1);
  }
  if (period === 'week') start.setDate(start.getDate() - 6);
  query.set('from', start.toISOString());
  query.set('to', end.toISOString());
}
