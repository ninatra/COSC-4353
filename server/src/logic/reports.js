function emptyMetrics() {
  return { joined: 0, waiting: 0, served: 0, left: 0, removed: 0, waitTotal: 0, waitSamples: 0 };
}

function recordVisit(metrics, status, waitMinutes) {
  metrics.joined += 1;
  metrics[status] += 1;
  if (waitMinutes !== null) {
    metrics.waitTotal += waitMinutes;
    metrics.waitSamples += 1;
  }
}

function summarize({ waitTotal, waitSamples, ...counts }) {
  return { ...counts, waitSamples, averageWaitMinutes: waitSamples ? waitTotal / waitSamples : null };
}

export function queueActivityReport(services, entries) {
  const totals = emptyMetrics();
  const outcomes = { completed: 0, referred: 0, unresolved: 0, 'follow-up': 0 };
  const servedUsers = new Set();
  let serviceMinutes = 0;
  let serviceSamples = 0;
  const customers = new Map();
  const serviceMetrics = new Map(services.map(service => [service.id, emptyMetrics()]));
  const statusLabels = { WAITING: 'waiting', SERVED: 'served', LEFT: 'left', NO_SHOW: 'removed' };

  for (const entry of entries) {
    const { id, ticketId, joinedAt, history, user, queue } = entry;
    const status = statusLabels[history?.status ?? entry.status];
    const servedAt = history?.servedAt;
    const elapsed = status === 'served' && servedAt ? (servedAt - joinedAt) / 60000 : -1;
    const waitMinutes = elapsed >= 0 ? elapsed : null;
    const serviceElapsed = status === 'served' && waitMinutes !== null && history?.completionOpenedAt && history.completionOpenedAt >= servedAt
      ? (history.completionOpenedAt - servedAt) / 60000
      : null;
    const outcome = status === 'served' && !history.completionPending ? history.outcome ?? 'completed' : null;
    if (status === 'served') {
      servedUsers.add(user.id);
      if (outcome) outcomes[outcome] += 1;
      if (serviceElapsed !== null) {
        serviceMinutes += serviceElapsed;
        serviceSamples += 1;
      }
    }
    recordVisit(totals, status, waitMinutes);
    recordVisit(serviceMetrics.get(queue.serviceId), status, waitMinutes);

    if (!customers.has(user.id)) {
      customers.set(user.id, { id: user.id, name: user.profile?.fullName ?? user.email, email: user.email, visits: [] });
    }
    customers.get(user.id).visits.push({
      id, ticketId, serviceId: queue.serviceId, serviceName: queue.service.name,
      joinedAt, endedAt: history?.completionPending ? null : history?.completedAt ?? null, status, outcome, waitMinutes,
      serviceMinutes: history?.completionPending ? null : serviceElapsed,
    });
  }

  return {
    metrics: {
      ...summarize(totals),
      customers: customers.size,
      customersServed: servedUsers.size,
      averageServiceMinutes: serviceSamples ? serviceMinutes / serviceSamples : null,
    },
    outcomes,
    services: services.map(({ queue, ...service }) => ({
      ...service, queueStatus: queue?.status ?? null, ...summarize(serviceMetrics.get(service.id)),
    })),
    customers: [...customers.values()].sort((a, b) => a.name.localeCompare(b.name) || a.id - b.id),
  };
}
