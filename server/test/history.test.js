import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { FINISHED_STATUSES, sortHistory, toHistoryRow, historyQuery } from '../src/logic/history.js';
import { sampleService, startApp } from './helpers/app.js';

describe('history rows', () => {
  const base = { id: 5, ticketId: 'IT-005', serviceId: 2, joinedAt: '2026-10-01T09:00:00Z', problem: 'Wi-Fi', notes: '' };

  test('served visits show the staff outcome; others show how they ended', () => {
    const served = toHistoryRow({ ...base, status: 'SERVED', outcome: 'referred', completedAt: '2026-10-01T09:20:00Z',
      service: { name: 'IT Help Desk' }, user: { email: 'hao@school.edu', profile: { fullName: 'Hao Pham' } } });
    assert.equal(served.result, 'served');
    assert.equal(served.outcome, 'referred');
    assert.equal(served.serviceName, 'IT Help Desk');
    assert.equal(served.visitorName, 'Hao Pham');
    assert.equal(served.endedAt, '2026-10-01T09:20:00Z');

    const left = toHistoryRow({ ...base, status: 'LEFT' });
    assert.equal(left.result, 'left');
    assert.equal(left.outcome, null);
    assert.equal(left.serviceName, 'Deleted service');
    assert.equal(left.endedAt, base.joinedAt);
    assert.equal(toHistoryRow({ ...base, status: 'NO_SHOW', problem: undefined }).result, 'removed');
    assert.equal(toHistoryRow({ ...base, status: 'SERVED', outcome: null }).outcome, 'completed');
    assert.deepEqual(FINISHED_STATUSES, ['SERVED', 'LEFT', 'NO_SHOW']);
  });

  test('newest visit first, without changing the input', () => {
    const rows = [{ id: 1, endedAt: '2026-10-01' }, { id: 2, endedAt: '2026-10-03' }, { id: 3, endedAt: '2026-10-03' }];
    assert.deepEqual(sortHistory(rows).map((r) => r.id), [3, 2, 1]);
    assert.equal(rows[0].id, 1);
  });
});

