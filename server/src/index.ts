import express from 'express';
import cors from 'cors';
import { env } from './config/env';
import { prisma } from './lib/prisma';
import authRoutes from './routes/auth';
import userRoutes from './routes/users';
import customerRoutes from './routes/customers';
import materialRoutes from './routes/materials';
import settingsRoutes from './routes/settings';
import enquiryRoutes from './routes/enquiries';
import dashboardRoutes from './routes/dashboard';
import auditRoutes from './routes/audit';
import notificationRoutes from './routes/notifications';
import gmailRoutes from './routes/gmail';

export function createApp() {
  const app = express();

  app.use(
    cors({
      origin: env.corsOrigin,
      credentials: true,
    })
  );
  app.use(express.json({ limit: '12mb' }));

  app.get('/api/health', async (_req, res) => {
    let dbStatus: 'connected' | 'unreachable' = 'unreachable';
    try {
      await prisma.$queryRaw`SELECT 1`;
      dbStatus = 'connected';
    } catch {
      dbStatus = 'unreachable';
    }
    res.json({
      status: 'ok',
      service: 'nexora-ai-server',
      database: dbStatus,
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/users', userRoutes);
  app.use('/api/customers', customerRoutes);
  app.use('/api/materials', materialRoutes);
  app.use('/api/settings', settingsRoutes);
  app.use('/api/enquiries', enquiryRoutes);
  app.use('/api/dashboard', dashboardRoutes);
  app.use('/api/audit', auditRoutes);
  app.use('/api/notifications', notificationRoutes);
  app.use('/api/gmail', gmailRoutes);

  app.use((_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  return app;
}

if (require.main === module) {
  const app = createApp();
  app.listen(env.port, () => {
    console.log(`NEXORA AI API running on http://localhost:${env.port}`);
  });
}
