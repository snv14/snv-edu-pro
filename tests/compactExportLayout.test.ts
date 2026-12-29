import test from 'node:test';
import assert from 'node:assert/strict';
import { compactMemoExport, compactSheetExport } from '../src/utils/compactExportLayout';

test('compact memo spacing retains smaller padding and limits diagram size', () => {
  const cell = { style: {} };
  const image = { style: {} };
  const block = {
    style: {},
    querySelectorAll: (selector: string) => selector === '.memo-diagram-item' ? [1, 2] : [image],
  };
  const item = { style: {} };
  const root = {
    querySelectorAll: (selector: string) => selector === 'td, th' ? [cell]
      : selector === '.memo-diagram-block' ? [block] : [item],
  } as unknown as HTMLElement;
  const original = globalThis.getComputedStyle;
  globalThis.getComputedStyle = (() => ({ paddingTop: '1px', paddingBottom: '6px' })) as unknown as typeof getComputedStyle;
  try {
    compactMemoExport(root);
    assert.deepEqual(cell.style, { paddingTop: '1px', paddingBottom: '2px', lineHeight: '1.3' });
    assert.equal((image.style as Record<string, string>).maxHeight, '120px');
    assert.equal((item.style as Record<string, string>).justifyContent, 'flex-start');
    compactSheetExport(root);
    assert.equal((cell.style as Record<string, string>).paddingBottom, '3px');
  } finally {
    globalThis.getComputedStyle = original;
  }
});
