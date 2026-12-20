import { Router } from 'express';
import { prisma } from '../lib/prisma.js';
import { requireAuth, requirePermission } from '../middleware/auth.js';
import { maskNic } from '../lib/crypto.js';

export const dashboardRouter = Router();

dashboardRouter.get('/', requireAuth, requirePermission('dashboard:view'), async (req, res) => {
  const startDate = req.query.startDate ? String(req.query.startDate) : '';
  const endDate = req.query.endDate ? String(req.query.endDate) : '';
  const serviceCenter = req.query.serviceCenter ? String(req.query.serviceCenter) : '';
  const gnDivision = req.query.gnDivision ? String(req.query.gnDivision) : '';

  const memberWhere: Record<string, unknown> = {
    deletedAt: null,
    ...(serviceCenter && serviceCenter !== 'ALL' ? { serviceCenter } : {}),
    ...(gnDivision && gnDivision !== 'ALL' ? { gnDivision } : {}),
    ...(startDate || endDate
      ? {
          registrationDate: {
            ...(startDate ? { gte: startDate } : {}),
            ...(endDate ? { lte: endDate } : {}),
          },
        }
      : {}),
  };

  const [
    totalMembers,
    activeMembers,
    inactiveMembers,
    pendingApprovals,
    pendingRecommendations,
    officerReviewCount,
    updatedProfilesCount,
    totalOfficers,
    activeOfficers,
    pendingAiReviews,
    totalElectoralDivisions,
    totalGnDivisions,
    totalPollingStations,
    lostMembers,
    gateway,
    members,
    recentRegistrations,
    recentlyUpdatedMembers,
    recentAiScans,
    recentActivities,
    recentImports,
    electoralDivisionOverview,
    gnDivisionOverview,
    shareAgg,
  ] = await Promise.all([
    prisma.member.count({ where: memberWhere }),
    prisma.member.count({ where: { ...memberWhere, status: 'ACTIVE' } }),
    prisma.member.count({ where: { ...memberWhere, status: { in: ['INACTIVE', 'SUSPENDED', 'REJECTED'] } } }),
    prisma.member.count({ where: { ...memberWhere, status: 'PENDING_APPROVAL' } }),
    prisma.member.count({ where: { ...memberWhere, status: 'PENDING_RECOMMENDATION' } }),
    prisma.member.count({ where: { ...memberWhere, status: { in: ['SUBMITTED', 'OFFICER_REVIEW'] } } }),
    prisma.member.count({ where: { ...memberWhere, isUpdatedProfile: true } }),
    prisma.officer.count(),
    prisma.officer.count({ where: { status: 'ACTIVE' } }),
    prisma.aiExtraction.count({ where: { status: { in: ['PENDING_REVIEW', 'DRAFT_SAVED'] } } }),
    prisma.electoralDivision.count(),
    prisma.gnDivision.count(),
    prisma.pollingStation.count(),
    prisma.member.count({
      where: {
        ...memberWhere,
        OR: [{ lossDate: { not: null } }, { lossReason: { not: null } }],
      },
    }),
    prisma.smsGateway.findFirst(),
    prisma.member.findMany({
      where: memberWhere,
      select: { gnDivision: true, serviceCenter: true, registrationDate: true, status: true, createdAt: true },
    }),
    prisma.member.findMany({
      where: memberWhere,
      orderBy: { createdAt: 'desc' },
      take: 6,
      select: {
        id: true,
        membershipNo: true,
        fullNameEn: true,
        fullNameSi: true,
        nic: true,
        gnDivision: true,
        serviceCenter: true,
        status: true,
        photoPath: true,
        registrationDate: true,
      },
    }),
    prisma.member.findMany({
      where: { ...memberWhere, isUpdatedProfile: true },
      orderBy: { lastProfileUpdatedAt: 'desc' },
      take: 5,
      select: {
        id: true,
        membershipNo: true,
        fullNameEn: true,
        gnDivision: true,
        status: true,
        lastProfileUpdatedAt: true,
      },
    }),
    prisma.aiExtraction.findMany({
      orderBy: { createdAt: 'desc' },
      take: 4,
      select: {
        id: true,
        documentName: true,
        status: true,
        overallConfidence: true,
        languageHints: true,
        createdAt: true,
      },
    }),
    prisma.auditLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: 8,
      select: {
        id: true,
        actorName: true,
        actorRole: true,
        action: true,
        module: true,
        description: true,
        createdAt: true,
      },
    }),
    prisma.importJob.findMany({
      orderBy: { createdAt: 'desc' },
      take: 5,
      select: {
        id: true,
        fileName: true,
        fileType: true,
        totalRows: true,
        importedCount: true,
        duplicateCount: true,
        errorCount: true,
        createdByName: true,
        createdAt: true,
      },
    }),
    prisma.electoralDivision.findMany({
      orderBy: { code: 'asc' },
      select: {
        id: true,
        code: true,
        name: true,
        nameSi: true,
        isActive: true,
        _count: {
          select: {
            members: { where: { deletedAt: null } },
            gnDivisions: true,
            pollingStations: true,
          },
        },
      },
    }),
    prisma.gnDivision.findMany({
      orderBy: { code: 'asc' },
      take: 10,
      select: {
        id: true,
        code: true,
        name: true,
        nameSi: true,
        isActive: true,
        _count: {
          select: {
            members: { where: { deletedAt: null } },
          },
        },
      },
    }),
    prisma.member.aggregate({
      where: memberWhere,
      _sum: { totalSharesAmount: true, shareCount: true },
    }),
  ]);

  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const newMembers30d = members.filter((m) => m.createdAt >= thirtyDaysAgo).length;

  const gnCounts = new Map<string, number>();
  const scCounts = new Map<string, number>();
  const statusCounts = new Map<string, number>();

  for (const m of members) {
    gnCounts.set(m.gnDivision, (gnCounts.get(m.gnDivision) || 0) + 1);
    scCounts.set(m.serviceCenter, (scCounts.get(m.serviceCenter) || 0) + 1);
    statusCounts.set(m.status, (statusCounts.get(m.status) || 0) + 1);
  }

  const topGnDivisions = Array.from(gnCounts.entries())
    .map(([division, count]) => ({ division, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);

  const byServiceCenter = Array.from(scCounts.entries())
    .map(([serviceCenterName, count]) => ({ serviceCenter: serviceCenterName, count }))
    .sort((a, b) => b.count - a.count);

  const byStatus = Array.from(statusCounts.entries())
    .map(([status, count]) => ({ status, count }))
    .sort((a, b) => b.count - a.count);

  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const monthlyCounts = new Array(12).fill(0);
  for (const m of members) {
    const parts = m.registrationDate.split('-');
    if (parts.length >= 2) {
      const monthIdx = parseInt(parts[1], 10) - 1;
      if (monthIdx >= 0 && monthIdx < 12) monthlyCounts[monthIdx] += 1;
    }
  }
  const monthlyRegistrations = monthNames.map((month, idx) => ({
    month,
    count: monthlyCounts[idx],
  }));

  return res.json({
    metrics: {
      totalMembers,
      activeMembers,
      inactiveMembers,
      pendingApprovals,
      pendingRecommendations,
      pendingApplications: pendingApprovals + pendingRecommendations + officerReviewCount,
      newMembers30d,
      updatedProfilesCount,
      notUpdatedMembers: Math.max(0, totalMembers - updatedProfilesCount),
      verifiedMembers: activeMembers,
      lostMembers,
      totalElectoralDivisions,
      totalGnDivisions,
      totalPollingStations,
      pendingAiReviews,
      totalOfficers,
      activeOfficers,
      totalSharesLkr: shareAgg._sum.totalSharesAmount || 0,
      totalShareUnits: shareAgg._sum.shareCount || 0,
      smsBalanceLkr: gateway?.accountBalanceLkr ?? 0,
      remainingCredits: gateway?.remainingCredits ?? 0,
    },
    topGnDivisions,
    byServiceCenter,
    byStatus,
    monthlyRegistrations,
    electoralDivisionOverview: electoralDivisionOverview.map((d) => ({
      id: d.id,
      code: d.code,
      name: d.name,
      nameSi: d.nameSi,
      isActive: d.isActive,
      memberCount: d._count.members,
      gnDivisionCount: d._count.gnDivisions,
      pollingStationCount: d._count.pollingStations,
    })),
    gnDivisionOverview: gnDivisionOverview.map((g) => ({
      id: g.id,
      code: g.code,
      name: g.name,
      nameSi: g.nameSi,
      isActive: g.isActive,
      memberCount: g._count.members,
    })),
    recentRegistrations: recentRegistrations.map((r) => ({
      ...r,
      nicMasked: maskNic(r.nic),
    })),
    recentlyUpdatedMembers,
    recentAiScans,
    recentActivities,
    recentImports,
  });
});

