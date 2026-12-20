import { Router } from 'express';
import path from 'node:path';
import fs from 'node:fs';
import PDFDocument from 'pdfkit';
import * as XLSX from 'xlsx';
import { prisma } from '../lib/prisma.js';
import { requireAuth, requirePermission, getClientIp } from '../middleware/auth.js';
import { maskNic } from '../lib/crypto.js';
import { writeAuditLog } from '../lib/audit.js';

export const reportsRouter = Router();

export type ReportType =
  | 'complete_register'
  | 'active_members'
  | 'inactive_members'
  | 'new_registrations'
  | 'updated_members'
  | 'gn_division_summary'
  | 'service_center_summary'
  | 'share_count'
  | 'member_details'
  | 'membership_status'
  | 'recommendations';

const REPORT_TITLES: Record<ReportType, string> = {
  complete_register: 'Complete Member Register',
  active_members: 'Active Member Report',
  inactive_members: 'Inactive Member Report',
  new_registrations: 'New Registration Report',
  updated_members: 'Updated Member Profiles Report',
  gn_division_summary: 'Grama Niladhari (GN) Division-wise Report',
  service_center_summary: 'Service Center-wise Report',
  share_count: 'Share Count & Capital Report',
  member_details: 'Member Details Report',
  membership_status: 'Membership Status Summary Report',
  recommendations: 'Member Recommendation Report',
};

async function buildReportDataset(params: {
  type: ReportType;
  startDate?: string;
  endDate?: string;
  gnDivision?: string;
  serviceCenter?: string;
  status?: string;
}) {
  const { type, startDate, endDate, gnDivision, serviceCenter, status } = params;
  const where: Record<string, unknown> = {
    ...(gnDivision && gnDivision !== 'ALL' ? { gnDivision } : {}),
    ...(serviceCenter && serviceCenter !== 'ALL' ? { serviceCenter } : {}),
    ...(status && status !== 'ALL' ? { status } : {}),
    ...(startDate || endDate
      ? {
          registrationDate: {
            ...(startDate ? { gte: startDate } : {}),
            ...(endDate ? { lte: endDate } : {}),
          },
        }
      : {}),
  };

  if (type === 'active_members') where.status = 'ACTIVE';
  if (type === 'inactive_members') where.status = { in: ['INACTIVE', 'SUSPENDED', 'REJECTED'] };
  if (type === 'updated_members') where.isUpdatedProfile = true;

  if (type === 'recommendations') {
    const recs = await prisma.recommendation.findMany({
      orderBy: { createdAt: 'desc' },
      take: 1000,
      include: {
        member: { select: { membershipNo: true, fullNameEn: true, gnDivision: true, serviceCenter: true } },
      },
    });
    return {
      title: REPORT_TITLES[type],
      columns: ['Member No', 'Member Name', 'Category', 'Recommender', 'Designation', 'Institution', 'Decision', 'Date'],
      rows: recs.map((r) => [
        r.member.membershipNo,
        r.member.fullNameEn,
        r.recommenderType || r.stage,
        r.officerName || r.decidedByName || 'Pending',
        r.officerDesignation || '—',
        r.institutionName || '—',
        r.decision,
        r.recommendationDate || r.createdAt.toISOString().slice(0, 10),
      ]),
    };
  }

  const members = await prisma.member.findMany({
    where,
    include: { pollingStation: { select: { code: true, name: true, nameSi: true } } },
    orderBy: { membershipNo: 'asc' },
    take: 5000,
  });

  if (type === 'gn_division_summary') {
    const map = new Map<string, { total: number; active: number; shares: number; amount: number }>();
    for (const m of members) {
      const cur = map.get(m.gnDivision) || { total: 0, active: 0, shares: 0, amount: 0 };
      cur.total += 1;
      if (m.status === 'ACTIVE') cur.active += 1;
      cur.shares += m.shareCount;
      cur.amount += m.totalSharesAmount;
      map.set(m.gnDivision, cur);
    }
    return {
      title: REPORT_TITLES[type],
      columns: ['GN Division', 'Total Members', 'Active Members', 'Total Share Units', 'Total Share Capital (LKR)'],
      rows: Array.from(map.entries()).map(([k, v]) => [k, v.total, v.active, v.shares, v.amount]),
    };
  }

  if (type === 'service_center_summary') {
    const map = new Map<string, { total: number; active: number; shares: number; amount: number }>();
    for (const m of members) {
      const cur = map.get(m.serviceCenter) || { total: 0, active: 0, shares: 0, amount: 0 };
      cur.total += 1;
      if (m.status === 'ACTIVE') cur.active += 1;
      cur.shares += m.shareCount;
      cur.amount += m.totalSharesAmount;
      map.set(m.serviceCenter, cur);
    }
    return {
      title: REPORT_TITLES[type],
      columns: ['Service Center', 'Total Members', 'Active Members', 'Total Share Units', 'Total Share Capital (LKR)'],
      rows: Array.from(map.entries()).map(([k, v]) => [k, v.total, v.active, v.shares, v.amount]),
    };
  }

  if (type === 'membership_status') {
    const map = new Map<string, { count: number; shares: number }>();
    for (const m of members) {
      const cur = map.get(m.status) || { count: 0, shares: 0 };
      cur.count += 1;
      cur.shares += m.totalSharesAmount;
      map.set(m.status, cur);
    }
    return {
      title: REPORT_TITLES[type],
      columns: ['Membership Status', 'Member Count', 'Share Capital (LKR)'],
      rows: Array.from(map.entries()).map(([k, v]) => [k, v.count, v.shares]),
    };
  }

  if (type === 'share_count') {
    return {
      title: REPORT_TITLES[type],
      columns: ['Member No', 'Full Name', 'Service Center', 'Polling Division', 'GN Division', 'Share Count', 'Share Capital (LKR)', 'Status'],
      rows: members.map((m) => [
        m.membershipNo,
        m.fullNameEn,
        m.serviceCenter,
        m.pollingStation?.nameSi || m.pollingStation?.name || '—',
        m.gnDivision,
        m.shareCount,
        m.totalSharesAmount,
        m.status,
      ]),
    };
  }

  return {
    title: REPORT_TITLES[type] || 'Cooperative Member Report',
    columns: ['Member No', 'Full Name', 'Name w/ Initials', 'NIC (Masked)', 'Mobile', 'Polling Division', 'GN Division', 'Service Center', 'Shares', 'Reg Date', 'Status'],
    rows: members.map((m) => [
      m.membershipNo,
      m.fullNameEn,
      m.nameWithInitialsEn || m.fullNameEn,
      maskNic(m.nic),
      m.mobile,
      m.pollingStation?.nameSi || m.pollingStation?.name || '—',
      m.gnDivision,
      m.serviceCenter,
      m.shareCount,
      m.registrationDate,
      m.status,
    ]),
  };
}

