import { Router, Request, Response } from 'express';
import { prisma } from '../lib/prisma.js';
import { requireAuth, requirePermission } from '../middleware/auth';
import {
  getBackupStatusSummary,
  getOrInitMonitoringSettings,
  recordSystemError,
  runSystemDiagnostics,
} from '../services/healthMonitor';

const router = Router();
router.use(requireAuth);

router.get('/dashboard', requirePermission('system:view'), async (_req: Request, res: Response) => {
  try {
    const settings = await getOrInitMonitoringSettings();
    const [latestCheck, backup, openErrors, criticalErrors, overdueReminders, upcomingReminders] =
      await Promise.all([
        prisma.systemHealthCheck.findFirst({ orderBy: { createdAt: 'desc' } }),
        getBackupStatusSummary(settings.backupMaxAgeHours),
        prisma.systemErrorLog.count({ where: { status: { in: ['NEW', 'OPEN', 'IN_PROGRESS'] } } }),
        prisma.systemErrorLog.count({
          where: { severity: 'CRITICAL', status: { in: ['NEW', 'OPEN', 'IN_PROGRESS'] } },
        }),
        prisma.maintenanceReminder.count({ where: { status: 'OVERDUE' } }),
        prisma.maintenanceReminder.count({ where: { status: 'UPCOMING' } }),
      ]);

    const parsedResults = latestCheck ? JSON.parse(latestCheck.resultsJson || '[]') : [];

    res.json({
      overallStatus: latestCheck?.overallStatus || 'NOT_CHECKED',
      lastCheckAt: latestCheck?.createdAt || null,
      nextScheduledCheckAt: settings.nextBasicCheckAt,
      latestCheck,
      results: parsedResults,
      backup,
      counts: {
        openErrors,
        criticalErrors,
        overdueReminders,
        upcomingReminders,
      },
      settings,
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to load health dashboard' });
  }
});

router.post('/run', requirePermission('system:view'), async (req: Request, res: Response) => {
  try {
    const username = req.auth?.username || 'ADMIN';
    const result = await runSystemDiagnostics('MANUAL_FULL', username);
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to run diagnostics' });
  }
});

router.get('/checks', requirePermission('system:view'), async (_req: Request, res: Response) => {
  try {
    const checks = await prisma.systemHealthCheck.findMany({
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    res.json({ checks });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to load health checks' });
  }
});

router.get('/errors', requirePermission('system:view'), async (req: Request, res: Response) => {
  try {
    const status = req.query.status ? String(req.query.status) : undefined;
    const severity = req.query.severity ? String(req.query.severity) : undefined;
    const where: any = {};
    if (status && status !== 'ALL') where.status = status;
    if (severity && severity !== 'ALL') where.severity = severity;

    const errors = await prisma.systemErrorLog.findMany({
      where,
      orderBy: [{ lastDetectedAt: 'desc' }],
      take: 100,
    });
    res.json({ errors });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to load error logs' });
  }
});

router.patch('/errors/:id', requirePermission('system:manage'), async (req: Request, res: Response) => {
  try {
    const id = String(req.params.id);
    const { status } = req.body;
    const allowed = ['NEW', 'OPEN', 'IN_PROGRESS', 'RESOLVED', 'IGNORED'];
    if (!allowed.includes(status)) {
      res.status(400).json({ error: 'Invalid status' });
      return;
    }
    const updated = await prisma.systemErrorLog.update({
      where: { id },
      data: {
        status,
        resolvedAt: status === 'RESOLVED' ? new Date() : null,
        resolvedBy: status === 'RESOLVED' ? req.auth?.username || 'ADMIN' : null,
      },
    });
    res.json({ errorLog: updated });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to update error status' });
  }
});

router.post('/errors/report', async (req: Request, res: Response) => {
  try {
    const { title, description, module, category, severity, diagnosticInfo } = req.body;
    if (!title || !module) {
      res.status(400).json({ error: 'title and module are required' });
      return;
    }
    const logged = await recordSystemError({
      title: String(title),
      description: String(description || title),
      module: String(module),
      category: category ? String(category) : 'FRONTEND',
      severity: severity || 'MEDIUM',
      diagnosticInfo,
    });
    res.json({ logged });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to record error' });
  }
});

router.get('/reminders', requirePermission('system:view'), async (_req: Request, res: Response) => {
  try {
    const reminders = await prisma.maintenanceReminder.findMany({
      orderBy: [{ dueDate: 'asc' }],
    });
    res.json({ reminders });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to load reminders' });
  }
});

router.post('/reminders', requirePermission('system:manage'), async (req: Request, res: Response) => {
  try {
    const { title, description, dueDate, recurrence, customIntervalDays, assignedTo, priority } = req.body;
    if (!title || !dueDate) {
      res.status(400).json({ error: 'title and dueDate are required' });
      return;
    }
    const parsedDue = new Date(dueDate);
    const status = parsedDue < new Date() ? 'OVERDUE' : 'UPCOMING';
    const reminder = await prisma.maintenanceReminder.create({
      data: {
        title: String(title).trim(),
        description: description ? String(description).trim() : null,
        dueDate: parsedDue,
        recurrence: recurrence || 'MONTHLY',
        customIntervalDays: customIntervalDays ? Number(customIntervalDays) : null,
        assignedTo: assignedTo ? String(assignedTo).trim() : null,
        priority: priority || 'MEDIUM',
        status,
      },
    });
    res.status(201).json({ reminder });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to create reminder' });
  }
});

router.patch('/reminders/:id/complete', requirePermission('system:view'), async (req: Request, res: Response) => {
  try {
    const id = String(req.params.id);
    const existing = await prisma.maintenanceReminder.findUnique({ where: { id } });
    if (!existing) {
      res.status(404).json({ error: 'Reminder not found' });
      return;
    }
    const username = req.auth?.username || 'ADMIN';
    const now = new Date();

    const updated = await prisma.maintenanceReminder.update({
      where: { id },
      data: {
        status: 'COMPLETED',
        completedAt: now,
        completedBy: username,
      },
    });

    await prisma.maintenanceHistory.create({
      data: {
        title: `Completed Reminder: ${existing.title}`,
        category: 'MAINTENANCE',
        description: existing.description || undefined,
        performedBy: username,
        status: 'COMPLETED',
      },
    });

    // Schedule next occurrence if recurring
    if (existing.recurrence !== 'ONCE') {
      const nextDue = new Date(existing.dueDate);
      if (existing.recurrence === 'DAILY') nextDue.setDate(nextDue.getDate() + 1);
      else if (existing.recurrence === 'WEEKLY') nextDue.setDate(nextDue.getDate() + 7);
      else if (existing.recurrence === 'MONTHLY') nextDue.setMonth(nextDue.getMonth() + 1);
      else if (existing.recurrence === 'QUARTERLY') nextDue.setMonth(nextDue.getMonth() + 3);
      else if (existing.recurrence === 'CUSTOM_DAYS' && existing.customIntervalDays) {
        nextDue.setDate(nextDue.getDate() + existing.customIntervalDays);
      }
      if (nextDue > existing.dueDate) {
        await prisma.maintenanceReminder.create({
          data: {
            title: existing.title,
            description: existing.description,
            dueDate: nextDue,
            recurrence: existing.recurrence,
            customIntervalDays: existing.customIntervalDays,
            assignedTo: existing.assignedTo,
            priority: existing.priority,
            status: nextDue < now ? 'OVERDUE' : 'UPCOMING',
          },
        });
      }
    }

    res.json({ reminder: updated });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to complete reminder' });
  }
});

router.delete('/reminders/:id', requirePermission('system:manage'), async (req: Request, res: Response) => {
  try {
    await prisma.maintenanceReminder.delete({ where: { id: String(req.params.id) } });
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to delete reminder' });
  }
});

router.get('/history', requirePermission('system:view'), async (_req: Request, res: Response) => {
  try {
    const history = await prisma.maintenanceHistory.findMany({
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    res.json({ history });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to load maintenance history' });
  }
});

router.post('/history', requirePermission('system:manage'), async (req: Request, res: Response) => {
  try {
    const { title, category, description } = req.body;
    if (!title) {
      res.status(400).json({ error: 'title is required' });
      return;
    }
    const record = await prisma.maintenanceHistory.create({
      data: {
        title: String(title).trim(),
        category: category || 'MAINTENANCE',
        description: description ? String(description).trim() : null,
        performedBy: req.auth?.username || 'ADMIN',
        status: 'COMPLETED',
      },
    });
    res.status(201).json({ record });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to record maintenance activity' });
  }
});

router.get('/reports', requirePermission('system:view'), async (_req: Request, res: Response) => {
  try {
    const reports = await prisma.diagnosticReport.findMany({
      orderBy: { createdAt: 'desc' },
      take: 30,
    });
    res.json({ reports });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to load diagnostic reports' });
  }
});

router.get('/settings', requirePermission('system:view'), async (_req: Request, res: Response) => {
  try {
    const settings = await getOrInitMonitoringSettings();
    res.json({ settings });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to load monitoring settings' });
  }
});

router.put('/settings', requirePermission('system:manage'), async (req: Request, res: Response) => {
  try {
    await getOrInitMonitoringSettings();
    const {
      basicCheckHours,
      comprehensiveCheckDays,
      maintenanceReviewDays,
      enableAutoRecovery,
      backupMaxAgeHours,
      storageWarningPercent,
      supportContactName,
      supportContactEmail,
      supportContactPhone,
    } = req.body;

    const updated = await prisma.systemMonitoringSetting.update({
      where: { id: 'default' },
      data: {
        ...(basicCheckHours !== undefined ? { basicCheckHours: Number(basicCheckHours) } : {}),
        ...(comprehensiveCheckDays !== undefined
          ? { comprehensiveCheckDays: Number(comprehensiveCheckDays) }
          : {}),
        ...(maintenanceReviewDays !== undefined ? { maintenanceReviewDays: Number(maintenanceReviewDays) } : {}),
        ...(enableAutoRecovery !== undefined ? { enableAutoRecovery: Boolean(enableAutoRecovery) } : {}),
        ...(backupMaxAgeHours !== undefined ? { backupMaxAgeHours: Number(backupMaxAgeHours) } : {}),
        ...(storageWarningPercent !== undefined ? { storageWarningPercent: Number(storageWarningPercent) } : {}),
        ...(supportContactName !== undefined ? { supportContactName: supportContactName || null } : {}),
        ...(supportContactEmail !== undefined ? { supportContactEmail: supportContactEmail || null } : {}),
        ...(supportContactPhone !== undefined ? { supportContactPhone: supportContactPhone || null } : {}),
        updatedByUserId: req.auth?.userId || null,
      },
    });
    res.json({ settings: updated });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to update monitoring settings' });
  }
});

export default router;
