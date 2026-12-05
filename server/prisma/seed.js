// Creates demo accounts and services so the team has data to work with.
// Safe to run more than once.
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';
import { formatTicketId, orderQueue, positionInQueue } from '../src/logic/queue.js';
import { almostReadyNotifications, joinNotifications } from '../src/logic/notifications.js';

import { serviceFilter, finishEntry } from '../src/logic/entries.js';

const prisma = new PrismaClient();

async function createVisit(db, { serviceId, priority, servedAt, completionOpenedAt, completedAt, outcome, problem, notes, status = 'WAITING', ...data }) {
  const queue = await db.queue.findUniqueOrThrow({ where: { serviceId } });
  const waiting = status === 'WAITING';
  const position = waiting ? await db.queueEntry.count({ where: { queueId: queue.id, status: 'WAITING' } }) + 1 : null;
  return db.queueEntry.create({ data: {
    ...data, queueId: queue.id, position, status: waiting ? 'WAITING' : status === 'SERVED' ? 'SERVED' : 'CANCELED',
    ...(!waiting ? { history: { create: { status, servedAt, completionOpenedAt, completedAt, outcome, problem, notes } } } : {}),
  } });
}

async function resetEntries(db, where) {
  for (const entry of await db.queueEntry.findMany({ where })) await finishEntry(db, entry, 'LEFT');
}

// Creates or updates a login (UserCredentials) together with its UserProfile.
function upsertAccount(db, { email, name, passwordHash, role = 'USER' }) {
  const profile = { upsert: { create: { fullName: name }, update: { fullName: name } } };
  return db.userCredentials.upsert({
    where: { email },
    update: { profile },
    create: { email, passwordHash, role, emailVerified: true, profile: { create: { fullName: name } } },
  });
}

async function seedVisitPlanningHistory(service, passwordHash) {
  const lastTuesday = new Date();
  const daysBack = (lastTuesday.getUTCDay() + 5) % 7 || 7;
  lastTuesday.setUTCDate(lastTuesday.getUTCDate() - daysBack);
  lastTuesday.setUTCHours(20, 15, 0, 0);

  // Repeat the quiet window across several weeks so a new demo has enough samples.
  const waits = [7, 9, 12, 8, 11, 10];
  for (const [week, wait] of waits.entries()) {
    const joinedAt = new Date(lastTuesday.getTime() - week * 7 * 86400000);
    const servedAt = new Date(joinedAt.getTime() + wait * 60000);
    const completionOpenedAt = new Date(servedAt.getTime() + (8 + week % 2) * 60000);
    const completedAt = new Date(completionOpenedAt.getTime() + 60000);
    await prisma.$transaction(async db => {
      const visitor = await upsertAccount(db, {
        email: `demo-planner-${week + 1}@queuesmart.dev`, name: `Demo Planner Visitor ${week + 1}`, passwordHash,
      });
      const existing = await db.queueEntry.findFirst({
        where: { userId: visitor.id, ...serviceFilter(service.id), history: { is: { status: 'SERVED', problem: 'Demo visit planning' } } },
        select: { id: true },
      });
      if (existing) {
        await db.queueEntry.update({ where: { id: existing.id }, data: { joinedAt } });
        await db.history.update({ where: { entryId: existing.id }, data: { servedAt, completionOpenedAt, completedAt } });
      } else {
        const entry = await createVisit(db, {
          userId: visitor.id, serviceId: service.id, status: 'SERVED', joinedAt, servedAt, completionOpenedAt, completedAt,
          outcome: 'completed', problem: 'Demo visit planning',
        });
        await db.queueEntry.update({ where: { id: entry.id }, data: { ticketId: formatTicketId(service.name, entry.id) } });
      }
    });
  }
}

