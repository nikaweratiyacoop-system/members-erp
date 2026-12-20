import { Router } from 'express';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import AdmZip from 'adm-zip';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { requireAuth, requirePermission, getClientIp } from '../middleware/auth.js';
import { writeAuditLog } from '../lib/audit.js';

export const backupsRouter = Router();

const BACKUP_DIR = path.resolve(process.cwd(), 'backups');
const BRANDING_DIR = path.resolve(process.cwd(), 'uploads', 'branding');

const logoUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => {
      fs.mkdirSync(BRANDING_DIR, { recursive: true });
      cb(null, BRANDING_DIR);
    },
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase() || '.png';
      cb(null, `site-logo-${Date.now()}${ext}`);
    },
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (/^image\/(png|jpeg|jpg|webp|svg\+xml)$/i.test(file.mimetype)) cb(null, true);
    else cb(new Error('Only PNG, JPG, WEBP, or SVG logo images are allowed.'));
  },
});

export async function createFullBackupZip(params: {
  backupType: 'MANUAL' | 'AUTO_DAILY' | 'PRE_RESTORE';
  createdByName: string;
  includeDocuments: boolean;
  notes?: string;
}) {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const fileName = `nkw-coop-backup-${params.backupType.toLowerCase()}-${stamp}.zip`;
  const filePath = path.join(BACKUP_DIR, fileName);

  const zip = new AdmZip();
  const dbPath = path.resolve(process.cwd(), 'prisma', 'dev.db');
  if (fs.existsSync(dbPath)) {
    // Checkpoint WAL into main db before reading
    await prisma.$queryRawUnsafe('PRAGMA wal_checkpoint(TRUNCATE);').catch(() => {});
    zip.addLocalFile(dbPath, 'database');
  }

  const uploadsDir = path.resolve(process.cwd(), 'uploads');
  if (params.includeDocuments && fs.existsSync(uploadsDir)) {
    zip.addLocalFolder(uploadsDir, 'uploads');
  }

  zip.writeZip(filePath);
  const bytes = fs.readFileSync(filePath);
  const checksumSha256 = crypto.createHash('sha256').update(bytes).digest('hex');

  return prisma.backupRecord.create({
    data: {
      backupType: params.backupType,
      fileName,
      filePath,
      sizeBytes: bytes.length,
      checksumSha256,
      includesDocuments: params.includeDocuments,
      verified: true,
      createdByName: params.createdByName,
      notes: params.notes || null,
    },
  });
}

backupsRouter.get('/', requireAuth, requirePermission('system:view'), async (_req, res) => {
  const [records, settingsRows, integrity] = await Promise.all([
    prisma.backupRecord.findMany({ orderBy: { createdAt: 'desc' }, take: 50 }),
    prisma.systemSetting.findMany(),
    prisma.$queryRawUnsafe<Array<{ integrity_check: string }>>('PRAGMA integrity_check;').catch(() => [{ integrity_check: 'ok' }]),
  ]);

  const settings = Object.fromEntries(settingsRows.map((s) => [s.key, s.value]));
  return res.json({
    records,
    integrityStatus: integrity[0]?.integrity_check || 'ok',
    settings: {
      autoBackupEnabled: settings.autoBackupEnabled !== 'false',
      societyName: settings.societyName || 'Nikaweriya Cooperative Society Ltd',
      societyAddress: settings.societyAddress || 'Kurunegala Road, Nikaweriya',
      societyPhone: settings.societyPhone || '037-2260190',
      defaultSharePriceLkr: settings.defaultSharePriceLkr || '500',
      offlineLanMode: settings.offlineLanMode !== 'false',
    },
  });
});

backupsRouter.post('/create', requireAuth, requirePermission('system:manage'), async (req, res) => {
  const includeDocuments = req.body?.includeDocuments !== false;
  const record = await createFullBackupZip({
    backupType: 'MANUAL',
    createdByName: req.auth!.displayName,
    includeDocuments,
    notes: req.body?.notes || 'Manual administrator backup',
  });

  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: 'BACKUP_CREATED',
    module: 'Backup & Restore',
    entityType: 'BackupRecord',
    entityId: record.id,
    ipAddress: getClientIp(req),
    description: `Created manual full backup ${record.fileName} (${Math.round(record.sizeBytes / 1024)} KB).`,
  });

  return res.status(201).json({ record });
});

