import { Router } from 'express';
import { z } from 'zod';
import crypto from 'node:crypto';
import path from 'node:path';
import multer from 'multer';
import { prisma } from '../lib/prisma.js';
import { requireAuth, requirePermission, getClientIp } from '../middleware/auth.js';
import { encryptSecret, maskNic, maskSecret, validateSriLankanNic } from '../lib/crypto.js';
import { writeAuditLog } from '../lib/audit.js';

export const membersRouter = Router();

const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);

const memberUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, file, cb) => {
      const sub = file.fieldname === 'photo' ? 'members' : 'documents';
      cb(null, path.resolve(process.cwd(), 'uploads', sub));
    },
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase().replace(/[^.a-z0-9]/g, '') || '.bin';
      cb(null, `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`);
    },
  }),
  limits: { fileSize: Number(process.env.UPLOAD_MAX_MB || 10) * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME.has(file.mimetype)) {
      return cb(new Error('Unsupported file type. Only JPG, PNG, WEBP, and PDF are allowed.'));
    }
    cb(null, true);
  },
});

async function generateNextMembershipNumber(): Promise<string> {
  const year = new Date().getFullYear();
  const prefix = `NKW-${year}-`;
  const existing = await prisma.member.findMany({
    where: { membershipNo: { startsWith: prefix } },
    select: { membershipNo: true },
  });
  let maxSeq = 412;
  for (const row of existing) {
    const seq = parseInt(row.membershipNo.slice(prefix.length), 10);
    if (!Number.isNaN(seq) && seq > maxSeq) maxSeq = seq;
  }
  return `${prefix}${String(maxSeq + 1).padStart(4, '0')}`;
}

function csvSafe(val: unknown): string {
  let s = String(val ?? '');
  if (/^[=+\-@]/.test(s)) s = "'" + s;
  return `"${s.replace(/"/g, '""')}"`;
}

membersRouter.get('/next-number', requireAuth, requirePermission('members:view'), async (_req, res) => {
  const membershipNo = await generateNextMembershipNumber();
  return res.json({ membershipNo });
});

membersRouter.get('/check-nic', requireAuth, requirePermission('members:view'), async (req, res) => {
  const rawNic = String(req.query.nic || '');
  const excludeId = req.query.excludeId ? String(req.query.excludeId) : undefined;
  const v = validateSriLankanNic(rawNic);
  if (!v.valid) {
    return res.json({ valid: false, duplicate: false, reason: v.reason });
  }
  const existing = await prisma.member.findFirst({
    where: {
      nic: v.normalized,
      ...(excludeId ? { id: { not: excludeId } } : {}),
    },
    select: { id: true, membershipNo: true, fullNameEn: true },
  });
  return res.json({
    valid: true,
    normalized: v.normalized,
    duplicate: Boolean(existing),
    existingMember: existing || null,
  });
});

membersRouter.get('/export/csv', requireAuth, requirePermission('members:export'), async (req, res) => {
  const status = req.query.status ? String(req.query.status) : undefined;
  const gn = req.query.gnDivision ? String(req.query.gnDivision) : undefined;
  const rows = await prisma.member.findMany({
    where: {
      ...(status && status !== 'ALL' ? { status } : {}),
      ...(gn && gn !== 'ALL' ? { gnDivision: gn } : {}),
    },
    orderBy: { membershipNo: 'desc' },
  });

  const header = ['Membership No', 'Full Name (EN)', 'Name (SI)', 'Name (TA)', 'NIC (Masked)', 'Mobile', 'GN Division', 'Category', 'Shares (LKR)', 'Status', 'Registration Date'];
  const lines = [header.map(csvSafe).join(',')];
  for (const r of rows) {
    lines.push([
      r.membershipNo,
      r.fullNameEn,
      r.fullNameSi || '',
      r.fullNameTa || '',
      maskNic(r.nic),
      r.mobile,
      r.gnDivision,
      r.category,
      r.totalSharesAmount,
      r.status,
      r.registrationDate,
    ].map(csvSafe).join(','));
  }

  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: 'EXPORT',
    module: 'Member Management',
    ipAddress: getClientIp(req),
    description: `Exported ${rows.length} member records to CSV.`,
  });

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="nikaweriya-members-export.csv"');
  return res.send('\uFEFF' + lines.join('\n'));
});

