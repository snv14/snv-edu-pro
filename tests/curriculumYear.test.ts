import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { CURRICULUM_YEARS } from '../src/data/curriculum2016/years';
import { CurriculumYearViewer, filterCurriculumTopics, getCurriculumRecords, filterCurriculumRecords, buildCurriculumExport, getVisibleCurriculumFields } from '../src/components/CurriculumYearViewer';
import { loadOfficialSources } from '../src/services/knowledgeOfficialSources';
import { YEAR_REFERENCE_LABELS } from '../src/services/yearReferences';

const counts = { '1am': 15, '2am': 14, '3am': 14, '4am': 7 } as const;
for (const level of ['1am', '2am', '3am', '4am'] as const) {
  test(`${level}: distinct curriculum topics include competencies, resources, situations, assessment and duration`, async () => {
    const year = CURRICULUM_YEARS[level];
    const topics = year.domains.flatMap(domain => domain.topics);
    assert.equal(year.level, level);
    assert.ok(year.overallCompetency && year.domains.every(domain => domain.finalCompetency && domain.total));
    assert.equal(topics.length, counts[level]);
    for (const topic of topics) {
      for (const field of ['title', 'competencies', 'resources', 'situations', 'assessment', 'duration'] as const) assert.ok(topic[field].trim(), `${level}: ${topic.title} ${field}`);
    }
    const [doc] = await loadOfficialSources(['curriculum2016']);
    assert.ok(year.sourcePages.every(number => doc.pages.some(page => page.page === number)));
    const markup = renderToStaticMarkup(React.createElement(CurriculumYearViewer, { level }));
    assert.ok(markup.includes(`data-curriculum-year="${level}"`));
    assert.ok(markup.includes(`المنهاج — ${YEAR_REFERENCE_LABELS[level]}`));
    for (const label of ['الكفاءة الشاملة', 'الكفاءة الختامية', 'مركبات الكفاءة', 'الموارد المعرفية', 'أنماط الوضعيات التعلمية', 'معايير ومؤشرات التقويم', 'الحجم الزمني', 'المصادر والصفحات', 'البحث في المنهاج']) assert.ok(markup.includes(label), label);
    assert.ok(markup.includes('ملخص مقدّم من المستخدم'));
    assert.ok(!markup.includes('download='), 'ministry page is not presented as a PDF download');
  });
}

test('year page ranges stay isolated and totals discrepancies remain visible', () => {
  const years = Object.values(CURRICULUM_YEARS);
  for (let i = 0; i < years.length; i++) for (let j = i + 1; j < years.length; j++) assert.ok(years[i].sourcePages.every(p => !years[j].sourcePages.includes(p)));
  const first = renderToStaticMarkup(React.createElement(CurriculumYearViewer, { level: '1am' }));
  const second = renderToStaticMarkup(React.createElement(CurriculumYearViewer, { level: '2am' }));
  assert.ok(first.includes('28 ساعة'));
  assert.ok(second.includes('68 ساعة') && second.includes('64 ساعة'));
  assert.ok(!first.includes('المجتمع الحيواني'));
  assert.ok(!second.includes('الزغابة المعوية'));
});

test('search handles Arabic normalization and searches all fields without crossing years', () => {
  const first = CURRICULUM_YEARS['1am'].domains.flatMap(d => d.topics);
  const second = CURRICULUM_YEARS['2am'].domains.flatMap(d => d.topics);
  assert.ok(filterCurriculumTopics(first, 'اَلْإِطْرَاح').some(t => t.title.includes('الإطراح')));
  assert.equal(filterCurriculumTopics(second, 'الزغابة المعوية').length, 0);
  assert.ok(filterCurriculumTopics(first, 'الأغذية التوازن').length);
  assert.equal(filterCurriculumTopics(first, 'zz-no-match').length, 0);
});


