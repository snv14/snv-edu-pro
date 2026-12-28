import type {
  ArchivedPageRecord,
  ArchivedTableRecord,
  ArchivedWorksheet,
} from '../memos/archiveSchema';
import { ARCHIVE_3AM_LESSONS, MEMO_3AM_PAGE_RANGES } from './lessonsEnriched3am';
import { ARCHIVE_3AM_MEDIA } from './mediaLibrary3am';

/**
 * الجداول الرقمية المرقمنة من صفحات ملف مذكرات السنة الثالثة متوسط (101 صفحة).
 */
export const ARCHIVE_3AM_EXTRA_TABLES: ArchivedTableRecord[] = [
  {
    id: 'tbl_3am_p009_focus_depth',
    level: '3am',
    title: 'العلاقة بين عمق البؤرة والخسائر (بومرداس وفرانسيا)',
    section: 'activity',
    memoNumber: '03',
    relatedLessonId: 'lu_3am_memo_03',
    relatedActivityId: '3am:03:activity-2',
    sourcePage: 9,
    table: {
      table_title: 'مقارنة زلزال بومرداس وزلزال فرانسيا (رومانيا)',
      headers: ['الزلزال', 'قوة الزلزال', 'عمق البؤرة', 'الخسائر'],
      rows: [
        ['بومرداس', '6.8', '10 كم', 'كبيرة'],
        ['فرانسيا (رومانيا)', '7.4', '133 كم', 'متوسطة'],
      ],
    },
  },
  {
    id: 'tbl_3am_p013_richter_tnt',
    level: '3am',
    title: 'مقدار الزلزال حسب سلم ريختر وما يعادله من الطاقة (TNT)',
    section: 'worksheet',
    memoNumber: '04',
    relatedLessonId: 'lu_3am_memo_04',
    relatedActivityId: '3am:04:activity-2',
    sourcePage: 13,
    digitizedFromImage: true,
    table: {
      table_title: 'مقدار الزلزال حسب سلم ريختر',
      headers: ['المقدار', 'الطاقة المحررة (بما يعادل متفجرات TNT)'],
      rows: [
        ['2', '1 طن (1t)'],
        ['4', '1000 طن (1000t)'],
        ['5', '32000 طن (32000t)'],
        ['6.6', '5 ملايين طن'],
        ['8', '1 مليار طن'],
        ['9.3', '32 مليار طن'],
      ],
    },
  },
  {
    id: 'tbl_3am_p016_north_africa_quakes',
    level: '3am',
    title: 'جدول زلازل وقعت في شمال إفريقيا (ص 16)',
    section: 'worksheet',
    memoNumber: '05',
    relatedLessonId: 'lu_3am_memo_05',
    relatedActivityId: '3am:05:activity-1',
    sourcePage: 16,
    table: {
      table_title: 'جدول لزلزال وقعت في شمال إفريقيا',
      headers: ['المدينة', 'التاريخ', 'المقدار', 'الخسائر'],
      rows: [
        ['قابس (تونس)', '22.12.2015', '2.9', 'دون خسائر.'],
        ['قسنطينة', '27.10.1985', '5.9', '10 قتلى.'],
        ['مسيلة', '23.05.2010', '5.2', '03 قتلى وعشرات الجرحى.'],
        ['الأغواط', '18.05.2012', '4.9', 'دون خسائر.'],
        ['بومرداس', '12.05.2003', '6.8', '2266 قتيلاً و11450 جريحاً.'],
        ['الشلف', '10.10.1980', '7.3', '2633 قتيلاً وآلاف الجرحى مع تدمير المدينة بنسبة 80%.'],
        ['عين تموشنت', '22.12.1999', '5.8', '28 قتيلاً ومئات الجرحى.'],
        ['الحسيمة (المغرب)', '24.02.2004', '6.5', '628 قتيلاً وانهيار آلاف المنازل خاصة في القرى والمداشر.'],
        ['أغادير (المغرب)', '29.02.1960', '5.7', '12 قتيلاً.'],
      ],
    },
  },
  {
    id: 'tbl_3am_p019_fold_vs_fault',
    level: '3am',
    title: 'المقارنة بين الطية والفالق (ص 19)',
    section: 'activity',
    memoNumber: '06',
    relatedLessonId: 'lu_3am_memo_06',
    relatedActivityId: '3am:06:activity-2',
    sourcePage: 19,
    table: {
      table_title: 'مقارنة بين الطيات والفوالق',
      headers: ['الطيّة', 'الفالق'],
      rows: [
        ['التواء في الصخور المرنة.', 'كسر في الصخور الصلبة.'],
        ['لا تحدث إزاحة بل تتقلص مساحة الصخور.', 'تحدث إزاحة للجانبين معاً أو لأحدهما فقط.'],
      ],
    },
  },
  {
    id: 'tbl_3am_p045_quake_prevention',
    level: '3am',
    title: 'تصنيف الإجراءات الوقائية قبل وأثناء وبعد الزلزال (تقويم ص 45)',
    section: 'taqwim',
    memoNumber: '14',
    relatedLessonId: 'lu_3am_memo_14',
    sourcePage: 45,
    table: {
      table_title: 'جدول تصنيف الإجراءات الوقائية للزلازل (الحل النموذجي)',
      headers: ['قبل حدوث الزلزال', 'أثناء حدوث الزلزال', 'بعد حدوث الزلزال'],
      rows: [
        [
          'تصميم المباني المضادة للزلازل.\nالتدرب على القيام بالإسعافات الأولية.\nعدم وضع الأشياء الثقيلة على الرفوف العالية.\nتثبيت الخزائن والمكتبات.\nتوفير مصباح يدوي ومذياع.\nتوعية المواطنين بالسلوكات الواجب اتخاذها.',
          'الابتعاد عن الأبواب والنوافذ.\nتوقيف السيارة والبقاء داخلها.\nعدم الوقوف تحت الأعمدة الكهربائية.\nالاحتماء تحت طاولة صلبة.',
          'الابتعاد عن البنايات المتضررة.\nالاستماع إلى المذياع للحصول على التعليمات.\nلا تدخن ولا تستعمل الولاعة.\nتفقد شبكة الكهرباء والغاز.',
        ],
      ],
    },
  },
  {
    id: 'tbl_3am_p054_compact_rocks',
    level: '3am',
    title: 'خصائص الصخور المتراصة المتماسكة (ص 54)',
    section: 'activity',
    memoNumber: '17',
    relatedLessonId: 'lu_3am_memo_17',
    relatedActivityId: '3am:17:activity-1',
    sourcePage: 54,
    table: {
      table_title: 'الصخور المتراصة',
      headers: ['الصخر', 'أصله', 'بنيته', 'أهم خصائصه'],
      rows: [
        ['البازلت', 'ماغماتي', 'متراص (متماسك)', 'داكن اللون، ذو حبيبات معدنية صغيرة، يميل إلى السواد.'],
        ['الغرانيت', 'ماغماتي', 'متراص (متماسك)', 'ذو ألوان مختلفة، منقط بالأسود، يحتوي على بلورات مختلفة.'],
        ['الغنيس', 'متحول', 'متراص (متماسك)', 'ذو طبقات متعددة الألوان، ناتج عن تحول الغرانيت.'],
        ['الشيست', 'متحول', 'متراص (متماسك)', 'يتشكل من وريقات منتظمة ومتوازية.'],
      ],
    },
  },
  {
    id: 'tbl_3am_p054_friable_rocks',
    level: '3am',
    title: 'خصائص الصخور القابلة للتفتت والصخور المفككة (ص 54)',
    section: 'activity',
    memoNumber: '17',
    relatedLessonId: 'lu_3am_memo_17',
    relatedActivityId: '3am:17:activity-2',
    sourcePage: 54,
    table: {
      table_title: 'الصخور القابلة للتفتت والمفككة',
      headers: ['الصخر', 'أصله', 'بنيته', 'أهم خصائصه'],
      rows: [
        ['الكلس', 'رسوبي', 'قابل للتفتت', 'منشأ عضوي أو كيميائي، منتشر بكثرة خاصة في الشمال.'],
        ['الحجر الرملي', 'رسوبي', 'قابل للتفتت', 'موجود في الصحراء، ألوان مختلفة، يتكون من طبقات رملية وأملاح.'],
        ['الغضار', 'رسوبي', 'متفتت', 'ألوان مختلفة، عند امتزاجه بالماء يطلق رائحة مميزة.'],
        ['الرمل', 'رسوبي', 'متفتت', 'ألوان مختلفة، يتكون من حبيبات مفككة، سهل النقل.'],
      ],
    },
  },
  {
    id: 'tbl_3am_p059_rock_properties',
    level: '3am',
    title: 'الخواص الفيزيوكيميائية لست عينات صخرية (ص 59)',
    section: 'activity',
    memoNumber: '18',
    relatedLessonId: 'lu_3am_memo_18',
    relatedActivityId: '3am:18:activity-1',
    sourcePage: 59,
    table: {
      table_title: 'جدول اختبار الخواص الفيزيوكيميائية للصخور',
      headers: ['الخاصية / العينة', 'البازلت', 'الغرانيت', 'الغنيس', 'الغضار', 'الكلس', 'الرمل'],
      rows: [
        ['البنية (التماسك)', 'متماسك', 'متماسك', 'متماسك', 'قابل للتفتت', 'قابل للتفتت', 'متفتت'],
        ['الصلادة (الصلابة)', 'صلب', 'صلب', 'صلب', 'هش (ليّن)', 'متوسط', 'مفكك (صلب)'],
        ['النفاذية', 'غير نفوذ', 'غير نفوذ', 'غير نفوذ', 'غير نفوذ', 'نفوذ', 'نفوذ'],
        ['تأثير حمض كلور الماء HCl', 'لا يحدث فوران', 'لا يحدث فوران', 'لا يحدث فوران', 'لا يحدث فوران', 'يحدث فوران', 'يحدث فوران عند احتوائه على الكلس'],
        ['الأصل', 'ماغماتي', 'ماغماتي', 'متحول', 'رسوبي', 'رسوبي', 'رسوبي'],
      ],
    },
  },
  {
    id: 'tbl_3am_p064_negative_human',
    level: '3am',
    title: 'التدخلات السلبية للإنسان وعواقبها على المنظر الطبيعي (ص 64)',
    section: 'activity',
    memoNumber: '20',
    relatedLessonId: 'lu_3am_memo_20',
    relatedActivityId: '3am:20:activity-1',
    sourcePage: 64,
    table: {
      table_title: 'التدخلات السلبية للإنسان',
      headers: ['المثال', 'التدخل السلبي للإنسان', 'عواقب هذا التدخل'],
      rows: [
        ['01', 'قطع الأشجار', 'تعرية التربة وتعريضها للانجراف والتصحر.'],
        ['02', 'الرعي الجائر', 'إتلاف الغطاء النباتي مما يجعل المنطقة معرضة للتصحر والتعرية.'],
        ['03', 'استغلال المناجم دون احتياطات', 'تفتيت الصخور وتسريع عملية التعرية وتشويه المناظر الطبيعية.'],
      ],
    },
  },
  {
    id: 'tbl_3am_p064_positive_human',
    level: '3am',
    title: 'التدخلات الإيجابية للإنسان وفوائدها على المنظر الطبيعي (ص 64)',
    section: 'activity',
    memoNumber: '20',
    relatedLessonId: 'lu_3am_memo_20',
    relatedActivityId: '3am:20:activity-2',
    sourcePage: 64,
    table: {
      table_title: 'التدخلات الإيجابية للإنسان',
      headers: ['تدخل الإنسان', 'فوائد هذا التدخل'],
      rows: [
        ['إقامة السدود', 'إيقاف الفيضانات وتوفير الرطوبة وتعديل المناخ.'],
        ['التشجير', 'حماية التربة من التعرية والانجراف مع إعادة التوازن البيولوجي للمنطقة.'],
        ['إقامة مصطبات', 'حماية تربة الأراضي المنحدرة من الانجراف واستغلالها في الزراعة.'],
        ['إنجاز متراس', 'حماية تربة الأراضي المنحدرة من الانجراف.'],
      ],
    },
  },
  {
    id: 'tbl_3am_p086_soil_reagents',
    level: '3am',
    title: 'الكشف عن الأملاح المعدنية في محلول التربة (ص 86)',
    section: 'activity',
    memoNumber: '28',
    relatedLessonId: 'lu_3am_memo_28',
    relatedActivityId: '3am:28:activity-1',
    sourcePage: 86,
    table: {
      table_title: 'كواشف الأملاح المعدنية في محلول التربة',
      headers: ['الأملاح المعدنية', 'الكاشف المضاف', 'الملاحظة', 'النتيجة'],
      rows: [
        ['الكلورور (Cl⁻)', 'نترات الفضة', 'راسب أبيض يسوّد في الضوء', 'وجود الكلور.'],
        ['النترات (NO₃⁻)', 'كبريتات الحديد', 'لون وردي بنفسجي', 'وجود النترات.'],
        ['الكالسيوم (Ca²⁺)', 'أكسالات الأمونيوم', 'راسب أبيض', 'وجود الكالسيوم.'],
        ['الكبريتات (SO₄²⁻)', 'كلورور الباريوم', 'راسب أبيض لبني', 'وجود الكبريتات.'],
      ],
    },
  },
  {
    id: 'tbl_3am_p087_soil_components',
    level: '3am',
    title: 'تصنيف مكونات التربة الحية واللاحية (ص 87)',
    section: 'activity',
    memoNumber: '28',
    relatedLessonId: 'lu_3am_memo_28',
    relatedActivityId: '3am:28:activity-2',
    sourcePage: 87,
    table: {
      table_title: 'مكونات التربة',
      headers: ['المكونات الحية', 'المكونات اللاحية'],
      rows: [
        ['كائنات حية مختلفة (حيوانية ونباتية ودقيقة)', 'ماء، أملاح معدنية، هواء، حبيبات التربة، بقايا عضوية.'],
      ],
    },
  },
  {
    id: 'tbl_3am_p092_water_retention',
    level: '3am',
    title: 'جدول تجربة قدرة احتفاظ التربة بالماء (مطبوعة ص 92)',
    section: 'worksheet',
    memoNumber: '29',
    relatedLessonId: 'lu_3am_memo_29',
    relatedActivityId: '3am:29:activity-1',
    sourcePage: 92,
    table: {
      table_title: 'نتائج سكب 100 مل من الماء على ثلاث عينات تربة جافة',
      headers: ['العينة', 'بنية التربة', 'كمية الماء النازل', 'كمية الماء المحتفظ به', 'التفسير'],
      rows: [
        ['التربة الرملية', 'منفردة', 'كبيرة جداً', 'قليلة جداً', 'حبيبات كبيرة ومسامات واسعة تسمح بنفاذ سريع للماء.'],
        ['التربة الغضارية', 'متراصة', 'قليلة', 'كبيرة', 'حبيبات دقيقة جداً ومسامات ضيقة تعيق نفاذ الماء وتقلل التهوية.'],
        ['التربة الدبالية', 'إسفنجية', 'متوسطة', 'متوازنة وكافية', 'بنية إسفنجية تجمع بين الاحتفاظ الجيد بالماء والتهوية.'],
      ],
    },
  },
];

