import test from 'node:test';
import assert from 'node:assert/strict';
import { OFFICIAL_2AM_DISTRIBUTION } from '../src/data/curriculum/annualDistribution2am2026';

/**
 * الترتيب الزمني لتدرج السنة الثانية متوسط — الموسم الدراسي الحالي 2026-2027.
 *
 * يغطي التدرج كافة الأسابيع الدراسية والعطل والاختبارات من الدخول المدرسي
 * (الأحد 20 سبتمبر 2026) إلى اختبارات الفصل الثالث (الخميس 27 ماي 2027)
 * دون أي فجوة أو تداخل زمني.
 */

const rows = OFFICIAL_2AM_DISTRIBUTION as Array<Record<string, any>>;

const AR_MONTHS: Record<string, number> = {
  'سبتمبر': 9, 'أكتوبر': 10, 'نوفمبر': 11, 'ديسمبر': 12,
  'جانفي': 1, 'فيفري': 2, 'مارس': 3, 'أفريل': 4, 'ماي': 5, 'جوان': 6,
};

const span = (r: Record<string, any>): [string, string] => {
  const [s, e] = String(r.dates).split(' → ');
  assert.ok(s && e, `صف بلا نطاق تواريخ: week=${r.week}`);
  return [s, e];
};

const plusDays = (iso: string, days: number): string => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

const monthOf = (iso: string): number => Number(iso.slice(5, 7));

test('الأسابيع متسلسلة تصاعدياً 1..36 بلا تكرار ولا فجوة من 2026-09-20 إلى 2027-05-27', () => {
  assert.equal(rows.length, 36);
  rows.forEach((r, i) => {
    assert.equal(Number(r.week), i + 1);
    const expectedSunday = plusDays('2026-09-20', i * 7);
    assert.deepEqual(span(r), [expectedSunday, plusDays(expectedSunday, 4)]);
  });
});

test('كل صف له نطاق ISO يبدأ الأحد وينتهي الخميس (+4 أيام)', () => {
  for (const r of rows) {
    const [s, e] = span(r);
    assert.match(s, /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(new Date(`${s}T00:00:00Z`).getUTCDay(), 0, `${s} ليس أحداً (week=${r.week})`);
    assert.equal(e, plusDays(s, 4), `نهاية الأسبوع ليست الخميس (week=${r.week})`);
  }
});

test('الترتيب الزمني صارم: كل أسبوع يبدأ بعد انتهاء سابقه تماماً', () => {
  for (let i = 1; i < rows.length; i++) {
    const [s] = span(rows[i]);
    const [, pe] = span(rows[i - 1]);
    assert.ok(s > pe, `week=${rows[i].week} يبدأ ${s} قبل انتهاء week=${rows[i - 1].week} في ${pe}`);
  }
});

test('المرتكزات الرسمية للموسم 2026-2027: العطل الثلاث والاختبارات الفصلية الثلاثة', () => {
  const by = (m: string, w: number) => rows.find((r) => r.month === m && r.weekInMonth === w)!;

  // عطلة الخريف
  const autumn = rows.find((r) => span(r)[0] === '2026-11-01')!;
  assert.equal(autumn.isHoliday, true);
  assert.match(autumn.holidayLabel, /29 أكتوبر 2026.*08 نوفمبر 2026/);

  // اختبارات الفصل الأول وعطلة الشتاء
  assert.deepEqual(span(by('ديسمبر', 1)), ['2026-12-06', '2026-12-10']);
  assert.equal(by('ديسمبر', 1).isExam, true);
  assert.equal(span(by('ديسمبر', 2))[1], '2026-12-17');
  assert.deepEqual(span(by('ديسمبر', 3)), ['2026-12-20', '2026-12-24']);
  assert.deepEqual(span(by('ديسمبر', 4)), ['2026-12-27', '2026-12-31']);
  assert.equal(span(by('جانفي', 1))[0], '2027-01-03');

  // اختبارات الفصل الثاني وعطلة الربيع
  assert.deepEqual(span(by('مارس', 2)), ['2027-03-07', '2027-03-11']);
  assert.equal(by('مارس', 2).isExam, true);
  assert.equal(span(by('مارس', 3))[1], '2027-03-18');
  assert.deepEqual(span(by('مارس', 4)), ['2027-03-21', '2027-03-25']);
  assert.deepEqual(span(by('مارس', 5)), ['2027-03-28', '2027-04-01']);
  assert.equal(span(by('أفريل', 1))[0], '2027-04-04');

  // اختبارات الفصل الثالث
  assert.deepEqual(span(by('ماي', 4)), ['2027-05-23', '2027-05-27']);
  assert.equal(by('ماي', 4).isExam, true);
});

test('تسمية الشهر تطابق شهر الأحد أو شهر أكثرية أيام الأسبوع', () => {
  for (const r of rows) {
    const label = AR_MONTHS[r.month];
    assert.ok(label, `شهر غير معروف: ${r.month}`);
    const [s] = span(r);
    const counts = new Map<number, number>();
    for (let d = 0; d < 5; d++) {
      const m = monthOf(plusDays(s, d));
      counts.set(m, (counts.get(m) ?? 0) + 1);
    }
    const inLabel = counts.get(label) ?? 0;
    const max = Math.max(...counts.values());
    assert.ok(
      monthOf(s) === label || (inLabel >= 3 && inLabel === max),
      `week=${r.week}: الأحد ${s} من شهر ${monthOf(s)} والتسمية ${r.month} وليست شهر الأكثرية (${inLabel}/5)`
    );
  }
});

test('الأسبوع الأول مفصول: الاستقبال والتوجيهات في الحصة 1 والتقويم التشخيصي في الحصة 2', () => {
  const w1 = rows[0];
  assert.match(w1.session1, /استقبال التلاميذ/);
  assert.ok(!/تقويم تشخيصي/.test(w1.session1));
  assert.match(w1.session2, /تقويم تشخيصي/);
  assert.equal(w1.isIntroductory, true);
});

test('النِسب التراكمية تصاعدية صارمة عبر صفوف التدريس والاختبارات حتى 100%', () => {
  let prev = -1;
  for (const r of rows) {
    if (!r.percent) continue;
    const v = parseFloat(String(r.percent).replace('%', ''));
    assert.ok(v > prev, `نسبة غير تصاعدية عند week=${r.week}: ${v} بعد ${prev}`);
    prev = v;
  }
  assert.equal(prev, 100);
});
