import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';

const BASE_URL = process.env.E2E_BASE_URL || 'http://localhost:3000';
const EDGE_PATH = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const SCREENSHOT_DIR = path.resolve(process.cwd(), 'tests', 'screenshots');
fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

const VIEWPORTS = [
  { name: 'desktop-1920', width: 1920, height: 1080 },
  { name: 'laptop-1440', width: 1440, height: 900 },
  { name: 'tablet-1024', width: 1024, height: 768 },
  { name: 'tablet-768', width: 768, height: 1024 },
  { name: 'mobile-390', width: 390, height: 844 },
  { name: 'mobile-360', width: 360, height: 800 },
];

const browser = await chromium.launch({ executablePath: EDGE_PATH, headless: true });

const consoleErrors = [];
const pageErrors = [];
const server500s = [];

async function checkImagesAndOverflow(page, label) {
  const brokenImages = await page.evaluate(() => {
    const imgs = Array.from(document.querySelectorAll('img'));
    return imgs
      .filter((img) => !img.complete || img.naturalWidth === 0)
      .map((img) => img.getAttribute('src') || img.alt);
  });
  assert.equal(brokenImages.length, 0, `Broken images on ${label}: ${brokenImages.join(', ')}`);

  const overflowInfo = await page.evaluate(() => {
    const diff = document.documentElement.scrollWidth - window.innerWidth;
    if (diff <= 2) return { diff, offenders: [] };
    const offenders = Array.from(document.querySelectorAll('*'))
      .filter((el) => el.getBoundingClientRect().right > window.innerWidth + 1)
      .slice(0, 5)
      .map((el) => `${el.tagName}[${(el.textContent || '').trim().slice(0, 30)}](right=${Math.round(el.getBoundingClientRect().right)},parent=${el.closest('article,section,header,aside')?.tagName})`);
    return { diff, offenders };
  });
  assert.ok(overflowInfo.diff <= 2, `Horizontal overflow (${overflowInfo.diff}px) detected on ${label}: ${overflowInfo.offenders.join(' | ')}`);
}

