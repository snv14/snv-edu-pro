import type { NextFunction, Request, Response } from 'express';

const isProd = () => process.env.NODE_ENV === 'production';

/** ترويسات أمان عامة (بدون اعتماد على helmet) */
export const securityHeaders = (_req: Request, res: Response, next: NextFunction) => {
  res.removeHeader('X-Powered-By');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (isProd()) res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups'); // مطلوب لنافذة تسجيل الدخول Google
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  if (isProd()) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    // CSP في الإنتاج فقط (Vite في التطوير يحتاج سكربتات مضمنة)
    res.setHeader('Content-Security-Policy', [
      "default-src 'self'",
      // 'wasm-unsafe-eval' لمحرك التعرف الضوئي المحلي (WebAssembly) فقط، دون السماح بـ eval العام.
      "script-src 'self' 'wasm-unsafe-eval' https://apis.google.com",
      "worker-src 'self' blob:",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob: https:",
      "font-src 'self' data:",
      "connect-src 'self' https://*.googleapis.com https://*.firebaseio.com wss://*.firebaseio.com https://*.firebaseapp.com https://www.googleapis.com",
      "frame-src 'self' https://*.firebaseapp.com https://accounts.google.com https://apis.google.com",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'self'",
    ].join('; '));
  }
  // استجابات الـ API لا تُخزَّن في ذاكرات وسيطة مشتركة (قد تحوي نصوص الأستاذ).
  if (_req.path.startsWith('/api/')) res.setHeader('Cache-Control', 'no-store');
  next();
};

/* ───────────────────────────── تعريف العميل ───────────────────────────── */

/**
 * مفتاح العميل لتحديد المعدّل: معرّف المستخدم الموثَّق إن وُجد، وإلا عنوان IP.
 * `req.ip` يحترم إعداد `trust proxy` (TRUST_PROXY) فلا يُقبل X-Forwarded-For مزوّراً.
 * عناوين IPv6 تُجمَّع على مستوى /64 حتى لا يتجاوز المهاجم الحد بتدوير العناوين داخل شبكته.
 */
export const clientKey = (req: Request, res?: Response): string => {
  const uid = res?.locals?.uid;
  if (typeof uid === 'string' && uid) return `uid:${uid}`;
  const ip = String(req.ip || req.socket?.remoteAddress || 'unknown').replace(/^::ffff:/, '');
  if (ip.includes(':')) return `ip6:${ip.split(':').slice(0, 4).join(':')}`;
  return `ip:${ip}`;
};

/* ───────────────────────────── تحديد المعدّل ───────────────────────────── */

interface Bucket { count: number; resetAt: number }

export interface RateLimitOptions {
  windowMs: number;
  max: number;
  message?: string;
  /** اسم يظهر في ترويسة RateLimit-Policy لتمييز الحدود المتعددة */
  name?: string;
  /** حد أعلى لعدد المفاتيح في الذاكرة (حماية من استنزاف الذاكرة بتدوير العناوين) */
  maxKeys?: number;
  keyGenerator?: (req: Request, res: Response) => string;
}

/**
 * محدد معدّل بنافذة ثابتة في الذاكرة.
 * ملاحظة: عند تشغيل عدة نسخ من الخادم استعمل مخزناً مشتركاً (Redis) بدل الذاكرة المحلية.
 */