reportsRouter.get('/data', requireAuth, requirePermission('members:view'), async (req, res) => {
  const type = (String(req.query.type || 'complete_register') as ReportType) in REPORT_TITLES
    ? (String(req.query.type) as ReportType)
    : 'complete_register';

  const dataset = await buildReportDataset({
    type,
    startDate: req.query.startDate ? String(req.query.startDate) : undefined,
    endDate: req.query.endDate ? String(req.query.endDate) : undefined,
    gnDivision: req.query.gnDivision ? String(req.query.gnDivision) : undefined,
    serviceCenter: req.query.serviceCenter ? String(req.query.serviceCenter) : undefined,
    status: req.query.status ? String(req.query.status) : undefined,
  });

  return res.json({ type, ...dataset, totalRows: dataset.rows.length });
});

reportsRouter.get('/export/xlsx', requireAuth, requirePermission('members:export'), async (req, res) => {
  const type = (String(req.query.type || 'complete_register') as ReportType) in REPORT_TITLES
    ? (String(req.query.type) as ReportType)
    : 'complete_register';

  const dataset = await buildReportDataset({
    type,
    startDate: req.query.startDate ? String(req.query.startDate) : undefined,
    endDate: req.query.endDate ? String(req.query.endDate) : undefined,
    gnDivision: req.query.gnDivision ? String(req.query.gnDivision) : undefined,
    serviceCenter: req.query.serviceCenter ? String(req.query.serviceCenter) : undefined,
    status: req.query.status ? String(req.query.status) : undefined,
  });

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([
    ['NIKAWERIYA COOPERATIVE SOCIETY — OFFICIAL REPORT'],
    [dataset.title, `Generated: ${new Date().toISOString().slice(0, 19).replace('T', ' ')}`],
    [],
    dataset.columns,
    ...dataset.rows,
  ]);
  XLSX.utils.book_append_sheet(wb, ws, 'Report');
  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: 'REPORT_EXPORT_XLSX',
    module: 'Reports & Analytics',
    ipAddress: getClientIp(req),
    description: `Exported ${dataset.title} (${dataset.rows.length} rows) to Excel (.xlsx).`,
  });

  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="nikaweriya-${type}.xlsx"`);
  return res.send(buf);
});

reportsRouter.get('/export/pdf', requireAuth, requirePermission('members:export'), async (req, res) => {
  const type = (String(req.query.type || 'complete_register') as ReportType) in REPORT_TITLES
    ? (String(req.query.type) as ReportType)
    : 'complete_register';

  const dataset = await buildReportDataset({
    type,
    startDate: req.query.startDate ? String(req.query.startDate) : undefined,
    endDate: req.query.endDate ? String(req.query.endDate) : undefined,
    gnDivision: req.query.gnDivision ? String(req.query.gnDivision) : undefined,
    serviceCenter: req.query.serviceCenter ? String(req.query.serviceCenter) : undefined,
    status: req.query.status ? String(req.query.status) : undefined,
  });

  const emblemPath = path.resolve(process.cwd(), 'public', 'assets', 'official-emblem.png');

  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: 'REPORT_EXPORT_PDF',
    module: 'Reports & Analytics',
    ipAddress: getClientIp(req),
    description: `Exported ${dataset.title} (${dataset.rows.length} rows) to Government PDF.`,
  });

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="nikaweriya-${type}.pdf"`);

  const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 36 });
  doc.pipe(res);

  if (fs.existsSync(emblemPath)) {
    doc.image(emblemPath, 36, 30, { width: 44, height: 44 });
  }
  doc.fontSize(15).fillColor('#8E0B56').text('NIKAWERIYA COOPERATIVE SOCIETY LTD', 90, 32);
  doc.fontSize(11).fillColor('#29212A').text(dataset.title, 90, 50);
  doc.fontSize(8.5).fillColor('#4D444E').text(
    `Generated: ${new Date().toISOString().slice(0, 19).replace('T', ' ')} | Prepared by: ${req.auth!.displayName} (${req.auth!.roleName}) | Total Records: ${dataset.rows.length}`,
    90,
    66
  );
  doc.moveTo(36, 84).lineTo(806, 84).lineWidth(1.5).stroke('#D6A43B');

  let y = 96;
  const colWidth = Math.floor(770 / Math.max(1, dataset.columns.length));

  const drawHeader = () => {
    doc.rect(36, y, 770, 20).fill('#8E0B56');
    doc.fillColor('#FFFFFF').fontSize(8);
    dataset.columns.forEach((col, i) => {
      doc.text(String(col), 40 + i * colWidth, y + 6, { width: colWidth - 6, ellipsis: true });
    });
    y += 22;
  };

  drawHeader();

  for (let rIdx = 0; rIdx < Math.min(dataset.rows.length, 400); rIdx++) {
    if (y > 540) {
      doc.addPage({ size: 'A4', layout: 'landscape', margin: 36 });
      y = 40;
      drawHeader();
    }
    if (rIdx % 2 === 1) {
      doc.rect(36, y, 770, 18).fill('#FFF6FA');
    }
    doc.fillColor('#29212A').fontSize(7.5);
    dataset.rows[rIdx].forEach((cell, i) => {
      doc.text(String(cell ?? ''), 40 + i * colWidth, y + 5, { width: colWidth - 6, ellipsis: true });
    });
    y += 18;
  }

  doc.end();
});