/**
 * أوراق العمل ومطبوعات العمل الفوجي وفواصل المقاطع الأربعة داخل الملف (101 صفحة).
 */
export const ARCHIVE_3AM_WORKSHEETS: ArchivedWorksheet[] = [
  { id: 'ws_3am_p001', level: '3am', title: 'غلاف المقطع التعلمي 01: الديناميكية الداخلية للكرة الأرضية', category: 'فاصل مقطع', content: 'فاصل افتتاحي للمقطع التعلمي الأول (المذكرات 01 إلى 14).', instructions: [], tableIds: [], mediaIds: ['med_3am_p001_01', 'med_3am_p001_02'], sourcePage: 1 },
  { id: 'ws_3am_p006', level: '3am', title: 'بطاقة تقويم خريطة متساوية الشدة للزلزال (6 نسخ للطباعة)', category: 'ورقة عمل تلميذ', memoNumber: '02', relatedLessonId: 'lu_3am_memo_02', content: 'خريطة نقط الشدة للزلزال (المدن A–L) مكررة في ص 7 لتوزيعها على التلاميذ.', instructions: ['ارسم منحنيات متساوية الشدة لهذا الزلزال.', 'لوّن المركز السطحي لهذا الزلزال بالأحمر.', 'حدد المدينة الأكثر تضرراً معللاً إجابتك.'], tableIds: [], mediaIds: ['med_3am_p006_01'], sourcePage: 6, sourcePageEnd: 7 },
  { id: 'ws_3am_p012', level: '3am', title: 'مطبوعة العمل الفوجي: مسجل الزلازل الكلاسيكي والحديث', category: 'ورقة عمل تلميذ', memoNumber: '04', relatedLessonId: 'lu_3am_memo_04', content: 'مقارنة بنية ومبدأ عمل السيسموغراف الكلاسيكي والحديث المرتبط بالحاسوب.', instructions: ['مم يتكون مسجل الزلازل الكلاسيكي؟', 'كيف يتم تسجيل الهزات الزلزالية بواسطة مسجل الزلازل الحديث؟'], tableIds: [], mediaIds: ['med_3am_p012_01'], sourcePage: 12 },
  { id: 'ws_3am_p013', level: '3am', title: 'مطبوعة تحليل التسجيل الزلزالي وسلم ريختر (TNT)', category: 'ورقة عمل تلميذ', memoNumber: '04', relatedLessonId: 'lu_3am_memo_04', content: 'تسجيلان زلزاليان لزلزال إيران 10 ماي 1997 مع جدول الطاقة المحررة حسب سلم ريختر.', instructions: ['استخرج المعلومات من تحليل التسجيل الزلزالي.', 'حدد بماذا يقاس مقدار الزلزال وقارن بين المحطتين م1 وم2.'], tableIds: ['tbl_3am_p013_richter_tnt'], mediaIds: ['med_3am_p013_01', 'med_3am_p013_02'], sourcePage: 13 },
  { id: 'ws_3am_p016', level: '3am', title: 'مطبوعة النشاط الزلزالي وخريطة زلازل شمال إفريقيا', category: 'ورقة عمل تلميذ', memoNumber: '05', relatedLessonId: 'lu_3am_memo_05', content: 'جدول زلازل شمال إفريقيا (1960–2015) مع خريطة توزعها من قابس إلى أغادير.', instructions: ['اذكر بعض المدن التي عرفت نشاطاً زلزالياً وعبّر عن شدته في شمال إفريقيا.'], tableIds: ['tbl_3am_p016_north_africa_quakes'], mediaIds: ['med_3am_p016_01'], sourcePage: 16 },
  { id: 'ws_3am_p017', level: '3am', title: 'خريطة توزع السلاسل الجبلية في شمال إفريقيا (الأطلس)', category: 'ورقة عمل تلميذ', memoNumber: '05', relatedLessonId: 'lu_3am_memo_05', content: 'خريطة سلسلة جبال الأطلس التلي والأطلس الصحراوي للمقارنة مع خريطة الزلازل.', instructions: ['حدد مواقع الزلازل على خريطة الجبال وقارن بين الخريطتين.'], tableIds: [], mediaIds: ['med_3am_p017_01'], sourcePage: 17 },
  { id: 'ws_3am_p028', level: '3am', title: 'مطبوعة العمل الفوجي: الصفائح التكتونية (الوثائق 1–3)', category: 'ورقة عمل تلميذ', memoNumber: '09', relatedLessonId: 'lu_3am_memo_09', content: 'مقارنة خرائط الزلازل والبراكين والظهرات المحيطية وصفائح القشرة الأرضية.', instructions: ['قارن بين خرائط الوثائق 1–2–3.', 'استنتج تعريفاً للصفائح التكتونية وحدد نمط حركتها.'], tableIds: [], mediaIds: ['med_3am_p028_01', 'med_3am_p028_02', 'med_3am_p028_03'], sourcePage: 28 },
  { id: 'ws_3am_p034', level: '3am', title: 'مطبوعة العمل الفوجي: البركنة المرتبطة بالغوص ودور الغازات', category: 'ورقة عمل تلميذ', memoNumber: '11', relatedLessonId: 'lu_3am_memo_11', content: 'وثائق بنية البركان، البركان الانفجاري في منطقة الغوص، وتجربة قارورة الماء الغازي.', instructions: ['عرّف البركان وحدد نواتج النمط الانفجاري.', 'اشرح آلية تشكل البراكين الانفجارية ودور الغازات.'], tableIds: [], mediaIds: ['med_3am_p034_01', 'med_3am_p034_02', 'med_3am_p034_03'], sourcePage: 34 },
  { id: 'ws_3am_p035', level: '3am', title: 'مطبوعة العمل الفوجي: تشكل جبال الهيمالايا', category: 'ورقة عمل تلميذ', memoNumber: '11', relatedLessonId: 'lu_3am_memo_11', content: 'نص ووثيقة مراحل تقارب الصفيحة الهندية والآسيوية منذ 123 مليون سنة حتى التصادم.', instructions: ['قدم تفسيراً لزحزحة الهند واختفاء محيط تيتيس وعواقب الغوص الكلي.'], tableIds: [], mediaIds: ['med_3am_p035_01'], sourcePage: 35 },
  { id: 'ws_3am_p039', level: '3am', title: 'مطبوعة العمل الفوجي: وصف البنية الداخلية للكرة الأرضية', category: 'ورقة عمل تلميذ', memoNumber: '12', relatedLessonId: 'lu_3am_memo_12', content: 'الأعماق والسماكات الدقيقة للقشرة القارية والمحيطية والرداء والنواة.', instructions: ['حدد طبقات الكرة الأرضية وطبيعة كل طبقة.', 'ميّز بين القشرة الأرضية والليتوسفير والأستينوسفير.'], tableIds: [], mediaIds: ['med_3am_p039_01'], sourcePage: 39 },
  { id: 'ws_3am_p046', level: '3am', title: 'مطوية الوقاية من الزلازل (قبل — أثناء — بعد) وغلاف الأخطار', category: 'رموز السلامة المخبرية', memoNumber: '14', relatedLessonId: 'lu_3am_memo_14', content: 'ملصق توعوي شامل للسلوكات الوقائية قبل وأثناء وبعد الزلزال، يليه غلاف سحابة الإجراءات الوقائية (ص 47).', instructions: ['احفظ الأماكن الآمنة والخطرة وتدرّب على قاعدة انحنِ، احتمِ، تمسك جيداً.'], tableIds: ['tbl_3am_p045_quake_prevention'], mediaIds: ['med_3am_p046_01', 'med_3am_p046_02', 'med_3am_p046_03'], sourcePage: 46, sourcePageEnd: 47 },
  { id: 'ws_3am_p048', level: '3am', title: 'غلاف المقطع التعلمي 02: الديناميكية الخارجية للكرة الأرضية', category: 'فاصل مقطع', content: 'فاصل افتتاحي للمقطع التعلمي الثاني (المذكرات 15 إلى 21).', instructions: [], tableIds: [], mediaIds: ['med_3am_p048_01'], sourcePage: 48 },
  { id: 'ws_3am_p056', level: '3am', title: 'مطبوعة العمل الفوجي: الصخور المتراصة في الجزائر', category: 'ورقة عمل تلميذ', memoNumber: '17', relatedLessonId: 'lu_3am_memo_17', content: 'بطاقات تعريف وصور للبازلت والغرانيت والغنيس والشيست.', instructions: ['أكمل جدول مقارنة الأصل والبنية والخصائص.'], tableIds: ['tbl_3am_p054_compact_rocks'], mediaIds: ['med_3am_p056_01', 'med_3am_p056_02', 'med_3am_p056_03', 'med_3am_p056_04'], sourcePage: 56 },
  { id: 'ws_3am_p057', level: '3am', title: 'مطبوعة العمل الفوجي: الصخور القابلة للتفتت والمفككة', category: 'ورقة عمل تلميذ', memoNumber: '17', relatedLessonId: 'lu_3am_memo_17', content: 'بطاقات تعريف وصور للكلس والحجر الرملي والغضار والرمل.', instructions: ['أكمل جدول مقارنة الأصل والبنية والخصائص.'], tableIds: ['tbl_3am_p054_friable_rocks'], mediaIds: ['med_3am_p057_01', 'med_3am_p057_02', 'med_3am_p057_03', 'med_3am_p057_04'], sourcePage: 57 },
  { id: 'ws_3am_p066', level: '3am', title: 'مطبوعة العمل الفوجي: تدخلات الإنسان السلبية والإيجابية', category: 'ورقة عمل تلميذ', memoNumber: '20', relatedLessonId: 'lu_3am_memo_20', content: 'مجموعتان من الصور لتدخلات الإنسان السلبية (1–3) والإيجابية (السدود، المصطبات، التشجير، المتراس).', instructions: ['أكمل جدولي التدخلات السلبية والإيجابية وأضف مثالين لكل منهما.'], tableIds: ['tbl_3am_p064_negative_human', 'tbl_3am_p064_positive_human'], mediaIds: ['med_3am_p066_01', 'med_3am_p066_02'], sourcePage: 66 },
  { id: 'ws_3am_p069', level: '3am', title: 'لوحة صور الرسومات والنقوش الصخرية بالهقار والطاسيلي', category: 'ورقة عمل تلميذ', memoNumber: '21', relatedLessonId: 'lu_3am_memo_21', content: '7 صور لنقوش ورسومات صخرية توثق المناخ الرطب القديم وتطور المنظر الصحراوي.', instructions: ['قارن بين الحيوانات المرسومة وبيئتها الحالية واستنتج تاريخ المنظر.'], tableIds: [], mediaIds: ['med_3am_p069_01', 'med_3am_p069_02', 'med_3am_p069_03', 'med_3am_p069_04', 'med_3am_p069_05', 'med_3am_p069_06', 'med_3am_p069_07'], sourcePage: 69 },
  { id: 'ws_3am_p070', level: '3am', title: 'غلاف المقطع التعلمي 03: استغلال الموارد الطبيعية الباطنية', category: 'فاصل مقطع', content: 'فاصل افتتاحي للمقطع التعلمي الثالث (المذكرات 22 إلى 27).', instructions: [], tableIds: [], mediaIds: ['med_3am_p070_01'], sourcePage: 70 },
  { id: 'ws_3am_p073', level: '3am', title: 'خريطة الجزائر — المعادن والطاقة وثروات المستقبل', category: 'ورقة عمل تلميذ', memoNumber: '22', relatedLessonId: 'lu_3am_memo_22', content: 'خريطة كاملة لحقول البترول والغاز ومناجم الحديد والفوسفات والذهب والمياه الجوفية.', instructions: ['حدد مناطق الحديد والفوسفات والبترول والغاز وصنّفها.'], tableIds: [], mediaIds: ['med_3am_p073_01'], sourcePage: 73 },
  { id: 'ws_3am_p084', level: '3am', title: 'غلاف المقطع التعلمي 04: التربة، ثروة طبيعية هشة', category: 'فاصل مقطع', content: 'فاصل افتتاحي للمقطع التعلمي الرابع (المذكرات 28 إلى 32).', instructions: [], tableIds: [], mediaIds: ['med_3am_p084_01'], sourcePage: 84 },
  { id: 'ws_3am_p091', level: '3am', title: 'مطبوعة خريطتي التساقط والغطاء النباتي في الجزائر', category: 'ورقة عمل تلميذ', memoNumber: '29', relatedLessonId: 'lu_3am_memo_29', content: 'مقارنة توزيع الأمطار وكثافة الغطاء النباتي في الجزائر.', instructions: ['اشرح العلاقة بين كمية التساقط وكثافة الغطاء النباتي في الجزائر.'], tableIds: [], mediaIds: ['med_3am_p091_01'], sourcePage: 91 },
  { id: 'ws_3am_p092', level: '3am', title: 'مطبوعة تجربة قدرة احتفاظ التربة بالماء وبنية المسامات', category: 'ورقة عمل تلميذ', memoNumber: '29', relatedLessonId: 'lu_3am_memo_29', content: 'بطاقة التجربة والجدول ورسومات البنية المنفردة والمتراصة والإسفنجية.', instructions: ['قارن كمية الماء النازل والمحتفظ به للتربة الرملية والغضارية والدبالية.'], tableIds: ['tbl_3am_p092_water_retention'], mediaIds: ['med_3am_p092_01', 'med_3am_p092_02', 'med_3am_p092_03'], sourcePage: 92 },
  { id: 'ws_3am_p101', level: '3am', title: 'صفحة الخاتمة والتوثيق', category: 'خاتمة وتوثيق', content: 'نهاية ملف مذكرات السنة الثالثة متوسط (101 صفحة).', instructions: [], tableIds: [], mediaIds: [], sourcePage: 101 },
];