export const createRateLimiter = (options: RateLimitOptions) => {
  const buckets = new Map<string, Bucket>();
  const maxKeys = options.maxKeys ?? 50_000;
  const keyOf = options.keyGenerator ?? clientKey;
  const timer = setInterval(() => {
    const now = Date.now();
    for (const [key, bucket] of buckets) if (bucket.resetAt <= now) buckets.delete(key);
  }, Math.min(options.windowMs, 60_000));
  (timer as unknown as { unref?: () => void }).unref?.();

  return (req: Request, res: Response, next: NextFunction) => {
    const key = keyOf(req, res);
    const now = Date.now();
    let bucket = buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      if (!bucket && buckets.size >= maxKeys) {
        // الذاكرة ممتلئة: نحذف أقدم مفتاح بدل النمو بلا حد.
        const oldest = buckets.keys().next().value;
        if (oldest !== undefined) buckets.delete(oldest);
      }
      bucket = { count: 0, resetAt: now + options.windowMs };
      buckets.set(key, bucket);
    }
    bucket.count += 1;
    const remaining = Math.max(0, options.max - bucket.count);
    const resetSeconds = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
    res.setHeader('RateLimit-Policy', `${options.max};w=${Math.round(options.windowMs / 1000)}${options.name ? `;name="${options.name}"` : ''}`);
    res.setHeader('RateLimit', `limit=${options.max}, remaining=${remaining}, reset=${resetSeconds}`);
    if (bucket.count > options.max) {
      res.setHeader('Retry-After', String(resetSeconds));
      return res.status(429).json({ error: options.message || 'عدد الطلبات كبير جداً. حاول بعد قليل.' });
    }
    return next();
  };
};

/* ───────────────────────── الحماية من القوة الغاشمة ───────────────────────── */

interface FailureRecord { failures: number; firstFailureAt: number; lockedUntil: number; lockouts: number }

export interface BruteForceOptions {
  /** عدد المحاولات الفاشلة المسموح بها داخل النافذة قبل الحظر */
  freeAttempts?: number;
  /** نافذة عدّ المحاولات الفاشلة */
  windowMs?: number;
  /** مدة أول حظر، وتتضاعف مع كل حظر لاحق */
  baseLockMs?: number;
  /** أقصى مدة حظر */
  maxLockMs?: number;
  /** أساس التأخير التصاعدي قبل الرد على محاولة فاشلة */
  baseDelayMs?: number;
  /** أقصى تأخير (يبقى صغيراً حتى لا يتحول إلى وسيلة لحجز الاتصالات) */
  maxDelayMs?: number;
  maxKeys?: number;
}

/**
 * حارس القوة الغاشمة: تأخير تصاعدي لكل محاولة فاشلة، ثم حظر مؤقت يتضاعف (1د، 2د، 4د… حتى ساعة).
 * يُستعمل لمحاولات المصادقة الفاشلة (رمز Firebase غير صالح أو مزوّر).
 */
export const createBruteForceGuard = (options: BruteForceOptions = {}) => {
  const freeAttempts = options.freeAttempts ?? 5;
  const windowMs = options.windowMs ?? 15 * 60_000;
  const baseLockMs = options.baseLockMs ?? 60_000;
  const maxLockMs = options.maxLockMs ?? 60 * 60_000;
  const baseDelayMs = options.baseDelayMs ?? 250;
  const maxDelayMs = options.maxDelayMs ?? 2_000;
  const maxKeys = options.maxKeys ?? 50_000;
  const records = new Map<string, FailureRecord>();

  const timer = setInterval(() => {
    const now = Date.now();
    for (const [key, record] of records) {
      if (record.lockedUntil <= now && now - record.firstFailureAt > Math.max(windowMs, maxLockMs)) records.delete(key);
    }
  }, 60_000);
  (timer as unknown as { unref?: () => void }).unref?.();

  return {
    /** عدد الثواني المتبقية في الحظر، أو 0 إن لم يكن المفتاح محظوراً */
    lockedFor(key: string): number {
      const record = records.get(key);
      if (!record) return 0;
      const left = record.lockedUntil - Date.now();
      return left > 0 ? Math.ceil(left / 1000) : 0;
    },
    /** تسجيل فشل؛ يعيد التأخير الواجب قبل الرد (ms) ومدة الحظر إن فُرض */
    fail(key: string): { delayMs: number; lockedForSeconds: number } {
      const now = Date.now();
      let record = records.get(key);
      if (!record || (now - record.firstFailureAt > windowMs && record.lockedUntil <= now)) {
        if (!record && records.size >= maxKeys) {
          const oldest = records.keys().next().value;
          if (oldest !== undefined) records.delete(oldest);
        }
        record = { failures: 0, firstFailureAt: now, lockedUntil: 0, lockouts: record?.lockouts ?? 0 };
        records.set(key, record);
      }
      record.failures += 1;
      const delayMs = Math.min(maxDelayMs, baseDelayMs * 2 ** Math.max(0, record.failures - 1));
      if (record.failures > freeAttempts) {
        const lockMs = Math.min(maxLockMs, baseLockMs * 2 ** record.lockouts);
        record.lockouts += 1;
        record.lockedUntil = now + lockMs;
        record.failures = 0;
        record.firstFailureAt = now;
        return { delayMs, lockedForSeconds: Math.ceil(lockMs / 1000) };
      }
      return { delayMs, lockedForSeconds: 0 };
    },
    /** نجاح المصادقة يمسح العداد */
    succeed(key: string): void {
      records.delete(key);
    },
  };
};

