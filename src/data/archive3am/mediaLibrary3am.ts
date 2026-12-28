import type { ArchivedMediaItem } from '../memos/archiveSchema';

const m = (
  id: string,
  title: string,
  mediaType: ArchivedMediaItem['mediaType'],
  file: string,
  sourcePage: number,
  description: string,
  links: {
    memoNumber?: string;
    relatedLessonId?: string;
    relatedActivityId?: string;
    relatedExperimentId?: string;
    relatedWorksheetId?: string;
    tags?: string[];
  } = {}
): ArchivedMediaItem => ({
  id,
  level: '3am',
  title,
  mediaType,
  imageUrl: `/assets/3am_archive/${file}`,
  description,
  sourcePage,
  memoNumber: links.memoNumber,
  relatedLessonId: links.relatedLessonId,
  relatedActivityId: links.relatedActivityId,
  relatedExperimentId: links.relatedExperimentId,
  relatedWorksheetId: links.relatedWorksheetId,
  tags: links.tags || [],
  canReuseInMemos: true,
});

/**
 * مكتبة الوسائط الأصلية المستخرجة من ملف مذكرات السنة الثالثة متوسط (101 صفحة).
 * جميع المسارات تشير مباشرة إلى الملفات الحقيقية تحت /public/assets/3am_archive/.
 */
