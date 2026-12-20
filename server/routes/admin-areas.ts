import { Router } from 'express';
import multer from 'multer';
import * as XLSX from 'xlsx';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { requireAuth, requirePermission, getClientIp } from '../middleware/auth.js';
import { writeAuditLog } from '../lib/audit.js';
import { maskNic } from '../lib/crypto.js';

export const adminAreasRouter = Router();

const uploadMem = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

function csvSafe(val: unknown): string {
  let s = String(val ?? '');
  if (/^[=+\-@]/.test(s)) s = "'" + s;
  return `"${s.replace(/"/g, '""')}"`;
}

// =========================================================================
// 1. ELECTORAL DIVISION MANAGEMENT
// =========================================================================
adminAreasRouter.get('/electoral-divisions', requireAuth, async (req, res) => {
  const q = String(req.query.q || '').trim();
  const status = String(req.query.status || 'ALL');

  const items = await prisma.electoralDivision.findMany({
    where: {
      deletedAt: null,
      ...(status === 'ACTIVE' ? { isActive: true } : status === 'INACTIVE' ? { isActive: false } : {}),
      ...(q
        ? {
            OR: [
              { code: { contains: q } },
              { name: { contains: q } },
              { nameSi: { contains: q } },
              { nameTa: { contains: q } },
            ],
          }
        : {}),
    },
    orderBy: { code: 'asc' },
    include: {
      _count: { select: { members: true, pollingStations: true, gnDivisions: true } },
    },
  });
  return res.json({ items });
});

adminAreasRouter.post('/electoral-divisions', requireAuth, requirePermission('system:manage'), async (req, res) => {
  const schema = z.object({
    code: z.string().trim().min(2),
    name: z.string().trim().min(2),
    nameSi: z.string().trim().optional().nullable(),
    nameTa: z.string().trim().optional().nullable(),
    description: z.string().trim().optional().nullable(),
    isActive: z.boolean().default(true),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
  const item = await prisma.electoralDivision.create({ data: parsed.data });
  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: 'ELECTORAL_DIVISION_CREATED',
    module: 'Administrative Areas',
    entityType: 'ElectoralDivision',
    entityId: item.id,
    ipAddress: getClientIp(req),
    description: `Created Electoral Division ${item.code} (${item.name}).`,
  });
  return res.status(201).json({ item });
});

adminAreasRouter.patch('/electoral-divisions/:id', requireAuth, requirePermission('system:manage'), async (req, res) => {
  const schema = z.object({
    code: z.string().trim().min(2).optional(),
    name: z.string().trim().min(2).optional(),
    nameSi: z.string().trim().optional().nullable(),
    nameTa: z.string().trim().optional().nullable(),
    description: z.string().trim().optional().nullable(),
    isActive: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
  const item = await prisma.electoralDivision.update({ where: { id: String(req.params.id) }, data: parsed.data });
  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: 'ELECTORAL_DIVISION_UPDATED',
    module: 'Administrative Areas',
    entityType: 'ElectoralDivision',
    entityId: item.id,
    ipAddress: getClientIp(req),
    description: `Updated Electoral Division ${item.code} (${item.name}), active=${item.isActive}.`,
  });
  return res.json({ item });
});

adminAreasRouter.delete('/electoral-divisions/:id', requireAuth, requirePermission('system:manage'), async (req, res) => {
  const existing = await prisma.electoralDivision.findUnique({
    where: { id: String(req.params.id) },
    include: { _count: { select: { members: true } } },
  });
  if (!existing) return res.status(404).json({ error: 'Electoral Division not found.' });
  if (existing._count.members > 0) {
    return res.status(409).json({
      error: `Cannot delete Electoral Division ${existing.code} (${existing.name}) because ${existing._count.members} member(s) are assigned. Reassign members or deactivate instead.`,
    });
  }
  await prisma.electoralDivision.update({ where: { id: existing.id }, data: { deletedAt: new Date(), isActive: false } });
  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: 'ELECTORAL_DIVISION_DELETED',
    module: 'Administrative Areas',
    entityType: 'ElectoralDivision',
    entityId: existing.id,
    ipAddress: getClientIp(req),
    description: `Archived Electoral Division ${existing.code} (${existing.name}).`,
  });
  return res.json({ ok: true });
});

