import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { createServer as createViteServer } from 'vite';
import { apiApp } from './src/server/api';
import { createRateLimiter, requestTimeout, securityHeaders } from './src/server/security';
import { createAuthMiddleware, resolveApiAuthMode } from './src/server/auth';
import { printEnvReport } from './src/server/env';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });
dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

import http from 'http';

function resolvePortAndHost() {
  const args = process.argv.slice(2);
  let cliPort: number | undefined;
  let cliHost: string | undefined;

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--port' && args[i + 1]) {
      const p = parseInt(args[i + 1], 10);
      if (!Number.isNaN(p) && p > 0) cliPort = p;
      i++;
    } else if (args[i].startsWith('--port=')) {
      const p = parseInt(args[i].split('=')[1], 10);
      if (!Number.isNaN(p) && p > 0) cliPort = p;
    } else if (args[i] === '--host' && args[i + 1]) {
      cliHost = args[i + 1];
      i++;
    } else if (args[i].startsWith('--host=')) {
      cliHost = args[i].split('=')[1];
    }
  }

  const isDev = process.env.NODE_ENV !== 'production';
  // In development within AI Studio, port 3000 is required
  const port = cliPort ?? (isDev ? 3000 : (process.env.PORT ? parseInt(process.env.PORT, 10) : 3000));
  const host = cliHost || process.env.HOST || '0.0.0.0';

  return { port, host };
}

const positiveInt = (value: string | undefined, fallback: number) => {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
};

/** نقاط الذكاء الاصطناعي المكلفة (تستهلك مفاتيح مدفوعة): مصادقة إلزامية في وضع required + حدود أشد. */
const AI_PATHS = ['/api/gemini/generate', '/api/gemini/smart-assistant', '/api/gemini/generate-pedagogical-note'];
/** نقاط تحليل الملفات محلياً (معالجة CPU ثقيلة) */
const PARSE_PATHS = ['/api/document', '/api/agent/read', '/api/correction'];

async function startServer() {
  printEnvReport();
  const app = express();
  app.disable('x-powered-by');
  if (process.env.TRUST_PROXY) app.set('trust proxy', Number(process.env.TRUST_PROXY) || 1);
  app.use(securityHeaders);

  const { port: PORT, host: HOST } = resolvePortAndHost();

  // 1) حد عام لكل الـ API حسب IP قبل أي معالجة (يشمل محاولات التحقق من الرموز).
  app.use('/api', createRateLimiter({
    windowMs: 60_000,
    max: positiveInt(process.env.API_RATE_LIMIT_PER_MINUTE, 120),
    name: 'api',
  }));

  // 2) مهلات زمنية: لا يبقى أي طلب معلقاً بلا نهاية (مهلة أطول لنقاط الذكاء الاصطناعي فقط).
  const aiPathSet = new Set(AI_PATHS);
  // توجيه Express غير حساس لحالة الأحرف ويتجاهل الشرطة الأخيرة؛ نطبّع المسار حتى لا يُتجاوز الشرط بـ /API/Gemini/generate/.
  const isAiPath = (req: express.Request) => aiPathSet.has((req.baseUrl + req.path).toLowerCase().replace(/\/+$/, ''));
  const aiTimeout = requestTimeout(positiveInt(process.env.AI_REQUEST_TIMEOUT_MS, 180_000));
  const apiTimeout = requestTimeout(positiveInt(process.env.API_REQUEST_TIMEOUT_MS, 60_000));
  app.use('/api', (req, res, next) => (isAiPath(req) ? aiTimeout : apiTimeout)(req, res, next));

  // 3) المصادقة (Firebase ID Token) + حظر تصاعدي للمحاولات الفاشلة. تُجرى قبل قراءة جسم الطلب.
  app.use('/api', createAuthMiddleware({
    require: (req) => req.method !== 'GET' && isAiPath(req),
  }));
  console.log(`[auth] API_AUTH_MODE=${resolveApiAuthMode()}`);

  // 4) حدود خاصة بكل مجموعة (مفتاحها UID إن كان المستخدم موثقاً، وإلا IP) قبل تحليل الأجسام الكبيرة.
  app.use(AI_PATHS, createRateLimiter({
    windowMs: 60_000,
    max: positiveInt(process.env.AI_RATE_LIMIT_PER_MINUTE, 20),
    name: 'ai-minute',
  }));
  app.use(AI_PATHS, createRateLimiter({
    windowMs: 60 * 60_000,
    max: positiveInt(process.env.AI_RATE_LIMIT_PER_HOUR, 200),
    name: 'ai-hour',
    message: 'بلغت الحد الأقصى لطلبات الذكاء الاصطناعي في الساعة. حاول لاحقاً.',
  }));
  app.use(PARSE_PATHS, createRateLimiter({
    windowMs: 60_000,
    max: positiveInt(process.env.PARSE_RATE_LIMIT_PER_MINUTE, 20),
    name: 'parse',
  }));
  app.use('/api/knowledge', createRateLimiter({
    windowMs: 60_000,
    max: positiveInt(process.env.KNOWLEDGE_RATE_LIMIT_PER_MINUTE, 60),
    name: 'knowledge',
  }));

  // Mount backend API router
  app.use(apiApp);

  const httpServer = http.createServer({ maxHeaderSize: 16 * 1024 }, app);
  // حماية من Slowloris والاتصالات المعلقة: مهلة استلام الترويسات، ومهلة استلام الطلب كاملاً.
  httpServer.headersTimeout = positiveInt(process.env.HTTP_HEADERS_TIMEOUT_MS, 20_000);
  httpServer.requestTimeout = positiveInt(process.env.HTTP_REQUEST_TIMEOUT_MS, 180_000);
  httpServer.keepAliveTimeout = 5_000;
  httpServer.maxHeadersCount = 100;
  httpServer.maxRequestsPerSocket = 1_000;

  if (process.env.NODE_ENV === 'production') {
    // Serve static assets from dist
    app.use(express.static(path.join(__dirname, 'dist'), { dotfiles: 'ignore', index: false, maxAge: '1h' }));

    app.get('*', (_req, res) => {
      res.sendFile(path.join(__dirname, 'dist', 'index.html'));
    });
  } else {
    // Development mode: mount Vite middleware for instant reload / SPA support
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR === 'true' ? false : { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  httpServer.listen(PORT, HOST, () => {
    console.log(`Server running at http://${HOST}:${PORT}`);
  });
}

process.on('uncaughtException', (err) => {
  console.error('[uncaughtException]', err);
});
process.on('unhandledRejection', (reason) => {
  console.error('[unhandledRejection]', reason);
});

startServer().catch((err) => {
  console.error('[startServer error]', err);
  process.exit(1);
});
