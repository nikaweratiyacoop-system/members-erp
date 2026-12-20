import { Router } from 'express';
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import path from 'node:path';
import multer from 'multer';
import { prisma } from '../lib/prisma.js';
import { requireAuth, requirePermission, getClientIp } from '../middleware/auth.js';
import { maskNic, validateSriLankanNic } from '../lib/crypto.js';
import { writeAuditLog } from '../lib/audit.js';

export const officersRouter = Router();

const officerPhotoUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, path.resolve(process.cwd(), 'uploads', 'officers')),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase().replace(/[^.a-z0-9]/g, '') || '.jpg';
      cb(null, `officer-${Date.now()}-${crypto.randomBytes(5).toString('hex')}${ext}`);
    },
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) {
      return cb(new Error('Only JPG, PNG, and WEBP officer photos are allowed.'));
    }
    cb(null, true);
  },
});

officersRouter.get('/departments', requireAuth, async (_req, res) => {
  const departments = await prisma.department.findMany({ orderBy: { code: 'asc' } });
  return res.json({ departments });
});

officersRouter.post('/departments', requireAuth, requirePermission('officers:create'), async (req, res) => {
  const schema = z.object({
    code: z.string().trim().min(2),
    name: z.string().trim().min(2),
    nameSi: z.string().trim().optional(),
    nameTa: z.string().trim().optional(),
    description: z.string().trim().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
  const dept = await prisma.department.create({ data: parsed.data });
  return res.status(201).json({ department: dept });
});

officersRouter.get('/', requireAuth, requirePermission('officers:view'), async (req, res) => {
  const q = String(req.query.q || '').trim();
  const status = req.query.status ? String(req.query.status) : '';
  const departmentId = req.query.departmentId ? String(req.query.departmentId) : '';
  const archivedOnly = req.query.archivedOnly === 'true';

  const officers = await prisma.officer.findMany({
    where: {
      deletedAt: archivedOnly ? { not: null } : null,
      ...(q
        ? {
            OR: [
              { fullNameEn: { contains: q } },
              { officerCode: { contains: q } },
              { designation: { contains: q } },
              { nic: { contains: q } },
            ],
          }
        : {}),
      ...(status && status !== 'ALL' ? { status } : {}),
      ...(departmentId && departmentId !== 'ALL' ? { departmentId } : {}),
    },
    orderBy: { officerCode: 'asc' },
    include: {
      department: true,
      user: {
        select: {
          id: true,
          username: true,
          isActive: true,
          lastLoginAt: true,
          role: { select: { id: true, name: true, slug: true } },
        },
      },
    },
  });

  const stats = {
    total: officers.length,
    active: officers.filter((o) => o.status === 'ACTIVE').length,
    inactive: officers.filter((o) => o.status !== 'ACTIVE').length,
  };

  return res.json({
    items: officers.map((o) => ({
      ...o,
      nicMasked: maskNic(o.nic),
      responsibilitiesList: JSON.parse(o.responsibilities || '[]'),
    })),
    stats,
  });
});

const createOfficerSchema = z.object({
  officerCode: z.string().trim().optional(),
  fullNameEn: z.string().trim().min(2),
  fullNameSi: z.string().trim().optional().default(''),
  fullNameTa: z.string().trim().optional().default(''),
  nic: z.string().trim().min(9),
  mobile: z.string().trim().min(9),
  whatsapp: z.string().trim().optional().default(''),
  email: z.string().trim().email().optional().or(z.literal('')),
  departmentId: z.string().trim().min(1),
  designation: z.string().trim().min(2),
  institutionName: z.string().trim().optional().default('Nikaweriya Cooperative Society'),
  recommenderCategory: z.string().trim().optional().default(''),
  employmentType: z.string().trim().default('Permanent'),
  appointmentDate: z.string().trim().optional(),
  roleId: z.string().trim().min(1),
  initialPassword: z.string().min(8).default('Officer@2026'),
  responsibilities: z.array(z.string()).optional().default([]),
});

officersRouter.post('/', requireAuth, requirePermission('officers:create'), async (req, res) => {
  const parsed = createOfficerSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
  const d = parsed.data;

  const nicCheck = validateSriLankanNic(d.nic);
  if (!nicCheck.valid) return res.status(400).json({ error: nicCheck.reason });

  const dupNic = await prisma.officer.findUnique({ where: { nic: nicCheck.normalized } });
  if (dupNic) return res.status(409).json({ error: `Officer NIC already exists (${dupNic.officerCode}).` });

  const role = await prisma.role.findUnique({ where: { id: d.roleId } });
  if (!role) return res.status(404).json({ error: 'Selected role not found.' });
  if (role.slug === 'super-admin' && req.auth!.roleSlug !== 'super-admin') {
    return res.status(403).json({ error: 'Only a Super Administrator can assign the Super Administrator role.' });
  }

  // Generate unique officer code if not provided
  let officerCode = d.officerCode?.toUpperCase();
  if (!officerCode) {
    const existing = await prisma.officer.findMany({ select: { officerCode: true } });
    let maxNum = 22;
    for (const o of existing) {
      const m = o.officerCode.match(/(\d+)$/);
      if (m) maxNum = Math.max(maxNum, parseInt(m[1], 10));
    }
    officerCode = `OFF-NKW-${String(maxNum + 1).padStart(3, '0')}`;
  }

  const dupCode = await prisma.officer.findUnique({ where: { officerCode } });
  if (dupCode) return res.status(409).json({ error: `Officer code ${officerCode} already exists.` });

  const passwordHash = await bcrypt.hash(d.initialPassword, 10);

  const created = await prisma.$transaction(async (tx) => {
    const officer = await tx.officer.create({
      data: {
        officerCode,
        fullNameEn: d.fullNameEn,
        fullNameSi: d.fullNameSi || null,
        fullNameTa: d.fullNameTa || null,
        nic: nicCheck.normalized,
        mobile: d.mobile,
        whatsapp: d.whatsapp || d.mobile,
        email: d.email || null,
        departmentId: d.departmentId,
        designation: d.designation,
        institutionName: d.institutionName || null,
        recommenderCategory: d.recommenderCategory || null,
        employmentType: d.employmentType,
        appointmentDate: d.appointmentDate || new Date().toISOString().slice(0, 10),
        responsibilities: JSON.stringify(d.responsibilities),
        status: 'ACTIVE',
      },
    });

    const user = await tx.user.create({
      data: {
        username: officerCode,
        email: d.email || null,
        passwordHash,
        displayName: d.fullNameEn,
        isActive: true,
        roleId: role.id,
        officerId: officer.id,
      },
    });

    await tx.notificationPreference.create({
      data: { userId: user.id, approvalAlerts: true, smsAlerts: true, systemAlerts: true },
    });

    return { officer, user };
  });

  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: 'OFFICER_CREATED',
    module: 'Officers & Staff',
    entityType: 'Officer',
    entityId: created.officer.id,
    ipAddress: getClientIp(req),
    description: `Created officer ${created.officer.officerCode} (${created.officer.fullNameEn}) with role ${role.name}.`,
  });

  return res.status(201).json({ officer: created.officer });
});