adminAreasRouter.get('/electoral-divisions/:id/members', requireAuth, async (req, res) => {
  const members = await prisma.member.findMany({
    where: { electoralDivisionId: String(req.params.id), deletedAt: null },
    orderBy: { membershipNo: 'asc' },
    select: { id: true, membershipNo: true, fullNameEn: true, fullNameSi: true, nic: true, mobile: true, gnDivision: true, status: true },
  });
  return res.json({
    items: members.map((m) => ({ ...m, nicMasked: maskNic(m.nic) })),
  });
});

adminAreasRouter.post('/electoral-divisions/:id/assign-members', requireAuth, requirePermission('members:edit'), async (req, res) => {
  const schema = z.object({ memberIds: z.array(z.string()).min(1), remarks: z.string().optional().default('') });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Select at least one member.' });

  const ed = await prisma.electoralDivision.findUnique({ where: { id: String(req.params.id) } });
  if (!ed) return res.status(404).json({ error: 'Electoral Division not found.' });

  const members = await prisma.member.findMany({
    where: { id: { in: parsed.data.memberIds }, deletedAt: null },
    include: { electoralDivision: { select: { name: true } } },
  });

  await prisma.$transaction(async (tx) => {
    for (const m of members) {
      await tx.member.update({ where: { id: m.id }, data: { electoralDivisionId: ed.id } });
      await tx.administrativeAssignmentHistory.create({
        data: {
          memberId: m.id,
          areaType: 'ELECTORAL_DIVISION',
          previousAreaId: m.electoralDivisionId,
          previousAreaName: m.electoralDivision?.name || null,
          newAreaId: ed.id,
          newAreaName: `${ed.code} - ${ed.name}`,
          assignedByUserId: req.auth!.userId,
          assignedByName: req.auth!.displayName,
          remarks: parsed.data.remarks || 'Assigned via Electoral Division Management',
        },
      });
    }
  });

  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: 'ELECTORAL_DIVISION_ASSIGN',
    module: 'Administrative Areas',
    entityType: 'ElectoralDivision',
    entityId: ed.id,
    ipAddress: getClientIp(req),
    description: `Assigned ${members.length} member(s) to Electoral Division ${ed.code} (${ed.name}).`,
  });
  return res.json({ ok: true, count: members.length });
});

adminAreasRouter.get('/electoral-divisions/export/csv', requireAuth, async (_req, res) => {
  const rows = await prisma.electoralDivision.findMany({
    where: { deletedAt: null },
    orderBy: { code: 'asc' },
    include: { _count: { select: { members: true, pollingStations: true } } },
  });
  const lines = [['Code', 'Name (EN)', 'Name (SI)', 'Name (TA)', 'Status', 'Members', 'Polling Stations'].map(csvSafe).join(',')];
  for (const r of rows) {
    lines.push([r.code, r.name, r.nameSi || '', r.nameTa || '', r.isActive ? 'Active' : 'Inactive', r._count.members, r._count.pollingStations].map(csvSafe).join(','));
  }
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="nikaweriya-electoral-divisions.csv"');
  return res.send('\uFEFF' + lines.join('\n'));
});

adminAreasRouter.post('/electoral-divisions/import', requireAuth, requirePermission('system:manage'), async (req, res) => {
  const schema = z.object({
    rows: z.array(z.object({ code: z.string().trim().min(2), name: z.string().trim().min(2), nameSi: z.string().optional(), nameTa: z.string().optional() })).min(1),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
  let count = 0;
  for (const r of parsed.data.rows) {
    await prisma.electoralDivision.upsert({
      where: { code: r.code },
      update: { name: r.name, nameSi: r.nameSi || null, nameTa: r.nameTa || null },
      create: { code: r.code, name: r.name, nameSi: r.nameSi || null, nameTa: r.nameTa || null },
    });
    count++;
  }
  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: 'ELECTORAL_DIVISION_IMPORT',
    module: 'Administrative Areas',
    ipAddress: getClientIp(req),
    description: `Imported/updated ${count} Electoral Division record(s).`,
  });
  return res.json({ ok: true, count });
});

// =========================================================================
// 2. GN DIVISION MANAGEMENT
// =========================================================================
adminAreasRouter.get('/gn-divisions', requireAuth, async (req, res) => {
  const q = String(req.query.q || '').trim();
  const status = String(req.query.status || 'ALL');

  const items = await prisma.gnDivision.findMany({
    where: {
      deletedAt: null,
      ...(status === 'ACTIVE' ? { isActive: true } : status === 'INACTIVE' ? { isActive: false } : {}),
      ...(q
        ? {
            OR: [
              { code: { contains: q } },
              { name: { contains: q } },
              { nameSi: { contains: q } },
              { nameTa: { contains: q } },
              { dsDivision: { contains: q } },
            ],
          }
        : {}),
    },
    orderBy: { code: 'asc' },
    include: {
      electoralDivision: { select: { id: true, code: true, name: true } },
      pollingDivision: { select: { id: true, code: true, name: true } },
      gnOfficer: { select: { id: true, officerCode: true, fullNameEn: true, mobile: true, designation: true } },
      _count: { select: { members: true, pollingStations: true } },
    },
  });

  return res.json({ items });
});

