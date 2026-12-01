import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PlatformNavigationDrawer } from '../src/components/PlatformNavigationDrawer';

const config = {
  level: '1am',
  schoolName: 'متوسطة الرائد',
  directorate: 'تيارت',
  teacherName: 'أستاذ العلوم',
  schoolYear: '2026-2027',
  memoNumber: '1',
  principalName: '',
  signDate: '',
  teacherStamp: null,
} as any;

const baseProps = {
  onClose: () => {},
  activeSection: 'home',
  onNavigate: () => {},
  onOpenTimetable: () => {},
  onOpenInfoModal: () => {},
  config,
};

test('sidebar variant renders only the blue icon rail with all platform icons and no legacy inner panel', () => {
  const html = renderToStaticMarkup(
    React.createElement(PlatformNavigationDrawer, { ...baseProps, isOpen: false, variant: 'sidebar' })
  );

  // The old-design duplicate inner sidebar must be gone entirely.
  assert.equal(html.includes('overview-sidebar__panel'), false, 'Legacy inner sidebar panel must be removed');

  // The blue rail itself must be present.
  assert.ok(html.includes('overview-rail'), 'Blue icon rail must be rendered');
  assert.ok(html.includes('platform-home-navigation'), 'Sidebar root id must be present');

  // All platform icons / labels must be present with tooltips.
  const expectedLabels = [
    'الرئيسية والمخبر',
    'السنة الأولى متوسط',
    'السنة الثانية متوسط',
    'السنة الثالثة متوسط',
    'السنة الرابعة متوسط',
    'الدفتر اليومي',
    'استعمال الزمن',
    'الموارد التعليمية',
    'التقويم والمصحح الذكي',
    'المساعد الذكي',
    'إعدادات الحساب والخاتم',
    'حول المنصة',
    'دليل المنصة',
    'تواصل معنا',
  ];
  for (const label of expectedLabels) {
    assert.ok(html.includes(label), `Rail must include: ${label}`);
    assert.ok(html.includes(`data-tooltip="${label}"`), `Rail must expose tooltip for: ${label}`);
  }

  // Level badges 1م–4م must be present.
  for (const badge of ['1م', '2م', '3م', '4م']) {
    assert.ok(html.includes(`overview-rail__badge">${badge}<`), `Rail must include badge: ${badge}`);
  }

  // Active section must be marked for accessibility.
  assert.ok(html.includes('aria-current="page"'), 'Active rail button must carry aria-current="page"');
});

test('sidebar rail marks timetable active only when logbook timetable is open', () => {
  const html = renderToStaticMarkup(
    React.createElement(PlatformNavigationDrawer, {
      ...baseProps,
      isOpen: false,
      variant: 'sidebar',
      activeSection: 'logbook',
      isTimetableActive: true,
    })
  );
  assert.ok(html.includes('استعمال الزمن'), 'Timetable icon must be rendered');
  // The timetable button (not the logbook button) should be the current page.
  const timetableIdx = html.indexOf('aria-label="استعمال الزمن"');
  assert.ok(timetableIdx !== -1, 'Timetable button must exist');
  assert.ok(
    html.slice(timetableIdx, timetableIdx + 400).includes('aria-current="page"'),
    'Timetable button must be marked current when isTimetableActive is true'
  );
});

test('drawer variant renders the mobile drawer only when open', () => {
  const openHtml = renderToStaticMarkup(
    React.createElement(PlatformNavigationDrawer, { ...baseProps, isOpen: true, variant: 'drawer' })
  );
  assert.ok(openHtml.includes('platform-nav-drawer'), 'Open drawer must render #platform-nav-drawer');
  assert.ok(openHtml.includes('الصفحة الرئيسية والمخبر'), 'Drawer must list home section');

  const closedHtml = renderToStaticMarkup(
    React.createElement(PlatformNavigationDrawer, { ...baseProps, isOpen: false, variant: 'drawer' })
  );
  assert.equal(closedHtml, '', 'Closed drawer must render nothing');
});

test('App shell reserves the blue rail gutter across all sections and print resets it', () => {
  const appSource = readFileSync(join(process.cwd(), 'src/App.tsx'), 'utf8');
  assert.ok(appSource.includes('has-blue-rail'), 'App shell must carry has-blue-rail');
  assert.ok(appSource.includes('variant="sidebar"'), 'App must mount the sidebar variant');
  // The sidebar must not be gated on the home section only.
  assert.equal(
    /activeSection === 'home'[^)]*PlatformNavigationDrawer|PlatformNavigationDrawer[^>]*activeSection === 'home'/.test(appSource),
    false,
    'Sidebar must render across all sections, not only home'
  );

  const css = readFileSync(join(process.cwd(), 'src/styles/dashboard.css'), 'utf8');
  const printBlock = css.slice(css.indexOf('@media print'));
  assert.ok(printBlock.includes('.has-blue-rail'), 'Print styles must reset has-blue-rail padding');
  assert.ok(printBlock.includes('padding-inline-start: 0'), 'Print styles must zero the rail gutter');
  assert.equal(css.includes('.overview-sidebar__panel'), false, 'Legacy inner panel styles must be removed');
});

test('rail uses light blue colours and shows tooltips in front of the rail, towards the page', () => {
  const css = readFileSync(join(process.cwd(), 'src/styles/dashboard.css'), 'utf8');
  const railBlock = css.slice(css.indexOf('.overview-rail {'), css.indexOf('@media (min-width: 1200px) and (max-width: 1399px)'));
  for (const colour of ['#3b8fe6', '#6bb4f7', '#ffffff']) {
    assert.ok(railBlock.toLowerCase().includes(colour), `Rail must use light blue colour ${colour}`);
  }
  assert.equal(/#006233|#d21034/i.test(railBlock), false, 'Flag colours must be removed from the rail');
  assert.equal(/#1d3155|#0d1834/i.test(railBlock), false, 'Old dark navy rail colours must not return');
  // Tooltip must open to the left of the rail (into the page), not behind it / off-screen on the right.
  const tooltip = railBlock.slice(railBlock.indexOf('[data-tooltip]::after'));
  assert.ok(/right:\s*calc\(100% \+ \d+px\)/.test(tooltip), 'Tooltip must be placed in front of the rail');
  assert.equal(/inset-inline-end:\s*calc\(100%/.test(tooltip), false, 'Tooltip must not be placed behind the rail');
});