describe('history API', () => {
  let app;
  let admin;
  let user;
  let other;
  let serviceId;
  before(async () => {
    app = await startApp('history');
    admin = await app.account('ADMIN');
    user = await app.account('USER', 'Hao Pham');
    other = await app.account();
    serviceId = (await app.request('POST', '/services', { token: admin.token, body: sampleService() })).body.service.id;
    await app.request('POST', `/queues/${serviceId}/join`, { token: user.token });
    await app.request('POST', `/queues/${serviceId}/serve-next`, { token: admin.token, body: { problem: 'Password reset' } });
    await app.request('POST', `/queues/${serviceId}/join`, { token: user.token });
    await app.request('POST', `/queues/${serviceId}/leave`, { token: user.token });
    await app.request('POST', `/queues/${serviceId}/join`, { token: other.token });
  });
  after(() => app.close());

  test('users see only their own finished visits, newest first', async () => {
    const { history } = (await app.request('GET', '/history', { token: user.token })).body;
    assert.deepEqual(history.map((r) => r.result), ['left', 'served']);
    assert.equal(history[1].problem, 'Password reset');
    assert.equal((await app.request('GET', '/history', { token: other.token })).body.history.length, 0, 'still waiting is not history');
  });

  test('visit reports are admin-only and aggregate matching finished visits', async () => {
    const path = '/reports/visits';
    const auth = { token: admin.token };
    assert.equal((await app.request('GET', path)).status, 401);
    assert.equal((await app.request('GET', path, { token: user.token })).status, 403);
    const { history } = (await app.request('GET', '/history', auth)).body;
    const served = history.find(row => row.result === 'served');
    const left = history.find(row => row.result === 'left');
    const servedAt = new Date('2026-01-01T12:00:00Z');
    const leftAt = new Date('2026-01-02T00:00:00Z');
    await app.prisma.history.update({ where: { entryId: served.id }, data: { completedAt: servedAt, outcome: null } });
    await app.prisma.history.update({ where: { entryId: left.id }, data: { completedAt: leftAt } });

    try {
      const report = await app.request('GET', `${path}?serviceId=${serviceId}&from=${servedAt.toISOString()}&to=${leftAt.toISOString()}`, auth);
      assert.equal(report.status, 200);
      assert.deepEqual(report.body, {
        total: 1,
        statuses: { SERVED: 1, LEFT: 0, NO_SHOW: 0 },
        outcomes: { completed: 1, referred: 0, unresolved: 0, 'follow-up': 0 },
      });
      const allDates = await app.request('GET', `${path}?serviceId=${serviceId}`, auth);
      assert.deepEqual(allDates.body.statuses, { SERVED: 1, LEFT: 1, NO_SHOW: 0 });
      assert.equal(allDates.body.total, 2);
      assert.equal((await app.request('GET', `${path}?serviceId=99999`, auth)).body.total, 0);
      assert.equal((await app.request('GET', `${path}?from=invalid`, auth)).status, 400);
    } finally {
      await app.prisma.history.update({ where: { entryId: served.id }, data: { completedAt: served.endedAt, outcome: served.outcome } });
      await app.prisma.history.update({ where: { entryId: left.id }, data: { completedAt: left.endedAt } });
    }
  });

  test('administrators see every visit and can correct a served one', async () => {
    const { history } = (await app.request('GET', '/history', { token: admin.token })).body;
    const served = history.find((r) => r.result === 'served');
    assert.equal(served.visitorName, 'Hao Pham');

    const res = await app.request('PUT', `/history/${served.id}`, { token: admin.token, body: { outcome: 'follow-up', notes: 'Call back Friday' } });
    assert.equal(res.status, 200);
    assert.equal(res.body.visit.outcome, 'follow-up');
    assert.equal(res.body.visit.notes, 'Call back Friday');
  });

  test('history filters and pagination run on the server and preserve ownership', async () => {
    const query = `/history?paginated=true&serviceId=${serviceId}&status=SERVED&search=Hao&pageSize=10`;
    const result = await app.request('GET', query, { token: admin.token });
    assert.equal(result.status, 200);
    assert.equal(result.body.total, 1);
    assert.equal(result.body.history.length, 1);
    assert.equal(result.body.history[0].result, 'served');
    assert.equal((await app.request('GET', `${query}&page=2`, { token: admin.token })).body.history.length, 0);
    assert.equal((await app.request('GET', query, { token: other.token })).body.total, 0);
    assert.equal((await app.request('GET', '/history?paginated=true&from=2000-01-01&to=2000-01-02', { token: admin.token })).body.total, 0);
    assert.equal((await app.request('GET', '/history?paginated=true&pageSize=999', { token: admin.token })).status, 400);
  });

  test('outcome filters retrieve matching served visits and preserve ownership', async () => {
    const visitor = await app.account('USER', 'Outcome Student');
    const id = (await app.request('POST', '/services', { token: admin.token, body: sampleService() })).body.service.id;
    for (const outcome of ['completed', 'referred', 'unresolved', 'follow-up', null]) {
      const joined = await app.request('POST', `/queues/${id}/join`, { token: visitor.token });
      assert.equal(joined.status, 201);
      assert.equal((await app.request('POST', `/queues/${id}/serve-next`, { token: admin.token, body: { outcome: outcome ?? 'completed' } })).status, 200);
      if (outcome === null) await app.prisma.history.update({ where: { entryId: joined.body.entry.id }, data: { outcome: null } });
    }
    await app.request('POST', `/queues/${id}/join`, { token: visitor.token });
    await app.request('POST', `/queues/${id}/leave`, { token: visitor.token });
    for (const outcome of ['completed', 'referred', 'unresolved', 'follow-up']) {
      const query = `/history?paginated=true&serviceId=${id}&outcome=${outcome}&search=Outcome&pageSize=10`;
      const result = await app.request('GET', query, { token: admin.token });
      assert.equal(result.status, 200);
      assert.equal(result.body.total, outcome === 'completed' ? 2 : 1);
      assert.ok(result.body.history.every(row => row.result === 'served' && row.outcome === outcome));
      assert.equal((await app.request('GET', query, { token: other.token })).body.total, 0);
    }
    const conflict = await app.request('GET', `/history?paginated=true&serviceId=${id}&status=LEFT&outcome=referred`, { token: admin.token });
    assert.equal(conflict.body.total, 1, 'an outcome selects served visits');
    assert.equal((await app.request('GET', '/history?paginated=true&outcome=invalid', { token: admin.token })).status, 400);
  });

  test('editing checks role, ID, input and visit status', async () => {
    const { history } = (await app.request('GET', '/history', { token: admin.token })).body;
    const served = history.find((r) => r.result === 'served');
    const left = history.find((r) => r.result === 'left');
    assert.equal((await app.request('PUT', `/history/${served.id}`, { token: user.token, body: {} })).status, 403);
    assert.equal((await app.request('PUT', '/history/0', { token: admin.token, body: {} })).status, 400);
    assert.equal((await app.request('PUT', `/history/${served.id}`, { token: admin.token, body: { outcome: 'lost' } })).status, 400);
    assert.equal((await app.request('PUT', `/history/${served.id}`, { token: admin.token, body: { notes: 'x'.repeat(501) } })).status, 400);
    assert.equal((await app.request('PUT', '/history/99999', { token: admin.token, body: {} })).status, 404);
    const changed = await app.request('PUT', `/history/${left.id}`, { token: admin.token, body: { notes: 'Student called to cancel', outcome: 'completed', problem: 'Do not change' } });
    assert.equal(changed.status, 200);
    assert.equal(changed.body.visit.notes, 'Student called to cancel');
    assert.equal(changed.body.visit.result, 'left');
    assert.equal(changed.body.visit.outcome, null);
    assert.equal(changed.body.visit.problem, left.problem);
  });
  test('queue activity reports join cohorts, unique customers, service details, and wait times', async () => {
    const path = '/reports/queue-activity';
    const auth = { token: admin.token };
    assert.equal((await app.request('GET', path)).status, 401);
    assert.equal((await app.request('GET', path, { token: user.token })).status, 403);
    assert.equal((await app.request('GET', `${path}?to=invalid`, auth)).status, 400);

    const start = new Date('2020-01-01T12:00:00Z');
    const servedAt = new Date('2020-01-01T12:15:00Z');
    const end = new Date('2020-01-02T00:00:00Z');
    const service = (await app.request('POST', '/services', { ...auth, body: sampleService({ name: 'Report Desk' }) })).body.service;
    const queue = await app.prisma.queue.findUnique({ where: { serviceId: service.id } });
    await app.prisma.queueEntry.create({
      data: {
        queueId: queue.id, userId: user.user.id, joinedAt: start, status: 'SERVED', ticketId: 'RPT-001',
        history: { create: { status: 'SERVED', servedAt, completedAt: end, completionOpenedAt: new Date('2020-01-01T12:30:00Z'), outcome: 'referred' } },
      },
    });
    await app.prisma.queueEntry.create({
      data: {
        queueId: queue.id, userId: user.user.id, joinedAt: start, status: 'SERVED', ticketId: 'RPT-002',
        history: { create: { status: 'SERVED', servedAt: null, completedAt: end } },
      },
    });
    await app.prisma.queueEntry.create({
      data: { queueId: queue.id, userId: other.user.id, joinedAt: start, position: 1, ticketId: 'RPT-003' },
    });
    await app.prisma.queueEntry.create({
      data: {
        queueId: queue.id, userId: other.user.id, joinedAt: end, status: 'CANCELED', ticketId: 'RPT-004',
        history: { create: { status: 'LEFT', completedAt: end } },
      },
    });

    const result = await app.request('GET', `${path}?serviceId=${service.id}&from=${start.toISOString()}&to=${end.toISOString()}`, auth);
    assert.equal(result.status, 200);
    assert.deepEqual(result.body.metrics, {
      joined: 3, waiting: 1, served: 2, left: 0, removed: 0,
      waitSamples: 1, averageWaitMinutes: 15, customers: 2, customersServed: 1, averageServiceMinutes: 15,
    });
    assert.deepEqual(result.body.outcomes, { completed: 1, referred: 1, unresolved: 0, 'follow-up': 0 });
    assert.equal(result.body.services.length, 1);
    assert.equal(result.body.services[0].name, 'Report Desk');
    assert.equal(result.body.services[0].queueStatus, 'OPEN');
    assert.equal(result.body.services[0].averageWaitMinutes, 15);
    const visits = result.body.customers.find(customer => customer.id === user.user.id).visits;
    assert.deepEqual(visits.map(visit => visit.ticketId), ['RPT-002', 'RPT-001']);
    assert.deepEqual(visits.map(visit => visit.waitMinutes), [null, 15]);
    assert.deepEqual(visits.map(visit => visit.serviceMinutes), [null, 15]);
    assert.equal(result.body.customers.find(customer => customer.id === other.user.id).visits[0].status, 'waiting');
  });

  test('starting service and opening the completion form record independent timings', async () => {
    const auth = { token: admin.token };
    const service = (await app.request('POST', '/services', { ...auth, body: sampleService({ name: 'Timing Desk' }) })).body.service;
    const queuePath = `/queues/${service.id}`;
    const visitor = await app.account('USER', 'Timed Visitor');
    const { entry } = (await app.request('POST', `${queuePath}/join`, { token: visitor.token })).body;
    const visitPath = `${queuePath}/entries/${entry.id}`;
    const started = await app.request('POST', `${queuePath}/start-service`, { ...auth, body: { entryId: entry.id } });
    assert.equal(started.status, 200);
    assert.equal(started.body.entry.completionPending, true);
    assert.equal((await app.request('GET', '/queues', auth)).body.pendingVisits.some(visit => visit.entryId === entry.id), true);
    assert.equal((await app.request('GET', '/history', { token: visitor.token })).body.history.length, 0);
    assert.equal((await app.request('PUT', `${visitPath}/complete`, auth)).status, 409);

    const startedAt = new Date(started.body.entry.servedAt).getTime();
    assert.ok(startedAt >= new Date(entry.joinedAt).getTime());
    const reportPath = `/reports/queue-activity?serviceId=${service.id}`;
    assert.equal((await app.request('GET', reportPath, auth)).body.metrics.averageServiceMinutes, null);

    assert.equal((await app.request('POST', `${visitPath}/open-completion`, auth)).status, 200);
    const opened = await app.prisma.history.findUnique({ where: { entryId: entry.id } });
    assert.ok(opened.completionOpenedAt.getTime() >= startedAt);
    assert.equal((await app.request('POST', `${visitPath}/open-completion`, auth)).status, 200);
    assert.equal((await app.request('PUT', `${visitPath}/complete`, { ...auth, body: { outcome: 'referred' } })).status, 200);

    const finished = await app.prisma.history.findUnique({ where: { entryId: entry.id } });
    assert.equal(finished.completionPending, false);
    assert.equal(finished.outcome, 'referred');
    assert.deepEqual(finished.completionOpenedAt, opened.completionOpenedAt);
    const { metrics } = (await app.request('GET', reportPath, auth)).body;
    assert.equal(metrics.averageWaitMinutes, (startedAt - new Date(entry.joinedAt).getTime()) / 60000);
    assert.equal(metrics.averageServiceMinutes, (opened.completionOpenedAt.getTime() - startedAt) / 60000);
  });
});

