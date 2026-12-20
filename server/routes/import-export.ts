import { Router } from 'express';
import multer from 'multer';
import * as XLSX from 'xlsx';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { requireAuth, requirePermission, getClientIp } from '../middleware/auth.js';
import { validateSriLankanNic } from '../lib/crypto.js';
import { writeAuditLog } from '../lib/audit.js';

export const importExportRouter = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 },
});

function normalizeAdminText(val: string): string {
  return val.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
}

function suggestColumnMapping(headers: string[]): Record<string, string> {
  const map: Record<string, string> = {};
  const rules: Array<[string, RegExp]> = [
    ['membershipNo', /^(membership\s*no|member\s*no|member\s*id|reg\s*no|සාමාජික\s*අංකය|අංකය)$/i],
    ['fullNameEn', /^(full\s*name|name|member\s*name|full\s*name\s*\(en\)|නම)$/i],
    ['fullNameSi', /^(full\s*name\s*\(?si\)?|sinhala\s*name|සම්පූර්ණ\s*නම|සිංහල\s*නම)$/i],
    ['nameWithInitialsEn', /^(name\s*with\s*initials|initials\s*name|මුලකුරු\s*සමඟ\s*නම)$/i],
    ['nic', /^(nic|nic\s*no|nic\s*number|national\s*id|ජා\.?\s*හැ\.?\s*ප\.?\s*අංකය|ජාතික\s*හැඳුනුම්පත්\s*අංකය|හැඳුනුම්පත්\s*අංකය)$/i],
    ['mobile', /^(mobile|phone|telephone|contact|tel|දුරකථන|දුරකථන\s*අංකය|ජංගම)$/i],
    ['address', /^(address|permanent\s*address|ලිපිනය|ස්ථිර\s*ලිපිනය)$/i],
    ['registrationDate', /^(registration\s*date|reg\s*date|joined\s*date|සාමාජික\s*වූ\s*දිනය|ලියාපදිංචි\s*දිනය)$/i],
    ['amountLkr', /^(amount|share\s*amount|total\s*shares\s*amount|මුදල|කොටස්\s*මුදල)$/i],
    ['remarks', /^(remarks|note|notes|සටහන්|වෙනත්)$/i],
    ['electoralDivision', /^(electoral\s*division|electoral|division|මැතිවරණ\s*කොට්ඨාසය|කොට්ඨාසය)$/i],
    ['gnDivision', /^(gn\s*division|gn|grama\s*niladhari|ග්‍රාම\s*නිලධාරී\s*වසම|වසම)$/i],
    ['pollingStation', /^(polling\s*station|polling\s*booth|ඡන්ද\s*මධ්‍යස්ථානය)$/i],
    ['serviceCenter', /^(service\s*center|branch|සේවා\s*මධ්‍යස්ථානය)$/i],
    ['dob', /^(dob|date\s*of\s*birth|birth\s*date|උපන්\s*දිනය)$/i],
    ['gender', /^(gender|sex|ස්ත්‍රී\s*පුරුෂ\s*භාවය)$/i],
    ['shareCount', /^(share\s*count|shares|කොටස්|කොටස්\s*ගණන)$/i],
  ];
  for (const header of headers) {
    const clean = header.trim();
    for (const [field, regex] of rules) {
      if (!map[field] && regex.test(clean)) {
        map[field] = header;
        break;
      }
    }
  }
  return map;
}

importExportRouter.get('/history', requireAuth, requirePermission('members:view'), async (_req, res) => {
  const jobs = await prisma.importJob.findMany({ orderBy: { createdAt: 'desc' }, take: 30 });
  return res.json({ items: jobs });
});

function normalizeDotDate(raw: string): string {
  const s = raw.trim();
  if (!s) return '';
  const m = s.match(/^(\d{4})[./-](\d{1,2})[./-](\d{1,2})$/);
  if (m) {
    return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  }
  const parsed = Date.parse(s);
  if (!Number.isNaN(parsed)) {
    return new Date(parsed).toISOString().slice(0, 10);
  }
  return '';
}

