import { prisma } from './prisma.js';

const DEFAULT_CATEGORIES = [
  { code: 'CAT-A', name: 'Ordinary Member — Class A', description: 'Full voting cooperative society member' },
  { code: 'CAT-B', name: 'Associate Member — Class B', description: 'Associate cooperative member' },
  { code: 'CAT-Y', name: 'Youth Cooperative Member', description: 'Youth wing cooperative member' },
  { code: 'CAT-GOV', name: 'Government Employee Member', description: 'Public sector employee cooperative member' },
];

const DEFAULT_GN_DIVISIONS = [
  { code: '142', name: '142 - Nikaweriya West', dsDivision: 'Nikaweratiya', district: 'Kurunegala' },
  { code: '143', name: '143 - Nikaweriya East', dsDivision: 'Nikaweratiya', district: 'Kurunegala' },
  { code: '148', name: '148 - Kotawehera', dsDivision: 'Kotawehera', district: 'Kurunegala' },
  { code: '151', name: '151 - Rasnayakapura', dsDivision: 'Rasnayakapura', district: 'Kurunegala' },
  { code: '156', name: '156 - Kobeigane North', dsDivision: 'Kobeigane', district: 'Kurunegala' },
];

const DEFAULT_SERVICE_CENTERS = [
  { code: 'SC-01', name: 'Nikaweriya Head Office', address: 'Kurunegala Road, Nikaweriya', phone: '037-2260190' },
  { code: 'SC-02', name: 'Kotawehera Branch', address: 'Main Street, Kotawehera', phone: '037-2261420' },
  { code: 'SC-03', name: 'Rasnayakapura Center', address: 'Rasnayakapura Town', phone: '037-2262180' },
  { code: 'SC-04', name: 'Kobeigane Branch', address: 'Kobeigane Junction', phone: '037-2263110' },
];

const DEFAULT_ELECTORAL_DIVISIONS = [
  { code: 'ED-01', name: 'Nikaweriya Town', nameSi: 'නිකවැරටිය නගරය', nameTa: 'நிக்கவெரட்டிய நகரம்' },
  { code: 'ED-02', name: 'Nikaweriya West', nameSi: 'නිකවැරටිය බටහිර', nameTa: 'நிக்கவெரட்டிய மேற்கு' },
  { code: 'ED-03', name: 'Nikaweriya East', nameSi: 'නිකවැරටිය නැගෙනහිර', nameTa: 'நிக்கவெரட்டிய கிழக்கு' },
  { code: 'ED-04', name: 'Kotawehera', nameSi: 'කොටවෙහෙර', nameTa: 'கொட்டவெஹெர' },
  { code: 'ED-05', name: 'Rasnayakapura', nameSi: 'රස්නායකපුර', nameTa: 'ரஸ்நாயகபுர' },
  { code: 'ED-06', name: 'Kobeigane North', nameSi: 'කොබෙයිගනේ උතුර', nameTa: 'கொபெய்கனே வடக்கு' },
  { code: 'ED-07', name: 'Kobeigane South', nameSi: 'කොබෙයිගනේ දකුණ', nameTa: 'கொபெய்கனே தெற்கு' },
  { code: 'ED-08', name: 'Ambanpola', nameSi: 'අඹන්පොල', nameTa: 'அம்பன்பொல' },
  { code: 'ED-09', name: 'Galgamuwa', nameSi: 'ගල්ගමුව', nameTa: 'கல்கமுவ' },
  { code: 'ED-10', name: 'Ehetuwewa', nameSi: 'ඇහැටුවැව', nameTa: 'எஹெட்டுவெவ' },
  { code: 'ED-11', name: 'Giribawa', nameSi: 'ගිරිබාව', nameTa: 'கிரிபாவ' },
  { code: 'ED-12', name: 'Maho', nameSi: 'මහව', nameTa: 'மஹவ' },
  { code: 'ED-13', name: 'Polpithigama', nameSi: 'පොල්පිතිගම', nameTa: 'பொல்பிதிகம' },
  { code: 'ED-14', name: 'Wariyapola', nameSi: 'වාරියපොළ', nameTa: 'வாரியபொல' },
  { code: 'ED-15', name: 'Padeniya', nameSi: 'පාදෙණිය', nameTa: 'பாதெனிய' },
  { code: 'ED-16', name: 'Magulagama', nameSi: 'මගුලාගම', nameTa: 'மகுலாகம' },
  { code: 'ED-17', name: 'Thumbulla', nameSi: 'තුඹුල්ල', nameTa: 'தும்புள்ள' },
  { code: 'ED-18', name: 'Hulogedara', nameSi: 'හුලෝගෙදර', nameTa: 'ஹுலோகெதர' },
  { code: 'ED-19', name: 'Balalla', nameSi: 'බලල්ල', nameTa: 'பலல்ல' },
  { code: 'ED-20', name: 'Kumbukwewa', nameSi: 'කුඹුක්වැව', nameTa: 'கும்புக்வெவ' },
  { code: 'ED-21', name: 'Divullegoda', nameSi: 'දිවුල්ලේගොඩ', nameTa: 'திவுல்லேகொட' },
];

const CRUD_SYNC_SLUGS = [
  'executive-officer',
  'chairman',
  'secretary',
  'treasurer',
  'membership-officer',
  'finance-officer',
  'field-officer',
  'data-entry-officer',
];