async function main() {
  const passwordHash = await bcrypt.hash('password123', 10);

  await upsertAccount(prisma, { email: 'admin@queuesmart.dev', name: 'Demo Admin', passwordHash, role: 'ADMIN' });
  await upsertAccount(prisma, { email: 'user@queuesmart.dev', name: 'Hao Pham', passwordHash });

  if ((await prisma.service.count()) === 0) {
    await prisma.service.createMany({
      data: [
        { name: 'Academic Advising', description: 'Course planning and degree questions', expectedDuration: 15, priority: 'MEDIUM' },
        { name: 'Financial Aid', description: 'Scholarships, loans and FAFSA help', expectedDuration: 20, priority: 'HIGH' },
        { name: 'IT Help Desk', description: 'Account, Wi-Fi and device support', expectedDuration: 10, priority: 'LOW' },
      ],
    });
  }

  if (!(await prisma.service.findFirst({ where: { name: 'Student Services' } }))) {
    await prisma.service.create({
      data: {
        name: 'Student Services',
        description: 'ID cards, enrollment verification, and records requests.',
        expectedDuration: 10,
        priority: 'LOW',
        category: 'Student support',
        location: 'Allen Center, Room 104',
        contact: 'studentservices@university.edu',
        hours: 'Mon-Fri, 8:30 AM-4:30 PM',
        instructions: 'Bring a photo ID and any forms needed for your request.',
      },
    });
  }

  // Fill missing metadata on the original demo services without replacing edited text.
  const details = {
    'Academic Advising': { category: 'Academic', location: 'Lovett Hall, Suite 210', contact: 'advising@university.edu', hours: 'Mon-Thu, 9:00 AM-4:00 PM', instructions: 'Have your degree plan and questions ready before visiting.' },
    'Financial Aid': { category: 'Financial', location: 'Allen Center, Financial Aid Office', contact: 'financialaid@university.edu', hours: 'Mon-Fri, 9:00 AM-4:00 PM', instructions: 'Bring your university ID and relevant financial aid documents.' },
    'IT Help Desk': { category: 'Technology', location: 'Fondren Library, Room 112', contact: 'it@university.edu', hours: 'Mon-Fri, 8:00 AM-5:00 PM', instructions: 'Bring your device and university ID if you need account or hardware help.' },
  };
  for (const service of await prisma.service.findMany()) {
    const defaults = details[service.name];
    if (!defaults) continue;
    const data = {};
    for (const field of ['location', 'contact', 'hours', 'instructions']) {
      if (!service[field]) data[field] = defaults[field];
    }
    if (service.category === 'Other' && !service.location && !service.contact && !service.hours) {
      data.category = defaults.category;
    }
    if (Object.keys(data).length) await prisma.service.update({ where: { id: service.id }, data });
  }

  for (const service of await prisma.service.findMany()) {
    await prisma.queue.upsert({ where: { serviceId: service.id }, create: { serviceId: service.id }, update: {} });
  }

  const queuePlans = {
    'Academic Advising': ['Maya Chen', 'Jordan Lee', 'Sofia Garcia', 'Grace Park', 'Hao Pham'],
    'Financial Aid': ['Liam Patel', 'Emma Wilson', 'Noah Davis', 'Daniel Rivera'],
    'IT Help Desk': ['Olivia Nguyen', 'Ethan Brown', 'Ava Martinez'],
  };
  const resetQueues = process.argv.includes('--reset-queues');
  const adminIds = (await prisma.userCredentials.findMany({ where: { role: 'ADMIN' }, select: { id: true } })).map((u) => u.id);
  let added = 0;
  for (const [serviceName, names] of Object.entries(queuePlans)) {
    const service = await prisma.service.findFirst({ where: { name: serviceName }, orderBy: { id: 'asc' } });
    if (!service) continue;
    await prisma.$transaction(async (db) => {
      const previous = orderQueue(await db.queueEntry.findMany({ where: { ...serviceFilter(service.id), status: 'WAITING' } }));
      if (resetQueues) {
        // Explicit demo reset preserves past visits while replacing these queues.
        await resetEntries(db, { ...serviceFilter(service.id), status: 'WAITING' });
      }
      for (const [slot, name] of names.entries()) {
        const email = name === 'Hao Pham' ? 'user@queuesmart.dev' : `demo-visitor-${service.id}-${slot + 1}@queuesmart.dev`;
        const visitor = await upsertAccount(db, { email, name, passwordHash });
        if (resetQueues) {
          await resetEntries(db, { userId: visitor.id, status: 'WAITING' });
        } else if (await db.queueEntry.findFirst({ where: { userId: visitor.id } })) continue;
        const waiting = await db.queueEntry.count({ where: { ...serviceFilter(service.id), status: { in: ['WAITING', 'SERVING'] } } });
        if (service.maxCapacity !== null && waiting >= service.maxCapacity) break;
        const joinedAt = new Date(Date.now() - (names.length - slot) * 4 * 60000);
        const entry = await createVisit(db, { userId: visitor.id, serviceId: service.id, priority: 'MEDIUM', joinedAt });
        const entries = await db.queueEntry.findMany({ where: { ...serviceFilter(service.id), status: { in: ['WAITING', 'SERVING'] } } });
        const { position } = positionInQueue(entries, entry.id, service.expectedDuration);
        const joined = await db.queueEntry.update({ where: { id: entry.id }, data: { ticketId: formatTicketId(service.name, entry.id), initialPosition: position } });
        await db.notification.createMany({ data: joinNotifications({ entry: joined, service, position, waitingCount: entries.length, userId: visitor.id, adminIds }) });
        added++;
      }
      const ordered = orderQueue(await db.queueEntry.findMany({ where: { ...serviceFilter(service.id), status: { in: ['WAITING', 'SERVING'] } } }));
      const almost = almostReadyNotifications(ordered, previous, service);
      if (almost.length) await db.notification.createMany({ data: almost });
    });
  }

  // A few past visits so the demo user's History screen isn't empty.
  const demoUser = await prisma.userCredentials.findUnique({ where: { email: 'user@queuesmart.dev' } });
  if (!(await prisma.queueEntry.findFirst({ where: { userId: demoUser.id, status: 'SERVED' } }))) {
    const past = [
      ['IT Help Desk', 'SERVED', 6, 9, { outcome: 'completed', problem: 'Wi-Fi login' }],
      ['Financial Aid', 'LEFT', 3, 13, {}],
      ['Academic Advising', 'SERVED', 1, 15, { outcome: 'follow-up', problem: 'Degree plan review' }],
    ];
    for (const [serviceName, status, daysAgo, hour, details] of past) {
      const service = await prisma.service.findFirst({ where: { name: serviceName } });
      if (!service) continue;
      const joinedAt = new Date();
      joinedAt.setDate(joinedAt.getDate() - daysAgo);
      joinedAt.setHours(hour, 0, 0, 0);
      const servedAt = status === 'SERVED' ? new Date(joinedAt.getTime() + 15 * 60000) : null;
      const completionOpenedAt = servedAt ? new Date(servedAt.getTime() + service.expectedDuration * 60000) : null;
      const endedAt = completionOpenedAt
        ? new Date(completionOpenedAt.getTime() + 5 * 60000)
        : new Date(joinedAt.getTime() + 25 * 60000);
      const entry = await createVisit(prisma, {
        userId: demoUser.id, serviceId: service.id, status, joinedAt, completedAt: endedAt,
        servedAt, completionOpenedAt, ...details,
      });
      await prisma.queueEntry.update({ where: { id: entry.id }, data: { ticketId: formatTicketId(service.name, entry.id) } });
    }
  }

  // Stable per-sample accounts keep history seeding repeatable without changing real visits.
  const historySamples = [
    { name: 'Avery Brooks', daysAgo: 0, hour: 10, status: 'SERVED', durationFactor: 0.7, outcome: 'completed', notes: 'Request resolved during the visit.' },
    { name: 'Riley Morgan', daysAgo: 0, hour: 12, status: 'SERVED', durationFactor: 1.25, outcome: 'referred', notes: 'Referred to the specialist office for additional help.' },
    { name: 'Casey Nguyen', daysAgo: 1, hour: 14, status: 'SERVED', durationFactor: 0.8, outcome: 'follow-up', notes: 'Follow-up appointment requested for next week.' },
    { name: 'Taylor Evans', daysAgo: 2, hour: 11, status: 'SERVED', durationFactor: 1.1, outcome: 'unresolved', notes: 'Additional documents needed before the request can be resolved.' },
    { name: 'Jamie Flores', daysAgo: 3, hour: 12, status: 'LEFT', notes: '' },
    { name: 'Sam Reed', daysAgo: 5, hour: 9, status: 'NO_SHOW', notes: 'Visitor was unavailable when called.' },
    { name: 'Alex Carter', daysAgo: 8, hour: 13, status: 'SERVED', durationFactor: 1.25, outcome: 'completed', notes: 'Instructions provided and next steps confirmed.' },
    { name: 'Drew Wilson', daysAgo: 12, hour: 15, status: 'SERVED', durationFactor: 0.8, outcome: 'completed', notes: 'All questions answered.' },
  ];
  const problems = {
    'Academic Advising': 'Course selection and degree requirements',
    'Financial Aid': 'Scholarship eligibility and application documents',
    'IT Help Desk': 'Account access and Wi-Fi connection',
    'Student Services': 'Student ID and enrollment verification',
  };
  const historyVisitors = {
    'Academic Advising': ['Avery Brooks', 'Riley Morgan', 'Casey Nguyen', 'Taylor Evans', 'Jamie Flores', 'Sam Reed', 'Alex Carter', 'Drew Wilson'],
    'Financial Aid': ['Morgan Scott', 'Parker James', 'Quinn Lewis', 'Reese Allen', 'Cameron Hall', 'Skyler Young', 'Blake Adams', 'Emerson Hill'],
    'IT Help Desk': ['Rowan Baker', 'Finley Green', 'Hayden King', 'River Wright', 'Dakota Lopez', 'Sage Turner', 'Elliot Torres', 'Charlie Ross'],
    'Student Services': ['Sydney Ward', 'Payton Cook', 'Kendall Bell', 'Reagan Cruz', 'Harper Wood', 'Logan Price', 'Jules Perry', 'Robin Gray'],
  };
  let historyAdded = 0;
  for (const service of await prisma.service.findMany({ where: { name: { in: Object.keys(problems) } } })) {
    const keepOddSlots = ['Financial Aid', 'Student Services'].includes(service.name);
    for (const [slot, sample] of historySamples.entries()) {
      await prisma.$transaction(async db => {
        const email = `demo-history-${service.id}-${slot + 1}@queuesmart.dev`;
        if (slot % 2 !== (keepOddSlots ? 1 : 0)) {
          // Trim only redundant generated history, preserving real visitors' records.
          const redundant = await db.userCredentials.findUnique({ where: { email } });
          if (redundant) await db.queueEntry.deleteMany({ where: { userId: redundant.id, ...serviceFilter(service.id), history: { isNot: null } } });
          return;
        }
        const name = historyVisitors[service.name][slot];
        const visitor = await upsertAccount(db, { email, name, passwordHash });
        const joinedAt = new Date();
        joinedAt.setDate(joinedAt.getDate() - sample.daysAgo);
        joinedAt.setHours(sample.hour, 0, 0, 0);
        const waitMinutes = 10 + (slot % 3) * 5;
        const servedAt = sample.status === 'SERVED' ? new Date(joinedAt.getTime() + waitMinutes * 60000) : null;
        const completionOpenedAt = servedAt
          ? new Date(servedAt.getTime() + Math.max(1, Math.round(service.expectedDuration * sample.durationFactor)) * 60000)
          : null;
        const completedAt = completionOpenedAt
          ? new Date(completionOpenedAt.getTime() + 5 * 60000)
          : new Date(joinedAt.getTime() + waitMinutes * 60000);
        const problem = sample.status === 'SERVED' ? problems[service.name] : '';
        const notes = sample.status === 'LEFT' ? '' : sample.notes;
        const sampleVisit = await db.queueEntry.findFirst({
          where: {
            userId: visitor.id,
            ...serviceFilter(service.id),
            history: { is: { status: sample.status, outcome: sample.outcome ?? null, problem, notes } },
          },
          select: { id: true },
        });
        if (sampleVisit) {
          await db.queueEntry.update({ where: { id: sampleVisit.id }, data: { joinedAt } });
          await db.history.update({
            where: { entryId: sampleVisit.id },
            data: { servedAt, completionOpenedAt, completedAt },
          });
          return;
        }
        if (await db.queueEntry.findFirst({
          where: { userId: visitor.id, ...serviceFilter(service.id), history: { isNot: null } },
          select: { id: true },
        })) return;
        const entry = await createVisit(db, {
          userId: visitor.id, serviceId: service.id, status: sample.status,
          priority: 'MEDIUM', joinedAt, servedAt, completionOpenedAt, completedAt,
          outcome: sample.outcome ?? null, problem, notes,
        });
        await db.queueEntry.update({ where: { id: entry.id }, data: { ticketId: formatTicketId(service.name, entry.id) } });
        historyAdded++;
      });
    }
  }
  console.log(`Added ${historyAdded} sample history visits across today and previous days.`);

  const itDesk = await prisma.service.findFirst({ where: { name: 'IT Help Desk' }, orderBy: { id: 'asc' } });
  if (itDesk) await seedVisitPlanningHistory(itDesk, passwordHash);

  console.log(`Added ${added} demo visitors.`);
  console.log('Seeded demo data. Log in with admin@queuesmart.dev or user@queuesmart.dev / password123');
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