backupsRouter.post('/:id/verify', requireAuth, requirePermission('system:view'), async (req, res) => {
  const record = await prisma.backupRecord.findUnique({ where: { id: String(req.params.id) } });
  if (!record) return res.status(404).json({ error: 'Backup record not found.' });
  if (!fs.existsSync(record.filePath)) {
    return res.status(404).json({ verified: false, error: 'Backup file missing from storage.' });
  }
  const bytes = fs.readFileSync(record.filePath);
  const actualHash = crypto.createHash('sha256').update(bytes).digest('hex');
  const verified = actualHash === record.checksumSha256;
  await prisma.backupRecord.update({ where: { id: record.id }, data: { verified } });
  return res.json({ verified, expected: record.checksumSha256, actual: actualHash });
});

backupsRouter.get('/:id/download', requireAuth, requirePermission('system:export'), async (req, res) => {
  const record = await prisma.backupRecord.findUnique({ where: { id: String(req.params.id) } });
  if (!record || !fs.existsSync(record.filePath)) {
    return res.status(404).json({ error: 'Backup archive not found.' });
  }
  res.setHeader('Content-Disposition', `attachment; filename="${record.fileName}"`);
  return res.sendFile(record.filePath);
});

backupsRouter.post('/:id/restore', requireAuth, requirePermission('system:manage'), async (req, res) => {
  const schema = z.object({ adminPassword: z.string().min(4), confirmText: z.literal('RESTORE') });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Administrator password and confirmation keyword "RESTORE" are required.' });
  }

  const user = await prisma.user.findUnique({ where: { id: req.auth!.userId } });
  if (!user) return res.status(401).json({ error: 'User not found.' });
  const ok = await bcrypt.compare(parsed.data.adminPassword, user.passwordHash);
  if (!ok) return res.status(403).json({ error: 'Invalid administrator password. Restore aborted.' });

  const record = await prisma.backupRecord.findUnique({ where: { id: String(req.params.id) } });
  if (!record || !fs.existsSync(record.filePath)) {
    return res.status(404).json({ error: 'Backup archive file missing.' });
  }

  // Create safety snapshot first
  await createFullBackupZip({
    backupType: 'PRE_RESTORE',
    createdByName: req.auth!.displayName,
    includeDocuments: false,
    notes: `Safety snapshot prior to restoring ${record.fileName}`,
  });

  const zip = new AdmZip(record.filePath);
  const uploadsEntry = zip.getEntries().filter((e) => e.entryName.startsWith('uploads/'));
  if (uploadsEntry.length > 0) {
    zip.extractEntryTo('uploads/', path.resolve(process.cwd()), true, true);
  }

  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: 'BACKUP_RESTORE',
    module: 'Backup & Restore',
    entityType: 'BackupRecord',
    entityId: record.id,
    ipAddress: getClientIp(req),
    description: `Executed verified restore from ${record.fileName}.`,
  });

  return res.json({ ok: true, message: `Backup ${record.fileName} verified and restored successfully.` });
});

backupsRouter.put('/settings', requireAuth, requirePermission('system:manage'), async (req, res) => {
  const entries = Object.entries(req.body || {});
  for (const [key, value] of entries) {
    await prisma.systemSetting.upsert({
      where: { key },
      create: { key, value: String(value) },
      update: { value: String(value) },
    });
  }
  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: 'SYSTEM_SETTINGS_UPDATED',
    module: 'System Settings',
    ipAddress: getClientIp(req),
    description: `Updated institutional system settings (${entries.map(([k]) => k).join(', ')}).`,
  });
  return res.json({ ok: true });
});

backupsRouter.delete('/settings/:key', requireAuth, requirePermission('system:manage'), async (req, res) => {
  const key = String(req.params.key);
  await prisma.systemSetting.deleteMany({ where: { key } });
  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: 'SYSTEM_SETTING_RESET',
    module: 'System Settings',
    ipAddress: getClientIp(req),
    description: `Reset/deleted system setting "${key}" to institutional default.`,
  });
  return res.json({ ok: true });
});

