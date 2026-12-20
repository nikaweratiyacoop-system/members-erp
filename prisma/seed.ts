import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';
import { encryptSecret, maskSecret, computeAuditHash } from '../server/lib/crypto.js';

const prisma = new PrismaClient();

const MODULES = [
  { key: 'dashboard', label: 'Dashboard' },
  { key: 'members', label: 'Member Management' },
  { key: 'registration', label: 'Member Registration & Approval' },
  { key: 'documents_qr', label: 'Member Documents & QR Cards' },
  { key: 'officers', label: 'Officers & Staff' },
  { key: 'finance', label: 'Financial & Share Contributions' },
  { key: 'sms', label: 'SMS Management' },
  { key: 'system', label: 'System Settings & Audit Logs' },
];

const ACTIONS = ['view', 'create', 'edit', 'delete', 'approve', 'export', 'manage'];

const ROLE_DEFINITIONS: Array<{
  name: string;
  slug: string;
  description: string;
  isSystem: boolean;
  grants: Record<string, string[]>;
}> = [
  {
    name: 'Super Administrator',
    slug: 'super-admin',
    description: 'Full institutional authority including RBAC, system settings, and gateway configuration.',
    isSystem: true,
    grants: Object.fromEntries(MODULES.map((m) => [m.key, [...ACTIONS]])),
  },
  {
    name: 'Executive Officer',
    slug: 'executive-officer',
    description: 'Senior operational manager overseeing memberships, approvals, and SMS communication.',
    isSystem: true,
    grants: {
      dashboard: ['view', 'export'],
      members: ['view', 'create', 'edit', 'delete', 'approve', 'export'],
      registration: ['view', 'create', 'edit', 'approve', 'export', 'manage'],
      documents_qr: ['view', 'create', 'edit', 'delete', 'approve', 'export'],
      officers: ['view', 'create', 'edit', 'export'],
      finance: ['view', 'create', 'edit', 'approve', 'export'],
      sms: ['view', 'create', 'approve', 'export'],
      system: ['view', 'export'],
    },
  },
  {
    name: 'Secretary',
    slug: 'secretary',
    description: 'Society secretary handling board approvals, minutes, and official member correspondence.',
    isSystem: true,
    grants: {
      dashboard: ['view', 'export'],
      members: ['view', 'create', 'edit', 'approve', 'export'],
      registration: ['view', 'approve', 'export'],
      documents_qr: ['view', 'create', 'approve', 'export'],
      officers: ['view', 'export'],
      finance: ['view', 'export'],
      sms: ['view', 'create', 'approve', 'export'],
      system: ['view'],
    },
  },
  {
    name: 'Chairman',
    slug: 'chairman',
    description: 'Board Chairman with final membership approval and executive oversight.',
    isSystem: true,
    grants: {
      dashboard: ['view', 'export'],
      members: ['view', 'approve', 'export'],
      registration: ['view', 'approve', 'export'],
      documents_qr: ['view', 'approve', 'export'],
      officers: ['view'],
      finance: ['view', 'approve', 'export'],
      sms: ['view'],
      system: ['view'],
    },
  },
  {
    name: 'Treasurer',
    slug: 'treasurer',
    description: 'Oversees member share capital, receipts, and financial reporting.',
    isSystem: true,
    grants: {
      dashboard: ['view', 'export'],
      members: ['view', 'export'],
      registration: ['view'],
      documents_qr: ['view'],
      officers: ['view'],
      finance: ['view', 'create', 'edit', 'approve', 'export', 'manage'],
      sms: ['view'],
      system: ['view'],
    },
  },
  {
    name: 'Membership Officer',
    slug: 'membership-officer',
    description: 'Handles member onboarding, AI OCR review, document verification, and QR card issuance.',
    isSystem: true,
    grants: {
      dashboard: ['view'],
      members: ['view', 'create', 'edit', 'delete', 'export'],
      registration: ['view', 'create', 'edit'],
      documents_qr: ['view', 'create', 'edit', 'delete', 'export'],
      officers: ['view'],
      finance: ['view', 'create', 'edit'],
      sms: ['view', 'create'],
      system: [],
    },
  },
  {
    name: 'Finance Officer',
    slug: 'finance-officer',
    description: 'Records share contributions and verifies initial member share deposits.',
    isSystem: false,
    grants: {
      dashboard: ['view'],
      members: ['view'],
      registration: ['view'],
      documents_qr: ['view'],
      officers: [],
      finance: ['view', 'create', 'edit', 'export'],
      sms: ['view'],
      system: [],
    },
  },
  {
    name: 'Field Officer',
    slug: 'field-officer',
    description: 'Grama Niladhari division field verification and local recommendations.',
    isSystem: false,
    grants: {
      dashboard: ['view'],
      members: ['view', 'create'],
      registration: ['view', 'create', 'approve'],
      documents_qr: ['view', 'create'],
      officers: [],
      finance: ['view'],
      sms: ['view'],
      system: [],
    },
  },
  {
    name: 'Data Entry Officer',
    slug: 'data-entry-officer',
    description: 'Digitizes physical member forms and performs initial AI OCR transcription.',
    isSystem: false,
    grants: {
      dashboard: ['view'],
      members: ['view', 'create', 'edit'],
      registration: ['view', 'create', 'edit'],
      documents_qr: ['view', 'create'],
      officers: [],
      finance: ['view'],
      sms: [],
      system: [],
    },
  },
  {
    name: 'Auditor',
    slug: 'auditor',
    description: 'Read-only access to all records plus full audit trail and export capabilities.',
    isSystem: true,
    grants: {
      dashboard: ['view', 'export'],
      members: ['view', 'export'],
      registration: ['view', 'export'],
      documents_qr: ['view', 'export'],
      officers: ['view', 'export'],
      finance: ['view', 'export'],
      sms: ['view', 'export'],
      system: ['view', 'export'],
    },
  },
  {
    name: 'Read-Only User',
    slug: 'read-only',
    description: 'Restricted view-only access to dashboard and member directory.',
    isSystem: true,
    grants: {
      dashboard: ['view'],
      members: ['view'],
      registration: ['view'],
      documents_qr: ['view'],
      officers: [],
      finance: ['view'],
      sms: [],
      system: [],
    },
  },
];