// ============================================================================
// ADVANCED CUSTOM REPORT BUILDER APIs
// ============================================================================

export interface CustomReportColumnDef {
  key: string;
  defaultLabel: string;
  width: number; // relative weight or px
  sortable: boolean;
  sensitive?: boolean;
  type?: 'string' | 'number' | 'date';
}

export const CUSTOM_REPORT_COLUMNS: CustomReportColumnDef[] = [
  { key: 'membershipNo', defaultLabel: 'Member No', width: 95, sortable: true, type: 'string' },
  { key: 'fullNameSi', defaultLabel: 'Full Name (Sinhala)', width: 180, sortable: true, type: 'string' },
  { key: 'fullNameEn', defaultLabel: 'Full Name (English)', width: 170, sortable: true, type: 'string' },
  { key: 'nameWithInitialsSi', defaultLabel: 'Name with Initials (Si)', width: 160, sortable: true, type: 'string' },
  { key: 'nameWithInitialsEn', defaultLabel: 'Name with Initials (En)', width: 150, sortable: true, type: 'string' },
  { key: 'nic', defaultLabel: 'NIC Number', width: 110, sortable: true, sensitive: true, type: 'string' },
  { key: 'address', defaultLabel: 'Address (ලිපිනය)', width: 200, sortable: false, type: 'string' },
  { key: 'mobile', defaultLabel: 'Mobile Number', width: 105, sortable: true, type: 'string' },
  { key: 'email', defaultLabel: 'Email', width: 140, sortable: true, type: 'string' },
  { key: 'pollingDivision', defaultLabel: 'Polling Division', width: 120, sortable: false, type: 'string' },
  { key: 'gnDivision', defaultLabel: 'GN Division', width: 120, sortable: true, type: 'string' },
  { key: 'category', defaultLabel: 'Category', width: 90, sortable: true, type: 'string' },
  { key: 'shareCount', defaultLabel: 'Shares', width: 70, sortable: true, type: 'number' },
  { key: 'totalSharesAmount', defaultLabel: 'Share Capital (LKR)', width: 100, sortable: true, type: 'number' },
  { key: 'registrationDate', defaultLabel: 'Joined Date', width: 95, sortable: true, type: 'date' },
  { key: 'status', defaultLabel: 'Status', width: 85, sortable: true, type: 'string' },
  { key: 'gender', defaultLabel: 'Gender', width: 75, sortable: true, type: 'string' },
  { key: 'dob', defaultLabel: 'Date of Birth', width: 95, sortable: true, type: 'date' },
  { key: 'occupation', defaultLabel: 'Occupation', width: 120, sortable: true, type: 'string' },
  { key: 'isUpdatedProfile', defaultLabel: 'Profile Updated', width: 95, sortable: true, type: 'string' },
];

const PRIVILEGED_ROLES = new Set(['SUPER_ADMIN', 'ADMIN', 'CHAIRMAN', 'SECRETARY']);

