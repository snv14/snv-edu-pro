import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync, deflateSync } from 'node:zlib';
import express from 'express';
import type { AddressInfo } from 'node:net';
import { createBruteForceGuard, createRateLimiter, publicError, requestTimeout } from '../src/server/security';
import { createAuthMiddleware, resolveApiAuthMode, TokenRejectedError } from '../src/server/auth';
import { schemas, stripHtml, validateBody } from '../src/server/validation';
import { extractPdfText } from '../src/server/documentReader';
import { extractDocxText } from '../src/server/attachmentText';
import { readDocumentIsolated } from '../src/server/safeDocumentReader';
import { apiApp } from '../src/server/api';

const listen = async (app: express.Express) => {
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const { port } = server.address() as AddressInfo;
  return { base: `http://127.0.0.1:${port}`, close: () => new Promise<void>((resolve) => { server.closeAllConnections(); server.close(() => resolve()); }) };
};

test('حارس القوة الغاشمة: تأخير تصاعدي ثم حظر مؤقت يتضاعف', () => {
  const guard = createBruteForceGuard({ freeAttempts: 3, baseLockMs: 1_000, baseDelayMs: 100, maxDelayMs: 1_000 });
  const delays = [1, 2, 3].map(() => guard.fail('ip:1.2.3.4').delayMs);
  assert.deepEqual(delays, [100, 200, 400]);
  assert.equal(guard.lockedFor('ip:1.2.3.4'), 0);
  const fourth = guard.fail('ip:1.2.3.4');
  assert.equal(fourth.lockedForSeconds, 1);
  assert.ok(guard.lockedFor('ip:1.2.3.4') > 0);
  guard.succeed('ip:1.2.3.4');
  assert.equal(guard.lockedFor('ip:1.2.3.4'), 0);
});

test('المصادقة: وضع required يرفض الطلبات بلا رمز، ويحظر بعد رموز مزوّرة متكررة', async () => {
  const previous = process.env.FIREBASE_PROJECT_ID;
  process.env.FIREBASE_PROJECT_ID = 'demo-project';
  const guard = createBruteForceGuard({ freeAttempts: 2, baseDelayMs: 1, maxDelayMs: 1 });
  const app = express();
  app.use('/api', createAuthMiddleware({
    mode: () => 'required',
    guard,
    verifier: async (token) => {
      if (token === 'aaa.bbb.good') return { uid: 'teacher-1' };
      if (token === 'aaa.bbb.down') throw new Error('fetch failed');
      throw new TokenRejectedError('bad signature');
    },
  }));
  app.post('/api/gemini/generate', (_req, res) => res.json({ uid: res.locals.uid }));
  const { base, close } = await listen(app);
  try {
    const call = (auth?: string) => fetch(`${base}/api/gemini/generate`, { method: 'POST', headers: auth ? { Authorization: auth } : {} });
    assert.equal((await call()).status, 401);
    // عطل في جلب مفاتيح Google: 503 دون احتسابه محاولة فاشلة.
    for (let i = 0; i < 4; i++) assert.equal((await call('Bearer aaa.bbb.down')).status, 503);
    const ok = await call('Bearer aaa.bbb.good');
    assert.equal(ok.status, 200);
    assert.equal((await ok.json()).uid, 'teacher-1');
    assert.equal((await call('Bearer aaa.bbb.bad')).status, 401);
    assert.equal((await call('Bearer aaa.bbb.bad')).status, 401);
    const locked = await call('Bearer aaa.bbb.bad');
    assert.equal(locked.status, 429);
    assert.ok(locked.headers.get('retry-after'));
    // حتى الرمز الصحيح يُرفض أثناء الحظر.
    assert.equal((await call('Bearer aaa.bbb.good')).status, 429);
  } finally {
    await close();
    if (previous === undefined) delete process.env.FIREBASE_PROJECT_ID; else process.env.FIREBASE_PROJECT_ID = previous;
  }
});