adminAreasRouter.get('/gn-divisions/export/csv', requireAuth, async (_req, res) => {
  const rows = await prisma.gnDivision.findMany({
    where: { deletedAt: null },
    orderBy: { code: 'asc' },
    include: { _count: { select: { members: { where: { deletedAt: null } } } } },
  });
  const lines = [['GN Number', 'GN Division Name', 'Name (SI)', 'Name (TA)', 'DS Division', 'District', 'Member Count', 'Status'].map(csvSafe).join(',')];
  for (const r of rows) {
    lines.push([r.code, r.name, r.nameSi || '', r.nameTa || '', r.dsDivision, r.district, r._count.members, r.isActive ? 'Active' : 'Inactive'].map(csvSafe).join(','));
  }
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="nikaweriya-gn-divisions.csv"');
  return res.send('\uFEFF' + lines.join('\n'));
});

adminAreasRouter.get('/gn-divisions/export/xlsx', requireAuth, async (_req, res) => {
  const rows = await prisma.gnDivision.findMany({
    where: { deletedAt: null },
    orderBy: { code: 'asc' },
    include: { _count: { select: { members: { where: { deletedAt: null } } } } },
  });
  const sheetData = rows.map((r) => ({
    'GN Number': r.code,
    'GN Division Name': r.name,
    'Name (SI)': r.nameSi || '',
    'Name (TA)': r.nameTa || '',
    'DS Division': r.dsDivision,
    District: r.district,
    'Member Count': r._count.members,
    Status: r.isActive ? 'Active' : 'Inactive',
  }));
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(sheetData);
  XLSX.utils.book_append_sheet(wb, ws, 'GN Divisions');
  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', 'attachment; filename="nikaweriya-gn-divisions.xlsx"');
  return res.send(buf);
});

adminAreasRouter.post('/gn-divisions/import/preview', requireAuth, requirePermission('system:manage'), uploadMem.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'CSV or XLSX file is required.' });
  const wb = XLSX.read(req.file.buffer, { type: 'buffer', codepage: 65001 });
  const sheet = wb.SheetNames[0];
  if (!sheet) return res.status(400).json({ error: 'Empty workbook.' });
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[sheet], { defval: '' });

  const existing = await prisma.gnDivision.findMany({ select: { code: true } });
  const existingCodes = new Set(existing.map((e) => e.code));
  const seenCodes = new Set<string>();

  const validRows: Array<{ code: string; name: string; status: 'NEW' | 'UPDATE' }> = [];
  const duplicateRows: Array<{ rowNum: number; code: string; reason: string }> = [];
  const invalidRows: Array<{ rowNum: number; reason: string }> = [];

  rawRows.forEach((r, idx) => {
    const rowNum = idx + 1;
    const code = String(r['GN Number'] ?? r['code'] ?? r['Code'] ?? '').trim();
    const name = String(r['GN Division Name'] ?? r['name'] ?? r['Name'] ?? '').trim();
    if (!code || !name || name.length < 2) {
      invalidRows.push({ rowNum, reason: 'Missing valid GN Number or GN Division Name' });
      return;
    }
    if (seenCodes.has(code)) {
      duplicateRows.push({ rowNum, code, reason: 'Duplicate GN Number inside file' });
      return;
    }
    seenCodes.add(code);
    validRows.push({ code, name, status: existingCodes.has(code) ? 'UPDATE' : 'NEW' });
  });

  return res.json({
    fileName: req.file.originalname,
    totalRows: rawRows.length,
    validRows,
    duplicateRows,
    invalidRows,
  });
});

