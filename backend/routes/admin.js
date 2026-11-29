const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const prisma = require('../lib/prisma');
const tmdb = require('../lib/tmdb');
const {
  JWT_SECRET,
  ADMIN_ROLES,
  ROLE_PERMISSIONS,
  requireAdmin,
  requireRole,
  recordAudit,
} = require('../middleware/adminAuth');

const router = express.Router();

const USER_STATUSES = ['ACTIVE', 'SUSPENDED'];
const GROUP_STATUSES = ['APPROVED', 'HIDDEN', 'ARCHIVED', 'REMOVED'];
const REPORT_STATUSES = ['OPEN', 'IN_REVIEW', 'RESOLVED', 'DISMISSED'];
const ALL_ROLES = ['USER', ...ADMIN_ROLES];

const emitAdminActivity = (req, event, payload) => {
  req.app.locals.io?.to('admins').emit(event, { ...payload, at: new Date().toISOString() });
};

/* ── Auth ──────────────────────────────────────────────────────── */
router.post('/login', async (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }

  try {
    const cleanEmail = String(email).trim().toLowerCase();
    const user = await prisma.user.findUnique({ where: { email: cleanEmail } });
    if (!user) return res.status(401).json({ error: 'Invalid credentials' });

    const valid = await bcrypt.compare(String(password), user.password);
    if (!valid) return res.status(401).json({ error: 'Invalid credentials' });

    if (!ADMIN_ROLES.includes(user.role)) {
      return res.status(403).json({ error: 'Access denied: admin role required' });
    }
    if (user.status !== 'ACTIVE') {
      return res.status(403).json({ error: 'Admin account is suspended' });
    }

    const token = jwt.sign(
      { userId: user.id, username: user.username, role: user.role },
      JWT_SECRET,
      { expiresIn: '12h' }
    );

    await recordAudit(user, {
      action: 'ADMIN_LOGIN',
      targetType: 'AUTH',
      targetId: user.id,
      changes: { email: user.email, role: user.role },
    });

    res.json({
      token,
      admin: {
        id: user.id,
        username: user.username,
        email: user.email,
        role: user.role,
        status: user.status,
        permissions: ROLE_PERMISSIONS[user.role] || [],
      },
    });
  } catch (err) {
    console.error('[admin:login]', err);
    res.status(500).json({ error: 'Login failed' });
  }
});

router.use(requireAdmin);

router.post('/logout', async (req, res) => {
  await recordAudit(req.admin, {
    action: 'ADMIN_LOGOUT',
    targetType: 'AUTH',
    targetId: req.admin.id,
  });
  res.json({ ok: true });
});

router.get('/me', (req, res) => {
  res.json({ admin: req.admin });
});

/* ── Dashboard (all admin roles) ───────────────────────────────── */
router.get('/dashboard', async (req, res) => {
  try {
    const [
      totalUsers,
      suspendedUsers,
      adminUsers,
      totalGroups,
      approvedGroups,
      hiddenGroups,
      archivedGroups,
      removedGroups,
      totalReports,
      openReports,
      inReviewReports,
      resolvedReports,
      recentAuditLogs,
      recentReports,
      recentGroups,
    ] = await Promise.all([
      prisma.user.count(),
      prisma.user.count({ where: { status: 'SUSPENDED' } }),
      prisma.user.count({ where: { role: { in: ADMIN_ROLES } } }),
      prisma.group.count(),
      prisma.group.count({ where: { status: 'APPROVED' } }),
      prisma.group.count({ where: { status: 'HIDDEN' } }),
      prisma.group.count({ where: { status: 'ARCHIVED' } }),
      prisma.group.count({ where: { status: 'REMOVED' } }),
      prisma.report.count(),
      prisma.report.count({ where: { status: 'OPEN' } }),
      prisma.report.count({ where: { status: 'IN_REVIEW' } }),
      prisma.report.count({ where: { status: 'RESOLVED' } }),
      prisma.auditLog.findMany({ orderBy: { createdAt: 'desc' }, take: 10 }),
      prisma.report.findMany({ orderBy: { createdAt: 'desc' }, take: 8 }),
      prisma.group.findMany({ orderBy: { createdAt: 'desc' }, take: 8 }),
    ]);

    res.json({
      counts: {
        users: { total: totalUsers, active: totalUsers - suspendedUsers, suspended: suspendedUsers, admins: adminUsers },
        groups: { total: totalGroups, approved: approvedGroups, hidden: hiddenGroups, archived: archivedGroups, removed: removedGroups },
        reports: { total: totalReports, open: openReports, inReview: inReviewReports, resolved: resolvedReports },
      },
      recentActivity: {
        auditLogs: recentAuditLogs,
        reports: recentReports,
        groups: recentGroups,
      },
    });
  } catch (err) {
    console.error('[admin:dashboard]', err);
    res.status(500).json({ error: 'Failed to load dashboard' });
  }
});