describe('history query filters', () => {
  test('outcome filters select served visits and match legacy completed outcomes', () => {
    assert.equal(historyQuery({ outcome: 'referred', status: 'LEFT' }).where.status, 'SERVED');
    assert.equal(historyQuery({ outcome: 'referred' }).where.outcome, 'referred');
    assert.deepEqual(historyQuery({ outcome: 'completed' }).where.OR, [{ outcome: 'completed' }, { outcome: null }]);
    assert.ok(historyQuery({ outcome: ['completed', 'referred'] }).error);
  });
  test('history queries default to a bounded page of finished visits', () => {
    const result = historyQuery({});
    assert.equal(result.pageSize, 15);
    assert.equal(result.skip, 0);
    assert.deepEqual(result.where.status.in, ['SERVED', 'LEFT', 'NO_SHOW']);
  });
  test('history queries combine service, status, dates, search and pagination', () => {
    const result = historyQuery({ page: '2', serviceId: '3', status: 'SERVED', from: '2026-10-23T05:00:00Z', to: '2026-10-24T05:00:00Z', search: ' AA-002 ' });
    assert.equal(result.skip, 15);
    assert.equal(result.where.entry.queue.serviceId, 3);
    assert.equal(result.where.status, 'SERVED');
    assert.equal(result.where.entry.OR[0].ticketId.contains, 'AA-002');
    assert.equal(result.where.entry.OR[1].user.profile.fullName.contains, 'AA-002');
    assert.equal(result.where.completedAt.lt.toISOString(), '2026-10-24T05:00:00.000Z');
  });
  test('history queries reject invalid pagination, filters and date ranges', () => {
    for (const query of [{ page: '0' }, { page: '1.5' }, { pageSize: '1000' }, { serviceId: '-1' }, { status: 'WAITING' }, { from: 'invalid' }, { from: '2026-10-24', to: '2026-10-23' }, { search: 'x'.repeat(101) }]) assert.ok(historyQuery(query).error);
  });
});
