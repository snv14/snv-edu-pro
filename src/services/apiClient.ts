/**
 * عميل موحد لنقاط الخادم: يرفق رمز Firebase ID Token للمستخدم المسجل (Authorization: Bearer)
 * حتى يتحقق الخادم من هويته ويطبق الحدود لكل مستخدم.
 * لا يستورد Firebase مباشرة: مزود الرمز يُسجَّل من AuthProvider (يبقى الملف قابلاً للاختبار في Node).
 */

type TokenProvider = () => Promise<string | null | undefined>;

let tokenProvider: TokenProvider | null = null;

export const setApiTokenProvider = (provider: TokenProvider | null): void => {
  tokenProvider = provider;
};

const currentToken = async (): Promise<string | null> => {
  if (!tokenProvider) return null;
  try {
    return (await tokenProvider()) || null;
  } catch {
    return null;
  }
};

/** fetch لنقاط /api مع رمز الدخول إن وُجد. يقبل نفس معاملات fetch. */
export async function apiFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const token = await currentToken();
  if (!token) return fetch(input, init);
  const headers = new Headers(init.headers || {});
  if (!headers.has('Authorization')) headers.set('Authorization', `Bearer ${token}`);
  return fetch(input, { ...init, headers });
}