export type BruteForceGuard = ReturnType<typeof createBruteForceGuard>;

/* ───────────────────────────── مهلة الطلب ───────────────────────────── */

/** يرد 503 إذا لم ينتهِ معالج الطلب خلال المهلة (يحمي من الطلبات المعلقة واستنزاف الاتصالات). */
export const requestTimeout = (ms: number) => (_req: Request, res: Response, next: NextFunction) => {
  const timer = setTimeout(() => {
    if (!res.headersSent) {
      res.status(503).json({ error: 'استغرق الطلب وقتاً أطول من المسموح. حاول مرة أخرى.' });
    }
    // المعالج قد يكمل في الخلفية؛ نمنع محاولته الرد مرة ثانية (ERR_HTTP_HEADERS_SENT).
    res.json = (() => res) as Response['json'];
    res.send = (() => res) as Response['send'];
    res.status = (() => res) as Response['status'];
  }, ms);
  (timer as unknown as { unref?: () => void }).unref?.();
  const clear = () => clearTimeout(timer);
  res.once('finish', clear);
  res.once('close', clear);
  next();
};

/* ───────────────────────────── رسائل الخطأ ───────────────────────────── */

/** رسالة خطأ آمنة للعميل: تُزال المفاتيح والرموز والروابط الداخلية وتُقصّ */
export const publicError = (message: unknown, fallback = 'تعذر إكمال الطلب. حاول مرة أخرى لاحقاً.'): string => {
  const text = String(message ?? '').trim();
  if (!text) return fallback;
  const redacted = text
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, '[redacted]')
    .replace(/\b(sk|hf|key)[-_][A-Za-z0-9_-]{16,}/gi, '[redacted]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [redacted]')
    .replace(/([?&](?:key|api_key|token)=)[^&\s]+/gi, '$1[redacted]')
    .replace(/https?:\/\/(?:127\.0\.0\.1|localhost|10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)[^\s'"]*/gi, '[internal-url]')
    .replace(/\/(?:home|root|app|usr|var|Users)\/[^\s'"]+/g, '[path]');
  return redacted.length > 300 ? redacted.slice(0, 300) + '…' : redacted;
};

/** معالج أخطاء Express الأخير: يمنع تسريب تتبع المكدس ويحوّل أخطاء التحليل إلى 4xx واضحة. */
export const jsonErrorHandler = (error: any, _req: Request, res: Response, next: NextFunction) => {
  if (res.headersSent) return next(error);
  if (error?.type === 'entity.too.large') return res.status(413).json({ error: 'حجم الطلب أكبر من المسموح.' });
  if (error?.type === 'entity.parse.failed') return res.status(400).json({ error: 'صيغة JSON غير صالحة.' });
  if (error?.type === 'encoding.unsupported' || error?.type === 'charset.unsupported') return res.status(415).json({ error: 'ترميز الطلب غير مدعوم.' });
  console.error('[unhandled route error]', error instanceof Error ? error.message : error);
  return res.status(500).json({ error: 'خطأ داخلي في الخادم.' });
};