/* ── User Management ───────────────────────────────────────────── */
router.get('/users', async (req, res) => {
  const q = String(req.query.q || '').trim();
  const status = String(req.query.status || '').trim();
  const role = String(req.query.role || '').trim();
  const take = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
  const skip = Math.max(0, Number(req.query.offset) || 0);

  const where = {};
  if (q) {
    where.OR = [
      { username: { contains: q } },
      { email: { contains: q } },
      { id: { contains: q } },
    ];
  }
  if (USER_STATUSES.includes(status)) where.status = status;
  if (ALL_ROLES.includes(role)) where.role = role;

  try {
    const [users, total] = await Promise.all([
      prisma.user.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take,
        skip,
        select: {
          id: true,
          username: true,
          email: true,
          role: true,
          status: true,
          suspendedAt: true,
          suspendedReason: true,
          createdAt: true,
          updatedAt: true,
        },
      }),
      prisma.user.count({ where }),
    ]);

    res.json({ users, total });
  } catch (err) {
    console.error('[admin:users:list]', err);
    res.status(500).json({ error: 'Failed to load users' });
  }
});

router.get('/users/:id', async (req, res) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.params.id },
      select: {
        id: true,
        username: true,
        email: true,
        role: true,
        status: true,
        suspendedAt: true,
        suspendedReason: true,
        createdAt: true,
        updatedAt: true,
      },
    });
    if (!user) return res.status(404).json({ error: 'User not found' });

    const [groupsCount, reportsAgainst] = await Promise.all([
      prisma.group.count({ where: { createdById: user.id } }),
      prisma.report.count({ where: { targetType: 'USER', targetId: user.id } }),
    ]);

    res.json({ user: { ...user, groupsCount, reportsAgainst } });
  } catch (err) {
    console.error('[admin:users:get]', err);
    res.status(500).json({ error: 'Failed to load user details' });
  }
});

