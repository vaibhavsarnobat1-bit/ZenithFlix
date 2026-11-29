/**
 * Lightweight sliding-window in-memory rate limiter (zero external dependencies).
 * Protects login, registration, report submission, and API endpoints from brute-force & DoS.
 */
function createRateLimiter({ windowMs, max, message = 'Too many requests, please try again later.', keyFn }) {
  const hits = new Map();

  // Periodic cleanup so memory never grows unbounded
  const timer = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of hits.entries()) {
      if (now > entry.resetAt) hits.delete(key);
    }
  }, Math.max(30000, windowMs));
  timer.unref?.();

  return (req, res, next) => {
    const ip =
      (req.headers['x-forwarded-for'] || '').toString().split(',')[0].trim() ||
      req.socket?.remoteAddress ||
      'unknown';
    const key = keyFn ? keyFn(req, ip) : ip;
    const now = Date.now();
    let entry = hits.get(key);

    if (!entry || now > entry.resetAt) {
      entry = { count: 1, resetAt: now + windowMs };
      hits.set(key, entry);
      return next();
    }

    entry.count += 1;
    if (entry.count > max) {
      const retryAfterSec = Math.ceil((entry.resetAt - now) / 1000);
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        error: `${message} (Retry in ${retryAfterSec}s)`,
      });
    }

    next();
  };
}

module.exports = { createRateLimiter };
