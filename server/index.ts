import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import { prisma, initDatabasePragmas } from './lib/prisma.js';
import { ensureMasterDataAndCrudPermissions } from './lib/bootstrap.js';
import { authRouter } from './routes/auth.js';
import { dashboardRouter } from './routes/dashboard.js';
import { membersRouter } from './routes/members.js';
import { aiOcrRouter } from './routes/ai-ocr.js';
import { qrRouter } from './routes/qr.js';
import { officersRouter } from './routes/officers.js';
import { rolesRouter } from './routes/roles.js';
import { smsRouter } from './routes/sms.js';
import { notificationsRouter } from './routes/notifications.js';
import { auditRouter } from './routes/audit.js';
import { recommendationsRouter } from './routes/recommendations.js';
import { reportsRouter } from './routes/reports.js';
import { importExportRouter } from './routes/import-export.js';
import { backupsRouter, createFullBackupZip } from './routes/backups.js';
import { masterDataRouter } from './routes/master-data.js';
import { adminAreasRouter } from './routes/admin-areas.js';
import { devicesRouter } from './routes/devices.js';
import healthRouter from './routes/health.js';
import { startHealthScheduler } from './services/healthMonitor.js';
import { requireAuth, requirePermission, getClientIp } from './middleware/auth.js';
import { writeAuditLog } from './lib/audit.js';

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
    })
  );
  app.use(
    cors({
      origin: true,
      credentials: true,
    })
  );
  app.use(cookieParser());
  app.use(express.json({ limit: '5mb' }));
  app.use(express.urlencoded({ extended: true }));

  // Rate limiting for auth and general API
  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 60,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many authentication requests. Please wait before retrying.' },
  });
  const apiLimiter = rateLimit({
    windowMs: 1 * 60 * 1000,
    max: 2000,
    standardHeaders: true,
    legacyHeaders: false,
  });

  app.use('/api/auth/login', authLimiter);
  app.use('/api', apiLimiter);

  // Ensure upload dirs exist
  for (const sub of ['members', 'officers', 'documents', 'ocr']) {
    fs.mkdirSync(path.resolve(process.cwd(), 'uploads', sub), { recursive: true });
  }
  app.use('/uploads', express.static(path.resolve(process.cwd(), 'uploads')));

  // Health & LAN status
  app.get('/api/health', async (_req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.json({
        status: 'ok',
        database: 'connected',
        lanServer: 'Online',
        timestamp: new Date().toISOString(),
      });
    } catch {
      res.status(500).json({ status: 'error', database: 'disconnected' });
    }
  });

  // API Documentation (OpenAPI 3.0 JSON)
  app.get('/api/docs.json', (_req, res) => {
    res.json({
      openapi: '3.0.3',
      info: {
        title: 'Nikaweriya Cooperative Society ERP API',
        version: '4.2.0',
        description: 'Institutional REST API for Member Management, AI OCR Review, QR Cards, RBAC, SMS Gateway, Notifications, and Tamper-Evident Audit Logs.',
      },
      paths: {
        '/api/health': { get: { summary: 'System & DB health check' } },
        '/api/auth/login': { post: { summary: 'Authenticate officer & issue HTTP-only session cookie' } },
        '/api/auth/logout': { post: { summary: 'Revoke active session' } },
        '/api/auth/me': { get: { summary: 'Get authenticated officer & permissions' } },
        '/api/auth/sessions': { get: { summary: 'List active sessions' } },
        '/api/dashboard': { get: { summary: 'Executive dashboard metrics from live DB' } },
        '/api/members': { get: { summary: 'List/search/filter members' }, post: { summary: 'Create draft or submit member registration' } },
        '/api/members/{id}': { get: { summary: 'Get full member profile' }, patch: { summary: 'Update member information' } },
        '/api/members/{id}/workflow/advance': { post: { summary: 'Advance Officer/GN/Committee/Final approval stage' } },
        '/api/ai-ocr/upload': { post: { summary: 'Upload scanned form for multilingual OCR extraction' } },
        '/api/ai-ocr/{id}/review': { patch: { summary: 'Human verification/correction of extracted fields' } },
        '/api/qr/verify/{token}': { get: { summary: 'Public QR membership validity check (no confidential PII)' } },
        '/api/qr/member/{memberId}/export/pdf': { get: { summary: 'Download printable CR80 QR Membership Card PDF' } },
        '/api/officers': { get: { summary: 'List officers & staff' }, post: { summary: 'Create officer & linked user account' } },
        '/api/roles': { get: { summary: 'List RBAC roles & permission matrix' }, post: { summary: 'Create custom role' } },
        '/api/sms/send': { post: { summary: 'Send Single, Bulk, or Scheduled Sinhala/Tamil/English SMS' } },
        '/api/sms/gateway/test': { post: { summary: 'Test encrypted SMS gateway connection' } },
        '/api/notifications': { get: { summary: 'Get user notifications & preferences' } },
        '/api/audit': { get: { summary: 'Query immutable hash-chained audit logs' } },
        '/api/audit/verify-chain': { get: { summary: 'Verify cryptographic audit log integrity' } },
      },
    });
  });

  // Mount API routes
  app.use('/api/auth', authRouter);
  app.use('/api/dashboard', dashboardRouter);
  app.use('/api/members', membersRouter);
  app.use('/api/ai-ocr', aiOcrRouter);
  app.use('/api/qr', qrRouter);
  app.use('/api/officers', officersRouter);
  app.use('/api/roles', rolesRouter);
  app.use('/api/sms', smsRouter);
  app.use('/api/notifications', notificationsRouter);
  app.use('/api/audit', auditRouter);
  app.use('/api/recommendations', recommendationsRouter);
  app.use('/api/reports', reportsRouter);
  app.use('/api/import', importExportRouter);
  app.use('/api/backups', backupsRouter);
  app.use('/api/master-data', masterDataRouter);
  app.use('/api/admin-areas', adminAreasRouter);
  app.use('/api/devices', devicesRouter);
  app.use('/api/health-monitor', healthRouter);
  startHealthScheduler();

  // Database backup download for Super Admin / System Manage
  app.get('/api/system/backup', requireAuth, requirePermission('system:manage'), async (req, res) => {
    const dbPath = path.resolve(process.cwd(), 'prisma', 'dev.db');
    if (!fs.existsSync(dbPath)) {
      return res.status(404).json({ error: 'Database file not found.' });
    }
    await writeAuditLog({
      actorUserId: req.auth!.userId,
      actorName: req.auth!.displayName,
      actorRole: req.auth!.roleName,
      action: 'SYSTEM_BACKUP',
      module: 'System Settings',
      ipAddress: getClientIp(req),
      description: `Downloaded SQLite database backup snapshot.`,
    });
    res.setHeader('Content-Disposition', `attachment; filename="nikaweriya-coop-backup-${new Date().toISOString().slice(0, 10)}.db"`);
    return res.sendFile(dbPath);
  });

  // 404 for unknown API routes
  app.use('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Serve built frontend in production (or when dist exists)
  const distDir = path.resolve(process.cwd(), 'dist');
  if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  // Global error handler
  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const message = err instanceof Error ? err.message : 'Internal server error';
    console.error('[API Error]', err);
    res.status(400).json({ error: message });
  });

  return app;
}

const port = Number(process.env.PORT || 3000);
if (process.env.NODE_ENV !== 'test') {
  initDatabasePragmas().then(async () => {
    await ensureMasterDataAndCrudPermissions();
    const app = createApp();
    app.listen(port, '0.0.0.0', () => {
      console.log(`Nikaweriya Cooperative ERP Server listening on http://localhost:${port}`);
    });

    // Automatic daily local backup check every hour
    setInterval(async () => {
      try {
        const setting = await prisma.systemSetting.findUnique({ where: { key: 'autoBackupEnabled' } });
        if (setting?.value === 'false') return;
        const todayStart = new Date();
        todayStart.setHours(0, 0, 0, 0);
        const existingToday = await prisma.backupRecord.findFirst({
          where: { backupType: 'AUTO_DAILY', createdAt: { gte: todayStart } },
        });
        if (!existingToday) {
          await createFullBackupZip({
            backupType: 'AUTO_DAILY',
            createdByName: 'System Scheduler',
            includeDocuments: true,
            notes: 'Automatic daily LAN backup',
          });
        }
      } catch (e) {
        console.warn('[AutoBackup Warning]', e);
      }
    }, 60 * 60 * 1000);
  });
}
