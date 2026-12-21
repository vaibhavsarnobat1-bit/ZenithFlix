// Routes and libraries read configuration at require-time.
require('dotenv').config();

const express = require('express');
const http = require('http');
const cors = require('cors');
const { Server } = require('socket.io');
const setupSyncEngine = require('./socket/syncEngine');
const proxyRoutes = require('./routes/proxy');
const tmdbRoutes = require('./routes/tmdb');
const authRoutes = require('./routes/auth');
const adminRoutes = require('./routes/admin');
const groupRoutes = require('./routes/groups');
const sportsRoutes = require('./routes/sports');
const jwt = require('jsonwebtoken');
const { JWT_SECRET, ADMIN_ROLES } = require('./middleware/adminAuth');
const { createRateLimiter } = require('./middleware/rateLimit');
const siteState = require('./lib/siteState');

const production = process.env.NODE_ENV === 'production';
function configuredOrigin(value) {
  try {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password ||
        url.pathname !== '/' || url.search || url.hash || (production && url.protocol !== 'https:')) return null;
    return url.origin;
  } catch {
    return null;
  }
}
const developmentOrigins = [
  'http://localhost:5173', 'http://127.0.0.1:5173',
  'http://localhost:5174', 'http://127.0.0.1:5174',
  'http://localhost:5175', 'http://127.0.0.1:5175',
  'http://localhost:5176', 'http://127.0.0.1:5176',
  'http://localhost:3000', 'http://127.0.0.1:3000',
  'http://localhost:5000', 'http://127.0.0.1:5000',
];
const corsConfigured = Boolean(process.env.CORS_ORIGIN?.trim());
const allowedOrigins = new Set((corsConfigured ? process.env.CORS_ORIGIN.split(',') : production ? [] : developmentOrigins)
  .map((value) => configuredOrigin(value.trim())).filter(Boolean));
if (production && !corsConfigured) {
  console.warn('[ZenithFlix] CORS_ORIGIN is missing: browser REST and Socket.IO origins will be rejected. Configure a comma-separated HTTPS origin allowlist.');
} else if (corsConfigured && !allowedOrigins.size) {
  console.warn('[ZenithFlix] CORS_ORIGIN contains no valid origins: browser origins will be rejected.');
}
const originAllowed = (origin) => {
  if (!origin) return true;
  if (!production) {
    try {
      const u = new URL(origin);
      if (u.hostname === 'localhost' || u.hostname === '127.0.0.1') return true;
    } catch {
      // invalid URL
    }
  }
  return allowedOrigins.has(origin);
};
const corsOptions = {
  origin: (origin, callback) => callback(null, originAllowed(origin)),
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
};
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
const server = http.createServer(app);
const io = new Server(server, {
  cors: corsOptions,
  // CORS alone does not protect the WebSocket transport.
  allowRequest: (req, callback) => callback(null, originAllowed(req.headers.origin)),
  maxHttpBufferSize: 64 * 1024,
});

// Security headers for every backend response
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
  if (production) {
    res.setHeader('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload');
  }
  if (!originAllowed(req.headers.origin)) {
    return res.status(403).json({ error: 'This browser origin is not allowed. Configure CORS_ORIGIN on the backend.' });
  }
  next();
});
app.use(cors(corsOptions));
app.use(express.json({ limit: '100kb' }));
app.use('/api', createRateLimiter({ windowMs: 60 * 1000, max: 240, message: 'API rate limit exceeded' }));

function publicHttps(value, originOnly = false) {
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    return url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash &&
      host.includes('.') && !host.endsWith('.localhost') && !host.endsWith('.local') && !host.endsWith('.internal') &&
      !/^\d+(\.\d+){3}$/.test(host) && (originOnly ? url.pathname === '/' : true);
  } catch {
    return false;
  }
}

// Routes
app.locals.io = io;
app.use('/api/proxy', proxyRoutes);
app.use('/api/tmdb', tmdbRoutes);
app.use('/api/sports', sportsRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api', groupRoutes);

io.on('connection', (socket) => {
  socket.on('admin:subscribe', (token) => {
    if (typeof token !== 'string' || !token) return;
    try {
      const payload = jwt.verify(token, JWT_SECRET);
      if (ADMIN_ROLES.includes(payload.role)) {
        socket.join('admins');
      }
    } catch {
      // ignore invalid admin socket tokens
    }
  });
});

// Health exposes readiness flags only, never credentials or configured values.
app.get('/api/health', (req, res) =>
  res.json({
    status: 'ok', name: 'ZenithFlix API', tmdb: Boolean(process.env.TMDB_API_KEY), time: Date.now(),
    publicDeployment: {
      configured: publicHttps(process.env.PUBLIC_WEB_ORIGIN, true) && publicHttps(process.env.PUBLIC_API_BASE),
    },
  })
);

// Public site state: maintenance countdown, disabled servers, announcement, theme accent
app.get('/api/site-state', (req, res) => {
  res.json(siteState.getPublicSnapshot());
});

// Socket.io sync engine
setupSyncEngine(io);

const PORT = process.env.PORT || 5000;
server.listen(PORT, () => {
  console.log(`[ZenithFlix] Server running on port ${PORT}`);
  // Optional auto-seed for ephemeral free-tier hosts when ADMIN_EMAIL + ADMIN_PASSWORD env vars are configured.
  if (process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD && process.env.ADMIN_PASSWORD.length >= 8) {
    const bcrypt = require('bcryptjs');
    const prisma = require('./lib/prisma');
    const email = process.env.ADMIN_EMAIL.trim().toLowerCase();
    const username = process.env.ADMIN_USERNAME?.trim() || 'superadmin';
    bcrypt
      .hash(process.env.ADMIN_PASSWORD, 10)
      .then((password) =>
        prisma.user.upsert({
          where: { email },
          update: { role: 'SUPER_ADMIN', status: 'ACTIVE', password },
          create: { email, username, password, role: 'SUPER_ADMIN', status: 'ACTIVE' },
        })
      )
      .then(() => console.log(`[seed-admin] Ensured SUPER_ADMIN ${email}`))
      .catch((err) => console.warn('[seed-admin] Failed:', err.message));
  }
  // Warm the home catalogue in the background — first paint stays fast.
  if (process.env.TMDB_API_KEY) {
    setTimeout(() => {
      require('./lib/tmdb')
        .warm()
        .then((r) => console.log(`[tmdb] catalogue warmed: ${r.ok}/${r.total} feeds`))
        .catch(() => {});
    }, 600);
  }
});
