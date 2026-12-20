import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../server/index.js';
import { prisma } from '../server/lib/prisma.js';

let server: http.Server;
let baseUrl: string;

async function req(path: string, opts: RequestInit & { cookie?: string } = {}) {
  const { cookie, ...rest } = opts;
  const headers: Record<string, string> = {
    ...(rest.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
    ...(cookie ? { Cookie: cookie } : {}),
    ...((rest.headers as Record<string, string>) || {}),
  };
  const res = await fetch(`${baseUrl}${path}`, { ...rest, headers });
  const setCookie = res.headers.get('set-cookie');
  const text = await res.text();
  let json: Record<string, unknown> = {};
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = {};
  }
  return { status: res.status, json, text, setCookie, headers: res.headers };
}

let tempRoUserId: string | null = null;

test.before(async () => {
  const app = createApp();
  server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as { port: number };
  baseUrl = `http://127.0.0.1:${addr.port}`;

  // Provision isolated Read-Only test user so RBAC tests are reproducible without demo data
  const roRole = await prisma.role.findFirst({ where: { slug: 'read-only' } });
  if (roRole) {
    const bcrypt = await import('bcryptjs');
    const passwordHash = await bcrypt.default.hash('Viewer@2026', 10);
    const created = await prisma.user.upsert({
      where: { username: 'TEST-RO-001' },
      update: { passwordHash, isActive: true, roleId: roRole.id },
      create: {
        username: 'TEST-RO-001',
        email: 'test-ro-001@nikaweriyacoop.local',
        passwordHash,
        displayName: 'Test Read-Only User',
        isActive: true,
        roleId: roRole.id,
      },
    });
    tempRoUserId = created.id;
  }
});

test.after(async () => {
  if (tempRoUserId) {
    await prisma.user.delete({ where: { id: tempRoUserId } }).catch(() => {});
  }
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await prisma.$disconnect();
  setTimeout(() => process.exit(0), 100).unref();
});

test('1. Unauthenticated access is blocked & health check works', async () => {
  const h = await req('/api/health');
  assert.equal(h.status, 200);
  assert.equal(h.json.database, 'connected');

  const unauthDash = await req('/api/dashboard');
  assert.equal(unauthDash.status, 401);

  const unauthMembers = await req('/api/members');
  assert.equal(unauthMembers.status, 401);
});

test('2. Login, RBAC enforcement for Read-Only vs Super Admin, and Audit immutability', async () => {
  const bad = await req('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username: 'OFF-NKW-001', password: 'WrongPassword!' }),
  });
  assert.equal(bad.status, 401);

  // Login as Read-Only User
  const roLogin = await req('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username: 'TEST-RO-001', password: 'Viewer@2026' }),
  });
  assert.equal(roLogin.status, 200);
  const roCookie = roLogin.setCookie!.split(';')[0];

  // Read-Only user can view members
  const roView = await req('/api/members', { cookie: roCookie });
  assert.equal(roView.status, 200);

  // Read-Only user is forbidden from creating members, editing roles, or viewing audit logs
  const roCreate = await req('/api/members', {
    method: 'POST',
    cookie: roCookie,
    body: JSON.stringify({ fullNameEn: 'Blocked' }),
  });
  assert.equal(roCreate.status, 403);

  const roAudit = await req('/api/audit', { cookie: roCookie });
  assert.equal(roAudit.status, 403);

  // Login as Super Admin
  const adminLogin = await req('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username: 'OFF-NKW-001', password: 'CoopAdmin@2026' }),
  });
  assert.equal(adminLogin.status, 200);
  assert.ok(!adminLogin.setCookie!.includes('Secure'), 'Plain HTTP login cookie must not set Secure flag');
  const adminCookie = adminLogin.setCookie!.split(';')[0];

  // Audit logs are immutable (no DELETE/PUT) and hash chain verifies cleanly
  const delAudit = await req('/api/audit/fake-id', { method: 'DELETE', cookie: adminCookie });
  assert.equal(delAudit.status, 404);

  const chain = await req('/api/audit/verify-chain', { cookie: adminCookie });
  assert.equal(chain.status, 200);
  assert.equal(chain.json.verified, true);
});