test('source-style tabs show only their own available field', () => {
  assert.deepEqual(getVisibleCurriculumFields('units'), ['competencies', 'resources', 'situations', 'assessment', 'duration']);
  assert.deepEqual(getVisibleCurriculumFields('assessment'), ['assessment']);
  assert.deepEqual(getVisibleCurriculumFields('resources'), ['resources']);
  assert.deepEqual(getVisibleCurriculumFields('sources'), []);
  const markup = renderToStaticMarkup(React.createElement(CurriculumYearViewer, { level: '1am' }));
  for (const title of ['الوحدات الكاملة', 'الكفاءات', 'الموارد المعرفية', 'الوضعيات التعلمية', 'التقويم', 'الأحجام الزمنية', 'المصادر والصفحات', 'تصدير منهاج السنة JSON', 'توسيع الكل', 'طي الكل', 'كل الميادين']) assert.ok(markup.includes(title), title);
  assert.ok(markup.includes('الوحدات الكاملة (15)'));
});

test('search and domain filters are isolated per year and export remains complete', () => {
  const records = getCurriculumRecords('1am');
  const domain = CURRICULUM_YEARS['1am'].domains[0].title;
  assert.ok(filterCurriculumRecords(records, 'الاسناخ', domain).some(record => record.topic.title.includes('التنفس')));
  assert.equal(filterCurriculumRecords(records, '', domain).length, 11);
  assert.equal(filterCurriculumRecords(records, 'الزغابة المعوية', '').length, 0);
  const exported = buildCurriculumExport('1am');
  assert.equal(exported.level, '1am');
  assert.equal(exported.summary.domains.flatMap(item => item.topics).length, 15);
  assert.equal(exported.source?.id, 'curriculum2016');
  assert.deepEqual(exported.source?.yearPages, CURRICULUM_YEARS['1am'].sourcePages);
  assert.match(exported.provenance, /ليس نقلاً حرفياً/);
  assert.equal(buildCurriculumExport('2am').summary.level, '2am');
});

test('2am curriculum holds the full detailed guide once, without repeated information', () => {
  const year = CURRICULUM_YEARS['2am'];
  const topics = year.domains.flatMap(domain => domain.topics);
  assert.deepEqual(topics.map(t => t.code), ['2.1','2.2','2.3','2.4','2.5','2.6','2.7','2.8','2.9','2.10','2.11','2.12','2.13','2.14']);
  assert.equal(year.domains.length, 1);
  assert.equal(year.domains[0].total, '68 ساعة');
  assert.ok(year.framework && year.methodology && year.documentTitle);
  assert.equal(year.recommendations?.length, 3);

  // Time distribution adds up to the annual total.
  const sum = (year.timeDistribution || []).reduce((acc, row) => acc + row.hours, 0);
  assert.equal(sum, 68);
  assert.equal(year.annualTotal?.hours, 68);
  assert.equal(topics.reduce((acc, t) => acc + (t.hours || 0), 0), 58);
  assert.equal(topics.reduce((acc, t) => acc + (t.integrationHours || 0), 0), 6);

  // No repetition: titles differ from the competency statement, and no knowledge line is stored twice.
  for (const t of topics) assert.notEqual(t.title.trim(), t.competencies.replace(/\.$/, '').trim(), t.code);
  const lines = topics.flatMap(t => [t.competencies, ...t.resources.split('\n'), ...t.situations.split('\n'), ...t.assessment.split('\n')])
    .map(line => line.replace(/^[–\-\s]+/, '').trim()).filter(line => line.length > 25);
  const seen = new Set<string>();
  for (const line of lines) { assert.ok(!seen.has(line), `repeated: ${line}`); seen.add(line); }
  const titles = topics.map(t => t.title);
  assert.equal(new Set(titles).size, titles.length);
  // Year-level statements are stored once, not repeated inside topics.
  for (const t of topics) assert.ok(!Object.values(t).join(' ').includes(year.overallCompetency));

  const markup = renderToStaticMarkup(React.createElement(CurriculumYearViewer, { level: '2am' }));
  for (const label of ['التوزيع الزمني الإجمالي للوحدات والتقويم', 'التوصيات المنهجية لتطبيق البرنامج', 'البعد المنهجي والقيمي', 'الوحدات الكاملة (14)', 'Vivarium']) assert.ok(markup.includes(label), label);
  assert.ok(filterCurriculumRecords(getCurriculumRecords('2am'), 'الجراد', '').some(r => r.topic.code === '2.10'));
  assert.ok(filterCurriculumRecords(getCurriculumRecords('2am'), 'الأمونيت', '').some(r => r.topic.code === '2.14'));
});