adminAreasRouter.post('/gn-divisions/import/commit', requireAuth, requirePermission('system:manage'), async (req, res) => {
  const schema = z.object({
    rows: z.array(z.object({ code: z.string().trim().min(1), name: z.string().trim().min(2) })).min(1),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });

  let createdCount = 0;
  let updatedCount = 0;
  for (const r of parsed.data.rows) {
    const exists = await prisma.gnDivision.findUnique({ where: { code: r.code } });
    if (exists) {
      await prisma.gnDivision.update({ where: { code: r.code }, data: { name: r.name, isActive: true, deletedAt: null } });
      updatedCount += 1;
    } else {
      await prisma.gnDivision.create({ data: { code: r.code, name: r.name } });
      createdCount += 1;
    }
  }

  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: 'GN_DIVISION_IMPORT',
    module: 'Administrative Areas',
    ipAddress: getClientIp(req),
    description: `Imported GN Divisions: ${createdCount} created, ${updatedCount} updated.`,
  });
  return res.json({ ok: true, createdCount, updatedCount });
});

adminAreasRouter.post('/gn-divisions', requireAuth, requirePermission('system:manage'), async (req, res) => {
  const schema = z.object({
    code: z.string().trim().min(1),
    name: z.string().trim().min(2),
    nameSi: z.string().trim().optional().nullable(),
    nameTa: z.string().trim().optional().nullable(),
    dsDivision: z.string().trim().default('Nikaweratiya'),
    district: z.string().trim().default('Kurunegala'),
    electoralDivisionId: z.string().optional().nullable(),
    gnOfficerId: z.string().optional().nullable(),
    contactPhone: z.string().trim().optional().nullable(),
    contactEmail: z.string().trim().optional().nullable(),
    officeAddress: z.string().trim().optional().nullable(),
    isActive: z.boolean().default(true),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
  const item = await prisma.gnDivision.create({
    data: {
      ...parsed.data,
      electoralDivisionId: parsed.data.electoralDivisionId || null,
      gnOfficerId: parsed.data.gnOfficerId || null,
    },
  });
  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: 'GN_DIVISION_CREATED',
    module: 'Administrative Areas',
    entityType: 'GnDivision',
    entityId: item.id,
    ipAddress: getClientIp(req),
    description: `Created GN Division ${item.code} (${item.name}).`,
  });
  return res.status(201).json({ item });
});

adminAreasRouter.patch('/gn-divisions/:id', requireAuth, requirePermission('system:manage'), async (req, res) => {
  const schema = z.object({
    code: z.string().trim().min(1).optional(),
    name: z.string().trim().min(2).optional(),
    nameSi: z.string().trim().optional().nullable(),
    nameTa: z.string().trim().optional().nullable(),
    dsDivision: z.string().trim().optional(),
    district: z.string().trim().optional(),
    electoralDivisionId: z.string().optional().nullable(),
    gnOfficerId: z.string().optional().nullable(),
    contactPhone: z.string().trim().optional().nullable(),
    contactEmail: z.string().trim().optional().nullable(),
    officeAddress: z.string().trim().optional().nullable(),
    isActive: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
  const item = await prisma.gnDivision.update({
    where: { id: String(req.params.id) },
    data: {
      ...parsed.data,
      ...(parsed.data.electoralDivisionId !== undefined ? { electoralDivisionId: parsed.data.electoralDivisionId || null } : {}),
      ...(parsed.data.gnOfficerId !== undefined ? { gnOfficerId: parsed.data.gnOfficerId || null } : {}),
    },
  });
  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: 'GN_DIVISION_UPDATED',
    module: 'Administrative Areas',
    entityType: 'GnDivision',
    entityId: item.id,
    ipAddress: getClientIp(req),
    description: `Updated GN Division ${item.code} (${item.name}), active=${item.isActive}.`,
  });
  return res.json({ item });
});

adminAreasRouter.delete('/gn-divisions/:id', requireAuth, requirePermission('system:manage'), async (req, res) => {
  const existing = await prisma.gnDivision.findUnique({
    where: { id: String(req.params.id) },
    include: { _count: { select: { members: true } } },
  });
  if (!existing) return res.status(404).json({ error: 'GN Division not found.' });
  if (existing._count.members > 0) {
    return res.status(409).json({
      error: `Cannot delete GN Division ${existing.name} because ${existing._count.members} member(s) are assigned. Reassign members or deactivate instead.`,
    });
  }
  await prisma.gnDivision.update({ where: { id: existing.id }, data: { deletedAt: new Date(), isActive: false } });
  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: 'GN_DIVISION_DELETED',
    module: 'Administrative Areas',
    entityType: 'GnDivision',
    entityId: existing.id,
    ipAddress: getClientIp(req),
    description: `Archived GN Division ${existing.code} (${existing.name}).`,
  });
  return res.json({ ok: true });
});

