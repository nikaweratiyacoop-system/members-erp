import { Router } from 'express';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import multer from 'multer';
import { z } from 'zod';
import { createWorker } from 'tesseract.js';
import { prisma } from '../lib/prisma.js';
import { requireAuth, requirePermission, getClientIp } from '../middleware/auth.js';
import { writeAuditLog } from '../lib/audit.js';

export const aiOcrRouter = Router();

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, path.resolve(process.cwd(), 'uploads', 'ocr')),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase().replace(/[^.a-z0-9]/g, '') || '.png';
      cb(null, `ocr-${Date.now()}-${crypto.randomBytes(5).toString('hex')}${ext}`);
    },
  }),
  limits: { fileSize: Number(process.env.UPLOAD_MAX_MB || 10) * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf', 'text/plain']);
    if (!allowed.has(file.mimetype)) return cb(new Error('Unsupported OCR file format.'));
    cb(null, true);
  },
});

interface ExtractedField {
  key: string;
  label: string;
  value: string;
  confidence: number;
  status: 'HIGH' | 'UNCERTAIN' | 'MISSING';
  verified: boolean;
}

function parseCooperativeText(rawText: string): { fields: ExtractedField[]; overallConfidence: number } {
  const nicMatch = rawText.match(/\b(\d{12}|\d{9}[VvXx])\b/);
  const phoneMatch = rawText.match(/\b(07\d[\s-]?\d{3}[\s-]?\d{4})\b/);
  const telMatch = rawText.match(/(?:Tel|Telephone|Landline|දුරකථන)\s*[:\-]?\s*(0\d{2}[\s-]?\d{3}[\s-]?\d{4})/i);
  const dobMatch = rawText.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  const nameEnMatch = rawText.match(/(?:Full Name|Name|Applicant)\s*[:\-]\s*([A-Za-z.\s]{3,60})/i);
  const initialsEnMatch = rawText.match(/(?:Initials|Name with Initials)\s*[:\-]\s*([A-Za-z.\s]{3,50})/i);
  const nameSiMatch = rawText.match(/([\u0D80-\u0DFF\s.]{4,80})/);
  const nameTaMatch = rawText.match(/([\u0B80-\u0BFF\s.]{4,80})/);
  const genderMatch = rawText.match(/\b(Male|Female|පුරුෂ|ස්ත්‍රී)\b/i);
  const civilMatch = rawText.match(/\b(Single|Married|Widowed|විවාහක|අවිවාහක)\b/i);
  const addrMatch = rawText.match(/(?:Permanent Address|Address|Residence|ලිපිනය)\s*[:\-]\s*([^\n\r]{5,120})/i);
  const currAddrMatch = rawText.match(/(?:Current Address|වත්මන් ලිපිනය)\s*[:\-]\s*([^\n\r]{5,120})/i);
  const memberNoMatch = rawText.match(/(?:Membership No|Member No|Reg No|සාමාජික අංකය)\s*[:\-]\s*([A-Z0-9\-/]{3,25})/i);
  const electoralMatch = rawText.match(/(?:Electoral Division|Electoral|මැතිවරණ කොට්ඨාසය)\s*[:\-]\s*([^\n\r]{3,60})/i);
  const gnMatch = rawText.match(/(?:GN Division|Grama Niladhari|ග්‍රාම නිලධාරී වසම)\s*[:\-]?\s*([^\n\r]{3,60})|(?:142|143|148|151|156)\s*[-–]?\s*[A-Za-z\s]{3,30}/i);
  const pollingMatch = rawText.match(/(?:Polling Station|Polling Booth|ඡන්ද මධ්‍යස්ථානය)\s*[:\-]\s*([^\n\r]{3,60})/i);
  const serviceCenterMatch = rawText.match(/(?:Service Center|Branch|සේවා මධ්‍යස්ථානය)\s*[:\-]\s*([^\n\r]{3,60})/i);
  const regDateMatch = rawText.match(/(?:Registration Date|Membership Date|Application Date|දිනය)\s*[:\-]\s*(\d{4}-\d{2}-\d{2})/i);
  const sharesMatch = rawText.match(/(?:Shares|Share Count|කොටස්)\s*[:\-]\s*(\d{1,4})/i);
  const successorMatch = rawText.match(/(?:Successor|Nominee|උරුමක්කරු|නාමිකයා)\s*[:\-]\s*([^\n\r]{3,80})/i);
  const successorRelMatch = rawText.match(/(?:Relationship|ඥාතිත්වය)\s*[:\-]\s*([^\n\r]{2,40})/i);
  const successorContactMatch = rawText.match(/(?:Nominee Contact|Successor Phone)\s*[:\-]\s*(0\d[\d\s-]{7,13})/i);
  const gnRecMatch = rawText.match(/(?:GN Recommendation|Grama Niladhari Recommendation)\s*[:\-]\s*([^\n\r]{3,80})/i);
  const chairRecMatch = rawText.match(/(?:Chairman Recommendation)\s*[:\-]\s*([^\n\r]{3,80})/i);
  const secRecMatch = rawText.match(/(?:Secretary Recommendation)\s*[:\-]\s*([^\n\r]{3,80})/i);
  const workRecMatch = rawText.match(/(?:Workplace Recommendation|Head of Workplace)\s*[:\-]\s*([^\n\r]{3,80})/i);
  const appNoMatch = rawText.match(/(?:Application No|Form No|අයදුම්පත් අංකය)\s*[:\-]\s*([A-Z0-9\-/]{3,25})/i);
  const hasSignature = /signature|signed|අත්සන/i.test(rawText);
  const hasThumb = /thumb|fingerprint|මාපටැඟිලි/i.test(rawText);
  const hasPhoto = /photo|photograph|ඡායාරූපය/i.test(rawText);

  const f = (
    key: string,
    label: string,
    value: string,
    confidence: number,
    status: 'HIGH' | 'UNCERTAIN' | 'MISSING',
    verified = false
  ): ExtractedField => ({ key, label, value, confidence, status, verified });

  const fields: ExtractedField[] = [
    // Personal Information
    f('fullNameEn', 'Full Name (English)', nameEnMatch?.[1]?.trim() || '', nameEnMatch ? 94 : 0, nameEnMatch ? 'HIGH' : 'MISSING', Boolean(nameEnMatch)),
    f('fullNameSi', 'Full Name (Sinhala)', nameSiMatch?.[1]?.trim() || '', nameSiMatch ? 92 : 0, nameSiMatch ? 'HIGH' : 'MISSING', Boolean(nameSiMatch)),
    f('fullNameTa', 'Full Name (Tamil)', nameTaMatch?.[1]?.trim() || '', nameTaMatch ? 90 : 0, nameTaMatch ? 'HIGH' : 'MISSING', Boolean(nameTaMatch)),
    f('nameWithInitialsEn', 'Name with Initials (EN)', initialsEnMatch?.[1]?.trim() || '', initialsEnMatch ? 88 : 0, initialsEnMatch ? 'HIGH' : 'UNCERTAIN'),
    f('nic', 'NIC Number', nicMatch?.[1]?.toUpperCase() || '', nicMatch ? 98 : 0, nicMatch ? 'HIGH' : 'MISSING', Boolean(nicMatch)),
    f('dob', 'Date of Birth', dobMatch?.[1] || '', dobMatch ? 91 : 0, dobMatch ? 'HIGH' : 'UNCERTAIN', Boolean(dobMatch)),
    f('gender', 'Gender', genderMatch?.[1] || '', genderMatch ? 86 : 0, genderMatch ? 'HIGH' : 'UNCERTAIN'),
    f('civilStatus', 'Civil Status', civilMatch?.[1] || '', civilMatch ? 82 : 0, civilMatch ? 'HIGH' : 'UNCERTAIN'),

    // Contact Information
    f('mobile', 'Mobile Number', phoneMatch?.[1] || '', phoneMatch ? 93 : 0, phoneMatch ? 'HIGH' : 'MISSING', Boolean(phoneMatch)),
    f('telephone', 'Telephone Number', telMatch?.[1] || '', telMatch ? 85 : 0, telMatch ? 'HIGH' : 'UNCERTAIN'),
    f('address', 'Permanent Address', addrMatch?.[1]?.trim() || '', addrMatch ? 72 : 0, addrMatch ? 'UNCERTAIN' : 'MISSING'),
    f('currentAddress', 'Current Address', currAddrMatch?.[1]?.trim() || '', currAddrMatch ? 75 : 0, currAddrMatch ? 'UNCERTAIN' : 'MISSING'),

    // Membership & Administrative Divisions
    f('membershipNo', 'Cooperative Membership No', memberNoMatch?.[1]?.trim() || '', memberNoMatch ? 90 : 0, memberNoMatch ? 'HIGH' : 'MISSING'),
    f('electoralDivision', 'Electoral Division', electoralMatch?.[1]?.trim() || '', electoralMatch ? 80 : 0, electoralMatch ? 'UNCERTAIN' : 'MISSING'),
    f('gnDivision', 'GN Division', (gnMatch?.[1] || gnMatch?.[0] || '').trim(), gnMatch ? 86 : 0, gnMatch ? 'HIGH' : 'MISSING', Boolean(gnMatch)),
    f('pollingStation', 'Polling Station', pollingMatch?.[1]?.trim() || '', pollingMatch ? 78 : 0, pollingMatch ? 'UNCERTAIN' : 'MISSING'),
    f('serviceCenter', 'Service Center', serviceCenterMatch?.[1]?.trim() || '', serviceCenterMatch ? 80 : 0, serviceCenterMatch ? 'UNCERTAIN' : 'MISSING'),
    f('registrationDate', 'Membership Date', regDateMatch?.[1] || '', regDateMatch ? 85 : 0, regDateMatch ? 'HIGH' : 'UNCERTAIN'),
    f('shareCount', 'Share Count', sharesMatch?.[1] || '', sharesMatch ? 88 : 0, sharesMatch ? 'HIGH' : 'UNCERTAIN'),

    // Family & Successors
    f('successorName', 'Successor / Nominee Name', successorMatch?.[1]?.trim() || '', successorMatch ? 76 : 0, successorMatch ? 'UNCERTAIN' : 'MISSING'),
    f('successorRelationship', 'Successor Relationship', successorRelMatch?.[1]?.trim() || '', successorRelMatch ? 75 : 0, successorRelMatch ? 'UNCERTAIN' : 'MISSING'),
    f('successorContact', 'Successor Contact', successorContactMatch?.[1]?.trim() || '', successorContactMatch ? 78 : 0, successorContactMatch ? 'UNCERTAIN' : 'MISSING'),

    // Recommendations
    f('gnRecommendation', 'GN Recommendation', gnRecMatch?.[1]?.trim() || '', gnRecMatch ? 72 : 0, gnRecMatch ? 'UNCERTAIN' : 'MISSING'),
    f('chairmanRecommendation', 'Chairman Recommendation', chairRecMatch?.[1]?.trim() || '', chairRecMatch ? 72 : 0, chairRecMatch ? 'UNCERTAIN' : 'MISSING'),
    f('secretaryRecommendation', 'Secretary Recommendation', secRecMatch?.[1]?.trim() || '', secRecMatch ? 72 : 0, secRecMatch ? 'UNCERTAIN' : 'MISSING'),
    f('workplaceRecommendation', 'Workplace Recommendation', workRecMatch?.[1]?.trim() || '', workRecMatch ? 72 : 0, workRecMatch ? 'UNCERTAIN' : 'MISSING'),

    // Document & Biometric Regions (NEVER auto-verify signatures!)
    f('applicationNo', 'Application Number', appNoMatch?.[1]?.trim() || '', appNoMatch ? 88 : 0, appNoMatch ? 'HIGH' : 'MISSING'),
    f('applicationDate', 'Application Date', regDateMatch?.[1] || '', regDateMatch ? 82 : 0, regDateMatch ? 'HIGH' : 'UNCERTAIN'),
    f('applicantSignatureRegion', 'Applicant Signature Region', hasSignature ? 'Detected — Awaiting Human Verification' : 'Inspect Document Image', hasSignature ? 65 : 0, 'UNCERTAIN', false),
    f('officerSignatureRegion', 'Officer Signature Regions', hasSignature ? 'Detected — Awaiting Human Verification' : 'Inspect Document Image', hasSignature ? 60 : 0, 'UNCERTAIN', false),
    f('thumbprintRegion', 'Thumbprint Region', hasThumb ? 'Detected — Awaiting Human Verification' : 'Optional / Not Detected', hasThumb ? 60 : 0, 'UNCERTAIN', false),
    f('photographRegion', 'Applicant Photograph Region', hasPhoto ? 'Detected — Inspect Preview' : 'Inspect Document Image', hasPhoto ? 65 : 0, 'UNCERTAIN', false),
  ];

  const scored = fields.filter((field) => field.confidence > 0);
  const avg = scored.length > 0 ? Math.round(scored.reduce((a, b) => a + b.confidence, 0) / scored.length) : 0;
  return { fields, overallConfidence: avg };
}

