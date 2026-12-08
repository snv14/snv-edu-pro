import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

/**
 * حارس الحزمة الأولية: مكتبة docx (~675KB قبل التصغير) لا تلزم إلا عند تصدير Word،
 * فيجب ألا يصل إليها أي استيراد ثابت ابتداءً من نقطة دخول المنصة (src/main.tsx).
 * الاستيرادات الديناميكية import() واستيرادات الأنواع فقط (import type) لا تُدخلها في الحزمة الأولية.
 */

const ROOT = process.cwd();
const ENTRY = path.join(ROOT, 'src', 'main.tsx');
const CODE_EXTENSIONS = ['.ts', '.tsx', '.js', '.jsx', '.mjs'];

const STATIC_FROM = /^[ \t]*(import|export)\s+(type\s+)?([^'"`;]*?)\s*from\s*['"]([^'"]+)['"]/gm;
const SIDE_EFFECT = /^[ \t]*import\s*['"]([^'"]+)['"]/gm;

/** هل كل المحدِّدات داخل { } أنواع فقط؟ (import { type A, type B } from ...) */
const onlyTypeSpecifiers = (clause: string): boolean => {
  const trimmed = clause.trim();
  if (!trimmed.startsWith('{') || !trimmed.endsWith('}')) return false;
  const parts = trimmed.slice(1, -1).split(',').map(part => part.trim()).filter(Boolean);
  return parts.length > 0 && parts.every(part => part.startsWith('type '));
};

export function staticSpecifiers(source: string): string[] {
  const found: string[] = [];
  for (const match of source.matchAll(STATIC_FROM)) {
    const [, , typeOnly, clause, specifier] = match;
    if (typeOnly || onlyTypeSpecifiers(clause)) continue;
    found.push(specifier);
  }
  for (const match of source.matchAll(SIDE_EFFECT)) found.push(match[1]);
  return found;
}

const resolveLocal = (from: string, specifier: string): string | null => {
  const base = specifier.startsWith('@/')
    ? path.join(ROOT, 'src', specifier.slice(2))
    : path.resolve(path.dirname(from), specifier);
  const candidates = [
    base,
    ...CODE_EXTENSIONS.map(ext => base + ext),
    ...CODE_EXTENSIONS.map(ext => path.join(base, `index${ext}`)),
  ];
  return candidates.find(file => existsSync(file) && statSync(file).isFile() && CODE_EXTENSIONS.includes(path.extname(file))) ?? null;
};

/** يعيد سلسلة الاستيراد الثابتة من نقطة الدخول إلى الحزمة المطلوبة، أو null إن لم تكن قابلة للوصول. */
function findStaticChain(entry: string, forbiddenPackage: string): string[] | null {
  const parent = new Map<string, string | null>([[entry, null]]);
  const queue = [entry];
  while (queue.length) {
    const file = queue.shift()!;
    for (const specifier of staticSpecifiers(readFileSync(file, 'utf8'))) {
      const isLocal = specifier.startsWith('.') || specifier.startsWith('@/');
      if (!isLocal) {
        if (specifier === forbiddenPackage || specifier.startsWith(`${forbiddenPackage}/`)) {
          const chain = [specifier];
          for (let at: string | null = file; at; at = parent.get(at) ?? null) chain.unshift(path.relative(ROOT, at));
          return chain;
        }
        continue;
      }
      const resolved = resolveLocal(file, specifier);
      if (!resolved || parent.has(resolved)) continue;
      parent.set(resolved, file);
      queue.push(resolved);
    }
  }
  return null;
}

test('محلل الاستيراد: يميّز الاستيراد الثابت عن الديناميكي واستيراد الأنواع', () => {
  const source = [
    "import { TextRun } from 'docx';",
    "import type { CharacterSet } from 'docx';",
    "import { type A, type B } from 'docx';",
    'import {\n  x,\n  type Y,\n} from "./multi";',
    "export { z } from './reexport';",
    "import './side-effect.css';",
    "const lazy = () => import('./lazy');",
  ].join('\n');
  assert.deepEqual(staticSpecifiers(source), ['docx', './multi', './reexport', './side-effect.css']);
});

test('مكتبة docx لا تدخل الحزمة الأولية: لا مسار استيراد ثابت إليها من src/main.tsx', () => {
  assert.ok(existsSync(ENTRY), 'src/main.tsx must exist (entry in index.html)');
  const chain = findStaticChain(ENTRY, 'docx');
  assert.equal(chain, null, `docx أصبحت ضمن الحزمة الأولية عبر: ${chain?.join(' → ')}`);
});

test('الحارس فعّال: مصدّر Word نفسه يستورد docx استيراداً ثابتاً', () => {
  const chain = findStaticChain(path.join(ROOT, 'src', 'utils', 'docxExport.ts'), 'docx');
  assert.ok(chain && chain.at(-1) === 'docx');
});