adminAreasRouter.get('/gn-divisions/:id/members', requireAuth, async (req, res) => {
  const members = await prisma.member.findMany({
    where: { gnDivisionId: String(req.params.id), deletedAt: null },
    orderBy: { membershipNo: 'asc' },
    select: { id: true, membershipNo: true, fullNameEn: true, fullNameSi: true, nic: true, mobile: true, status: true },
  });
  return res.json({ items: members.map((m) => ({ ...m, nicMasked: maskNic(m.nic) })) });
});

adminAreasRouter.post('/gn-divisions/:id/assign-members', requireAuth, requirePermission('members:edit'), async (req, res) => {
  const schema = z.object({ memberIds: z.array(z.string()).min(1), remarks: z.string().optional().default('') });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Select at least one member.' });

  const gn = await prisma.gnDivision.findUnique({ where: { id: String(req.params.id) } });
  if (!gn) return res.status(404).json({ error: 'GN Division not found.' });

  const members = await prisma.member.findMany({
    where: { id: { in: parsed.data.memberIds }, deletedAt: null },
  });

  await prisma.$transaction(async (tx) => {
    for (const m of members) {
      await tx.member.update({
        where: { id: m.id },
        data: { gnDivisionId: gn.id, gnDivision: gn.name },
      });
      await tx.administrativeAssignmentHistory.create({
        data: {
          memberId: m.id,
          areaType: 'GN_DIVISION',
          previousAreaId: m.gnDivisionId,
          previousAreaName: m.gnDivision,
          newAreaId: gn.id,
          newAreaName: gn.name,
          assignedByUserId: req.auth!.userId,
          assignedByName: req.auth!.displayName,
          remarks: parsed.data.remarks || 'Assigned/Reassigned via GN Division Management',
        },
      });
    }
  });

  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: 'GN_DIVISION_ASSIGN',
    module: 'Administrative Areas',
    entityType: 'GnDivision',
    entityId: gn.id,
    ipAddress: getClientIp(req),
    description: `Assigned/reassigned ${members.length} member(s) to GN Division ${gn.name}.`,
  });
  return res.json({ ok: true, count: members.length });
});

// =========================================================================
// 3. POLLING STATION MANAGEMENT
// =========================================================================
adminAreasRouter.get('/polling-stations', requireAuth, async (req, res) => {
  const q = String(req.query.q || '').trim();
  const status = String(req.query.status || 'ALL');
  const electoralDivisionId = req.query.electoralDivisionId ? String(req.query.electoralDivisionId) : '';

  const items = await prisma.pollingStation.findMany({
    where: {
      deletedAt: null,
      ...(status === 'ACTIVE' ? { isActive: true } : status === 'INACTIVE' ? { isActive: false } : {}),
      ...(electoralDivisionId && electoralDivisionId !== 'ALL' ? { electoralDivisionId } : {}),
      ...(q
        ? {
            OR: [
              { code: { contains: q } },
              { name: { contains: q } },
              { nameSi: { contains: q } },
              { address: { contains: q } },
            ],
          }
        : {}),
    },
    orderBy: { code: 'asc' },
    include: {
      electoralDivision: { select: { id: true, code: true, name: true } },
      gnDivision: { select: { id: true, code: true, name: true } },
      assignedGnDivisions: { where: { deletedAt: null }, orderBy: { code: 'asc' }, select: { id: true, code: true, name: true } },
      _count: { select: { members: true, assignedGnDivisions: true } },
    },
  });
  return res.json({ items });
});