test('وضع المصادقة الافتراضي: required في الإنتاج مع Firebase، وoptional في التطوير', () => {
  const saved = { NODE_ENV: process.env.NODE_ENV, API_AUTH_MODE: process.env.API_AUTH_MODE, FIREBASE_PROJECT_ID: process.env.FIREBASE_PROJECT_ID };
  try {
    delete process.env.API_AUTH_MODE;
    process.env.FIREBASE_PROJECT_ID = 'demo';
    process.env.NODE_ENV = 'production';
    assert.equal(resolveApiAuthMode(), 'required');
    process.env.NODE_ENV = 'development';
    assert.equal(resolveApiAuthMode(), 'optional');
    process.env.API_AUTH_MODE = 'off';
    assert.equal(resolveApiAuthMode(), 'off');
  } finally {
    for (const [key, value] of Object.entries(saved)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
  }
});

test('محدد المعدّل يستعمل UID للمستخدم الموثق ويرسل ترويسات RateLimit', async () => {
  const app = express();
  app.use((req, res, next) => { res.locals.uid = String(req.headers['x-test-uid'] || '') || undefined; next(); });
  app.use('/api', createRateLimiter({ windowMs: 60_000, max: 1, name: 'test' }));
  app.get('/api/x', (_req, res) => res.sendStatus(200));
  const { base, close } = await listen(app);
  try {
    const first = await fetch(`${base}/api/x`, { headers: { 'x-test-uid': 'a' } });
    assert.equal(first.status, 200);
    assert.match(first.headers.get('ratelimit') || '', /remaining=0/);
    assert.equal((await fetch(`${base}/api/x`, { headers: { 'x-test-uid': 'a' } })).status, 429);
    // مستخدم آخر من نفس IP له رصيده الخاص.
    assert.equal((await fetch(`${base}/api/x`, { headers: { 'x-test-uid': 'b' } })).status, 200);
  } finally {
    await close();
  }
});

test('مهلة الطلب ترد 503 ولا تسمح للمعالج بالرد مرة ثانية', async () => {
  const app = express();
  app.use(requestTimeout(50));
  app.get('/slow', async (_req, res) => {
    await new Promise((resolve) => setTimeout(resolve, 150));
    res.json({ late: true });
  });
  const { base, close } = await listen(app);
  try {
    const response = await fetch(`${base}/slow`);
    assert.equal(response.status, 503);
    await new Promise((resolve) => setTimeout(resolve, 150));
  } finally {
    await close();
  }
});

test('التحقق من المدخلات: يرفض الأنواع الخاطئة وينزع وسوم HTML من العناوين', async () => {
  assert.equal(stripHtml('<img src=x onerror=alert(1)>درس <b>الهضم</b><script>alert(1)</script>'), 'درس الهضم');
  assert.equal(stripHtml('a < b & c'), 'a < b & c');

  const app = express();
  app.use(express.json());
  app.post('/api/agent/read', validateBody(schemas.agentRead), (req, res) => res.json(req.body));
  const { base, close } = await listen(app);
  try {
    const post = (body: unknown, type = 'application/json') => fetch(`${base}/api/agent/read`, { method: 'POST', headers: { 'Content-Type': type }, body: typeof body === 'string' ? body : JSON.stringify(body) });
    const bad = await post({ name: { $ne: 1 }, text: 'x' });
    assert.equal(bad.status, 400);
    assert.equal((await bad.json()).code, 'INVALID_INPUT');
    assert.equal((await post({ dataUrl: 'javascript:alert(1)' })).status, 400);
    assert.equal((await post({ memory: new Array(31).fill({}) })).status, 400);
    assert.equal((await post('text=1', 'text/plain')).status, 415);
    const cleaned = await post({ name: '<svg onload=alert(1)>ورقة.pdf', text: 'نص', memory: [{ title: '<script>x</script>فرض' }] });
    assert.equal(cleaned.status, 200);
    const body = await cleaned.json();
    assert.equal(body.name, 'ورقة.pdf');
    assert.equal(body.memory[0].title, 'فرض');
  } finally {
    await close();
  }
});

test('الخادم: JSON تالف أو حجم زائد يعيد رسالة مختصرة دون تتبع المكدس', async () => {
  const { base, close } = await listen(apiApp as express.Express);
  try {
    const broken = await fetch(`${base}/api/knowledge/search`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"query":' });
    assert.equal(broken.status, 400);
    const text = await broken.text();
    assert.doesNotMatch(text, /at .*\(|node_modules|SyntaxError/);
    // النقاط الصغيرة لا تقبل أجساماً كبيرة.
    const huge = await fetch(`${base}/api/ai/providers`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ x: 'a'.repeat(200_000) }) });
    assert.equal(huge.status, 413);
  } finally {
    await close();
  }
});

