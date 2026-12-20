import { Router } from 'express';
import crypto from 'node:crypto';
import { prisma } from '../lib/prisma.js';
import { sha256 } from '../lib/crypto.js';
import { requireAuth, getClientIp } from '../middleware/auth.js';

export const devicesRouter = Router();

function generateToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('hex');
}

function isLocalhostIp(ip: string): boolean {
  const clean = ip.replace(/^::ffff:/, '');
  return clean === '127.0.0.1' || clean === '::1' || clean === 'localhost';
}

async function getOrCreateSettings() {
  let settings = await prisma.deviceSetting.findUnique({ where: { id: 'default' } });
  if (!settings) {
    settings = await prisma.deviceSetting.create({ data: { id: 'default' } });
  }
  return settings;
}

export async function logComputerActivity(params: {
  computerId?: string | null;
  computerCode?: string | null;
  userId?: string | null;
  username?: string | null;
  adminId?: string | null;
  eventType: string;
  description: string;
  sourceIp?: string | null;
}) {
  const eventId = `EVT-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
  return prisma.computerActivityLog.create({
    data: {
      eventId,
      computerId: params.computerId ?? null,
      computerCode: params.computerCode ?? null,
      userId: params.userId ?? null,
      username: params.username ?? null,
      adminId: params.adminId ?? null,
      eventType: params.eventType,
      description: params.description,
      sourceIp: params.sourceIp ?? null,
    },
  });
}

function requireSuperAdmin(req: any, res: any, next: any) {
  if (!req.auth) return res.status(401).json({ error: 'Authentication required.' });
  const isSuper =
    req.auth.roleSlug === 'super_admin' ||
    req.auth.permissions.includes('system:manage') ||
    req.auth.permissions.includes('*');
  if (!isSuper) {
    return res.status(403).json({ error: 'Super Admin access required for Computer Management.' });
  }
  return next();
}

// ============================================================================
// PUBLIC / DEVICE GATE ENDPOINTS
// ============================================================================

devicesRouter.get('/status', async (req, res) => {
  const ip = getClientIp(req);
  const settings = await getOrCreateSettings();

  // Main Server PC (localhost) is always authorized and never consumes a client slot
  if (isLocalhostIp(ip) || !settings.enforceDeviceAuthOnLan) {
    return res.json({
      authorized: true,
      isMainServer: isLocalhostIp(ip),
      computerId: isLocalhostIp(ip) ? 'MAIN-SERVER' : 'LAN-OPEN',
      computerName: isLocalhostIp(ip) ? 'Main Server PC' : 'LAN Client',
      status: 'ACTIVE',
      heartbeatIntervalSeconds: settings.heartbeatIntervalSeconds,
    });
  }

  const rawToken = req.cookies?.nkw_device as string | undefined;
  if (!rawToken) {
    const reqId = req.cookies?.nkw_device_req as string | undefined;
    let pendingRequest = null;
    if (reqId) {
      pendingRequest = await prisma.deviceRegistrationRequest.findUnique({
        where: { requestId: reqId },
        select: { requestId: true, requestedName: true, status: true, createdAt: true },
      });
    }
    return res.json({
      authorized: false,
      reason: 'NOT_REGISTERED',
      message: 'Computer Not Registered',
      pendingRequest,
    });
  }

  const cred = await prisma.deviceCredential.findUnique({
    where: { credentialHash: sha256(rawToken) },
    include: { computer: true },
  });

  if (!cred || !cred.isActive || cred.revokedAt) {
    return res.json({
      authorized: false,
      reason: 'REVOKED',
      message: 'This computer is not authorized to access the system.',
    });
  }

  if (cred.computer.status === 'BLOCKED') {
    return res.json({
      authorized: false,
      reason: 'BLOCKED',
      message: 'Access to this computer has been blocked by the administrator.',
      computerId: cred.computer.computerId,
      computerName: cred.computer.computerName,
    });
  }

  if (cred.computer.status !== 'ACTIVE') {
    return res.json({
      authorized: false,
      reason: cred.computer.status,
      message: 'This computer is not authorized to access the system.',
      computerId: cred.computer.computerId,
      computerName: cred.computer.computerName,
    });
  }

  await prisma.registeredComputer.update({
    where: { id: cred.computer.id },
    data: { lastConnectedAt: new Date(), lanIpAddress: ip },
  });

  return res.json({
    authorized: true,
    isMainServer: cred.computer.isMainServer,
    computerId: cred.computer.computerId,
    computerName: cred.computer.computerName,
    status: cred.computer.status,
    heartbeatIntervalSeconds: settings.heartbeatIntervalSeconds,
  });
});

devicesRouter.post('/request', async (req, res) => {
  const settings = await getOrCreateSettings();
  if (!settings.enableDeviceRegistration) {
    return res.status(403).json({ error: 'Device registration is currently disabled by the administrator.' });
  }

  const ip = getClientIp(req);
  const requestedName = String(req.body?.requestedName || '').trim() || `LAN-PC-${ip.split('.').pop() || 'NEW'}`;
  const notes = String(req.body?.notes || '').trim() || null;

  const count = await prisma.deviceRegistrationRequest.count();
  const requestId = `REQ-${new Date().getFullYear()}-${String(count + 1).padStart(4, '0')}`;
  const claimToken = generateToken(24);
  const expiresAt = new Date(Date.now() + settings.requestExpirationHours * 60 * 60 * 1000);

  const created = await prisma.deviceRegistrationRequest.create({
    data: {
      requestId,
      requestedName,
      detectedIp: ip,
      userAgent: req.headers['user-agent'] || null,
      notes,
      status: 'PENDING',
      claimTokenHash: sha256(claimToken),
      expiresAt,
    },
  });

  await logComputerActivity({
    computerCode: requestId,
    eventType: 'DEVICE_REQUEST_CREATED',
    description: `New device registration request from "${requestedName}" (${ip})`,
    sourceIp: ip,
  });

  res.cookie('nkw_device_req', requestId, {
    httpOnly: true,
    sameSite: 'lax',
    maxAge: settings.requestExpirationHours * 60 * 60 * 1000,
  });

  return res.status(201).json({
    requestId: created.requestId,
    requestedName: created.requestedName,
    status: created.status,
    claimToken,
  });
});

devicesRouter.all('/request/:requestId/claim', async (req, res) => {
  const requestId = String(req.params.requestId || '').trim();
  const reqRecord = await prisma.deviceRegistrationRequest.findUnique({ where: { requestId } });
  if (!reqRecord) return res.status(404).json({ error: 'Registration request not found.' });

  if (reqRecord.status !== 'APPROVED' || !reqRecord.assignedComputerId) {
    return res.json({ status: reqRecord.status, rejectionReason: reqRecord.rejectionReason });
  }

  const computer = await prisma.registeredComputer.findUnique({
    where: { computerId: reqRecord.assignedComputerId },
  });
  if (!computer || computer.status !== 'ACTIVE') {
    return res.json({ status: computer?.status || 'INACTIVE' });
  }

  // Issue cryptographic device credential bound to this computer
  const rawToken = generateToken(32);
  await prisma.deviceCredential.create({
    data: {
      computerId: computer.id,
      credentialHash: sha256(rawToken),
      issuedByUserId: reqRecord.reviewedByUserId,
      isActive: true,
    },
  });

  res.cookie('nkw_device', rawToken, {
    httpOnly: true,
    sameSite: 'lax',
    maxAge: 365 * 24 * 60 * 60 * 1000,
  });
  res.clearCookie('nkw_device_req');

  return res.json({
    status: 'APPROVED',
    authorized: true,
    computerId: computer.computerId,
    computerName: computer.computerName,
  });
});

devicesRouter.post('/heartbeat', async (req, res) => {
  const ip = getClientIp(req);
  const rawToken = req.cookies?.nkw_device as string | undefined;
  if (!rawToken) {
    if (isLocalhostIp(ip)) return res.json({ ok: true, isMainServer: true });
    return res.status(401).json({ error: 'Device credential missing.' });
  }

  const cred = await prisma.deviceCredential.findUnique({
    where: { credentialHash: sha256(rawToken) },
    include: { computer: true },
  });

  if (!cred || !cred.isActive || cred.computer.status !== 'ACTIVE') {
    return res.status(403).json({ error: 'Device is not active or has been revoked.' });
  }

  const now = new Date();
  await prisma.$transaction([
    prisma.registeredComputer.update({
      where: { id: cred.computer.id },
      data: { lastHeartbeatAt: now, lastConnectedAt: now, lanIpAddress: ip },
    }),
    prisma.deviceHeartbeat.create({
      data: {
        computerId: cred.computer.id,
        ipAddress: ip,
        status: 'ONLINE',
      },
    }),
  ]);

  return res.json({ ok: true, computerId: cred.computer.computerId, timestamp: now.toISOString() });
});

// ============================================================================
// SUPER ADMIN COMPUTER MANAGEMENT ENDPOINTS
// ============================================================================

devicesRouter.get('/summary', requireAuth, requireSuperAdmin, async (_req, res) => {
  const settings = await getOrCreateSettings();
  const cutoff = new Date(Date.now() - settings.offlineTimeoutSeconds * 1000);

  const [computers, pendingRequests] = await Promise.all([
    prisma.registeredComputer.findMany(),
    prisma.deviceRegistrationRequest.count({ where: { status: 'PENDING' } }),
  ]);

  const clientComputers = computers.filter((c) => !c.isMainServer);
  const active = clientComputers.filter((c) => c.status === 'ACTIVE').length;
  const blocked = clientComputers.filter((c) => c.status === 'BLOCKED').length;
  const inactive = clientComputers.filter((c) => c.status === 'INACTIVE' || c.status === 'REVOKED').length;
  const offline = clientComputers.filter(
    (c) => c.status === 'ACTIVE' && (!c.lastHeartbeatAt || c.lastHeartbeatAt < cutoff)
  ).length;

  return res.json({
    totalRegistered: clientComputers.length,
    active,
    offline,
    blocked,
    inactive,
    pendingRequests,
    maxClientComputers: settings.maxClientComputers,
    usedClientSlots: clientComputers.length,
    availableSlots: Math.max(0, settings.maxClientComputers - clientComputers.length),
  });
});

devicesRouter.get('/computers', requireAuth, requireSuperAdmin, async (req, res) => {
  const settings = await getOrCreateSettings();
  const cutoff = new Date(Date.now() - settings.offlineTimeoutSeconds * 1000);
  const search = String(req.query.search || '').trim().toLowerCase();
  const status = String(req.query.status || '').trim().toUpperCase();

  const all = await prisma.registeredComputer.findMany({
    orderBy: [{ isMainServer: 'desc' }, { registeredAt: 'asc' }],
  });

  const filtered = all.filter((c) => {
    if (status && status !== 'ALL' && c.status !== status) return false;
    if (search) {
      const hay = `${c.computerId} ${c.computerName} ${c.assignedOfficerName || ''} ${c.department || ''} ${c.lanIpAddress || ''}`.toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });

  const enriched = filtered.map((c) => ({
    ...c,
    isOnline: c.isMainServer || (c.status === 'ACTIVE' && Boolean(c.lastHeartbeatAt && c.lastHeartbeatAt >= cutoff)),
  }));

  return res.json({ computers: enriched, maxClientComputers: settings.maxClientComputers });
});

devicesRouter.post('/computers', requireAuth, requireSuperAdmin, async (req, res) => {
  const settings = await getOrCreateSettings();
  const isMainServer = Boolean(req.body?.isMainServer);

  if (!isMainServer) {
    const clientCount = await prisma.registeredComputer.count({ where: { isMainServer: false } });
    if (clientCount >= settings.maxClientComputers) {
      return res.status(409).json({ error: 'Maximum registered computer limit reached.' });
    }
  }

  const computerName = String(req.body?.computerName || '').trim();
  if (!computerName) {
    return res.status(400).json({ error: 'Computer Name is required.' });
  }

  let computerId = String(req.body?.computerId || '').trim().toUpperCase();
  if (!computerId) {
    const total = await prisma.registeredComputer.count({ where: { isMainServer: false } });
    computerId = `OFFICE-PC-${String(total + 1).padStart(3, '0')}`;
  }

  const existing = await prisma.registeredComputer.findUnique({ where: { computerId } });
  if (existing) {
    return res.status(409).json({ error: `Computer ID ${computerId} already exists.` });
  }

  const created = await prisma.registeredComputer.create({
    data: {
      computerId,
      computerName,
      assignedOfficerId: req.body?.assignedOfficerId || null,
      assignedOfficerName: req.body?.assignedOfficerName || null,
      department: req.body?.department || null,
      lanIpAddress: req.body?.lanIpAddress || null,
      macAddress: req.body?.macAddress || null,
      description: req.body?.description || null,
      computerType: req.body?.computerType || 'CLIENT',
      status: req.body?.status || 'ACTIVE',
      isMainServer,
      notes: req.body?.notes || null,
      registeredByUserId: req.auth!.userId,
    },
  });

  await logComputerActivity({
    computerId: created.id,
    computerCode: created.computerId,
    adminId: req.auth!.userId,
    username: req.auth!.username,
    eventType: 'COMPUTER_REGISTERED',
    description: `Registered computer ${created.computerId} (${created.computerName})`,
    sourceIp: getClientIp(req),
  });

  return res.status(201).json({ computer: created });
});

devicesRouter.patch('/computers/:id', requireAuth, requireSuperAdmin, async (req, res) => {
  const id = String(req.params.id);
  const existing = await prisma.registeredComputer.findUnique({ where: { id } });
  if (!existing) return res.status(404).json({ error: 'Computer not found.' });

  const updated = await prisma.registeredComputer.update({
    where: { id },
    data: {
      computerName: req.body?.computerName ?? existing.computerName,
      assignedOfficerId: req.body?.assignedOfficerId !== undefined ? req.body.assignedOfficerId : existing.assignedOfficerId,
      assignedOfficerName: req.body?.assignedOfficerName !== undefined ? req.body.assignedOfficerName : existing.assignedOfficerName,
      department: req.body?.department !== undefined ? req.body.department : existing.department,
      lanIpAddress: req.body?.lanIpAddress !== undefined ? req.body.lanIpAddress : existing.lanIpAddress,
      macAddress: req.body?.macAddress !== undefined ? req.body.macAddress : existing.macAddress,
      description: req.body?.description !== undefined ? req.body.description : existing.description,
      computerType: req.body?.computerType ?? existing.computerType,
      notes: req.body?.notes !== undefined ? req.body.notes : existing.notes,
    },
  });

  await logComputerActivity({
    computerId: updated.id,
    computerCode: updated.computerId,
    adminId: req.auth!.userId,
    username: req.auth!.username,
    eventType: 'COMPUTER_UPDATED',
    description: `Updated computer ${updated.computerId}`,
    sourceIp: getClientIp(req),
  });

  return res.json({ computer: updated });
});

devicesRouter.post('/computers/:id/status', requireAuth, requireSuperAdmin, async (req, res) => {
  const id = String(req.params.id);
  const status = String(req.body?.status || '').trim().toUpperCase();
  const allowed = ['ACTIVE', 'INACTIVE', 'BLOCKED', 'REVOKED'];
  if (!allowed.includes(status)) {
    return res.status(400).json({ error: 'Invalid status.' });
  }

  const existing = await prisma.registeredComputer.findUnique({ where: { id } });
  if (!existing) return res.status(404).json({ error: 'Computer not found.' });

  const updated = await prisma.registeredComputer.update({
    where: { id },
    data: { status },
  });

  if (status === 'BLOCKED' || status === 'REVOKED' || status === 'INACTIVE') {
    await prisma.deviceSession.updateMany({
      where: { computerId: id, status: 'ACTIVE' },
      data: { status: 'TERMINATED', endedAt: new Date() },
    });
  }

  if (status === 'REVOKED') {
    await prisma.deviceCredential.updateMany({
      where: { computerId: id, isActive: true },
      data: { isActive: false, revokedAt: new Date(), revokedByUserId: req.auth!.userId },
    });
  }

  await logComputerActivity({
    computerId: updated.id,
    computerCode: updated.computerId,
    adminId: req.auth!.userId,
    username: req.auth!.username,
    eventType: `COMPUTER_${status}`,
    description: `Changed status of ${updated.computerId} to ${status}`,
    sourceIp: getClientIp(req),
  });

  return res.json({ computer: updated });
});

devicesRouter.delete('/computers/:id', requireAuth, requireSuperAdmin, async (req, res) => {
  const id = String(req.params.id);
  const existing = await prisma.registeredComputer.findUnique({ where: { id } });
  if (!existing) return res.status(404).json({ error: 'Computer not found.' });

  await logComputerActivity({
    computerCode: existing.computerId,
    adminId: req.auth!.userId,
    username: req.auth!.username,
    eventType: 'COMPUTER_REMOVED',
    description: `Removed computer registration ${existing.computerId} (${existing.computerName})`,
    sourceIp: getClientIp(req),
  });

  await prisma.registeredComputer.delete({ where: { id } });
  return res.json({ ok: true });
});

// ============================================================================
// DEVICE REGISTRATION REQUESTS
// ============================================================================

devicesRouter.get('/requests', requireAuth, requireSuperAdmin, async (_req, res) => {
  const requests = await prisma.deviceRegistrationRequest.findMany({
    orderBy: { createdAt: 'desc' },
    take: 100,
  });
  return res.json({ requests });
});

devicesRouter.post('/requests/:id/approve', requireAuth, requireSuperAdmin, async (req, res) => {
  const id = String(req.params.id);
  const settings = await getOrCreateSettings();
  const reqRecord = await prisma.deviceRegistrationRequest.findUnique({ where: { id } });
  if (!reqRecord) return res.status(404).json({ error: 'Request not found.' });
  if (reqRecord.status !== 'PENDING') {
    return res.status(400).json({ error: 'Request is already processed.' });
  }

  const clientCount = await prisma.registeredComputer.count({ where: { isMainServer: false } });
  if (clientCount >= settings.maxClientComputers) {
    return res.status(409).json({ error: 'Maximum registered computer limit reached.' });
  }

  const computerName = String(req.body?.computerName || reqRecord.requestedName).trim();
  const computerId =
    String(req.body?.computerId || '').trim().toUpperCase() ||
    `OFFICE-PC-${String(clientCount + 1).padStart(3, '0')}`;

  const computer = await prisma.registeredComputer.create({
    data: {
      computerId,
      computerName,
      assignedOfficerId: req.body?.assignedOfficerId || null,
      assignedOfficerName: req.body?.assignedOfficerName || null,
      department: req.body?.department || null,
      lanIpAddress: reqRecord.detectedIp,
      computerType: 'CLIENT',
      status: 'ACTIVE',
      isMainServer: false,
      registeredByUserId: req.auth!.userId,
    },
  });

  const updatedReq = await prisma.deviceRegistrationRequest.update({
    where: { id },
    data: {
      status: 'APPROVED',
      assignedComputerId: computer.computerId,
      assignedOfficerId: computer.assignedOfficerId,
      assignedOfficerName: computer.assignedOfficerName,
      assignedDepartment: computer.department,
      reviewedByUserId: req.auth!.userId,
      reviewedAt: new Date(),
    },
  });

  await logComputerActivity({
    computerId: computer.id,
    computerCode: computer.computerId,
    adminId: req.auth!.userId,
    username: req.auth!.username,
    eventType: 'COMPUTER_APPROVED',
    description: `Approved request ${reqRecord.requestId} as ${computer.computerId} (${computer.computerName})`,
    sourceIp: getClientIp(req),
  });

  return res.json({ request: updatedReq, computer });
});

devicesRouter.post('/requests/:id/reject', requireAuth, requireSuperAdmin, async (req, res) => {
  const id = String(req.params.id);
  const reqRecord = await prisma.deviceRegistrationRequest.findUnique({ where: { id } });
  if (!reqRecord) return res.status(404).json({ error: 'Request not found.' });

  const updated = await prisma.deviceRegistrationRequest.update({
    where: { id },
    data: {
      status: 'REJECTED',
      rejectionReason: String(req.body?.reason || 'Rejected by administrator').trim(),
      reviewedByUserId: req.auth!.userId,
      reviewedAt: new Date(),
    },
  });

  await logComputerActivity({
    computerCode: reqRecord.requestId,
    adminId: req.auth!.userId,
    username: req.auth!.username,
    eventType: 'COMPUTER_REJECTED',
    description: `Rejected device request ${reqRecord.requestId}`,
    sourceIp: getClientIp(req),
  });

  return res.json({ request: updated });
});

// ============================================================================
// SESSIONS, LOGS & SETTINGS
// ============================================================================

devicesRouter.get('/sessions', requireAuth, requireSuperAdmin, async (_req, res) => {
  const sessions = await prisma.deviceSession.findMany({
    include: { computer: { select: { computerId: true, computerName: true, status: true } } },
    orderBy: { loginAt: 'desc' },
    take: 100,
  });
  return res.json({ sessions });
});

devicesRouter.post('/sessions/:id/terminate', requireAuth, requireSuperAdmin, async (req, res) => {
  const id = String(req.params.id);
  const session = await prisma.deviceSession.findUnique({ where: { id } });
  if (!session) return res.status(404).json({ error: 'Session not found.' });

  const updated = await prisma.deviceSession.update({
    where: { id },
    data: { status: 'TERMINATED', endedAt: new Date() },
  });

  await logComputerActivity({
    computerId: session.computerId,
    userId: session.userId,
    username: session.username,
    adminId: req.auth!.userId,
    eventType: 'SESSION_TERMINATED',
    description: `Force-terminated session for ${session.username}`,
    sourceIp: getClientIp(req),
  });

  return res.json({ session: updated });
});

devicesRouter.get('/logs', requireAuth, requireSuperAdmin, async (req, res) => {
  const eventType = String(req.query.eventType || '').trim();
  const computerCode = String(req.query.computerCode || '').trim();
  const logs = await prisma.computerActivityLog.findMany({
    where: {
      ...(eventType ? { eventType } : {}),
      ...(computerCode ? { computerCode: { contains: computerCode } } : {}),
    },
    orderBy: { createdAt: 'desc' },
    take: 200,
  });
  return res.json({ logs });
});

devicesRouter.get('/settings', requireAuth, requireSuperAdmin, async (_req, res) => {
  const settings = await getOrCreateSettings();
  return res.json({ settings });
});

devicesRouter.put('/settings', requireAuth, requireSuperAdmin, async (req, res) => {
  const maxClientComputers = Math.max(1, Math.min(100, Number(req.body?.maxClientComputers ?? 4)));
  const heartbeatIntervalSeconds = Math.max(10, Math.min(300, Number(req.body?.heartbeatIntervalSeconds ?? 30)));
  const offlineTimeoutSeconds = Math.max(30, Math.min(3600, Number(req.body?.offlineTimeoutSeconds ?? 120)));
  const sessionTimeoutMinutes = Math.max(15, Math.min(10080, Number(req.body?.sessionTimeoutMinutes ?? 720)));
  const requestExpirationHours = Math.max(1, Math.min(168, Number(req.body?.requestExpirationHours ?? 24)));

  const settings = await prisma.deviceSetting.upsert({
    where: { id: 'default' },
    create: {
      id: 'default',
      maxClientComputers,
      enableDeviceRegistration: req.body?.enableDeviceRegistration ?? true,
      requireAdminApproval: req.body?.requireAdminApproval ?? true,
      heartbeatIntervalSeconds,
      offlineTimeoutSeconds,
      sessionTimeoutMinutes,
      allowDeviceReauthorization: req.body?.allowDeviceReauthorization ?? true,
      autoRevokeSessionOnBlock: req.body?.autoRevokeSessionOnBlock ?? true,
      requestExpirationHours,
      enforceDeviceAuthOnLan: req.body?.enforceDeviceAuthOnLan ?? true,
      updatedByUserId: req.auth!.userId,
    },
    update: {
      maxClientComputers,
      enableDeviceRegistration: req.body?.enableDeviceRegistration,
      requireAdminApproval: req.body?.requireAdminApproval,
      heartbeatIntervalSeconds,
      offlineTimeoutSeconds,
      sessionTimeoutMinutes,
      allowDeviceReauthorization: req.body?.allowDeviceReauthorization,
      autoRevokeSessionOnBlock: req.body?.autoRevokeSessionOnBlock,
      requestExpirationHours,
      enforceDeviceAuthOnLan: req.body?.enforceDeviceAuthOnLan,
      updatedByUserId: req.auth!.userId,
    },
  });

  await logComputerActivity({
    adminId: req.auth!.userId,
    username: req.auth!.username,
    eventType: 'DEVICE_SETTINGS_UPDATED',
    description: `Updated device settings (maxClientComputers=${maxClientComputers}, heartbeat=${heartbeatIntervalSeconds}s)`,
    sourceIp: getClientIp(req),
  });

  return res.json({ settings });
});
