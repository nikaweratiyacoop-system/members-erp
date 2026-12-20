import { Router } from 'express';
import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import QRCode from 'qrcode';
import PDFDocument from 'pdfkit';
import { prisma } from '../lib/prisma.js';
import { requireAuth, requirePermission, getClientIp } from '../middleware/auth.js';
import { maskNic } from '../lib/crypto.js';
import { writeAuditLog } from '../lib/audit.js';

export const qrRouter = Router();

function makeQrToken(): string {
  const hex = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `NKW-QR-${hex.slice(0, 4)}-${hex.slice(4, 8)}`;
}

// Public / institutional QR Verification endpoint — NEVER exposes NIC, address, mobile, or banking data!
qrRouter.get('/verify/:token', async (req, res) => {
  const token = String(req.params.token || '').trim().toUpperCase();
  const selectMember = {
    membershipNo: true,
    fullNameEn: true,
    gnDivision: true,
    category: true,
    status: true,
    registrationDate: true,
  };
  let record =
    token === 'PREVIEW'
      ? await prisma.membershipQrIdentifier.findFirst({
          where: { status: 'ACTIVE' },
          orderBy: { issuedAt: 'desc' },
          include: { member: { select: selectMember } },
        })
      : await prisma.membershipQrIdentifier.findUnique({
          where: { qrToken: token },
          include: { member: { select: selectMember } },
        });
  if (!record && token === 'PREVIEW') {
    const firstMember = await prisma.member.findFirst({
      where: { status: 'ACTIVE' },
      select: selectMember,
    });
    if (firstMember) {
      return res.json({
        valid: true,
        qrToken: 'PREVIEW',
        issuedAt: new Date().toISOString(),
        member: firstMember,
      });
    }
  }

  if (!record) {
    return res.status(404).json({
      valid: false,
      status: 'NOT_FOUND',
      message: 'QR verification token is invalid or unrecognized.',
    });
  }

  const isTokenActive = record.status === 'ACTIVE';
  const isMemberActive = record.member.status === 'ACTIVE';

  return res.json({
    valid: isTokenActive && isMemberActive,
    tokenStatus: record.status,
    memberStatus: record.member.status,
    issuedAt: record.issuedAt,
    membershipNo: record.member.membershipNo,
    memberName: record.member.fullNameEn,
    gnDivision: record.member.gnDivision,
    category: record.member.category,
    registrationDate: record.member.registrationDate,
    notice: 'Official Nikaweriya Cooperative Society verification. Confidential NIC and financial data are excluded.',
  });
});

qrRouter.get('/member/:memberId', requireAuth, requirePermission('documents_qr:view'), async (req, res) => {
  const member = await prisma.member.findUnique({
    where: { id: String(req.params.memberId) },
    include: {
      qrIdentifiers: { orderBy: { issuedAt: 'desc' } },
    },
  });
  if (!member) return res.status(404).json({ error: 'Member not found.' });

  let activeQr = member.qrIdentifiers.find((q) => q.status === 'ACTIVE');
  if (!activeQr && member.status === 'ACTIVE') {
    const token = makeQrToken();
    activeQr = await prisma.membershipQrIdentifier.create({
      data: {
        memberId: member.id,
        qrToken: token,
        verificationSlug: token,
        status: 'ACTIVE',
        issuedByUserId: req.auth!.userId,
      },
    });
  }

  const verifyUrl = activeQr
    ? `${process.env.APP_URL || 'http://localhost:3000'}/verify/${activeQr.qrToken}`
    : null;
  const qrDataUrl = verifyUrl
    ? await QRCode.toDataURL(verifyUrl, {
        width: 300,
        margin: 1,
        color: { dark: '#252525', light: '#FFFFFF' },
      })
    : null;

  return res.json({
    member: {
      id: member.id,
      membershipNo: member.membershipNo,
      fullNameEn: member.fullNameEn,
      fullNameSi: member.fullNameSi,
      fullNameTa: member.fullNameTa,
      nicMasked: maskNic(member.nic),
      gnDivision: member.gnDivision,
      category: member.category,
      status: member.status,
      registrationDate: member.registrationDate,
      photoPath: member.photoPath,
    },
    activeQr: activeQr || null,
    history: member.qrIdentifiers,
    verifyUrl,
    qrDataUrl,
  });
});