membersRouter.get('/', requireAuth, requirePermission('members:view'), async (req, res) => {
  const q = String(req.query.q || '').trim();
  const status = req.query.status ? String(req.query.status) : '';
  const gnDivision = req.query.gnDivision ? String(req.query.gnDivision) : '';
  const pollingStationId = req.query.pollingStationId ? String(req.query.pollingStationId) : '';
  const serviceCenter = req.query.serviceCenter ? String(req.query.serviceCenter) : '';
  const category = req.query.category ? String(req.query.category) : '';
  const gender = req.query.gender ? String(req.query.gender) : '';
  const profileStatus = req.query.profileStatus ? String(req.query.profileStatus) : '';
  const nicStatus = req.query.nicStatus ? String(req.query.nicStatus) : '';
  const gnStatus = req.query.gnStatus ? String(req.query.gnStatus) : '';
  const regFrom = req.query.regFrom ? String(req.query.regFrom) : '';
  const regTo = req.query.regTo ? String(req.query.regTo) : '';
  const minSharesRaw = req.query.minShares !== undefined && req.query.minShares !== '' ? Number(req.query.minShares) : NaN;
  const maxSharesRaw = req.query.maxShares !== undefined && req.query.maxShares !== '' ? Number(req.query.maxShares) : NaN;
  const updatedOnly = req.query.updatedOnly === 'true';
  const lostOnly = req.query.lostOnly === 'true';
  const archivedOnly = req.query.archivedOnly === 'true';
  const sort = String(req.query.sort || 'newest');
  const page = Math.max(1, Number(req.query.page || 1));
  const limit = Math.min(100, Math.max(1, Number(req.query.limit || 20)));

  const andClauses: Array<Record<string, unknown>> = [];
  if (nicStatus === 'MISSING') {
    andClauses.push({ nic: { startsWith: 'NO-NIC' } });
  } else if (nicStatus === 'VALID') {
    andClauses.push({ NOT: { nic: { startsWith: 'NO-NIC' } } });
  }
  if (gnStatus === 'UNASSIGNED') {
    andClauses.push({ OR: [{ gnDivision: '' }, { gnDivision: 'Unassigned' }] });
  } else if (gnStatus === 'ASSIGNED') {
    andClauses.push({ NOT: { OR: [{ gnDivision: '' }, { gnDivision: 'Unassigned' }] } });
  }
  if (regFrom || regTo) {
    andClauses.push({
      registrationDate: {
        ...(regFrom ? { gte: regFrom } : {}),
        ...(regTo ? { lte: regTo } : {}),
      },
    });
  }
  if (!Number.isNaN(minSharesRaw) || !Number.isNaN(maxSharesRaw)) {
    andClauses.push({
      shareCount: {
        ...(!Number.isNaN(minSharesRaw) ? { gte: minSharesRaw } : {}),
        ...(!Number.isNaN(maxSharesRaw) ? { lte: maxSharesRaw } : {}),
      },
    });
  }

  const where: Record<string, unknown> = {
    deletedAt: archivedOnly ? { not: null } : null,
    ...(lostOnly ? { lossDate: { not: null } } : {}),
    ...(q
      ? {
          OR: [
            { fullNameEn: { contains: q } },
            { nameWithInitialsEn: { contains: q } },
            { nameWithInitialsSi: { contains: q } },
            { fullNameSi: { contains: q } },
            { fullNameTa: { contains: q } },
            { membershipNo: { contains: q } },
            { nic: { contains: q } },
            { mobile: { contains: q } },
            { whatsapp: { contains: q } },
            { address: { contains: q } },
            { gnDivision: { contains: q } },
            { serviceCenter: { contains: q } },
            { pollingStation: { is: { name: { contains: q } } } },
            { pollingStation: { is: { nameSi: { contains: q } } } },
          ],
        }
      : {}),
    ...(status && status !== 'ALL' ? { status } : {}),
    ...(gnDivision && gnDivision !== 'ALL' ? { gnDivision } : {}),
    ...(pollingStationId && pollingStationId !== 'ALL'
      ? pollingStationId === 'UNASSIGNED'
        ? { pollingStationId: null }
        : { pollingStationId }
      : {}),
    ...(serviceCenter && serviceCenter !== 'ALL' ? { serviceCenter } : {}),
    ...(category && category !== 'ALL' ? { category } : {}),
    ...(gender && gender !== 'ALL' ? { gender } : {}),
    ...(updatedOnly || profileStatus === 'UPDATED' ? { isUpdatedProfile: true } : {}),
    ...(profileStatus === 'NOT_UPDATED' ? { isUpdatedProfile: false } : {}),
    ...(andClauses.length > 0 ? { AND: andClauses } : {}),
  };

  const orderBy =
    sort === 'memberNo'
      ? { membershipNo: 'asc' as const }
      : sort === 'name'
      ? { fullNameEn: 'asc' as const }
      : sort === 'nameDesc'
      ? { fullNameEn: 'desc' as const }
      : sort === 'shares'
      ? { shareCount: 'desc' as const }
      : sort === 'regDateDesc'
      ? { registrationDate: 'desc' as const }
      : sort === 'regDateAsc'
      ? { registrationDate: 'asc' as const }
      : sort === 'oldest'
      ? { createdAt: 'asc' as const }
      : sort === 'updated'
      ? { updatedAt: 'desc' as const }
      : { createdAt: 'desc' as const };

  const [total, items, statusCounts] = await Promise.all([
    prisma.member.count({ where }),
    prisma.member.findMany({
      where,
      orderBy,
      skip: (page - 1) * limit,
      take: limit,
      include: {
        assignedOfficer: { select: { id: true, officerCode: true, fullNameEn: true } },
        pollingStation: { select: { id: true, code: true, name: true, nameSi: true } },
        qrIdentifiers: { where: { status: 'ACTIVE' }, take: 1 },
      },
    }),
    prisma.member.groupBy({ by: ['status'], _count: true }),
  ]);

  return res.json({
    items: items.map((m) => ({
      ...m,
      nicMasked: maskNic(m.nic),
      activeQrToken: m.qrIdentifiers[0]?.qrToken ?? null,
    })),
    total,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(total / limit)),
    statusCounts: Object.fromEntries(statusCounts.map((s) => [s.status, s._count])),
  });
});

const successorSchema = z.object({
  fullName: z.string().trim().min(2),
  relationship: z.string().trim().min(2),
  nic: z.string().trim().optional().default(''),
  mobile: z.string().trim().optional().default(''),
  address: z.string().trim().optional().default(''),
  sharePercentage: z.number().int().min(1).max(100).optional().default(100),
});

const createMemberSchema = z.object({
  membershipNo: z.string().trim().optional(),
  fullNameEn: z.string().trim().min(2, 'Full Name (English) is required'),
  nameWithInitialsEn: z.string().trim().optional().default(''),
  nameWithInitialsSi: z.string().trim().optional().default(''),
  fullNameSi: z.string().trim().optional().default(''),
  fullNameTa: z.string().trim().optional().default(''),
  nic: z.string().trim().min(9, 'NIC Number is required'),
  dob: z.string().trim().min(4, 'Date of Birth is required'),
  gender: z.enum(['Male', 'Female', 'Other']).default('Male'),
  civilStatus: z.string().trim().optional().default('Married'),
  address: z.string().trim().min(3, 'Permanent Address is required'),
  province: z.string().trim().optional().default('North Western'),
  district: z.string().trim().optional().default('Kurunegala'),
  divisionalSecretariat: z.string().trim().optional().default('Nikaweratiya'),
  gnDivision: z.string().trim().min(2, 'GN Division is required'),
  serviceCenter: z.string().trim().optional().default('Nikaweriya Head Office'),
  village: z.string().trim().optional().default(''),
  mobile: z.string().trim().min(9, 'Mobile Number is required'),
  whatsapp: z.string().trim().optional().default(''),
  email: z.string().trim().optional().default(''),
  emergencyContact: z.string().trim().optional().default(''),
  category: z.string().trim().default('Ordinary Member — Class A'),
  registrationDate: z.string().trim().optional(),
  shareCount: z.number().int().min(1).default(1),
  initialSharesLkr: z.number().min(0).default(500),
  remarks: z.string().trim().optional().default(''),
  bankName: z.string().trim().optional().default(''),
  bankBranch: z.string().trim().optional().default(''),
  bankAccountHolder: z.string().trim().optional().default(''),
  bankAccountNumber: z.string().trim().optional().default(''),
  lossDate: z.string().trim().optional().default(''),
  lossReason: z.string().trim().optional().default(''),
  lossRemarks: z.string().trim().optional().default(''),
  assignedOfficerId: z.string().trim().optional().nullable(),
  gnDivisionId: z.string().trim().optional().nullable(),
  signatureDataUrl: z.string().optional().nullable(),
  saveAsDraft: z.boolean().default(false),
  requireOfficerReview: z.boolean().default(true),
  requireGnRecommendation: z.boolean().default(true),
  requireCommitteeRecommendation: z.boolean().default(true),
  requireBoardApproval: z.boolean().default(true),
  aiExtractionId: z.string().optional().nullable(),
  successors: z.array(successorSchema).optional().default([]),
});

