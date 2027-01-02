import type { Request, Response, NextFunction } from 'express';
import type http from 'node:http';

const LOCAL_LAN_ORIGIN_RE =
  /^https?:\/\/(localhost|127\.0\.0\.1|\[\:\:1\]|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})(:\d{1,5})?$/i;

export interface SecurityMiddlewareOptions {
  /** Extra allowed origins (e.g. APP_URL / custom LAN host). */
  extraAllowedOrigins?: string[];
  /** Requests per window per client IP on /api/*. Default 600 req/min. */
  rateLimitMax?: number;
  /** Rate limit window in milliseconds. Default 60_000 ms. */
  rateLimitWindowMs?: number;
}

export function isAllowedLocalOrConfiguredOrigin(
  origin: string | undefined,
  extraAllowedOrigins: string[] = [],
): boolean {
  if (!origin) return true; // same-origin / non-browser curl/CLI
  if (LOCAL_LAN_ORIGIN_RE.test(origin)) return true;
  if (extraAllowedOrigins.some((allowed) => allowed && origin === allowed)) return true;
  return false;
}

export function createSecurityHeadersMiddleware() {
  return (_req: Request, res: Response, next: NextFunction): void => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-DNS-Prefetch-Control', 'off');
    res.setHeader('X-XSS-Protection', '0');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    // Allow embedding inside AI Studio preview iframe & same-origin companion frames
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    next();
  };
}

export function createCorsAllowlistMiddleware(extraAllowedOrigins: string[] = []) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
    if (origin && isAllowedLocalOrConfiguredOrigin(origin, extraAllowedOrigins)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Content-Type, Authorization, X-Omni-Token, X-Requested-With',
      );
    }
    if (req.method === 'OPTIONS') {
      if (origin && !isAllowedLocalOrConfiguredOrigin(origin, extraAllowedOrigins)) {
        res.status(403).json({ error: 'Origin не входит в разрешённый список CORS.' });
        return;
      }
      res.status(204).end();
      return;
    }
    next();
  };
}

export interface RateLimiterBucket {
  count: number;
  resetAt: number;
}

export function createSlidingWindowRateLimiter(options: {
  maxRequests?: number;
  windowMs?: number;
} = {}) {
  const maxRequests = Math.max(10, options.maxRequests ?? 600);
  const windowMs = Math.max(1000, options.windowMs ?? 60_000);
  const buckets = new Map<string, RateLimiterBucket>();

  const gc = () => {
    const now = Date.now();
    for (const [k, b] of buckets.entries()) {
      if (b.resetAt <= now) buckets.delete(k);
    }
  };
  const gcTimer = setInterval(gc, Math.max(30_000, windowMs));
  gcTimer.unref?.();

  const middleware = (req: Request, res: Response, next: NextFunction): void => {
    // Never throttle lightweight health/WS upgrade endpoints
    if (req.path === '/health' || req.path === '/api/health') {
      next();
      return;
    }
    const key = req.ip || req.socket?.remoteAddress || 'local';
    const now = Date.now();
    let bucket = buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + windowMs };
      buckets.set(key, bucket);
    }
    bucket.count += 1;
    const remaining = Math.max(0, maxRequests - bucket.count);
    res.setHeader('X-RateLimit-Limit', String(maxRequests));
    res.setHeader('X-RateLimit-Remaining', String(remaining));
    res.setHeader('X-RateLimit-Reset', String(Math.ceil(bucket.resetAt / 1000)));
    if (bucket.count > maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        error: `Превышен лимит запросов API (${maxRequests}/${Math.round(windowMs / 1000)}с). Повторите через ${retryAfterSec}с.`,
        retryAfterSec,
      });
      return;
    }
    next();
  };

  return {
    middleware,
    stop: () => clearInterval(gcTimer),
    getTrackedCount: () => buckets.size,
  };
}

export function registerGracefulShutdown(
  server: http.Server,
  cleanupTasks: Array<() => void | Promise<void>> = [],
): void {
  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[OmniAgents] Получен сигнал ${signal} — корректное завершение сервера...`);
    const forceTimer = setTimeout(() => {
      console.error('[OmniAgents] Таймаут остановки (8с), принудительный выход.');
      process.exit(1);
    }, 8000);
    forceTimer.unref?.();

    for (const task of cleanupTasks) {
      try {
        await task();
      } catch (err) {
        console.error('[OmniAgents] Ошибка очистки ресурса:', err);
      }
    }

    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
    clearTimeout(forceTimer);
    console.log('[OmniAgents] Сервер остановлен без потери данных.');
    process.exit(0);
  };

  process.once('SIGTERM', () => void shutdown('SIGTERM'));
  process.once('SIGINT', () => void shutdown('SIGINT'));
}