async function runOcrExtraction(filePath: string, mimeType: string, languageHints: string) {
  let rawText = '';
  let engineUsed = 'tesseract.js';
  if (mimeType === 'text/plain') {
    rawText = fs.readFileSync(filePath, 'utf8');
    engineUsed = 'utf8-text-parser';
  } else if (mimeType.startsWith('image/')) {
    try {
      const langs = languageHints.split('+').filter(Boolean);
      const primaryLang = langs.includes('eng') ? 'eng' : langs[0] || 'eng';
      const worker = await createWorker(primaryLang, undefined, {
        logger: () => {},
        errorHandler: () => {},
      });
      const ret = await worker.recognize(filePath);
      rawText = ret.data.text || '';
      await worker.terminate();
    } catch {
      rawText = '';
      engineUsed = 'tesseract.js (offline-fallback)';
    }
  } else {
    engineUsed = 'pdf-metadata-parser';
    rawText = fs.readFileSync(filePath, 'latin1').replace(/[^\x20-\x7E\n]/g, ' ');
  }
  const { fields, overallConfidence } = parseCooperativeText(rawText);
  return { rawText, engineUsed, fields, overallConfidence };
}

aiOcrRouter.get('/', requireAuth, requirePermission('registration:view'), async (_req, res) => {
  const items = await prisma.aiExtraction.findMany({
    orderBy: { createdAt: 'desc' },
  });
  return res.json({
    items: items.map((item) => ({
      ...item,
      extractedFields: JSON.parse(item.extractedFieldsJson),
    })),
  });
});

