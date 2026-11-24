import { Router } from 'express';
import { prisma } from '../db.js';
import { historyFilters } from '../logic/history.js';
import { queueActivityReport } from '../logic/reports.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth, requireRole('ADMIN'));

router.get('/visits', async (req, res) => {
  const { serviceId, from, to } = req.query;
  const { where, error } = historyFilters({ serviceId, from, to });
  if (error) return res.status(400).json({ error });

  const groups = await prisma.history.groupBy({
    by: ['status', 'outcome'],
    where,
    _count: { _all: true },
  });

  const statuses = { SERVED: 0, LEFT: 0, NO_SHOW: 0 };
  const outcomes = { completed: 0, referred: 0, unresolved: 0, 'follow-up': 0 };
  let total = 0;
  for (const { status, outcome, _count } of groups) {
    statuses[status] += _count._all;
    total += _count._all;
    if (status === 'SERVED') outcomes[outcome ?? 'completed'] += _count._all;
  }
  res.json({ total, statuses, outcomes });
});

router.get('/queue-activity', async (req, res) => {
  const { serviceId, from, to } = req.query;
  const { where, error } = historyFilters({ serviceId, from, to });
  if (error) return res.status(400).json({ error });

  const [services, entries] = await prisma.$transaction([
    prisma.service.findMany({
      where: { id: where.entry?.queue.serviceId },
      select: {
        id: true, name: true, category: true, description: true, location: true, hours: true,
        contact: true, instructions: true, expectedDuration: true, priority: true, maxCapacity: true,
        queue: { select: { status: true } },
      },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    }),
    prisma.queueEntry.findMany({
      where: {
        ...where.entry,
        joinedAt: where.completedAt,
        OR: [{ status: 'WAITING' }, { history: { status: where.status } }],
      },
      select: {
        id: true, ticketId: true, joinedAt: true, status: true,
        history: { select: { status: true, servedAt: true, completedAt: true, completionOpenedAt: true, completionPending: true, outcome: true } },
        queue: { select: { serviceId: true, service: { select: { name: true } } } },
        user: { select: { id: true, email: true, profile: { select: { fullName: true } } } },
      },
      orderBy: [{ joinedAt: 'desc' }, { id: 'desc' }],
    }),
  ]);
  res.set('Cache-Control', 'no-store').json(queueActivityReport(services, entries));
});

export default router;