membersRouter.post('/', requireAuth, requirePermission('members:create'), async (req, res) => {
  const parsed = createMemberSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid member registration payload' });
  }
  const d = parsed.data;
  const nicCheck = validateSriLankanNic(d.nic);
  if (!nicCheck.valid) {
    return res.status(400).json({ error: nicCheck.reason });
  }

  const dupNic = await prisma.member.findUnique({ where: { nic: nicCheck.normalized } });
  if (dupNic) {
    return res.status(409).json({
      error: `Duplicate NIC detected. Member ${dupNic.membershipNo} (${dupNic.fullNameEn}) already exists with this NIC.`,
    });
  }

  const membershipNo = d.membershipNo && /^NKW-\d{4}-\d{4,}$/.test(d.membershipNo)
    ? d.membershipNo
    : await generateNextMembershipNumber();

  const dupNo = await prisma.member.findUnique({ where: { membershipNo } });
  if (dupNo) {
    return res.status(409).json({ error: `Membership number ${membershipNo} already exists.` });
  }

  let resolvedGnId = d.gnDivisionId || null;
  if (!resolvedGnId && d.gnDivision) {
    const codePart = d.gnDivision.split('-')[0]?.trim();
    const matchedGn = await prisma.gnDivision.findFirst({
      where: {
        OR: [
          ...(codePart ? [{ code: codePart }] : []),
          { name: d.gnDivision.trim() },
        ],
      },
      select: { id: true },
    });
    if (matchedGn) resolvedGnId = matchedGn.id;
  }

  const regDate = d.registrationDate || new Date().toISOString().slice(0, 10);
  const initialStatus = d.saveAsDraft ? 'DRAFT' : 'OFFICER_REVIEW';

  const result = await prisma.$transaction(async (tx) => {
    const member = await tx.member.create({
      data: {
        membershipNo,
        fullNameEn: d.fullNameEn,
        nameWithInitialsEn: d.nameWithInitialsEn || d.fullNameEn,
        nameWithInitialsSi: d.nameWithInitialsSi || d.fullNameSi || null,
        fullNameSi: d.fullNameSi || null,
        fullNameTa: d.fullNameTa || null,
        nic: nicCheck.normalized,
        dob: d.dob,
        gender: d.gender,
        civilStatus: d.civilStatus || 'Married',
        address: d.address,
        province: d.province || 'North Western',
        district: d.district || 'Kurunegala',
        divisionalSecretariat: d.divisionalSecretariat || 'Nikaweratiya',
        gnDivision: d.gnDivision,
        gnDivisionId: resolvedGnId,
        serviceCenter: d.serviceCenter || 'Nikaweriya Head Office',
        village: d.village || null,
        mobile: d.mobile,
        whatsapp: d.whatsapp || d.mobile,
        email: d.email || null,
        emergencyContact: d.emergencyContact || null,
        category: d.category,
        status: initialStatus,
        registrationDate: regDate,
        shareCount: d.shareCount || 1,
        totalSharesAmount: d.initialSharesLkr,
        remarks: d.remarks || null,
        bankName: d.bankName || null,
        bankBranch: d.bankBranch || null,
        bankAccountHolder: d.bankAccountHolder || null,
        bankAccountEncrypted: d.bankAccountNumber ? encryptSecret(d.bankAccountNumber) : null,
        bankAccountMasked: d.bankAccountNumber ? maskSecret(d.bankAccountNumber) : null,
        lossDate: d.lossDate || null,
        lossReason: d.lossReason || null,
        lossRemarks: d.lossRemarks || null,
        signatureDataUrl: d.signatureDataUrl || null,
        assignedOfficerId: d.assignedOfficerId || req.auth!.officerId || null,
        createdByUserId: req.auth!.userId,
      },
    });

    if (d.successors.length > 0) {
      await tx.memberSuccessor.createMany({
        data: d.successors.map((s) => ({
          memberId: member.id,
          fullName: s.fullName,
          relationship: s.relationship,
          nic: s.nic || null,
          mobile: s.mobile || null,
          address: s.address || d.address,
          sharePercentage: s.sharePercentage ?? 100,
        })),
      });
    }

    if (d.initialSharesLkr > 0) {
      await tx.shareContribution.create({
        data: {
          memberId: member.id,
          receiptNo: `RCP-${membershipNo.replace('NKW-', '')}`,
          contributionDate: regDate,
          amountLkr: d.initialSharesLkr,
          shareUnits: Math.max(1, Math.floor(d.initialSharesLkr / 500)),
          paymentMethod: 'Cash',
          remarks: 'Initial share deposit at registration',
          recordedByUserId: req.auth!.userId,
        },
      });
    }

    const app = await tx.membershipApplication.create({
      data: {
        draftCode: membershipNo,
        memberId: member.id,
        currentStep: 6,
        status: initialStatus,
        requireOfficerReview: d.requireOfficerReview,
        requireGnRecommendation: d.requireGnRecommendation,
        requireCommitteeRecommendation: d.requireCommitteeRecommendation,
        requireBoardApproval: d.requireBoardApproval,
        aiExtractionId: d.aiExtractionId || null,
        submittedAt: d.saveAsDraft ? null : new Date(),
        createdByUserId: req.auth!.userId,
      },
    });

    const wf = await tx.approvalWorkflow.create({
      data: {
        applicationId: app.id,
        memberId: member.id,
        currentStage: 'OFFICER_REVIEW',
        status: d.saveAsDraft ? 'DRAFT' : 'IN_PROGRESS',
      },
    });

    await tx.recommendation.createMany({
      data: [
        { workflowId: wf.id, memberId: member.id, stage: 'OFFICER_REVIEW', decision: 'PENDING' },
        { workflowId: wf.id, memberId: member.id, stage: 'GN_RECOMMENDATION', decision: 'PENDING' },
        { workflowId: wf.id, memberId: member.id, stage: 'COMMITTEE_RECOMMENDATION', decision: 'PENDING' },
        { workflowId: wf.id, memberId: member.id, stage: 'FINAL_APPROVAL', decision: 'PENDING' },
      ],
    });

    await tx.memberStatusHistory.create({
      data: {
        memberId: member.id,
        fromStatus: null,
        toStatus: initialStatus,
        reason: d.saveAsDraft ? 'Saved registration draft' : 'Submitted for Officer Review',
        changedBy: req.auth!.displayName,
      },
    });

    if (d.aiExtractionId) {
      await tx.aiExtraction.update({
        where: { id: d.aiExtractionId },
        data: { status: 'CONFIRMED', confirmedMemberId: member.id, reviewedByUserId: req.auth!.userId, reviewedAt: new Date() },
      });
    }

    if (!d.saveAsDraft) {
      await tx.notification.create({
        data: {
          category: 'APPROVAL',
          priority: 'HIGH',
          title: `New Application Submitted: ${member.membershipNo}`,
          message: `${member.fullNameEn} (${member.gnDivision}) is awaiting Officer Review.`,
          linkUrl: `/members/${member.id}`,
        },
      });
    }

    return member;
  });

  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: d.saveAsDraft ? 'MEMBER_DRAFT_CREATED' : 'MEMBER_SUBMITTED',
    module: 'Member Registration',
    entityType: 'Member',
    entityId: result.id,
    ipAddress: getClientIp(req),
    description: `${d.saveAsDraft ? 'Saved draft' : 'Submitted application'} ${result.membershipNo} for ${result.fullNameEn}.`,
  });

  return res.status(201).json({ member: result });
});

