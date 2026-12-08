import type { NextFunction, Request, Response } from 'express';
import { createRemoteJWKSet, errors as joseErrors, jwtVerify, type JWTPayload } from 'jose';
import { clientKey, createBruteForceGuard, type BruteForceGuard } from './security';

/**
 * التحقق من رمز Firebase ID Token على الخادم (بدون حساب خدمة وبدون صلاحيات على قاعدة البيانات):
 * يُتحقق من التوقيع RS256 بمفاتيح Google العامة، ومن المُصدِر والجمهور (معرّف المشروع) والصلاحية.
 *
 * الأوضاع (API_AUTH_MODE):
 *   required  → نقاط الذكاء الاصطناعي المكلفة ترفض أي طلب بلا رمز صالح (401).
 *   optional  → يُقبل الطلب بلا رمز، لكن الرمز إن أُرسل يجب أن يكون صالحاً، ويُستعمل UID لتحديد المعدّل.
 *   off       → لا تحقق (للتطوير المحلي فقط).
 * الافتراضي: required في الإنتاج عند ضبط Firebase، وoptional في غير ذلك.
 */

export type ApiAuthMode = 'required' | 'optional' | 'off';

const FIREBASE_JWKS_URL = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';

export const firebaseProjectId = (): string =>
  String(process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || '').trim();

export const resolveApiAuthMode = (): ApiAuthMode => {
  const configured = String(process.env.API_AUTH_MODE || '').trim().toLowerCase();
  if (configured === 'required' || configured === 'optional' || configured === 'off') return configured;
  return process.env.NODE_ENV === 'production' && firebaseProjectId() ? 'required' : 'optional';
};

let jwks: ReturnType<typeof createRemoteJWKSet> | null = null;
const getJwks = () => {
  jwks ??= createRemoteJWKSet(new URL(FIREBASE_JWKS_URL), { timeoutDuration: 5_000, cooldownDuration: 30_000, cacheMaxAge: 6 * 60 * 60_000 });
  return jwks;
};

export interface VerifiedUser { uid: string; email?: string; emailVerified?: boolean }

export type TokenVerifier = (token: string, projectId: string) => Promise<VerifiedUser>;

/** الرمز نفسه مرفوض (توقيع/صلاحية/جمهور خاطئ) — يُحتسب محاولة فاشلة. */
export class TokenRejectedError extends Error {}

/** أخطاء البنية التحتية (تعذر جلب مفاتيح Google) لا تُحتسب على المستخدم حتى لا يُحظر الأساتذة أثناء عطل خارجي. */
const INFRA_CODES = new Set(['ERR_JWKS_TIMEOUT', 'ERR_JWKS_INVALID']);

export const verifyFirebaseIdToken: TokenVerifier = async (token, projectId) => {
  let payload: JWTPayload;
  try {
    ({ payload } = await jwtVerify(token, getJwks(), {
      issuer: `https://securetoken.google.com/${projectId}`,
      audience: projectId,
      algorithms: ['RS256'],
      clockTolerance: 30,
      maxTokenAge: '2h',
    }));
  } catch (error) {
    if (error instanceof joseErrors.JOSEError && !INFRA_CODES.has(error.code)) throw new TokenRejectedError(error.code);
    throw error; // عطل شبكة/مفاتيح: يُعاد 503 دون عقوبة
  }
  const claims = payload as JWTPayload & { auth_time?: number; email?: string; email_verified?: boolean };
  if (typeof claims.sub !== 'string' || !claims.sub || claims.sub.length > 128) throw new TokenRejectedError('invalid subject');
  if (typeof claims.auth_time !== 'number' || claims.auth_time * 1000 > Date.now() + 30_000) throw new TokenRejectedError('invalid auth_time');
  return { uid: claims.sub, email: claims.email, emailVerified: claims.email_verified };
};

const bearerToken = (req: Request): string | null => {
  const header = req.headers.authorization;
  if (typeof header !== 'string') return null;
  const match = /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/.exec(header.trim());
  return match && match[1].length <= 4096 ? match[1] : null;
};

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export interface AuthMiddlewareOptions {
  /** هل تتطلب هذه النقطة رمزاً صالحاً في وضع "required"؟ (افتراضياً نعم) */
  require?: boolean | ((req: Request) => boolean);
  mode?: () => ApiAuthMode;
  verifier?: TokenVerifier;
  guard?: BruteForceGuard;
}

/** حارس مشترك: كل محاولات الرموز المزوّرة/المنتهية تُحتسب على نفس عنوان IP عبر جميع النقاط. */
const sharedGuard = createBruteForceGuard();

export const createAuthMiddleware = (options: AuthMiddlewareOptions = {}) => {
  const modeOf = options.mode ?? resolveApiAuthMode;
  const verifier = options.verifier ?? verifyFirebaseIdToken;
  const guard = options.guard ?? sharedGuard;

  return async (req: Request, res: Response, next: NextFunction) => {
    const mode = modeOf();
    if (mode === 'off') return next();

    // المفتاح هنا هو IP دائماً (لا UID قبل التحقق).
    const ipKey = clientKey(req);
    const locked = guard.lockedFor(ipKey);
    if (locked > 0) {
      res.setHeader('Retry-After', String(locked));
      return res.status(429).json({ error: 'محاولات مصادقة فاشلة كثيرة. حاول بعد قليل.', code: 'AUTH_LOCKED' });
    }

    const token = bearerToken(req);
    const requirement = typeof options.require === 'function' ? options.require(req) : options.require !== false;
    const mustAuthenticate = mode === 'required' && requirement;
    if (!token) {
      if (req.headers.authorization) {
        // ترويسة موجودة لكن بصيغة غير صالحة: تُحتسب محاولة فاشلة.
        const { delayMs } = guard.fail(ipKey);
        await wait(delayMs);
        return res.status(401).json({ error: 'رمز الدخول غير صالح.', code: 'AUTH_INVALID' });
      }
      if (mustAuthenticate) {
        return res.status(401).json({ error: 'سجّل الدخول بحسابك لاستعمال ميزات الذكاء الاصطناعي.', code: 'AUTH_REQUIRED' });
      }
      return next();
    }

    const projectId = firebaseProjectId();
    if (!projectId) {
      if (mustAuthenticate) return res.status(503).json({ error: 'المصادقة غير مهيأة على الخادم.', code: 'AUTH_NOT_CONFIGURED' });
      return next();
    }

    try {
      const user = await verifier(token, projectId);
      guard.succeed(ipKey);
      res.locals.uid = user.uid;
      res.locals.user = user;
      return next();
    } catch (error) {
      if (!(error instanceof TokenRejectedError)) {
        console.warn('[auth] token verification unavailable:', error instanceof Error ? error.message : error);
        return res.status(503).json({ error: 'تعذر التحقق من جلسة الدخول مؤقتاً. حاول بعد قليل.', code: 'AUTH_UNAVAILABLE' });
      }
      const { delayMs, lockedForSeconds } = guard.fail(ipKey);
      await wait(delayMs);
      if (lockedForSeconds > 0) {
        res.setHeader('Retry-After', String(lockedForSeconds));
        return res.status(429).json({ error: 'محاولات مصادقة فاشلة كثيرة. حاول بعد قليل.', code: 'AUTH_LOCKED' });
      }
      return res.status(401).json({ error: 'انتهت صلاحية جلسة الدخول أو الرمز غير صالح. أعد تسجيل الدخول.', code: 'AUTH_INVALID' });
    }
  };
};
