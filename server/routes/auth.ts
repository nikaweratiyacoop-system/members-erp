import { Router } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { sha256 } from '../lib/crypto.js';
import { getClientIp, requireAuth, signSessionToken } from '../middleware/auth.js';
import { writeAuditLog } from '../lib/audit.js';

export const authRouter = Router();

const loginSchema = z.object({
  username: z.string().trim().min(2, 'Officer ID or username is required'),
  password: z.string().min(4, 'Password is required'),
  rememberWorkstation: z.boolean().optional(),
});

authRouter.post('/login', async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid credentials payload' });
  }

  const { username, password, rememberWorkstation } = parsed.data;
  const ip = getClientIp(req);

  const user = await prisma.user.findFirst({
    where: {
      OR: [
        { username: username.toUpperCase() },
        { username },
        { email: username.toLowerCase() },
      ],
    },
    include: {
      officer: true,
      role: {
        include: {
          permissions: { include: { permission: true } },
        },
      },
    },
  });

  if (!user) {
    await writeAuditLog({
      actorName: username,
      actorRole: 'Anonymous',
      action: 'LOGIN_FAILED',
      module: 'Authentication',
      ipAddress: ip,
      description: `Failed login attempt for unknown identifier "${username}".`,
    });
    return res.status(401).json({ error: 'Invalid Officer ID / username or password.' });
  }

  if (user.lockedUntil && user.lockedUntil > new Date()) {
    return res.status(423).json({
      error: 'Account temporarily locked due to repeated failed attempts. Try again shortly.',
    });
  }

  if (!user.isActive) {
    await writeAuditLog({
      actorUserId: user.id,
      actorName: user.displayName,
      actorRole: user.role.name,
      action: 'LOGIN_BLOCKED',
      module: 'Authentication',
      ipAddress: ip,
      description: `Blocked login for deactivated account ${user.username}.`,
    });
    return res.status(403).json({ error: 'Account is deactivated. Please contact your Super Administrator.' });
  }

  const valid = await bcrypt.compare(password, user.passwordHash);
  if (!valid) {
    const attempts = user.failedLoginAttempts + 1;
    await prisma.user.update({
      where: { id: user.id },
      data: {
        failedLoginAttempts: attempts,
        lockedUntil: attempts >= 5 ? new Date(Date.now() + 15 * 60 * 1000) : null,
      },
    });
    await writeAuditLog({
      actorUserId: user.id,
      actorName: user.displayName,
      actorRole: user.role.name,
      action: 'LOGIN_FAILED',
      module: 'Authentication',
      ipAddress: ip,
      description: `Invalid password attempt (${attempts}/5) for ${user.username}.`,
    });
    return res.status(401).json({ error: 'Invalid Officer ID / username or password.' });
  }

  const sessionId = crypto.randomUUID();
  const token = await signSessionToken({ userId: user.id, sessionId });
  const expiresAt = new Date(Date.now() + (rememberWorkstation ? 7 * 24 : 12) * 60 * 60 * 1000);

  await prisma.$transaction([
    prisma.session.create({
      data: {
        id: sessionId,
        userId: user.id,
        tokenHash: sha256(token),
        ipAddress: ip,
        userAgent: req.headers['user-agent'] || 'Unknown',
        workstation: rememberWorkstation ? 'Workstation 01 (LAN)' : 'Standard Session',
        expiresAt,
      },
    }),
    prisma.user.update({
      where: { id: user.id },
      data: {
        failedLoginAttempts: 0,
        lockedUntil: null,
        lastLoginAt: new Date(),
      },
    }),
  ]);

  await writeAuditLog({
    actorUserId: user.id,
    actorName: user.displayName,
    actorRole: user.role.name,
    action: 'LOGIN',
    module: 'Authentication',
    ipAddress: ip,
    description: `Successful ERP sign-in by ${user.displayName} (${user.username}).`,
  });

  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  res.cookie('nkw_session', token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isHttps,
    expires: expiresAt,
    path: '/',
  });

  return res.json({
    user: {
      id: user.id,
      username: user.username,
      displayName: user.displayName,
      email: user.email,
      roleId: user.role.id,
      roleName: user.role.name,
      roleSlug: user.role.slug,
      officerId: user.officerId,
      officerCode: user.officer?.officerCode ?? null,
      designation: user.officer?.designation ?? null,
      photoPath: user.officer?.photoPath ?? null,
      permissions: user.role.permissions.map((rp) => rp.permission.code),
    },
  });
});

