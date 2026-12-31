import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DailyLogbook } from '../src/components/DailyLogbook';

const schoolYear = '2026-2027';

test('the add-lesson control is a vertical bar and the old button text is gone', () => {
  const html = renderToStaticMarkup(
    React.createElement(DailyLogbook, {
      config: { teacherName: 'أستاذ العلوم', schoolName: 'متوسطة الرائد', directorate: 'تيارت', schoolYear, academicLevel: '1am', sections: '1م1' } as any,
      showToast: () => {},
    })
  );
  assert.ok(html.includes('writing-mode:vertical-rl'), 'the add-lesson control must be a vertical bar');
  assert.equal(html.includes('>إضافة حصة يدوياً<'), false, 'the old horizontal button label must be removed');
  assert.equal(html.includes('role="dialog"') && html.includes('aria-label="إضافة حصة أو تسجيل حالة"'), false, 'the panel stays closed until the bar is used');
});