function buildCustomWhere(filters: {
  search?: string;
  membershipNo?: string;
  memberName?: string;
  nic?: string;
  gnDivisions?: string[];
  pollingDivisionIds?: string[];
  statuses?: string[];
  startDate?: string;
  endDate?: string;
  minShares?: number | string;
  maxShares?: number | string;
  updatedOnly?: boolean;
}) {
  const andClauses: Record<string, unknown>[] = [];

  if (filters.search && filters.search.trim()) {
    const q = filters.search.trim();
    andClauses.push({
      OR: [
        { membershipNo: { contains: q } },
        { fullNameEn: { contains: q } },
        { fullNameSi: { contains: q } },
        { nameWithInitialsSi: { contains: q } },
        { nameWithInitialsEn: { contains: q } },
        { nic: { contains: q } },
        { mobile: { contains: q } },
        { address: { contains: q } },
      ],
    });
  }

  if (filters.membershipNo?.trim()) {
    andClauses.push({ membershipNo: { contains: filters.membershipNo.trim() } });
  }

  if (filters.memberName?.trim()) {
    const nq = filters.memberName.trim();
    andClauses.push({
      OR: [
        { fullNameEn: { contains: nq } },
        { fullNameSi: { contains: nq } },
        { nameWithInitialsSi: { contains: nq } },
        { nameWithInitialsEn: { contains: nq } },
      ],
    });
  }

  if (filters.nic?.trim()) {
    andClauses.push({ nic: { contains: filters.nic.trim() } });
  }

  if (Array.isArray(filters.gnDivisions) && filters.gnDivisions.length > 0) {
    andClauses.push({ gnDivision: { in: filters.gnDivisions } });
  }

  if (Array.isArray(filters.pollingDivisionIds) && filters.pollingDivisionIds.length > 0) {
    andClauses.push({ pollingStationId: { in: filters.pollingDivisionIds } });
  }

  if (Array.isArray(filters.statuses) && filters.statuses.length > 0) {
    andClauses.push({ status: { in: filters.statuses } });
  }

  if (filters.startDate || filters.endDate) {
    andClauses.push({
      registrationDate: {
        ...(filters.startDate ? { gte: filters.startDate } : {}),
        ...(filters.endDate ? { lte: filters.endDate } : {}),
      },
    });
  }

  const minS = filters.minShares !== undefined && filters.minShares !== '' ? Number(filters.minShares) : undefined;
  const maxS = filters.maxShares !== undefined && filters.maxShares !== '' ? Number(filters.maxShares) : undefined;
  if (minS !== undefined && !Number.isNaN(minS)) {
    andClauses.push({ shareCount: { gte: minS } });
  }
  if (maxS !== undefined && !Number.isNaN(maxS)) {
    andClauses.push({ shareCount: { lte: maxS } });
  }

  if (filters.updatedOnly) {
    andClauses.push({ isUpdatedProfile: true });
  }

  return andClauses.length > 0 ? { AND: andClauses } : {};
}

function extractColumnValue(
  m: any,
  key: string,
  canViewSensitive: boolean,
): string | number {
  switch (key) {
    case 'membershipNo':
      return m.membershipNo || '—';
    case 'fullNameSi':
      return m.fullNameSi || m.fullNameEn || '—';
    case 'fullNameEn':
      return m.fullNameEn || '—';
    case 'nameWithInitialsSi':
      return m.nameWithInitialsSi || m.fullNameSi || '—';
    case 'nameWithInitialsEn':
      return m.nameWithInitialsEn || m.fullNameEn || '—';
    case 'nic':
      if (!m.nic) return '—';
      return canViewSensitive ? m.nic : maskNic(m.nic);
    case 'address':
      return m.address || '—';
    case 'mobile':
      return m.mobile || '—';
    case 'email':
      return m.email || '—';
    case 'pollingDivision':
      return m.pollingStation ? (m.pollingStation.nameSi || m.pollingStation.name) : 'Unassigned';
    case 'gnDivision':
      return m.gnDivision || 'Unassigned';
    case 'category':
      return m.category || 'Member';
    case 'shareCount':
      return Number(m.shareCount ?? 0);
    case 'totalSharesAmount':
      return Number(m.totalSharesAmount ?? 0);
    case 'registrationDate':
      return m.registrationDate || '—';
    case 'status':
      return m.status || 'ACTIVE';
    case 'gender':
      return m.gender || '—';
    case 'dob':
      return m.dob || '—';
    case 'occupation':
      return m.occupation || '—';
    case 'isUpdatedProfile':
      return m.isUpdatedProfile ? 'Yes' : 'No';
    default:
      return '—';
  }
}

reportsRouter.get('/custom/columns', requireAuth, (_req, res) => {
  res.json({ columns: CUSTOM_REPORT_COLUMNS });
});