membersRouter.get('/documents/all', requireAuth, requirePermission('documents_qr:view'), async (req, res) => {
  const q = String(req.query.q || '').trim();
  const docType = req.query.docType ? String(req.query.docType) : '';
  const docs = await prisma.membershipDocument.findMany({
    where: {
      ...(docType && docType !== 'ALL' ? { docType } : {}),
      ...(q
        ? {
            OR: [
              { fileName: { contains: q } },
              { docType: { contains: q } },
              { member: { fullNameEn: { contains: q } } },
              { member: { membershipNo: { contains: q } } },
            ],
          }
        : {}),
    },
    orderBy: { createdAt: 'desc' },
    take: 150,
    include: {
      member: { select: { id: true, membershipNo: true, fullNameEn: true, gnDivision: true } },
    },
  });
  return res.json({ items: docs });
});

membersRouter.get('/:id', requireAuth, requirePermission('members:view'), async (req, res) => {
  const member = await prisma.member.findUnique({
    where: { id: String(req.params.id) },
    include: {
      assignedOfficer: { select: { id: true, officerCode: true, fullNameEn: true, designation: true } },
      electoralDivision: { select: { id: true, code: true, name: true } },
      gnDivisionRef: { select: { id: true, code: true, name: true } },
      pollingStation: { select: { id: true, code: true, name: true } },
      assignmentHistory: { orderBy: { createdAt: 'desc' }, take: 30 },
      successors: { orderBy: { createdAt: 'asc' } },
      documents: { orderBy: { createdAt: 'desc' } },
      shareContributions: { orderBy: { createdAt: 'desc' } },
      qrIdentifiers: { orderBy: { issuedAt: 'desc' } },
      statusHistory: { orderBy: { createdAt: 'desc' } },
      modificationLogs: { orderBy: { createdAt: 'desc' }, take: 50 },
      applications: {
        include: {
          workflow: {
            include: {
              recommendations: { orderBy: { createdAt: 'asc' } },
            },
          },
        },
      },
    },
  });

  if (!member) return res.status(404).json({ error: 'Member not found.' });
  const canSeeBank =
    req.auth!.permissions.includes('finance:manage') ||
    req.auth!.permissions.includes('finance:edit') ||
    req.auth!.permissions.includes('system:manage');
  return res.json({
    member: {
      ...member,
      nicMasked: maskNic(member.nic),
      bankAccountEncrypted: undefined,
      bankName: canSeeBank ? member.bankName : 'Restricted',
      bankBranch: canSeeBank ? member.bankBranch : 'Restricted',
      bankAccountHolder: canSeeBank ? member.bankAccountHolder : 'Restricted',
      bankAccountMasked: canSeeBank ? member.bankAccountMasked : 'Restricted',
    },
  });
});

const updateMemberSchema = z.object({
  fullNameEn: z.string().trim().min(2).optional(),
  nameWithInitialsEn: z.string().trim().optional().nullable(),
  nameWithInitialsSi: z.string().trim().optional().nullable(),
  fullNameSi: z.string().trim().optional().nullable(),
  fullNameTa: z.string().trim().optional().nullable(),
  nic: z.string().trim().optional(),
  dob: z.string().trim().optional(),
  gender: z.enum(['Male', 'Female', 'Other']).optional(),
  civilStatus: z.string().trim().optional(),
  address: z.string().trim().min(3).optional(),
  province: z.string().trim().optional(),
  district: z.string().trim().optional(),
  divisionalSecretariat: z.string().trim().optional(),
  gnDivision: z.string().trim().min(2).optional(),
  electoralDivisionId: z.string().trim().optional().nullable(),
  gnDivisionId: z.string().trim().optional().nullable(),
  pollingStationId: z.string().trim().optional().nullable(),
  serviceCenter: z.string().trim().optional(),
  village: z.string().trim().optional().nullable(),
  mobile: z.string().trim().min(9).optional(),
  whatsapp: z.string().trim().optional().nullable(),
  email: z.string().trim().optional().nullable(),
  emergencyContact: z.string().trim().optional().nullable(),
  category: z.string().trim().optional(),
  shareCount: z.number().int().min(1).optional(),
  remarks: z.string().trim().optional().nullable(),
  bankName: z.string().trim().optional().nullable(),
  bankBranch: z.string().trim().optional().nullable(),
  bankAccountHolder: z.string().trim().optional().nullable(),
  bankAccountNumber: z.string().trim().optional().nullable(),
  lossDate: z.string().trim().optional().nullable(),
  lossReason: z.string().trim().optional().nullable(),
  lossRemarks: z.string().trim().optional().nullable(),
  assignedOfficerId: z.string().trim().optional().nullable(),
  signatureDataUrl: z.string().optional().nullable(),
  markUpdatedProfile: z.boolean().optional(),
});

membersRouter.patch('/:id', requireAuth, requirePermission('members:edit'), async (req, res) => {
  const existing = await prisma.member.findUnique({ where: { id: String(req.params.id) } });
  if (!existing) return res.status(404).json({ error: 'Member not found.' });

  const parsed = updateMemberSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid update payload' });
  }
  const { bankAccountNumber, markUpdatedProfile, ...rest } = parsed.data;
  const dataToSave: Record<string, unknown> = { ...rest };

  if (rest.gnDivisionId === '') {
    dataToSave.gnDivisionId = null;
  }
  if (rest.gnDivision && !dataToSave.gnDivisionId) {
    const codeMatch = rest.gnDivision.match(/^(\d+)\s*-/);
    const matchedGn = await prisma.gnDivision.findFirst({
      where: codeMatch
        ? { code: codeMatch[1], deletedAt: null }
        : { OR: [{ name: rest.gnDivision }, { nameSi: rest.gnDivision }], deletedAt: null },
      select: { id: true },
    });
    if (matchedGn) dataToSave.gnDivisionId = matchedGn.id;
  }

  if (rest.nic) {
    const check = validateSriLankanNic(rest.nic);
    if (!check.valid) return res.status(400).json({ error: check.reason });
    if (check.normalized !== existing.nic) {
      const dup = await prisma.member.findUnique({ where: { nic: check.normalized } });
      if (dup) return res.status(409).json({ error: `NIC already belongs to ${dup.membershipNo}.` });
      dataToSave.nic = check.normalized;
    }
  }

  if (bankAccountNumber && !bankAccountNumber.includes('••••')) {
    dataToSave.bankAccountEncrypted = encryptSecret(bankAccountNumber);
    dataToSave.bankAccountMasked = maskSecret(bankAccountNumber);
  }

  // Record field-level modification history
  const mods: Array<{ fieldName: string; previousValue: string | null; newValue: string | null }> = [];
  for (const [k, newVal] of Object.entries(dataToSave)) {
    if (k === 'bankAccountEncrypted') continue;
    const prevVal = (existing as Record<string, unknown>)[k];
    const pStr = prevVal == null ? '' : String(prevVal);
    const nStr = newVal == null ? '' : String(newVal);
    if (pStr !== nStr) {
      mods.push({
        fieldName: k,
        previousValue: k === 'signatureDataUrl' ? '[Signature]' : pStr.slice(0, 200),
        newValue: k === 'signatureDataUrl' ? '[Updated Signature]' : nStr.slice(0, 200),
      });
    }
  }

  dataToSave.isUpdatedProfile = markUpdatedProfile !== false;
  dataToSave.lastProfileUpdatedAt = new Date();
  dataToSave.updatedByUserId = req.auth!.userId;

  const updated = await prisma.$transaction(async (tx) => {
    const u = await tx.member.update({
      where: { id: existing.id },
      data: dataToSave,
    });
    if (mods.length > 0) {
      await tx.memberModificationLog.createMany({
        data: mods.map((m) => ({
          memberId: existing.id,
          changedByUserId: req.auth!.userId,
          changedByName: req.auth!.displayName,
          fieldName: m.fieldName,
          previousValue: m.previousValue,
          newValue: m.newValue,
        })),
      });
    }
    return u;
  });

  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: 'MEMBER_UPDATE',
    module: 'Member Management',
    entityType: 'Member',
    entityId: updated.id,
    ipAddress: getClientIp(req),
    description: `Updated ${mods.length} field(s) on ${updated.membershipNo} (${updated.fullNameEn}).`,
  });

  return res.json({ member: { ...updated, bankAccountEncrypted: undefined } });
});

