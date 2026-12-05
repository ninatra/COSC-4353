import { Router } from 'express';
import { validateService, parseServiceId } from '../validation/service.js';
import { prisma } from '../db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { bestVisitTime, visitHistoryDays } from '../logic/visitRecommendations.js';

import { serviceView, serviceFilter } from '../logic/entries.js';

const router = Router();
router.use(requireAuth);

// Both roles can view the catalog, including closed services and their details.
router.get('/', async (req, res) => {
  const services = await prisma.service.findMany({
    orderBy: { id: 'asc' }, include: { queue: true },
  });
  res.json({ services: services.map(serviceView) });
});

router.get('/:id/best-time', async (req, res) => {
  const id = parseServiceId(req.params.id);
  if (id === null) return res.status(400).json({ error: 'Service ID must be a positive integer' });
  const service = await prisma.service.findUnique({
    where: { id }, select: { hours: true, queue: { select: { id: true, status: true } } },
  });
  if (!service) return res.status(404).json({ error: 'Service not found' });
  if (service.queue?.status !== 'OPEN') return res.json({ recommendation: null });

  const now = new Date();
  const since = new Date(now.getTime() - visitHistoryDays * 86400000);
  const visits = await prisma.history.findMany({
    where: {
      status: 'SERVED', completionPending: false, servedAt: { not: null }, completedAt: { lte: now },
      entry: { queueId: service.queue.id, joinedAt: { gte: since, lte: now } },
    },
    select: { servedAt: true, completedAt: true, entry: { select: { joinedAt: true } } },
  });
  res.json({ recommendation: bestVisitTime(visits, service.hours) });
});

router.post('/', requireRole('ADMIN'), async (req, res) => {
  const { data, error } = validateService(req.body);
  if (error) return res.status(400).json({ error });
  const { isOpen = true, ...fields } = data;
  const service = await prisma.service.create({ data: { ...fields, queue: { create: { status: isOpen ? 'OPEN' : 'CLOSED' } } }, include: { queue: true } });
  res.status(201).json({ service: serviceView(service) });
});

// Accept any subset of the supported fields, including opening/closing a service.
router.put('/:id', requireRole('ADMIN'), async (req, res) => {
  const id = parseServiceId(req.params.id);
  if (id === null) {
    return res.status(400).json({ error: 'Service ID must be a positive integer' });
  }
  const { data, error } = validateService(req.body, true);
  if (error) return res.status(400).json({ error });
  try {
    const { isOpen, ...fields } = data;
    if (isOpen !== undefined) {
      const status = isOpen ? 'OPEN' : 'CLOSED';
      fields.queue = { upsert: { create: { status }, update: { status } } };
    }
    const service = await prisma.service.update({ where: { id }, data: fields, include: { queue: true } });
    res.json({ service: serviceView(service) });
  } catch (err) {
    if (err.code === 'P2025') {
      return res.status(404).json({ error: 'Service not found' });
    }
    throw err;
  }
});

router.delete('/:id', requireRole('ADMIN'), async (req, res) => {
  const id = parseServiceId(req.params.id);
  if (id === null) return res.status(400).json({ error: 'Service ID must be a positive integer' });
  try {
    // Preserve visits and queue history rather than cascading their deletion.
    await prisma.$transaction(async (db) => {
      const entries = await db.queueEntry.count({ where: serviceFilter(id) });
      if (entries) throw Object.assign(new Error('This service has queue history. Close it instead of deleting it.'), { status: 409 });
      await db.service.delete({ where: { id } });
    });
    res.json({ message: 'Service deleted' });
  } catch (err) {
    if (err.status === 409) return res.status(409).json({ error: err.message });
    if (err.code === 'P2025') return res.status(404).json({ error: 'Service not found' });
    throw err;
  }
});

export default router;
