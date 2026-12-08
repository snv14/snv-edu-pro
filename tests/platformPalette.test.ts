import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8');

test('interface, side rail and pages share one blue palette', () => {
  const index = read('src/index.css');
  const theme = index.slice(index.indexOf('@theme {'), index.indexOf('}', index.indexOf('@theme {')));
  assert.match(theme, /--color-emerald-500: #3b8fe6;/, 'Brand 500 matches the light blue rail');
  assert.match(theme, /--color-emerald-600: #1f6fc9;/, 'Brand 600 matches the rail dark blue');

  const dashboard = read('src/styles/dashboard.css');
  assert.match(dashboard, /--rail-blue: #3b8fe6;/);
  assert.match(dashboard, /--rail-blue-dark: #1f6fc9;/);

  const sanitizer = read('src/utils/html2canvasSanitizer.ts');
  assert.match(sanitizer, /'--color-emerald-600': '#1f6fc9'/, 'PDF export uses the same palette as the screen');
});

test('legacy green brand colours no longer leak into interface components', () => {
  const legacy = /#(0e7a68|0a5f51|0b1f1c|064e3b|075e57|0b6455|0b5f51)\b/i;
  const keepTeal = new Set(['TealLogSheetTemplate.tsx', 'TeacherOfficialStamp.tsx', 'FlagRibbon.tsx', 'LogbookPrintBook.tsx']);
  const files = [
    'src/App.tsx',
    'src/index.css',
    'src/styles/dashboard.css',
    'src/styles/assistant.css',
    ...readdirSync('src/components').filter(f => f.endsWith('.tsx') && !keepTeal.has(f)).map(f => `src/components/${f}`),
  ];
  for (const f of files) {
    assert.equal(legacy.test(read(f)), false, `${f} still uses a legacy green brand colour`);
  }
  // User-selectable teal options (stamp colour, teal logbook template) are preserved.
  assert.match(read('src/components/AccountSettings.tsx'), /bg-teal-700/);
  // لوحة ألوان الختم انتقلت إلى المولّد الموحد (teacherStampSvg) ويبقى خيار teal في المكوّن.
  assert.match(read('src/components/TeacherOfficialStamp.tsx'), /'teal'/);
  assert.match(read('src/utils/teacherStampSvg.ts'), /teal:/);
});