adminAreasRouter.get('/polling-stations/:id/details', requireAuth, async (req, res) => {
  const id = String(req.params.id);
  const q = String(req.query.q || '').trim();
  const gnFilter = String(req.query.gnFilter || 'ALL');
  const page = Math.max(1, Number(req.query.page || 1));
  const limit = Math.min(100, Math.max(1, Number(req.query.limit || 25)));

  const pd = await prisma.pollingStation.findUnique({
    where: { id },
    include: {
      assignedGnDivisions: {
        where: { deletedAt: null },
        orderBy: { code: 'asc' },
        select: { id: true, code: true, name: true, nameSi: true },
      },
    },
  });
  if (!pd) return res.status(404).json({ error: 'Polling Division not found.' });

  const baseWhere = { pollingStationId: id, deletedAt: null };
  const memberWhere = {
    ...baseWhere,
    ...(gnFilter === 'UNASSIGNED'
      ? { gnDivisionId: null }
      : gnFilter !== 'ALL'
      ? { gnDivisionId: gnFilter }
      : {}),
    ...(q
      ? {
          OR: [
            { membershipNo: { contains: q } },
            { fullNameEn: { contains: q } },
            { fullNameSi: { contains: q } },
            { nic: { contains: q } },
            { gnDivision: { contains: q } },
          ],
        }
      : {}),
  };

  const [totalMembers, unassignedGnCount, gnBreakdownRaw, filteredTotal, members] = await Promise.all([
    prisma.member.count({ where: baseWhere }),
    prisma.member.count({ where: { ...baseWhere, gnDivisionId: null } }),
    prisma.member.groupBy({
      by: ['gnDivisionId', 'gnDivision'],
      where: baseWhere,
      _count: { _all: true },
    }),
    prisma.member.count({ where: memberWhere }),
    prisma.member.findMany({
      where: memberWhere,
      orderBy: { membershipNo: 'asc' },
      skip: (page - 1) * limit,
      take: limit,
      select: {
        id: true,
        membershipNo: true,
        fullNameEn: true,
        fullNameSi: true,
        mobile: true,
        gnDivision: true,
        gnDivisionId: true,
        status: true,
      },
    }),
  ]);

  const gnBreakdown = gnBreakdownRaw
    .map((g) => ({
      gnDivisionId: g.gnDivisionId,
      gnDivision: g.gnDivision || 'Unassigned',
      count: g._count._all,
    }))
    .sort((a, b) => b.count - a.count);

  return res.json({
    pollingStation: pd,
    totalMembers,
    unassignedGnCount,
    gnBreakdown,
    filteredTotal,
    page,
    totalPages: Math.max(1, Math.ceil(filteredTotal / limit)),
    members,
  });
});

adminAreasRouter.get('/polling-stations/template/csv', requireAuth, async (_req, res) => {
  const csv = '\uFEFFPolling Division Name\nකටගමුව\nහල්මිල්ලෑව\nදන්ඩුවාව\n';
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="polling-divisions-template.csv"');
  return res.send(csv);
});

adminAreasRouter.get('/polling-stations/template/xlsx', requireAuth, async (_req, res) => {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet([
    { 'Polling Division Name': 'කටගමුව' },
    { 'Polling Division Name': 'හල්මිල්ලෑව' },
    { 'Polling Division Name': 'දන්ඩුවාව' },
  ]);
  XLSX.utils.book_append_sheet(wb, ws, 'Polling Divisions');
  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', 'attachment; filename="polling-divisions-template.xlsx"');
  return res.send(buf);
});

adminAreasRouter.post('/polling-stations/import/preview', requireAuth, requirePermission('system:manage'), uploadMem.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'CSV or XLSX file is required.' });
  const wb = XLSX.read(req.file.buffer, { type: 'buffer', codepage: 65001 });
  const sheet = wb.SheetNames[0];
  if (!sheet) return res.status(400).json({ error: 'Empty workbook.' });
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[sheet], { defval: '' });

  const existing = await prisma.pollingStation.findMany({ where: { deletedAt: null }, select: { name: true } });
  const existingNames = new Set(existing.map((e) => e.name.trim()));
  const seenNames = new Set<string>();

  const validRows: Array<{ name: string }> = [];
  const duplicateRows: Array<{ rowNum: number; name: string; reason: string }> = [];
  const invalidRows: Array<{ rowNum: number; reason: string }> = [];

  rawRows.forEach((r, idx) => {
    const rowNum = idx + 1;
    const name = String(r['Polling Division Name'] ?? r['name'] ?? r['Name'] ?? '').trim();
    if (!name || name.length < 2) {
      invalidRows.push({ rowNum, reason: 'Missing valid Polling Division Name' });
      return;
    }
    if (seenNames.has(name) || existingNames.has(name)) {
      duplicateRows.push({ rowNum, name, reason: existingNames.has(name) ? 'Already exists in database' : 'Duplicate inside file' });
      return;
    }
    seenNames.add(name);
    validRows.push({ name });
  });

  return res.json({
    fileName: req.file.originalname,
    totalRows: rawRows.length,
    validRows,
    duplicateRows,
    invalidRows,
  });
});

