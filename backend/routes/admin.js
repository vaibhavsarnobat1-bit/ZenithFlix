const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const https = require('https');
const http = require('http');
const prisma = require('../lib/prisma');
const tmdb = require('../lib/tmdb');
const siteState = require('../lib/siteState');
const { PROVIDERS } = require('../lib/providers');
const { createRateLimiter } = require('../middleware/rateLimit');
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

/* ── Auth (Brute-force protected: max 8 attempts / 15 min) ────── */
const adminLoginLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 8,
  message: 'Too many admin login attempts. Account temporarily rate-limited.',
  keyFn: (req, ip) => `admin-login:${ip}:${String(req.body?.email || '').trim().toLowerCase()}`,
});

router.post('/login', adminLoginLimiter, async (req, res) => {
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

router.delete('/reports/:id', requireRole('SUPER_ADMIN', 'MODERATOR'), async (req, res) => {
  try {
    const existing = await prisma.report.findUnique({ where: { id: req.params.id } });
    if (!existing) return res.status(404).json({ error: 'Report not found' });

    await prisma.report.delete({ where: { id: req.params.id } });

    await recordAudit(req.admin, {
      action: 'REPORT_DELETED',
      targetType: 'REPORT',
      targetId: req.params.id,
      changes: { deletedReport: existing },
    });

    emitAdminActivity(req, 'admin:activity', { type: 'REPORT_DELETED', reportId: req.params.id });
    res.json({ success: true, id: req.params.id });
  } catch (err) {
    console.error('[admin:reports:delete]', err);
    res.status(500).json({ error: 'Failed to delete report' });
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

/* ── Server Health Check ─────────────────────────────────────────── */
// Dubbing languages supported per provider (derived from patterns)
const DUBBING_MAP = {
  'autoembed-multi':    ['Hindi', 'Tamil', 'Telugu', 'Malayalam', 'Kannada'],
  '111movies-hindi':    ['Hindi', 'English'],
  'hindi-smashystream': ['Hindi'],
  'vidnest':            ['Hindi', 'Tamil', 'Telugu', 'Malayalam', 'Kannada'],
  'embedmaster':        ['Hindi', 'English'],
  'mapple':             ['Hindi', 'English'],
  'zxc-hindi':          ['Hindi'],
  'zxc-tamil':          ['Tamil'],
  'zxc-telugu':         ['Telugu'],
  'primesrc':           ['Hindi', 'English'],
  'hls-direct':         ['EN', 'DE', 'IT', 'FR', 'ES'],
  '111movies': [], 'vidsrcsu': [], 'vidfastin': [], 'vidrock': [], 'vidapi': [],
  'vidlink': [], 'vidsrcpm': [], '2embed': [],
  'autoembed': [], 'smashy': [], 'vidfast': [], 'videasy': [], 'vidfastvc': [], 'trailer': [],
};

// Known issues / warnings per provider
const KNOWN_ISSUES_MAP = {
  'vidfast':    'Flaky upstream API — errors ~30% of requests. Only 4K source.',
  'vidfastvc':  'Mirror of VidFast — same flakiness. Use as fallback.',
  '2embed':     'Sandbox detection: iframe runs uncaged (no pop-up guard).',
  'autoembed':  'Sandbox detection: iframe runs uncaged (no pop-up guard).',
  'vidlink':    'Sandbox detection: iframe runs uncaged.',
  'vidrock':    'Sandbox detection: iframe runs uncaged.',
  'vidapi':     'Sandbox detection: iframe runs uncaged.',
  'zxc-hindi':  'Sandbox detection: iframe runs uncaged. No audio-track API.',
  'zxc-tamil':  'Sandbox detection: iframe runs uncaged.',
  'zxc-telugu': 'Sandbox detection: iframe runs uncaged.',
  'hls-direct': 'Demo stream only — not real movie content. For HLS engine testing.',
  'trailer':    'Availability depends on YouTube uploader. May be geo-restricted.',
};

/** HEAD-ping a URL with a 6-second timeout. Returns { ok, latencyMs, statusCode, error } */
function pingHost(urlStr) {
  return new Promise((resolve) => {
    const start = Date.now();
    let parsed;
    try { parsed = new URL(urlStr); } catch { return resolve({ ok: false, latencyMs: 0, statusCode: null, error: 'Invalid URL' }); }
    const mod = parsed.protocol === 'https:' ? require('https') : require('http');
    const req = mod.request(
      { hostname: parsed.hostname, port: parsed.port || (parsed.protocol === 'https:' ? 443 : 80),
        path: parsed.pathname + parsed.search, method: 'HEAD',
        headers: { 'User-Agent': 'ZenithFlix-Admin-HealthCheck/1.0' }, timeout: 6000 },
      (res2) => {
        req.destroy();
        const latencyMs = Date.now() - start;
        resolve({ ok: res2.statusCode < 500, latencyMs, statusCode: res2.statusCode, error: null });
      }
    );
    req.on('timeout', () => { req.destroy(); resolve({ ok: false, latencyMs: 6000, statusCode: null, error: 'Timeout' }); });
    req.on('error', (e) => resolve({ ok: false, latencyMs: Date.now() - start, statusCode: null, error: e.message }));
    req.end();
  });
}

router.get('/servers/health', requireAdmin, async (req, res) => {
  const pingCache = new Map();

  const results = await Promise.all(
    PROVIDERS.map(async (p) => {
      const dubbing = DUBBING_MAP[p.id] || [];
      const knownIssue = KNOWN_ISSUES_MAP[p.id] || null;

      const enabled = siteState.isServerEnabled(p.id);
      if (p.kind === 'trailer') {
        return { id: p.id, label: p.label, kind: p.kind, quality: p.quality || null,
                 sandboxOk: true, dubbing, knownIssue, status: 'info', enabled,
                 latencyMs: null, statusCode: null, pingError: 'Trailer — YouTube embed, no host to ping' };
      }

      const urlTemplate = p.patterns?.movie;
      if (!urlTemplate) {
        return { id: p.id, label: p.label, kind: p.kind, quality: p.quality, sandboxOk: p.sandboxOk !== false,
                 dubbing, knownIssue, status: 'unknown', enabled, latencyMs: null, statusCode: null, pingError: 'No URL pattern' };
      }

      const url = urlTemplate.replace('{tmdbId}', '550').replace('{season}', '1').replace('{episode}', '1');
      let parsed; try { parsed = new URL(url); } catch { parsed = null; }
      const key = parsed?.hostname || url;
      if (!pingCache.has(key)) pingCache.set(key, pingHost(url));
      const ping = await pingCache.get(key);

      return {
        id: p.id, label: p.label, kind: p.kind, quality: p.quality || null,
        sandboxOk: p.sandboxOk !== false, dubbing, knownIssue, enabled,
        status: ping.ok ? 'up' : 'down',
        latencyMs: ping.latencyMs, statusCode: ping.statusCode, pingError: ping.error,
      };
    })
  );

  res.json({
    summary: {
      total: results.length,
      up: results.filter(r => r.status === 'up').length,
      down: results.filter(r => r.status === 'down').length,
      info: results.filter(r => r.status === 'info').length,
      enabledCount: results.filter(r => r.enabled).length,
      checkedAt: new Date().toISOString(),
    },
    servers: results,
  });
});

/* ── Live Site Control (Maintenance + Config + Server Toggles) ─── */
function emitSiteState(req) {
  const snapshot = siteState.getPublicSnapshot();
  req.app.locals.io?.emit('site:state', snapshot);
  return snapshot;
}

router.get('/site-state', requireAdmin, (req, res) => {
  res.json(siteState.getPublicSnapshot());
});

router.patch('/site-state/maintenance', requireAdmin, requireRole('SUPER_ADMIN'), async (req, res) => {
  const { active, message, durationMinutes, endsAt } = req.body || {};
  const next = siteState.setMaintenance({ active, message, durationMinutes, endsAt });
  const snapshot = emitSiteState(req);
  await recordAudit(req.admin, {
    action: next.active ? 'SITE_MAINTENANCE_ON' : 'SITE_MAINTENANCE_OFF',
    targetType: 'SYSTEM',
    changes: next,
  });
  emitAdminActivity(req, 'admin:activity', { action: 'SITE_MAINTENANCE_UPDATED' });
  res.json({ ok: true, ...snapshot });
});

router.patch('/site-state/config', requireAdmin, requireRole('SUPER_ADMIN'), async (req, res) => {
  const next = siteState.setSiteConfig(req.body || {});
  const snapshot = emitSiteState(req);
  await recordAudit(req.admin, {
    action: 'SITE_CONFIG_UPDATED',
    targetType: 'SYSTEM',
    changes: next,
  });
  emitAdminActivity(req, 'admin:activity', { action: 'SITE_CONFIG_UPDATED' });
  res.json({ ok: true, ...snapshot });
});

router.post('/site-state/push-update', requireAdmin, requireRole('SUPER_ADMIN'), async (req, res) => {
  const version = siteState.bumpAppVersion();
  const snapshot = emitSiteState(req);
  req.app.locals.io?.emit('site:update', { version, at: new Date().toISOString() });
  await recordAudit(req.admin, {
    action: 'APP_UPDATE_PUSHED',
    targetType: 'SYSTEM',
    changes: { appVersion: version },
  });
  emitAdminActivity(req, 'admin:activity', { action: 'APP_UPDATE_PUSHED', appVersion: version });
  res.json({ ok: true, ...snapshot });
});

router.patch('/servers/:id/toggle', requireAdmin, requireRole('SUPER_ADMIN', 'MODERATOR'), async (req, res) => {
  const { id } = req.params;
  const provider = PROVIDERS.find((p) => p.id === id);
  if (!provider) return res.status(404).json({ error: `Unknown server "${id}"` });

  const enabled = req.body?.enabled !== undefined ? Boolean(req.body.enabled) : !siteState.isServerEnabled(id);
  siteState.setServerEnabled(id, enabled);
  const snapshot = emitSiteState(req);
  req.app.locals.io?.emit('site:servers', { id, enabled, disabledServers: snapshot.disabledServers });

  await recordAudit(req.admin, {
    action: enabled ? 'SERVER_ENABLED' : 'SERVER_DISABLED',
    targetType: 'SERVER',
    targetId: id,
    changes: { label: provider.label, enabled },
  });
  emitAdminActivity(req, 'admin:activity', { action: 'SERVER_TOGGLED', id, enabled });
  res.json({ ok: true, id, enabled, disabledServers: snapshot.disabledServers });
});

/* ── Extra Group Actions (Delete + Broadcast) ──────────────────── */
router.delete('/groups/:id', requireAdmin, requireRole('SUPER_ADMIN', 'MODERATOR'), async (req, res) => {
  const { id } = req.params;
  try {
    const existing = await prisma.group.findUnique({ where: { id } });
    if (!existing) return res.status(404).json({ error: 'Group not found' });

    await prisma.group.delete({ where: { id } });
    req.app.locals.io?.to(existing.roomId).emit('group_moderated', {
      roomId: existing.roomId,
      status: 'REMOVED',
      reason: 'Deleted by administrator',
    });
    await recordAudit(req.admin, {
      action: 'GROUP_DELETED',
      targetType: 'GROUP',
      targetId: id,
      changes: { roomId: existing.roomId, name: existing.name },
    });
    emitAdminActivity(req, 'admin:activity', { action: 'GROUP_DELETED', id });
    res.json({ ok: true, id });
  } catch (err) {
    console.error('[admin:group-delete]', err);
    res.status(500).json({ error: 'Failed to delete group' });
  }
});

router.post('/groups/:id/announce', requireAdmin, requireRole('SUPER_ADMIN', 'MODERATOR'), async (req, res) => {
  const { id } = req.params;
  const message = String(req.body?.message || '').trim();
  if (!message) return res.status(400).json({ error: 'Announcement message is required' });
  try {
    const existing = await prisma.group.findUnique({ where: { id } });
    if (!existing) return res.status(404).json({ error: 'Group not found' });

    req.app.locals.io?.to(existing.roomId).emit('receive_message', {
      id: `admin-${Date.now()}`,
      sender: `Admin (${req.admin.username})`,
      text: `[ADMIN NOTICE] ${message}`,
      timestamp: new Date().toISOString(),
      isAdmin: true,
    });
    await recordAudit(req.admin, {
      action: 'GROUP_ANNOUNCEMENT',
      targetType: 'GROUP',
      targetId: id,
      changes: { roomId: existing.roomId, message },
    });
    res.json({ ok: true });
  } catch (err) {
    console.error('[admin:group-announce]', err);
    res.status(500).json({ error: 'Failed to send announcement' });
  }
});

module.exports = router;