function parseAmountLkr(raw: string): number | null {
  const cleaned = raw.replace(/,/g, '').replace(/[^0-9.]/g, '');
  if (!cleaned) return null;
  const val = parseFloat(cleaned);
  return Number.isNaN(val) ? null : val;
}

function parseSheetWithHeaderDetection(ws: XLSX.WorkSheet): {
  rows: Array<Record<string, unknown>>;
  bannerText: string;
} {
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: '' });
  if (matrix.length === 0) return { rows: [], bannerText: '' };

  const headerSignals =
    /^(සාමාජික\s*අංකය|නම|ලිපිනය|සාමාජික\s*වූ\s*දිනය|ජා\.?\s*හැ\.?\s*ප\.?\s*අංකය|මුදල|full\s*name|name|nic|membership\s*no|mobile|address)$/i;

  let headerRowIdx = 0;
  const scanLimit = Math.min(15, matrix.length);
  for (let r = 0; r < scanLimit; r++) {
    const rowCells = (matrix[r] || []).map((c) => String(c ?? '').trim());
    const hits = rowCells.filter((cell) => cell && headerSignals.test(cell)).length;
    if (hits >= 2) {
      headerRowIdx = r;
      break;
    }
  }

  const bannerText = matrix
    .slice(0, headerRowIdx)
    .flat()
    .map((c) => String(c ?? '').trim())
    .filter(Boolean)
    .join(' ');

  const rawHeaders = (matrix[headerRowIdx] || []).map((c) => String(c ?? '').trim());
  const maxCols = Math.max(
    rawHeaders.length,
    ...matrix.slice(headerRowIdx + 1, headerRowIdx + 25).map((r) => (r ? r.length : 0))
  );

  const colKeys: string[] = [];
  for (let c = 0; c < maxCols; c++) {
    const h = rawHeaders[c] || '';
    if (h) {
      colKeys.push(h);
    } else {
      const hasData = matrix
        .slice(headerRowIdx + 1, headerRowIdx + 30)
        .some((r) => String(r?.[c] ?? '').trim() !== '');
      colKeys.push(hasData ? (c === 7 ? 'Remarks' : `Column_${c + 1}`) : '');
    }
  }

  const rows: Array<Record<string, unknown>> = [];
  for (let r = headerRowIdx + 1; r < matrix.length; r++) {
    const rowArr = matrix[r] || [];
    const obj: Record<string, unknown> = {};
    let nonEmpty = 0;
    for (let c = 0; c < colKeys.length; c++) {
      const key = colKeys[c];
      if (!key) continue;
      const val = rowArr[c] ?? '';
      const str = String(val).trim();
      if (str !== '') nonEmpty += 1;
      obj[key] = typeof val === 'number' ? val : str;
    }
    if (nonEmpty === 0) continue;
    if (nonEmpty === 1 && (obj['අ/අ'] !== undefined || obj['No'] !== undefined)) continue;
    rows.push(obj);
  }

  return { rows, bannerText };
}

