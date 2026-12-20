import { Router } from 'express';
import { prisma } from '../lib/prisma.js';
import { requireAuth, requirePermission } from '../middleware/auth.js';
import { computeAuditHash } from '../lib/crypto.js';

export const auditRouter = Router();

// Strictly read-only endpoints — no PUT, PATCH, or DELETE routes exist so audit logs cannot be altered!
auditRouter.get('/', requireAuth, requirePermission('system:view'), async (req, res) => {
  const q = String(req.query.q || '').trim();
  const module = req.query.module ? String(req.query.module) : '';
  const action = req.query.action ? String(req.query.action) : '';
  const page = Math.max(1, Number(req.query.page || 1));
  const limit = Math.min(100, Math.max(1, Number(req.query.limit || 25)));

  const where = {
    ...(q
      ? {
          OR: [
            { actorName: { contains: q } },
            { description: { contains: q } },
            { action: { contains: q } },
            { ipAddress: { contains: q } },
          ],
        }
      : {}),
    ...(module && module !== 'ALL' ? { module } : {}),
    ...(action && action !== 'ALL' ? { action } : {}),
  };

  const [total, items] = await Promise.all([
    prisma.auditLog.count({ where }),
    prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
    }),
  ]);

  return res.json({ items, total, page, totalPages: Math.max(1, Math.ceil(total / limit)) });
});

auditRouter.get('/verify-chain', requireAuth, requirePermission('system:view'), async (_req, res) => {
  const logs = await prisma.auditLog.findMany({ orderBy: { createdAt: 'asc' } });
  let expectedPrev = 'GENESIS_NKW_COOP_2026';
  let tamperedAt: string | null = null;

  for (const log of logs) {
    if (log.prevHash !== expectedPrev) {
      tamperedAt = log.id;
      break;
    }
    const recomputed = computeAuditHash({
      prevHash: log.prevHash,
      actorName: log.actorName,
      action: log.action,
      module: log.module,
      description: log.description,
      createdAtIso: log.createdAt.toISOString(),
    });
    if (recomputed !== log.recordHash) {
      tamperedAt = log.id;
      break;
    }
    expectedPrev = log.recordHash;
  }

  return res.json({
    verified: tamperedAt === null,
    totalRecords: logs.length,
    tamperedRecordId: tamperedAt,
  });
});

auditRouter.get('/export/csv', requireAuth, requirePermission('system:export'), async (_req, res) => {
  const logs = await prisma.auditLog.findMany({ orderBy: { createdAt: 'desc' }, take: 2000 });
  const csvSafe = (v: unknown) => {
    let s = String(v ?? '');
    if (/^[=+\-@]/.test(s)) s = "'" + s;
    return `"${s.replace(/"/g, '""')}"`;
  };
  const lines = [['Timestamp', 'Actor', 'Role', 'Action', 'Module', 'IP Address', 'Description', 'Record Hash'].map(csvSafe).join(',')];
  for (const l of logs) {
    lines.push([l.createdAt.toISOString(), l.actorName, l.actorRole, l.action, l.module, l.ipAddress, l.description, l.recordHash].map(csvSafe).join(','));
  }
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="nikaweriya-audit-logs.csv"');
  return res.send('\uFEFF' + lines.join('\n'));
});
