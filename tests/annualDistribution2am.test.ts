import test from 'node:test';
import assert from 'node:assert/strict';
import { OFFICIAL_2AM_DISTRIBUTION, OFFICIAL_1AM_DISTRIBUTION } from '../src/data/curriculum/officialAnnualDistributionData';
import { getDefaultCalendarSettings, recalculateDistributionRows } from '../src/utils/annualDistributionDateUtils';
import { annualDistributionVersion, migrateSecondYearDistribution, SECOND_YEAR_BACKUP_KEY } from '../src/utils/annualDistributionMigration';

const find = (month: string, week: number) => {
  const row = OFFICIAL_2AM_DISTRIBUTION.find(r => r.month === month && r.weekInMonth === week);
  assert.ok(row, `missing ${month} week ${week}`);
  return row;
};

test('the rebuilt second-year schedule follows the curriculum progression for 2026-2027 across two sessions', () => {
  assert.equal(OFFICIAL_2AM_DISTRIBUTION.length, 36);
  assert.ok(OFFICIAL_2AM_DISTRIBUTION.every(r => r.sourceYear === '2026-2027'));

  // الافتتاح والتقويم التشخيصي وعرض وضعية الانطلاق
  assert.equal(find('سبتمبر', 3).isIntroductory, true);
  assert.match(find('سبتمبر', 3).session1, /استقبال التلاميذ/);
  assert.match(find('سبتمبر', 3).session2, /تقويم تشخيصي/);
  assert.equal(find('سبتمبر', 4).isIntroductory, true);
  assert.match(find('سبتمبر', 4).session1, /طريقة العمل بالأفواج/);
  assert.match(find('سبتمبر', 4).session2, /وضعية الانطلاق للمقطع الأول/);

  // المقطع الأول: الوسط الحي
  assert.match(find('أكتوبر', 1).session1, /معاينة وسط حي/);
  assert.match(find('أكتوبر', 1).session2, /تصنيف أوساط حية مختلفة/);
  assert.match(find('أكتوبر', 2).session1, /وضع علاقات بين الكائنات الحية/);
  assert.match(find('أكتوبر', 3).session1, /الشبكة الغذائية/);
  assert.match(find('أكتوبر', 3).session2, /الكتلة الحية/);
  assert.match(find('أكتوبر', 4).session1, /المجتمع الحيواني/);

  // الفرض المحروس الأول وتصحيحه + الموارد 3 و4 و5
  assert.equal(find('نوفمبر', 1).isExam, false);
  assert.match(find('نوفمبر', 1).session1, /العوامل المناخية/);
  assert.equal(find('نوفمبر', 1).session2, 'الفرض المحروس الأول');
  assert.equal(find('نوفمبر', 2).isExam, false);
  assert.match(find('نوفمبر', 2).session1, /طبيعة التربة/);
  assert.equal(find('نوفمبر', 2).session2, 'تصحيح الفرض المحروس الأول');
  assert.match(find('نوفمبر', 3).session1, /مقاومة الكائنات الحية للتغيرات الموسمية/);
  assert.match(find('نوفمبر', 3).session2, /النظام البيئي/);
  assert.match(find('نوفمبر', 4).session1, /شروط توازن النظام البيئي/);
  assert.match(find('نوفمبر', 4).session2, /مكانة الإنسان في استقرار النظام البيئي/);

  // المقطع الثاني: توزع الكائنات الحية في أوساطها
  assert.match(find('جانفي', 1).session1, /وضعية انطلاق المقطع الثاني/);
  assert.match(find('جانفي', 1).session1, /تحت الترابية/);
  assert.match(find('جانفي', 1).session2, /للمجموع الخضري/);
  assert.match(find('جانفي', 2).session1, /أنماط التنفس/);
  assert.equal(find('جانفي', 3).session2, 'الفرض المحروس الثاني');
  assert.equal(find('جانفي', 4).session1, 'تصحيح الفرض المحروس الثاني');
  assert.match(find('جانفي', 4).session2, /التوزع الطبيعي للحيوانات/);
  assert.match(find('فيفري', 2).session2, /القفز/);
  assert.match(find('فيفري', 3).session1, /حصة إدماج كلي للمقطع الثاني/);
  assert.match(find('فيفري', 3).session2, /وضعية انطلاق المقطع الثالث/);

  // المقطع الثالث والرابع والخامس
  assert.match(find('فيفري', 4).session1, /استراتيجيات التكاثر/);
  assert.match(find('أفريل', 1).session1, /التكاثر الجنسي كوسيلة لإعمار الأوساط/);
  assert.match(find('أفريل', 1).session2, /دون تدخل نواتج التكاثر الجنسي/);
  assert.match(find('أفريل', 2).session1, /تأثير الإنسان على إعمار الأوساط/);
  assert.match(find('أفريل', 2).session2, /حصة إدماج كلي للمقطع الثالث/);
  assert.match(find('أفريل', 3).session1, /وضعية انطلاق المقطع الرابع/);
  assert.match(find('أفريل', 3).session2, /شروط الانتماء إلى نفس النوع/);
  assert.match(find('أفريل', 4).session1, /معايير التصنيف/);
  assert.equal(find('أفريل', 4).session2, 'الفرض المحروس الثالث');
  assert.match(find('ماي', 1).session1, /وضعية انطلاق المقطع الخامس/);
  assert.match(find('ماي', 1).session1, /شروط الاستحاثة/);
  assert.equal(find('ماي', 1).session2, 'تصحيح الفرض المحروس الثالث');
  assert.match(find('ماي', 2).session1, /مكانة المستحاثات في تصور الأوساط القديمة/);
  assert.match(find('ماي', 2).session2, /مسؤولية الإنسان في تغيرات المحيط/);
  assert.match(find('ماي', 3).session1, /حصة إدماج كلي للمقطعين الرابع والخامس/);
  assert.equal(find('ماي', 4).percent, '100%');
});