try {
  // 1. Desktop E2E covering Workflows 01 through 08
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();

  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => pageErrors.push(err.message));
  page.on('response', (res) => {
    if (res.status() >= 400) {
      console.log(`[HTTP ${res.status()}] ${res.url()}`);
    }
    if (res.status() >= 500) server500s.push(`${res.status()} ${res.url()}`);
  });

  // WORKFLOW 01: Login -> Dashboard -> Member Management -> Add Member -> Save -> Member Profile
  await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle' });
  await page.getByPlaceholder('e.g. OFF-NKW-014').fill('OFF-NKW-001');
  await page.getByPlaceholder('Enter your password').fill('CoopAdmin@2026');
  await page.getByRole('button', { name: /Sign In to Cooperative ERP/i }).click();
  await page.waitForURL('**/dashboard');
  await page.waitForSelector('h1:has-text("Executive Cooperative Dashboard")');
  await checkImagesAndOverflow(page, 'dashboard-1440');
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, '01-dashboard.png'), fullPage: true });

  // Check #CC0000 red sidebar branding, collapsed/expanded mode & Powered by Upwise Digital Solutions
  await page.waitForSelector('text=BULK IMPORT MEMBERS');
  await page.waitForSelector('text=Polling Division Overview');
  const initialTheme = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
  assert.ok(initialTheme && initialTheme.length > 0, 'Active theme attribute must be set');
  await page.locator('#sidebar-toggle').click();
  await page.waitForSelector('text=Nikaweratiya Coop');
  await page.waitForSelector('text=නිකවැරටිය සමූපකාර සමිතිය');
  await page.waitForSelector('text=Nikaweratiya Coop Management System');
  await page.waitForSelector('text=Powered by Upwise Digital Solutions');

  // Navigate to Member Management -> All Members via accordion sidebar
  await page.getByRole('button', { name: /Member Management/i }).click();
  await page.getByRole('link', { name: 'All Members' }).first().click();
  await page.waitForURL('**/members');
  await page.waitForSelector('h1:has-text("Member Directory")');
  await checkImagesAndOverflow(page, 'members-1440');

  // Add New Member Wizard (Workflow 01 + Workflow 03)
  await page.getByRole('link', { name: 'Add New Member' }).first().click();
  await page.waitForURL('**/members/new');
  const uniqueNic = `1996${String(Date.now()).slice(-8)}`;
  await page.getByPlaceholder('e.g. Dissanayake Mudiyanselage Kasun').fill('E2E Playwright Member');
  await page.getByPlaceholder('ඩී. එම්. කසුන් සේනානායක').fill('ඊටූඊ පරීක්ෂණ සාමාජික');
  await page.getByPlaceholder('199124801924 or 912480192V').fill(uniqueNic);
  await page.getByPlaceholder('No. 48, Kurunegala Road, Nikaweriya').fill('No. 88, E2E Road, Nikaweriya');
  await page.getByRole('button', { name: 'Next Step' }).click();
  await page.getByPlaceholder('077 654 3210').first().fill('077 888 9900');
  await page.getByRole('button', { name: 'Next Step' }).click(); // step 3
  await page.getByRole('button', { name: 'Next Step' }).click(); // step 4
  await page.getByRole('button', { name: 'Next Step' }).click(); // step 5
  await page.getByRole('button', { name: 'Next Step' }).click(); // step 6
  await page.getByRole('button', { name: /Submit Application for Review/i }).click();

  await page.waitForURL('**/members/*');
  await page.waitForSelector('h1:has-text("E2E Playwright Member")');
  await checkImagesAndOverflow(page, 'member-profile-1440');

  // Verify Member Profile 10-Tab dark burgundy bar & section CRUD icon buttons (Personal Details tab)
  await page.getByRole('tab', { name: 'GN & Polling Division' }).waitFor();
  await page.getByRole('tab', { name: 'History & Updates' }).waitFor();
  await page.getByRole('tab', { name: 'Personal Details' }).click();
  await page.waitForSelector('button[aria-label="View"]');
  await page.locator('button[aria-label="Edit"]').first().click();
  await page.waitForSelector('button:has-text("CANCEL")');
  await page.getByRole('button', { name: 'UPDATE' }).click();
  await page.getByRole('tab', { name: 'Overview' }).click();

  // WORKFLOW 03: Officer Review -> GN Recommendation -> Committee Recommendation -> Final Approval -> Active
  await page.getByRole('button', { name: /Complete Officer Review/i }).click();
  await page.waitForSelector('button:has-text("Record GN Recommendation")');
  await page.getByRole('button', { name: 'Record GN Recommendation' }).click();
  await page.waitForSelector('button:has-text("Record Committee Recommendation")');
  await page.getByRole('button', { name: 'Record Committee Recommendation' }).click();
  await page.waitForSelector('button:has-text("Grant Final Board Approval")');
  await page.getByRole('button', { name: /Grant Final Board Approval/i }).click();
  await page.waitForSelector('text=ACTIVE');

  // WORKFLOW 04: Active Member -> Generate QR -> Verify QR
  await page.getByRole('link', { name: 'QR ID Card' }).click();
  await page.waitForURL('**/qr-cards/*');
  await page.waitForSelector('h1:has-text("QR Cooperative Membership ID Card")');
  await page.waitForSelector('a[href^="/verify/NKW-QR-"]');
  await checkImagesAndOverflow(page, 'qr-card-1440');
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, '02-qr-card.png'), fullPage: true });
  const verifyLink = await page.locator('a[href^="/verify/NKW-QR-"]').first().getAttribute('href');
  assert.ok(verifyLink, 'QR verification link must exist');
  await page.goto(`${BASE_URL}${verifyLink}`, { waitUntil: 'networkidle' });
  await page.waitForSelector('text=VERIFIED ACTIVE MEMBER');

  // WORKFLOW 02: AI Extraction Review -> Review -> Confirm -> Pre-fills Wizard
  await page.goto(`${BASE_URL}/ai-review`, { waitUntil: 'networkidle' });
  await page.waitForSelector('h1:has-text("AI Document OCR")');
  await checkImagesAndOverflow(page, 'ai-review-1440');
  if ((await page.getByRole('button', { name: 'Confirm & Register New' }).count()) === 0) {
    await page.locator('input[type="file"]').first().setInputFiles({
      name: 'e2e-scan.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('Full Name: D. M. Kasun Senanayake\nNIC: 199124801924\nMobile: 077 654 3210\n'),
    });
    await page.waitForSelector('button:has-text("Confirm & Register New")');
  }
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, '03-ai-review.png'), fullPage: true });
  await page.getByRole('button', { name: 'Confirm & Register New' }).click();
  await page.waitForURL('**/members/new');
  const prefilledVal = await page.getByPlaceholder('e.g. Dissanayake Mudiyanselage Kasun').inputValue();
  assert.ok(prefilledVal.includes('Kasun Senanayake'), 'AI Extraction must prefill Full Name');

  // WORKFLOW 06 & 07: SMS Gateway -> Test Connection -> Single/Bulk SMS -> Delivery Reports
  await page.goto(`${BASE_URL}/sms`, { waitUntil: 'networkidle' });
  await page.waitForSelector('h1:has-text("SMS Gateway & Bulk Communication")');
  await checkImagesAndOverflow(page, 'sms-1440');
  await page.getByRole('tab', { name: 'Gateway Configuration' }).click();
  await page.getByRole('button', { name: 'Test Connection' }).click();
  await page.getByRole('tab', { name: 'Single & Bulk SMS' }).click();
  await page.locator('select').first().selectOption('SINGLE');
  await page.getByPlaceholder('077 412 8890').fill('077 555 4433');
  await page.getByRole('button', { name: 'Confirm & Send Now' }).click();
  await page.waitForSelector('text=Delivery Reports');
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, '04-sms-reports.png'), fullPage: true });

  // WORKFLOW 05: Officers & Staff + Roles & Permissions
  await page.goto(`${BASE_URL}/officers`, { waitUntil: 'networkidle' });
  await page.waitForSelector('h1:has-text("Officers & Staff Management")');
  await checkImagesAndOverflow(page, 'officers-1440');
  await page.goto(`${BASE_URL}/roles`, { waitUntil: 'networkidle' });
  await page.waitForSelector('h1:has-text("Role-Based Access Control Matrix")');
  await checkImagesAndOverflow(page, 'roles-1440');

  // WORKFLOW 08: Notifications & Audit Logs verification
  await page.goto(`${BASE_URL}/notifications`, { waitUntil: 'networkidle' });
  await page.waitForSelector('h1:has-text("Unified Notification Centre")');
  await page.goto(`${BASE_URL}/audit`, { waitUntil: 'networkidle' });
  await page.waitForSelector('h1:has-text("Audit Logs & Security History")');
  await page.getByRole('button', { name: 'Verify Hash Integrity' }).click();
  await page.waitForSelector('text=Hash Chain Verified');
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, '05-audit-logs.png'), fullPage: true });

  // Check collapsible #8E0B56 sidebar toggle & Cooperative Bank Info route
  await page.locator('#sidebar-toggle').click();
  await page.waitForTimeout(150);
  await page.locator('#sidebar-toggle').click();
  await page.goto(`${BASE_URL}/finance`, { waitUntil: 'networkidle' });
  await page.waitForSelector('h1:has-text("Cooperative Bank Info")');
  await checkImagesAndOverflow(page, 'finance-1440');

  // Verify all 6 new ERP modules load cleanly without console/page/5xx errors or overflow
  for (const [route, heading] of [
    ['/documents', 'Member Document Vault'],
    ['/recommendations', 'Recommendation & Institutional Endorsements'],
    ['/reports', 'Government-Standard Institutional Reports'],
    ['/import-export', 'Bulk Member Import'],
    ['/backups', 'Database & Document Archive Backup'],
    ['/users', 'ERP User Accounts'],
    ['/system', 'System Settings'],
    ['/admin-areas/gn-divisions', 'GN Division Management'],
    ['/admin-areas/polling-stations', 'Polling Division Management'],
  ]) {
    await page.goto(`${BASE_URL}${route}`, { waitUntil: 'networkidle' });
    await page.waitForSelector(`h1:has-text("${heading}")`);
    await checkImagesAndOverflow(page, `module-${route}-1440`);
  }

  // Test 23 Polling Divisions & 101 GN Assignment + Reassignment Confirmation
  await page.goto(`${BASE_URL}/admin-areas/polling-stations`, { waitUntil: 'networkidle' });
  const pdCount = await page.locator('[data-polling-card]').count();
  assert.equal(pdCount, 23, 'Must display all 23 Polling Divisions');
  await page.locator('[data-polling-card="මොන්නෑකුලම"]').getByRole('button', { name: /Edit & Assign GNs/i }).click();
  await page.waitForSelector('text=AVAILABLE GN DIVISIONS (101)');
  await page.getByPlaceholder(/Search GN by number or name/i).fill('265');
  await page.locator('label:has-text("GN 265 - Monnekulama") input[type="checkbox"]').check();
  await page.getByRole('button', { name: 'Save Changes' }).click();
  await page.waitForSelector('[data-polling-card="මොන්නෑකුලම"]:has-text("1 GN Division(s)")');

  // Reassign GN 265 to රස්නායකපුර and verify Sinhala confirmation dialog
  await page.locator('[data-polling-card="රස්නායකපුර"]').getByRole('button', { name: /Edit & Assign GNs/i }).click();
  await page.getByPlaceholder(/Search GN by number or name/i).fill('265');
  await page.locator('label:has-text("GN 265 - Monnekulama") input[type="checkbox"]').check();
  await page.getByRole('button', { name: 'Save Changes' }).click();
  await page.waitForSelector('text=මෙම GN වසම දැනට වෙනත් Polling Division එකකට අයත් වේ');
  await page.getByRole('button', { name: 'Confirm & Reassign' }).click();
  await page.waitForSelector('[data-polling-card="රස්නායකපුර"]:has-text("1 GN Division(s)")');
  await page.waitForSelector('[data-polling-card="මොන්නෑකුලම"]:has-text("0 GN Division(s)")');

  // Test all 21 themes in /system/themes (10 Gradient, 10 Solid, 1 Special + DB persistence)
  await page.goto(`${BASE_URL}/system/themes`, { waitUntil: 'networkidle' });
  await page.waitForSelector('h1:has-text("Color & Theme Settings")');
  const gradCount = await page.locator('[data-theme-card]').count();
  assert.equal(gradCount, 10, 'Gradient Themes tab must display 10 themes');

  await page.getByRole('tab', { name: /Solid Themes \(10\)/ }).click();
  const solidCount = await page.locator('[data-theme-card]').count();
  assert.equal(solidCount, 10, 'Solid Themes tab must display 10 themes');

  await page.getByRole('tab', { name: /Special Themes \(1\)/ }).click();
  const specialCount = await page.locator('[data-theme-card]').count();
  assert.equal(specialCount, 1, 'Special Themes tab must display 1 theme');

  await page.locator('[data-theme-card="fiverr-green"]').getByRole('button', { name: /Apply Theme|Applied/ }).click();
  await page.waitForFunction(() => document.documentElement.getAttribute('data-theme') === 'fiverr-green');
  const fiverrSidebarBg = await page.locator('#app-sidebar').evaluate((el) => getComputedStyle(el).backgroundColor);
  assert.equal(fiverrSidebarBg, 'rgb(255, 255, 255)', 'Fiverr Green sidebar must be white');

  await page.reload({ waitUntil: 'networkidle' });
  const persistedAttr = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
  assert.equal(persistedAttr, 'fiverr-green', 'Theme must persist after refresh');

  await page.getByRole('tab', { name: /Gradient Themes \(10\)/ }).click();
  await page.locator('[data-theme-card="gradient-royal-red"]').getByRole('button', { name: /Apply Theme|Applied/ }).click();
  await page.waitForFunction(() => document.documentElement.getAttribute('data-theme') === 'gradient-royal-red');

  // Responsive testing across all 6 required widths (1920, 1440, 1024, 768, 390, 360)
  for (const vp of VIEWPORTS) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    for (const route of ['/dashboard', '/members', '/members/new', '/sms', '/reports', '/recommendations']) {
      await page.goto(`${BASE_URL}${route}`, { waitUntil: 'networkidle' });
      await checkImagesAndOverflow(page, `${vp.name}:${route}`);
    }
    if (vp.name === 'mobile-390') {
      await page.goto(`${BASE_URL}/dashboard`, { waitUntil: 'networkidle' });
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, '06-mobile-390-dashboard.png'), fullPage: true });
    }
  }

  assert.equal(consoleErrors.length, 0, `Browser console errors: ${consoleErrors.join(' | ')}`);
  assert.equal(pageErrors.length, 0, `Uncaught page errors: ${pageErrors.join(' | ')}`);
  assert.equal(server500s.length, 0, `Server 5xx errors: ${server500s.join(' | ')}`);
  console.log('ALL PLAYWRIGHT E2E WORKFLOWS & RESPONSIVE CHECKS PASSED!');
} finally {
  await browser.close();
}