dashboardRouter.get('/search', requireAuth, async (req, res) => {
  const q = String(req.query.q || '').trim();
  if (q.length < 2) {
    return res.json({ members: [], officers: [] });
  }

  const [members, officers] = await Promise.all([
    prisma.member.findMany({
      where: {
        deletedAt: null,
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
          { gnDivision: { contains: q } },
          { serviceCenter: { contains: q } },
          { electoralDivision: { name: { contains: q } } },
        ],
      },
      take: 8,
      select: {
        id: true,
        membershipNo: true,
        fullNameEn: true,
        fullNameSi: true,
        nameWithInitialsEn: true,
        nic: true,
        gnDivision: true,
        serviceCenter: true,
        status: true,
        electoralDivision: { select: { name: true, code: true } },
      },
    }),
    prisma.officer.findMany({
      where: {
        OR: [
          { fullNameEn: { contains: q } },
          { officerCode: { contains: q } },
          { designation: { contains: q } },
        ],
      },
      take: 5,
      select: {
        id: true,
        officerCode: true,
        fullNameEn: true,
        designation: true,
        status: true,
      },
    }),
  ]);

  return res.json({
    members: members.map((m) => ({ ...m, nicMasked: maskNic(m.nic) })),
    officers,
  });
});

dashboardRouter.get('/finance', requireAuth, requirePermission('finance:view'), async (_req, res) => {
  const [contributions, agg, memberAgg, memberCount] = await Promise.all([
    prisma.shareContribution.findMany({
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: {
        member: { select: { id: true, membershipNo: true, fullNameEn: true, gnDivision: true, shareCount: true } },
      },
    }),
    prisma.shareContribution.aggregate({
      _sum: { amountLkr: true, shareUnits: true },
      _count: true,
    }),
    prisma.member.aggregate({
      _sum: { shareCount: true, totalSharesAmount: true },
    }),
    prisma.member.count({ where: { status: 'ACTIVE' } }),
  ]);

  return res.json({
    summary: {
      totalShareCapitalLkr: memberAgg._sum.totalSharesAmount || agg._sum.amountLkr || 0,
      totalShareUnits: memberAgg._sum.shareCount || agg._sum.shareUnits || 0,
      totalReceipts: agg._count,
      activeContributingMembers: memberCount,
      societyAccounts: [
        {
          bankName: 'People’s Bank — Nikaweriya Branch',
          accountTitle: 'Nikaweriya Multi-Purpose Cooperative Society Ltd (Share Capital A/C)',
          accountNo: '041-1-001-4-0029184',
          branchCode: '041',
        },
        {
          bankName: 'Cooperative Rural Bank (CRB) — Nikaweriya Head Office',
          accountTitle: 'Nikaweriya Cooperative General Operations Fund',
          accountNo: 'CRB-NKW-0010248',
          branchCode: 'NKW-HO',
        },
      ],
    },
    recentContributions: contributions,
  });
});
