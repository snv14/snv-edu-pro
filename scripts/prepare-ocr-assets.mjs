#!/usr/bin/env node
/**
 * Copies the local OCR engine (tesseract.js + Arabic/French trained data) and the
 * PDF renderer worker from node_modules into `public/ocr/` so the browser reads
 * photographed or scanned exam papers fully offline — no CDN, no AI provider.
 * `public/ocr/` is generated (git-ignored) and recreated on install/build.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const NM = path.join(ROOT, 'node_modules');
const OUT = path.join(ROOT, 'public', 'ocr');

const FILES = [
  ['tesseract.js/dist/worker.min.js', 'worker.min.js'],
  ['tesseract.js-core/tesseract-core-lstm.wasm.js', 'core/tesseract-core-lstm.wasm.js'],
  ['tesseract.js-core/tesseract-core-simd-lstm.wasm.js', 'core/tesseract-core-simd-lstm.wasm.js'],
  ['tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js', 'core/tesseract-core-relaxedsimd-lstm.wasm.js'],
  ['@tesseract.js-data/ara/4.0.0_best_int/ara.traineddata.gz', 'lang/ara.traineddata.gz'],
  ['@tesseract.js-data/fra/4.0.0/fra.traineddata.gz', 'lang/fra.traineddata.gz'],
  ['pdfjs-dist/legacy/build/pdf.worker.min.mjs', 'pdf.worker.min.mjs'],
];

let copied = 0;
for (const [from, to] of FILES) {
  const source = path.join(NM, from);
  const target = path.join(OUT, to);
  try {
    const [src, dst] = await Promise.all([fs.stat(source), fs.stat(target).catch(() => null)]);
    if (dst && dst.size === src.size) continue;
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.copyFile(source, target);
    copied += 1;
  } catch (error) {
    console.warn(`[prepare-ocr-assets] skipped ${from}: ${error instanceof Error ? error.message : error}`);
  }
}
console.log(`[prepare-ocr-assets] public/ocr ready (${copied} file(s) updated).`);