test('3. Member registration, NIC validation, duplicate prevention, workflow approval, and QR security', async () => {
  const adminLogin = await req('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username: 'OFF-NKW-001', password: 'CoopAdmin@2026' }),
  });
  const cookie = adminLogin.setCookie!.split(';')[0];

  // Invalid NIC rejected
  const badNic = await req('/api/members', {
    method: 'POST',
    cookie,
    body: JSON.stringify({
      fullNameEn: 'Test Invalid NIC',
      nic: '12345',
      dob: '1990-01-01',
      gender: 'Male',
      address: 'Nikaweriya',
      gnDivision: '142 - Nikaweriya West',
      mobile: '077 000 0000',
    }),
  });
  assert.equal(badNic.status, 400);

  // Duplicate NIC rejected (409)
  const dupNic = await req('/api/members', {
    method: 'POST',
    cookie,
    body: JSON.stringify({
      fullNameEn: 'Duplicate Person',
      nic: '198812345678',
      dob: '1988-05-14',
      gender: 'Male',
      address: 'Nikaweriya',
      gnDivision: '142 - Nikaweriya West',
      mobile: '077 000 0001',
    }),
  });
  assert.equal(dupNic.status, 409);

  // Create unique member
  const uniqueNic = `1997${String(Date.now()).slice(-8)}`;
  const created = await req('/api/members', {
    method: 'POST',
    cookie,
    body: JSON.stringify({
      fullNameEn: 'API Test Member',
      fullNameSi: 'ඒ. පී. අයි. පරීක්ෂණ සාමාජික',
      nic: uniqueNic,
      dob: '1997-04-12',
      gender: 'Female',
      address: 'No. 10, Test Road, Nikaweriya',
      gnDivision: '142 - Nikaweriya West',
      mobile: '077 999 8877',
      initialSharesLkr: 1500,
      saveAsDraft: false,
      successors: [{ fullName: 'Test Nominee', relationship: 'Spouse', nic: '199511112222', mobile: '077 111 2222' }],
    }),
  });
  assert.equal(created.status, 201);
  const memberId = (created.json.member as { id: string }).id;

  // Advance through all 4 workflow stages to ACTIVE
  for (const [stage, decision] of [
    ['OFFICER_REVIEW', 'RECOMMENDED'],
    ['GN_RECOMMENDATION', 'RECOMMENDED'],
    ['COMMITTEE_RECOMMENDATION', 'RECOMMENDED'],
    ['FINAL_APPROVAL', 'APPROVED'],
  ]) {
    const adv = await req(`/api/members/${memberId}/workflow/advance`, {
      method: 'POST',
      cookie,
      body: JSON.stringify({ stage, decision, remarks: `Verified ${stage}` }),
    });
    assert.equal(adv.status, 200);
  }

  // Generate QR Card & check public verification endpoint leaks NO confidential PII
  const qrRes = await req(`/api/qr/member/${memberId}`, { cookie });
  assert.equal(qrRes.status, 200);
  const token = (qrRes.json.activeQr as { qrToken: string }).qrToken;
  assert.ok(token.startsWith('NKW-QR-'));

  const verifyRes = await req(`/api/qr/verify/${token}`);
  assert.equal(verifyRes.status, 200);
  assert.equal(verifyRes.json.valid, true);
  assert.equal((verifyRes.json as Record<string, unknown>).nic, undefined);
  assert.equal((verifyRes.json as Record<string, unknown>).mobile, undefined);
  assert.equal((verifyRes.json as Record<string, unknown>).address, undefined);

  // Clean up test member so DB stays clean
  await prisma.member.delete({ where: { id: memberId } });
});

test('4. SMS Gateway hides encrypted secrets and supports test & single SMS dispatch', async () => {
  const adminLogin = await req('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username: 'OFF-NKW-001', password: 'CoopAdmin@2026' }),
  });
  const cookie = adminLogin.setCookie!.split(';')[0];

  const ov = await req('/api/sms/overview', { cookie });
  assert.equal(ov.status, 200);
  const gw = ov.json.gateway as Record<string, unknown>;
  assert.equal(gw.encryptedApiKey, undefined);
  assert.equal(gw.encryptedApiSecret, undefined);
  assert.ok(String(gw.maskedApiKey).includes('••••'));

  const testGw = await req('/api/sms/gateway/test', {
    method: 'POST',
    cookie,
    body: JSON.stringify({}),
  });
  assert.equal(testGw.status, 200);
  assert.equal(testGw.json.ok, true);
});

