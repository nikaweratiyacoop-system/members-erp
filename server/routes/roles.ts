import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { requireAuth, requirePermission, getClientIp } from '../middleware/auth.js';
import { writeAuditLog } from '../lib/audit.js';

export const rolesRouter = Router();

rolesRouter.get('/', requireAuth, requirePermission('system:view'), async (_req, res) => {
  const [roles, allPermissions] = await Promise.all([
    prisma.role.findMany({
      orderBy: { name: 'asc' },
      include: {
        _count: { select: { users: true } },
        permissions: { include: { permission: true } },
      },
    }),
    prisma.permission.findMany({ orderBy: [{ module: 'asc' }, { action: 'asc' }] }),
  ]);

  return res.json({
    roles: roles.map((r) => ({
      id: r.id,
      name: r.name,
      slug: r.slug,
      description: r.description,
      isSystem: r.isSystem,
      userCount: r._count.users,
      permissionCodes: r.permissions.map((rp) => rp.permission.code),
    })),
    permissions: allPermissions,
  });
});

rolesRouter.post('/', requireAuth, requirePermission('system:manage'), async (req, res) => {
  const schema = z.object({
    name: z.string().trim().min(2),
    description: z.string().trim().optional().default(''),
    permissionCodes: z.array(z.string()).default([]),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });

  const slug = parsed.data.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

  const dup = await prisma.role.findFirst({
    where: { OR: [{ name: parsed.data.name }, { slug }] },
  });
  if (dup) return res.status(409).json({ error: 'A role with this name already exists.' });

  // Prevent privilege escalation: non-super-admins cannot grant permissions they don't hold
  if (req.auth!.roleSlug !== 'super-admin') {
    const unauthorized = parsed.data.permissionCodes.filter((c) => !req.auth!.permissions.includes(c));
    if (unauthorized.length > 0) {
      return res.status(403).json({ error: 'Cannot grant permissions you do not possess.', unauthorized });
    }
  }

  const perms = await prisma.permission.findMany({
    where: { code: { in: parsed.data.permissionCodes } },
  });

  const role = await prisma.role.create({
    data: {
      name: parsed.data.name,
      slug,
      description: parsed.data.description,
      isSystem: false,
      permissions: {
        create: perms.map((p) => ({ permissionId: p.id })),
      },
    },
  });

  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: 'ROLE_CREATED',
    module: 'Roles & Permissions',
    entityType: 'Role',
    entityId: role.id,
    ipAddress: getClientIp(req),
    description: `Created custom role "${role.name}" with ${perms.length} permissions.`,
  });

  return res.status(201).json({ role });
});

rolesRouter.post('/:id/duplicate', requireAuth, requirePermission('system:manage'), async (req, res) => {
  const source = await prisma.role.findUnique({
    where: { id: String(req.params.id) },
    include: { permissions: { include: { permission: true } } },
  });
  if (!source) return res.status(404).json({ error: 'Source role not found.' });

  const newName = `${source.name} (Copy ${Date.now().toString().slice(-3)})`;
  const slug = newName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

  const copy = await prisma.role.create({
    data: {
      name: newName,
      slug,
      description: source.description,
      isSystem: false,
      permissions: {
        create: source.permissions.map((rp) => ({ permissionId: rp.permissionId })),
      },
    },
  });

  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: 'ROLE_DUPLICATED',
    module: 'Roles & Permissions',
    entityType: 'Role',
    entityId: copy.id,
    ipAddress: getClientIp(req),
    description: `Duplicated role "${source.name}" into "${copy.name}".`,
  });

  return res.status(201).json({ role: copy });
});

rolesRouter.put('/:id/permissions', requireAuth, requirePermission('system:manage'), async (req, res) => {
  const role = await prisma.role.findUnique({ where: { id: String(req.params.id) } });
  if (!role) return res.status(404).json({ error: 'Role not found.' });

  if (role.slug === 'super-admin' && req.auth!.roleSlug !== 'super-admin') {
    return res.status(403).json({ error: 'Only Super Administrator can modify Super Administrator permissions.' });
  }
  if (role.id === req.auth!.roleId && req.auth!.roleSlug !== 'super-admin') {
    return res.status(403).json({ error: 'Users cannot modify their own active role permissions.' });
  }

  const schema = z.object({ permissionCodes: z.array(z.string()) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'permissionCodes array is required.' });

  const perms = await prisma.permission.findMany({
    where: { code: { in: parsed.data.permissionCodes } },
  });

  await prisma.$transaction([
    prisma.rolePermission.deleteMany({ where: { roleId: role.id } }),
    prisma.rolePermission.createMany({
      data: perms.map((p) => ({ roleId: role.id, permissionId: p.id })),
    }),
  ]);

  await writeAuditLog({
    actorUserId: req.auth!.userId,
    actorName: req.auth!.displayName,
    actorRole: req.auth!.roleName,
    action: 'ROLE_EDIT',
    module: 'Roles & Permissions',
    entityType: 'Role',
    entityId: role.id,
    ipAddress: getClientIp(req),
    description: `Updated permission matrix for role "${role.name}" (${perms.length} active permissions).`,
  });

  return res.json({ ok: true, permissionCodes: perms.map((p) => p.code) });
});