membersRouter.post('/:id/mark-profile-updated', requireAuth, requirePermission('members:edit'), async (req, res) => {
  const existing = await prisma.member.findUnique({ where: { id: String(req.params.id) } });
  if (!existing) return res.status(404).json({ error: 'Member not found.' });

  if (existing.isUpdatedProfile) {
    return res.json({
      ok: true,
      alreadyUpdated: true,
      message: 'Personal profile is already marked as updated.',
      member: {
        id: existing.id,
        isUpdatedProfile: existing.isUpdatedProfile,
        lastProfileUpdatedAt: existing.lastProfileUpdatedAt,
        updatedByUserId: existing.updatedByUserId,
      },
    });
  }

  const now = new Date();
  const updatedCount = await prisma.$transaction(async (tx) => {
    const resUpdate = await tx.member.updateMany({
      where: { id: existing.id, isUpdatedProfile: false },
      data: {
        isUpdatedProfile: true,
        lastProfileUpdatedAt: now,
        updatedByUserId: req.auth!.userId,
      },
    });
    if (resUpdate.count === 0) return 0;

    await tx.memberModificationLog.create({
      data: {
        memberId: existing.id,
        changedByUserId: req.auth!.userId,
        changedByName: req.auth!.displayName,
        fieldName: 'isUpdatedProfile',
        previousValue: 'false',
        newValue: 'true',
      },
    });
    return 1;
  });

  if (updatedCount === 0) {
    const latest = await prisma.member.findUnique({ where: { id: existing.id } });
    return res.json({
      ok: true,
      alreadyUpdated: true,
      message: 'Personal profile is already marked as updated.',
      member: latest
        ? {
            id: latest.id,
            isUpdatedProfile: latest.isUpdatedProfile,
            lastProfileUpdatedAt: latest.lastProfileUpdatedAt,
            updatedByUserId: latest.updatedByUserId,
          }
        : null,
    });
  }

  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: 'MEMBER_PROFILE_MARKED_UPDATED',
    module: 'Member Management',
    entityType: 'Member',
    entityId: existing.id,
    ipAddress: getClientIp(req),
    description: `Marked personal profile updated for ${existing.membershipNo} (${existing.fullNameEn}).`,
  });

  const updated = await prisma.member.findUnique({ where: { id: existing.id } });
  return res.json({
    ok: true,
    alreadyUpdated: false,
    message: 'Personal profile update status saved successfully.',
    member: updated
      ? {
          id: updated.id,
          isUpdatedProfile: updated.isUpdatedProfile,
          lastProfileUpdatedAt: updated.lastProfileUpdatedAt,
          updatedByUserId: updated.updatedByUserId,
        }
      : null,
  });
});

membersRouter.post(
  '/:id/photo',
  requireAuth,
  requirePermission('members:edit'),
  memberUpload.single('photo'),
  async (req, res) => {
    const member = await prisma.member.findUnique({ where: { id: String(req.params.id) } });
    if (!member) return res.status(404).json({ error: 'Member not found.' });
    if (!req.file) return res.status(400).json({ error: 'Photo file is required.' });

    const photoPath = `/uploads/members/${req.file.filename}`;
    await prisma.member.update({ where: { id: member.id }, data: { photoPath } });

    await writeAuditLog({
      actorUserId: req.auth!.userId,
      actorName: req.auth!.displayName,
      actorRole: req.auth!.roleName,
      action: 'PHOTO_UPLOAD',
      module: 'Member Management',
      entityType: 'Member',
      entityId: member.id,
      ipAddress: getClientIp(req),
      description: `Uploaded photograph for ${member.membershipNo}.`,
    });

    return res.json({ photoPath });
  }
);

membersRouter.post(
  '/:id/documents',
  requireAuth,
  requirePermission('documents_qr:create'),
  memberUpload.single('file'),
  async (req, res) => {
    const member = await prisma.member.findUnique({ where: { id: String(req.params.id) } });
    if (!member) return res.status(404).json({ error: 'Member not found.' });
    if (!req.file) return res.status(400).json({ error: 'Document file is required.' });

    const doc = await prisma.membershipDocument.create({
      data: {
        memberId: member.id,
        docType: String(req.body.docType || 'Supporting Document'),
        fileName: req.file.originalname,
        filePath: `/uploads/documents/${req.file.filename}`,
        mimeType: req.file.mimetype,
        fileSize: req.file.size,
        uploadedByUserId: req.auth!.userId,
      },
    });

    await writeAuditLog({
      actorUserId: req.auth!.userId,
      actorName: req.auth!.displayName,
      actorRole: req.auth!.roleName,
      action: 'DOCUMENT_UPLOAD',
      module: 'Member Documents',
      entityType: 'Member',
      entityId: member.id,
      ipAddress: getClientIp(req),
      description: `Uploaded ${doc.docType} (${doc.fileName}) for ${member.membershipNo}.`,
    });

    return res.status(201).json({ document: doc });
  }
);

membersRouter.patch('/:id/documents/:docId', requireAuth, requirePermission('documents_qr:edit'), async (req, res) => {
  const schema = z.object({
    docType: z.string().trim().min(2).optional(),
    fileName: z.string().trim().min(2).optional(),
    verified: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
  const existing = await prisma.membershipDocument.findFirst({
    where: { id: String(req.params.docId), memberId: String(req.params.id) },
  });
  if (!existing) return res.status(404).json({ error: 'Document not found.' });
  const updated = await prisma.membershipDocument.update({ where: { id: existing.id }, data: parsed.data });
  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: 'DOCUMENT_UPDATE',
    module: 'Member Documents',
    entityType: 'MembershipDocument',
    entityId: updated.id,
    ipAddress: getClientIp(req),
    description: `Updated document metadata ${updated.fileName} (${updated.docType}).`,
  });
  return res.json({ document: updated });
});