adminAreasRouter.post('/polling-stations/import/commit', requireAuth, requirePermission('system:manage'), async (req, res) => {
  const schema = z.object({
    rows: z.array(z.object({ name: z.string().trim().min(2) })).min(1),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });

  const existingAll = await prisma.pollingStation.findMany({ select: { code: true, name: true } });
  const existingNames = new Set(existingAll.map((e) => e.name.trim()));
  let seq = existingAll.length;
  let createdCount = 0;
  let skippedCount = 0;

  for (const r of parsed.data.rows) {
    if (existingNames.has(r.name)) {
      skippedCount += 1;
      continue;
    }
    seq += 1;
    const code = `PD-${String(seq).padStart(2, '0')}`;
    await prisma.pollingStation.create({
      data: { code, name: r.name, nameSi: r.name, isActive: true },
    });
    existingNames.add(r.name);
    createdCount += 1;
  }

  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: 'POLLING_DIVISION_IMPORT',
    module: 'Administrative Areas',
    ipAddress: getClientIp(req),
    description: `Imported ${createdCount} Polling Division(s) (${skippedCount} duplicates skipped).`,
  });
  return res.json({ ok: true, createdCount, skippedCount });
});

adminAreasRouter.put('/polling-stations/:id/assign-gns', requireAuth, requirePermission('system:manage'), async (req, res) => {
  const schema = z.object({
    name: z.string().trim().min(2).optional(),
    gnDivisionIds: z.array(z.string()),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });

  const id = String(req.params.id);
  const pd = await prisma.pollingStation.findUnique({ where: { id } });
  if (!pd) return res.status(404).json({ error: 'Polling Division not found.' });

  await prisma.$transaction(async (tx) => {
    if (parsed.data.name && parsed.data.name !== pd.name) {
      await tx.pollingStation.update({
        where: { id },
        data: { name: parsed.data.name, nameSi: parsed.data.name },
      });
    }
    // Clear previous GN divisions that were deselected from this Polling Division
    await tx.gnDivision.updateMany({
      where: {
        pollingDivisionId: id,
        id: { notIn: parsed.data.gnDivisionIds },
      },
      data: { pollingDivisionId: null },
    });
    // Assign selected GN divisions to this Polling Division (automatically removes any prior Polling Division)
    if (parsed.data.gnDivisionIds.length > 0) {
      await tx.gnDivision.updateMany({
        where: { id: { in: parsed.data.gnDivisionIds } },
        data: { pollingDivisionId: id },
      });
    }
  });

  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: 'POLLING_DIVISION_GN_ASSIGN',
    module: 'Administrative Areas',
    entityType: 'PollingStation',
    entityId: id,
    ipAddress: getClientIp(req),
    description: `Updated Polling Division ${parsed.data.name || pd.name} with ${parsed.data.gnDivisionIds.length} assigned GN Division(s).`,
  });

  const updated = await prisma.pollingStation.findUnique({
    where: { id },
    include: {
      assignedGnDivisions: { where: { deletedAt: null }, orderBy: { code: 'asc' }, select: { id: true, code: true, name: true } },
      _count: { select: { members: true, assignedGnDivisions: true } },
    },
  });
  return res.json({ ok: true, pollingDivision: updated });
});

adminAreasRouter.post('/polling-stations', requireAuth, requirePermission('system:manage'), async (req, res) => {
  const schema = z.object({
    code: z.string().trim().min(2),
    name: z.string().trim().min(2),
    nameSi: z.string().trim().optional().nullable(),
    nameTa: z.string().trim().optional().nullable(),
    address: z.string().trim().optional().nullable(),
    electoralDivisionId: z.string().optional().nullable(),
    gnDivisionId: z.string().optional().nullable(),
    isActive: z.boolean().default(true),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
  const item = await prisma.pollingStation.create({
    data: {
      ...parsed.data,
      electoralDivisionId: parsed.data.electoralDivisionId || null,
      gnDivisionId: parsed.data.gnDivisionId || null,
    },
  });
  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: 'POLLING_STATION_CREATED',
    module: 'Administrative Areas',
    entityType: 'PollingStation',
    entityId: item.id,
    ipAddress: getClientIp(req),
    description: `Created Polling Station ${item.code} (${item.name}).`,
  });
  return res.status(201).json({ item });
});

