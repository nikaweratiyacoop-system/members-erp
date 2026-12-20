import type { Request, Response, NextFunction } from 'express';
import { SignJWT, jwtVerify } from 'jose';
import { prisma } from '../lib/prisma.js';
import { sha256 } from '../lib/crypto.js';

export interface AuthContext {
  userId: string;
  sessionId: string;
  username: string;
  displayName: string;
  email: string | null;
  roleId: string;
  roleName: string;
  roleSlug: string;
  officerId: string | null;
  officerCode: string | null;
  designation: string | null;
  permissions: string[];
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

function getJwtSecret(): Uint8Array {
  const secret = process.env.JWT_SECRET || 'nkw-coop-erp-dev-jwt-secret-change-in-prod-2026-x9k4m8';
  return new TextEncoder().encode(secret);
}

export function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length > 0) {
    return fwd.split(',')[0].trim();
  }
  return req.ip || req.socket.remoteAddress || '127.0.0.1';
}

export async function signSessionToken(payload: { userId: string; sessionId: string }): Promise<string> {
  return new SignJWT(payload)
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('12h')
    .sign(getJwtSecret());
}

export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  try {
    const cookieToken = req.cookies?.nkw_session as string | undefined;
    const authHeader = req.headers.authorization;
    const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : undefined;
    const token = cookieToken || bearerToken;

    if (!token) {
      return res.status(401).json({ error: 'Authentication required.' });
    }

    const { payload } = await jwtVerify(token, getJwtSecret());
    const userId = payload.userId as string | undefined;
    const sessionId = payload.sessionId as string | undefined;
    if (!userId || !sessionId) {
      res.clearCookie('nkw_session');
      return res.status(401).json({ error: 'Invalid session token.' });
    }

    const tokenHash = sha256(token);
    const session = await prisma.session.findUnique({
      where: { id: sessionId },
      include: {
        user: {
          include: {
            officer: true,
            role: {
              include: {
                permissions: {
                  include: { permission: true },
                },
              },
            },
          },
        },
      },
    });

    if (
      !session ||
      session.userId !== userId ||
      session.tokenHash !== tokenHash ||
      session.revokedAt !== null ||
      session.expiresAt < new Date()
    ) {
      res.clearCookie('nkw_session');
      return res.status(401).json({ error: 'Session expired or revoked. Please sign in again.' });
    }

    if (!session.user.isActive) {
      return res.status(403).json({ error: 'Account is deactivated. Contact the Cooperative Administrator.' });
    }

    req.auth = {
      userId: session.user.id,
      sessionId: session.id,
      username: session.user.username,
      displayName: session.user.displayName,
      email: session.user.email,
      roleId: session.user.role.id,
      roleName: session.user.role.name,
      roleSlug: session.user.role.slug,
      officerId: session.user.officerId,
      officerCode: session.user.officer?.officerCode ?? null,
      designation: session.user.officer?.designation ?? null,
      permissions: session.user.role.permissions.map((rp) => rp.permission.code),
    };

    next();
  } catch {
    res.clearCookie('nkw_session');
    return res.status(401).json({ error: 'Invalid or expired authentication token.' });
  }
}

export function requirePermission(...requiredCodes: string[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.auth) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    const hasAll = requiredCodes.every((code) => req.auth!.permissions.includes(code));
    if (!hasAll) {
      return res.status(403).json({
        error: 'Insufficient permissions for this operation.',
        required: requiredCodes,
        role: req.auth.roleName,
      });
    }
    next();
  };
}