export const ARCHIVE_3AM_MEDIA: ArchivedMediaItem[] = [
  // غلاف المقطع 01: الديناميكية الداخلية للكرة الأرضية
  m('med_3am_p001_01', 'غلاف المقطع 01: تسجيل زلزالي ومقطع الكرة الأرضية', 'وثيقة', 'p001_fig08_856bd1fc1a3b.jpg', 1, 'صورة غلاف المقطع التعلمي الأول: الديناميكية الداخلية للكرة الأرضية.', { tags: ['غلاف', 'مقطع 1', 'زلزال'] }),
  m('med_3am_p001_02', 'نموذج البنية الداخلية للكرة الأرضية', 'مخطط', 'p001_fig09_daa7b1ca87b0.jpg', 1, 'تمثيل ثلاثي الأبعاد لطبقات الأرض الداخلية (القشرة، الرداء، النواة).', { memoNumber: '12', relatedLessonId: 'lu_3am_memo_12', relatedActivityId: '3am:12:activity-1', tags: ['بنية الأرض', 'مقطع 1'] }),

  // مذكرة 02: المركز السطحي للزلزال
  m('med_3am_p006_01', 'خريطة نقط الشدة الزلزالية (المدن A–L)', 'وثيقة', 'p006_fig01_4340f3ce6091.jpg', 6, 'خريطة تقويمية لرسم خطوط متساوية الشدة وتلوين المركز السطحي للزلزال بالأحمر.', { memoNumber: '02', relatedLessonId: 'lu_3am_memo_02', relatedWorksheetId: 'ws_3am_p006', tags: ['تقويم', 'مركز سطحي', 'خطوط متساوية الشدة'] }),

  // مذكرة 03: البؤرة وانتشار الأمواج الزلزالية
  m('med_3am_p009_01', 'مخطط تقويمي لانتشار الأمواج الزلزالية (أ، ب، ج)', 'رسم', 'p009_fig01_a3cacc4bb03b.png', 9, 'الشكل 1 لتعيين بيانات البؤرة والمركز السطحي والأمواج الزلزالية.', { memoNumber: '03', relatedLessonId: 'lu_3am_memo_03', tags: ['تقويم', 'بؤرة', 'أمواج زلزالية'] }),
  m('med_3am_p009_02', 'رسم تخطيطي ثلاثي الأبعاد لانتشار الأمواج الزلزالية', 'مخطط', 'p009_fig02_420e74241f0c.jpg', 9, 'يوضح البؤرة والفالق والمركز السطحي وانتشار الأمواج نحو المباني (1–3).', { memoNumber: '03', relatedLessonId: 'lu_3am_memo_03', tags: ['تقويم', 'بؤرة', 'فالق', 'مركز سطحي'] }),

  // مذكرة 04: مسجل الزلازل
  m('med_3am_p011_01', 'تسجيل المحطة 1 (موجات P و S)', 'وثيقة', 'p011_fig01_87bb8fc063e0.png', 11, 'تسجيل زلزالي أول ضمن تقويم تحديد المحطة الأقرب والأبعد.', { memoNumber: '04', relatedLessonId: 'lu_3am_memo_04', tags: ['تقويم', 'تسجيل زلزالي', 'سيسموغرام'] }),
  m('med_3am_p011_02', 'تسجيل المحطة 2 (موجات P و S)', 'وثيقة', 'p011_fig02_5bc218e0d0e5.png', 11, 'تسجيل زلزالي ثانٍ لنفس الزلزال للمقارنة.', { memoNumber: '04', relatedLessonId: 'lu_3am_memo_04', tags: ['تقويم', 'تسجيل زلزالي'] }),
  m('med_3am_p011_03', 'تسجيل المحطة 3 (موجات P و S)', 'وثيقة', 'p011_fig03_c6b35c7a4490.png', 11, 'تسجيل زلزالي ثالث لنفس الزلزال لتحديد المحطة الأقرب للمركز السطحي.', { memoNumber: '04', relatedLessonId: 'lu_3am_memo_04', tags: ['تقويم', 'تسجيل زلزالي'] }),
  m('med_3am_p012_01', 'مسجل الزلازل الكلاسيكي ومسجل الزلازل الحديث', 'أداة مخبر', 'p012_fig01_273fc6205c55.jpg', 12, 'مقارنة بين السيسموغراف الكلاسيكي (نواس، نابض، أسطوانة) والحديث المرتبط بالحاسوب.', { memoNumber: '04', relatedLessonId: 'lu_3am_memo_04', relatedActivityId: '3am:04:activity-1', relatedWorksheetId: 'ws_3am_p012', tags: ['مسجل الزلازل', 'سيسموغراف'] }),
  m('med_3am_p013_01', 'تسجيلان زلزاليان لزلزال إيران (10 ماي 1997)', 'وثيقة', 'p013_fig01_9c1777adeb08.jpg', 13, 'مقارنة سعة الأمواج الزلزالية وزمن الوصول في محطتين م1 وم2.', { memoNumber: '04', relatedLessonId: 'lu_3am_memo_04', relatedActivityId: '3am:04:activity-2', relatedWorksheetId: 'ws_3am_p013', tags: ['تسجيل زلزالي', 'سعة الأمواج'] }),
  m('med_3am_p013_02', 'رسم موضعي لمحطتي الرصد والبؤرة', 'مخطط', 'p013_fig02_b532a7e0fb73.png', 13, 'يوضح المسافة بين المحطة 1 والمحطة 2 وبؤرة الزلزال.', { memoNumber: '04', relatedLessonId: 'lu_3am_memo_04', relatedActivityId: '3am:04:activity-2', relatedWorksheetId: 'ws_3am_p013', tags: ['بؤرة', 'محطة رصد'] }),

  // مذكرة 05: التاريخ الزلزالي لمنطقة شمال إفريقيا
  m('med_3am_p016_01', 'خريطة الزلازل في شمال إفريقيا (خط قسنطينة–أغادير)', 'وثيقة', 'p016_fig01_cfcc3154ec9d.png', 16, 'خريطة توزع الزلازل المسجلة من قابس وتونس عبر الجزائر حتى أغادير.', { memoNumber: '05', relatedLessonId: 'lu_3am_memo_05', relatedActivityId: '3am:05:activity-1', relatedWorksheetId: 'ws_3am_p016', tags: ['شمال إفريقيا', 'خريطة زلازل'] }),
  m('med_3am_p017_01', 'خريطة توزع السلاسل الجبلية في شمال إفريقيا', 'مخطط', 'p017_fig01_5ad83f315e14.png', 17, 'سلسلة جبال الأطلس التلي وسلسلة جبال الأطلس الصحراوي.', { memoNumber: '05', relatedLessonId: 'lu_3am_memo_05', relatedActivityId: '3am:05:activity-1', relatedWorksheetId: 'ws_3am_p017', tags: ['أطلس تلي', 'أطلس صحراوي', 'جبال'] }),

  // مذكرة 06: أسباب الزلازل
  m('med_3am_p020_01', 'رسم تخطيطي لتشكل الطيات والفوالق بفعل قوى الانضغاط', 'مخطط', 'p020_fig01_8ad8071d236b.png', 20, 'مقارنة بين استجابة الصخور المرنة (طيّة) والصلبة (فالق) لقوى الانضغاط.', { memoNumber: '06', relatedLessonId: 'lu_3am_memo_06', relatedActivityId: '3am:06:activity-2', tags: ['تقويم', 'طية', 'فالق', 'انضغاط'] }),

  // مذكرة 07: زحزحة القارات
  m('med_3am_p022_01', 'خريطة حجج فاغنر في نظرية زحزحة القارات', 'وثيقة', 'p022_fig01_05b38ebbca22.jpg', 22, 'تطابق الحواف والمستحاثات (Cynognathus، Mesosaurus، Lystrosaurus، Glossopteris) والصخور القديمة.', { memoNumber: '07', relatedLessonId: 'lu_3am_memo_07', relatedActivityId: '3am:07:activity-1', tags: ['تقويم', 'زحزحة القارات', 'فاغنر', 'مستحاثات'] }),

  // مذكرة 08: الظهرة المحيطية
  m('med_3am_p024_01', 'خريطة قاع المحيط الأطلسي والظهرة المحيطية', 'وثيقة', 'p024_fig01_c8fca8993564.jpg', 24, 'توضح سلسلة ظهرة المحيط الأطلسي الفاصلة بين إفريقيا وأمريكا الجنوبية.', { memoNumber: '08', relatedLessonId: 'lu_3am_memo_08', relatedActivityId: '3am:08:activity-1', tags: ['تقويم', 'ظهرة محيطية', 'الأطلسي'] }),

  // مذكرة 09: نشاط الظهرات والصفائح التكتونية
  m('med_3am_p027_01', 'مقطع ظهرة محيطية وتيارات الحمل الحراري', 'مخطط', 'p027_fig01_9ac7c3748877.jpg', 27, 'حركة التباعد وتجدد اللوح المحيطي فوق الأستينوسفير وصعود الماغما.', { memoNumber: '09', relatedLessonId: 'lu_3am_memo_09', relatedActivityId: '3am:09:activity-2', tags: ['تقويم', 'تيارات الحمل', 'ظهرة', 'ماغما'] }),
  m('med_3am_p028_01', 'خريطة توزع الزلازل والبراكين في العالم', 'وثيقة', 'p028_fig01_f318cc62c728.jpg', 28, 'الوثيقة 1 ضمن مطبوعة العمل الفوجي لتحديد حدود الصفائح.', { memoNumber: '09', relatedLessonId: 'lu_3am_memo_09', relatedActivityId: '3am:09:activity-1', relatedWorksheetId: 'ws_3am_p028', tags: ['زلازل', 'براكين', 'صفائح'] }),
  m('med_3am_p028_02', 'خريطة توزع الظهرات المحيطية في العالم', 'وثيقة', 'p028_fig02_8926c7336825.jpg', 28, 'الوثيقة 2 توضح شبكة الظهرات المحيطية العالمية.', { memoNumber: '09', relatedLessonId: 'lu_3am_memo_09', relatedActivityId: '3am:09:activity-1', relatedWorksheetId: 'ws_3am_p028', tags: ['ظهرات محيطية'] }),
  m('med_3am_p028_03', 'خريطة صفائح القشرة الأرضية وأنماط حركتها', 'مخطط', 'p028_fig03_39cb1f903102.jpg', 28, 'الوثيقة 3 تعرض الصفائح الكبرى والصغرى وأسهم التقارب والتباعد.', { memoNumber: '09', relatedLessonId: 'lu_3am_memo_09', relatedActivityId: '3am:09:activity-1', relatedWorksheetId: 'ws_3am_p028', tags: ['صفائح تكتونية', 'تقارب', 'تباعد'] }),

  // مذكرة 11: الظواهر المرتبطة بالغوص
  m('med_3am_p033_01', 'رسم تخطيطي للغوص والظواهر المرتبطة به', 'مخطط', 'p033_fig01_50c75814817a.jpg', 33, 'انزلاق الليتوسفير المحيطي تحت القاري مع تشكل خندق وزلازل وبركنة انفجارية وسلسلة جبلية.', { memoNumber: '11', relatedLessonId: 'lu_3am_memo_11', relatedActivityId: '3am:11:activity-1', tags: ['تقويم', 'غوص', 'بركنة انفجارية'] }),
  m('med_3am_p034_01', 'تجربة دور الغازات في قذف المواد البركانية', 'تجربة', 'p034_fig01_84889e3c1992.jpg', 34, 'مقارنة اندفاع السدادة وتدفق الماء الغازي عند رج القارورة.', { memoNumber: '11', relatedLessonId: 'lu_3am_memo_11', relatedActivityId: '3am:11:activity-1', relatedExperimentId: 'exp_3am_volcano_gas', relatedWorksheetId: 'ws_3am_p034', tags: ['تجربة', 'غازات', 'بركان'] }),
  m('med_3am_p034_02', 'مقطع بركان انفجاري في منطقة الغوص', 'مخطط', 'p034_fig02_eec7004963a9.jpg', 34, 'الوثيقة 2 توضح انصهار القشرة المحيطية وصعود الماغما الغنية بالغازات.', { memoNumber: '11', relatedLessonId: 'lu_3am_memo_11', relatedActivityId: '3am:11:activity-1', relatedWorksheetId: 'ws_3am_p034', tags: ['غوص', 'ماغما', 'بركان انفجاري'] }),
  m('med_3am_p034_03', 'بنية البركان ونواتج الثوران البركاني', 'رسم', 'p034_fig03_b51f41c4f1a7.jpg', 34, 'الوثيقة 1 معنونة: الفوهة، العمود البركاني، غرفة ماغماتية، لافا، مقذوفات ورماد.', { memoNumber: '11', relatedLessonId: 'lu_3am_memo_11', relatedActivityId: '3am:11:activity-1', relatedWorksheetId: 'ws_3am_p034', tags: ['بنية البركان', 'نواتج بركانية'] }),
  m('med_3am_p035_01', 'مراحل تشكل جبال الهيمالايا (123، 60، 23 مليون سنة)', 'مخطط', 'p035_fig01_fd115deaca27.jpg', 35, 'تطور تقارب الصفيحة الهندية والآسيوية واختفاء محيط تيتيس ثم التصادم القاري.', { memoNumber: '11', relatedLessonId: 'lu_3am_memo_11', relatedActivityId: '3am:11:activity-2', relatedWorksheetId: 'ws_3am_p035', tags: ['هيمالايا', 'تصادم', 'تيتيس'] }),

  // مذكرة 12: البنية الداخلية للكرة الأرضية
  m('med_3am_p038_01', 'مقطع يوضح البنية الداخلية للأرض والانقطاعات الثلاثة', 'مخطط', 'p038_fig01_f6503312ee06.png', 38, 'انقطاع Mohorovicic وGutenberg وLehman بين القشرة والرداء والنواة.', { memoNumber: '12', relatedLessonId: 'lu_3am_memo_12', relatedActivityId: '3am:12:activity-1', tags: ['تقويم', 'موهو', 'غوتنبرغ', 'ليمان'] }),
  m('med_3am_p039_01', 'نموذج ثلاثي الأبعاد لطبقات الأرض الداخلية', 'صورة', 'p039_fig01_8ad0dca10c49.jpg', 39, 'مرفق بمطبوعة العمل الفوجي حول السماكات وطبيعة كل طبقة.', { memoNumber: '12', relatedLessonId: 'lu_3am_memo_12', relatedActivityId: '3am:12:activity-1', relatedWorksheetId: 'ws_3am_p039', tags: ['ليتوسفير', 'أستينوسفير', 'نواة'] }),

  // مذكرة 13: التكتونية في حوض البحر الأبيض المتوسط
  m('med_3am_p042_01', 'مخطط فراغي لزحزحة الصفيحة الإفريقية نحو الأوروآسيوية', 'مخطط', 'p042_fig01_17c55e7a6560.png', 42, 'نشاط الظهرات وزحزحة إفريقيا نحو الشمال ونتائجها على حوض المتوسط.', { memoNumber: '13', relatedLessonId: 'lu_3am_memo_13', tags: ['تقويم', 'المتوسط', 'صفيحة إفريقية'] }),
  m('med_3am_p042_02', 'مقارنة الغوص أسفل إيطاليا والتصادم في شمال إفريقيا', 'مخطط', 'p042_fig02_f928a6d311db.png', 42, 'رسم توضيحي يربط نشاط الظهرات ببركنة إيطاليا وسلاسل شمال إفريقيا.', { memoNumber: '13', relatedLessonId: 'lu_3am_memo_13', relatedActivityId: '3am:13:activity-2', tags: ['تقويم', 'إيطاليا', 'شمال إفريقيا', 'تصادم'] }),

  // مذكرة 14: الإجراءات الوقائية والتنبئية
  m('med_3am_p046_01', 'ملصق الوقاية: أثناء حدوث الزلزال', 'وثيقة', 'p046_fig01_0f1bfe15ac8a.jpg', 46, 'قاعدة انحنِ، احتمِ، وتمسك جيداً في المنزل والمدرسة والشارع والسيارة.', { memoNumber: '14', relatedLessonId: 'lu_3am_memo_14', relatedActivityId: '3am:14:activity-2', relatedWorksheetId: 'ws_3am_p046', tags: ['تقويم', 'وقاية', 'أثناء الزلزال'] }),
  m('med_3am_p046_02', 'ملصق الوقاية: بعد حدوث الزلزال', 'وثيقة', 'p046_fig02_6e05b170dee0.jpg', 46, 'التحكم في الطوارئ وإغلاق الغاز والكهرباء واتباع التعليمات الرسمية.', { memoNumber: '14', relatedLessonId: 'lu_3am_memo_14', relatedActivityId: '3am:14:activity-2', relatedWorksheetId: 'ws_3am_p046', tags: ['تقويم', 'وقاية', 'بعد الزلزال'] }),
  m('med_3am_p046_03', 'ملصق الوقاية: قبل حدوث الزلزال', 'وثيقة', 'p046_fig03_fca19eb483cf.jpg', 46, 'التهيؤ مع العائلة وحقيبة الطوارئ وتحديد الأماكن الآمنة والخطرة في المنزل.', { memoNumber: '14', relatedLessonId: 'lu_3am_memo_14', relatedActivityId: '3am:14:activity-2', relatedWorksheetId: 'ws_3am_p046', tags: ['تقويم', 'وقاية', 'قبل الزلزال'] }),

  // غلاف المقطع 02: الديناميكية الخارجية للكرة الأرضية
  m('med_3am_p048_01', 'غلاف المقطع 02: منظر طبيعي صخري متآكل', 'صورة', 'p048_fig06_27b7ae479505.jpg', 48, 'صورة غلاف المقطع التعلمي الثاني: الديناميكية الخارجية للكرة الأرضية.', { tags: ['غلاف', 'مقطع 2', 'منظر طبيعي'] }),

  // مذكرة 16: اختلاف مكاشف الصخور
  m('med_3am_p052_01', 'مكشف صخور مطوية (جبال)', 'صورة', 'p052_fig01_fe34b949471a.jpg', 52, 'صورة حقلية لطبقات صخرية مطوية بفعل الانضغاط.', { memoNumber: '16', relatedLessonId: 'lu_3am_memo_16', tags: ['تقويم', 'مكشف', 'طية'] }),
  m('med_3am_p052_02', 'مكشف صخور مائلة في سلسلة جبلية', 'صورة', 'p052_fig02_eef000395c14.jpg', 52, 'صورة حقلية لطبقات صخرية مائلة.', { memoNumber: '16', relatedLessonId: 'lu_3am_memo_16', tags: ['تقويم', 'مكشف', 'طبقات مائلة'] }),
  m('med_3am_p052_03', 'طية صخرية واضحة التحدب والتقعر', 'صورة', 'p052_fig03_4b507507ca8d.jpg', 52, 'صورة مقربة لطية صخرية ناتجة عن قوى الانضغاط.', { memoNumber: '16', relatedLessonId: 'lu_3am_memo_16', tags: ['تقويم', 'طية'] }),
  m('med_3am_p052_04', 'مكشف صخور متراكبة أفقياً', 'صورة', 'p052_fig04_4690c1130d8a.jpg', 52, 'صورة حقلية لطبقات رسوبية متراكبة أفقياً.', { memoNumber: '16', relatedLessonId: 'lu_3am_memo_16', tags: ['تقويم', 'مكشف', 'طبقات متراكبة'] }),

  // مذكرة 17: تنوع الصخور
  m('med_3am_p056_01', 'صخر البازلت (ماغماتي متراص)', 'صورة', 'p056_fig01_e0f6d067ab74.jpg', 56, 'صخر داكن ذو حبيبات معدنية صغيرة ينتج عن الثوران البركاني (تادمايت، تمنراست).', { memoNumber: '17', relatedLessonId: 'lu_3am_memo_17', relatedActivityId: '3am:17:activity-1', relatedWorksheetId: 'ws_3am_p056', tags: ['بازلت', 'صخر ماغماتي'] }),
  m('med_3am_p056_02', 'صخر الغرانيت (ماغماتي متراص)', 'صورة', 'p056_fig02_6a020d5f8b9f.jpg', 56, 'صخر ببلورات مختلفة الألوان يشكل كتلاً هامة في الهقار.', { memoNumber: '17', relatedLessonId: 'lu_3am_memo_17', relatedActivityId: '3am:17:activity-1', relatedWorksheetId: 'ws_3am_p056', tags: ['غرانيت', 'صخر ماغماتي'] }),
  m('med_3am_p056_03', 'صخر الغنيس (متحول متراص)', 'صورة', 'p056_fig03_4625a4e286b3.jpg', 56, 'صخر متحول بطبقات متعددة الألوان ناتج عن تحول الغرانيت.', { memoNumber: '17', relatedLessonId: 'lu_3am_memo_17', relatedActivityId: '3am:17:activity-1', relatedWorksheetId: 'ws_3am_p056', tags: ['غنيس', 'صخر متحول'] }),
  m('med_3am_p056_04', 'صخر الشيست (متحول متراص)', 'صورة', 'p056_fig04_b06c1c77ddef.jpg', 56, 'صخر متورق ناتج عن تحول الغضار بفعل الحرارة والضغط.', { memoNumber: '17', relatedLessonId: 'lu_3am_memo_17', relatedActivityId: '3am:17:activity-1', relatedWorksheetId: 'ws_3am_p056', tags: ['شيست', 'صخر متحول'] }),
  m('med_3am_p057_01', 'صخر الكلس (رسوبي قابل للتفتت)', 'صورة', 'p057_fig01_a860e6c586d9.jpg', 57, 'صخر رسوبي شائع في الأطلس التلي والهضاب العليا.', { memoNumber: '17', relatedLessonId: 'lu_3am_memo_17', relatedActivityId: '3am:17:activity-2', relatedWorksheetId: 'ws_3am_p057', tags: ['كلس', 'صخر رسوبي'] }),
  m('med_3am_p057_02', 'الحجر الرملي (رسوبي قابل للتفتت)', 'صورة', 'p057_fig02_ca8c0ab46be5.jpg', 57, 'صخر رسوبي صحراوي متكون من طبقات رملية وأملاح معدنية.', { memoNumber: '17', relatedLessonId: 'lu_3am_memo_17', relatedActivityId: '3am:17:activity-2', relatedWorksheetId: 'ws_3am_p057', tags: ['حجر رملي', 'صخر رسوبي'] }),
  m('med_3am_p057_03', 'الغضار (رسوبي مفكك/متفتت)', 'صورة', 'p057_fig03_82e5713a3b2b.jpg', 57, 'صخر رسوبي بدقائق ناعمة يطلق رائحة مميزة عند ترطيبه.', { memoNumber: '17', relatedLessonId: 'lu_3am_memo_17', relatedActivityId: '3am:17:activity-2', relatedWorksheetId: 'ws_3am_p057', tags: ['غضار', 'صخر رسوبي'] }),
  m('med_3am_p057_04', 'الرمل (رسوبي مفكك)', 'صورة', 'p057_fig04_f8a429a35b5d.jpg', 57, 'صخر مفكك تنقله الرياح مشكلة الكثبان الرملية.', { memoNumber: '17', relatedLessonId: 'lu_3am_memo_17', relatedActivityId: '3am:17:activity-2', relatedWorksheetId: 'ws_3am_p057', tags: ['رمل', 'صخر رسوبي'] }),

  // مذكرة 18: الخواص الفيزيوكيميائية للصخور
  m('med_3am_p059_01', 'سلم موهس للصلابة (القساوة)', 'مخطط', 'p059_fig01_66dd9627295f.jpg', 59, 'سلم ترتيب قساوة المعادن من الطلق (1) إلى الألماس (10).', { memoNumber: '18', relatedLessonId: 'lu_3am_memo_18', relatedActivityId: '3am:18:activity-1', relatedExperimentId: 'exp_3am_rock_props', tags: ['تقويم', 'سلم موهس', 'صلابة', 'قساوة'] }),
  m('med_3am_p059_02', 'اختبار تماسك صخر الغرانيت', 'تجربة', 'p059_fig02_4fbfd567050d.jpg', 59, 'الغرانيت صخر صلب ومتماسك.', { memoNumber: '18', relatedLessonId: 'lu_3am_memo_18', relatedActivityId: '3am:18:activity-1', relatedExperimentId: 'exp_3am_rock_props', tags: ['تقويم', 'تجربة', 'غرانيت'] }),
  m('med_3am_p059_03', 'اختبار تماسك صخر الكلس', 'تجربة', 'p059_fig03_1439039e9ef0.jpg', 59, 'الكلس صخر قابل للتفتت متوسط الصلابة.', { memoNumber: '18', relatedLessonId: 'lu_3am_memo_18', relatedActivityId: '3am:18:activity-1', relatedExperimentId: 'exp_3am_rock_props', tags: ['تقويم', 'تجربة', 'كلس'] }),
  m('med_3am_p059_04', 'اختبار تماسك الرمل', 'تجربة', 'p059_fig04_07485f8fbe5d.jpg', 59, 'الرمل صخر مفكك ونفوذ للماء.', { memoNumber: '18', relatedLessonId: 'lu_3am_memo_18', relatedActivityId: '3am:18:activity-1', relatedExperimentId: 'exp_3am_rock_props', tags: ['تقويم', 'تجربة', 'رمل'] }),
  m('med_3am_p059_05', 'اختبار تماسك الغضار', 'تجربة', 'p059_fig05_35178953016b.jpg', 59, 'الغضار هش وقابل للتفتت غير نفوذ.', { memoNumber: '18', relatedLessonId: 'lu_3am_memo_18', relatedActivityId: '3am:18:activity-1', relatedExperimentId: 'exp_3am_rock_props', tags: ['تقويم', 'تجربة', 'غضار'] }),

  // مذكرة 19: أثر العوامل المناخية
  m('med_3am_p062_01', 'دورة الحت والنقل والترسيب في المنظر الطبيعي', 'مخطط', 'p062_fig01_4364bafab257.jpg', 62, 'تأثير الحرارة والثلوج والأمطار في حت الجبال ثم نقل النواتج وترسيبها في البحيرة والبحر.', { memoNumber: '19', relatedLessonId: 'lu_3am_memo_19', relatedActivityId: '3am:19:activity-2', tags: ['تقويم', 'حت', 'نقل', 'ترسيب', 'عوامل مناخية'] }),

  // مذكرة 20: دور الإنسان في تطور المنظر الطبيعي
  m('med_3am_p065_01', 'خريطة مشروع السد الأخضر بالجزائر', 'وثيقة', 'p065_fig01_a501a48a2ad0.jpg', 65, 'مرفق تقويم التدخل الإيجابي للإنسان لوقف التصحر.', { memoNumber: '20', relatedLessonId: 'lu_3am_memo_20', tags: ['تقويم', 'السد الأخضر', 'تشجير'] }),
  m('med_3am_p065_02', 'صورة جوية للحد الفاصل بين التشجير والصحراء', 'صورة', 'p065_fig02_fb27b84ba628.jpg', 65, 'توضح أثر التشجير في تثبيت التربة والحد من زحف الرمال.', { memoNumber: '20', relatedLessonId: 'lu_3am_memo_20', tags: ['تقويم', 'تشجير', 'تصحر'] }),
  m('med_3am_p066_01', 'أمثلة التدخل السلبي للإنسان (1–3)', 'صورة', 'p066_fig01_c2c04614e1ac.jpg', 66, 'قطع الأشجار، الرعي الجائر، واستغلال المناجم دون احتياطات.', { memoNumber: '20', relatedLessonId: 'lu_3am_memo_20', relatedActivityId: '3am:20:activity-1', relatedWorksheetId: 'ws_3am_p066', tags: ['تدخل سلبي', 'قطع أشجار', 'رعي جائر'] }),
  m('med_3am_p066_02', 'أمثلة التدخل الإيجابي للإنسان (السدود، المصطبات، التشجير، المتراس)', 'صورة', 'p066_fig02_fd3a0bc24646.jpg', 66, 'إقامة السدود، المصطبات، حملات التشجير، وإنجاز المتراس.', { memoNumber: '20', relatedLessonId: 'lu_3am_memo_20', relatedActivityId: '3am:20:activity-2', relatedWorksheetId: 'ws_3am_p066', tags: ['تدخل إيجابي', 'سدود', 'مصطبات'] }),

  // مذكرة 21: تاريخ منظر طبيعي (الهقار والطاسيلي)
  m('med_3am_p069_01', 'نقوش صخرية بالهقار والطاسيلي — مشهد 1', 'صورة', 'p069_fig01_35dbbe4d19ef.jpg', 69, 'رسومات صخرية قديمة تدل على مناخ رطب سابق.', { memoNumber: '21', relatedLessonId: 'lu_3am_memo_21', relatedActivityId: '3am:21:activity-1', relatedWorksheetId: 'ws_3am_p069', tags: ['الطاسيلي', 'الهقار', 'نقوش'] }),
  m('med_3am_p069_02', 'نقوش صخرية لحيوانات المراعي في الطاسيلي', 'صورة', 'p069_fig02_8eeeffb848db.jpg', 69, 'رسومات أبقار ومشاهد رعي تعود لفترة رطبة بالصحراء.', { memoNumber: '21', relatedLessonId: 'lu_3am_memo_21', relatedActivityId: '3am:21:activity-1', relatedWorksheetId: 'ws_3am_p069', tags: ['الطاسيلي', 'مناخ قديم'] }),
  m('med_3am_p069_03', 'نقوش صخرية لصيادين وقطعان ماشية', 'صورة', 'p069_fig03_29408513ed38.jpg', 69, 'شواهد على ممارسة الصيد والرعي والوفرة المائية قديماً.', { memoNumber: '21', relatedLessonId: 'lu_3am_memo_21', relatedActivityId: '3am:21:activity-1', relatedWorksheetId: 'ws_3am_p069', tags: ['الهقار', 'نقوش صخرية'] }),
  m('med_3am_p069_04', 'رسم صخري ملون بالصحراء الجزائرية', 'صورة', 'p069_fig04_05c4e0fb484d.jpg', 69, 'لوحة جدارية قديمة لحيوانات وبشر في الطاسيلي.', { memoNumber: '21', relatedLessonId: 'lu_3am_memo_21', relatedActivityId: '3am:21:activity-1', relatedWorksheetId: 'ws_3am_p069', tags: ['الطاسيلي'] }),
  m('med_3am_p069_05', 'نقش صخري للزرافة بالحجم الكبير في الطاسيلي', 'صورة', 'p069_fig05_157811fa4cb7.jpg', 69, 'دليل بيولوجي على وجود سهول وأشجار ومياه في الماضي.', { memoNumber: '21', relatedLessonId: 'lu_3am_memo_21', relatedActivityId: '3am:21:activity-1', relatedWorksheetId: 'ws_3am_p069', tags: ['الهقار', 'زرافة'] }),
  m('med_3am_p069_06', 'نقوش صخرية لإبل ومواشٍ', 'صورة', 'p069_fig06_79aff64b69eb.jpg', 69, 'شواهد على تغير المناخ التدريجي نحو الجفاف.', { memoNumber: '21', relatedLessonId: 'lu_3am_memo_21', relatedActivityId: '3am:21:activity-1', relatedWorksheetId: 'ws_3am_p069', tags: ['تصحر', 'تغير مناخي'] }),
  m('med_3am_p069_07', 'مشهد صيد ورعي محفور على صخور الطاسيلي', 'صورة', 'p069_fig07_2d8d0defaacb.jpg', 69, 'يوثق الحياة اليومية للإنسان القديم قبل التصحر.', { memoNumber: '21', relatedLessonId: 'lu_3am_memo_21', relatedActivityId: '3am:21:activity-1', relatedWorksheetId: 'ws_3am_p069', tags: ['الطاسيلي', 'تاريخ منظر'] }),

  // غلاف المقطع 03: استغلال الموارد الطبيعية الباطنية
  m('med_3am_p070_01', 'غلاف المقطع 03: استخراج البترول والطاقات المتجددة', 'صورة', 'p070_fig06_6e072157077f.jpg', 70, 'غلاف المقطع التعلمي الثالث: استغلال الموارد الطبيعية الباطنية.', { tags: ['غلاف', 'مقطع 3', 'بترول', 'طاقات متجددة'] }),

  // مذكرة 22: الثروات الطبيعية الباطنية في الجزائر
  m('med_3am_p073_01', 'خريطة الجزائر: المعادن والطاقة وثروات المستقبل', 'وثيقة', 'p073_fig01_9732325e1289.jpg', 73, 'توزع حقول البترول والغاز ومناجم الحديد والفوسفات والمياه الجوفية بالجزائر.', { memoNumber: '22', relatedLessonId: 'lu_3am_memo_22', relatedActivityId: '3am:22:activity-1', relatedWorksheetId: 'ws_3am_p073', tags: ['الجزائر', 'معادن', 'طاقة', 'بترول', 'غاز'] }),

  // مذكرة 23: خواص البترول
  m('med_3am_p075_01', 'تجربتا الكشف عن خواص البترول الخام (الكثافة والاحتراق)', 'تجربة', 'p075_fig01_a0f9b29b8352.jpg', 75, 'الوثيقة 1 (رج البترول مع الماء) والوثيقة 2 (اشتعال البترول وتكون بقعة سوداء).', { memoNumber: '23', relatedLessonId: 'lu_3am_memo_23', relatedActivityId: '3am:23:activity-2', relatedExperimentId: 'exp_3am_oil_density', tags: ['تجربة', 'بترول', 'كثافة', 'احتراق'] }),

  // غلاف المقطع 04: التربة ثروة طبيعية هشة
  m('med_3am_p084_01', 'غلاف المقطع 04: التربة الزراعية ونمو النبات', 'صورة', 'p084_fig05_001be60b2d6e.jpg', 84, 'غلاف المقطع التعلمي الرابع: التربة، ثروة طبيعية هشة.', { tags: ['غلاف', 'مقطع 4', 'تربة'] }),

  // مذكرة 28: مكونات التربة
  m('med_3am_p087_01', 'جهاز برلز (Berlèse) لاستخلاص كائنات التربة', 'أداة مخبر', 'p087_fig01_748cf8b28513.jpg', 87, 'رسم تخطيطي معنون وصورة حقيقية لجهاز برلز المزود بمصباح وقمع وإناء كحول.', { memoNumber: '28', relatedLessonId: 'lu_3am_memo_28', relatedActivityId: '3am:28:activity-2', relatedExperimentId: 'exp_3am_berlese', tags: ['برلز', 'كائنات التربة', 'تجربة'] }),

  // مذكرة 29: بنية التربة وكثافة الغطاء النباتي
  m('med_3am_p091_01', 'خريطتا توزع التساقط والغطاء النباتي في الجزائر', 'وثيقة', 'p091_fig01_d49b543a1ef4.jpg', 91, 'مقارنة العلاقة الطردية بين كمية التساقط وكثافة الغطاء النباتي من الشمال نحو الجنوب.', { memoNumber: '29', relatedLessonId: 'lu_3am_memo_29', relatedActivityId: '3am:29:activity-1', relatedWorksheetId: 'ws_3am_p091', tags: ['تساقط', 'غطاء نباتي', 'الجزائر'] }),
  m('med_3am_p092_01', 'التركيب التجريبي لقياس احتفاظ التربة بالماء', 'تجربة', 'p092_fig01_5490556e8251.png', 92, 'سكب 100 مل من الماء على ثلاث عينات جافة: رمل، غضار، دبال.', { memoNumber: '29', relatedLessonId: 'lu_3am_memo_29', relatedActivityId: '3am:29:activity-1', relatedExperimentId: 'exp_3am_soil_retention', relatedWorksheetId: 'ws_3am_p092', tags: ['تجربة', 'نفاذية', 'احتفاظ بالماء'] }),
  m('med_3am_p092_02', 'بنية التربة: منفردة، متراصة، وإسفنجية', 'مخطط', 'p092_fig02_c3b8bee20871.jpg', 92, 'مقارنة مسامية التربة (أ) المنفردة و(ب) المتراصة و(ج) الإسفنجية.', { memoNumber: '29', relatedLessonId: 'lu_3am_memo_29', relatedActivityId: '3am:29:activity-1', relatedWorksheetId: 'ws_3am_p092', tags: ['بنية التربة', 'مسامية'] }),
  m('med_3am_p092_03', 'رسم حجم الحبيبات والمسامات في التربة', 'مخطط', 'p092_fig03_4e0eddb2e97a.png', 92, 'العلاقة العكسية بين حجم الحبيبات والمسامات وقدرة الاحتفاظ بالماء.', { memoNumber: '29', relatedLessonId: 'lu_3am_memo_29', relatedActivityId: '3am:29:activity-1', relatedWorksheetId: 'ws_3am_p092', tags: ['حبيبات', 'مسامات'] }),

  // مذكرة 31: تشكل التربة
  m('med_3am_p097_01', 'مراحل تشكل التربة وتطور الآفاق (C → A → A+B+C)', 'مخطط', 'p097_fig01_fc60ce9aba85.jpg', 97, 'تفتت الصخرة الأم (C) وتراكم الدبال وتطور آفاق التربة A وB تحت تأثير المناخ والغطاء النباتي.', { memoNumber: '31', relatedLessonId: 'lu_3am_memo_31', relatedActivityId: '3am:31:activity-1', tags: ['تقويم', 'آفاق التربة', 'الصخرة الأم', 'تشكل التربة'] }),
];