membersRouter.delete('/:id/documents/:docId', requireAuth, requirePermission('documents_qr:delete'), async (req, res) => {
  const doc = await prisma.membershipDocument.findFirst({
    where: { id: String(req.params.docId), memberId: String(req.params.id) },
  });
  if (!doc) return res.status(404).json({ error: 'Document not found.' });
  await prisma.membershipDocument.delete({ where: { id: doc.id } });
  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: 'DOCUMENT_DELETE',
    module: 'Member Documents',
    entityType: 'MembershipDocument',
    entityId: doc.id,
    ipAddress: getClientIp(req),
    description: `Deleted document ${doc.fileName} (${doc.docType}).`,
  });
  return res.json({ ok: true });
});

membersRouter.delete('/:id/photo', requireAuth, requirePermission('members:edit'), async (req, res) => {
  const member = await prisma.member.findUnique({ where: { id: String(req.params.id) } });
  if (!member) return res.status(404).json({ error: 'Member not found.' });
  await prisma.$transaction([
    prisma.member.update({ where: { id: member.id }, data: { photoPath: null, updatedByUserId: req.auth!.userId } }),
    prisma.memberModificationLog.create({
      data: {
        memberId: member.id,
        changedByUserId: req.auth!.userId,
        changedByName: req.auth!.displayName,
        fieldName: 'photoPath',
        previousValue: member.photoPath || '[Photo]',
        newValue: null,
      },
    }),
  ]);
  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: 'PHOTO_DELETE',
    module: 'Member Management',
    entityType: 'Member',
    entityId: member.id,
    ipAddress: getClientIp(req),
    description: `Removed photograph for ${member.membershipNo}.`,
  });
  return res.json({ ok: true });
});

membersRouter.delete('/:id/signature', requireAuth, requirePermission('members:edit'), async (req, res) => {
  const member = await prisma.member.findUnique({ where: { id: String(req.params.id) } });
  if (!member) return res.status(404).json({ error: 'Member not found.' });
  await prisma.member.update({ where: { id: member.id }, data: { signatureDataUrl: null, updatedByUserId: req.auth!.userId } });
  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: 'SIGNATURE_DELETE',
    module: 'Member Management',
    entityType: 'Member',
    entityId: member.id,
    ipAddress: getClientIp(req),
    description: `Removed digital signature for ${member.membershipNo}.`,
  });
  return res.json({ ok: true });
});

membersRouter.delete('/:id/thumbprint', requireAuth, requirePermission('members:edit'), async (req, res) => {
  const member = await prisma.member.findUnique({ where: { id: String(req.params.id) } });
  if (!member) return res.status(404).json({ error: 'Member not found.' });
  await prisma.member.update({ where: { id: member.id }, data: { thumbprintPath: null, updatedByUserId: req.auth!.userId } });
  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: 'THUMBPRINT_DELETE',
    module: 'Member Management',
    entityType: 'Member',
    entityId: member.id,
    ipAddress: getClientIp(req),
    description: `Removed thumbprint scan for ${member.membershipNo}.`,
  });
  return res.json({ ok: true });
});

membersRouter.delete('/:id/bank-document', requireAuth, requirePermission('members:edit'), async (req, res) => {
  const member = await prisma.member.findUnique({ where: { id: String(req.params.id) } });
  if (!member) return res.status(404).json({ error: 'Member not found.' });
  await prisma.member.update({ where: { id: member.id }, data: { bankDocumentPath: null, updatedByUserId: req.auth!.userId } });
  return res.json({ ok: true });
});

membersRouter.post(
  '/:id/thumbprint',
  requireAuth,
  requirePermission('members:edit'),
  memberUpload.single('file'),
  async (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'Thumbprint image is required.' });
    const thumbprintPath = `/uploads/documents/${req.file.filename}`;
    await prisma.member.update({ where: { id: String(req.params.id) }, data: { thumbprintPath } });
    return res.json({ thumbprintPath });
  }
);

membersRouter.post(
  '/:id/bank-document',
  requireAuth,
  requirePermission('members:edit'),
  memberUpload.single('file'),
  async (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'Bank document file is required.' });
    const bankDocumentPath = `/uploads/documents/${req.file.filename}`;
    await prisma.member.update({ where: { id: String(req.params.id) }, data: { bankDocumentPath } });
    return res.json({ bankDocumentPath });
  }
);

membersRouter.post('/:id/successors', requireAuth, requirePermission('members:edit'), async (req, res) => {
  const member = await prisma.member.findUnique({ where: { id: String(req.params.id) } });
  if (!member) return res.status(404).json({ error: 'Member not found.' });
  const parsed = successorSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });

  const successor = await prisma.memberSuccessor.create({
    data: { memberId: member.id, ...parsed.data },
  });
  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: 'SUCCESSOR_ADDED',
    module: 'Member Management',
    entityType: 'Member',
    entityId: member.id,
    ipAddress: getClientIp(req),
    description: `Added successor ${successor.fullName} (${successor.relationship}) to ${member.membershipNo}.`,
  });
  return res.status(201).json({ successor });
});

membersRouter.patch('/:id/successors/:sid', requireAuth, requirePermission('members:edit'), async (req, res) => {
  const existing = await prisma.memberSuccessor.findFirst({ where: { id: String(req.params.sid), memberId: String(req.params.id) } });
  if (!existing) return res.status(404).json({ error: 'Successor not found.' });
  const parsed = successorSchema.partial().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
  const updated = await prisma.memberSuccessor.update({ where: { id: existing.id }, data: parsed.data });
  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: 'SUCCESSOR_UPDATED',
    module: 'Member Management',
    entityType: 'Member',
    entityId: String(req.params.id),
    ipAddress: getClientIp(req),
    description: `Updated successor ${updated.fullName} (${updated.relationship}).`,
  });
  return res.json({ successor: updated });
});

membersRouter.delete('/:id/successors/:sid', requireAuth, requirePermission('members:edit'), async (req, res) => {
  const s = await prisma.memberSuccessor.findFirst({ where: { id: String(req.params.sid), memberId: String(req.params.id) } });
  if (!s) return res.status(404).json({ error: 'Successor not found.' });
  await prisma.memberSuccessor.delete({ where: { id: s.id } });
  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: 'SUCCESSOR_DELETED',
    module: 'Member Management',
    entityType: 'Member',
    entityId: String(req.params.id),
    ipAddress: getClientIp(req),
    description: `Deleted successor ${s.fullName} (${s.relationship}).`,
  });
  return res.json({ ok: true });
});

const shareSchema = z.object({
  amountLkr: z.number().positive(),
  contributionDate: z.string().trim().min(4).optional(),
  paymentMethod: z.string().trim().default('Cash'),
  remarks: z.string().trim().optional().default(''),
});