aiOcrRouter.post(
  '/upload',
  requireAuth,
  requirePermission('registration:create'),
  upload.single('document'),
  async (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'Scanned document file is required.' });
    const languageHints = String(req.body.languageHints || process.env.OCR_DEFAULT_LANGUAGES || 'eng+sin+tam');
    const absPath = req.file.path;
    const { rawText, engineUsed, fields, overallConfidence } = await runOcrExtraction(
      absPath,
      req.file.mimetype,
      languageHints
    );

    const rec = await prisma.aiExtraction.create({
      data: {
        documentName: req.file.originalname,
        filePath: `/uploads/ocr/${req.file.filename}`,
        mimeType: req.file.mimetype,
        status: 'PENDING_REVIEW',
        ocrEngine: engineUsed,
        languageHints,
        rawText: rawText.slice(0, 8000),
        extractedFieldsJson: JSON.stringify(fields),
        overallConfidence,
      },
    });

    await writeAuditLog({
      actorUserId: req.auth!.userId,
      actorName: req.auth!.displayName,
      actorRole: req.auth!.roleName,
      action: 'AI_OCR_UPLOAD',
      module: 'AI Document Extraction',
      entityType: 'AiExtraction',
      entityId: rec.id,
      ipAddress: getClientIp(req),
      description: `Uploaded ${rec.documentName} for OCR extraction (${overallConfidence}% avg confidence). Awaiting human review.`,
    });

    return res.status(201).json({
      extraction: {
        ...rec,
        extractedFields: fields,
      },
    });
  }
);