importExportRouter.post('/preview', requireAuth, requirePermission('members:create'), upload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Import file (CSV, XLSX, XLS, or PDF) is required.' });
  const ext = req.file.originalname.toLowerCase();
  const requestedSheet = String(req.body?.sheetName || '').trim();
  let rows: Array<Record<string, unknown>> = [];
  let sheetNames: string[] = [];
  let selectedSheet = '';
  let bannerText = '';

  if (ext.endsWith('.csv') || ext.endsWith('.xlsx') || ext.endsWith('.xls')) {
    const wb = XLSX.read(req.file.buffer, { type: 'buffer', codepage: 65001 });
    sheetNames = wb.SheetNames;
    if (sheetNames.length === 0) return res.status(400).json({ error: 'Uploaded spreadsheet contains no sheets.' });
    if (requestedSheet === 'ALL_SHEETS') {
      selectedSheet = 'ALL_SHEETS';
      for (const sName of sheetNames) {
        const parsed = parseSheetWithHeaderDetection(wb.Sheets[sName]);
        if (!bannerText && parsed.bannerText) bannerText = parsed.bannerText;
        for (const r of parsed.rows) {
          rows.push({ ...r, _worksheet: sName });
        }
      }
    } else if (requestedSheet && sheetNames.includes(requestedSheet)) {
      selectedSheet = requestedSheet;
      const parsed = parseSheetWithHeaderDetection(wb.Sheets[selectedSheet]);
      rows = parsed.rows;
      bannerText = parsed.bannerText;
    } else {
      selectedSheet = sheetNames[0];
      for (const sName of sheetNames) {
        const parsed = parseSheetWithHeaderDetection(wb.Sheets[sName]);
        if (parsed.rows.length > 0) {
          selectedSheet = sName;
          rows = parsed.rows;
          bannerText = parsed.bannerText;
          break;
        }
      }
    }
  } else if (ext.endsWith('.pdf')) {
    sheetNames = ['PDF_TEXT'];
    selectedSheet = 'PDF_TEXT';
    const raw = req.file.buffer.toString('utf8').replace(/[^\x20-\x7E\u0D80-\u0DFF\u0B80-\u0BFF\n]/g, ' ');
    const lines = raw.split(/\r?\n/).filter((l) => /\d{9}[VX]|\d{12}/.test(l));
    rows = lines.map((line, i) => {
      const nicM = line.match(/\b(\d{12}|\d{9}[VX])\b/i);
      const mobM = line.match(/\b(07\d[\s-]?\d{3}[\s-]?\d{4})\b/);
      return {
        Row: i + 1,
        fullNameEn: line.replace(nicM?.[0] || '', '').replace(mobM?.[0] || '', '').trim().slice(0, 60),
        nic: nicM ? nicM[1].toUpperCase() : '',
        mobile: mobM ? mobM[1] : '',
        gnDivision: '',
        serviceCenter: 'Nikaweriya Head Office',
      };
    });
  } else {
    return res.status(400).json({ error: 'Unsupported file format. Please upload .csv, .xlsx, .xls, or .pdf.' });
  }

  const headers = rows.length > 0 ? Object.keys(rows[0]) : [];
  const suggestedMapping = suggestColumnMapping(headers);

  return res.json({
    fileName: req.file.originalname,
    fileSize: req.file.size,
    sheetCount: sheetNames.length,
    sheetNames,
    selectedSheet,
    totalRows: rows.length,
    headers,
    suggestedMapping,
    rows: rows.slice(0, 5000),
  });
});

const validateSchema = z.object({
  mapping: z.record(z.string()),
  rows: z.array(z.record(z.unknown())),
  defaultPollingDivisionId: z.string().min(1, 'Polling Division selection is mandatory for every bulk import.'),
});

