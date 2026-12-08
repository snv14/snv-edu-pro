import { Worker } from 'node:worker_threads';
import type { DocumentReadResult } from './documentReader';

/**
 * قراءة الوثائق في Worker Thread معزول (حماية من DoS):
 *  - مهلة زمنية: ملف مصمم لتجميد المحلل (ReDoS/حلقات) يُنهى بعد DOCUMENT_PARSE_TIMEOUT_MS.
 *  - حد ذاكرة للخيط: قنبلة ضغط لا تستنزف ذاكرة الخادم الرئيسي.
 *  - حد للتوازي وطابور محدود: الطلبات الزائدة تُرفض بـ 503 بدل تكديسها.
 */

export class DocumentParseError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

const intEnv = (name: string, fallback: number) => {
  const value = Number(process.env[name]);
  return Number.isInteger(value) && value > 0 ? value : fallback;
};

let active = 0;
const waiting: Array<() => void> = [];

const acquire = async () => {
  const maxWorkers = intEnv('DOCUMENT_PARSE_CONCURRENCY', 2);
  const maxQueue = intEnv('DOCUMENT_PARSE_QUEUE', 8);
  if (active < maxWorkers) { active += 1; return; }
  if (waiting.length >= maxQueue) throw new DocumentParseError('الخادم مشغول بقراءة ملفات أخرى. حاول بعد لحظات.', 503);
  await new Promise<void>((resolve) => waiting.push(resolve));
  active += 1;
};

const release = () => {
  active -= 1;
  waiting.shift()?.();
};

export async function readDocumentIsolated(input: { buffer: Buffer; name: string; mime?: string }): Promise<DocumentReadResult> {
  await acquire();
  try {
    return await new Promise<DocumentReadResult>((resolve, reject) => {
      const bytes = new Uint8Array(input.buffer.byteLength);
      bytes.set(input.buffer);
      const worker = new Worker(new URL('./documentWorker.ts', import.meta.url), {
        workerData: { bytes, name: input.name, mime: input.mime },
        transferList: [bytes.buffer],
        resourceLimits: { maxOldGenerationSizeMb: intEnv('DOCUMENT_PARSE_MAX_MEMORY_MB', 512) },
      });
      let settled = false;
      const finish = (fn: () => void) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        void worker.terminate();
        fn();
      };
      const timer = setTimeout(
        () => finish(() => reject(new DocumentParseError('استغرقت قراءة الملف وقتاً أطول من المسموح؛ قد يكون الملف تالفاً أو معقداً جداً.', 422))),
        intEnv('DOCUMENT_PARSE_TIMEOUT_MS', 20_000),
      );
      worker.once('message', (message: { ok: boolean; result?: DocumentReadResult; error?: string }) => {
        finish(() => (message.ok && message.result ? resolve(message.result) : reject(new DocumentParseError(message.error || 'تعذر قراءة الملف', 422))));
      });
      worker.once('error', (error) => {
        const outOfMemory = (error as NodeJS.ErrnoException)?.code === 'ERR_WORKER_OUT_OF_MEMORY';
        finish(() => reject(new DocumentParseError(outOfMemory ? 'الملف يتطلب ذاكرة أكبر من المسموح (قد يكون ملفاً مضغوطاً خبيثاً).' : 'تعذر قراءة الملف', 422)));
      });
      worker.once('exit', (code) => {
        finish(() => reject(new DocumentParseError(code === 0 ? 'تعذر قراءة الملف' : 'توقفت قراءة الملف بشكل غير متوقع.', 422)));
      });
    });
  } finally {
    release();
  }
}