test('1am Human & Health guide replaces the old summary domain once and keeps the environment domain', () => {
  const year = CURRICULUM_YEARS['1am'];
  assert.deepEqual(year.domains.map(d => d.title), ['الإنسان والصحة', 'الإنسان والمحيط']);
  const health = year.domains[0];
  assert.deepEqual(health.topics.map(t => t.code), ['1','2','3','4','5','6','7','8','9','10','11']);
  assert.equal(health.topics.reduce((acc, t) => acc + (t.hours || 0), 0), 28);
  assert.equal(health.total, '28 ساعة');
  assert.match(health.finalCompetency, /أمام اختلالات وظيفية عند الإنسان/);
  assert.equal(year.domains[1].topics.length, 4, 'environment domain untouched');
  assert.equal(year.values?.length, 3);
  assert.equal(year.transversalCompetencies?.length, 4);
  assert.equal(year.recommendations?.length, 3);
  assert.equal(year.timeDistribution, undefined, 'matrix is derived from topics, not stored twice');

  const topics = year.domains.flatMap(d => d.topics);
  const lines = topics.flatMap(t => [t.competencies, ...t.resources.split('\n'), ...t.situations.split('\n'), ...t.assessment.split('\n')])
    .map(line => line.replace(/^[–\-\s]+/, '').trim()).filter(line => line.length > 25);
  const seen = new Set<string>();
  for (const line of lines) { assert.ok(!seen.has(line), `repeated: ${line}`); seen.add(line); }
  for (const t of health.topics) assert.notEqual(t.title.trim(), t.competencies.replace(/\.$/, '').trim(), t.code);
  // The old grouped summary rows are gone.
  assert.ok(!topics.some(t => t.title === 'الحصول على الطاقة عند الإنسان (التنفس)'));
  assert.ok(!topics.some(t => t.title === 'التكاثر الجنسي عند الإنسان والقواعد الصحية'));

  const markup = renderToStaticMarkup(React.createElement(CurriculumYearViewer, { level: '1am' }));
  for (const label of ['جدول المصفوفة الشاملة لمركبات الكفاءة', 'القيم والمواقف المستهدفة', 'الكفاءات العرضية', 'التوصيات المنهجية لتطبيق البرنامج', 'التقويم المعياري', 'ديسمبر 2016']) assert.ok(markup.includes(label), label);
  assert.ok(filterCurriculumRecords(getCurriculumRecords('1am'), 'الحصى', '').some(r => r.topic.code === '8'));
});

