import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { requireAuth } from '../middleware/auth.js';

export const notificationsRouter = Router();

notificationsRouter.get('/', requireAuth, async (req, res) => {
  const category = req.query.category ? String(req.query.category) : '';
  const items = await prisma.notification.findMany({
    where: {
      OR: [{ userId: req.auth!.userId }, { userId: null }],
      ...(category && category !== 'ALL' ? { category } : {}),
    },
    orderBy: { createdAt: 'desc' },
    take: 50,
  });
  const unreadCount = items.filter((n) => !n.isRead).length;
  const pref = await prisma.notificationPreference.findUnique({
    where: { userId: req.auth!.userId },
  });
  return res.json({
    items,
    unreadCount,
    preferences: pref ?? { approvalAlerts: true, smsAlerts: true, systemAlerts: true },
  });
});

notificationsRouter.patch('/:id/read', requireAuth, async (req, res) => {
  const n = await prisma.notification.update({
    where: { id: String(req.params.id) },
    data: { isRead: true, readAt: new Date() },
  });
  return res.json({ notification: n });
});

notificationsRouter.post('/mark-all-read', requireAuth, async (req, res) => {
  await prisma.notification.updateMany({
    where: {
      OR: [{ userId: req.auth!.userId }, { userId: null }],
      isRead: false,
    },
    data: { isRead: true, readAt: new Date() },
  });
  return res.json({ ok: true });
});

notificationsRouter.put('/preferences', requireAuth, async (req, res) => {
  const schema = z.object({
    approvalAlerts: z.boolean(),
    smsAlerts: z.boolean(),
    systemAlerts: z.boolean(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid preferences payload.' });

  const pref = await prisma.notificationPreference.upsert({
    where: { userId: req.auth!.userId },
    create: { userId: req.auth!.userId, ...parsed.data },
    update: parsed.data,
  });
  return res.json({ preferences: pref });
});