aiOcrRouter.post('/:id/reprocess', requireAuth, requirePermission('registration:edit'), async (req, res) => {
  const rec = await prisma.aiExtraction.findUnique({ where: { id: String(req.params.id) } });
  if (!rec) return res.status(404).json({ error: 'Extraction record not found.' });

  const languageHints = String(req.body.languageHints || rec.languageHints || 'eng+sin+tam');
  const absPath = path.resolve(process.cwd(), rec.filePath.replace(/^\//, ''));
  if (!fs.existsSync(absPath)) {
    return res.status(400).json({ error: 'Original source document file is not available on disk for reprocessing.' });
  }

  const { rawText, engineUsed, fields, overallConfidence } = await runOcrExtraction(
    absPath,
    rec.mimeType,
    languageHints
  );

  const updated = await prisma.aiExtraction.update({
    where: { id: rec.id },
    data: {
      ocrEngine: engineUsed,
      languageHints,
      rawText: rawText.slice(0, 8000),
      extractedFieldsJson: JSON.stringify(fields),
      overallConfidence,
      status: 'PENDING_REVIEW',
    },
  });

  return res.json({ extraction: { ...updated, extractedFields: fields } });
});

const saveExtractionSchema = z.object({
  fields: z.array(
    z.object({
      key: z.string(),
      label: z.string(),
      value: z.string(),
      confidence: z.number(),
      status: z.enum(['HIGH', 'UNCERTAIN', 'MISSING']),
      verified: z.boolean(),
    })
  ),
  action: z.enum(['SAVE_DRAFT', 'CONFIRM', 'REJECT']),
});

aiOcrRouter.patch('/:id/review', requireAuth, requirePermission('registration:edit'), async (req, res) => {
  const rec = await prisma.aiExtraction.findUnique({ where: { id: String(req.params.id) } });
  if (!rec) return res.status(404).json({ error: 'Extraction record not found.' });

  const parsed = saveExtractionSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });

  const { fields, action } = parsed.data;
  // IMPORTANT: Human confirmation NEVER auto-approves a membership; it only saves verified OCR fields
  // and passes them into the Member Registration Wizard for formal submission & approval routing!
  const nextStatus =
    action === 'REJECT' ? 'REJECTED' : action === 'CONFIRM' ? 'HUMAN_VERIFIED' : 'DRAFT_SAVED';

  const updated = await prisma.aiExtraction.update({
    where: { id: rec.id },
    data: {
      extractedFieldsJson: JSON.stringify(fields),
      status: nextStatus,
      reviewedByUserId: req.auth!.userId,
      reviewedAt: new Date(),
    },
  });

  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: `AI_OCR_${action}`,
    module: 'AI Document Extraction',
    entityType: 'AiExtraction',
    entityId: rec.id,
    ipAddress: getClientIp(req),
    description: `Human review action ${action} on ${rec.documentName} (status: ${nextStatus}).`,
  });

  return res.json({
    extraction: {
      ...updated,
      extractedFields: fields,
    },
  });
});

