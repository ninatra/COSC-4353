import cors from 'cors';
import express from 'express';
import authRoutes from './routes/auth.js';
import serviceRoutes from './routes/services.js';
import queueRoutes from './routes/queues.js';
import notificationRoutes from './routes/notifications.js';
import historyRoutes from './routes/history.js';
import reportRoutes from './routes/reports.js';
import profileRoutes from './routes/profile.js';

export const app = express();

app.use(cors({ origin: process.env.CLIENT_URL }));
app.use(express.json());

app.get('/api/health', (req, res) => res.json({ status: 'ok' }));
app.use('/api/auth', authRoutes);
app.use('/api/services', serviceRoutes);
app.use('/api/queues', queueRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/history', historyRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/profile', profileRoutes);

app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

// Express 5 forwards errors thrown in async handlers here automatically.
app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Request body must be valid JSON' });
  }
  if (err.code === 'P2002') {
    return res.status(409).json({ error: 'A record with this unique value already exists' });
  }
  if (err.message?.includes('Validation:') || ['P2000', 'P2005', 'P2006', 'P2007', 'P2011', 'P2012'].includes(err.code)) {
    return res.status(400).json({ error: 'A field is missing, has an invalid type, or exceeds its allowed limit' });
  }
  if (err.code === 'P2003') {
    return res.status(400).json({ error: 'A related record does not exist' });
  }
  console.error(err);
  res.status(500).json({ error: 'Something went wrong' });
});
