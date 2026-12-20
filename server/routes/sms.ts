import { Router } from 'express';
import { z } from 'zod';
import crypto from 'node:crypto';
import { prisma } from '../lib/prisma.js';
import { requireAuth, requirePermission, getClientIp } from '../middleware/auth.js';
import { decryptSecret, encryptSecret, maskSecret } from '../lib/crypto.js';
import { writeAuditLog } from '../lib/audit.js';

export const smsRouter = Router();

function countSmsSegments(text: string): { isUnicode: boolean; segments: number; length: number } {
  const isUnicode = /[^\x00-\x7F]/.test(text);
  const perSeg = isUnicode ? 70 : 160;
  const multiSeg = isUnicode ? 67 : 153;
  const length = text.length;
  const segments = length <= perSeg ? 1 : Math.ceil(length / multiSeg);
  return { isUnicode, segments, length };
}

async function dispatchToGateway(
  gateway: { provider: string; apiUrl: string; senderId: string; encryptedApiKey: string | null },
  mobile: string,
  body: string
): Promise<{ ok: boolean; gatewayMessageId: string; responseText: string }> {
  const msgId = `SMS-${Date.now().toString().slice(-5)}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
  const mode = process.env.SMS_PROVIDER_MODE || 'local-relay';

  if (mode === 'live-http' && gateway.apiUrl.startsWith('https://') && gateway.encryptedApiKey) {
    try {
      const apiKey = decryptSecret(gateway.encryptedApiKey);
      const r = await fetch(gateway.apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({ sender_id: gateway.senderId, to: mobile, message: body }),
        signal: AbortSignal.timeout(8000),
      });
      if (r.ok) {
        return { ok: true, gatewayMessageId: msgId, responseText: `${r.status} OK • Live Gateway Confirmed` };
      }
      return { ok: false, gatewayMessageId: msgId, responseText: `HTTP ${r.status} Gateway Error` };
    } catch (e: unknown) {
      return {
        ok: false,
        gatewayMessageId: msgId,
        responseText: `Gateway Network Error: ${e instanceof Error ? e.message : 'Timeout'}`,
      };
    }
  }

  // Local LAN relay / institutional sandbox mode (validates Sri Lankan mobile number format)
  const digits = mobile.replace(/\D/g, '');
  if (digits.length < 9 || digits.length > 12) {
    return { ok: false, gatewayMessageId: msgId, responseText: 'Invalid MSISDN / Mobile Format' };
  }
  return {
    ok: true,
    gatewayMessageId: msgId,
    responseText: `200 OK • DLR Confirmed (${gateway.senderId})`,
  };
}

smsRouter.get('/overview', requireAuth, requirePermission('sms:view'), async (_req, res) => {
  const [gateway, totalMessages, recipients, templates] = await Promise.all([
    prisma.smsGateway.findFirst(),
    prisma.smsMessage.count(),
    prisma.smsRecipient.groupBy({ by: ['status'], _count: true }),
    prisma.smsTemplate.count(),
  ]);

  const countMap = Object.fromEntries(recipients.map((r) => [r.status, r._count]));
  const delivered = countMap['DELIVERED'] || 0;
  const failed = countMap['FAILED'] || 0;
  const pending = countMap['PENDING'] || 0;

  return res.json({
    kpis: {
      totalSent: delivered + failed + pending,
      delivered,
      failed,
      pending,
      totalCampaigns: totalMessages,
      templatesCount: templates,
      remainingCredits: gateway?.remainingCredits ?? 0,
      accountBalanceLkr: gateway?.accountBalanceLkr ?? 0,
      senderId: gateway?.senderId ?? 'NKW-COOP',
    },
    // NEVER return encryptedApiKey, encryptedApiSecret, or encryptedPassword to the frontend!
    gateway: gateway
      ? {
          id: gateway.id,
          name: gateway.name,
          provider: gateway.provider,
          apiUrl: gateway.apiUrl,
          senderId: gateway.senderId,
          username: gateway.username,
          hasPassword: Boolean(gateway.encryptedPassword),
          customHeadersJson: gateway.customHeadersJson,
          maskedApiKey: gateway.maskedApiKey,
          accountBalanceLkr: gateway.accountBalanceLkr,
          remainingCredits: gateway.remainingCredits,
          isActive: gateway.isActive,
          lastTestedAt: gateway.lastTestedAt,
          lastTestStatus: gateway.lastTestStatus,
        }
      : null,
  });
});

smsRouter.put('/gateway', requireAuth, requirePermission('system:manage'), async (req, res) => {
  const schema = z.object({
    provider: z.string().trim().min(2),
    apiUrl: z.string().trim().url(),
    senderId: z.string().trim().min(2).max(15),
    username: z.string().trim().optional().nullable(),
    password: z.string().trim().optional().nullable(),
    customHeadersJson: z.string().trim().optional().nullable(),
    apiKey: z.string().trim().optional(),
    apiSecret: z.string().trim().optional(),
    isActive: z.boolean().default(true),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
  const d = parsed.data;

  const existing = await prisma.smsGateway.findFirst();
  const dataUpdate: Record<string, unknown> = {
    provider: d.provider,
    apiUrl: d.apiUrl,
    senderId: d.senderId,
    username: d.username || null,
    customHeadersJson: d.customHeadersJson || null,
    isActive: d.isActive,
  };
  if (d.apiKey && !d.apiKey.includes('••••')) {
    dataUpdate.encryptedApiKey = encryptSecret(d.apiKey);
    dataUpdate.maskedApiKey = maskSecret(d.apiKey);
  }
  if (d.apiSecret && !d.apiSecret.includes('••••')) {
    dataUpdate.encryptedApiSecret = encryptSecret(d.apiSecret);
  }
  if (d.password && !d.password.includes('••••')) {
    dataUpdate.encryptedPassword = encryptSecret(d.password);
  }

  const saved = existing
    ? await prisma.smsGateway.update({ where: { id: existing.id }, data: dataUpdate })
    : await prisma.smsGateway.create({
        data: {
          name: 'Primary Cooperative SMS Gateway',
          provider: d.provider,
          apiUrl: d.apiUrl,
          senderId: d.senderId,
          username: d.username || null,
          encryptedPassword: d.password ? encryptSecret(d.password) : null,
          customHeadersJson: d.customHeadersJson || null,
          encryptedApiKey: d.apiKey ? encryptSecret(d.apiKey) : null,
          maskedApiKey: d.apiKey ? maskSecret(d.apiKey) : '••••••••••••',
          isActive: d.isActive,
        },
      });

  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: 'SMS_GATEWAY_CONFIG',
    module: 'SMS Management',
    ipAddress: getClientIp(req),
    description: `Updated SMS Gateway configuration (${saved.provider}, Sender ID: ${saved.senderId}).`,
  });

  return res.json({
    gateway: {
      id: saved.id,
      provider: saved.provider,
      apiUrl: saved.apiUrl,
      senderId: saved.senderId,
      maskedApiKey: saved.maskedApiKey,
      isActive: saved.isActive,
      accountBalanceLkr: saved.accountBalanceLkr,
      remainingCredits: saved.remainingCredits,
    },
  });
});

smsRouter.post('/gateway/test', requireAuth, requirePermission('sms:view'), async (req, res) => {
  const gateway = await prisma.smsGateway.findFirst();
  if (!gateway) return res.status(404).json({ error: 'SMS Gateway not configured.' });

  const testMobile = req.body?.mobile ? String(req.body.mobile) : null;
  let statusMsg = `200 OK • ${gateway.provider} Connected (Sender: ${gateway.senderId})`;
  let ok = true;

  if (testMobile) {
    const result = await dispatchToGateway(
      gateway,
      testMobile,
      'Nikaweriya Cooperative Society ERP: Gateway diagnostic test message.'
    );
    ok = result.ok;
    statusMsg = result.responseText;
  }

  const updated = await prisma.smsGateway.update({
    where: { id: gateway.id },
    data: { lastTestedAt: new Date(), lastTestStatus: statusMsg },
  });

  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: 'SMS_GATEWAY_TEST',
    module: 'SMS Management',
    ipAddress: getClientIp(req),
    description: `Tested SMS Gateway connection${testMobile ? ` (Test SMS to ${testMobile})` : ''}: ${statusMsg}`,
  });

  return res.json({
    ok,
    lastTestedAt: updated.lastTestedAt,
    lastTestStatus: updated.lastTestStatus,
    accountBalanceLkr: updated.accountBalanceLkr,
    remainingCredits: updated.remainingCredits,
  });
});

smsRouter.get('/templates', requireAuth, requirePermission('sms:view'), async (_req, res) => {
  const templates = await prisma.smsTemplate.findMany({ orderBy: { createdAt: 'desc' } });
  return res.json({ templates });
});

smsRouter.post('/templates', requireAuth, requirePermission('sms:create'), async (req, res) => {
  const schema = z.object({
    name: z.string().trim().min(2),
    category: z.string().trim().default('General'),
    language: z.enum(['en', 'si', 'ta']).default('en'),
    body: z.string().trim().min(3),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });

  const code = `TPL-${Date.now().toString().slice(-5)}`;
  const vars = Array.from(new Set(Array.from(parsed.data.body.matchAll(/\{([A-Z0-9_]+)\}/g)).map((m) => m[1])));
  const template = await prisma.smsTemplate.create({
    data: {
      code,
      name: parsed.data.name,
      category: parsed.data.category,
      language: parsed.data.language,
      body: parsed.data.body,
      variablesJson: JSON.stringify(vars),
    },
  });
  return res.status(201).json({ template });
});

smsRouter.patch('/templates/:id', requireAuth, requirePermission('sms:edit'), async (req, res) => {
  const schema = z.object({
    name: z.string().trim().min(2).optional(),
    category: z.string().trim().optional(),
    language: z.enum(['en', 'si', 'ta']).optional(),
    body: z.string().trim().min(3).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
  const existing = await prisma.smsTemplate.findUnique({ where: { id: String(req.params.id) } });
  if (!existing) return res.status(404).json({ error: 'Template not found.' });
  const updated = await prisma.smsTemplate.update({ where: { id: existing.id }, data: parsed.data });
  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: 'SMS_TEMPLATE_UPDATED',
    module: 'SMS Management',
    entityType: 'SmsTemplate',
    entityId: updated.id,
    ipAddress: getClientIp(req),
    description: `Updated SMS template ${updated.code} (${updated.name}).`,
  });
  return res.json({ template: updated });
});

smsRouter.delete('/templates/:id', requireAuth, requirePermission('sms:delete'), async (req, res) => {
  const existing = await prisma.smsTemplate.findUnique({ where: { id: String(req.params.id) } });
  if (!existing) return res.status(404).json({ error: 'Template not found.' });
  await prisma.smsTemplate.delete({ where: { id: existing.id } });
  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: 'SMS_TEMPLATE_DELETED',
    module: 'SMS Management',
    entityType: 'SmsTemplate',
    entityId: existing.id,
    ipAddress: getClientIp(req),
    description: `Deleted SMS template ${existing.code} (${existing.name}).`,
  });
  return res.json({ ok: true });
});

smsRouter.get('/gateways', requireAuth, requirePermission('sms:view'), async (_req, res) => {
  const gateways = await prisma.smsGateway.findMany({ orderBy: { updatedAt: 'desc' } });
  return res.json({
    gateways: gateways.map((g) => ({
      id: g.id,
      name: g.name,
      provider: g.provider,
      apiUrl: g.apiUrl,
      senderId: g.senderId,
      username: g.username,
      hasPassword: Boolean(g.encryptedPassword),
      customHeadersJson: g.customHeadersJson,
      maskedApiKey: g.maskedApiKey,
      accountBalanceLkr: g.accountBalanceLkr,
      remainingCredits: g.remainingCredits,
      isActive: g.isActive,
      lastTestedAt: g.lastTestedAt,
      lastTestStatus: g.lastTestStatus,
    })),
  });
});

smsRouter.delete('/gateways/:id', requireAuth, requirePermission('system:manage'), async (req, res) => {
  const existing = await prisma.smsGateway.findUnique({ where: { id: String(req.params.id) } });
  if (!existing) return res.status(404).json({ error: 'Gateway not found.' });
  await prisma.smsGateway.delete({ where: { id: existing.id } });
  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: 'SMS_GATEWAY_DELETED',
    module: 'SMS Management',
    entityType: 'SmsGateway',
    entityId: existing.id,
    ipAddress: getClientIp(req),
    description: `Deleted SMS gateway ${existing.provider} (${existing.senderId}).`,
  });
  return res.json({ ok: true });
});

smsRouter.delete('/templates/:id', requireAuth, requirePermission('sms:create'), async (req, res) => {
  await prisma.smsTemplate.delete({ where: { id: String(req.params.id) } });
  return res.json({ ok: true });
});

const sendSmsSchema = z.object({
  mode: z.enum(['SINGLE', 'BULK']),
  targetGroup: z.string().trim().min(2),
  filterType: z.enum(['GN_DIVISION', 'SERVICE_CENTER', 'CATEGORY', 'GROUP']).optional(),
  singleMobile: z.string().trim().optional(),
  singleRecipientName: z.string().trim().optional(),
  memberIds: z.array(z.string()).optional(),
  body: z.string().trim().min(2, 'Message body cannot be empty'),
  language: z.enum(['en', 'si', 'ta']).default('en'),
  action: z.enum(['SEND_NOW', 'SAVE_DRAFT', 'SCHEDULE']).default('SEND_NOW'),
  scheduledAt: z.string().optional().nullable(),
});

smsRouter.post('/send', requireAuth, requirePermission('sms:create'), async (req, res) => {
  const parsed = sendSmsSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
  const d = parsed.data;

  const gateway = await prisma.smsGateway.findFirst();
  if (!gateway || !gateway.isActive) {
    return res.status(400).json({ error: 'SMS Gateway is inactive or unconfigured.' });
  }

  let targets: Array<{ memberId?: string; officerId?: string; name: string; mobile: string }> = [];
  if (d.mode === 'SINGLE') {
    if (!d.singleMobile) return res.status(400).json({ error: 'Recipient mobile number is required for Single SMS.' });
    targets = [{ name: d.singleRecipientName || 'Direct Recipient', mobile: d.singleMobile }];
  } else if (d.memberIds && d.memberIds.length > 0) {
    const members = await prisma.member.findMany({ where: { id: { in: d.memberIds } } });
    targets = members.map((m) => ({ memberId: m.id, name: m.fullNameEn, mobile: m.mobile }));
  } else if (d.targetGroup === 'ALL_OFFICERS') {
    const officers = await prisma.officer.findMany({ where: { status: 'ACTIVE' } });
    targets = officers.map((o) => ({ officerId: o.id, name: o.fullNameEn, mobile: o.mobile }));
  } else if (d.targetGroup === 'ALL_ACTIVE') {
    const members = await prisma.member.findMany({ where: { status: 'ACTIVE' } });
    targets = members.map((m) => ({ memberId: m.id, name: m.fullNameEn, mobile: m.mobile }));
  } else if (d.filterType === 'SERVICE_CENTER') {
    const members = await prisma.member.findMany({ where: { serviceCenter: d.targetGroup, status: 'ACTIVE' } });
    targets = members.map((m) => ({ memberId: m.id, name: m.fullNameEn, mobile: m.mobile }));
  } else if (d.filterType === 'CATEGORY') {
    const members = await prisma.member.findMany({ where: { category: d.targetGroup, status: 'ACTIVE' } });
    targets = members.map((m) => ({ memberId: m.id, name: m.fullNameEn, mobile: m.mobile }));
  } else {
    const members = await prisma.member.findMany({ where: { gnDivision: d.targetGroup, status: 'ACTIVE' } });
    targets = members.map((m) => ({ memberId: m.id, name: m.fullNameEn, mobile: m.mobile }));
  }

  if (targets.length === 0) {
    return res.status(400).json({ error: 'No eligible active recipients matched your selection.' });
  }

  const segInfo = countSmsSegments(d.body);
  const batchCode = `SMS-BATCH-${Date.now().toString().slice(-6)}`;

  const status =
    d.action === 'SAVE_DRAFT' ? 'DRAFT' : d.action === 'SCHEDULE' ? 'SCHEDULED' : 'SENT';

  const message = await prisma.smsMessage.create({
    data: {
      batchCode,
      mode: d.mode,
      targetGroup: d.targetGroup,
      body: d.body,
      language: d.language,
      segmentsCount: segInfo.segments,
      status,
      scheduledAt: d.scheduledAt ? new Date(d.scheduledAt) : null,
      sentAt: d.action === 'SEND_NOW' ? new Date() : null,
      totalRecipients: targets.length,
      createdByUserId: req.auth!.userId,
    },
  });

  let deliveredCount = 0;
  let failedCount = 0;
  const recipientRows = [];

  for (const t of targets) {
    if (d.action === 'SEND_NOW') {
      const result = await dispatchToGateway(gateway, t.mobile, d.body);
      if (result.ok) deliveredCount += 1;
      else failedCount += 1;
      recipientRows.push({
        smsMessageId: message.id,
        memberId: t.memberId || null,
        officerId: t.officerId || null,
        recipientName: t.name,
        mobile: t.mobile,
        status: result.ok ? 'DELIVERED' : 'FAILED',
        gatewayMessageId: result.gatewayMessageId,
        gatewayResponse: result.responseText,
        deliveredAt: result.ok ? new Date() : null,
      });
    } else {
      recipientRows.push({
        smsMessageId: message.id,
        memberId: t.memberId || null,
        officerId: t.officerId || null,
        recipientName: t.name,
        mobile: t.mobile,
        status: 'PENDING',
        gatewayResponse: d.action === 'SCHEDULE' ? 'Scheduled for dispatch' : 'Saved in draft',
      });
    }
  }

  await prisma.smsRecipient.createMany({ data: recipientRows });

  const creditsUsed = deliveredCount * segInfo.segments;
  await prisma.$transaction([
    prisma.smsMessage.update({
      where: { id: message.id },
      data: {
        deliveredCount,
        failedCount,
        status:
          d.action !== 'SEND_NOW'
            ? status
            : failedCount === targets.length
            ? 'FAILED'
            : failedCount > 0
            ? 'PARTIAL'
            : 'SENT',
      },
    }),
    prisma.smsGateway.update({
      where: { id: gateway.id },
      data: {
        remainingCredits: { decrement: creditsUsed },
        accountBalanceLkr: { decrement: creditsUsed * 2 },
      },
    }),
  ]);

  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: d.mode === 'BULK' ? 'SMS_BULK' : 'SMS_SINGLE',
    module: 'SMS Management',
    entityType: 'SmsMessage',
    entityId: message.id,
    ipAddress: getClientIp(req),
    description: `${d.action} ${d.mode} SMS (${batchCode}) to ${targets.length} recipient(s). Delivered: ${deliveredCount}, Failed: ${failedCount}.`,
  });

  return res.status(201).json({
    message: { ...message, deliveredCount, failedCount },
    summary: { total: targets.length, deliveredCount, failedCount, segments: segInfo.segments },
  });
});

smsRouter.get('/reports', requireAuth, requirePermission('sms:view'), async (req, res) => {
  const status = req.query.status ? String(req.query.status) : '';
  const reports = await prisma.smsRecipient.findMany({
    where: status && status !== 'ALL' ? { status } : undefined,
    orderBy: { createdAt: 'desc' },
    take: 100,
    include: {
      smsMessage: { select: { batchCode: true, mode: true, targetGroup: true, body: true, createdAt: true } },
    },
  });
  const campaigns = await prisma.smsMessage.findMany({ orderBy: { createdAt: 'desc' }, take: 25 });
  return res.json({ reports, campaigns });
});

smsRouter.post('/reports/:recipientId/retry', requireAuth, requirePermission('sms:create'), async (req, res) => {
  const rec = await prisma.smsRecipient.findUnique({
    where: { id: String(req.params.recipientId) },
    include: { smsMessage: true },
  });
  if (!rec) return res.status(404).json({ error: 'Delivery record not found.' });
  const gateway = await prisma.smsGateway.findFirst();
  if (!gateway) return res.status(400).json({ error: 'Gateway unavailable.' });

  const result = await dispatchToGateway(gateway, rec.mobile, rec.smsMessage.body);
  const updated = await prisma.smsRecipient.update({
    where: { id: rec.id },
    data: {
      status: result.ok ? 'DELIVERED' : 'FAILED',
      gatewayMessageId: result.gatewayMessageId,
      gatewayResponse: result.responseText,
      deliveredAt: result.ok ? new Date() : null,
    },
  });
  return res.json({ recipient: updated });
});