router.patch('/users/:id/status', requireRole('SUPER_ADMIN'), async (req, res) => {
  const { status, reason } = req.body || {};
  if (!USER_STATUSES.includes(status)) {
    return res.status(400).json({ error: 'Status must be ACTIVE or SUSPENDED' });
  }
  if (req.params.id === req.admin.id && status === 'SUSPENDED') {
    return res.status(400).json({ error: 'You cannot suspend your own account' });
  }

  try {
    const existing = await prisma.user.findUnique({ where: { id: req.params.id } });
    if (!existing) return res.status(404).json({ error: 'User not found' });

    const cleanReason = typeof reason === 'string' && reason.trim() ? reason.trim().slice(0, 300) : null;
    const updated = await prisma.user.update({
      where: { id: req.params.id },
      data: {
        status,
        suspendedAt: status === 'SUSPENDED' ? new Date() : null,
        suspendedReason: status === 'SUSPENDED' ? cleanReason : null,
      },
      select: {
        id: true,
        username: true,
        email: true,
        role: true,
        status: true,
        suspendedAt: true,
        suspendedReason: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    await recordAudit(req.admin, {
      action: status === 'SUSPENDED' ? 'USER_SUSPENDED' : 'USER_RESTORED',
      targetType: 'USER',
      targetId: updated.id,
      changes: {
        from: existing.status,
        to: updated.status,
        reason: cleanReason,
        username: updated.username,
      },
    });

    emitAdminActivity(req, 'admin:activity', { type: 'USER_STATUS_UPDATED', userId: updated.id, status: updated.status });
    res.json({ user: updated });
  } catch (err) {
    console.error('[admin:users:status]', err);
    res.status(500).json({ error: 'Failed to update user status' });
  }
});

router.patch('/users/:id/role', requireRole('SUPER_ADMIN'), async (req, res) => {
  const { role } = req.body || {};
  if (!ALL_ROLES.includes(role)) {
    return res.status(400).json({ error: `Role must be one of: ${ALL_ROLES.join(', ')}` });
  }
  if (req.params.id === req.admin.id && role !== 'SUPER_ADMIN') {
    return res.status(400).json({ error: 'You cannot demote your own Super Admin role' });
  }

  try {
    const existing = await prisma.user.findUnique({ where: { id: req.params.id } });
    if (!existing) return res.status(404).json({ error: 'User not found' });

    const updated = await prisma.user.update({
      where: { id: req.params.id },
      data: { role },
      select: {
        id: true,
        username: true,
        email: true,
        role: true,
        status: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    await recordAudit(req.admin, {
      action: 'USER_ROLE_CHANGED',
      targetType: 'USER',
      targetId: updated.id,
      changes: { from: existing.role, to: updated.role, username: updated.username },
    });

    emitAdminActivity(req, 'admin:activity', { type: 'USER_ROLE_UPDATED', userId: updated.id, role: updated.role });
    res.json({ user: updated });
  } catch (err) {
    console.error('[admin:users:role]', err);
    res.status(500).json({ error: 'Failed to update user role' });
  }
});

/* ── Group Management ──────────────────────────────────────────── */
router.get('/groups', async (req, res) => {
  const q = String(req.query.q || '').trim();
  const status = String(req.query.status || '').trim();
  const take = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
  const skip = Math.max(0, Number(req.query.offset) || 0);

  const where = {};
  if (q) {
    where.OR = [
      { name: { contains: q } },
      { roomId: { contains: q } },
      { hostUsername: { contains: q } },
      { title: { contains: q } },
    ];
  }
  if (GROUP_STATUSES.includes(status)) where.status = status;

  try {
    const [groups, total] = await Promise.all([
      prisma.group.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take,
        skip,
      }),
      prisma.group.count({ where }),
    ]);

    res.json({ groups, total });
  } catch (err) {
    console.error('[admin:groups:list]', err);
    res.status(500).json({ error: 'Failed to load groups' });
  }
});

router.get('/groups/:id', async (req, res) => {
  try {
    const group = await prisma.group.findUnique({ where: { id: req.params.id } });
    if (!group) return res.status(404).json({ error: 'Group not found' });

    const reportsCount = await prisma.report.count({
      where: { targetType: 'GROUP', targetId: { in: [group.id, group.roomId] } },
    });
    res.json({ group: { ...group, reportsCount } });
  } catch (err) {
    console.error('[admin:groups:get]', err);
    res.status(500).json({ error: 'Failed to load group details' });
  }
});

router.patch('/groups/:id/status', requireRole('SUPER_ADMIN', 'MODERATOR'), async (req, res) => {
  const { status, reason } = req.body || {};
  if (!GROUP_STATUSES.includes(status)) {
    return res.status(400).json({ error: `Status must be one of: ${GROUP_STATUSES.join(', ')}` });
  }

  try {
    const existing = await prisma.group.findUnique({ where: { id: req.params.id } });
    if (!existing) return res.status(404).json({ error: 'Group not found' });

    const cleanReason = typeof reason === 'string' && reason.trim() ? reason.trim().slice(0, 300) : null;
    const isActive = status === 'APPROVED';

    const updated = await prisma.group.update({
      where: { id: req.params.id },
      data: {
        status,
        isActive,
        moderationReason: status === 'APPROVED' ? null : cleanReason,
        updatedById: req.admin.id,
      },
    });

    await recordAudit(req.admin, {
      action: `GROUP_${status}`,
      targetType: 'GROUP',
      targetId: updated.id,
      changes: {
        roomId: updated.roomId,
        name: updated.name,
        from: existing.status,
        to: updated.status,
        reason: cleanReason,
      },
    });

    // Realtime broadcast to both public room clients and admin dashboards.
    req.app.locals.io?.to(updated.roomId).emit('group_moderated', {
      roomId: updated.roomId,
      status: updated.status,
      reason: updated.moderationReason,
    });
    req.app.locals.io?.emit('group_updated', {
      roomId: updated.roomId,
      status: updated.status,
      isActive: updated.isActive,
    });
    emitAdminActivity(req, 'admin:activity', {
      type: 'GROUP_STATUS_UPDATED',
      groupId: updated.id,
      roomId: updated.roomId,
      status: updated.status,
    });

    res.json({ group: updated });
  } catch (err) {
    console.error('[admin:groups:status]', err);
    res.status(500).json({ error: 'Failed to update group status' });
  }
});

/* ── Report Moderation ─────────────────────────────────────────── */
router.get('/reports', async (req, res) => {
  const q = String(req.query.q || '').trim();
  const status = String(req.query.status || '').trim();
  const targetType = String(req.query.targetType || '').trim();
  const take = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
  const skip = Math.max(0, Number(req.query.offset) || 0);

  const where = {};
  if (q) {
    where.OR = [
      { targetId: { contains: q } },
      { reason: { contains: q } },
      { reporterName: { contains: q } },
    ];
  }
  if (REPORT_STATUSES.includes(status)) where.status = status;
  if (['GROUP', 'USER', 'CONTENT'].includes(targetType)) where.targetType = targetType;

  try {
    const [reports, total] = await Promise.all([
      prisma.report.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take,
        skip,
        include: {
          reviewedBy: { select: { id: true, username: true, email: true, role: true } },
        },
      }),
      prisma.report.count({ where }),
    ]);

    res.json({ reports, total });
  } catch (err) {
    console.error('[admin:reports:list]', err);
    res.status(500).json({ error: 'Failed to load reports' });
  }
});

router.patch('/reports/:id', requireRole('SUPER_ADMIN', 'MODERATOR'), async (req, res) => {
  const { status, actionTaken, resolutionReason } = req.body || {};
  if (!REPORT_STATUSES.includes(status)) {
    return res.status(400).json({ error: `Status must be one of: ${REPORT_STATUSES.join(', ')}` });
  }

  try {
    const existing = await prisma.report.findUnique({ where: { id: req.params.id } });
    if (!existing) return res.status(404).json({ error: 'Report not found' });

    const cleanAction = typeof actionTaken === 'string' && actionTaken.trim() ? actionTaken.trim().slice(0, 200) : null;
    const cleanReason = typeof resolutionReason === 'string' && resolutionReason.trim() ? resolutionReason.trim().slice(0, 500) : null;

    const updated = await prisma.report.update({
      where: { id: req.params.id },
      data: {
        status,
        actionTaken: cleanAction,
        resolutionReason: cleanReason,
        reviewedById: req.admin.id,
      },
      include: {
        reviewedBy: { select: { id: true, username: true, email: true, role: true } },
      },
    });

    await recordAudit(req.admin, {
      action: 'REPORT_UPDATED',
      targetType: 'REPORT',
      targetId: updated.id,
      changes: {
        from: existing.status,
        to: updated.status,
        actionTaken: cleanAction,
        resolutionReason: cleanReason,
      },
    });

    emitAdminActivity(req, 'admin:activity', { type: 'REPORT_UPDATED', reportId: updated.id, status: updated.status });
    res.json({ report: updated });
  } catch (err) {
    console.error('[admin:reports:update]', err);
    res.status(500).json({ error: 'Failed to update report' });
  }
});

/* ── Audit Logs ────────────────────────────────────────────────── */
router.get('/audit-logs', async (req, res) => {
  const action = String(req.query.action || '').trim();
  const targetType = String(req.query.targetType || '').trim();
  const take = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
  const skip = Math.max(0, Number(req.query.offset) || 0);

  const where = {};
  if (action) where.action = { contains: action };
  if (targetType) where.targetType = targetType;

  try {
    const [logs, total] = await Promise.all([
      prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take,
        skip,
      }),
      prisma.auditLog.count({ where }),
    ]);
    res.json({ logs, total });
  } catch (err) {
    console.error('[admin:audit]', err);
    res.status(500).json({ error: 'Failed to load audit logs' });
  }
});

/* ── System Settings (Super Admin only) ────────────────────────── */
router.get('/settings', requireRole('SUPER_ADMIN'), (req, res) => {
  res.json({
    settings: {
      nodeEnv: process.env.NODE_ENV || 'development',
      tmdbConfigured: tmdb.keyConfigured(),
      corsConfigured: Boolean(process.env.CORS_ORIGIN?.trim()),
      tmdbCacheEntries: typeof tmdb.cacheStats === 'function' ? tmdb.cacheStats().size : 0,
    },
  });
});

router.post('/settings/cache/clear', requireRole('SUPER_ADMIN'), async (req, res) => {
  const cleared = typeof tmdb.clearCache === 'function' ? tmdb.clearCache() : 0;
  await recordAudit(req.admin, {
    action: 'CACHE_CLEARED',
    targetType: 'SYSTEM',
    changes: { clearedEntries: cleared },
  });
  res.json({ ok: true, clearedEntries: cleared });
});

module.exports = router;