importExportRouter.post('/validate', requireAuth, requirePermission('members:create'), async (req, res) => {
  const parsed = validateSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: parsed.error.issues[0]?.message || 'Polling Division selection is mandatory for every bulk import.',
    });
  }
  const { mapping, rows, defaultPollingDivisionId } = parsed.data;

  const [existingMembers, electoralDivisions, gnDivisions, pollingStations] = await Promise.all([
    prisma.member.findMany({ select: { nic: true, membershipNo: true } }),
    prisma.electoralDivision.findMany({ where: { isActive: true } }),
    prisma.gnDivision.findMany({ where: { isActive: true } }),
    prisma.pollingStation.findMany({ where: { isActive: true } }),
  ]);

  const selectedPolling = pollingStations.find((p) => p.id === defaultPollingDivisionId);
  if (!selectedPolling) {
    return res.status(400).json({ error: 'Selected Polling Division was not found. Please select one of the 23 Polling Divisions.' });
  }

  const existingNics = new Set(existingMembers.map((m) => m.nic.toUpperCase()));
  const existingNos = new Set(existingMembers.map((m) => m.membershipNo.toUpperCase()));

  const findElectoral = (val: string) => {
    if (!val) return null;
    const exact = electoralDivisions.find((d) => d.name === val || d.nameSi === val || d.code === val);
    if (exact) return exact;
    const n = normalizeAdminText(val);
    return electoralDivisions.find(
      (d) =>
        normalizeAdminText(d.name) === n ||
        (d.nameSi && normalizeAdminText(d.nameSi) === n) ||
        normalizeAdminText(d.code) === n
    ) || null;
  };

  const findGn = (val: string) => {
    if (!val) return null;
    const exact = gnDivisions.find((g) => g.name === val || g.nameSi === val || g.code === val);
    if (exact) return exact;
    const n = normalizeAdminText(val);
    return gnDivisions.find(
      (g) =>
        normalizeAdminText(g.name) === n ||
        (g.nameSi && normalizeAdminText(g.nameSi) === n) ||
        normalizeAdminText(g.code) === n
    ) || null;
  };

  const findPolling = (val: string) => {
    if (!val) return null;
    const exact = pollingStations.find((p) => p.name === val || p.nameSi === val || p.code === val);
    if (exact) return exact;
    const n = normalizeAdminText(val);
    return pollingStations.find(
      (p) =>
        normalizeAdminText(p.name) === n ||
        (p.nameSi && normalizeAdminText(p.nameSi) === n) ||
        normalizeAdminText(p.code) === n
    ) || null;
  };

  const seenNics = new Set<string>();
  const seenNos = new Set<string>();
  const validRows: Array<Record<string, unknown>> = [];
  const duplicateRows: Array<{ rowNum: number; nic: string; reason: string }> = [];
  const errorRows: Array<{ rowNum: number; reason: string; raw: Record<string, unknown> }> = [];
  let pendingAssignmentCount = 0;

  rows.forEach((raw, idx) => {
    const rowNum = idx + 1;
    const getVal = (field: string) => {
      const col = mapping[field];
      return col ? String(raw[col] ?? '').trim() : '';
    };

    const fullNameSi = getVal('fullNameSi');
    const fullNameEn = getVal('fullNameEn') || fullNameSi;
    const nicRaw = getVal('nic');
    const mobileRaw = getVal('mobile');
    const mobile = mobileRaw || '—';
    const address = getVal('address') || 'Nikaweriya';
    const rawElectoral = getVal('electoralDivision');
    const rawGn = getVal('gnDivision');
    const rawPolling = getVal('pollingStation');
    const serviceCenter = getVal('serviceCenter') || 'Nikaweriya Head Office';
    const membershipNo = getVal('membershipNo');
    const dob = normalizeDotDate(getVal('dob')) || '1990-01-01';
    const registrationDate = normalizeDotDate(getVal('registrationDate')) || new Date().toISOString().slice(0, 10);
    const parsedAmount = parseAmountLkr(getVal('amountLkr'));
    const shareCount = Math.max(
      1,
      parseInt(getVal('shareCount') || '', 10) || (parsedAmount !== null ? Math.max(1, Math.round(parsedAmount / 500) || 1) : 1)
    );
    const totalSharesAmount = parsedAmount !== null ? parsedAmount : shareCount * 500;
    const remarks = getVal('remarks') || getVal('Remarks');

    if (!fullNameEn) {
      errorRows.push({ rowNum, reason: 'Missing required Full Name', raw });
      return;
    }

    if (mobile !== '—' && !/^[\d+\-\s()]{9,18}$/.test(mobile)) {
      errorRows.push({ rowNum, reason: `Invalid phone number format: ${mobile}`, raw });
      return;
    }

    if (dob && Number.isNaN(Date.parse(dob))) {
      errorRows.push({ rowNum, reason: `Invalid date of birth: ${dob}`, raw });
      return;
    }

    let normalizedNic = '';
    let nicRemark = '';
    if (nicRaw) {
      const nicCheck = validateSriLankanNic(nicRaw.replace(/\s+/g, ''));
      if (nicCheck.valid) {
        normalizedNic = nicCheck.normalized;
      } else {
        const cleanNo = membershipNo ? membershipNo.replace(/[^A-Za-z0-9]/g, '') : `ROW${rowNum}`;
        normalizedNic = `NO-NIC-${cleanNo || `ROW${rowNum}`}`;
        let suffix = 1;
        while (existingNics.has(normalizedNic) || seenNics.has(normalizedNic)) {
          normalizedNic = `NO-NIC-${cleanNo || `ROW${rowNum}`}-${suffix++}`;
        }
        nicRemark = `Raw NIC: ${nicRaw}`;
      }
    } else {
      const cleanNo = membershipNo ? membershipNo.replace(/[^A-Za-z0-9]/g, '') : `ROW${rowNum}`;
      normalizedNic = `NO-NIC-${cleanNo || `ROW${rowNum}`}`;
      let suffix = 1;
      while (existingNics.has(normalizedNic) || seenNics.has(normalizedNic)) {
        normalizedNic = `NO-NIC-${cleanNo || `ROW${rowNum}`}-${suffix++}`;
      }
    }

    if (existingNics.has(normalizedNic) || seenNics.has(normalizedNic)) {
      duplicateRows.push({ rowNum, nic: normalizedNic, reason: 'Duplicate NIC in database or file' });
      return;
    }
    if (membershipNo && (existingNos.has(membershipNo.toUpperCase()) || seenNos.has(membershipNo.toUpperCase()))) {
      duplicateRows.push({ rowNum, nic: normalizedNic, reason: `Duplicate Membership No ${membershipNo}` });
      return;
    }

    const matchedElectoral = findElectoral(rawElectoral);
    const matchedGn = findGn(rawGn);
    const matchedPolling = selectedPolling;
    const hasPending = !matchedGn && !matchedPolling;
    if (hasPending) pendingAssignmentCount += 1;

    const pendingNotes: string[] = [];
    if (!matchedElectoral && rawElectoral) pendingNotes.push(`Electoral="${rawElectoral}"`);
    if (!matchedGn && rawGn) pendingNotes.push(`GN="${rawGn}"`);
    if (!matchedPolling && rawPolling) pendingNotes.push(`Polling="${rawPolling}"`);

    seenNics.add(normalizedNic);
    if (membershipNo) seenNos.add(membershipNo.toUpperCase());

    const resolvedFullNameSi =
      fullNameSi || (/[\u0D80-\u0DFF]/.test(fullNameEn) ? fullNameEn : null);

    validRows.push({
      membershipNo: membershipNo || undefined,
      fullNameEn,
      nameWithInitialsEn: getVal('nameWithInitialsEn') || fullNameEn,
      fullNameSi: resolvedFullNameSi,
      nic: normalizedNic,
      dob,
      registrationDate,
      gender: getVal('gender') || 'Male',
      address,
      gnDivision: matchedGn ? `${matchedGn.code} - ${matchedGn.name}` : rawGn || 'Unassigned',
      electoralDivisionId: matchedElectoral?.id || null,
      gnDivisionId: matchedGn?.id || null,
      pollingStationId: matchedPolling?.id || null,
      adminAssignmentStatus: hasPending ? 'PENDING_ASSIGNMENT' : 'MATCHED',
      pendingAdminNote: [remarks, nicRemark].filter(Boolean).join(' | ') || (pendingNotes.length > 0 ? `Pending Assignment: ${pendingNotes.join(', ')}` : null),
      serviceCenter,
      mobile,
      shareCount,
      totalSharesAmount,
    });
  });

  return res.json({
    totalRows: rows.length,
    validCount: validRows.length,
    duplicateCount: duplicateRows.length,
    errorCount: errorRows.length,
    pendingAssignmentCount,
    validRows,
    duplicateRows,
    errorRows,
  });
});