officersRouter.patch('/:id', requireAuth, requirePermission('officers:edit'), async (req, res) => {
  const existing = await prisma.officer.findUnique({
    where: { id: String(req.params.id) },
    include: { user: true },
  });
  if (!existing) return res.status(404).json({ error: 'Officer not found.' });

  const schema = z.object({
    fullNameEn: z.string().trim().min(2).optional(),
    fullNameSi: z.string().trim().optional().nullable(),
    fullNameTa: z.string().trim().optional().nullable(),
    mobile: z.string().trim().min(9).optional(),
    whatsapp: z.string().trim().optional().nullable(),
    email: z.string().trim().optional().nullable(),
    departmentId: z.string().trim().optional(),
    designation: z.string().trim().optional(),
    employmentType: z.string().trim().optional(),
    responsibilities: z.array(z.string()).optional(),
    roleId: z.string().trim().optional(),
    status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
  const d = parsed.data;

  if (d.roleId) {
    const targetRole = await prisma.role.findUnique({ where: { id: d.roleId } });
    if (!targetRole) return res.status(404).json({ error: 'Role not found.' });
    if (targetRole.slug === 'super-admin' && req.auth!.roleSlug !== 'super-admin') {
      return res.status(403).json({ error: 'Only a Super Administrator can assign the Super Administrator role.' });
    }
  }

  const updated = await prisma.$transaction(async (tx) => {
    const officer = await tx.officer.update({
      where: { id: existing.id },
      data: {
        ...(d.fullNameEn ? { fullNameEn: d.fullNameEn } : {}),
        ...(d.fullNameSi !== undefined ? { fullNameSi: d.fullNameSi } : {}),
        ...(d.fullNameTa !== undefined ? { fullNameTa: d.fullNameTa } : {}),
        ...(d.mobile ? { mobile: d.mobile } : {}),
        ...(d.whatsapp !== undefined ? { whatsapp: d.whatsapp } : {}),
        ...(d.email !== undefined ? { email: d.email || null } : {}),
        ...(d.departmentId ? { departmentId: d.departmentId } : {}),
        ...(d.designation ? { designation: d.designation } : {}),
        ...(d.employmentType ? { employmentType: d.employmentType } : {}),
        ...(d.responsibilities ? { responsibilities: JSON.stringify(d.responsibilities) } : {}),
        ...(d.status ? { status: d.status } : {}),
      },
    });

    if (existing.user) {
      await tx.user.update({
        where: { id: existing.user.id },
        data: {
          ...(d.fullNameEn ? { displayName: d.fullNameEn } : {}),
          ...(d.email !== undefined ? { email: d.email || null } : {}),
          ...(d.roleId ? { roleId: d.roleId } : {}),
          ...(d.status ? { isActive: d.status === 'ACTIVE' } : {}),
        },
      });
      if (d.status === 'INACTIVE') {
        await tx.session.updateMany({
          where: { userId: existing.user.id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }
    }
    return officer;
  });

  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: 'OFFICER_UPDATED',
    module: 'Officers & Staff',
    entityType: 'Officer',
    entityId: updated.id,
    ipAddress: getClientIp(req),
    description: `Updated officer ${updated.officerCode} (${updated.fullNameEn})${d.status ? ` status=${d.status}` : ''}.`,
  });

  return res.json({ officer: updated });
});

officersRouter.post('/:id/reset-password', requireAuth, requirePermission('officers:edit'), async (req, res) => {
  const officer = await prisma.officer.findUnique({ where: { id: String(req.params.id) }, include: { user: true } });
  if (!officer || !officer.user) return res.status(404).json({ error: 'Officer user account not found.' });

  const schema = z.object({ newPassword: z.string().min(8) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });

  const hash = await bcrypt.hash(parsed.data.newPassword, 10);
  await prisma.$transaction([
    prisma.user.update({
      where: { id: officer.user.id },
      data: { passwordHash: hash, failedLoginAttempts: 0, lockedUntil: null },
    }),
    prisma.session.updateMany({
      where: { userId: officer.user.id, revokedAt: null },
      data: { revokedAt: new Date() },
    }),
  ]);

  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: 'OFFICER_PASSWORD_RESET',
    module: 'Officers & Staff',
    entityType: 'Officer',
    entityId: officer.id,
    ipAddress: getClientIp(req),
    description: `Reset account password for officer ${officer.officerCode} (${officer.fullNameEn}).`,
  });

  return res.json({ ok: true });
});

officersRouter.post(
  '/:id/photo',
  requireAuth,
  requirePermission('officers:edit'),
  officerPhotoUpload.single('photo'),
  async (req, res) => {
    const officer = await prisma.officer.findUnique({ where: { id: String(req.params.id) } });
    if (!officer) return res.status(404).json({ error: 'Officer not found.' });
    if (!req.file) return res.status(400).json({ error: 'Photo file is required.' });

    const photoPath = `/uploads/officers/${req.file.filename}`;
    await prisma.officer.update({ where: { id: officer.id }, data: { photoPath } });
    return res.json({ photoPath });
  }
);

officersRouter.delete('/:id', requireAuth, requirePermission('officers:delete'), async (req, res) => {
  const officer = await prisma.officer.findUnique({ where: { id: String(req.params.id) }, include: { user: true } });
  if (!officer) return res.status(404).json({ error: 'Officer not found.' });
  if (officer.user?.id === req.auth!.userId) {
    return res.status(400).json({ error: 'You cannot delete your own active administrator account.' });
  }

  await prisma.$transaction(async (tx) => {
    await tx.officer.update({
      where: { id: officer.id },
      data: {
        status: 'INACTIVE',
        deletedAt: new Date(),
        deletedByUserId: req.auth!.userId,
        deletedByName: req.auth!.displayName,
      },
    });
    if (officer.user) {
      await tx.user.update({ where: { id: officer.user.id }, data: { isActive: false } });
      await tx.session.updateMany({ where: { userId: officer.user.id, revokedAt: null }, data: { revokedAt: new Date() } });
    }
  });

  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: 'OFFICER_DELETED',
    module: 'Officers & Staff',
    entityType: 'Officer',
    entityId: officer.id,
    ipAddress: getClientIp(req),
    description: `Soft-deleted/archived officer ${officer.officerCode} (${officer.fullNameEn}).`,
  });

  return res.json({ ok: true });
});

officersRouter.post('/:id/restore', requireAuth, requirePermission('officers:delete'), async (req, res) => {
  const officer = await prisma.officer.findUnique({ where: { id: String(req.params.id) }, include: { user: true } });
  if (!officer) return res.status(404).json({ error: 'Officer not found.' });
  await prisma.$transaction(async (tx) => {
    await tx.officer.update({
      where: { id: officer.id },
      data: { status: 'ACTIVE', deletedAt: null, deletedByUserId: null, deletedByName: null },
    });
    if (officer.user) {
      await tx.user.update({ where: { id: officer.user.id }, data: { isActive: true } });
    }
  });
  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: 'OFFICER_RESTORED',
    module: 'Officers & Staff',
    entityType: 'Officer',
    entityId: officer.id,
    ipAddress: getClientIp(req),
    description: `Restored archived officer ${officer.officerCode} (${officer.fullNameEn}).`,
  });
  return res.json({ ok: true });
});
