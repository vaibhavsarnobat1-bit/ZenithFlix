const jwt = require('jsonwebtoken');
const prisma = require('../lib/prisma');

const JWT_SECRET = process.env.JWT_SECRET || 'super-secret-zenithflix-key-2026';
if (process.env.NODE_ENV === 'production' && !process.env.JWT_SECRET) {
  console.warn('[SECURITY] JWT_SECRET is not set in production! Configure a strong random JWT_SECRET immediately.');
}

const ADMIN_ROLES = ['SUPPORT', 'MODERATOR', 'SUPER_ADMIN'];

const ROLE_PERMISSIONS = {
  SUPER_ADMIN: [
    'dashboard:view',
    'users:view',
    'users:suspend',
    'users:role',
    'groups:view',
    'groups:moderate',
    'reports:view',
    'reports:moderate',
    'audit:view',
    'settings:view',
    'settings:manage',
  ],
  MODERATOR: [
    'dashboard:view',
    'users:view',
    'groups:view',
    'groups:moderate',
    'reports:view',
    'reports:moderate',
    'audit:view',
  ],
  SUPPORT: [
    'dashboard:view',
    'users:view',
    'groups:view',
    'reports:view',
    'audit:view',
  ],
};

async function requireAdmin(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : null;
  if (!token) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  let payload;
  try {
    payload = jwt.verify(token, JWT_SECRET);
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }

  try {
    const user = await prisma.user.findUnique({
      where: { id: payload.userId },
      select: { id: true, username: true, email: true, role: true, status: true },
    });

    if (!user) {
      return res.status(401).json({ error: 'Account not found' });
    }
    if (user.status !== 'ACTIVE') {
      return res.status(403).json({ error: 'Account is suspended' });
    }
    if (!ADMIN_ROLES.includes(user.role)) {
      return res.status(403).json({ error: 'Admin access required' });
    }

    req.admin = {
      ...user,
      permissions: ROLE_PERMISSIONS[user.role] || [],
    };
    next();
  } catch (err) {
    console.error('[adminAuth]', err);
    res.status(500).json({ error: 'Authentication check failed' });
  }
}

function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.admin) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    if (!allowedRoles.includes(req.admin.role)) {
      return res.status(403).json({
        error: `Forbidden: requires ${allowedRoles.join(' or ')} role`,
      });
    }
    next();
  };
}

async function recordAudit(admin, { action, targetType, targetId = null, changes = null }) {
  try {
    await prisma.auditLog.create({
      data: {
        adminId: admin.id,
        adminEmail: admin.email,
        adminRole: admin.role,
        action,
        targetType,
        targetId: targetId ? String(targetId) : null,
        changes: changes ? (typeof changes === 'string' ? changes : JSON.stringify(changes)) : null,
      },
    });
  } catch (err) {
    console.error('[auditLog]', err);
  }
}

module.exports = {
  JWT_SECRET,
  ADMIN_ROLES,
  ROLE_PERMISSIONS,
  requireAdmin,
  requireRole,
  recordAudit,
};