test('2026-2027 holiday spans, trimester exams, and mixed correction/lesson rows are accurate', () => {
  const autumn = OFFICIAL_2AM_DISTRIBUTION.find(r => r.dates.startsWith('2026-11-01'))!;
  assert.equal(autumn.isHoliday, true);
  assert.match(autumn.holidayLabel!, /29 أكتوبر 2026.*08 نوفمبر 2026/);

  for (const week of [3, 4]) {
    assert.equal(find('ديسمبر', week).isHoliday, true);
    assert.match(find('ديسمبر', week).holidayLabel!, /17 ديسمبر 2026.*03 جانفي 2027/);
  }
  for (const week of [4, 5]) {
    assert.equal(find('مارس', week).isHoliday, true);
    assert.match(find('مارس', week).holidayLabel!, /18 مارس 2027.*04 أفريل 2027/);
  }

  assert.equal(find('ديسمبر', 1).isExam, true);
  assert.match(find('ديسمبر', 1).session1, /06 إلى 10 ديسمبر 2026/);
  assert.equal(find('مارس', 2).isExam, true);
  assert.match(find('مارس', 2).session1, /07 إلى 11 مارس 2027/);
  assert.equal(find('ماي', 4).isExam, true);
  assert.match(find('ماي', 4).session1, /23 إلى 27 ماي 2027/);

  // صفوف تصحيح الاختبار مدمجة مع حصة بيداغوجية وليست محجوبة كصف اختبار كامل
  assert.equal(find('ديسمبر', 2).isExam, false);
  assert.equal(find('ديسمبر', 2).session1, 'تصحيح الاختبار الأول');
  assert.match(find('ديسمبر', 2).session2, /حصة إدماج كلي للمقطع الأول/);

  assert.equal(find('مارس', 3).isExam, false);
  assert.equal(find('مارس', 3).session1, 'تصحيح الاختبار الثاني');
  assert.match(find('مارس', 3).session2, /غزو الحيوانات للأوساط/);
});

test('recalculation never invents dates or moves the reference sessions', () => {
  for (const format of ['short', 'spaced', 'withMonth', 'isoShort'] as const) {
    const settings = { ...getDefaultCalendarSettings('2027-2028', '2027-10-01'), dateFormat: format };
    assert.deepEqual(recalculateDistributionRows(OFFICIAL_2AM_DISTRIBUTION, settings), OFFICIAL_2AM_DISTRIBUTION);
  }
});

test('only old second-year data (including v1 reference) is replaced and its prior edits are backed up', () => {
  const old = { curriculumDataVersion: '2026-2027-2am-supplied-reference-v1', items: [{ session1: 'تعديل الأستاذ' }] };
  const stored = { '2am': old, '1am': { curriculumDataVersion: annualDistributionVersion('1am'), items: OFFICIAL_1AM_DISTRIBUTION } };
  assert.equal(migrateSecondYearDistribution(stored, OFFICIAL_2AM_DISTRIBUTION), true);
  assert.deepEqual((stored as any)[SECOND_YEAR_BACKUP_KEY], old);
  assert.equal(stored['2am'].items.length, 36);
  assert.equal(stored['2am'].curriculumDataVersion, annualDistributionVersion('2am'));
  assert.strictEqual(stored['1am'].items, OFFICIAL_1AM_DISTRIBUTION);
  assert.equal(migrateSecondYearDistribution(stored, OFFICIAL_2AM_DISTRIBUTION), false);
});

test('calendar sync leaves second-year saved work untouched, including an old version', async () => {
  const { syncCalendarToAllLevels, ANNUAL_STORAGE_KEY } = await import('../src/utils/annualDistributionDateUtils');
  const values = new Map<string, string>();
  (globalThis as any).localStorage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value) };
  const old = { curriculumDataVersion: 'old', items: [{ session1: 'بيانات الأستاذ', dates: 'تاريخ يدوي' }] };
  values.set(ANNUAL_STORAGE_KEY, JSON.stringify({ '2am': old }));
  assert.equal(syncCalendarToAllLevels(getDefaultCalendarSettings('2026-2027')), true);
  assert.deepEqual(JSON.parse(values.get(ANNUAL_STORAGE_KEY)!)['2am'], old);
  delete (globalThis as any).localStorage;
});

test('cloud restoration keeps local second-year edits and backup copies', async () => {
  const { mergeSecondYearOnCloudRestore } = await import('../src/utils/annualDistributionMigration');
  const newer = { curriculumDataVersion: annualDistributionVersion('2am'), items: [{ session1: 'تعديل حديث' }] };
  const older = { curriculumDataVersion: 'old', items: [{ session1: 'سحابي قديم' }] };
  const backup = { items: [{ session1: 'نسخة سابقة' }] };
  const merged = mergeSecondYearOnCloudRestore({ '2am': newer, [SECOND_YEAR_BACKUP_KEY]: backup }, { '2am': older, '3am': { items: [] } });
  assert.deepEqual(merged['2am'], newer);
  assert.deepEqual(merged[SECOND_YEAR_BACKUP_KEY], backup);
  assert.deepEqual(merged.secondYearAdditionalBackups, [older]);
  assert.deepEqual(merged['3am'], { items: [] });
});