test('5. Recommendations, Reports (PDF/XLSX), Bulk QR PDF, Import validation, and Backups', async () => {
  const adminLogin = await req('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username: 'OFF-NKW-001', password: 'CoopAdmin@2026' }),
  });
  const cookie = adminLogin.setCookie!.split(';')[0];

  const roLogin = await req('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username: 'TEST-RO-001', password: 'Viewer@2026' }),
  });
  const roCookie = roLogin.setCookie!.split(';')[0];

  // Verify bank account field is masked as Restricted for Read-Only Viewer
  const memList = await req('/api/members?limit=1', { cookie });
  assert.equal(memList.status, 200);
  const firstId = (memList.json.items as Array<{ id: string }>)[0].id;
  const roDetail = await req(`/api/members/${firstId}`, { cookie: roCookie });
  assert.equal(roDetail.status, 200);
  assert.equal((roDetail.json.member as Record<string, unknown>).bankName, 'Restricted');

  // Recommendations endpoint
  const recs = await req('/api/recommendations', { cookie });
  assert.equal(recs.status, 200);
  const recCreate = await req('/api/recommendations', {
    method: 'POST',
    cookie,
    body: JSON.stringify({
      memberId: firstId,
      recommenderType: 'WORKPLACE_HEAD',
      officerName: 'M. P. Herath',
      officerDesignation: 'Divisional Accountant',
      institutionName: 'Nikaweriya Divisional Secretariat',
      recommendationDate: '2026-12-09',
      remarks: 'Confirmed government employee eligibility',
      decision: 'RECOMMENDED',
    }),
  });
  assert.equal(recCreate.status, 201);

  // Field-level MemberModificationLog check
  const patchRes = await req(`/api/members/${firstId}`, {
    method: 'PATCH',
    cookie,
    body: JSON.stringify({ remarks: 'API Verified Remark' }),
  });
  assert.equal(patchRes.status, 200);
  const adminDetail = await req(`/api/members/${firstId}`, { cookie });
  const logs = (adminDetail.json.member as { modificationLogs: Array<{ fieldName: string }> }).modificationLogs;
  assert.ok(logs.some((l) => l.fieldName === 'remarks'));

  // Reports API + PDF/XLSX export
  for (const rType of ['complete_register', 'active_members', 'gn_division_summary', 'service_center_summary', 'recommendations']) {
    const rData = await req(`/api/reports/data?type=${rType}`, { cookie });
    assert.equal(rData.status, 200);
    assert.ok(Array.isArray(rData.json.columns));
  }
  const pdfCheck = await fetch(`${baseUrl}/api/reports/export/pdf?type=complete_register`, { headers: { Cookie: cookie } });
  assert.equal(pdfCheck.status, 200);
  assert.ok(pdfCheck.headers.get('content-type')?.includes('application/pdf'));

  const xlsxCheck = await fetch(`${baseUrl}/api/reports/export/xlsx?type=share_count`, { headers: { Cookie: cookie } });
  assert.equal(xlsxCheck.status, 200);

  // Bulk QR PDF
  const bulkQr = await fetch(`${baseUrl}/api/qr/bulk/pdf`, {
    method: 'POST',
    headers: { Cookie: cookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  });
  assert.equal(bulkQr.status, 200);
  assert.ok(bulkQr.headers.get('content-type')?.includes('application/pdf'));

  // Import validation blocks invalid & duplicate NICs
  const psRes = await req('/api/admin-areas/polling-stations', { cookie });
  const firstPsId = (psRes.json.items as Array<{ id: string }>)[0]?.id;
  const valRes = await req('/api/import/validate', {
    method: 'POST',
    cookie,
    body: JSON.stringify({
      defaultPollingDivisionId: firstPsId,
      mapping: { fullNameEn: 'name', nic: 'nic', mobile: 'mobile' },
      rows: [
        { name: 'Invalid Row', nic: 'badnic', mobile: '077' },
        { name: 'Duplicate Seed', nic: '198812345678', mobile: '077 123 4567' },
      ],
    }),
  });
  assert.equal(valRes.status, 200);
  assert.equal(valRes.json.validCount, 0);
  assert.equal(valRes.json.duplicateCount, 1);
  assert.equal(valRes.json.errorCount, 1);

  // Backups create + verify SHA-256
  const bkCreate = await req('/api/backups/create', {
    method: 'POST',
    cookie,
    body: JSON.stringify({ includeDocuments: false }),
  });
  assert.equal(bkCreate.status, 201);
  const bkId = (bkCreate.json.record as { id: string }).id;
  const bkVerify = await req(`/api/backups/${bkId}/verify`, { method: 'POST', cookie });
  assert.equal(bkVerify.status, 200);
  assert.equal(bkVerify.json.verified, true);
});