test('رسائل الخطأ العامة تحجب المفاتيح والعناوين الداخلية', () => {
  const message = publicError('failed key=AIzaSyA1234567890abcdefghijklmnop at http://127.0.0.1:9000/x Bearer abc.def.ghi /home/app/server.ts');
  assert.doesNotMatch(message, /AIza|127\.0\.0\.1|abc\.def|\/home\//);
});

const zipWithEntry = (name: string, content: Buffer) => {
  const data = deflateRawSync(content);
  const nameBuffer = Buffer.from(name);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(8, 8); local.writeUInt32LE(data.length, 18); local.writeUInt32LE(content.length, 22); local.writeUInt16LE(nameBuffer.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(8, 10); central.writeUInt32LE(data.length, 20); central.writeUInt32LE(content.length, 24); central.writeUInt16LE(nameBuffer.length, 28); central.writeUInt32LE(0, 42);
  const centralOffset = local.length + nameBuffer.length + data.length;
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10); end.writeUInt32LE(central.length + nameBuffer.length, 12); end.writeUInt32LE(centralOffset, 16);
  return Buffer.concat([local, nameBuffer, data, central, nameBuffer, end]);
};

test('قنبلة ضغط DOCX لا تُفك بلا حد', () => {
  const bomb = zipWithEntry('word/document.xml', Buffer.alloc(64 * 1024 * 1024, 0x41)); // 64MB → بضعة KB مضغوطة
  assert.ok(bomb.length < 200_000);
  const started = Date.now();
  assert.equal(extractDocxText(bomb.toString('base64')), '');
  assert.ok(Date.now() - started < 5_000);
});

test('PDF مصمم بلا endobj يُحلل في زمن خطي، وتيار مضغوط ضخم لا يُفك كاملاً', () => {
  const evil = Buffer.from('%PDF-1.4\n' + '1 0 obj '.repeat(400_000), 'latin1');
  const started = Date.now();
  extractPdfText(evil);
  assert.ok(Date.now() - started < 3_000, 'PDF parsing must stay linear');

  const huge = deflateSync(Buffer.alloc(80 * 1024 * 1024, 0x20));
  const pdf = Buffer.concat([
    Buffer.from(`%PDF-1.4\n1 0 obj\n<< /Length ${huge.length} /Filter /FlateDecode >>\nstream\n`, 'latin1'),
    huge,
    Buffer.from('\nendstream\nendobj\n%%EOF', 'latin1'),
  ]);
  assert.doesNotThrow(() => extractPdfText(pdf));
});

test('القراءة المعزولة في Worker تعمل وتعيد النص', async () => {
  const result = await readDocumentIsolated({ buffer: Buffer.from('نص تجريبي للوثيقة'), name: 'a.txt', mime: 'text/plain' });
  assert.match(result.text, /نص تجريبي/);
});

test('مرفق DOCX في المساعد الذكي يُقرأ في Worker دون تجميد خيط الخادم', async () => {
  const originalFetch = globalThis.fetch;
  const keys = ['AI_PROVIDER', 'AI_PROVIDER_FALLBACKS', 'OPENAI_API_KEY', 'OPENAI_BASE_URL', 'GEMINI_API_KEY', 'GOOGLE_API_KEY', 'ANTHROPIC_API_KEY', 'HF_TOKEN', 'NOTEBOOKLM_BRIDGE_URL'];
  const previous = new Map(keys.map(key => [key, process.env[key]]));
  for (const key of keys) delete process.env[key];
  process.env.AI_PROVIDER = 'openai';
  process.env.AI_PROVIDER_FALLBACKS = 'openai';
  process.env.OPENAI_API_KEY = 'test-only';
  process.env.OPENAI_BASE_URL = 'https://provider.example/chat';
  let prompt = '';
  globalThis.fetch = (async (input: any, init: any) => {
    if (String(input) === process.env.OPENAI_BASE_URL) {
      prompt = JSON.parse(init.body).messages.map((message: { content: string }) => message.content).join('\n');
      return new Response(JSON.stringify({ choices: [{ message: { content: 'تمت القراءة.' } }] }));
    }
    return originalFetch(input, init);
  }) as typeof fetch;
  // ~16MB من XML تُضغط إلى بضع عشرات KB: فكها وتحويلها كان يجمّد الخيط الرئيسي ثوانيَ.
  const unit = '<w:p><w:r><w:t>&#1575;</w:t></w:r><w:tab/></w:p>';
  const head = '<w:p><w:r><w:t>عبارة-مميزة-للاختبار</w:t></w:r></w:p>';
  const xml = Buffer.from(head + unit.repeat(Math.floor((16 * 1024 * 1024 - 1024) / unit.length)));
  const docx = zipWithEntry('word/document.xml', xml);
  assert.ok(docx.length < 200_000);
  const mime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  const { base, close } = await listen(apiApp);
  let maxGap = 0;
  let last = Date.now();
  const ticker = setInterval(() => { const now = Date.now(); maxGap = Math.max(maxGap, now - last); last = now; }, 10);
  try {
    const response = await originalFetch(`${base}/api/gemini/smart-assistant`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      // أربعة مرفقات (الحد الأقصى): كانت تُعالج دفعة واحدة متزامنة فيتراكم التجميد.
      body: JSON.stringify({ question: 'لخص الملف', attachments: [1, 2, 3, 4].map(index => ({ name: `درس-${index}.docx`, mimeType: mime, dataUrl: `data:${mime};base64,${docx.toString('base64')}` })) }),
    });
    assert.equal(response.status, 200);
    assert.match(prompt, /عبارة-مميزة-للاختبار/);
    assert.ok(maxGap < 2_000, `event loop blocked for ${maxGap}ms`);

    const broken = await originalFetch(`${base}/api/gemini/smart-assistant`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: 'لخص الملف', attachments: [{ name: 'تالف.docx', mimeType: mime, dataUrl: `data:${mime};base64,${Buffer.from('ليس ملفاً مضغوطاً').toString('base64')}` }] }),
    });
    assert.equal(broken.status, 400);
    assert.match((await broken.json()).error, /تعذر قراءة نص ملف Word/);
  } finally {
    clearInterval(ticker);
    await close();
    globalThis.fetch = originalFetch;
    for (const [key, value] of previous) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
  }
});