aiOcrRouter.post('/:id/apply-to-member', requireAuth, requirePermission('members:edit'), async (req, res) => {
  const rec = await prisma.aiExtraction.findUnique({ where: { id: String(req.params.id) } });
  if (!rec) return res.status(404).json({ error: 'Extraction record not found.' });

  const schema = z.object({
    memberId: z.string().min(1),
    selectedUpdates: z.record(z.string()),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid apply-to-member payload.' });

  const existing = await prisma.member.findUnique({ where: { id: parsed.data.memberId } });
  if (!existing) return res.status(404).json({ error: 'Target member not found.' });

  const allowedKeys = new Set([
    'fullNameEn',
    'fullNameSi',
    'fullNameTa',
    'nameWithInitialsEn',
    'nic',
    'dob',
    'gender',
    'civilStatus',
    'mobile',
    'telephone',
    'address',
    'gnDivision',
    'serviceCenter',
    'registrationDate',
  ]);
  const updateData: Record<string, unknown> = {
    isUpdatedProfile: true,
    lastProfileUpdatedAt: new Date(),
    updatedByUserId: req.auth!.userId,
  };
  const mods: Array<{ fieldName: string; previousValue: string | null; newValue: string | null }> = [];

  for (const [k, v] of Object.entries(parsed.data.selectedUpdates)) {
    if (!allowedKeys.has(k) || !v.trim()) continue;
    const prevVal = (existing as Record<string, unknown>)[k];
    const prevStr = prevVal == null ? '' : String(prevVal);
    if (prevStr !== v.trim()) {
      updateData[k] = v.trim();
      mods.push({ fieldName: k, previousValue: prevStr, newValue: v.trim() });
    }
  }

  const updated = await prisma.$transaction(async (tx) => {
    const m = await tx.member.update({ where: { id: existing.id }, data: updateData });
    if (mods.length > 0) {
      await tx.memberModificationLog.createMany({
        data: mods.map((mod) => ({
          memberId: existing.id,
          changedByUserId: req.auth!.userId,
          changedByName: req.auth!.displayName,
          ...mod,
        })),
      });
    }
    await tx.aiExtraction.update({
      where: { id: rec.id },
      data: { status: 'HUMAN_VERIFIED', confirmedMemberId: existing.id, reviewedByUserId: req.auth!.userId, reviewedAt: new Date() },
    });
    return m;
  });

  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: 'AI_OCR_APPLIED_TO_MEMBER',
    module: 'AI Document Extraction',
    entityType: 'Member',
    entityId: existing.id,
    ipAddress: getClientIp(req),
    description: `Operator applied ${mods.length} verified OCR field(s) to ${existing.membershipNo}.`,
  });

  return res.json({ member: updated, updatedFields: mods.length });
});