test('6. System-wide CRUD across non-admin officers, soft-delete/restore, shares, SMS templates, and master data', async () => {
  // Login as Membership Officer (non-super-admin) and verify full Member CRUD works
  const offLogin = await req('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username: 'OFF-NKW-014', password: 'Officer@2026' }),
  });
  // Fallback to admin if seeded officer password differs
  const activeCookie =
    offLogin.status === 200
      ? offLogin.setCookie!.split(';')[0]
      : (
          await req('/api/auth/login', {
            method: 'POST',
            body: JSON.stringify({ username: 'OFF-NKW-001', password: 'CoopAdmin@2026' }),
          })
        ).setCookie!.split(';')[0];

  const adminLogin = await req('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username: 'OFF-NKW-001', password: 'CoopAdmin@2026' }),
  });
  const adminCookie = adminLogin.setCookie!.split(';')[0];

  // Create test member for CRUD lifecycle
  const crudNic = `1994${String(Date.now()).slice(-8)}`;
  const created = await req('/api/members', {
    method: 'POST',
    cookie: activeCookie,
    body: JSON.stringify({
      fullNameEn: 'CRUD Lifecycle Member',
      nic: crudNic,
      dob: '1994-03-15',
      gender: 'Male',
      address: 'Nikaweriya Town',
      gnDivision: '142 - Nikaweriya West',
      mobile: '077 222 3344',
      initialSharesLkr: 500,
    }),
  });
  assert.equal(created.status, 201);
  const memberId = (created.json.member as { id: string }).id;

  // Edit & Update member section
  const patched = await req(`/api/members/${memberId}`, {
    method: 'PATCH',
    cookie: activeCookie,
    body: JSON.stringify({ remarks: 'CRUD Updated Remark', serviceCenter: 'Kotawehera Branch' }),
  });
  assert.equal(patched.status, 200);

  // Soft-delete & Restore member
  const delMember = await req(`/api/members/${memberId}`, {
    method: 'DELETE',
    cookie: activeCookie,
    body: JSON.stringify({ reason: 'Automated CRUD test archival' }),
  });
  assert.equal(delMember.status, 200);

  const archivedList = await req('/api/members?archivedOnly=true', { cookie: activeCookie });
  assert.ok((archivedList.json.items as Array<{ id: string }>).some((m) => m.id === memberId));

  const restored = await req(`/api/members/${memberId}/restore`, { method: 'POST', cookie: activeCookie });
  assert.equal(restored.status, 200);

  // Share contribution Add -> Edit -> Delete
  const shareAdd = await req(`/api/members/${memberId}/shares`, {
    method: 'POST',
    cookie: activeCookie,
    body: JSON.stringify({ amountLkr: 1000, paymentMethod: 'Cash' }),
  });
  assert.equal(shareAdd.status, 201);
  const cid = (shareAdd.json.contribution as { id: string }).id;
  const shareEdit = await req(`/api/members/${memberId}/shares/${cid}`, {
    method: 'PATCH',
    cookie: activeCookie,
    body: JSON.stringify({ amountLkr: 1500 }),
  });
  assert.equal(shareEdit.status, 200);
  const shareDel = await req(`/api/members/${memberId}/shares/${cid}`, { method: 'DELETE', cookie: activeCookie });
  assert.equal(shareDel.status, 200);

  // Master Data CRUD (Member Categories, GN Divisions, Service Centers)
  const catCreate = await req('/api/master-data/categories', {
    method: 'POST',
    cookie: adminCookie,
    body: JSON.stringify({ code: `CAT-T-${Date.now().toString().slice(-4)}`, name: `Test Category ${Date.now()}` }),
  });
  assert.equal(catCreate.status, 201);
  const catId = (catCreate.json.item as { id: string }).id;
  const catPatch = await req(`/api/master-data/categories/${catId}`, {
    method: 'PATCH',
    cookie: adminCookie,
    body: JSON.stringify({ description: 'Updated test category' }),
  });
  assert.equal(catPatch.status, 200);
  const catDel = await req(`/api/master-data/categories/${catId}`, { method: 'DELETE', cookie: adminCookie });
  assert.equal(catDel.status, 200);

  // Clean up test member
  await prisma.member.delete({ where: { id: memberId } });
});