reportsRouter.post('/custom/preview', requireAuth, async (req, res) => {
  const {
    columns = [],
    filters = {},
    sortBy = 'membershipNo',
    sortDir = 'asc',
    page = 1,
    pageSize = 25,
  } = req.body || {};

  const validCols = (Array.isArray(columns) ? columns : []).filter((c: any) =>
    CUSTOM_REPORT_COLUMNS.some((def) => def.key === c.key),
  );
  if (validCols.length === 0) {
    res.json({ rows: [], totalCount: 0, totalShareCapital: 0, page: 1, pageSize: 25, totalPages: 1 });
    return;
  }

  const where = buildCustomWhere(filters);
  const safePageSize = Math.min(Math.max(Number(pageSize) || 25, 10), 200);
  const safePage = Math.max(Number(page) || 1, 1);

  const sortableDef = CUSTOM_REPORT_COLUMNS.find((d) => d.key === sortBy && d.sortable);
  const orderField = sortableDef ? sortableDef.key : 'membershipNo';
  const orderDirection = sortDir === 'desc' ? 'desc' : 'asc';

  const [totalCount, agg, members] = await Promise.all([
    prisma.member.count({ where }),
    prisma.member.aggregate({ where, _sum: { totalSharesAmount: true } }),
    prisma.member.findMany({
      where,
      include: { pollingStation: { select: { code: true, name: true, nameSi: true } } },
      orderBy: { [orderField]: orderDirection },
      skip: (safePage - 1) * safePageSize,
      take: safePageSize,
    }),
  ]);

  const userRole = (req as any).auth?.role || '';
  const canViewSensitive = PRIVILEGED_ROLES.has(userRole);

  const rows = members.map((m) => {
    const row: Record<string, string | number> = { id: m.id };
    for (const col of validCols) {
      row[col.key] = extractColumnValue(m, col.key, canViewSensitive);
    }
    return row;
  });

  res.json({
    rows,
    totalCount,
    totalShareCapital: Number(agg._sum.totalSharesAmount ?? 0),
    page: safePage,
    pageSize: safePageSize,
    totalPages: Math.max(1, Math.ceil(totalCount / safePageSize)),
  });
});