const CRUD_GRANTS = [
  'members:view',
  'members:create',
  'members:edit',
  'members:delete',
  'registration:view',
  'registration:create',
  'registration:edit',
  'documents_qr:view',
  'documents_qr:create',
  'documents_qr:edit',
  'documents_qr:delete',
  'finance:view',
  'finance:create',
  'finance:edit',
];

export async function ensureMasterDataAndCrudPermissions() {
  try {
    const [catCount, gnCount, scCount, edCount, psCount] = await Promise.all([
      prisma.memberCategory.count(),
      prisma.gnDivision.count(),
      prisma.serviceCenter.count(),
      prisma.electoralDivision.count(),
      prisma.pollingStation.count(),
    ]);

    if (edCount === 0) {
      for (const ed of DEFAULT_ELECTORAL_DIVISIONS) {
        await prisma.electoralDivision.upsert({ where: { code: ed.code }, update: {}, create: ed });
      }
    }

    if (catCount === 0) {
      for (const c of DEFAULT_CATEGORIES) {
        await prisma.memberCategory.upsert({ where: { code: c.code }, update: {}, create: c });
      }
    }
    if (gnCount === 0) {
      for (const g of DEFAULT_GN_DIVISIONS) {
        await prisma.gnDivision.upsert({ where: { code: g.code }, update: {}, create: g });
      }
    }
    if (scCount === 0) {
      for (const s of DEFAULT_SERVICE_CENTERS) {
        await prisma.serviceCenter.upsert({ where: { code: s.code }, update: {}, create: s });
      }
    }

    // Link existing GN Divisions and Members safely where foreign keys are not yet set
    const [allEds, allGns, defaultOfficer] = await Promise.all([
      prisma.electoralDivision.findMany({ where: { deletedAt: null } }),
      prisma.gnDivision.findMany({ where: { deletedAt: null } }),
      prisma.officer.findFirst({ where: { deletedAt: null }, orderBy: { officerCode: 'asc' } }),
    ]);

    const edByName = new Map(allEds.map((e) => [e.name.toLowerCase(), e]));
    for (const gn of allGns) {
      const matchedEd =
        edByName.get(gn.name.replace(/^\d+\s*-\s*/, '').trim().toLowerCase()) || allEds[0];
      if (!gn.electoralDivisionId && matchedEd) {
        await prisma.gnDivision.update({
          where: { id: gn.id },
          data: {
            electoralDivisionId: matchedEd.id,
            gnOfficerId: gn.gnOfficerId || defaultOfficer?.id || null,
          },
        });
      }
    }

    if (psCount === 0 && allEds.length > 0 && allGns.length > 0) {
      const stations = [
        { code: 'PS-001', name: 'Nikaweriya Central Maha Vidyalaya', address: 'Kurunegala Rd, Nikaweriya', ed: allEds[1] || allEds[0], gn: allGns[0] },
        { code: 'PS-002', name: 'Nikaweriya East Community Hall', address: 'Nikaweriya East', ed: allEds[2] || allEds[0], gn: allGns[1] || allGns[0] },
        { code: 'PS-003', name: 'Kotawehera Sri Saranankara School', address: 'Kotawehera', ed: allEds[3] || allEds[0], gn: allGns[2] || allGns[0] },
        { code: 'PS-004', name: 'Rasnayakapura Primary School', address: 'Rasnayakapura', ed: allEds[4] || allEds[0], gn: allGns[3] || allGns[0] },
        { code: 'PS-005', name: 'Kobeigane North Cooperative Hall', address: 'Kobeigane', ed: allEds[5] || allEds[0], gn: allGns[4] || allGns[0] },
      ];
      for (const st of stations) {
        await prisma.pollingStation.upsert({
          where: { code: st.code },
          update: {},
          create: {
            code: st.code,
            name: st.name,
            address: st.address,
            electoralDivisionId: st.ed.id,
            gnDivisionId: st.gn.id,
          },
        });
      }
    }

    const allPs = await prisma.pollingStation.findMany({ where: { deletedAt: null } });
    const gnByName = new Map(allGns.map((g) => [g.name, g]));
    const psByGnId = new Map(allPs.filter((p) => p.gnDivisionId).map((p) => [p.gnDivisionId!, p]));
    const unlinkedMembers = await prisma.member.findMany({
      where: {
        gnDivisionId: null,
        NOT: { gnDivision: { in: ['Unassigned', 'Pending Assignment', ''] } },
      },
      select: { id: true, gnDivision: true, gnDivisionId: true, electoralDivisionId: true, pollingStationId: true },
    });
    for (const m of unlinkedMembers) {
      const gn = gnByName.get(m.gnDivision);
      if (!gn) continue;
      await prisma.member.update({
        where: { id: m.id },
        data: {
          gnDivisionId: gn.id,
        },
      });
    }

    const perms = await prisma.permission.findMany({ where: { code: { in: CRUD_GRANTS } } });
    if (perms.length > 0) {
      const roles = await prisma.role.findMany({ where: { slug: { in: CRUD_SYNC_SLUGS } } });
      for (const role of roles) {
        for (const p of perms) {
          await prisma.rolePermission.upsert({
            where: { roleId_permissionId: { roleId: role.id, permissionId: p.id } },
            update: {},
            create: { roleId: role.id, permissionId: p.id },
          });
        }
      }
    }
  } catch (err) {
    console.warn('Bootstrap master data / CRUD sync warning:', err);
  }
}
