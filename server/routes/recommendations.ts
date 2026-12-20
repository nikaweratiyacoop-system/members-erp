import { Router } from 'express';
import { z } from 'zod';
import crypto from 'node:crypto';
import path from 'node:path';
import multer from 'multer';
import { prisma } from '../lib/prisma.js';
import { requireAuth, requirePermission, getClientIp } from '../middleware/auth.js';
import { writeAuditLog } from '../lib/audit.js';

export const recommendationsRouter = Router();

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, path.resolve(process.cwd(), 'uploads', 'documents')),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase().replace(/[^.a-z0-9]/g, '') || '.pdf';
      cb(null, `rec-${Date.now()}-${crypto.randomBytes(4).toString('hex')}${ext}`);
    },
  }),
  limits: { fileSize: 10 * 1024 * 1024 },
});

recommendationsRouter.get('/', requireAuth, requirePermission('members:view'), async (req, res) => {
  const recommenderType = req.query.recommenderType ? String(req.query.recommenderType) : '';
  const decision = req.query.decision ? String(req.query.decision) : '';
  const memberId = req.query.memberId ? String(req.query.memberId) : '';

  const items = await prisma.recommendation.findMany({
    where: {
      ...(recommenderType && recommenderType !== 'ALL' ? { recommenderType } : {}),
      ...(decision && decision !== 'ALL' ? { decision } : {}),
      ...(memberId ? { memberId } : {}),
    },
    orderBy: { createdAt: 'desc' },
    take: 200,
    include: {
      member: { select: { id: true, membershipNo: true, fullNameEn: true, gnDivision: true, serviceCenter: true, status: true } },
      officer: { select: { id: true, officerCode: true, fullNameEn: true, designation: true, institutionName: true } },
    },
  });

  return res.json({ items });
});

const createRecSchema = z.object({
  memberId: z.string().min(1),
  recommenderType: z.enum(['CHAIRMAN', 'SECRETARY', 'GN_OFFICER', 'WORKPLACE_HEAD']),
  officerId: z.string().optional().nullable(),
  officerName: z.string().trim().min(2),
  officerDesignation: z.string().trim().min(2),
  institutionName: z.string().trim().optional().default(''),
  recommendationDate: z.string().trim().min(4),
  remarks: z.string().trim().optional().default(''),
  decision: z.enum(['RECOMMENDED', 'APPROVED', 'PENDING', 'REJECTED']).default('RECOMMENDED'),
});

recommendationsRouter.post('/', requireAuth, requirePermission('registration:approve'), async (req, res) => {
  const parsed = createRecSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
  const d = parsed.data;

  const member = await prisma.member.findUnique({
    where: { id: d.memberId },
    include: { applications: { include: { workflow: true } } },
  });
  if (!member) return res.status(404).json({ error: 'Member not found.' });

  let workflowId = member.applications[0]?.workflow?.id;
  if (!workflowId) {
    const app = await prisma.membershipApplication.upsert({
      where: { memberId: member.id },
      create: { draftCode: member.membershipNo, memberId: member.id, status: member.status },
      update: {},
    });
    const wf = await prisma.approvalWorkflow.create({
      data: { applicationId: app.id, memberId: member.id, currentStage: 'GN_RECOMMENDATION' },
    });
    workflowId = wf.id;
  }

  const stageMap: Record<string, string> = {
    CHAIRMAN: 'FINAL_APPROVAL',
    SECRETARY: 'COMMITTEE_RECOMMENDATION',
    GN_OFFICER: 'GN_RECOMMENDATION',
    WORKPLACE_HEAD: 'WORKPLACE_RECOMMENDATION',
  };

  const rec = await prisma.recommendation.create({
    data: {
      workflowId,
      memberId: member.id,
      stage: stageMap[d.recommenderType],
      recommenderType: d.recommenderType,
      officerId: d.officerId || null,
      officerName: d.officerName,
      officerDesignation: d.officerDesignation,
      institutionName: d.institutionName || null,
      recommendationDate: d.recommendationDate,
      remarks: d.remarks || null,
      decision: d.decision,
      decidedByName: d.officerName,
      decidedAt: new Date(),
    },
    include: {
      member: { select: { id: true, membershipNo: true, fullNameEn: true } },
    },
  });

  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: 'RECOMMENDATION_RECORDED',
    module: 'Recommendations',
    entityType: 'Recommendation',
    entityId: rec.id,
    ipAddress: getClientIp(req),
    description: `Recorded ${d.recommenderType} recommendation by ${d.officerName} (${d.officerDesignation}) for ${member.membershipNo}.`,
  });

  return res.status(201).json({ recommendation: rec });
});

recommendationsRouter.post(
  '/:id/document',
  requireAuth,
  requirePermission('registration:approve'),
  upload.single('file'),
  async (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'Supporting document file is required.' });
    const rec = await prisma.recommendation.update({
      where: { id: String(req.params.id) },
      data: { documentPath: `/uploads/documents/${req.file.filename}` },
    });
    return res.json({ recommendation: rec });
  }
);

recommendationsRouter.get('/:id', requireAuth, requirePermission('members:view'), async (req, res) => {
  const rec = await prisma.recommendation.findUnique({
    where: { id: String(req.params.id) },
    include: {
      member: { select: { id: true, membershipNo: true, fullNameEn: true, gnDivision: true, serviceCenter: true } },
      officer: { select: { id: true, officerCode: true, fullNameEn: true, designation: true } },
    },
  });
  if (!rec) return res.status(404).json({ error: 'Recommendation not found.' });
  return res.json({ recommendation: rec });
});

recommendationsRouter.patch('/:id', requireAuth, requirePermission('members:edit'), async (req, res) => {
  const schema = z.object({
    recommenderType: z.enum(['CHAIRMAN', 'SECRETARY', 'GN_OFFICER', 'WORKPLACE_HEAD']).optional(),
    officerName: z.string().trim().min(2).optional(),
    officerDesignation: z.string().trim().min(2).optional(),
    institutionName: z.string().trim().optional().nullable(),
    recommendationDate: z.string().trim().optional(),
    remarks: z.string().trim().optional().nullable(),
    decision: z.enum(['RECOMMENDED', 'APPROVED', 'PENDING', 'REJECTED']).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
  const existing = await prisma.recommendation.findUnique({ where: { id: String(req.params.id) } });
  if (!existing) return res.status(404).json({ error: 'Recommendation not found.' });

  const updated = await prisma.recommendation.update({
    where: { id: existing.id },
    data: parsed.data,
  });

  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: 'RECOMMENDATION_UPDATED',
    module: 'Recommendations',
    entityType: 'Recommendation',
    entityId: updated.id,
    ipAddress: getClientIp(req),
    description: `Updated recommendation (${updated.officerName || updated.stage}) -> ${updated.decision}.`,
  });
  return res.json({ recommendation: updated });
});

recommendationsRouter.delete('/:id', requireAuth, requirePermission('members:delete'), async (req, res) => {
  const existing = await prisma.recommendation.findUnique({ where: { id: String(req.params.id) } });
  if (!existing) return res.status(404).json({ error: 'Recommendation not found.' });
  await prisma.recommendation.delete({ where: { id: existing.id } });
  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: 'RECOMMENDATION_DELETED',
    module: 'Recommendations',
    entityType: 'Recommendation',
    entityId: existing.id,
    ipAddress: getClientIp(req),
    description: `Deleted recommendation (${existing.officerName || existing.stage}).`,
  });
  return res.json({ ok: true });
});