membersRouter.post('/:id/shares', requireAuth, requirePermission('finance:create'), async (req, res) => {
  const member = await prisma.member.findUnique({ where: { id: String(req.params.id) } });
  if (!member) return res.status(404).json({ error: 'Member not found.' });
  const parsed = shareSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });

  const receiptNo = `RCP-${Date.now().toString().slice(-6)}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
  const contribution = await prisma.$transaction(async (tx) => {
    const c = await tx.shareContribution.create({
      data: {
        memberId: member.id,
        receiptNo,
        contributionDate: parsed.data.contributionDate || new Date().toISOString().slice(0, 10),
        amountLkr: parsed.data.amountLkr,
        shareUnits: Math.max(1, Math.floor(parsed.data.amountLkr / 500)),
        paymentMethod: parsed.data.paymentMethod,
        remarks: parsed.data.remarks || 'Share capital deposit',
        recordedByUserId: req.auth!.userId,
      },
    });
    await tx.member.update({
      where: { id: member.id },
      data: { totalSharesAmount: { increment: parsed.data.amountLkr } },
    });
    return c;
  });

  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: 'SHARE_CONTRIBUTION',
    module: 'Share Capital',
    entityType: 'Member',
    entityId: member.id,
    ipAddress: getClientIp(req),
    description: `Recorded LKR ${parsed.data.amountLkr} share contribution (${receiptNo}) for ${member.membershipNo}.`,
  });

  return res.status(201).json({ contribution });
});

membersRouter.patch('/:id/shares/:cid', requireAuth, requirePermission('finance:edit'), async (req, res) => {
  const existing = await prisma.shareContribution.findFirst({
    where: { id: String(req.params.cid), memberId: String(req.params.id) },
  });
  if (!existing) return res.status(404).json({ error: 'Share contribution receipt not found.' });
  const parsed = shareSchema.partial().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });

  const updated = await prisma.$transaction(async (tx) => {
    const c = await tx.shareContribution.update({
      where: { id: existing.id },
      data: {
        ...(parsed.data.amountLkr !== undefined
          ? { amountLkr: parsed.data.amountLkr, shareUnits: Math.max(1, Math.floor(parsed.data.amountLkr / 500)) }
          : {}),
        ...(parsed.data.contributionDate !== undefined ? { contributionDate: parsed.data.contributionDate } : {}),
        ...(parsed.data.paymentMethod !== undefined ? { paymentMethod: parsed.data.paymentMethod } : {}),
        ...(parsed.data.remarks !== undefined ? { remarks: parsed.data.remarks } : {}),
      },
    });
    const agg = await tx.shareContribution.aggregate({
      where: { memberId: existing.memberId },
      _sum: { amountLkr: true, shareUnits: true },
    });
    await tx.member.update({
      where: { id: existing.memberId },
      data: {
        totalSharesAmount: agg._sum.amountLkr || 0,
        shareCount: Math.max(1, agg._sum.shareUnits || 1),
      },
    });
    return c;
  });

  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: 'SHARE_UPDATED',
    module: 'Share Capital',
    entityType: 'ShareContribution',
    entityId: updated.id,
    ipAddress: getClientIp(req),
    description: `Updated share receipt ${updated.receiptNo} to LKR ${updated.amountLkr}.`,
  });
  return res.json({ contribution: updated });
});

membersRouter.delete('/:id/shares/:cid', requireAuth, requirePermission('finance:edit'), async (req, res) => {
  const existing = await prisma.shareContribution.findFirst({
    where: { id: String(req.params.cid), memberId: String(req.params.id) },
  });
  if (!existing) return res.status(404).json({ error: 'Share contribution receipt not found.' });

  await prisma.$transaction(async (tx) => {
    await tx.shareContribution.delete({ where: { id: existing.id } });
    const agg = await tx.shareContribution.aggregate({
      where: { memberId: existing.memberId },
      _sum: { amountLkr: true, shareUnits: true },
    });
    await tx.member.update({
      where: { id: existing.memberId },
      data: {
        totalSharesAmount: agg._sum.amountLkr || 0,
        shareCount: Math.max(1, agg._sum.shareUnits || 1),
      },
    });
  });

  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: 'SHARE_DELETED',
    module: 'Share Capital',
    entityType: 'ShareContribution',
    entityId: existing.id,
    ipAddress: getClientIp(req),
    description: `Deleted share receipt ${existing.receiptNo} (LKR ${existing.amountLkr}).`,
  });
  return res.json({ ok: true });
});

const workflowAdvanceSchema = z.object({
  stage: z.enum(['SUBMIT', 'OFFICER_REVIEW', 'GN_RECOMMENDATION', 'COMMITTEE_RECOMMENDATION', 'FINAL_APPROVAL']),
  decision: z.enum(['SUBMITTED', 'RECOMMENDED', 'APPROVED', 'REJECTED', 'CHANGES_REQUESTED']),
  remarks: z.string().trim().optional().default(''),
});

membersRouter.post('/:id/workflow/advance', requireAuth, requirePermission('registration:approve'), async (req, res) => {
  const parsed = workflowAdvanceSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
  const { stage, decision, remarks } = parsed.data;

  const member = await prisma.member.findUnique({
    where: { id: String(req.params.id) },
    include: {
      applications: {
        include: { workflow: { include: { recommendations: true } } },
      },
    },
  });
  if (!member) return res.status(404).json({ error: 'Member not found.' });

  const app = member.applications[0];
  const wf = app?.workflow;
  if (!app || !wf) {
    return res.status(400).json({ error: 'No approval workflow attached to this member.' });
  }

  let nextMemberStatus = member.status;
  let nextStage = wf.currentStage;
  let nextWfStatus = wf.status;

  if (decision === 'REJECTED') {
    nextMemberStatus = 'REJECTED';
    nextWfStatus = 'REJECTED';
  } else if (decision === 'CHANGES_REQUESTED') {
    nextMemberStatus = 'DRAFT';
    nextWfStatus = 'CHANGES_REQUESTED';
  } else if (stage === 'SUBMIT') {
    nextMemberStatus = 'OFFICER_REVIEW';
    nextStage = 'OFFICER_REVIEW';
    nextWfStatus = 'IN_PROGRESS';
  } else if (stage === 'OFFICER_REVIEW') {
    nextMemberStatus = 'PENDING_RECOMMENDATION';
    nextStage = 'GN_RECOMMENDATION';
  } else if (stage === 'GN_RECOMMENDATION') {
    nextMemberStatus = 'PENDING_RECOMMENDATION';
    nextStage = 'COMMITTEE_RECOMMENDATION';
  } else if (stage === 'COMMITTEE_RECOMMENDATION') {
    nextMemberStatus = 'PENDING_APPROVAL';
    nextStage = 'FINAL_APPROVAL';
  } else if (stage === 'FINAL_APPROVAL' && decision === 'APPROVED') {
    nextMemberStatus = 'ACTIVE';
    nextStage = 'FINAL_APPROVAL';
    nextWfStatus = 'COMPLETED';
  }

  await prisma.$transaction(async (tx) => {
    if (stage !== 'SUBMIT') {
      const rec = wf.recommendations.find((r) => r.stage === stage);
      if (rec) {
        await tx.recommendation.update({
          where: { id: rec.id },
          data: {
            decision,
            remarks: remarks || `${decision} by ${req.auth!.displayName}`,
            officerId: req.auth!.officerId,
            decidedByName: req.auth!.displayName,
            decidedAt: new Date(),
          },
        });
      }
    }

    await tx.approvalWorkflow.update({
      where: { id: wf.id },
      data: { currentStage: nextStage, status: nextWfStatus },
    });

    await tx.membershipApplication.update({
      where: { id: app.id },
      data: {
        status: nextMemberStatus,
        ...(nextMemberStatus === 'ACTIVE' ? { approvedAt: new Date() } : {}),
        ...(decision === 'REJECTED' ? { rejectedReason: remarks || 'Rejected during review' } : {}),
      },
    });

    await tx.member.update({
      where: { id: member.id },
      data: {
        status: nextMemberStatus,
        ...(nextMemberStatus === 'ACTIVE' ? { approvedAt: new Date() } : {}),
      },
    });

    await tx.memberStatusHistory.create({
      data: {
        memberId: member.id,
        fromStatus: member.status,
        toStatus: nextMemberStatus,
        reason: remarks || `${stage}: ${decision}`,
        changedBy: req.auth!.displayName,
      },
    });

    await tx.notification.create({
      data: {
        category: 'APPROVAL',
        priority: nextMemberStatus === 'ACTIVE' ? 'NORMAL' : 'HIGH',
        title: `${member.membershipNo} — ${stage.replace(/_/g, ' ')} (${decision})`,
        message: `${member.fullNameEn} moved from ${member.status} to ${nextMemberStatus}.`,
        linkUrl: `/members/${member.id}`,
      },
    });
  });

  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: decision === 'APPROVED' ? 'APPROVE' : 'WORKFLOW_ADVANCE',
    module: 'Member Registration',
    entityType: 'Member',
    entityId: member.id,
    ipAddress: getClientIp(req),
    description: `${stage} marked ${decision} for ${member.membershipNo} (${member.fullNameEn}). Status: ${nextMemberStatus}.`,
  });

  return res.json({ status: nextMemberStatus, currentStage: nextStage });
});

const statusChangeSchema = z.object({
  status: z.enum(['ACTIVE', 'INACTIVE', 'SUSPENDED']),
  reason: z.string().trim().min(3, 'Reason for status change is required'),
});

membersRouter.patch('/:id/status', requireAuth, requirePermission('members:approve'), async (req, res) => {
  const member = await prisma.member.findUnique({ where: { id: String(req.params.id) } });
  if (!member) return res.status(404).json({ error: 'Member not found.' });
  const parsed = statusChangeSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });

  await prisma.$transaction([
    prisma.member.update({
      where: { id: member.id },
      data: { status: parsed.data.status },
    }),
    prisma.memberStatusHistory.create({
      data: {
        memberId: member.id,
        fromStatus: member.status,
        toStatus: parsed.data.status,
        reason: parsed.data.reason,
        changedBy: req.auth!.displayName,
      },
    }),
  ]);

  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: 'MEMBER_STATUS_CHANGE',
    module: 'Member Management',
    entityType: 'Member',
    entityId: member.id,
    ipAddress: getClientIp(req),
    description: `Changed status of ${member.membershipNo} from ${member.status} to ${parsed.data.status}: ${parsed.data.reason}`,
  });

  return res.json({ ok: true, status: parsed.data.status });
});

membersRouter.patch('/:id/status-history/:hid', requireAuth, requirePermission('members:edit'), async (req, res) => {
  const existing = await prisma.memberStatusHistory.findFirst({
    where: { id: String(req.params.hid), memberId: String(req.params.id) },
  });
  if (!existing) return res.status(404).json({ error: 'History record not found.' });
  const reason = String(req.body?.reason || '').trim();
  const updated = await prisma.memberStatusHistory.update({
    where: { id: existing.id },
    data: { reason },
  });
  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: 'STATUS_HISTORY_UPDATED',
    module: 'Member Management',
    entityType: 'MemberStatusHistory',
    entityId: updated.id,
    ipAddress: getClientIp(req),
    description: `Updated status history note for ${existing.toStatus}.`,
  });
  return res.json({ history: updated });
});

membersRouter.delete('/:id/status-history/:hid', requireAuth, requirePermission('members:delete'), async (req, res) => {
  const existing = await prisma.memberStatusHistory.findFirst({
    where: { id: String(req.params.hid), memberId: String(req.params.id) },
  });
  if (!existing) return res.status(404).json({ error: 'History record not found.' });
  await prisma.memberStatusHistory.delete({ where: { id: existing.id } });
  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: 'STATUS_HISTORY_DELETED',
    module: 'Member Management',
    entityType: 'MemberStatusHistory',
    entityId: existing.id,
    ipAddress: getClientIp(req),
    description: `Deleted status history entry (${existing.toStatus}).`,
  });
  return res.json({ ok: true });
});

// Soft-delete (archive) member with recovery & audit trail
membersRouter.delete('/:id', requireAuth, requirePermission('members:delete'), async (req, res) => {
  const member = await prisma.member.findUnique({ where: { id: String(req.params.id) } });
  if (!member) return res.status(404).json({ error: 'Member not found.' });
  const reason = String(req.body?.reason || 'Archived by authorized officer').trim();

  await prisma.$transaction([
    prisma.member.update({
      where: { id: member.id },
      data: {
        deletedAt: new Date(),
        deletedByUserId: req.auth!.userId,
        deletedByName: req.auth!.displayName,
        deleteReason: reason,
        status: 'INACTIVE',
      },
    }),
    prisma.memberStatusHistory.create({
      data: {
        memberId: member.id,
        fromStatus: member.status,
        toStatus: 'ARCHIVED',
        reason: `Soft-deleted: ${reason}`,
        changedBy: req.auth!.displayName,
      },
    }),
  ]);

  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: 'MEMBER_DELETED',
    module: 'Member Management',
    entityType: 'Member',
    entityId: member.id,
    ipAddress: getClientIp(req),
    description: `Soft-deleted/archived member ${member.membershipNo} (${member.fullNameEn}). Reason: ${reason}`,
  });

  return res.json({ ok: true, message: `Member ${member.membershipNo} archived safely (recoverable).` });
});

membersRouter.post('/:id/restore', requireAuth, requirePermission('members:delete'), async (req, res) => {
  const member = await prisma.member.findUnique({ where: { id: String(req.params.id) } });
  if (!member) return res.status(404).json({ error: 'Member not found.' });

  await prisma.$transaction([
    prisma.member.update({
      where: { id: member.id },
      data: {
        deletedAt: null,
        deletedByUserId: null,
        deletedByName: null,
        deleteReason: null,
        status: 'ACTIVE',
      },
    }),
    prisma.memberStatusHistory.create({
      data: {
        memberId: member.id,
        fromStatus: 'ARCHIVED',
        toStatus: 'ACTIVE',
        reason: 'Restored from archive',
        changedBy: req.auth!.displayName,
      },
    }),
  ]);

  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: 'MEMBER_RESTORED',
    module: 'Member Management',
    entityType: 'Member',
    entityId: member.id,
    ipAddress: getClientIp(req),
    description: `Restored archived member ${member.membershipNo} (${member.fullNameEn}).`,
  });

  return res.json({ ok: true });
});
