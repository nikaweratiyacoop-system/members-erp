import { prisma } from './prisma.js';
import { computeAuditHash } from './crypto.js';

export interface AuditInput {
  actorUserId?: string | null;
  actorName: string;
  actorRole: string;
  action: string;
  module: string;
  entityType?: string;
  entityId?: string;
  ipAddress: string;
  description: string;
  metadata?: Record<string, unknown>;
}

let auditMutex: Promise<unknown> = Promise.resolve();
let lastAuditMs = 0;

export function writeAuditLog(input: AuditInput) {
  const run = auditMutex.then(async () => {
    const latest = await prisma.auditLog.findFirst({
      orderBy: { createdAt: 'desc' },
      select: { recordHash: true, createdAt: true },
    });
    const prevHash = latest?.recordHash ?? 'GENESIS_NKW_COOP_2026';
    const minNextMs = Math.max(Date.now(), lastAuditMs + 1, latest ? latest.createdAt.getTime() + 1 : 0);
    lastAuditMs = minNextMs;
    const now = new Date(minNextMs);
    const recordHash = computeAuditHash({
      prevHash,
      actorName: input.actorName,
      action: input.action,
      module: input.module,
      description: input.description,
      createdAtIso: now.toISOString(),
    });

    return prisma.auditLog.create({
      data: {
        actorUserId: input.actorUserId ?? null,
        actorName: input.actorName,
        actorRole: input.actorRole,
        action: input.action,
        module: input.module,
        entityType: input.entityType ?? null,
        entityId: input.entityId ?? null,
        ipAddress: input.ipAddress,
        description: input.description,
        metadataJson: input.metadata ? JSON.stringify(input.metadata) : null,
        prevHash,
        recordHash,
        createdAt: now,
      },
    });
  });
  auditMutex = run.catch(() => {});
  return run;
}