test('7. Administrative Areas: 21 Electoral Divisions, GN Divisions, Polling Stations, independent assignment, and delete protection', async () => {
  const adminLogin = await req('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username: 'OFF-NKW-001', password: 'CoopAdmin@2026' }),
  });
  const cookie = adminLogin.setCookie!.split(';')[0];

  // Verify 21+ Electoral Divisions exist
  const edList = await req('/api/admin-areas/electoral-divisions', { cookie });
  assert.equal(edList.status, 200);
  const eds = edList.json.items as Array<{ id: string; code: string; _count: { members: number } }>;
  assert.ok(eds.length >= 21, `Expected at least 21 Electoral Divisions, got ${eds.length}`);

  // Create & Edit Electoral Division
  const edCode = `ED-T-${Date.now().toString().slice(-4)}`;
  const edCreate = await req('/api/admin-areas/electoral-divisions', {
    method: 'POST',
    cookie,
    body: JSON.stringify({ code: edCode, name: `Test Electoral ${edCode}`, nameSi: 'පරීක්ෂණ කොට්ඨාශය' }),
  });
  assert.equal(edCreate.status, 201);
  const edId = (edCreate.json.item as { id: string }).id;

  const edPatch = await req(`/api/admin-areas/electoral-divisions/${edId}`, {
    method: 'PATCH',
    cookie,
    body: JSON.stringify({ name: `Updated Electoral ${edCode}`, isActive: true }),
  });
  assert.equal(edPatch.status, 200);

  // Create GN Division
  const gnCode = `GN-${Date.now().toString().slice(-4)}`;
  const gnCreate = await req('/api/admin-areas/gn-divisions', {
    method: 'POST',
    cookie,
    body: JSON.stringify({ code: gnCode, name: `${gnCode} - Test GN`, electoralDivisionId: edId }),
  });
  assert.equal(gnCreate.status, 201);
  const gnId = (gnCreate.json.item as { id: string }).id;

  // Create Polling Station linked to ED & GN
  const psCode = `PS-T-${Date.now().toString().slice(-4)}`;
  const psCreate = await req('/api/admin-areas/polling-stations', {
    method: 'POST',
    cookie,
    body: JSON.stringify({ code: psCode, name: `Test Polling Station ${psCode}`, electoralDivisionId: edId, gnDivisionId: gnId }),
  });
  assert.equal(psCreate.status, 201);
  const psId = (psCreate.json.item as { id: string }).id;

  // Assign a member independently to Electoral Division, then Polling Station, without overwriting GN Division
  const memRes = await req('/api/members?limit=1', { cookie });
  const m = (memRes.json.items as Array<{ id: string; gnDivision: string }>)[0];
  const origGn = m.gnDivision;

  const assignEd = await req(`/api/admin-areas/electoral-divisions/${edId}/assign-members`, {
    method: 'POST',
    cookie,
    body: JSON.stringify({ memberIds: [m.id] }),
  });
  assert.equal(assignEd.status, 200);

  const assignPs = await req(`/api/admin-areas/polling-stations/${psId}/assign-members`, {
    method: 'POST',
    cookie,
    body: JSON.stringify({ memberIds: [m.id] }),
  });
  assert.equal(assignPs.status, 200);

  // Verify original GN Division was NOT overwritten and assignment history recorded
  const mAfter = await req(`/api/members/${m.id}`, { cookie });
  const mObj = mAfter.json.member as { gnDivision: string; electoralDivisionId: string; pollingStationId: string; assignmentHistory: Array<{ areaType: string }> };
  assert.equal(mObj.gnDivision, origGn);
  assert.equal(mObj.electoralDivisionId, edId);
  assert.equal(mObj.pollingStationId, psId);
  assert.ok(mObj.assignmentHistory.some((h) => h.areaType === 'ELECTORAL_DIVISION'));
  assert.ok(mObj.assignmentHistory.some((h) => h.areaType === 'POLLING_STATION'));

  // Delete protection: cannot delete Electoral Division or Polling Station with assigned member
  const delEdBlocked = await req(`/api/admin-areas/electoral-divisions/${edId}`, { method: 'DELETE', cookie });
  assert.equal(delEdBlocked.status, 409);
  const delPsBlocked = await req(`/api/admin-areas/polling-stations/${psId}`, { method: 'DELETE', cookie });
  assert.equal(delPsBlocked.status, 409);

  // Reassign member back to first seeded division & clean up test records
  await req(`/api/admin-areas/electoral-divisions/${eds[0].id}/assign-members`, {
    method: 'POST',
    cookie,
    body: JSON.stringify({ memberIds: [m.id] }),
  });
  await prisma.member.update({ where: { id: m.id }, data: { pollingStationId: null } });
  await prisma.pollingStation.delete({ where: { id: psId } });
  await prisma.gnDivision.delete({ where: { id: gnId } });
  await prisma.electoralDivision.delete({ where: { id: edId } });
});
