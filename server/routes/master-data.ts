import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { requireAuth, requirePermission, getClientIp } from '../middleware/auth.js';
import { writeAuditLog } from '../lib/audit.js';

export const masterDataRouter = Router();

// --- Member Categories ---
masterDataRouter.get('/categories', requireAuth, async (_req, res) => {
  const items = await prisma.memberCategory.findMany({
    where: { deletedAt: null },
    orderBy: { code: 'asc' },
  });
  return res.json({ items });
});

masterDataRouter.post('/categories', requireAuth, requirePermission('system:manage'), async (req, res) => {
  const schema = z.object({
    code: z.string().trim().min(2),
    name: z.string().trim().min(2),
    description: z.string().trim().optional().default(''),
    isActive: z.boolean().default(true),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
  const item = await prisma.memberCategory.create({ data: parsed.data });
  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: 'CATEGORY_CREATED',
    module: 'Master Data',
    entityType: 'MemberCategory',
    entityId: item.id,
    ipAddress: getClientIp(req),
    description: `Created member category ${item.code} (${item.name}).`,
  });
  return res.status(201).json({ item });
});

masterDataRouter.patch('/categories/:id', requireAuth, requirePermission('system:manage'), async (req, res) => {
  const schema = z.object({
    code: z.string().trim().min(2).optional(),
    name: z.string().trim().min(2).optional(),
    description: z.string().trim().optional().nullable(),
    isActive: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
  const item = await prisma.memberCategory.update({ where: { id: String(req.params.id) }, data: parsed.data });
  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: 'CATEGORY_UPDATED',
    module: 'Master Data',
    entityType: 'MemberCategory',
    entityId: item.id,
    ipAddress: getClientIp(req),
    description: `Updated member category ${item.code} (${item.name}).`,
  });
  return res.json({ item });
});

masterDataRouter.delete('/categories/:id', requireAuth, requirePermission('system:manage'), async (req, res) => {
  const item = await prisma.memberCategory.update({
    where: { id: String(req.params.id) },
    data: { deletedAt: new Date(), isActive: false },
  });
  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: 'CATEGORY_DELETED',
    module: 'Master Data',
    entityType: 'MemberCategory',
    entityId: item.id,
    ipAddress: getClientIp(req),
    description: `Archived/deleted member category ${item.code} (${item.name}).`,
  });
  return res.json({ ok: true });
});

// --- GN Divisions ---
masterDataRouter.get('/gn-divisions', requireAuth, async (_req, res) => {
  const items = await prisma.gnDivision.findMany({
    where: { deletedAt: null },
    orderBy: { code: 'asc' },
  });
  return res.json({ items });
});

masterDataRouter.post('/gn-divisions', requireAuth, requirePermission('system:manage'), async (req, res) => {
  const schema = z.object({
    code: z.string().trim().min(1),
    name: z.string().trim().min(2),
    dsDivision: z.string().trim().default('Nikaweratiya'),
    district: z.string().trim().default('Kurunegala'),
    isActive: z.boolean().default(true),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
  const item = await prisma.gnDivision.create({ data: parsed.data });
  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: 'GN_DIVISION_CREATED',
    module: 'Master Data',
    entityType: 'GnDivision',
    entityId: item.id,
    ipAddress: getClientIp(req),
    description: `Created GN Division ${item.code} (${item.name}).`,
  });
  return res.status(201).json({ item });
});

masterDataRouter.patch('/gn-divisions/:id', requireAuth, requirePermission('system:manage'), async (req, res) => {
  const schema = z.object({
    code: z.string().trim().min(1).optional(),
    name: z.string().trim().min(2).optional(),
    dsDivision: z.string().trim().optional(),
    district: z.string().trim().optional(),
    isActive: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
  const item = await prisma.gnDivision.update({ where: { id: String(req.params.id) }, data: parsed.data });
  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: 'GN_DIVISION_UPDATED',
    module: 'Master Data',
    entityType: 'GnDivision',
    entityId: item.id,
    ipAddress: getClientIp(req),
    description: `Updated GN Division ${item.code} (${item.name}).`,
  });
  return res.json({ item });
});

masterDataRouter.delete('/gn-divisions/:id', requireAuth, requirePermission('system:manage'), async (req, res) => {
  const item = await prisma.gnDivision.update({
    where: { id: String(req.params.id) },
    data: { deletedAt: new Date(), isActive: false },
  });
  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: 'GN_DIVISION_DELETED',
    module: 'Master Data',
    entityType: 'GnDivision',
    entityId: item.id,
    ipAddress: getClientIp(req),
    description: `Archived/deleted GN Division ${item.code} (${item.name}).`,
  });
  return res.json({ ok: true });
});

// --- Service Centers ---
masterDataRouter.get('/service-centers', requireAuth, async (_req, res) => {
  const items = await prisma.serviceCenter.findMany({
    where: { deletedAt: null },
    orderBy: { code: 'asc' },
  });
  return res.json({ items });
});

masterDataRouter.post('/service-centers', requireAuth, requirePermission('system:manage'), async (req, res) => {
  const schema = z.object({
    code: z.string().trim().min(2),
    name: z.string().trim().min(2),
    address: z.string().trim().optional().default(''),
    phone: z.string().trim().optional().default(''),
    isActive: z.boolean().default(true),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
  const item = await prisma.serviceCenter.create({ data: parsed.data });
  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: 'SERVICE_CENTER_CREATED',
    module: 'Master Data',
    entityType: 'ServiceCenter',
    entityId: item.id,
    ipAddress: getClientIp(req),
    description: `Created Service Center ${item.code} (${item.name}).`,
  });
  return res.status(201).json({ item });
});

masterDataRouter.patch('/service-centers/:id', requireAuth, requirePermission('system:manage'), async (req, res) => {
  const schema = z.object({
    code: z.string().trim().min(2).optional(),
    name: z.string().trim().min(2).optional(),
    address: z.string().trim().optional().nullable(),
    phone: z.string().trim().optional().nullable(),
    isActive: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
  const item = await prisma.serviceCenter.update({ where: { id: String(req.params.id) }, data: parsed.data });
  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: 'SERVICE_CENTER_UPDATED',
    module: 'Master Data',
    entityType: 'ServiceCenter',
    entityId: item.id,
    ipAddress: getClientIp(req),
    description: `Updated Service Center ${item.code} (${item.name}).`,
  });
  return res.json({ item });
});

masterDataRouter.delete('/service-centers/:id', requireAuth, requirePermission('system:manage'), async (req, res) => {
  const item = await prisma.serviceCenter.update({
    where: { id: String(req.params.id) },
    data: { deletedAt: new Date(), isActive: false },
  });
  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: 'SERVICE_CENTER_DELETED',
    module: 'Master Data',
    entityType: 'ServiceCenter',
    entityId: item.id,
    ipAddress: getClientIp(req),
    description: `Archived/deleted Service Center ${item.code} (${item.name}).`,
  });
  return res.json({ ok: true });
});