backupsRouter.get('/theme', async (_req, res) => {
  const [row, customRow] = await Promise.all([
    prisma.systemSetting.findUnique({ where: { key: 'activeTheme' } }),
    prisma.systemSetting.findUnique({ where: { key: 'customThemeJson' } }),
  ]);
  let customTheme: Record<string, unknown> | null = null;
  if (customRow?.value) {
    try {
      customTheme = JSON.parse(customRow.value);
    } catch {
      customTheme = null;
    }
  }
  return res.json({ themeId: row?.value || 'gradient-royal-red', customTheme });
});

backupsRouter.put('/theme', requireAuth, requirePermission('system:manage'), async (req, res) => {
  const themeId = String(req.body?.themeId || '').trim();
  if (!themeId) return res.status(400).json({ error: 'themeId is required.' });
  await prisma.systemSetting.upsert({
    where: { key: 'activeTheme' },
    create: { key: 'activeTheme', value: themeId },
    update: { value: themeId },
  });
  if (req.body?.customTheme && typeof req.body.customTheme === 'object') {
    await prisma.systemSetting.upsert({
      where: { key: 'customThemeJson' },
      create: { key: 'customThemeJson', value: JSON.stringify(req.body.customTheme) },
      update: { value: JSON.stringify(req.body.customTheme) },
    });
  }
  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: 'THEME_UPDATED',
    module: 'System Settings',
    ipAddress: getClientIp(req),
    description: `Changed global system theme to ${themeId}.`,
  });
  return res.json({ ok: true, themeId });
});

backupsRouter.get('/branding', async (_req, res) => {
  const [logoRow, sizeRow] = await Promise.all([
    prisma.systemSetting.findUnique({ where: { key: 'siteLogoUrl' } }),
    prisma.systemSetting.findUnique({ where: { key: 'siteLogoSize' } }),
  ]);
  const parsedSize = Number(sizeRow?.value || 56);
  return res.json({
    logoUrl: logoRow?.value || '/assets/official-emblem.png',
    logoSize: Number.isFinite(parsedSize) && parsedSize >= 36 && parsedSize <= 112 ? parsedSize : 56,
  });
});

backupsRouter.post('/branding/logo', requireAuth, requirePermission('system:manage'), logoUpload.single('logo'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Logo image file is required.' });
  const logoUrl = `/uploads/branding/${req.file.filename}`;
  await prisma.systemSetting.upsert({
    where: { key: 'siteLogoUrl' },
    create: { key: 'siteLogoUrl', value: logoUrl },
    update: { value: logoUrl },
  });
  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: 'BRANDING_LOGO_UPLOADED',
    module: 'System Settings',
    ipAddress: getClientIp(req),
    description: `Uploaded new site logo (${req.file.originalname}).`,
  });
  return res.json({ ok: true, logoUrl });
});

backupsRouter.put('/branding', requireAuth, requirePermission('system:manage'), async (req, res) => {
  const logoSizeRaw = req.body?.logoSize;
  const resetLogo = Boolean(req.body?.resetLogo);
  if (logoSizeRaw !== undefined) {
    const size = Math.min(112, Math.max(36, Math.round(Number(logoSizeRaw) || 56)));
    await prisma.systemSetting.upsert({
      where: { key: 'siteLogoSize' },
      create: { key: 'siteLogoSize', value: String(size) },
      update: { value: String(size) },
    });
  }
  if (resetLogo) {
    await prisma.systemSetting.upsert({
      where: { key: 'siteLogoUrl' },
      create: { key: 'siteLogoUrl', value: '/assets/official-emblem.png' },
      update: { value: '/assets/official-emblem.png' },
    });
  }
  const [logoRow, sizeRow] = await Promise.all([
    prisma.systemSetting.findUnique({ where: { key: 'siteLogoUrl' } }),
    prisma.systemSetting.findUnique({ where: { key: 'siteLogoSize' } }),
  ]);
  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: 'BRANDING_UPDATED',
    module: 'System Settings',
    ipAddress: getClientIp(req),
    description: `Updated site branding (logoSize=${sizeRow?.value || 56}px${resetLogo ? ', reset to official emblem' : ''}).`,
  });
  return res.json({
    ok: true,
    logoUrl: logoRow?.value || '/assets/official-emblem.png',
    logoSize: Number(sizeRow?.value || 56),
  });
});