reportsRouter.post('/custom/export/pdf', requireAuth, async (req, res) => {
  const {
    columns = [],
    filters = {},
    sortBy = 'membershipNo',
    sortDir = 'asc',
    layout = {},
  } = req.body || {};

  const validCols: Array<{ key: string; label: string; width: number }> = (Array.isArray(columns) ? columns : [])
    .filter((c: any) => CUSTOM_REPORT_COLUMNS.some((def) => def.key === c.key))
    .map((c: any) => {
      const def = CUSTOM_REPORT_COLUMNS.find((d) => d.key === c.key)!;
      return {
        key: def.key,
        label: String(c.label || def.defaultLabel),
        width: Math.max(40, Number(c.width) || def.width),
      };
    });

  if (validCols.length === 0) {
    res.status(400).json({ error: 'Select at least one column to export' });
    return;
  }

  const where = buildCustomWhere(filters);
  const sortableDef = CUSTOM_REPORT_COLUMNS.find((d) => d.key === sortBy && d.sortable);
  const orderField = sortableDef ? sortableDef.key : 'membershipNo';
  const orderDirection = sortDir === 'desc' ? 'desc' : 'asc';

  const [totalCount, agg, members] = await Promise.all([
    prisma.member.count({ where }),
    prisma.member.aggregate({ where, _sum: { totalSharesAmount: true } }),
    prisma.member.findMany({
      where,
      include: { pollingStation: { select: { code: true, name: true, nameSi: true } } },
      orderBy: { [orderField]: orderDirection },
      take: 5000,
    }),
  ]);

  const userRole = (req as any).auth?.role || '';
  const canViewSensitive = PRIVILEGED_ROLES.has(userRole);

  const orientation = layout.orientation === 'portrait' ? 'portrait' : 'landscape';
  const paperSize = ['A4', 'A3', 'LETTER'].includes(layout.paperSize) ? layout.paperSize : 'A4';
  const baseFontSize = Math.min(Math.max(Number(layout.fontSize) || 8, 6.5), 12);
  const rowPadding = layout.tableSpacing === 'compact' ? 4 : layout.tableSpacing === 'relaxed' ? 9 : 6;
  const showHeader = layout.showHeader !== false;
  const showFooter = layout.showFooter !== false;
  const showPageNumbers = layout.showPageNumbers !== false;
  const showGeneratedDate = layout.showGeneratedDate !== false;
  const showTotalCount = layout.showTotalCount !== false;
  const title = String(layout.title || 'Nikaweriya Cooperative Society');
  const subtitle = String(layout.subtitle || 'Members Register Report');

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="custom-report-${Date.now()}.pdf"`);

  const doc = new PDFDocument({ size: paperSize, layout: orientation, margin: 28, bufferPages: true });
  doc.pipe(res);

  const sinhalaFontPath = 'C:\\Windows\\Fonts\\iskpota.ttf';
  const hasSinhalaFont = fs.existsSync(sinhalaFontPath);
  if (hasSinhalaFont) {
    doc.registerFont('Sinhala', sinhalaFontPath);
    doc.font('Sinhala');
  }

  const pageWidth = doc.page.width - 56;
  const totalWeight = validCols.reduce((acc, c) => acc + c.width, 0);
  const colWidths = validCols.map((c) => (c.width / totalWeight) * pageWidth);

  const drawHeader = () => {
    let y = 26;
    if (showHeader) {
      doc.fontSize(14).fillColor('#CC0000').text(title, 28, y, { align: 'center', width: pageWidth });
      y += 18;
      doc.fontSize(10).fillColor('#334155').text(subtitle, 28, y, { align: 'center', width: pageWidth });
      y += 14;
      const metaParts: string[] = [];
      if (showGeneratedDate) metaParts.push(`Generated: ${new Date().toLocaleString()}`);
      if (showTotalCount) metaParts.push(`Total Members: ${totalCount.toLocaleString()}`);
      if (showTotalCount) metaParts.push(`Total Share Capital: Rs. ${Number(agg._sum.totalSharesAmount ?? 0).toLocaleString()}`);
      if (metaParts.length > 0) {
        doc.fontSize(8).fillColor('#64748B').text(metaParts.join('   |   '), 28, y, { align: 'center', width: pageWidth });
        y += 13;
      }
      doc.moveTo(28, y).lineTo(doc.page.width - 28, y).lineWidth(1.5).strokeColor('#CC0000').stroke();
      y += 8;
    }
    return y;
  };

  const drawTableHeader = (y: number) => {
    const headerH = baseFontSize + rowPadding * 2 + 4;
    doc.rect(28, y, pageWidth, headerH).fill('#CC0000');
    doc.fillColor('#FFFFFF').fontSize(baseFontSize);
    let x = 28;
    validCols.forEach((col, i) => {
      doc.text(col.label, x + 4, y + rowPadding, { width: colWidths[i] - 8, ellipsis: true, lineBreak: false });
      x += colWidths[i];
    });
    return y + headerH;
  };

  let y = drawHeader();
  y = drawTableHeader(y);

  const rowH = baseFontSize + rowPadding * 2 + 2;
  members.forEach((m, idx) => {
    if (y + rowH > doc.page.height - 42) {
      doc.addPage();
      y = 28;
      y = drawTableHeader(y);
    }
    if (idx % 2 === 1) {
      doc.rect(28, y, pageWidth, rowH).fill('#F8FAFC');
    }
    doc.fillColor('#1E293B').fontSize(baseFontSize);
    let x = 28;
    validCols.forEach((col, i) => {
      const val = String(extractColumnValue(m, col.key, canViewSensitive));
      doc.text(val, x + 4, y + rowPadding, { width: colWidths[i] - 8, ellipsis: true, lineBreak: false });
      x += colWidths[i];
    });
    doc.moveTo(28, y + rowH).lineTo(doc.page.width - 28, y + rowH).lineWidth(0.3).strokeColor('#E2E8F0').stroke();
    y += rowH;
  });

  if (showFooter || showPageNumbers) {
    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i++) {
      doc.switchToPage(i);
      const footerY = doc.page.height - 26;
      doc.fontSize(7.5).fillColor('#64748B');
      if (showFooter) {
        doc.text(`${title} | ${new Date().toLocaleDateString()}`, 28, footerY, { align: 'left', width: pageWidth / 2 });
      }
      if (showPageNumbers) {
        doc.text(`Page ${i + 1} of ${range.count}`, 28 + pageWidth / 2, footerY, { align: 'right', width: pageWidth / 2 });
      }
    }
  }

  await writeAuditLog({
    actorName: (req as any).auth?.fullName,
    actorRole: (req as any).auth?.role,
    action: 'EXPORT_CUSTOM_PDF',
    module: 'REPORTS',
    description: `Exported custom PDF report (${members.length} rows, ${validCols.length} columns)`,
    ipAddress: getClientIp(req),
  });

  doc.end();
});

reportsRouter.post('/custom/export/xlsx', requireAuth, async (req, res) => {
  const { columns = [], filters = {}, sortBy = 'membershipNo', sortDir = 'asc', layout = {} } = req.body || {};
  const validCols: Array<{ key: string; label: string; type?: string }> = (Array.isArray(columns) ? columns : [])
    .filter((c: any) => CUSTOM_REPORT_COLUMNS.some((def) => def.key === c.key))
    .map((c: any) => {
      const def = CUSTOM_REPORT_COLUMNS.find((d) => d.key === c.key)!;
      return { key: def.key, label: String(c.label || def.defaultLabel), type: def.type };
    });

  if (validCols.length === 0) {
    res.status(400).json({ error: 'Select at least one column to export' });
    return;
  }

  const where = buildCustomWhere(filters);
  const sortableDef = CUSTOM_REPORT_COLUMNS.find((d) => d.key === sortBy && d.sortable);
  const orderField = sortableDef ? sortableDef.key : 'membershipNo';
  const orderDirection = sortDir === 'desc' ? 'desc' : 'asc';

  const members = await prisma.member.findMany({
    where,
    include: { pollingStation: { select: { code: true, name: true, nameSi: true } } },
    orderBy: { [orderField]: orderDirection },
    take: 25000,
  });

  const userRole = (req as any).auth?.role || '';
  const canViewSensitive = PRIVILEGED_ROLES.has(userRole);

  const sheetData: Array<Array<string | number>> = [validCols.map((c) => c.label)];
  for (const m of members) {
    sheetData.push(validCols.map((c) => extractColumnValue(m, c.key, canViewSensitive)));
  }

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(sheetData);
  XLSX.utils.book_append_sheet(wb, ws, String(layout.title || 'Custom Report').slice(0, 31));
  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

  await writeAuditLog({
    actorName: (req as any).auth?.fullName,
    actorRole: (req as any).auth?.role,
    action: 'EXPORT_CUSTOM_XLSX',
    module: 'REPORTS',
    description: `Exported custom Excel report (${members.length} rows, ${validCols.length} columns)`,
    ipAddress: getClientIp(req),
  });

  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="custom-report-${Date.now()}.xlsx"`);
  res.send(buf);
});

