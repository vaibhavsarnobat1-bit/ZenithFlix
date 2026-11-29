const express = require('express');
const jwt = require('jsonwebtoken');
const prisma = require('../lib/prisma');
const { JWT_SECRET } = require('../middleware/adminAuth');
const { createRateLimiter } = require('../middleware/rateLimit');

const router = express.Router();
const reportLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  max: 12,
  message: 'Too many reports submitted. Please wait before submitting again.',
});

function optionalUser(req) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : null;
  if (!token) return null;
  try {
    return jwt.verify(token, JWT_SECRET);
  } catch {
    return null;
  }
}

/**
 * Public: list approved active groups (never exposes hidden/archived/removed groups).
 */
router.get('/groups', async (req, res) => {
  try {
    const groups = await prisma.group.findMany({
      where: { status: 'APPROVED', isActive: true },
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: {
        id: true,
        roomId: true,
        name: true,
        status: true,
        hostUsername: true,
        mediaType: true,
        tmdbId: true,
        title: true,
        provider: true,
        createdAt: true,
      },
    });
    res.json({ groups });
  } catch (err) {
    console.error('[groups:list]', err);
    res.status(500).json({ error: 'Failed to load groups' });
  }
});

/**
 * Public: register a newly created watch party group in the shared database.
 */
router.post('/groups', async (req, res) => {
  const { roomId, name, hostUsername, mediaType, tmdbId, title, provider } = req.body || {};
  if (!roomId || typeof roomId !== 'string' || !/^[A-Za-z0-9_-]{4,64}$/.test(roomId.trim())) {
    return res.status(400).json({ error: 'Valid roomId is required' });
  }
  const cleanRoomId = roomId.trim();
  const cleanName = typeof name === 'string' && name.trim() ? name.trim().slice(0, 120) : 'Watch Party';
  const authUser = optionalUser(req);

  try {
    const existing = await prisma.group.findUnique({ where: { roomId: cleanRoomId } });
    if (existing) {
      if (existing.status !== 'APPROVED') {
        return res.status(403).json({ error: 'This room is unavailable', status: existing.status });
      }
      return res.json({ group: existing });
    }

    const group = await prisma.group.create({
      data: {
        roomId: cleanRoomId,
        name: cleanName,
        status: 'APPROVED',
        hostUsername: typeof hostUsername === 'string' ? hostUsername.trim().slice(0, 80) : authUser?.username || 'Guest',
        createdById: authUser?.userId || null,
        mediaType: typeof mediaType === 'string' ? mediaType.slice(0, 20) : null,
        tmdbId: Number.isInteger(Number(tmdbId)) ? Number(tmdbId) : null,
        title: typeof title === 'string' ? title.trim().slice(0, 200) : null,
        provider: typeof provider === 'string' ? provider.slice(0, 60) : null,
        isActive: true,
      },
    });

    req.app.locals.io?.to('admins').emit('admin:activity', {
      type: 'GROUP_CREATED',
      groupId: group.id,
      roomId: group.roomId,
      name: group.name,
      at: new Date().toISOString(),
    });

    res.status(201).json({ group });
  } catch (err) {
    console.error('[groups:create]', err);
    res.status(500).json({ error: 'Failed to register group' });
  }
});

/**
 * Public: check a group's moderation status by roomId.
 * Public site uses this to immediately hide/close rooms moderated by an admin.
 */
router.get('/groups/:roomId', async (req, res) => {
  const roomId = String(req.params.roomId || '').trim();
  if (!roomId) return res.status(400).json({ error: 'Missing roomId' });

  try {
    const group = await prisma.group.findUnique({
      where: { roomId },
      select: {
        id: true,
        roomId: true,
        name: true,
        status: true,
        isActive: true,
        moderationReason: true,
        updatedAt: true,
      },
    });
    if (!group) {
      return res.status(404).json({ error: 'Group not found' });
    }
    res.json({ group });
  } catch (err) {
    console.error('[groups:get]', err);
    res.status(500).json({ error: 'Failed to fetch group status' });
  }
});

/**
 * Public: submit a moderation report (group, user, or content).
 */
router.post('/reports', reportLimiter, async (req, res) => {
  const { targetType, targetId, reason, details, reporterName } = req.body || {};
  const validTypes = ['GROUP', 'USER', 'CONTENT'];
  if (!validTypes.includes(targetType)) {
    return res.status(400).json({ error: 'targetType must be GROUP, USER, or CONTENT' });
  }
  if (!targetId || typeof targetId !== 'string' || targetId.trim().length > 120) {
    return res.status(400).json({ error: 'Valid targetId is required' });
  }
  if (!reason || typeof reason !== 'string' || reason.trim().length < 3 || reason.trim().length > 200) {
    return res.status(400).json({ error: 'Reason must be 3-200 characters' });
  }

  const authUser = optionalUser(req);

  try {
    const report = await prisma.report.create({
      data: {
        targetType,
        targetId: targetId.trim(),
        reason: reason.trim(),
        details: typeof details === 'string' && details.trim() ? details.trim().slice(0, 1000) : null,
        status: 'OPEN',
        reporterName: typeof reporterName === 'string' && reporterName.trim()
          ? reporterName.trim().slice(0, 80)
          : authUser?.username || 'Anonymous',
        reporterUserId: authUser?.userId || null,
      },
    });

    req.app.locals.io?.to('admins').emit('admin:activity', {
      type: 'REPORT_CREATED',
      reportId: report.id,
      targetType: report.targetType,
      targetId: report.targetId,
      at: new Date().toISOString(),
    });

    res.status(201).json({ report: { id: report.id, status: report.status, createdAt: report.createdAt } });
  } catch (err) {
    console.error('[reports:create]', err);
    res.status(500).json({ error: 'Failed to submit report' });
  }
});

module.exports = router;