const SPECIAL_PAGE_TITLES: Record<number, { category: ArchivedPageRecord['category']; title: string; summary: string }> = {
  1: { category: 'فاصل مقطع تعلمي', title: 'غلاف المقطع التعلمي 01: الديناميكية الداخلية للكرة الأرضية', summary: 'صفحة عنوان المقطع التعلمي الأول.' },
  6: { category: 'ورقة عمل ومستند تطبيقي', title: 'تقويم خريطة متساوية الشدة للزلزال', summary: 'خريطة نقط الشدة للرسم وتلوين المركز السطحي بالأحمر.' },
  7: { category: 'ورقة عمل ومستند تطبيقي', title: 'خريطة متساوية الشدة (6 نسخ للطباعة)', summary: 'بطاقات جاهزة للتوزيع على التلاميذ.' },
  12: { category: 'ورقة عمل ومستند تطبيقي', title: 'مطبوعة مسجل الزلازل الكلاسيكي والحديث', summary: 'النشاط 1 حول مكونات ومبدأ عمل السيسموغراف.' },
  13: { category: 'ورقة عمل ومستند تطبيقي', title: 'مطبوعة تحليل التسجيل الزلزالي وسلم ريختر', summary: 'زلزال إيران 1997 وجدول الطاقة المحررة TNT.' },
  16: { category: 'ورقة عمل ومستند تطبيقي', title: 'جدول وخريطة الزلازل في شمال إفريقيا', summary: 'توزع الزلازل من قابس إلى أغادير.' },
  17: { category: 'ورقة عمل ومستند تطبيقي', title: 'خريطة السلاسل الجبلية في شمال إفريقيا', summary: 'الأطلس التلي والأطلس الصحراوي.' },
  28: { category: 'ورقة عمل ومستند تطبيقي', title: 'مطبوعة الصفائح التكتونية (الوثائق 1–3)', summary: 'خرائط الزلازل والبراكين والظهرات والصفائح.' },
  34: { category: 'ورقة عمل ومستند تطبيقي', title: 'مطبوعة البركنة المرتبطة بالغوص', summary: 'بنية البركان وتجربة قارورة الماء الغازي.' },
  35: { category: 'ورقة عمل ومستند تطبيقي', title: 'مطبوعة تشكل جبال الهيمالايا', summary: 'تقارب الهند وآسيا واختفاء محيط تيتيس.' },
  39: { category: 'ورقة عمل ومستند تطبيقي', title: 'مطبوعة وصف بنية الكرة الأرضية', summary: 'الأعماق والسماكات الدقيقة للطبقات.' },
  46: { category: 'رموز السلامة المخبرية', title: 'ملصق الوقاية من الزلازل (قبل / أثناء / بعد)', summary: 'إرشادات السلامة في المنزل والمدرسة والشارع.' },
  47: { category: 'ورقة عمل ومستند تطبيقي', title: 'غلاف الإجراءات المتبعة للتقليل من أخطار الزلازل', summary: 'صفحة فاصلة ختامية للمقطع الأول.' },
  48: { category: 'فاصل مقطع تعلمي', title: 'غلاف المقطع التعلمي 02: الديناميكية الخارجية للكرة الأرضية', summary: 'صفحة عنوان المقطع التعلمي الثاني.' },
  56: { category: 'ورقة عمل ومستند تطبيقي', title: 'مطبوعة الصخور المتراصة', summary: 'البازلت، الغرانيت، الغنيس، الشيست.' },
  57: { category: 'ورقة عمل ومستند تطبيقي', title: 'مطبوعة الصخور القابلة للتفتت والمفككة', summary: 'الكلس، الحجر الرملي، الغضار، الرمل.' },
  66: { category: 'ورقة عمل ومستند تطبيقي', title: 'مطبوعة تدخلات الإنسان السلبية والإيجابية', summary: 'صور أمثلة النشاطين 1 و2.' },
  69: { category: 'ورقة عمل ومستند تطبيقي', title: 'صور الرسومات والنقوش الصخرية بالهقار والطاسيلي', summary: 'شواهد المناخ الرطب القديم وتطور المنظر.' },
  70: { category: 'فاصل مقطع تعلمي', title: 'غلاف المقطع التعلمي 03: استغلال الموارد الطبيعية الباطنية', summary: 'صفحة عنوان المقطع التعلمي الثالث.' },
  73: { category: 'ورقة عمل ومستند تطبيقي', title: 'خريطة الجزائر — المعادن والطاقة', summary: 'توزع حقول البترول والغاز والمناجم وثروات المستقبل.' },
  84: { category: 'فاصل مقطع تعلمي', title: 'غلاف المقطع التعلمي 04: التربة، ثروة طبيعية هشة', summary: 'صفحة عنوان المقطع التعلمي الرابع.' },
  91: { category: 'ورقة عمل ومستند تطبيقي', title: 'خريطتا التساقط والغطاء النباتي في الجزائر', summary: 'العلاقة الطردية بين التساقط والغطاء النباتي.' },
  92: { category: 'ورقة عمل ومستند تطبيقي', title: 'تجربة قدرة احتفاظ التربة بالماء', summary: 'التركيب التجريبي والجدول وبنية مسامات التربة.' },
  101: { category: 'خاتمة وتوثيق الأستاذ', title: 'صفحة الخاتمة والتوثيق', summary: 'نهاية ملف مذكرات السنة الثالثة متوسط (101 صفحة).' },
};