qrRouter.post('/member/:memberId/regenerate', requireAuth, requirePermission('documents_qr:create'), async (req, res) => {
  const member = await prisma.member.findUnique({ where: { id: String(req.params.memberId) } });
  if (!member) return res.status(404).json({ error: 'Member not found.' });
  if (member.status !== 'ACTIVE') {
    return res.status(400).json({ error: 'Only ACTIVE members can receive an official QR membership card.' });
  }

  const token = makeQrToken();
  const created = await prisma.$transaction(async (tx) => {
    await tx.membershipQrIdentifier.updateMany({
      where: { memberId: member.id, status: 'ACTIVE' },
      data: { status: 'REVOKED', revokedAt: new Date() },
    });
    return tx.membershipQrIdentifier.create({
      data: {
        memberId: member.id,
        qrToken: token,
        verificationSlug: token,
        status: 'ACTIVE',
        issuedByUserId: req.auth!.userId,
      },
    });
  });

  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: 'QR_REGENERATED',
    module: 'QR Membership Cards',
    entityType: 'Member',
    entityId: member.id,
    ipAddress: getClientIp(req),
    description: `Issued new QR token ${created.qrToken} for ${member.membershipNo} (prior tokens revoked).`,
  });

  const verifyUrl = `${process.env.APP_URL || 'http://localhost:3000'}/verify/${created.qrToken}`;
  const qrDataUrl = await QRCode.toDataURL(verifyUrl, { width: 300, margin: 1 });

  return res.status(201).json({ activeQr: created, verifyUrl, qrDataUrl });
});

qrRouter.get('/member/:memberId/export/png', requireAuth, requirePermission('documents_qr:export'), async (req, res) => {
  const member = await prisma.member.findUnique({
    where: { id: String(req.params.memberId) },
    include: { qrIdentifiers: { where: { status: 'ACTIVE' }, take: 1 } },
  });
  if (!member || !member.qrIdentifiers[0]) {
    return res.status(404).json({ error: 'No active QR identifier found for this member.' });
  }
  const token = member.qrIdentifiers[0].qrToken;
  const verifyUrl = `${process.env.APP_URL || 'http://localhost:3000'}/verify/${token}`;
  const pngBuffer = await QRCode.toBuffer(verifyUrl, {
    width: 600,
    margin: 2,
    color: { dark: '#8E0B56', light: '#FFFFFF' },
  });
  res.setHeader('Content-Type', 'image/png');
  res.setHeader('Content-Disposition', `attachment; filename="${member.membershipNo}-${token}.png"`);
  return res.send(pngBuffer);
});