authRouter.get('/session', async (req, res) => {
  try {
    const cookieToken = req.cookies?.nkw_session as string | undefined;
    if (!cookieToken) return res.json({ user: null });
    const session = await prisma.session.findUnique({
      where: { tokenHash: sha256(cookieToken) },
      include: {
        user: {
          include: {
            officer: true,
            role: { include: { permissions: { include: { permission: true } } } },
          },
        },
      },
    });
    if (!session || session.revokedAt !== null || session.expiresAt < new Date() || !session.user.isActive) {
      res.clearCookie('nkw_session', { path: '/' });
      return res.json({ user: null });
    }
    return res.json({
      user: {
        id: session.user.id,
        username: session.user.username,
        displayName: session.user.displayName,
        email: session.user.email,
        roleId: session.user.role.id,
        roleName: session.user.role.name,
        roleSlug: session.user.role.slug,
        officerId: session.user.officerId,
        officerCode: session.user.officer?.officerCode ?? null,
        designation: session.user.officer?.designation ?? null,
        photoPath: session.user.officer?.photoPath ?? null,
        permissions: session.user.role.permissions.map((rp) => rp.permission.code),
      },
    });
  } catch {
    res.clearCookie('nkw_session', { path: '/' });
    return res.json({ user: null });
  }
});

authRouter.get('/me', requireAuth, async (req, res) => {
  const user = await prisma.user.findUnique({
    where: { id: req.auth!.userId },
    include: { officer: true },
  });
  return res.json({
    user: {
      ...req.auth,
      photoPath: user?.officer?.photoPath ?? null,
    },
  });
});

authRouter.post('/logout', requireAuth, async (req, res) => {
  await prisma.session.update({
    where: { id: req.auth!.sessionId },
    data: { revokedAt: new Date() },
  });
  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: 'LOGOUT',
    module: 'Authentication',
    ipAddress: getClientIp(req),
    description: `Signed out from ERP session (${req.auth!.username}).`,
  });
  res.clearCookie('nkw_session', { path: '/' });
  return res.json({ ok: true });
});

authRouter.get('/sessions', requireAuth, async (req, res) => {
  const sessions = await prisma.session.findMany({
    where: { userId: req.auth!.userId, revokedAt: null, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      ipAddress: true,
      userAgent: true,
      workstation: true,
      createdAt: true,
      expiresAt: true,
    },
  });
  return res.json({ sessions, currentSessionId: req.auth!.sessionId });
});

authRouter.delete('/sessions/:id', requireAuth, async (req, res) => {
  const sess = await prisma.session.findFirst({
    where: { id: String(req.params.id), userId: req.auth!.userId },
  });
  if (!sess) return res.status(404).json({ error: 'Session not found.' });
  await prisma.session.update({ where: { id: sess.id }, data: { revokedAt: new Date() } });
  return res.json({ ok: true });
});

const resetReqSchema = z.object({
  usernameOrEmail: z.string().trim().min(2),
});

authRouter.post('/request-password-reset', async (req, res) => {
  const parsed = resetReqSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Officer ID or email is required.' });
  const q = parsed.data.usernameOrEmail;
  const user = await prisma.user.findFirst({
    where: {
      OR: [{ username: q.toUpperCase() }, { username: q }, { email: q.toLowerCase() }],
    },
    include: { role: true },
  });
  if (user) {
    const resetToken = crypto.randomBytes(24).toString('hex');
    await prisma.user.update({
      where: { id: user.id },
      data: {
        passwordResetToken: sha256(resetToken),
        passwordResetExpiresAt: new Date(Date.now() + 30 * 60 * 1000),
      },
    });
    await writeAuditLog({
      actorUserId: user.id,
      actorName: user.displayName,
      actorRole: user.role.name,
      action: 'PASSWORD_RESET_REQUEST',
      module: 'Authentication',
      ipAddress: getClientIp(req),
      description: `Password reset token generated for ${user.username}.`,
    });
    // In local LAN mode without SMTP, return masked notification confirmation;
    // Administrators can also reset directly via Officers/Users management.
  }
  return res.json({
    ok: true,
    message: 'If an active officer account matches that ID/email, a reset request has been logged for Administrator/SMS verification.',
  });
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(4),
  newPassword: z.string().min(8, 'New password must be at least 8 characters'),
});

authRouter.post('/change-password', requireAuth, async (req, res) => {
  const parsed = changePasswordSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
  const user = await prisma.user.findUnique({ where: { id: req.auth!.userId } });
  if (!user) return res.status(404).json({ error: 'User not found.' });

  const ok = await bcrypt.compare(parsed.data.currentPassword, user.passwordHash);
  if (!ok) return res.status(400).json({ error: 'Current password is incorrect.' });

  const newHash = await bcrypt.hash(parsed.data.newPassword, 10);
  await prisma.user.update({
    where: { id: user.id },
    data: { passwordHash: newHash, mustChangePassword: false },
  });
  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: 'PASSWORD_CHANGE',
    module: 'Authentication',
    ipAddress: getClientIp(req),
    description: `Password changed by ${req.auth!.username}.`,
  });
  return res.json({ ok: true });
});