adminAreasRouter.patch('/polling-stations/:id', requireAuth, requirePermission('system:manage'), async (req, res) => {
  const schema = z.object({
    code: z.string().trim().min(2).optional(),
    name: z.string().trim().min(2).optional(),
    nameSi: z.string().trim().optional().nullable(),
    nameTa: z.string().trim().optional().nullable(),
    address: z.string().trim().optional().nullable(),
    electoralDivisionId: z.string().optional().nullable(),
    gnDivisionId: z.string().optional().nullable(),
    isActive: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
  const item = await prisma.pollingStation.update({
    where: { id: String(req.params.id) },
    data: {
      ...parsed.data,
      ...(parsed.data.electoralDivisionId !== undefined ? { electoralDivisionId: parsed.data.electoralDivisionId || null } : {}),
      ...(parsed.data.gnDivisionId !== undefined ? { gnDivisionId: parsed.data.gnDivisionId || null } : {}),
    },
  });
  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: 'POLLING_STATION_UPDATED',
    module: 'Administrative Areas',
    entityType: 'PollingStation',
    entityId: item.id,
    ipAddress: getClientIp(req),
    description: `Updated Polling Station ${item.code} (${item.name}), active=${item.isActive}.`,
  });
  return res.json({ item });
});

adminAreasRouter.delete('/polling-stations/:id', requireAuth, requirePermission('system:manage'), async (req, res) => {
  const existing = await prisma.pollingStation.findUnique({
    where: { id: String(req.params.id) },
    include: { _count: { select: { members: true } } },
  });
  if (!existing) return res.status(404).json({ error: 'Polling Station not found.' });
  if (existing._count.members > 0) {
    return res.status(409).json({
      error: `Cannot delete Polling Station ${existing.code} (${existing.name}) because ${existing._count.members} member(s) are assigned.`,
    });
  }
  await prisma.pollingStation.update({ where: { id: existing.id }, data: { deletedAt: new Date(), isActive: false } });
  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: 'POLLING_STATION_DELETED',
    module: 'Administrative Areas',
    entityType: 'PollingStation',
    entityId: existing.id,
    ipAddress: getClientIp(req),
    description: `Archived Polling Station ${existing.code} (${existing.name}).`,
  });
  return res.json({ ok: true });
});

adminAreasRouter.get('/polling-stations/:id/members', requireAuth, async (req, res) => {
  const members = await prisma.member.findMany({
    where: { pollingStationId: String(req.params.id), deletedAt: null },
    orderBy: { membershipNo: 'asc' },
    select: { id: true, membershipNo: true, fullNameEn: true, fullNameSi: true, nic: true, mobile: true, status: true },
  });
  return res.json({ items: members.map((m) => ({ ...m, nicMasked: maskNic(m.nic) })) });
});

adminAreasRouter.post('/polling-stations/:id/assign-members', requireAuth, requirePermission('members:edit'), async (req, res) => {
  const schema = z.object({ memberIds: z.array(z.string()).min(1), remarks: z.string().optional().default('') });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Select at least one member.' });

  const ps = await prisma.pollingStation.findUnique({ where: { id: String(req.params.id) } });
  if (!ps) return res.status(404).json({ error: 'Polling Station not found.' });

  const members = await prisma.member.findMany({
    where: { id: { in: parsed.data.memberIds }, deletedAt: null },
    include: { pollingStation: { select: { name: true } } },
  });

  await prisma.$transaction(async (tx) => {
    for (const m of members) {
      await tx.member.update({ where: { id: m.id }, data: { pollingStationId: ps.id } });
      await tx.administrativeAssignmentHistory.create({
        data: {
          memberId: m.id,
          areaType: 'POLLING_STATION',
          previousAreaId: m.pollingStationId,
          previousAreaName: m.pollingStation?.name || null,
          newAreaId: ps.id,
          newAreaName: `${ps.code} - ${ps.name}`,
          assignedByUserId: req.auth!.userId,
          assignedByName: req.auth!.displayName,
          remarks: parsed.data.remarks || 'Assigned via Polling Station Management',
        },
      });
    }
  });

  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: 'POLLING_STATION_ASSIGN',
    module: 'Administrative Areas',
    entityType: 'PollingStation',
    entityId: ps.id,
    ipAddress: getClientIp(req),
    description: `Assigned ${members.length} member(s) to Polling Station ${ps.code} (${ps.name}).`,
  });
  return res.json({ ok: true, count: members.length });
});

// =========================================================================
// 4. ASSIGNMENT HISTORY & MEMBER LIST FOR PICKER
// =========================================================================
adminAreasRouter.get('/history', requireAuth, async (req, res) => {
  const memberId = req.query.memberId ? String(req.query.memberId) : undefined;
  const items = await prisma.administrativeAssignmentHistory.findMany({
    where: memberId ? { memberId } : undefined,
    orderBy: { createdAt: 'desc' },
    take: 100,
  include: { member: { select: { membershipNo: true, fullNameEn: true } } },
  });
  return res.json({ items });
});