/** فهرس كامل لجميع صفحات الملف المصدري (101/101 صفحة) دون أي نقص. */
export const ARCHIVE_3AM_PAGES: ArchivedPageRecord[] = Array.from({ length: 101 }, (_, i) => {
  const pageNumber = i + 1;
  const special = SPECIAL_PAGE_TITLES[pageNumber];
  const matchedLesson = ARCHIVE_3AM_LESSONS.find((l) => {
    const r = MEMO_3AM_PAGE_RANGES[l.memoNumber || ''];
    return r && pageNumber >= r.start && pageNumber <= r.end;
  });
  const pageMediaIds = ARCHIVE_3AM_MEDIA.filter((m) => m.sourcePage === pageNumber).map((m) => m.id);
  const pageTableIds = ARCHIVE_3AM_EXTRA_TABLES.filter((t) => t.sourcePage === pageNumber).map((t) => t.id);
  const pageWorksheetIds = ARCHIVE_3AM_WORKSHEETS.filter(
    (w) => pageNumber >= w.sourcePage && pageNumber <= (w.sourcePageEnd ?? w.sourcePage)
  ).map((w) => w.id);

  if (special) {
    return {
      pageNumber,
      category: special.category,
      title: special.title,
      summary: special.summary,
      memoNumber: matchedLesson?.memoNumber,
      mediaIds: pageMediaIds,
      tableIds: pageTableIds,
      relatedWorksheetIds: pageWorksheetIds,
    };
  }

  return {
    pageNumber,
    category: 'مذكرة تعليمية',
    title: matchedLesson
      ? `مذكرة ${matchedLesson.memoNumber}: ${matchedLesson.ta3alom}`
      : `صفحة ${pageNumber} من مذكرات السنة الثالثة متوسط`,
    summary: matchedLesson
      ? `${matchedLesson.maqta} — ${matchedLesson.mawrid}`
      : 'محتوى بيداغوجي من الملف المصدري.',
    memoNumber: matchedLesson?.memoNumber,
    mediaIds: pageMediaIds,
    tableIds: pageTableIds,
    relatedWorksheetIds: pageWorksheetIds,
  };
});
