import { parentPort, workerData } from 'node:worker_threads';
import { Buffer } from 'node:buffer';
import { readDocument } from './documentReader';

/** يُشغَّل في خيط منفصل: أي ملف خبيث يجمّد التحليل يُقتل بالمهلة دون أن يتوقف الخادم. */
const input = workerData as { bytes: Uint8Array; name: string; mime?: string };
try {
  const result = readDocument({ buffer: Buffer.from(input.bytes.buffer, input.bytes.byteOffset, input.bytes.byteLength), name: input.name, mime: input.mime });
  parentPort?.postMessage({ ok: true, result });
} catch (error) {
  parentPort?.postMessage({ ok: false, error: error instanceof Error ? error.message : 'تعذر قراءة الملف' });
}