qrRouter.get('/member/:memberId/export/pdf', requireAuth, requirePermission('documents_qr:export'), async (req, res) => {
  const member = await prisma.member.findUnique({
    where: { id: String(req.params.memberId) },
    include: { qrIdentifiers: { where: { status: 'ACTIVE' }, take: 1 } },
  });
  if (!member || !member.qrIdentifiers[0]) {
    return res.status(404).json({ error: 'No active QR identifier found for this member.' });
  }

  const token = member.qrIdentifiers[0].qrToken;
  const verifyUrl = `${process.env.APP_URL || 'http://localhost:3000'}/verify/${token}`;
  const qrBuffer = await QRCode.toBuffer(verifyUrl, { width: 240, margin: 1 });
  const emblemPath = path.resolve(process.cwd(), 'public', 'assets', 'official-emblem.png');

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${member.membershipNo}-membership-card.pdf"`);

  const doc = new PDFDocument({ size: 'A4', margin: 40 });
  doc.pipe(res);

  // Title
  doc.fontSize(16).fillColor('#8E0B56').text('NIKAWERIYA COOPERATIVE SOCIETY', { align: 'left' });
  doc.fontSize(10).fillColor('#4D444E').text('Official Printable QR Membership Identity Card');
  doc.moveDown(1);

  // FRONT CARD (CR80 scaled cleanly: 340 x 215 pt)
  const fx = 40;
  const fy = 100;
  const cw = 340;
  const ch = 215;

  doc.roundedRect(fx, fy, cw, ch, 10).fill('#8E0B56');
  doc.roundedRect(fx, fy, cw, ch, 10).lineWidth(2).stroke('#D6A43B');

  if (fs.existsSync(emblemPath)) {
    doc.circle(fx + 36, fy + 34, 20).fill('#FFFFFF');
    doc.image(emblemPath, fx + 19, fy + 17, { width: 34, height: 34 });
  }
  doc.fillColor('#FFFFFF').fontSize(11).text('NIKAWERIYA COOPERATIVE SOCIETY', fx + 64, fy + 20);
  doc.fillColor('#FFEFD7').fontSize(8).text('OFFICIAL MEMBERSHIP IDENTITY CARD', fx + 64, fy + 36);
  doc.moveTo(fx + 16, fy + 62).lineTo(fx + cw - 16, fy + 62).lineWidth(1).stroke('#D6A43B');

  doc.fillColor('#FFFFFF').fontSize(13).text(member.fullNameEn, fx + 20, fy + 78);
  doc.fillColor('#FFEFD7').fontSize(10).text(`ID: ${member.membershipNo}`, fx + 20, fy + 104);
  doc.fillColor('#FFFFFF').fontSize(9).text(`NIC: ${maskNic(member.nic)}`, fx + 20, fy + 122);
  doc.text(`Category: ${member.category}`, fx + 20, fy + 138);
  doc.text(`GN Division: ${member.gnDivision}`, fx + 20, fy + 154);

  doc.moveTo(fx + 16, fy + 180).lineTo(fx + cw - 16, fy + 180).lineWidth(0.75).stroke('#D6A43B');
  doc.fillColor('#FFFFFF').fontSize(8).text(`Issued: ${member.registrationDate}`, fx + 20, fy + 190);
  doc.fillColor('#FFEFD7').text(`Status: ${member.status}`, fx + 240, fy + 190);

  // BACK CARD
  const bx = 40;
  const by = 345;
  doc.roundedRect(bx, by, cw, ch, 10).fill('#FFFFFF');
  doc.roundedRect(bx, by, cw, ch, 10).lineWidth(2).stroke('#D6A43B');

  doc.image(qrBuffer, bx + 20, by + 26, { width: 110, height: 110 });
  doc.fillColor('#8E0B56').fontSize(11).text('Cooperative Membership Verification', bx + 144, by + 28, { width: 180 });
  doc.fillColor('#4D444E').fontSize(8.5).text(
    'Scan this QR code to verify active cooperative membership status. This card is not a government-issued national ID.',
    bx + 144,
    by + 48,
    { width: 180 }
  );
  doc.fillColor('#29212A').fontSize(8.5).text(`Token: ${token}`, bx + 144, by + 102);
  doc.fillColor('#8E0B56').fontSize(7.5).text(verifyUrl, bx + 144, by + 118, { width: 180 });

  doc.moveTo(bx + 16, by + 178).lineTo(bx + cw - 16, by + 178).lineWidth(0.75).stroke('#D0C2CF');
  doc.fillColor('#4D444E').fontSize(8).text('Head Office: Kurunegala Rd, Nikaweriya', bx + 20, by + 190);
  doc.text('Tel: 037-2260190', bx + 250, by + 190);

  doc.end();
});