test('3am guide replaces the old 5-unit summary with 14 detailed components, stored once', () => {
  const year = CURRICULUM_YEARS['3am'];
  assert.equal(year.domains.length, 1);
  const [domain] = year.domains;
  assert.equal(domain.title, 'الإنسان والمحيط');
  assert.equal(domain.total, '67 ساعة');
  assert.deepEqual(domain.topics.map(t => t.code), Array.from({ length: 14 }, (_, i) => String(i + 1)));
  assert.equal(domain.topics.reduce((acc, t) => acc + (t.hours || 0), 0), 58);
  assert.deepEqual(domain.topics.filter(t => t.integrationHours).map(t => t.code), ['6', '10', '14']);
  const rows = year.timeDistribution || [];
  assert.deepEqual(rows.map(r => r.hours), [32, 18, 17]);
  assert.equal(rows.reduce((a, r) => a + r.hours, 0), year.annualTotal?.hours);
  assert.equal(rows.reduce((a, r) => a + (r.components || 0), 0), domain.topics.length);
  assert.equal(rows.reduce((a, r) => a + (r.learningHours || 0), 0), 61);
  for (const r of rows) assert.equal((r.learningHours || 0) + (r.integrationHours || 0), r.hours, r.unit);
  assert.equal(year.values?.length, 3);
  assert.equal(year.transversalCompetencies?.length, 4);
  assert.match(year.discrepancy || '', /67 ساعة/);
  assert.match(year.discrepancy || '', /58 ساعة/);

  const lines = domain.topics.flatMap(t => [t.title, t.competencies, ...t.resources.split('\n'), ...t.situations.split('\n'), ...t.assessment.split('\n')])
    .map(line => line.replace(/^[–\-\s]+/, '').trim()).filter(line => line.length > 25);
  const seen = new Set<string>();
  for (const line of lines) { assert.ok(!seen.has(line), `repeated: ${line}`); seen.add(line); }
  assert.equal(new Set(domain.topics.map(t => t.title)).size, 14);
  // Typos from the pasted document are corrected.
  const all = JSON.stringify(year);
  for (const typo of ['تليل', 'تكويح', 'الحتج', 'نموجاً', 'غير تجددة', 'صخر سائلي', 'A\\_0']) assert.ok(!all.includes(typo), typo);

  const markup = renderToStaticMarkup(React.createElement(CurriculumYearViewer, { level: '3am' }));
  for (const label of ['جدول الحصيلة الزمنية والتدرج السنوي', 'المقطع الأول: الديناميكية الداخلية للكرة الأرضية', 'المجموع العام للميدان', 'الكفاءات العرضية', 'ذات طابع تواصلي']) assert.ok(markup.includes(label), label);
  assert.ok(!markup.includes('data-curriculum-matrix'), 'no derived matrix when the summary table exists');
});

test('4am guide replaces the old 5-unit summary with 7 detailed units, stored once', () => {
  const year = CURRICULUM_YEARS['4am'];
  assert.equal(year.domains.length, 1);
  const [domain] = year.domains;
  assert.equal(domain.title, 'الإنسان والصحة');
  assert.equal(domain.total, '58 ساعة');
  assert.deepEqual(domain.topics.map(t => t.code), ['2.1', '2.2', '2.3', '3.1', '3.2', '4.1', '4.2']);
  assert.deepEqual(domain.topics.map(t => t.hours), [4, 6, 8, 8, 8, 6, 10]);
  assert.deepEqual(domain.topics.filter(t => t.integrationHours).map(t => t.code), ['2.3', '3.2', '4.2']);
  const componentCount = domain.topics.reduce((a, t) => a + t.competencies.split('\n').length, 0);
  assert.equal(componentCount, 16);
  const rows = year.timeDistribution || [];
  assert.deepEqual(rows.map(r => r.hours), [20, 20, 18]);
  assert.equal(rows.reduce((a, r) => a + r.hours, 0), year.annualTotal?.hours);
  assert.ok(rows.every(r => r.description && r.description.length > 40));
  assert.equal(year.assessmentCriteria?.length, 4);
  assert.match(year.discrepancy || '', /56 ساعة/);

  const lines = [...rows.map(r => r.description || ''), ...domain.topics.flatMap(t => [t.title, ...t.competencies.split('\n'), ...t.resources.split('\n'), ...t.situations.split('\n'), ...t.assessment.split('\n')])]
    .map(line => line.replace(/^(?:[–\-\s]+|\d+\.\s*)/, '').trim()).filter(line => line.length > 25);
  const seen = new Set<string>();
  for (const line of lines) { assert.ok(!seen.has(line), `repeated: ${line}`); seen.add(line); }
  const all = JSON.stringify(year);
  for (const typo of ['O\\_2', 'CO\\_2', 'نطقـة', 'تراجع الأكسجين', 'قابلة للتلمس', 'النخر الأسنان']) assert.ok(!all.includes(typo), typo);

  const markup = renderToStaticMarkup(React.createElement(CurriculumYearViewer, { level: '4am' }));
  for (const label of ['الدليل المعياري لشبكة التقويم الكلي', 'معيار الوجاهة', 'المقطع الثالث: التكاثر وانتقال الصفات الوراثية', 'الحصيلة الإجمالية لميدان الإنسان والصحة', 'يتناول هذا المقطع آليات الاتصال العصبي']) assert.ok(markup.includes(label), label);
});