reportsRouter.post('/custom/export/csv', requireAuth, async (req, res) => {
  const { columns = [], filters = {}, sortBy = 'membershipNo', sortDir = 'asc' } = req.body || {};
  const validCols: Array<{ key: string; label: string }> = (Array.isArray(columns) ? columns : [])
    .filter((c: any) => CUSTOM_REPORT_COLUMNS.some((def) => def.key === c.key))
    .map((c: any) => {
      const def = CUSTOM_REPORT_COLUMNS.find((d) => d.key === c.key)!;
      return { key: def.key, label: String(c.label || def.defaultLabel) };
    });

  if (validCols.length === 0) {
    res.status(400).json({ error: 'Select at least one column to export' });
    return;
  }

  const where = buildCustomWhere(filters);
  const sortableDef = CUSTOM_REPORT_COLUMNS.find((d) => d.key === sortBy && d.sortable);
  const orderField = sortableDef ? sortableDef.key : 'membershipNo';
  const orderDirection = sortDir === 'desc' ? 'desc' : 'asc';

  const members = await prisma.member.findMany({
    where,
    include: { pollingStation: { select: { code: true, name: true, nameSi: true } } },
    orderBy: { [orderField]: orderDirection },
    take: 25000,
  });

  const userRole = (req as any).auth?.role || '';
  const canViewSensitive = PRIVILEGED_ROLES.has(userRole);

  const escapeCsv = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  const lines = [validCols.map((c) => escapeCsv(c.label)).join(',')];
  for (const m of members) {
    lines.push(validCols.map((c) => escapeCsv(extractColumnValue(m, c.key, canViewSensitive))).join(','));
  }

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="custom-report-${Date.now()}.csv"`);
  res.send('\uFEFF' + lines.join('\r\n'));
});

// Saved Report Templates (persisted in SystemSetting)
const TEMPLATES_KEY = 'custom_report_templates';

const DEFAULT_TEMPLATES = [
  {
    id: 'tpl-complete-register',
    name: 'Complete Member Register',
    description: 'Official member register layout matching the cooperative register PDF',
    columns: [
      { key: 'membershipNo', label: 'Member No', width: 95 },
      { key: 'fullNameSi', label: 'Name', width: 180 },
      { key: 'address', label: 'ලිපිනය', width: 200 },
      { key: 'nic', label: 'NIC', width: 105 },
      { key: 'registrationDate', label: 'Joined Date', width: 95 },
      { key: 'pollingDivision', label: 'Division', width: 115 },
      { key: 'category', label: 'Category', width: 85 },
      { key: 'totalSharesAmount', label: 'Share Amount', width: 95 },
    ],
    filters: {},
    sortBy: 'membershipNo',
    sortDir: 'asc',
    layout: { title: 'Cooperative Society', subtitle: 'Members List', orientation: 'landscape', paperSize: 'A4', fontSize: 8, tableSpacing: 'normal', showHeader: true, showFooter: true, showPageNumbers: true, showGeneratedDate: true, showTotalCount: true },
  },
  {
    id: 'tpl-active-members',
    name: 'Active Members',
    description: 'All active cooperative members',
    columns: [
      { key: 'membershipNo', label: 'Member No', width: 95 },
      { key: 'fullNameSi', label: 'Full Name', width: 180 },
      { key: 'nic', label: 'NIC', width: 110 },
      { key: 'mobile', label: 'Mobile', width: 105 },
      { key: 'pollingDivision', label: 'Polling Division', width: 120 },
      { key: 'status', label: 'Status', width: 85 },
    ],
    filters: { statuses: ['ACTIVE'] },
    sortBy: 'membershipNo',
    sortDir: 'asc',
    layout: { title: 'Nikaweriya Cooperative Society', subtitle: 'Active Members Report', orientation: 'portrait', paperSize: 'A4', fontSize: 8.5, tableSpacing: 'normal', showHeader: true, showFooter: true, showPageNumbers: true, showGeneratedDate: true, showTotalCount: true },
  },
  {
    id: 'tpl-inactive-members',
    name: 'Inactive Members',
    description: 'Inactive, suspended, or rejected members',
    columns: [
      { key: 'membershipNo', label: 'Member No', width: 95 },
      { key: 'fullNameSi', label: 'Full Name', width: 180 },
      { key: 'nic', label: 'NIC', width: 110 },
      { key: 'pollingDivision', label: 'Polling Division', width: 120 },
      { key: 'status', label: 'Status', width: 90 },
    ],
    filters: { statuses: ['INACTIVE', 'SUSPENDED', 'REJECTED'] },
    sortBy: 'membershipNo',
    sortDir: 'asc',
    layout: { title: 'Nikaweriya Cooperative Society', subtitle: 'Inactive Members Report', orientation: 'portrait', paperSize: 'A4', fontSize: 8.5, tableSpacing: 'normal', showHeader: true, showFooter: true, showPageNumbers: true, showGeneratedDate: true, showTotalCount: true },
  },
  {
    id: 'tpl-gn-division',
    name: 'GN Division Member Report',
    description: 'Members grouped/sorted by GN Division',
    columns: [
      { key: 'membershipNo', label: 'Member No', width: 95 },
      { key: 'fullNameSi', label: 'Full Name', width: 180 },
      { key: 'gnDivision', label: 'GN Division', width: 140 },
      { key: 'pollingDivision', label: 'Polling Division', width: 130 },
      { key: 'shareCount', label: 'Shares', width: 75 },
    ],
    filters: {},
    sortBy: 'gnDivision',
    sortDir: 'asc',
    layout: { title: 'Nikaweriya Cooperative Society', subtitle: 'GN Division Member Report', orientation: 'portrait', paperSize: 'A4', fontSize: 8.5, tableSpacing: 'normal', showHeader: true, showFooter: true, showPageNumbers: true, showGeneratedDate: true, showTotalCount: true },
  },
  {
    id: 'tpl-polling-division',
    name: 'Polling Division Report',
    description: 'Members by Polling Division',
    columns: [
      { key: 'membershipNo', label: 'Member No', width: 95 },
      { key: 'fullNameSi', label: 'Full Name', width: 180 },
      { key: 'pollingDivision', label: 'Polling Division', width: 140 },
      { key: 'gnDivision', label: 'GN Division', width: 130 },
      { key: 'shareCount', label: 'Shares', width: 75 },
    ],
    filters: {},
    sortBy: 'membershipNo',
    sortDir: 'asc',
    layout: { title: 'Nikaweriya Cooperative Society', subtitle: 'Polling Division Member Report', orientation: 'portrait', paperSize: 'A4', fontSize: 8.5, tableSpacing: 'normal', showHeader: true, showFooter: true, showPageNumbers: true, showGeneratedDate: true, showTotalCount: true },
  },
  {
    id: 'tpl-share-register',
    name: 'Share Register',
    description: 'Member share counts and share capital',
    columns: [
      { key: 'membershipNo', label: 'Member No', width: 95 },
      { key: 'fullNameSi', label: 'Full Name', width: 190 },
      { key: 'shareCount', label: 'Number of Shares', width: 95 },
      { key: 'totalSharesAmount', label: 'Share Capital (LKR)', width: 115 },
      { key: 'status', label: 'Status', width: 85 },
    ],
    filters: {},
    sortBy: 'shareCount',
    sortDir: 'desc',
    layout: { title: 'Nikaweriya Cooperative Society', subtitle: 'Share Register Report', orientation: 'portrait', paperSize: 'A4', fontSize: 8.5, tableSpacing: 'normal', showHeader: true, showFooter: true, showPageNumbers: true, showGeneratedDate: true, showTotalCount: true },
  },
];

async function getStoredTemplates() {
  const row = await prisma.systemSetting.findUnique({ where: { key: TEMPLATES_KEY } });
  if (!row) {
    await prisma.systemSetting.create({ data: { key: TEMPLATES_KEY, value: JSON.stringify(DEFAULT_TEMPLATES) } });
    return DEFAULT_TEMPLATES;
  }
  try {
    const parsed = JSON.parse(row.value);
    return Array.isArray(parsed) ? parsed : DEFAULT_TEMPLATES;
  } catch {
    return DEFAULT_TEMPLATES;
  }
}

reportsRouter.get('/templates', requireAuth, async (_req, res) => {
  const templates = await getStoredTemplates();
  res.json({ templates });
});

reportsRouter.post('/templates', requireAuth, async (req, res) => {
  const templates = await getStoredTemplates();
  const tpl = {
    ...req.body,
    id: `tpl-${Date.now()}`,
    updatedAt: new Date().toISOString(),
  };
  const next = [tpl, ...templates];
  await prisma.systemSetting.upsert({
    where: { key: TEMPLATES_KEY },
    update: { value: JSON.stringify(next) },
    create: { key: TEMPLATES_KEY, value: JSON.stringify(next) },
  });
  res.json({ template: tpl, templates: next });
});

reportsRouter.put('/templates/:id', requireAuth, async (req, res) => {
  const templates = await getStoredTemplates();
  const next = templates.map((t: any) => (t.id === req.params.id ? { ...t, ...req.body, id: t.id, updatedAt: new Date().toISOString() } : t));
  await prisma.systemSetting.upsert({
    where: { key: TEMPLATES_KEY },
    update: { value: JSON.stringify(next) },
    create: { key: TEMPLATES_KEY, value: JSON.stringify(next) },
  });
  res.json({ templates: next });
});

reportsRouter.delete('/templates/:id', requireAuth, async (req, res) => {
  const templates = await getStoredTemplates();
  const next = templates.filter((t: any) => t.id !== req.params.id);
  await prisma.systemSetting.upsert({
    where: { key: TEMPLATES_KEY },
    update: { value: JSON.stringify(next) },
    create: { key: TEMPLATES_KEY, value: JSON.stringify(next) },
  });
  res.json({ templates: next });
});