qrRouter.post('/bulk/pdf', requireAuth, requirePermission('documents_qr:export'), async (req, res) => {
  const memberIds: string[] = Array.isArray(req.body?.memberIds) ? req.body.memberIds : [];
  const gnDivision = req.body?.gnDivision ? String(req.body.gnDivision) : '';
  const serviceCenter = req.body?.serviceCenter ? String(req.body.serviceCenter) : '';

  const members = await prisma.member.findMany({
    where: {
      status: 'ACTIVE',
      ...(memberIds.length > 0 ? { id: { in: memberIds } } : {}),
      ...(gnDivision && gnDivision !== 'ALL' ? { gnDivision } : {}),
      ...(serviceCenter && serviceCenter !== 'ALL' ? { serviceCenter } : {}),
    },
    include: { qrIdentifiers: { where: { status: 'ACTIVE' }, take: 1 } },
    take: 50,
  });

  if (members.length === 0) {
    return res.status(400).json({ error: 'No active members matched for bulk QR card generation.' });
  }

  const emblemPath = path.resolve(process.cwd(), 'public', 'assets', 'official-emblem.png');
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', 'attachment; filename="nikaweriya-bulk-qr-cards.pdf"');

  const doc = new PDFDocument({ size: 'A4', margin: 30 });
  doc.pipe(res);

  let y = 30;
  for (let i = 0; i < members.length; i++) {
    const m = members[i];
    let token = m.qrIdentifiers[0]?.qrToken;
    if (!token) {
      token = makeQrToken();
      await prisma.membershipQrIdentifier.create({
        data: { memberId: m.id, qrToken: token, verificationSlug: token, status: 'ACTIVE', issuedByUserId: req.auth!.userId },
      });
    }

    if (i > 0 && i % 3 === 0) {
      doc.addPage({ size: 'A4', margin: 30 });
      y = 30;
    }

    const verifyUrl = `${process.env.APP_URL || 'http://localhost:3000'}/verify/${token}`;
    const qrBuffer = await QRCode.toBuffer(verifyUrl, { width: 150, margin: 1 });

    // Front (left) + Back (right) side-by-side
    const cw = 250;
    const ch = 160;
    doc.roundedRect(30, y, cw, ch, 8).fill('#8E0B56');
    doc.roundedRect(30, y, cw, ch, 8).lineWidth(1.5).stroke('#D6A43B');
    if (fs.existsSync(emblemPath)) {
      doc.circle(54, y + 24, 14).fill('#FFFFFF');
      doc.image(emblemPath, 42, y + 12, { width: 24, height: 24 });
    }
    doc.fillColor('#FFFFFF').fontSize(8.5).text('NIKAWERIYA COOPERATIVE SOCIETY', 74, y + 15);
    doc.fillColor('#FFEFD7').fontSize(7).text('OFFICIAL MEMBERSHIP ID CARD', 74, y + 27);
    doc.fillColor('#FFFFFF').fontSize(10.5).text(m.fullNameEn, 42, y + 54);
    doc.fillColor('#FFEFD7').fontSize(8.5).text(`ID: ${m.membershipNo}`, 42, y + 74);
    doc.fillColor('#FFFFFF').fontSize(8).text(`NIC: ${maskNic(m.nic)}`, 42, y + 90);
    doc.text(`${m.gnDivision} | ${m.serviceCenter}`, 42, y + 106, { width: 220 });
    doc.fontSize(7).text(`Issued: ${m.registrationDate}`, 42, y + 136);

    const bx = 300;
    doc.roundedRect(bx, y, cw, ch, 8).fill('#FFFFFF');
    doc.roundedRect(bx, y, cw, ch, 8).lineWidth(1.5).stroke('#D6A43B');
    doc.image(qrBuffer, bx + 14, y + 24, { width: 82, height: 82 });
    doc.fillColor('#8E0B56').fontSize(8.5).text('Membership Verification', bx + 104, y + 26);
    doc.fillColor('#4D444E').fontSize(7.5).text(`Token: ${token}`, bx + 104, y + 44);
    doc.text('Head Office: Kurunegala Rd, Nikaweriya', bx + 104, y + 120, { width: 135 });

    y += 185;
  }

  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: 'QR_BULK_PRINT',
    module: 'QR Membership Cards',
    ipAddress: getClientIp(req),
    description: `Generated bulk printable QR membership card PDF for ${members.length} active member(s).`,
  });

  doc.end();
});
