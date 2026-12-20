import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { prisma } from '../lib/prisma.js';

export type CheckStatus = 'PASS' | 'WARNING' | 'FAIL' | 'NOT_TESTED';

export interface DiagnosticCheckItem {
  id: string;
  category: 'DATABASE' | 'BACKEND' | 'STORAGE' | 'BACKUP' | 'SECURITY' | 'MODULES';
  name: string;
  status: CheckStatus;
  durationMs: number;
  message: string;
  details?: Record<string, unknown>;
}

const SENSITIVE_PATTERNS = [
  /password\s*[:=]\s*['"]?[^'"\s]+/gi,
  /token\s*[:=]\s*['"]?[^'"\s]+/gi,
  /secret\s*[:=]\s*['"]?[^'"\s]+/gi,
  /bearer\s+[a-zA-Z0-9\-._~+/]+=*/gi,
  /\b\d{9}[vVxX]\b/g,
  /\b\d{12}\b/g,
];

export function sanitizeDiagnosticText(input: string): string {
  let out = input || '';
  for (const re of SENSITIVE_PATTERNS) {
    out = out.replace(re, '[REDACTED]');
  }
  return out.slice(0, 2000);
}

export async function recordSystemError(params: {
  title: string;
  description: string;
  module: string;
  category?: string;
  severity?: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
  diagnosticInfo?: Record<string, unknown>;
}) {
  try {
    const cleanTitle = sanitizeDiagnosticText(params.title).slice(0, 200);
    const cleanDesc = sanitizeDiagnosticText(params.description);
    const category = params.category || 'RUNTIME';
    const severity = params.severity || 'MEDIUM';
    const fingerprint = crypto
      .createHash('sha256')
      .update(`${params.module}|${category}|${cleanTitle}`)
      .digest('hex')
      .slice(0, 32);

    const existing = await prisma.systemErrorLog.findUnique({ where: { fingerprint } });
    if (existing) {
      return await prisma.systemErrorLog.update({
        where: { id: existing.id },
        data: {
          frequency: { increment: 1 },
          lastDetectedAt: new Date(),
          description: cleanDesc,
          status: existing.status === 'RESOLVED' ? 'OPEN' : existing.status,
          diagnosticJson: params.diagnosticInfo
            ? sanitizeDiagnosticText(JSON.stringify(params.diagnosticInfo))
            : existing.diagnosticJson,
        },
      });
    }

    return await prisma.systemErrorLog.create({
      data: {
        fingerprint,
        title: cleanTitle,
        description: cleanDesc,
        module: params.module,
        category,
        severity,
        status: 'NEW',
        frequency: 1,
        diagnosticJson: params.diagnosticInfo
          ? sanitizeDiagnosticText(JSON.stringify(params.diagnosticInfo))
          : null,
      },
    });
  } catch {
    // Never let error logging crash the application
    return null;
  }
}

export async function getOrInitMonitoringSettings() {
  let settings = await prisma.systemMonitoringSetting.findUnique({ where: { id: 'default' } });
  const now = new Date();
  if (!settings) {
    settings = await prisma.systemMonitoringSetting.create({
      data: {
        id: 'default',
        basicCheckHours: 24,
        comprehensiveCheckDays: 7,
        maintenanceReviewDays: 30,
        nextBasicCheckAt: new Date(now.getTime() + 24 * 3600 * 1000),
        nextComprehensiveCheckAt: new Date(now.getTime() + 7 * 24 * 3600 * 1000),
        nextMaintenanceReviewAt: new Date(now.getTime() + 30 * 24 * 3600 * 1000),
      },
    });
  }
  return settings;
}

export async function getBackupStatusSummary(maxAgeHours = 24) {
  const backupDirs = [
    path.resolve(process.cwd(), 'backups'),
    path.resolve(process.cwd(), 'prisma', 'backups'),
  ];
  let files: Array<{ name: string; path: string; sizeBytes: number; mtimeMs: number }> = [];

  for (const dir of backupDirs) {
    if (fs.existsSync(dir)) {
      for (const entry of fs.readdirSync(dir)) {
        const full = path.join(dir, entry);
        try {
          const stat = fs.statSync(full);
          if (stat.isFile()) {
            files.push({ name: entry, path: full, sizeBytes: stat.size, mtimeMs: stat.mtimeMs });
          }
        } catch {
          // ignore
        }
      }
    }
  }

  files.sort((a, b) => b.mtimeMs - a.mtimeMs);
  const latest = files[0] || null;
  const ageHours = latest ? Math.round((Date.now() - latest.mtimeMs) / (1000 * 3600) * 10) / 10 : null;
  const isOverdue = ageHours === null || ageHours > maxAgeHours;

  return {
    backupCount: files.length,
    latestBackup: latest
      ? {
          name: latest.name,
          sizeBytes: latest.sizeBytes,
          createdAt: new Date(latest.mtimeMs).toISOString(),
          ageHours,
        }
      : null,
    isOverdue,
    maxAgeHours,
  };
}

let isRunningCheck = false;

export async function runSystemDiagnostics(
  checkType: 'BASIC_24H' | 'COMPREHENSIVE_7D' | 'MAINTENANCE_30D' | 'MANUAL_FULL' = 'MANUAL_FULL',
  triggeredBy = 'SYSTEM'
) {
  if (isRunningCheck) {
    throw new Error('A diagnostic check is already in progress');
  }
  isRunningCheck = true;
  const started = Date.now();
  const results: DiagnosticCheckItem[] = [];

  try {
    const settings = await getOrInitMonitoringSettings();

    // 1. Database Connectivity & Latency
    {
      const t0 = Date.now();
      try {
        await prisma.$queryRaw`SELECT 1`;
        const ms = Date.now() - t0;
        results.push({
          id: 'db_connectivity',
          category: 'DATABASE',
          name: 'Database Connectivity & Response Time',
          status: ms > 500 ? 'WARNING' : 'PASS',
          durationMs: ms,
          message: ms > 500 ? `Database responded slowly (${ms}ms)` : `Database connected (${ms}ms)`,
        });
      } catch (err: any) {
        const ms = Date.now() - t0;
        results.push({
          id: 'db_connectivity',
          category: 'DATABASE',
          name: 'Database Connectivity & Response Time',
          status: 'FAIL',
          durationMs: ms,
          message: sanitizeDiagnosticText(err?.message || 'Database connection failed'),
        });
      }
    }

    // 2. Core Data & Modules Integrity (non-destructive counts)
    {
      const t0 = Date.now();
      try {
        const [members, gnDivs, pollingDivs, users, computers] = await Promise.all([
          prisma.member.count(),
          prisma.gnDivision.count(),
          prisma.pollingStation.count(),
          prisma.user.count(),
          prisma.registeredComputer.count(),
        ]);
        const ms = Date.now() - t0;
        results.push({
          id: 'modules_integrity',
          category: 'MODULES',
          name: 'Application Modules & Master Data',
          status: members >= 0 && gnDivs > 0 && pollingDivs > 0 && users > 0 ? 'PASS' : 'WARNING',
          durationMs: ms,
          message: `Members: ${members}, GN Divisions: ${gnDivs}, Polling Divisions: ${pollingDivs}, Users: ${users}, Computers: ${computers}`,
          details: { members, gnDivs, pollingDivs, users, computers },
        });
      } catch (err: any) {
        results.push({
          id: 'modules_integrity',
          category: 'MODULES',
          name: 'Application Modules & Master Data',
          status: 'FAIL',
          durationMs: Date.now() - t0,
          message: sanitizeDiagnosticText(err?.message || 'Failed to query core modules'),
        });
      }
    }

    // 3. File Storage & Uploads
    {
      const t0 = Date.now();
      const uploadsDir = path.resolve(process.cwd(), 'uploads');
      try {
        if (!fs.existsSync(uploadsDir)) {
          fs.mkdirSync(uploadsDir, { recursive: true });
        }
        fs.accessSync(uploadsDir, fs.constants.R_OK | fs.constants.W_OK);
        const count = fs.readdirSync(uploadsDir).length;
        results.push({
          id: 'file_storage',
          category: 'STORAGE',
          name: 'File Storage & Upload Directory',
          status: 'PASS',
          durationMs: Date.now() - t0,
          message: `Uploads directory accessible (${count} entries)`,
        });
      } catch (err: any) {
        results.push({
          id: 'file_storage',
          category: 'STORAGE',
          name: 'File Storage & Upload Directory',
          status: 'FAIL',
          durationMs: Date.now() - t0,
          message: sanitizeDiagnosticText(err?.message || 'Uploads directory not accessible'),
        });
      }
    }

    // 4. Backup Availability
    {
      const t0 = Date.now();
      try {
        const backup = await getBackupStatusSummary(settings.backupMaxAgeHours);
        results.push({
          id: 'backup_status',
          category: 'BACKUP',
          name: 'Database & File Backup Availability',
          status: backup.latestBackup ? (backup.isOverdue ? 'WARNING' : 'PASS') : 'WARNING',
          durationMs: Date.now() - t0,
          message: backup.latestBackup
            ? `Latest backup: ${backup.latestBackup.name} (${backup.latestBackup.ageHours}h ago)`
            : 'No backup files found in backups/ directory',
          details: backup,
        });
      } catch (err: any) {
        results.push({
          id: 'backup_status',
          category: 'BACKUP',
          name: 'Database & File Backup Availability',
          status: 'FAIL',
          durationMs: Date.now() - t0,
          message: sanitizeDiagnosticText(err?.message || 'Backup check failed'),
        });
      }
    }

    // 5. Security & Unresolved Critical Errors
    {
      const t0 = Date.now();
      try {
        const [criticalErrors, highErrors, blockedDevices] = await Promise.all([
          prisma.systemErrorLog.count({ where: { severity: 'CRITICAL', status: { in: ['NEW', 'OPEN', 'IN_PROGRESS'] } } }),
          prisma.systemErrorLog.count({ where: { severity: 'HIGH', status: { in: ['NEW', 'OPEN', 'IN_PROGRESS'] } } }),
          prisma.registeredComputer.count({ where: { status: 'BLOCKED' } }),
        ]);
        const status: CheckStatus = criticalErrors > 0 ? 'FAIL' : highErrors > 0 ? 'WARNING' : 'PASS';
        results.push({
          id: 'security_errors',
          category: 'SECURITY',
          name: 'Security & Unresolved Error Logs',
          status,
          durationMs: Date.now() - t0,
          message: `Critical errors: ${criticalErrors}, High errors: ${highErrors}, Blocked devices: ${blockedDevices}`,
        });
      } catch (err: any) {
        results.push({
          id: 'security_errors',
          category: 'SECURITY',
          name: 'Security & Unresolved Error Logs',
          status: 'FAIL',
          durationMs: Date.now() - t0,
          message: sanitizeDiagnosticText(err?.message || 'Security check failed'),
        });
      }
    }

    const passedCount = results.filter((r) => r.status === 'PASS').length;
    const warningCount = results.filter((r) => r.status === 'WARNING').length;
    const failedCount = results.filter((r) => r.status === 'FAIL').length;
    const overallStatus = failedCount > 0 ? 'CRITICAL' : warningCount > 0 ? 'WARNING' : 'HEALTHY';
    const durationMs = Date.now() - started;

    const checkRecord = await prisma.systemHealthCheck.create({
      data: {
        checkType,
        overallStatus,
        durationMs,
        passedCount,
        warningCount,
        failedCount,
        resultsJson: JSON.stringify(results),
        triggeredBy,
      },
    });

    await prisma.diagnosticReport.create({
      data: {
        title: `${checkType} Diagnostic Report`,
        reportType: checkType,
        overallStatus,
        summaryJson: JSON.stringify({ passedCount, warningCount, failedCount, durationMs, results }),
        createdBy: triggeredBy,
      },
    });

    return { check: checkRecord, results };
  } finally {
    isRunningCheck = false;
  }
}

let schedulerStarted = false;

export function startHealthScheduler() {
  if (schedulerStarted) return;
  schedulerStarted = true;

  const tick = async () => {
    try {
      const now = new Date();
      // Mark overdue reminders
      await prisma.maintenanceReminder.updateMany({
        where: { status: 'UPCOMING', dueDate: { lt: now } },
        data: { status: 'OVERDUE' },
      });

      const settings = await getOrInitMonitoringSettings();
      if (settings.nextBasicCheckAt && settings.nextBasicCheckAt <= now) {
        await runSystemDiagnostics('BASIC_24H', 'SCHEDULER');
        await prisma.systemMonitoringSetting.update({
          where: { id: 'default' },
          data: { nextBasicCheckAt: new Date(now.getTime() + settings.basicCheckHours * 3600 * 1000) },
        });
      }
      if (settings.nextComprehensiveCheckAt && settings.nextComprehensiveCheckAt <= now) {
        await runSystemDiagnostics('COMPREHENSIVE_7D', 'SCHEDULER');
        await prisma.systemMonitoringSetting.update({
          where: { id: 'default' },
          data: {
            nextComprehensiveCheckAt: new Date(now.getTime() + settings.comprehensiveCheckDays * 24 * 3600 * 1000),
          },
        });
      }
      if (settings.nextMaintenanceReviewAt && settings.nextMaintenanceReviewAt <= now) {
        await runSystemDiagnostics('MAINTENANCE_30D', 'SCHEDULER');
        await prisma.systemMonitoringSetting.update({
          where: { id: 'default' },
          data: {
            nextMaintenanceReviewAt: new Date(now.getTime() + settings.maintenanceReviewDays * 24 * 3600 * 1000),
          },
        });
      }
    } catch (err: any) {
      await recordSystemError({
        title: 'Health Scheduler Tick Failed',
        description: err?.message || 'Unknown scheduler error',
        module: 'HealthScheduler',
        category: 'BACKEND',
        severity: 'MEDIUM',
      });
    }
  };

  setInterval(tick, 5 * 60 * 1000);
}