async function main() {
  const existingUsers = await prisma.user.count();
  if (existingUsers > 0) {
    console.log('Database already seeded. Skipping destructive seed.');
    return;
  }

  // 1. Permissions
  const permMap = new Map<string, string>();
  for (const mod of MODULES) {
    for (const action of ACTIONS) {
      const code = `${mod.key}:${action}`;
      const p = await prisma.permission.create({
        data: {
          module: mod.key,
          action,
          code,
          description: `${action.toUpperCase()} access on ${mod.label}`,
        },
      });
      permMap.set(code, p.id);
    }
  }

  // 2. Roles & RolePermissions
  const roleMap = new Map<string, string>();
  for (const r of ROLE_DEFINITIONS) {
    const role = await prisma.role.create({
      data: {
        name: r.name,
        slug: r.slug,
        description: r.description,
        isSystem: r.isSystem,
      },
    });
    roleMap.set(r.slug, role.id);

    const rpData: Array<{ roleId: string; permissionId: string }> = [];
    for (const [modKey, acts] of Object.entries(r.grants)) {
      for (const act of acts) {
        const pid = permMap.get(`${modKey}:${act}`);
        if (pid) rpData.push({ roleId: role.id, permissionId: pid });
      }
    }
    if (rpData.length > 0) {
      await prisma.rolePermission.createMany({ data: rpData });
    }
  }

  // 3. Departments
  const deptMember = await prisma.department.create({
    data: {
      code: 'DEPT-MEM',
      name: 'Member Services & Registration',
      nameSi: 'සාමාජික සේවා සහ ලියාපදිංචි අංශය',
      nameTa: 'உறுப்பினர் சேவைகள் மற்றும் பதிவுப் பிரிவு',
      description: 'Member onboarding, GN verification, and QR card issuance.',
    },
  });
  const deptAdmin = await prisma.department.create({
    data: {
      code: 'DEPT-ADM',
      name: 'Administration & Secretariat',
      nameSi: 'පරිපාලන සහ ලේකම් අංශය',
      nameTa: 'நிர்வாகம் மற்றும் செயலகப் பிரிவு',
      description: 'Board governance, committee approvals, and legal compliance.',
    },
  });
  const deptFin = await prisma.department.create({
    data: {
      code: 'DEPT-FIN',
      name: 'Finance & Share Capital',
      nameSi: 'මූල්‍ය සහ කොටස් ප්‍රාග්ධන අංශය',
      nameTa: 'நிதி மற்றும் பங்கு மூலதனப் பிரிவு',
      description: 'Share contributions, cooperative banking, and audit.',
    },
  });
  const deptField = await prisma.department.create({
    data: {
      code: 'DEPT-FLD',
      name: 'Field & GN Operations',
      nameSi: 'ක්ෂේත්‍ර සහ ග්‍රාම නිලධාරී මෙහෙයුම්',
      nameTa: 'கள மற்றும் கிராம சேவகர் செயல்பாடுகள்',
      description: 'Grama Niladhari division outreach and member verification.',
    },
  });

  // 4. Officers & Users
  const officerSeeds = [
    {
      officerCode: 'OFF-NKW-001',
      fullNameEn: 'A. B. C. Bandara',
      fullNameSi: 'ඒ. බී. සී. බණ්ඩාර',
      fullNameTa: 'ஏ. பி. சி. பண்டார',
      nic: '197810203344',
      mobile: '077 100 0001',
      whatsapp: '077 100 0001',
      email: 'admin@nikaweriyacoop.lk',
      departmentId: deptAdmin.id,
      designation: 'Systems & ERP Administrator',
      appointmentDate: '2018-01-15',
      roleSlug: 'super-admin',
      pass: 'CoopAdmin@2026',
      responsibilities: ['Full ERP Governance', 'RBAC & Audit Oversight', 'SMS Gateway Administration'],
    },
    {
      officerCode: 'OFF-NKW-014',
      fullNameEn: 'K. M. Kumara',
      fullNameSi: 'කේ. එම්. කුමාර',
      fullNameTa: 'கே. எம். குமார',
      nic: '198421504821',
      mobile: '077 412 0014',
      whatsapp: '077 412 0014',
      email: 'kumara@nikaweriyacoop.lk',
      departmentId: deptMember.id,
      designation: 'Senior Member Manager',
      appointmentDate: '2020-03-01',
      roleSlug: 'executive-officer',
      pass: 'Kumara@2026',
      responsibilities: ['Approve GN Recommendations', 'Oversee AI OCR Queue', 'Manage Bulk Member SMS'],
    },
    {
      officerCode: 'OFF-NKW-002',
      fullNameEn: 'P. A. Nimali Wijeratne',
      fullNameSi: 'පී. ඒ. නිමාලි විජේරත්න',
      fullNameTa: 'பி. ஏ. நிமாலி விஜேரத்ன',
      nic: '198156201122',
      mobile: '071 332 0002',
      whatsapp: '071 332 0002',
      email: 'secretary@nikaweriyacoop.lk',
      departmentId: deptAdmin.id,
      designation: 'Society Secretary',
      appointmentDate: '2019-06-10',
      roleSlug: 'secretary',
      pass: 'Secretary@2026',
      responsibilities: ['Board Committee Minutes', 'Membership Certification', 'Official Notices'],
    },
    {
      officerCode: 'OFF-NKW-019',
      fullNameEn: 'S. K. Jayasuriya',
      fullNameSi: 'එස්. කේ. ජයසූරිය',
      fullNameTa: 'எஸ். கே. ஜயசூரிய',
      nic: '197214509988',
      mobile: '077 901 0019',
      whatsapp: '077 901 0019',
      email: 'chairman@nikaweriyacoop.lk',
      departmentId: deptAdmin.id,
      designation: 'Board Chairman',
      appointmentDate: '2021-01-01',
      roleSlug: 'chairman',
      pass: 'Chairman@2026',
      responsibilities: ['Final Board Approval', 'Policy Sign-off'],
    },
    {
      officerCode: 'OFF-NKW-008',
      fullNameEn: 'R. P. Disanayake',
      fullNameSi: 'ආර්. පී. දිසානායක',
      fullNameTa: 'ஆர். பி. திஸாநாயக்க',
      nic: '199011207766',
      mobile: '076 812 0008',
      whatsapp: '076 812 0008',
      email: 'disanayake@nikaweriyacoop.lk',
      departmentId: deptField.id,
      designation: 'Membership & Field Officer',
      appointmentDate: '2023-02-15',
      roleSlug: 'membership-officer',
      pass: 'Officer@2026',
      responsibilities: ['Member Onboarding', 'QR Card Issuance', 'GN Field Verification'],
    },
    {
      officerCode: 'OFF-NKW-022',
      fullNameEn: 'T. B. Herath',
      fullNameSi: 'ටී. බී. හේරත්',
      fullNameTa: 'டி. பி. ஹேரத்',
      nic: '199418903321',
      mobile: '071 555 0022',
      whatsapp: '071 555 0022',
      email: 'viewer@nikaweriyacoop.lk',
      departmentId: deptFin.id,
      designation: 'Junior Clerk (Read-Only)',
      appointmentDate: '2025-01-10',
      roleSlug: 'read-only',
      pass: 'Viewer@2026',
      responsibilities: ['Directory Lookup'],
    },
  ];

  const createdUsers: Record<string, { userId: string; officerId: string; name: string }> = {};
  for (const o of officerSeeds) {
    const officer = await prisma.officer.create({
      data: {
        officerCode: o.officerCode,
        fullNameEn: o.fullNameEn,
        fullNameSi: o.fullNameSi,
        fullNameTa: o.fullNameTa,
        nic: o.nic,
        mobile: o.mobile,
        whatsapp: o.whatsapp,
        email: o.email,
        departmentId: o.departmentId,
        designation: o.designation,
        employmentType: 'Permanent',
        appointmentDate: o.appointmentDate,
        responsibilities: JSON.stringify(o.responsibilities),
        status: 'ACTIVE',
      },
    });
    const passwordHash = await bcrypt.hash(o.pass, 10);
    const user = await prisma.user.create({
      data: {
        username: o.officerCode,
        email: o.email,
        passwordHash,
        displayName: o.fullNameEn,
        isActive: true,
        roleId: roleMap.get(o.roleSlug)!,
        officerId: officer.id,
      },
    });
    await prisma.notificationPreference.create({
      data: {
        userId: user.id,
        approvalAlerts: true,
        smsAlerts: true,
        systemAlerts: true,
      },
    });
    createdUsers[o.officerCode] = { userId: user.id, officerId: officer.id, name: o.fullNameEn };
  }

  // 5. Members, Applications, Workflows, Successors, Shares, QR Cards
  const memberSeeds = [
    {
      membershipNo: 'NKW-2026-0412',
      fullNameEn: 'W. M. Ruwan Bandara',
      fullNameSi: 'ඩබ්. එම්. රුවන් බණ්ඩාර',
      fullNameTa: 'டபிள்யூ. எம். ருவன் பண்டார',
      nic: '198812345678',
      dob: '1988-05-14',
      gender: 'Male',
      address: 'No. 24, Wariyapola Road, Nikaweriya',
      gnDivision: '142 - Nikaweriya West',
      village: 'Nikaweriya West',
      mobile: '077 412 8890',
      whatsapp: '077 412 8890',
      email: 'ruwan.bandara@example.lk',
      emergencyContact: 'D. M. Seetha Kumari (Spouse) — 071 889 1234',
      category: 'Ordinary Member — Class A',
      status: 'ACTIVE',
      registrationDate: '2026-12-01',
      shares: 5000,
      qrToken: 'NKW-QR-8F4A-91C2',
      successor: { fullName: 'D. M. Seetha Kumari', relationship: 'Spouse', nic: '199065401234', mobile: '071 889 1234' },
    },
    {
      membershipNo: 'NKW-2026-0411',
      fullNameEn: 'K. A. Chamari Perera',
      fullNameSi: 'කේ. ඒ. චමරි පෙරේරා',
      fullNameTa: 'கே. ஏ. சமரி பெரேரா',
      nic: '199254108765',
      dob: '1992-02-23',
      gender: 'Female',
      address: 'No. 112, Puttalam Road, Nikaweriya',
      gnDivision: '143 - Nikaweriya East',
      village: 'Nikaweriya East',
      mobile: '071 884 2219',
      whatsapp: '071 884 2219',
      email: 'chamari.p@example.lk',
      emergencyContact: 'K. A. Sunil Perera (Father) — 077 211 9087',
      category: 'Ordinary Member — Class A',
      status: 'PENDING_RECOMMENDATION',
      registrationDate: '2026-12-03',
      shares: 1000,
      qrToken: null,
      successor: { fullName: 'K. A. Sunil Perera', relationship: 'Parent', nic: '196511204321', mobile: '077 211 9087' },
    },
    {
      membershipNo: 'NKW-2026-0410',
      fullNameEn: 'H. M. Nimal Jayasinghe',
      fullNameSi: 'එච්. එම්. නිමල් ජයසිංහ',
      fullNameTa: 'எச். எம். நிமல் ஜயசிங்க',
      nic: '197931104455',
      dob: '1979-11-06',
      gender: 'Male',
      address: 'Main Street, Kotawehera',
      gnDivision: '148 - Kotawehera',
      village: 'Kotawehera',
      mobile: '077 551 7743',
      whatsapp: '077 551 7743',
      email: 'nimal.j@example.lk',
      emergencyContact: 'R. M. Padma (Spouse) — 077 551 7744',
      category: 'Ordinary Member — Class A',
      status: 'ACTIVE',
      registrationDate: '2026-11-28',
      shares: 3500,
      qrToken: 'NKW-QR-3D9B-44A1',
      successor: { fullName: 'R. M. Padma', relationship: 'Spouse', nic: '198254301122', mobile: '077 551 7744' },
    },
    {
      membershipNo: 'NKW-2026-0409',
      fullNameEn: 'S. M. Malini Wijesinghe',
      fullNameSi: 'එස්. එම්. මාලිනී විජේසිංහ',
      fullNameTa: 'எஸ். எம். மாலினி விஜேசிங்க',
      nic: '196478902134',
      dob: '1964-08-19',
      gender: 'Female',
      address: 'Temple Road, Rasnayakapura',
      gnDivision: '151 - Rasnayakapura',
      village: 'Rasnayakapura',
      mobile: '071 224 9981',
      whatsapp: '071 224 9981',
      email: 'malini.w@example.lk',
      emergencyContact: 'S. M. Ajith (Son) — 077 645 3311',
      category: 'Ordinary Member — Class A',
      status: 'INACTIVE',
      registrationDate: '2024-04-12',
      shares: 2000,
      qrToken: null,
      successor: { fullName: 'S. M. Ajith', relationship: 'Child', nic: '199311408877', mobile: '077 645 3311' },
    },
    {
      membershipNo: 'NKW-2026-0408',
      fullNameEn: 'M. I. Mohamed Fahim',
      fullNameSi: 'එම්. අයි. මොහොමඩ් ෆහීම්',
      fullNameTa: 'எம். ஐ. முகமது பஹீம்',
      nic: '198612904432',
      dob: '1986-05-08',
      gender: 'Male',
      address: 'No. 19, Mosque Lane, Kobeigane North',
      gnDivision: '156 - Kobeigane North',
      village: 'Kobeigane',
      mobile: '077 321 6640',
      whatsapp: '077 321 6640',
      email: 'fahim.mi@example.lk',
      emergencyContact: 'F. R. Aysha (Spouse) — 077 321 6641',
      category: 'Ordinary Member — Class A',
      status: 'ACTIVE',
      registrationDate: '2026-11-18',
      shares: 4000,
      qrToken: 'NKW-QR-7E12-88C9',
      successor: { fullName: 'F. R. Aysha', relationship: 'Spouse', nic: '198965201100', mobile: '077 321 6641' },
    },
    {
      membershipNo: 'NKW-2026-0407',
      fullNameEn: 'R. A. Piyadasa',
      fullNameSi: 'ආර්. ඒ. පියදාස',
      fullNameTa: 'ஆர். ஏ. பியதாச',
      nic: '197522308812',
      dob: '1975-08-10',
      gender: 'Male',
      address: 'Kurunegala Road, Nikaweriya West',
      gnDivision: '142 - Nikaweriya West',
      village: 'Nikaweriya Town',
      mobile: '071 904 3312',
      whatsapp: '071 904 3312',
      email: 'piyadasa@example.lk',
      emergencyContact: 'R. A. Nanda (Spouse) — 071 904 3313',
      category: 'Associate Member — Class B',
      status: 'PENDING_APPROVAL',
      registrationDate: '2026-12-04',
      shares: 1500,
      qrToken: null,
      successor: { fullName: 'R. A. Nanda', relationship: 'Spouse', nic: '197855401231', mobile: '071 904 3313' },
    },
    {
      membershipNo: 'NKW-2026-0406',
      fullNameEn: 'T. Selvarajah',
      fullNameSi: 'ටී. සෙල්වරාජා',
      fullNameTa: 'டி. செல்வராஜா',
      nic: '198910506789',
      dob: '1989-04-14',
      gender: 'Male',
      address: 'Station Road, Nikaweriya East',
      gnDivision: '143 - Nikaweriya East',
      village: 'Nikaweriya East',
      mobile: '077 823 4110',
      whatsapp: '077 823 4110',
      email: 'selva.t@example.lk',
      emergencyContact: 'S. Kavitha (Spouse) — 077 823 4111',
      category: 'Ordinary Member — Class A',
      status: 'ACTIVE',
      registrationDate: '2026-10-22',
      shares: 6000,
      qrToken: 'NKW-QR-5B21-77D4',
      successor: { fullName: 'S. Kavitha', relationship: 'Spouse', nic: '199156201189', mobile: '077 823 4111' },
    },
    {
      membershipNo: 'NKW-2026-0405',
      fullNameEn: 'K. G. Dilani Rathnayake',
      fullNameSi: 'කේ. ජී. දිලානි රත්නායක',
      fullNameTa: 'கே. ஜி. திலானி ரத்நாயக்க',
      nic: '199567801122',
      dob: '1995-09-24',
      gender: 'Female',
      address: 'Wewa Road, Kotawehera',
      gnDivision: '148 - Kotawehera',
      village: 'Kotawehera',
      mobile: '076 441 9002',
      whatsapp: '076 441 9002',
      email: 'dilani.r@example.lk',
      emergencyContact: 'K. G. Banda (Father) — 071 441 9001',
      category: 'Youth Cooperative Member',
      status: 'OFFICER_REVIEW',
      registrationDate: '2026-12-05',
      shares: 1000,
      qrToken: null,
      successor: { fullName: 'K. G. Banda', relationship: 'Parent', nic: '196612304455', mobile: '071 441 9001' },
    },
  ];

  for (const m of memberSeeds) {
    const member = await prisma.member.create({
      data: {
        membershipNo: m.membershipNo,
        fullNameEn: m.fullNameEn,
        fullNameSi: m.fullNameSi,
        fullNameTa: m.fullNameTa,
        nic: m.nic,
        dob: m.dob,
        gender: m.gender,
        address: m.address,
        gnDivision: m.gnDivision,
        village: m.village,
        district: 'Kurunegala',
        mobile: m.mobile,
        whatsapp: m.whatsapp,
        email: m.email,
        emergencyContact: m.emergencyContact,
        category: m.category,
        status: m.status,
        registrationDate: m.registrationDate,
        approvedAt: m.status === 'ACTIVE' ? new Date('2026-12-01T10:30:00Z') : null,
        assignedOfficerId: createdUsers['OFF-NKW-014'].officerId,
        totalSharesAmount: m.shares,
      },
    });

    await prisma.memberSuccessor.create({
      data: {
        memberId: member.id,
        fullName: m.successor.fullName,
        relationship: m.successor.relationship,
        nic: m.successor.nic,
        mobile: m.successor.mobile,
        address: m.address,
        sharePercentage: 100,
      },
    });

    await prisma.shareContribution.create({
      data: {
        memberId: member.id,
        receiptNo: `RCP-${m.membershipNo.replace('NKW-', '')}`,
        contributionDate: m.registrationDate,
        amountLkr: m.shares,
        shareUnits: Math.max(1, Math.floor(m.shares / 500)),
        paymentMethod: 'Cash',
        remarks: 'Initial cooperative share contribution',
        recordedByUserId: createdUsers['OFF-NKW-014'].userId,
      },
    });

    await prisma.memberStatusHistory.create({
      data: {
        memberId: member.id,
        fromStatus: 'SUBMITTED',
        toStatus: m.status,
        reason: m.status === 'ACTIVE' ? 'Final Board Approval Completed' : 'Workflow stage in progress',
        changedBy: createdUsers['OFF-NKW-014'].name,
      },
    });

    const app = await prisma.membershipApplication.create({
      data: {
        draftCode: m.membershipNo,
        memberId: member.id,
        currentStep: 6,
        status: m.status,
        submittedAt: new Date(m.registrationDate),
        approvedAt: m.status === 'ACTIVE' ? new Date('2026-12-01T10:30:00Z') : null,
        createdByUserId: createdUsers['OFF-NKW-014'].userId,
      },
    });

    const stageMap: Record<string, string> = {
      ACTIVE: 'FINAL_APPROVAL',
      INACTIVE: 'FINAL_APPROVAL',
      PENDING_APPROVAL: 'FINAL_APPROVAL',
      PENDING_RECOMMENDATION: 'GN_RECOMMENDATION',
      OFFICER_REVIEW: 'OFFICER_REVIEW',
    };
    const wf = await prisma.approvalWorkflow.create({
      data: {
        applicationId: app.id,
        memberId: member.id,
        currentStage: stageMap[m.status] || 'OFFICER_REVIEW',
        status: m.status === 'ACTIVE' ? 'COMPLETED' : 'IN_PROGRESS',
      },
    });

    // Workflow recommendations
    const isActive = m.status === 'ACTIVE' || m.status === 'INACTIVE';
    const pastOfficer = isActive || m.status === 'PENDING_RECOMMENDATION' || m.status === 'PENDING_APPROVAL';
    const pastGn = isActive || m.status === 'PENDING_APPROVAL';

    await prisma.recommendation.createMany({
      data: [
        {
          workflowId: wf.id,
          memberId: member.id,
          stage: 'OFFICER_REVIEW',
          decision: pastOfficer ? 'RECOMMENDED' : 'PENDING',
          remarks: pastOfficer ? 'NIC and application documents verified.' : null,
          officerId: createdUsers['OFF-NKW-014'].officerId,
          decidedByName: pastOfficer ? 'K. M. Kumara' : null,
          decidedAt: pastOfficer ? new Date('2026-12-01T08:15:00Z') : null,
        },
        {
          workflowId: wf.id,
          memberId: member.id,
          stage: 'GN_RECOMMENDATION',
          decision: pastGn ? 'RECOMMENDED' : 'PENDING',
          remarks: pastGn ? `Verified resident of ${m.gnDivision}.` : null,
          officerId: createdUsers['OFF-NKW-008'].officerId,
          decidedByName: pastGn ? 'R. P. Disanayake' : null,
          decidedAt: pastGn ? new Date('2026-12-01T09:00:00Z') : null,
        },
        {
          workflowId: wf.id,
          memberId: member.id,
          stage: 'COMMITTEE_RECOMMENDATION',
          decision: pastGn ? 'RECOMMENDED' : 'PENDING',
          remarks: pastGn ? 'Local committee endorsement confirmed.' : null,
          officerId: createdUsers['OFF-NKW-002'].officerId,
          decidedByName: pastGn ? 'P. A. Nimali Wijeratne' : null,
          decidedAt: pastGn ? new Date('2026-12-01T09:45:00Z') : null,
        },
        {
          workflowId: wf.id,
          memberId: member.id,
          stage: 'FINAL_APPROVAL',
          decision: isActive ? 'APPROVED' : 'PENDING',
          remarks: isActive ? 'Approved by Board Chairman.' : null,
          officerId: createdUsers['OFF-NKW-019'].officerId,
          decidedByName: isActive ? 'S. K. Jayasuriya' : null,
          decidedAt: isActive ? new Date('2026-12-01T10:30:00Z') : null,
        },
      ],
    });

    if (m.qrToken) {
      await prisma.membershipQrIdentifier.create({
        data: {
          memberId: member.id,
          qrToken: m.qrToken,
          verificationSlug: m.qrToken,
          status: 'ACTIVE',
          issuedByUserId: createdUsers['OFF-NKW-014'].userId,
        },
      });
    }
  }

  // 6. Sample AI OCR Extraction awaiting human review
  await prisma.aiExtraction.create({
    data: {
      documentName: 'App_NKW_0415_Kasun.png',
      filePath: '/uploads/ocr/sample-scan.txt',
      mimeType: 'image/png',
      status: 'PENDING_REVIEW',
      ocrEngine: 'tesseract.js (eng+sin+tam)',
      languageHints: 'eng+sin+tam',
      overallConfidence: 88,
      rawText: 'Nikaweriya Cooperative Society Membership Application\nName: D. M. Kasun Senanayake\nඩී. එම්. කසුන් සේනානායක\nNIC: 199124801924\nAddress: No. 48, Kurunegala Rd, Nikaweriya',
      extractedFieldsJson: JSON.stringify([
        { key: 'fullNameEn', label: 'Full Name (English)', value: 'D. M. Kasun Senanayake', confidence: 96, status: 'HIGH', verified: true },
        { key: 'fullNameSi', label: 'Full Name (Sinhala)', value: 'ඩී. එම්. කසුන් සේනානායක', confidence: 97, status: 'HIGH', verified: true },
        { key: 'nic', label: 'NIC Number', value: '199124801924', confidence: 99, status: 'HIGH', verified: true },
        { key: 'dob', label: 'Date of Birth', value: '1991-09-05', confidence: 94, status: 'HIGH', verified: true },
        { key: 'mobile', label: 'Mobile Number', value: '077 654 3210', confidence: 92, status: 'HIGH', verified: true },
        { key: 'address', label: 'Permanent Address (Handwritten)', value: 'No. 48, Kurunegala Rd, Nikaweriya', confidence: 68, status: 'UNCERTAIN', verified: false },
        { key: 'gnDivision', label: 'GN Division Number', value: '', confidence: 0, status: 'MISSING', verified: false },
      ]),
    },
  });

  // 7. SMS Gateway, Templates & Sample Delivery Reports
  const sampleKey = 'nkw-live-gateway-secret-key-9A4F';
  await prisma.smsGateway.create({
    data: {
      name: 'Primary Cooperative SMS Gateway',
      provider: 'Notify.lk Enterprise Gateway',
      apiUrl: 'https://app.notify.lk/api/v1/send',
      senderId: 'NKW-COOP',
      encryptedApiKey: encryptSecret(sampleKey),
      encryptedApiSecret: encryptSecret('nkw-secret-token-8821'),
      maskedApiKey: maskSecret(sampleKey),
      accountBalanceLkr: 18450,
      remainingCredits: 9225,
      isActive: true,
      lastTestedAt: new Date(),
      lastTestStatus: '200 OK • Gateway Reachable (Local Relay Ready)',
    },
  });

  const templates = [
    {
      code: 'TPL-REG-CONF',
      name: 'Membership Registration Confirmation',
      category: 'Onboarding',
      language: 'en',
      body: 'Welcome to Nikaweriya Cooperative Society. Your application {ID} is under review.',
      variablesJson: '["ID"]',
    },
    {
      code: 'TPL-MEM-APPR',
      name: 'Membership Approval Notice',
      category: 'Approvals',
      language: 'en',
      body: 'Congratulations {NAME}! Your membership {ID} is now Active. Collect your QR Card at Head Office.',
      variablesJson: '["NAME","ID"]',
    },
    {
      code: 'TPL-AGM-SI',
      name: 'මහා සභා රැස්වීම් දැනුම්දීම (Sinhala AGM)',
      category: 'Meetings',
      language: 'si',
      body: 'නිකවැරටිය සමූපකාර සමිතිය: {DATE} දින පෙ.ව. {TIME} ට මහා සභා රැස්වීම පැවැත්වේ. සියලුම සාමාජිකයින්ට සහභාගී වන ලෙස දන්වා සිටිමු.',
      variablesJson: '["DATE","TIME"]',
    },
    {
      code: 'TPL-AGM-TA',
      name: 'பொதுக் கூட்டம் அறிவிப்பு (Tamil AGM)',
      category: 'Meetings',
      language: 'ta',
      body: 'நிக்கவெரட்டிய கூட்டுறவுச் சங்கம்: {DATE} அன்று காலை {TIME} மணிக்கு பொதுக் கூட்டம் நடைபெறும். அனைவரும் கலந்துகொள்ளவும்.',
      variablesJson: '["DATE","TIME"]',
    },
    {
      code: 'TPL-GN-REC',
      name: 'GN Recommendation Pending Reminder',
      category: 'Workflow',
      language: 'en',
      body: 'Reminder: Member application {ID} for {NAME} is awaiting GN Division recommendation.',
      variablesJson: '["ID","NAME"]',
    },
    {
      code: 'TPL-SHARE-RCPT',
      name: 'Share Contribution Receipt',
      category: 'Finance',
      language: 'en',
      body: 'Thank you {NAME}. Share contribution of LKR {AMOUNT} received under Receipt {RECEIPT}.',
      variablesJson: '["NAME","AMOUNT","RECEIPT"]',
    },
    {
      code: 'TPL-QR-READY',
      name: 'QR Membership Card Ready',
      category: 'QR Cards',
      language: 'en',
      body: 'Dear {NAME}, your official Nikaweriya Co-op QR Membership ID Card ({ID}) is ready for pickup.',
      variablesJson: '["NAME","ID"]',
    },
    {
      code: 'TPL-STATUS-CHG',
      name: 'Membership Status Update',
      category: 'Governance',
      language: 'en',
      body: 'Notice from Nikaweriya Cooperative Society: Membership {ID} status updated to {STATUS}.',
      variablesJson: '["ID","STATUS"]',
    },
  ];
  for (const t of templates) {
    await prisma.smsTemplate.create({ data: t });
  }

  const smsMsg = await prisma.smsMessage.create({
    data: {
      batchCode: 'SMS-BATCH-0042',
      mode: 'BULK',
      targetGroup: '142 - Nikaweriya West',
      body: 'නිකවැරටිය සමූපකාර සමිතිය: 2026-12-10 දින පෙ.ව. 10.00 ට මහා සභා රැස්වීම පැවැත්වේ.',
      language: 'si',
      segmentsCount: 2,
      status: 'SENT',
      sentAt: new Date(),
      totalRecipients: 2,
      deliveredCount: 1,
      failedCount: 1,
      createdByUserId: createdUsers['OFF-NKW-014'].userId,
    },
  });

  await prisma.smsRecipient.createMany({
    data: [
      {
        smsMessageId: smsMsg.id,
        recipientName: 'W. M. Ruwan Bandara',
        mobile: '077 412 8890',
        status: 'DELIVERED',
        gatewayMessageId: 'SMS-90841',
        gatewayResponse: '200 OK • DLR Confirmed',
        deliveredAt: new Date(),
      },
      {
        smsMessageId: smsMsg.id,
        recipientName: 'K. A. Chamari Perera',
        mobile: '071 884 2219',
        status: 'FAILED',
        gatewayMessageId: 'SMS-90840',
        gatewayResponse: 'Handset Unreachable (Retry Eligible)',
      },
    ],
  });

  // 8. Notifications
  await prisma.notification.createMany({
    data: [
      {
        userId: null,
        category: 'APPROVAL',
        priority: 'HIGH',
        title: 'Member Applications Awaiting Recommendation & Approval',
        message: 'Pending applications in Nikaweriya West, East, and Kotawehera require GN review and Board sign-off.',
        linkUrl: '/members?status=PENDING_RECOMMENDATION',
        isRead: false,
      },
      {
        userId: null,
        category: 'SMS',
        priority: 'NORMAL',
        title: 'SMS Campaign #42 Processed',
        message: 'Sinhala AGM notice dispatched to Nikaweriya West. 1 delivered, 1 retry queued.',
        linkUrl: '/sms?tab=reports',
        isRead: false,
      },
      {
        userId: null,
        category: 'SYSTEM',
        priority: 'NORMAL',
        title: 'AI OCR Application Ready for Human Review',
        message: 'App_NKW_0415_Kasun.png extracted at 88% confidence. Address and GN Division require manual verification.',
        linkUrl: '/ai-review',
        isRead: false,
      },
    ],
  });

  // 9. Initial Tamper-Evident Audit Log Chain
  const initialLogs = [
    {
      actorUserId: createdUsers['OFF-NKW-001'].userId,
      actorName: 'A. B. C. Bandara',
      actorRole: 'Super Administrator',
      action: 'SYSTEM_INIT',
      module: 'System Settings',
      ipAddress: '127.0.0.1',
      description: 'Initialized Nikaweriya Cooperative Society ERP database and RBAC permission matrix.',
    },
    {
      actorUserId: createdUsers['OFF-NKW-014'].userId,
      actorName: 'K. M. Kumara',
      actorRole: 'Executive Officer',
      action: 'APPROVE',
      module: 'Member Registration',
      ipAddress: '192.168.1.14',
      description: 'Verified and routed member NKW-2026-0412 (W. M. Ruwan Bandara) for final QR issuance.',
    },
    {
      actorUserId: createdUsers['OFF-NKW-014'].userId,
      actorName: 'K. M. Kumara',
      actorRole: 'Executive Officer',
      action: 'SMS_BULK',
      module: 'SMS Management',
      ipAddress: '192.168.1.14',
      description: 'Dispatched Sinhala AGM notice campaign SMS-BATCH-0042 to 142 - Nikaweriya West.',
    },
  ];

  let prevHash = 'GENESIS_NKW_COOP_2026';
  for (const log of initialLogs) {
    const now = new Date();
    const recordHash = computeAuditHash({
      prevHash,
      actorName: log.actorName,
      action: log.action,
      module: log.module,
      description: log.description,
      createdAtIso: now.toISOString(),
    });
    await prisma.auditLog.create({
      data: {
        ...log,
        prevHash,
        recordHash,
        createdAt: now,
      },
    });
    prevHash = recordHash;
  }

  console.log('Seed completed successfully.');
}

main()
  .catch((e) => {
    console.error('Seed failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