const commitSchema = z.object({
  fileName: z.string(),
  fileType: z.string().default('CSV/XLSX'),
  totalRows: z.number().int(),
  duplicateCount: z.number().int().default(0),
  errorCount: z.number().int().default(0),
  validRows: z.array(
    z.object({
      membershipNo: z.string().optional(),
      fullNameEn: z.string(),
      nameWithInitialsEn: z.string().optional(),
      fullNameSi: z.string().nullable().optional(),
      nic: z.string(),
      dob: z.string(),
      registrationDate: z.string().optional(),
      gender: z.string(),
      address: z.string(),
      gnDivision: z.string(),
      electoralDivisionId: z.string().nullable().optional(),
      gnDivisionId: z.string().nullable().optional(),
      pollingStationId: z.string().min(1, 'Polling Division is required for every imported member.'),
      adminAssignmentStatus: z.string().optional(),
      pendingAdminNote: z.string().nullable().optional(),
      serviceCenter: z.string(),
      mobile: z.string(),
      shareCount: z.number().int().min(1).default(1),
      totalSharesAmount: z.number().optional(),
    })
  ),
});

importExportRouter.post('/commit', requireAuth, requirePermission('members:create'), async (req, res) => {
  const parsed = commitSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
  const d = parsed.data;

  if (d.validRows.length === 0) {
    return res.status(400).json({ error: 'No valid non-duplicate rows to import.' });
  }

  const existingMembers = await prisma.member.findMany({
    select: { nic: true, membershipNo: true },
  });
  const existingNics = new Set(existingMembers.map((m) => m.nic.toUpperCase()));
  const existingNos = new Set(existingMembers.map((m) => m.membershipNo.toUpperCase()));

  const year = new Date().getFullYear();
  const prefix = `NKW-${year}-`;
  let seq = 500;
  for (const r of existingMembers) {
    if (r.membershipNo.startsWith(prefix)) {
      const n = parseInt(r.membershipNo.slice(prefix.length), 10);
      if (!Number.isNaN(n) && n > seq) seq = n;
    }
  }

  const regDate = new Date().toISOString().slice(0, 10);
  const CHUNK_SIZE = 50;
  let importedCount = 0;
  let skippedDuplicateCount = 0;

  try {
    for (let i = 0; i < d.validRows.length; i += CHUNK_SIZE) {
      const chunk = d.validRows.slice(i, i + CHUNK_SIZE);
      await prisma.$transaction(async (tx) => {
        for (const row of chunk) {
          const nicUpper = row.nic.toUpperCase();
          const noUpper = row.membershipNo ? row.membershipNo.toUpperCase() : '';
          if (existingNics.has(nicUpper) || (noUpper && existingNos.has(noUpper))) {
            skippedDuplicateCount += 1;
            continue;
          }
          seq += 1;
          const membershipNo = row.membershipNo || `${prefix}${String(seq).padStart(4, '0')}`;
          await tx.member.create({
            data: {
              membershipNo,
              fullNameEn: row.fullNameEn,
              nameWithInitialsEn: row.nameWithInitialsEn || row.fullNameEn,
              fullNameSi: row.fullNameSi || null,
              nic: row.nic,
              dob: row.dob,
              gender: row.gender,
              address: row.address,
              gnDivision: row.gnDivision,
              electoralDivisionId: row.electoralDivisionId || null,
              gnDivisionId: row.gnDivisionId || null,
              pollingStationId: row.pollingStationId || null,
              remarks: row.pendingAdminNote || null,
              serviceCenter: row.serviceCenter,
              mobile: row.mobile,
              whatsapp: row.mobile,
              status: 'ACTIVE',
              registrationDate: row.registrationDate || regDate,
              shareCount: row.shareCount,
              totalSharesAmount: row.totalSharesAmount ?? row.shareCount * 500,
              createdByUserId: req.auth!.userId,
            },
          });
          existingNics.add(nicUpper);
          existingNos.add(membershipNo.toUpperCase());
          importedCount += 1;
        }
      });
    }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Database error during import commit.';
    return res.status(409).json({ error: `Import failed: ${msg}` });
  }

  const totalDuplicates = d.duplicateCount + skippedDuplicateCount;

  const job = await prisma.importJob.create({
    data: {
      fileName: d.fileName,
      fileType: d.fileType,
      totalRows: d.totalRows,
      importedCount,
      duplicateCount: totalDuplicates,
      errorCount: d.errorCount,
      summaryJson: JSON.stringify({ importedCount, duplicateCount: totalDuplicates, errorCount: d.errorCount }),
      createdByName: req.auth!.displayName,
    },
  });

  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: 'BULK_IMPORT',
    module: 'Data Import & Export',
    entityType: 'ImportJob',
    entityId: job.id,
    ipAddress: getClientIp(req),
    description: `Imported ${importedCount} members from ${d.fileName} (Skipped ${totalDuplicates} duplicates, ${d.errorCount} errors).`,
  });

  return res.status(201).json({ job });
});
