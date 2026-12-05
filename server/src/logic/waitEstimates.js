const maxSamples = 20;
const minSamples = 3;

export function recentServiceVisits(db) {
  return {
    where: {
      history: { is: {
        status: 'SERVED', completionPending: false,
        completionOpenedAt: { gt: db.history.fields.servedAt, lte: db.history.fields.completedAt },
      } },
    },
    orderBy: [{ history: { completedAt: 'desc' } }, { id: 'desc' }],
    take: maxSamples,
    select: { history: { select: { servedAt: true, completionOpenedAt: true } } },
  };
}

export function waitBasis(expectedDuration, visits = []) {
  if (visits.length < minSamples) {
    return { minutesPerVisit: expectedDuration, waitEstimateSource: 'configured' };
  }
  const durations = visits.map(({ history }) => (history.completionOpenedAt - history.servedAt) / 60000)
    .sort((a, b) => a - b);
  const lowerMiddle = Math.floor((durations.length - 1) / 2);
  const upperMiddle = Math.floor(durations.length / 2);
  const median = (durations[lowerMiddle] + durations[upperMiddle]) / 2;
  return { minutesPerVisit: median, waitEstimateSource: 'history' };
}

export async function serviceWaitBasis(db, service) {
  const queue = await db.queue.findUnique({
    where: { id: service.queueId }, select: { entries: recentServiceVisits(db) },
  });
  return waitBasis(service.expectedDuration, queue?.entries);
}

export function estimateWait(peopleAhead, minutesPerVisit) {
  return peopleAhead === 0 ? 0 : Math.max(1, Math.round(peopleAhead * minutesPerVisit));
}
