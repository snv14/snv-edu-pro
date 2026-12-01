import React, { useMemo, useState, useEffect } from 'react';
import { generateDistributionDocx } from "../utils/docxExportDistribution";
import { generateDistributionPdf } from "../utils/pdfExportDistribution";
import { LessonMemo, MemoConfig } from '../types';
import { TeacherOfficialStamp } from './TeacherOfficialStamp';
import { ActionMenu, PageTemplateSwitcher } from './ActionMenu';
import { usePageTemplate } from '../hooks/usePageTemplate';
import { LESSONS_1AM } from '../data/memos/lessons1am';
import { LESSONS_2AM } from '../data/memos/lessons2am';
import { LESSONS_3AM } from '../data/memos/lessons3am';
import { LESSONS_4AM } from '../data/memos/lessons4am';
import { generateAnnualDistribution, AnnualCalendarEvent } from '../utils/annualDistributionGenerator';
import { 
  OFFICIAL_1AM_DISTRIBUTION, 
  OFFICIAL_2AM_DISTRIBUTION, 
  OFFICIAL_3AM_DISTRIBUTION, 
  OFFICIAL_4AM_DISTRIBUTION,
  OfficialAnnualDistributionRow 
} from '../data/curriculum/officialAnnualDistributionData';
import { CalendarAdjustmentModal } from './CalendarAdjustmentModal';
import { annualDistributionVersion, migrateFirstYearDistribution, migrateSecondYearDistribution } from '../utils/annualDistributionMigration';
import { 
  SchoolCalendarSettings, 
  getDefaultCalendarSettings, 
  recalculateDistributionRows, 
  syncCalendarToDailyLogbook,
  syncCalendarToAllLevels,
  deriveDefaultSchoolEntryDate,
  deriveSchoolYearFromDate,
  ANNUAL_STORAGE_KEY
} from '../utils/annualDistributionDateUtils';

import { Printer, FileDown, Eye, X, RotateCcw, Sparkles, CalendarDays, Clock, Settings2, CalendarCheck, Check } from 'lucide-react';
import { useHandwritingStyle } from '../hooks/useHandwritingStyle';
import { getEffectiveExportFontFamily, isHandwritingActiveFor, HANDWRITING_FONTS } from '../services/handwritingStyle';
import { DocxFontFallbackModal, useDocxFontFallbackDialog } from './DocxFontFallbackModal';
import { DocxFontEmbedError } from '../utils/docxFontEmbed';

interface Props {
  level: "1am" | "2am" | "3am" | "4am";
  config: MemoConfig;
  setConfig?: React.Dispatch<React.SetStateAction<MemoConfig>>;
  showToast: (msg: string) => void;
  curriculumLessons?: LessonMemo[];
  curriculumBackground?: string;
}

export const OfficialAnnualDistribution: React.FC<Props> = ({ level, config, setConfig, showToast, curriculumLessons, curriculumBackground }) => {
  const { settings: hwStyle } = useHandwritingStyle();
  const { template: pageStyleTemplate } = usePageTemplate();
  const hwActive = isHandwritingActiveFor('general', hwStyle);
  const activeDistributionFont = getEffectiveExportFontFamily('pdf', hwStyle, 'general');

  const [showPreview, setShowPreview] = useState(false);
  const [isCalendarModalOpen, setIsCalendarModalOpen] = useState(false);
  const [orientation, setOrientation] = useState<'portrait' | 'landscape'>('portrait');
  const {
    pendingError: pendingWordFontError,
    askFallbackChoice: askWordFallbackChoice,
    confirmFallback: confirmWordFallback,
    exportPdfInstead: exportWordPdfInstead,
    cancelFallback: cancelWordFallback,
  } = useDocxFontFallbackDialog();

  // تنظيف أي تدرجات قديمة من التخزين المحلي لضمان استبدالها الكامل بالتدرج الوزاري الجديد
  useEffect(() => {
    try {
      const oldKeys = [
        'algeria_sciences_annual_dist_v5',
        'algeria_sciences_annual_dist_v4',
        'algeria_sciences_annual_dist_v3',
        'algeria_sciences_annual_dist_v2',
        'algeria_sciences_annual_dist_v1',
        'algeria_sciences_annual_dist',
        'annual_distribution_table',
      ];
      oldKeys.forEach(k => localStorage.removeItem(k));
    } catch {
      // ignore
    }
  }, []);

  // مصدر الصفوف الوزارية الافتراضية المعتمدة
  const officialBaseRows = useMemo<OfficialAnnualDistributionRow[]>(() => {
    const raw =
      level === '1am' ? OFFICIAL_1AM_DISTRIBUTION :
      level === '2am' ? OFFICIAL_2AM_DISTRIBUTION :
      level === '3am' ? OFFICIAL_3AM_DISTRIBUTION :
      OFFICIAL_4AM_DISTRIBUTION;

    return raw.map((row, idx) => {
      const text = [row.maqta, row.mawrid, row.session1, row.session2].join(' ');
      const isHoliday = row.isHoliday ?? /عطلة/.test(text);
      const isExam = row.isExam ?? /إ?ختبار|اختبارات|الفرض المحروس|الفرض/.test(text);
      return {
        ...row,
        week: typeof row.week === 'number' ? row.week : (idx + 1),
        isHoliday,
        isExam,
        lessonType: isHoliday ? 'holiday' as const : isExam ? 'assessment' as const : 'curriculum' as const,
        holidayLabel: isHoliday ? row.holidayLabel || row.mawrid || row.maqta || 'عطلة' : undefined,
      };
    });
  }, [level]);

  // إعدادات الرزنامة وتاريخ الدخول المدرسي والعطل والاختبارات
  const [calendarSettings, setCalendarSettings] = useState<SchoolCalendarSettings>(() => {
    let initialStart = '';
    let initialYear = config.schoolYear;

    try {
      const stored = JSON.parse(localStorage.getItem(ANNUAL_STORAGE_KEY) || '{}');
      if (stored.globalCalendarSettings) {
        return stored.globalCalendarSettings;
      }
      if (stored[level]?.calendarSettings) {
        return stored[level].calendarSettings;
      }
      if (stored[level]?.startDate) {
        initialStart = stored[level].startDate;
      }
    } catch {}

    try {
      const logbook = JSON.parse(localStorage.getItem('daftar_table_v2027') || '{}');
      if (logbook.sequenceStartDate && !initialStart) {
        initialStart = logbook.sequenceStartDate;
      }
    } catch {}

    if (initialStart && !initialYear) {
      initialYear = deriveSchoolYearFromDate(initialStart);
    }

    return getDefaultCalendarSettings(initialYear, initialStart);
  });

  // الصفوف النشطة للتدرج: تُحسب فورياً بناءً على تاريخ الدخول المدرسي لضمان التطابق التام 100%
  const [customRows, setCustomRows] = useState<OfficialAnnualDistributionRow[]>(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(ANNUAL_STORAGE_KEY) || '{}');
      const isFresh = stored[level]?.curriculumDataVersion === annualDistributionVersion(level);
      const base = (isFresh && stored[level]?.items && Array.isArray(stored[level].items) && stored[level].items.length > 0)
        ? stored[level].items
        : officialBaseRows;
      const initialSettings = stored.globalCalendarSettings || stored[level]?.calendarSettings || getDefaultCalendarSettings(config.schoolYear);
      return recalculateDistributionRows(base, initialSettings);
    } catch {}
    return recalculateDistributionRows(officialBaseRows, getDefaultCalendarSettings(config.schoolYear));
  });

  const isReferenceLevel = level === '1am' || level === '2am';

  useEffect(() => {
    if (!isReferenceLevel) return;
    try {
      const stored = JSON.parse(localStorage.getItem(ANNUAL_STORAGE_KEY) || '{}');
      const migrated = level === '1am'
        ? migrateFirstYearDistribution(stored, officialBaseRows)
        : migrateSecondYearDistribution(stored, officialBaseRows);
      if (migrated) {
        localStorage.setItem(ANNUAL_STORAGE_KEY, JSON.stringify(stored));
        if ((window as any).syncToCloud) (window as any).syncToCloud('annualDist', stored);
      }
    } catch (error) { console.error('تعذر حفظ نسخة التدرج السابق:', error); }
  }, [level, isReferenceLevel, officialBaseRows]);

  // عند تغيير المستوى الدراسي، تحميل التدرج الخاص به ومحاذاته مع الرزنامة الحالية
  useEffect(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(ANNUAL_STORAGE_KEY) || '{}');
      const isFresh = stored[level]?.curriculumDataVersion === annualDistributionVersion(level);
      const base = (isFresh && stored[level]?.items && Array.isArray(stored[level].items) && stored[level].items.length > 0)
        ? stored[level].items
        : officialBaseRows;
      const recalculated = recalculateDistributionRows(base, calendarSettings);
      setCustomRows(recalculated);
    } catch {
      setCustomRows(recalculateDistributionRows(officialBaseRows, calendarSettings));
    }
  }, [level, officialBaseRows, calendarSettings]);

  // الاستماع لحدث تحديث الرزنامة من أي مكان في التطبيق (دفتر النصوص، الشريط الجانبي، أو نافذة الضبط)
  useEffect(() => {
    const handleCalendarUpdated = (e: Event) => {
      const customEvent = e as CustomEvent<{ startDate?: string; settings?: SchoolCalendarSettings }>;
      const newSettings = customEvent.detail?.settings;
      if (newSettings && newSettings.startDate) {
        setCalendarSettings(newSettings);
        setCustomRows(prev => {
          const base = prev.length > 0 ? prev : officialBaseRows;
          return recalculateDistributionRows(base, newSettings);
        });
      }
    };
    window.addEventListener('school-calendar-updated', handleCalendarUpdated);
    return () => window.removeEventListener('school-calendar-updated', handleCalendarUpdated);
  }, [officialBaseRows]);

  // Apply an annual distribution received after this screen was mounted.
  useEffect(() => {
    const onSync = (event: Event) => {
      if ((event as CustomEvent).detail?.type !== 'annualDist') return;
      try {
        const stored = JSON.parse(localStorage.getItem(ANNUAL_STORAGE_KEY) || '{}');
        const migrated = level === '1am'
          ? migrateFirstYearDistribution(stored, officialBaseRows)
          : level === '2am'
          ? migrateSecondYearDistribution(stored, officialBaseRows)
          : false;
        if (migrated) {
          localStorage.setItem(ANNUAL_STORAGE_KEY, JSON.stringify(stored));
          if ((window as any).syncToCloud) (window as any).syncToCloud('annualDist', stored);
        }
        const settings = stored.globalCalendarSettings || stored[level]?.calendarSettings;
        const items = stored[level]?.items;
        if (settings) setCalendarSettings(settings);
        if (Array.isArray(items) && items.length) {
          setCustomRows(recalculateDistributionRows(items, settings || calendarSettings));
        }
      } catch (error) {
        console.error('تعذر استعادة التدرج السنوي:', error);
      }
    };
    window.addEventListener('firebase-sync-complete', onSync);
    return () => window.removeEventListener('firebase-sync-complete', onSync);
  }, [level, calendarSettings, officialBaseRows]);

  // عند تغيير السنة الدراسية خارجياً (الشريط الجانبي / إعدادات الحساب)، إعادة حساب وتحديث التدرج فورياً
  useEffect(() => {
    if (!config.schoolYear) return;
    const cleanYear = config.schoolYear.replace(/\s+/g, '');
    const currentClean = (calendarSettings.schoolYear || '').replace(/\s+/g, '');
    if (cleanYear && cleanYear !== currentClean) {
      const derivedStart = deriveDefaultSchoolEntryDate(cleanYear);
      const newSettings = getDefaultCalendarSettings(cleanYear, derivedStart);
      setCalendarSettings(newSettings);
      const currentBase = customRows.length > 0 ? customRows : officialBaseRows;
      const recalculated = recalculateDistributionRows(currentBase, newSettings);
      setCustomRows(recalculated);
      persistRows(recalculated, newSettings);
      syncCalendarToAllLevels(newSettings, getLevelBaseRows);
    }
  }, [config.schoolYear, officialBaseRows]);

  // دالة مساعدة لتوفير التدرج الوزاري الأصلي لأي مستوى
  const getLevelBaseRows = (lvl: '1am' | '2am' | '3am' | '4am'): OfficialAnnualDistributionRow[] => {
    if (lvl === '1am') return OFFICIAL_1AM_DISTRIBUTION;
    if (lvl === '2am') return OFFICIAL_2AM_DISTRIBUTION;
    if (lvl === '3am') return OFFICIAL_3AM_DISTRIBUTION;
    return OFFICIAL_4AM_DISTRIBUTION;
  };

  // حفظ التدرج المحدث في التخزين المحلي والمزامنة
  const persistRows = (rowsToSave: OfficialAnnualDistributionRow[], currentCal: SchoolCalendarSettings) => {
    try {
      const existing = JSON.parse(localStorage.getItem(ANNUAL_STORAGE_KEY) || '{}');
      if (level === '1am') migrateFirstYearDistribution(existing, officialBaseRows);
      if (level === '2am') migrateSecondYearDistribution(existing, officialBaseRows);
      existing.globalCalendarSettings = currentCal;
      existing[level] = {
        startDate: currentCal.startDate,
        orientation,
        items: rowsToSave,
        calendarSettings: currentCal,
        generatedFromCurriculum: true,
        curriculumDataVersion: annualDistributionVersion(level),
        updatedAt: new Date().toISOString()
      };
      localStorage.setItem(ANNUAL_STORAGE_KEY, JSON.stringify(existing));
      if ((window as any).syncToCloud) {
        (window as any).syncToCloud('annualDist', existing);
      }
    } catch (error) {
      console.error('تعذر حفظ التدرج السنوي للربط الذكي:', error);
    }
  };

  // تغيير فوري وسريع للسنة الدراسية مع إعادة حساب التدرج والرزنامة كلياً عبر كل المستويات
  const handleQuickSchoolYearChange = (newYear: string) => {
    if (!newYear) return;
    const derivedStart = deriveDefaultSchoolEntryDate(newYear);
    const newSettings: SchoolCalendarSettings = {
      ...calendarSettings,
      schoolYear: newYear,
      startDate: derivedStart,
    };
    setCalendarSettings(newSettings);
    if (setConfig) {
      setConfig(prev => ({ ...prev, schoolYear: newYear }));
    }
    const currentBase = customRows.length > 0 ? customRows : officialBaseRows;
    const recalculated = recalculateDistributionRows(currentBase, newSettings);
    setCustomRows(recalculated);
    persistRows(recalculated, newSettings);
    syncCalendarToAllLevels(newSettings, getLevelBaseRows);
    showToast(`تم تغيير الموسم الدراسي إلى ${newYear} وتحديث تواريخ التدرجات المحسوبة تلقائياً (ما عدا النماذج المرجعية المعتمدة) 📅`);
  };

  // تغيير فوري لتاريخ الدخول المدرسي مع إعادة حساب التدرج وتحديث السنة الدراسية
  const handleQuickStartDateChange = (newStartDate: string) => {
    if (!newStartDate) return;
    const derivedYear = deriveSchoolYearFromDate(newStartDate);
    const newSettings: SchoolCalendarSettings = {
      ...calendarSettings,
      startDate: newStartDate,
      schoolYear: derivedYear || calendarSettings.schoolYear,
    };
    setCalendarSettings(newSettings);
    if (setConfig && derivedYear) {
      setConfig(prev => ({ ...prev, schoolYear: derivedYear }));
    }
    const currentBase = customRows.length > 0 ? customRows : officialBaseRows;
    const recalculated = recalculateDistributionRows(currentBase, newSettings);
    setCustomRows(recalculated);
    persistRows(recalculated, newSettings);
    syncCalendarToAllLevels(newSettings, getLevelBaseRows);
    showToast(`تم اعتماد تاريخ الدخول ${newStartDate} وتحديث مواعيد التدرجات المحسوبة، باستثناء النماذج المرجعية المعتمدة 📅`);
  };

  // تغيير صيغة عرض التاريخ في التدرج
  const handleDateFormatChange = (fmt: SchoolCalendarSettings['dateFormat']) => {
    const newSettings: SchoolCalendarSettings = { ...calendarSettings, dateFormat: fmt };
    setCalendarSettings(newSettings);
    const currentBase = customRows.length > 0 ? customRows : officialBaseRows;
    const recalculated = recalculateDistributionRows(currentBase, newSettings);
    setCustomRows(recalculated);
    persistRows(recalculated, newSettings);
    syncCalendarToAllLevels(newSettings, getLevelBaseRows);
    showToast(`تم تحديث صيغة عرض التواريخ في التدرج`);
  };

  // تطبيق تعديلات التواريخ بناءً على الدخول المدرسي والعطل والاختبارات
  const handleApplyCalendarSettings = (newSettings: SchoolCalendarSettings, syncWithLogbook: boolean) => {
    setCalendarSettings(newSettings);
    if (setConfig && newSettings.schoolYear) {
      setConfig(prev => ({ ...prev, schoolYear: newSettings.schoolYear }));
    }

    // إعادة حساب تواريخ وأشهر التدرج السنوي بدقة
    const currentBase = customRows.length > 0 ? customRows : officialBaseRows;
    const recalculated = recalculateDistributionRows(currentBase, newSettings);
    
    setCustomRows(recalculated);
    persistRows(recalculated, newSettings);
    syncCalendarToAllLevels(newSettings, getLevelBaseRows);

    if (syncWithLogbook) {
      syncCalendarToDailyLogbook(newSettings.startDate, newSettings);
    }

    showToast(`تم تعديل وحساب تواريخ التدرج السنوي (${newSettings.schoolYear}) بنجاح وفق الدخول والعطل والاختبارات 📅`);
  };

  // مصدر موحّد للمنهاج: يُستخدم نفسه في التدرج والإحصائيات حتى لا يحدث اختلاف بينهما
  const baseLessons = useMemo<LessonMemo[]>(() => {
    const fromCurriculum = curriculumLessons?.filter(l => l.level === level) || [];
    if (fromCurriculum.length > 0) return fromCurriculum;
    if (level === '1am') return LESSONS_1AM;
    if (level === '2am') return LESSONS_2AM;
    if (level === '3am') return LESSONS_3AM;
    return LESSONS_4AM;
  }, [curriculumLessons, level]);

  // تقسيم الصفحات حسب المعيار الوزاري الرسمي
  const pages = useMemo(() => {
    const rows = customRows.length > 0 ? customRows : officialBaseRows;

    const pageSize = level === '2am' && rows.length === 36 ? 12 : 11;
    return Array.from({ length: Math.ceil(rows.length / pageSize) }, (_, index) =>
      rows.slice(index * pageSize, index * pageSize + pageSize)
    ).filter(page => page.length > 0);
  }, [customRows, officialBaseRows, level]);

  const distributionStats = useMemo(() => {
    const rows = (customRows.length > 0 ? customRows : officialBaseRows).filter((row: any) => !row.isHoliday && !row.isExam);
    const unique = (values: string[]) =>
      Array.from(new Set(values.map(v => String(v || '').trim()).filter(Boolean)));

    if (isReferenceLevel && rows.some(row => row.referenceMonthlySchedule)) {
      const curriculumRows = rows.filter(row => !row.isIntroductory && !row.isRemediation);
      const maqtaCount = unique(curriculumRows.flatMap(row => row.maqta.split(/\s+\/\s+/)).filter(Boolean)).length;
      const resourceCount = unique(curriculumRows.flatMap(row => row.mawrid.split(/\s+\/\s+/)).filter(text => /^المورد(?:[\s:]|$)/.test(text))).length;
      const learningUnits = unique(
        curriculumRows.flatMap(row => String(row.learningUnit || '').split(/\s+\/\s+/)).filter(Boolean)
      );
      const activities = curriculumRows.flatMap(row => [row.session1, row.session2])
        .flatMap(text => Array.from(String(text || '').matchAll(/(?:ال)?نشاط[^\n]*/g), m => m[0]))
        .map(text => text.replace(/\s*\((?:تابع|[123])\)/g, '').trim())
        .filter(Boolean);
      return {
        maqtaCount,
        resourceCount,
        ta3alomCount: learningUnits.length > 0 ? learningUnits.length : '—',
        activityCount: unique(activities).length,
      };
    }
    const maqtaCount = unique(rows.map((r: any) => r.maqta)).length;
    const resourceCount = unique(rows.map((r: any) => r.mawrid)).length;
    const ta3alomCount = unique(rows.map((r: any) => r.ta3alom)).length;

    // الأنشطة مأخوذة من قاعدة المنهاج المرتبطة بالمستوى، مع منع التكرار
    const activityValues = baseLessons.flatMap((lesson: any) =>
      Array.isArray(lesson.activities) ? lesson.activities : []
    );
    const activityCount = unique(activityValues).length;

    return { maqtaCount, resourceCount, ta3alomCount, activityCount };
  }, [customRows, officialBaseRows, baseLessons, level]);

  // تعديل مباشر لمحتوى الخلية من قبل الأستاذ
  const handleCellBlur = (rowId: string | undefined, field: keyof OfficialAnnualDistributionRow, value: string) => {
    if (!rowId) return;
    const current = customRows.length > 0 ? [...customRows] : [...officialBaseRows];
    const targetIdx = current.findIndex(r => r.id === rowId);
    if (targetIdx === -1) return;

    if ((current[targetIdx] as any)[field] === value) return; // لا يوجد تغيير

    current[targetIdx] = {
      ...current[targetIdx],
      [field]: value
    };

    setCustomRows(current);
    persistRows(current, calendarSettings);
  };

  // إعادة ضبط واستعادة التدرج الوزاري الأصلي
  const handleResetToOfficial = () => {
    try {
      const existing = JSON.parse(localStorage.getItem(ANNUAL_STORAGE_KEY) || '{}');
      if (level === '1am') migrateFirstYearDistribution(existing, officialBaseRows);
      if (level === '2am') migrateSecondYearDistribution(existing, officialBaseRows);
      delete existing[level];
      localStorage.setItem(ANNUAL_STORAGE_KEY, JSON.stringify(existing));
      if ((window as any).syncToCloud) {
        (window as any).syncToCloud('annualDist', existing);
      }
      const defaultSettings = getDefaultCalendarSettings(config.schoolYear);
      setCalendarSettings(defaultSettings);
      setCustomRows(officialBaseRows);
      showToast('تمت استعادة واستبدال التدرج بالتوزيع الوزاري الأصلي المعتمد بنجاح');
    } catch {
      showToast('تمت استعادة التدرج الوزاري الجديد');
    }
  };

  const waitForAnnualPrintFonts = async () => {
    const wordFont = (HANDWRITING_FONTS[hwStyle.fontId] || HANDWRITING_FONTS.cairo).wordFontName;
    if (document.fonts?.load) {
      await Promise.all([
        document.fonts.load(`400 16px "${wordFont}"`, 'العلوم الطبيعية والحياة'),
        document.fonts.load(`700 16px "${wordFont}"`, 'التدرج السنوي لبناء التعلمات'),
        document.fonts.load('400 16px "Cairo"', 'العلوم الطبيعية والحياة'),
      ]);
    }
    if (document.fonts?.ready) await document.fonts.ready;
  };

  const printAnnualDistribution = async () => {
    await waitForAnnualPrintFonts();
    await new Promise<void>(resolve =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
    );
    window.print();
  };

  const handleExportPdf = async () => {
    try {
      showToast("جاري تجهيز وتوليد ملف PDF للتدرج السنوي...");
      await waitForAnnualPrintFonts();
      const pageEls = Array.from(document.querySelectorAll<HTMLElement>('.annual-export-page'));
      if (!pageEls.length) {
        throw new Error("لا توجد صفحات معروضة للتصدير");
      }
      await generateDistributionPdf(pageEls, orientation, `التدرج_السنوي_${level}_${orientation}.pdf`);
      showToast("✅ تم تنزيل ملف التدرج السنوي PDF بنجاح");
    } catch (error) {
      console.warn("Direct PDF generation issue, falling back to print dialog:", error);
      showToast("⚠️ تعذر التوليد المباشر. جاري فتح نافذة الطباعة كبديل لحفظ PDF...");
      try {
        await printAnnualDistribution();
      } catch (printErr) {
        console.error("Print fallback error:", printErr);
        showToast("❌ حدث خطأ أثناء تجهيز الطباعة/PDF");
      }
    }
  };

  const handlePrint = async () => {
    try {
      showToast("جاري فتح نافذة الطباعة...");
      await printAnnualDistribution();
    } catch (error) {
      console.error(error);
      showToast("حدث خطأ أثناء تجهيز الطباعة");
    }
  };

  const handleExportWord = async () => {
    const runExport = async (allowFallback: boolean) => {
      showToast("جاري تصدير التدرج السنوي إلى Word...");
      const blob = await generateDistributionDocx(
        pages,
        isReferenceLevel ? { ...config, schoolYear: '2026-2027' } : config,
        level,
        orientation,
        { allowFallback }
      );
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `التدرج_السنوي_${level}.docx`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => window.URL.revokeObjectURL(url), 10000);
      showToast(
        allowFallback
          ? "⚠️ تم تصدير التدرج السنوي بخط بديل لعدم تضمين الخط"
          : "✅ تم تصدير التدرج السنوي بنجاح (Word)"
      );
    };

    try {
      await runExport(false);
    } catch (error) {
      if (error instanceof DocxFontEmbedError) {
        const choice = await askWordFallbackChoice(error);
        if (choice === 'fallback') {
          try {
            await runExport(true);
          } catch (fallbackErr) {
            console.error(fallbackErr);
            showToast("❌ حدث خطأ أثناء تصدير Word. تحقق من البيانات وحاول ثانية");
          }
        } else if (choice === 'pdf') {
          await handleExportPdf();
        } else {
          showToast("تم إلغاء تصدير Word");
        }
        return;
      }
      console.error(error);
      showToast("❌ حدث خطأ أثناء تصدير Word. تحقق من البيانات وحاول ثانية");
    }
  };

  const handlePlainTextPaste = (e: React.ClipboardEvent<HTMLElement>) => {
    const target = e.target as HTMLElement | null;
    if (!target || !target.isContentEditable) return;
    e.preventDefault();
    const plain = e.clipboardData?.getData('text/plain') ?? '';
    document.execCommand('insertText', false, plain);
  };

  const DocumentPages = () => (
    <div
      id="official-distribution-content"
      dir="rtl"
      onPaste={handlePlainTextPaste}
      className={`relative page-desk page-desk--distribution flex flex-col items-stretch p-4 print:p-0 print:bg-white w-full ${hwActive ? 'hw-notebook-scope' : ''} ${orientation === 'landscape' ? 'print-orientation-landscape' : ''}`}
      style={{ fontFamily: activeDistributionFont }}
    >
      {pageStyleTemplate === 'classic' && curriculumBackground && (
        <div
          className="absolute inset-0 pointer-events-none z-0 rounded-2xl overflow-hidden print:hidden"
          aria-hidden="true"
          style={{
            backgroundImage: "linear-gradient(rgba(255,255,255,0.08), rgba(255,255,255,0.16)), url(" + curriculumBackground + ")",
            backgroundSize: 'cover',
            backgroundPosition: 'center',
            backgroundRepeat: 'no-repeat',
          }}
        />
      )}
      <style>{`
        .editable-cell:hover { background-color: rgba(0,0,0,0.02); }
        .editable-cell:focus { outline: 2px solid #1f6fc9; outline-offset: 1px; background-color: #eff6fe; }
        @media print { .editable-cell:focus { outline: none; background-color: transparent; } }
      `}</style>

      {pages.map((page, pageIndex) => (
        <div key={pageIndex} data-orientation={orientation}
          className={`print-document annual-export-page page-sheet page-sheet--distribution relative z-10 box-border shrink-0 mx-auto p-[10mm] mb-8 max-w-none print:bg-white print:border-none print:shadow-none print:m-0 ${orientation === 'portrait' ? 'annual-export-page--portrait w-[210mm] min-h-[297mm]' : 'annual-export-page--landscape w-[297mm] min-h-[210mm]'}`} style={{ pageBreakAfter: pageIndex < pages.length - 1 ? 'always' : 'auto' }}>
          
          {/* Header */}
          <div className="text-center mb-3">
              <>
                <h1 className="text-sm font-bold">الجمهورية الجزائرية الديمقراطية الشعبية</h1>
                <h2 className="text-sm font-bold mb-2">وزارة التربية الوطنية</h2>
                
                <div className="flex justify-center items-center gap-4 mb-2">
                  <div className="w-12 h-12 bg-[#eaf3fd] rounded-full flex items-center justify-center border border-[#c3daf5] print:hidden">
                    <span className="text-xl">🔬</span>
                  </div>
                  <div className="text-center">
                    <h1 className="text-2xl font-black text-[#164b8b] drop-shadow-sm">التدرج السنوي لبناء التعلمات</h1>
                    <h3 className="text-sm font-bold text-[#1f6fc9] mt-1">مادة علوم الطبيعة والحياة - السنة {level === "4am" ? "الرابعة" : level === "3am" ? "الثالثة" : level === "2am" ? "الثانية" : "الأولى"} متوسط</h3>
                  </div>
                  <div className="w-12 h-12 bg-rose-50 rounded-full flex items-center justify-center border border-rose-100 print:hidden">
                    <span className="text-xl">🧠</span>
                  </div>
                </div>
                
                <div className="flex justify-between items-center border border-[#bcd6f3] bg-[#f7fcfa] p-2 font-bold text-[12px]">
                  <div>الأستاذ(ة): <span>{config.teacherName}</span></div>
                  <div 
                    onClick={() => { if (!isReferenceLevel) setIsCalendarModalOpen(true); }}
                    className={`flex items-center gap-1.5 ${!isReferenceLevel ? 'cursor-pointer hover:text-emerald-700 transition' : ''}`}
                    title={isReferenceLevel ? 'موسم النموذج المرفق' : 'انقر لتعديل السنة الدراسية وتواريخ الرزنامة'}
                  >
                    <span>السنة الدراسية:</span>
                    <span className="font-black text-emerald-800 underline decoration-dotted">{isReferenceLevel ? '2026-2027' : (calendarSettings.schoolYear || config.schoolYear)}</span>
                    {!isReferenceLevel && <Settings2 size={13} className="text-emerald-600 print:hidden" />}
                  </div>
                  <div>متوسطة: <span>{config.schoolName}</span></div>
                </div>
                {level === '4am' && (
                  <div className="text-right bg-[#f0fdf4] p-2 mt-2 rounded-xl border border-[#86efac] space-y-0.5 text-[11px] leading-relaxed">
                    <div><strong className="text-emerald-800 ml-1.5">الكفاءة الشاملة:</strong> يقترح حلولاً مؤسسة علمياً إستجابة لمشاكل متعلقة بالصحة و يشارك في حوارات مفتوحة حول المسائل الراهنة في المجال العلمي</div>
                    <div><strong className="text-emerald-800 ml-1.5">الكفاءة الختامية:</strong> أمام إختلال وظيفي أو وراثي، يقدم إرشادات وجيهة بتجنيد موارده المتعلقة بالتنسيق الوظيفي للعضوية، التكاثر و انتقال الصفات الوراثية</div>
                  </div>
                )}
              </>
          </div>

          {/* Table */}
          <table className="distribution-screen-table w-full border-collapse border border-black text-center text-[10.5px] leading-tight">
            <thead>
                <>
                  <tr className="bg-[#f0f0f0]">
                    <th colSpan={8} className="border border-[#bcd6f3] p-2 text-sm font-black bg-[#e3effd] text-[#164b8b]">
                      الميدان: {Array.from(new Set(page.map(row => row.midan).filter(Boolean))).join('  |  ') || '—'}
                    </th>
                  </tr>
                  <tr className="bg-[#f8f8f8]">
                    <th className="border border-black p-1 w-[8%]">الشهر</th>
                    <th className="border border-black p-1 w-[12%]">التاريخ</th>
                    <th className="border border-black p-1 w-[13%] bg-[#e8f2fe] text-[#164b8b]">الميدان</th>
                    <th className="border border-black p-1 w-[17%] bg-[#fff1d6] text-[#8a5a00]">المقطع التعلمي</th>
                    <th className="border border-black p-1 w-[15%]">المورد المعرفي</th>
                    <th className="border border-black p-1 w-[20%]">الحصة الأولى</th>
                    <th className="border border-black p-1 w-[17%]">الحصة الثانية</th>
                    <th className="border border-black p-1 w-[8%]">النسبة</th>
                  </tr>
                </>
            </thead>
            <tbody>
              {page.map((row, i) => {
                const displayWeek = row.referenceMonthlySchedule ? row.weekInMonth : (row.weekInMonth ?? row.week);
                const weekDisplay = displayWeek ? `${displayWeek}${row.dates ? ` (${row.dates})` : ''}` : (row.dates || '—');

                // Full-width holiday row (e.g. Autumn / Winter / Spring vacation spanning the sessions)
                const isFullWeekHoliday = row.isHoliday && (
                  row.session1 === 'عطلة الخريف' ||
                  row.session1 === 'عطلة الشتاء' || 
                  row.session1 === 'عطلة الربيع' || 
                  (!row.session1 && !row.session2) ||
                  row.session1 === row.session2
                );

                if (isFullWeekHoliday) {
                  return (
                    <tr key={row.id || i} className="bg-[#fef9c3] print:bg-[#f0f0f0] font-black text-amber-900">
                      <td 
                        contentEditable="plaintext-only" 
                        suppressContentEditableWarning 
                        onBlur={(e) => handleCellBlur(row.id, 'month', e.currentTarget.textContent || '')}
                        className="border border-black p-1 editable-cell outline-none"
                      >
                        {row.month}
                      </td>
                      <td className="border border-black p-1 align-middle">
                        <div className="flex flex-col items-center justify-center leading-tight">
                          {displayWeek && <span className="font-black text-[11px] text-amber-950">{displayWeek}</span>}
                          <span 
                            contentEditable="plaintext-only" 
                            suppressContentEditableWarning 
                            onBlur={(e) => handleCellBlur(row.id, 'dates', (e.currentTarget.textContent || '').trim())}
                            className="editable-cell outline-none font-mono text-[10px] text-amber-900 font-bold px-1 rounded hover:bg-amber-200/60"
                            title="تاريخ العطلة (انقر للتعديل اليدوي)"
                          >
                            {row.dates || '—'}
                          </span>
                        </div>
                      </td>
                      <td 
                        colSpan={5} 
                        contentEditable="plaintext-only" 
                        suppressContentEditableWarning 
                        onBlur={(e) => handleCellBlur(row.id, 'holidayLabel', e.currentTarget.textContent || '')}
                        className="border border-black p-1.5 text-center text-[12px] tracking-wider editable-cell outline-none bg-amber-100/80"
                      >
                        {row.holidayLabel || row.session1 || 'عطلة'}
                      </td>
                      <td 
                        contentEditable="plaintext-only" 
                        suppressContentEditableWarning 
                        onBlur={(e) => handleCellBlur(row.id, 'percent', e.currentTarget.textContent || '')}
                        className="border border-black p-1 font-black text-center align-middle editable-cell outline-none"
                      >
                        {(row as any).percent || '—'}
                      </td>
                    </tr>
                  );
                }

                // Full-width exam row (e.g. Trimester 1, 2, 3 Exams)
                if (row.isExam) {
                  return (
                    <tr key={row.id || i} className="bg-[#f0fdf4] print:bg-transparent font-black text-[#166534]">
                      <td 
                        contentEditable="plaintext-only" 
                        suppressContentEditableWarning 
                        onBlur={(e) => handleCellBlur(row.id, 'month', e.currentTarget.textContent || '')}
                        className="border border-black p-1 editable-cell outline-none"
                      >
                        {row.month}
                      </td>
                      <td className="border border-black p-1 align-middle">
                        <div className="flex flex-col items-center justify-center leading-tight">
                          {displayWeek && <span className="font-black text-[11px] text-emerald-950">{displayWeek}</span>}
                          <span 
                            contentEditable="plaintext-only" 
                            suppressContentEditableWarning 
                            onBlur={(e) => handleCellBlur(row.id, 'dates', (e.currentTarget.textContent || '').trim())}
                            className="editable-cell outline-none font-mono text-[10px] text-emerald-950 font-bold px-1 rounded hover:bg-emerald-100"
                            title="تاريخ الاختبار (انقر للتعديل اليدوي)"
                          >
                            {row.dates || '—'}
                          </span>
                        </div>
                      </td>
                      <td 
                        colSpan={5} 
                        contentEditable="plaintext-only" 
                        suppressContentEditableWarning 
                        onBlur={(e) => handleCellBlur(row.id, 'session1', e.currentTarget.textContent || '')}
                        className="border border-black p-1.5 text-center text-[13px] tracking-widest editable-cell outline-none bg-[#dcfce7]"
                      >
                        {row.session1 || row.mawrid || 'إختبارات الفصل'}
                      </td>
                      <td 
                        contentEditable="plaintext-only" 
                        suppressContentEditableWarning 
                        onBlur={(e) => handleCellBlur(row.id, 'percent', e.currentTarget.textContent || '')}
                        className="border border-black p-1 font-black text-center align-middle editable-cell outline-none"
                      >
                        {(row as any).percent || '—'}
                      </td>
                    </tr>
                  );
                }

                const isNormalRow = !row.isHoliday && !row.isExam;
                const isMergeable = (idx: number) => {
                  const candidate = page[idx];
                  return !!candidate && !candidate.isHoliday && !candidate.isExam;
                };
                const normalized = (value: unknown) => String(value ?? '').trim();
                const mergedSpan = (field: 'midan' | 'maqta' | 'mawrid', idx: number) => {
                  if (!isMergeable(idx)) return 1;
                  const current = normalized((page[idx] as any)[field]);
                  if (!current) return 1;
                  let span = 1;
                  for (let j = idx + 1; j < page.length; j++) {
                    if (!isMergeable(j)) break;
                    const sameHierarchy =
                      field === 'midan'
                        ? true
                        : field === 'maqta'
                          ? normalized((page[j] as any).midan) === normalized((page[idx] as any).midan)
                          : normalized((page[j] as any).midan) === normalized((page[idx] as any).midan) &&
                            normalized((page[j] as any).maqta) === normalized((page[idx] as any).maqta);
                    if (!sameHierarchy || normalized((page[j] as any)[field]) !== current) break;
                    span++;
                  }
                  return span;
                };
                const samePrevious = (field: 'midan' | 'maqta' | 'mawrid') => {
                  if (!isNormalRow || i === 0 || !isMergeable(i - 1)) return false;
                  const currentValue = normalized((row as any)[field]);
                  const previousValue = normalized((page[i - 1] as any)[field]);
                  if (!currentValue || currentValue !== previousValue) return false;
                  if (field === 'midan') return true;
                  if (field === 'maqta') {
                    return normalized(row.midan) === normalized(page[i - 1].midan);
                  }
                  return normalized(row.midan) === normalized(page[i - 1].midan) &&
                    normalized(row.maqta) === normalized(page[i - 1].maqta);
                };

                return (
                  <tr key={row.id || i} className="hover:bg-gray-50 print:bg-transparent">
                    <td className="border border-black p-1 font-black whitespace-nowrap align-middle">
                      <span 
                        contentEditable="plaintext-only" 
                        suppressContentEditableWarning 
                        onBlur={(e) => handleCellBlur(row.id, 'month', e.currentTarget.textContent || '')}
                        className="editable-cell outline-none font-bold text-gray-900"
                      >
                        {row.month}
                      </span>
                    </td>
                    <td className="border border-black p-1 align-middle">
                      <div className="flex flex-col items-center justify-center leading-tight">
                        {displayWeek && <span className="font-black text-[11px] text-gray-900">{displayWeek}</span>}
                        <span 
                          contentEditable="plaintext-only" 
                          suppressContentEditableWarning 
                          onBlur={(e) => handleCellBlur(row.id, 'dates', (e.currentTarget.textContent || '').trim())}
                          className="editable-cell outline-none font-mono text-[10px] text-emerald-950 font-bold px-1 rounded hover:bg-emerald-50"
                          title="تاريخ الأسبوع (انقر للتعديل اليدوي)"
                        >
                          {row.dates || '—'}
                        </span>
                      </div>
                    </td>
                    {!samePrevious('midan') && (
                      <td
                        rowSpan={mergedSpan('midan', i)}
                        contentEditable="plaintext-only"
                        suppressContentEditableWarning
                        onBlur={(e) => handleCellBlur(row.id, 'midan', e.currentTarget.textContent || '')}
                        className="border border-black p-1 font-bold align-middle editable-cell outline-none bg-[#e8f2fe]/70 text-[#164b8b] text-center"
                        style={{ writingMode: 'horizontal-tb', whiteSpace: 'normal', wordBreak: 'normal', overflowWrap: 'break-word' }}
                        title="الميدان المدمج حسب تتابع الأسابيع"
                      >
                        {row.midan}
                      </td>
                    )}
                    {!samePrevious('maqta') && (
                      <td
                        rowSpan={mergedSpan('maqta', i)}
                        contentEditable="plaintext-only"
                        suppressContentEditableWarning
                        onBlur={(e) => handleCellBlur(row.id, 'maqta', e.currentTarget.textContent || '')}
                        className="border border-black p-1 font-bold align-middle editable-cell outline-none bg-[#fff1d6]/70 text-[#8a5a00] text-center"
                        style={{ writingMode: 'horizontal-tb', whiteSpace: 'normal', wordBreak: 'normal', overflowWrap: 'break-word' }}
                        title="المقطع التعلمي المدمج حسب تتابع الأسابيع"
                      >
                        {row.maqta}
                      </td>
                    )}
                    {!samePrevious('mawrid') && (
                      <td
                        rowSpan={mergedSpan('mawrid', i)}
                        contentEditable="plaintext-only"
                        suppressContentEditableWarning
                        onBlur={(e) => handleCellBlur(row.id, 'mawrid', e.currentTarget.textContent || '')}
                        className="border border-black p-1 font-bold align-middle editable-cell outline-none text-gray-900 text-center"
                        style={{ writingMode: 'horizontal-tb', whiteSpace: 'normal', wordBreak: 'normal', overflowWrap: 'break-word' }}
                        title="المورد التعلمي المدمج حسب تتابع الأسابيع"
                      >
                        {row.mawrid}
                      </td>
                    )}
                    <td 
                      contentEditable="plaintext-only" 
                      suppressContentEditableWarning 
                      onBlur={(e) => handleCellBlur(row.id, 'session1', e.currentTarget.textContent || '')}
                      className={`border border-black p-1.5 align-middle editable-cell outline-none leading-normal whitespace-pre-line ${
                        /^(?:الفرض المحروس|تصحيح الفرض|تصحيح الاختبار)/.test((row.session1 || '').trim())
                          ? 'bg-sky-50/90 font-bold text-sky-950 text-center'
                          : /^حصة إدماج كلي/.test((row.session1 || '').trim())
                            ? 'bg-amber-50/80 font-bold text-amber-950 text-right'
                            : 'font-medium text-gray-900 text-right'
                      }`}
                    >
                      {(row.session1 || '').trim() || (row.taqwim ? `تقويم: ${row.taqwim}` : '—')}
                    </td>
                    <td 
                      contentEditable="plaintext-only" 
                      suppressContentEditableWarning 
                      onBlur={(e) => handleCellBlur(row.id, 'session2', e.currentTarget.textContent || '')}
                      className={`border border-black p-1.5 align-middle editable-cell outline-none leading-normal whitespace-pre-line ${
                        row.isHoliday
                          ? 'bg-amber-100/70 font-black text-amber-900 text-center'
                          : /^(?:الفرض المحروس|تصحيح الفرض|تصحيح الاختبار)/.test((row.session2 || '').trim())
                            ? 'bg-sky-50/90 font-bold text-sky-950 text-center'
                            : /^حصة إدماج كلي/.test((row.session2 || '').trim())
                              ? 'bg-amber-50/80 font-bold text-amber-950 text-right'
                              : 'font-medium text-gray-900 text-right'
                      }`}
                    >
                      {(row.session2 || '').trim() || (row.taqwim ? `تقويم: ${row.taqwim}` : '—')}
                    </td>
                    <td 
                      contentEditable="plaintext-only" 
                      suppressContentEditableWarning 
                      onBlur={(e) => handleCellBlur(row.id, 'percent', e.currentTarget.textContent || '')}
                      className="border border-black p-1 font-black text-center align-middle editable-cell outline-none text-emerald-950 font-mono"
                    >
                      {(row as any).percent || '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {/* نسخة الطباعة: جدول مسطح بدون rowspan/كتابة عمودية، حتى يبقى تشكيل العربية أصلياً عند window.print(). */}
          <table
            className="annual-distribution-print-table distribution-print-rtl"
            dir="rtl"
            aria-label="التدرج السنوي للطباعة"
          >
            <thead>
                <>
                  <tr className="bg-[#e3effd] text-[#164b8b] font-black">
                    <th colSpan={8} className="border border-[#bcd6f3] p-2 text-center">
                      الميدان: {Array.from(new Set(page.map(row => row.midan).filter(Boolean))).join('  |  ') || '—'}
                    </th>
                  </tr>
                  <tr className="bg-[#f8f8f8] font-black">
                    <th className="border border-black p-1">الشهر</th>
                    <th className="border border-black p-1">التاريخ</th>
                    <th className="border border-black p-1 bg-[#e8f2fe] text-[#164b8b]">الميدان</th>
                    <th className="border border-black p-1 bg-[#fff1d6] text-[#8a5a00]">المقطع التعلمي</th>
                    <th className="border border-black p-1">المورد المعرفي</th>
                    <th className="border border-black p-1">الحصة الأولى</th>
                    <th className="border border-black p-1">الحصة الثانية</th>
                    <th className="border border-black p-1">النسبة</th>
                  </tr>
                </>
            </thead>
            <tbody>
              {page.map((row, i) => {
                const rawWeek = row.referenceMonthlySchedule ? row.weekInMonth : (row.weekInMonth ?? row.week);
                const weekDisplay = rawWeek != null ? String(rawWeek) : '';
                const holidayText = row.holidayLabel || row.session1 || row.session2 || 'عطلة';
                // في نسخة الطباعة كل عطلة صف واحد كامل، حتى لا تدخل أي خلية عربية داخل تقسيم الصفوف.
                const isFullWeekHoliday = !!row.isHoliday;

                if (isFullWeekHoliday) {
                  return (
                    <tr key={`print-holiday-${row.id || i}`}>
                      <td colSpan={8} className="distribution-print-holiday border border-black p-2">
                        {[row.month, weekDisplay, row.dates || '—', holidayText].filter(Boolean).join(' — ')}
                      </td>
                    </tr>
                  );
                }

                if (row.isExam) {
                  return (
                    <tr key={`print-exam-${row.id || i}`}>
                      <td colSpan={8} className="distribution-print-exam border border-black p-2">
                        {[row.month, weekDisplay, row.dates || '—', row.session1 || row.mawrid || 'إختبارات الفصل'].filter(Boolean).join(' — ')}{row.percent ? ` — ${row.percent}` : ''}
                      </td>
                    </tr>
                  );
                }

                const cellBase = "distribution-print-rtl border border-black p-1 align-middle text-center";
                return (
                  <tr key={`print-row-${row.id || i}`}>
                    <td className={`${cellBase}`}>{row.month || '—'}</td>
                    <td className={`${cellBase}`}>{row.dates || '—'}{rawWeek != null ? ` — ${rawWeek}` : ''}</td>
                    <td className={`${cellBase} bg-[#e8f2fe]/70 text-[#164b8b] font-bold`}>{row.midan || '—'}</td>
                    <td className={`${cellBase} bg-[#fff1d6]/70 text-[#8a5a00] font-bold`}>{row.maqta || '—'}</td>
                    <td className={`${cellBase} font-bold text-gray-900`}>{row.mawrid || '—'}</td>
                    <td className={`${cellBase} text-right whitespace-pre-line`}>{(row.session1 || '').trim() || (row.taqwim ? `تقويم: ${row.taqwim}` : '—')}</td>
                    <td className={`${cellBase} text-right whitespace-pre-line`}>{(row.session2 || '').trim() || (row.taqwim ? `تقويم: ${row.taqwim}` : '—')}</td>
                    <td className={`${cellBase} font-black`}>{(row as any).percent || (row.isHoliday ? 'عطلة' : '—')}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {/* Footer with Signatures on the last page or when explicitly rendered */}
          {(
            <div className="mt-6 flex justify-between items-start pt-2 px-8 font-black text-[12px] text-gray-900">
              <div className="text-center w-48">
                <p className="border-b-2 border-black pb-1.5">إمضاء الأستاذ (ة)</p>
                <div className="h-20 flex justify-center items-center mt-1">
                  <TeacherOfficialStamp config={config} />
                </div>
              </div>
              <div className="text-center w-48">
                <p className="border-b-2 border-black pb-1.5">تأشيرة السيد المدير</p>
                <div className="h-20 flex justify-center items-center mt-1">
                  <div className="w-24 h-16 border border-dashed border-gray-400 rounded-lg flex items-center justify-center text-gray-400 text-xs font-normal">
                    الختم والتأشيرة
                  </div>
                </div>
              </div>
              <div className="text-center w-48">
                <p className="border-b-2 border-black pb-1.5">تأشيرة السيد المفتش</p>
                <div className="h-20 flex justify-center items-center mt-1">
                  <div className="w-24 h-16 border border-dashed border-gray-400 rounded-lg flex items-center justify-center text-gray-400 text-xs font-normal">
                    الختم والتأشيرة
                  </div>
                </div>
              </div>
            </div>
          )}

        </div>
      ))}
      {/* إحصائيات التدرج */}
      <div className="relative z-10 w-full max-w-[1100px] mt-2 mb-6 grid grid-cols-2 md:grid-cols-4 gap-3 print:hidden">
        {[
          ['عدد المقاطع', distributionStats.maqtaCount],
          ['عدد موارد التعلم', distributionStats.resourceCount],
          ['عدد تعلم المورد', distributionStats.ta3alomCount],
          ['عدد الأنشطة', distributionStats.activityCount],
        ].map(([label, value]) => (
          <div key={String(label)} className="rounded-xl border-2 border-[#c3daf5] bg-[#e8f2fe] px-4 py-3 text-center">
            <div className="text-[11px] font-bold text-emerald-700">{label}</div>
            <div className="text-2xl font-black text-emerald-900 mt-1">{value}</div>
          </div>
        ))}
      </div>

    </div>
  );

  return (
    <div className="flex flex-col gap-4 relative w-full max-w-7xl mx-auto py-6 px-4" dir="rtl">
      
      {/* Control Panel */}
      <div className="bg-white rounded-2xl border border-gray-200 p-4 shadow-sm flex flex-col md:flex-row items-center justify-between gap-4 print:hidden">
        
        <div>
          <h2 className="text-xl font-bold text-[#c2185b]">
            التدرج السنوي - {level === "4am" ? "4" : level === "3am" ? "3" : level === "2am" ? "2" : "1"} متوسط {isReferenceLevel ? '(موسم 2026–2027)' : '(الوثيقة الرسمية)'}
          </h2>
          <p className="text-sm text-gray-500 font-medium mt-1">
            {isReferenceLevel
              ? 'مُحيَّن وفق الرزنامة الدراسية للموسم 2026–2027 وموزَّع على الحصتين الأسبوعيتين للتوافق التام مع دفتر النصوص اليومي.'
              : 'التدرج مرتبط مباشرة بقاعدة المنهاج الوزارية، وتعديل التواريخ محسوب وفق الدخول المدرسي والعطل والاختبارات.'}
          </p>
        </div>
        
        {/* Quick Date Display & Controls */}
        <div className="flex flex-wrap items-center gap-2 border-r pr-4">
          {!isReferenceLevel && <div
            onClick={() => setIsCalendarModalOpen(true)}
            className="flex flex-col gap-0.5 border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 rounded-xl px-3 py-1.5 cursor-pointer transition shadow-2xs group"
            title="انقر لفتح نافذة تعديل التواريخ والرزنامة حسب الدخول المدرسي والعطل واختبارات"
          >
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-800">
              <CalendarDays size={14} className="text-emerald-700 group-hover:scale-110 transition" />
              <span>الدخول المدرسي:</span>
            </div>
            <div className="text-xs font-black text-emerald-950 font-mono">
              {calendarSettings.startDate || 'غير محدد'}
            </div>
          </div>}

          <div className="flex flex-col gap-1">
            <label className="text-xs font-bold text-gray-500">اتجاه الورقة</label>
            <select 
              value={orientation} 
              onChange={(e) => setOrientation(e.target.value as 'portrait' | 'landscape')}
              className="border border-gray-300 rounded px-2 py-1 text-sm outline-none focus:border-indigo-500"
            >
              <option value="portrait">عمودي (Portrait)</option>
              <option value="landscape">أفقي (Landscape)</option>
            </select>
          </div>
          <PageTemplateSwitcher />
        </div>
        
        {/* Main Action Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Highlighted Calendar Button */}
          {!isReferenceLevel && <button
            type="button"
            onClick={() => setIsCalendarModalOpen(true)}
            className="flex items-center gap-2 px-3.5 py-2 bg-gradient-to-r from-emerald-600 via-emerald-600 to-emerald-700 text-white rounded-xl font-black hover:from-emerald-700 hover:to-emerald-800 shadow-sm transition cursor-pointer"
            title="تعديل تاريخ الدخول المدرسي، العطل المدرسية، وفترات الاختبارات"
          >
            <CalendarDays size={17} />
            <span>تعديل التواريخ والرزنامة</span>
            <span className="bg-white/20 text-white text-[11px] px-1.5 py-0.2 rounded-full font-sans font-bold">
              عطل / اختبارات
            </span>
          </button>}

          <button 
            onClick={handleResetToOfficial} 
            className="flex items-center gap-1.5 px-3 py-2 bg-gray-50 text-gray-700 border border-gray-300 rounded-xl font-bold hover:bg-gray-100 shadow-2xs transition cursor-pointer"
            title="استعادة التدرج والتواريخ الوزارية الأصلية"
          >
            <RotateCcw size={15} /> استعادة الأصلي
          </button>

          <div className="flex items-center gap-1.5 rounded-xl bg-gray-50 border border-gray-200 p-1.5">
            <button onClick={() => setShowPreview(true)} className="flex items-center gap-1.5 px-3.5 py-2 bg-indigo-600 text-white rounded-lg font-bold hover:bg-indigo-700 shadow-sm transition cursor-pointer">
              <Eye size={17} /> معاينة
            </button>
            <ActionMenu label="طباعة وتصدير" items={[
              { label: 'طباعة', onSelect: handlePrint, icon: <Printer size={17} /> },
              { label: 'تصدير PDF', onSelect: handleExportPdf, icon: <FileDown size={17} /> },
              { label: 'تصدير Word', onSelect: handleExportWord, icon: <FileDown size={17} /> },
            ]} />
          </div>
        </div>
      </div>

      {/* Interactive Quick Calendar & School Year Master Bar */}
      {!isReferenceLevel && <div className="bg-gradient-to-r from-[#f0f6fd] via-[#f7f9fc] to-[#ecf4fd] border-2 border-emerald-300/80 rounded-2xl p-4 shadow-xs space-y-3.5 print:hidden">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-emerald-200/60 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-xs">
              <CalendarCheck size={20} />
            </div>
            <div>
              <h3 className="text-sm font-black text-emerald-950 flex items-center gap-2">
                <span>تحديث السنة الدراسية والرزنامة الوزارية</span>
                <span className="text-[10.5px] bg-emerald-100 text-emerald-900 font-bold px-2 py-0.5 rounded-full border border-emerald-300">
                  تحديث فوري وتلقائي لكافة الأسابيع (35 أسبوعاً)
                </span>
              </h3>
              <p className="text-[11px] text-emerald-800 font-medium mt-0.5">
                تغيير السنة الدراسية أو تاريخ الدخول المدرسي يُعيد حساب كافة أسابيع التدرج، العطل، والاختبارات ومزامنتها فورياً.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsCalendarModalOpen(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-black rounded-xl shadow-xs transition cursor-pointer"
            >
              <Settings2 size={14} />
              <span>ضبط العطل والاختبارات (متقدم)</span>
            </button>
            <button
              type="button"
              onClick={() => {
                syncCalendarToDailyLogbook(calendarSettings.startDate, calendarSettings);
                showToast('تمت مزامنة الرزنامة وتواريخ العطل مع دفتر النصوص اليومي بنجاح 📋');
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-emerald-50 text-emerald-900 border border-emerald-300 text-xs font-bold rounded-xl shadow-2xs transition cursor-pointer"
              title="مزامنة التواريخ وتحديث دفتر النصوص"
            >
              <Clock size={14} className="text-emerald-700" />
              <span>مزامنة دفتر النصوص</span>
            </button>
          </div>
        </div>

        {/* Quick controls row: Presets, Date, and Format */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-center">
          {/* 1. المواسم السريعة */}
          <div className="space-y-1">
            <label className="text-[11px] font-bold text-emerald-950 flex items-center justify-between">
              <span>السنة الدراسية (الموسم):</span>
              <span className="text-[10.5px] text-emerald-800 font-mono font-black">
                {calendarSettings.schoolYear || config.schoolYear}
              </span>
            </label>
            <div className="flex items-center gap-1.5">
              {['2024-2025', '2025-2026', '2026-2027'].map((yearOption) => {
                const isSelected = (calendarSettings.schoolYear || '').replace(/\s+/g, '') === yearOption.replace(/\s+/g, '');
                return (
                  <button
                    key={yearOption}
                    type="button"
                    onClick={() => handleQuickSchoolYearChange(yearOption)}
                    className={`flex-1 py-1.5 px-1.5 rounded-xl text-xs font-black transition cursor-pointer border ${
                      isSelected
                        ? 'bg-emerald-700 text-white border-emerald-800 shadow-xs ring-2 ring-emerald-500/30'
                        : 'bg-white hover:bg-emerald-100 text-emerald-950 border-emerald-200'
                    }`}
                  >
                    {yearOption}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. تاريخ الدخول المدرسي */}
          <div className="space-y-1">
            <label className="text-[11px] font-bold text-emerald-950 flex items-center justify-between">
              <span>تاريخ الدخول المدرسي (الأحد):</span>
              <span className="text-[10px] text-emerald-700 font-mono font-bold">
                {calendarSettings.startDate}
              </span>
            </label>
            <input
              type="date"
              value={calendarSettings.startDate}
              onChange={(e) => handleQuickStartDateChange(e.target.value)}
              className="w-full bg-white border-2 border-emerald-300 rounded-xl px-2.5 py-1.5 text-xs font-black text-emerald-950 focus:border-emerald-600 outline-none transition"
            />
          </div>

          {/* 3. صيغة عرض التواريخ */}
          <div className="space-y-1">
            <label className="text-[11px] font-bold text-emerald-950">
              صيغة كتابة التواريخ في الجدول:
            </label>
            <select
              value={calendarSettings.dateFormat}
              onChange={(e) => handleDateFormatChange(e.target.value as any)}
              className="w-full bg-white border border-emerald-300 rounded-xl px-2.5 py-1.5 text-xs font-bold text-emerald-950 focus:border-emerald-600 outline-none transition"
            >
              <option value="short">وزاري رسمي مختصر (22-26)</option>
              <option value="spaced">متباعد بفاصلة واضحة (22 − 26)</option>
              <option value="withMonth">تفصيلي باسم الشهر (22 سبتمبر إلى 26 سبتمبر)</option>
              <option value="isoShort">رقمي كامل بالأشهر (22/09 - 26/09)</option>
            </select>
          </div>
        </div>

        {/* Badges of calculated periods */}
        <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[11px]">
          <span className="font-bold text-gray-500 ml-1">محطات الموسم المحسوبة:</span>
          <span className="bg-amber-100/90 text-amber-950 font-bold px-2 py-0.5 rounded-lg border border-amber-200">
            🍂 الخريف: الأسبوع {calendarSettings.holidays.autumnWeek}
          </span>
          <span className="bg-purple-100/90 text-purple-950 font-bold px-2 py-0.5 rounded-lg border border-purple-200">
            📝 اختبار 1: الأسبوع {calendarSettings.exams.exam1Week}
          </span>
          <span className="bg-sky-100/90 text-sky-950 font-bold px-2 py-0.5 rounded-lg border border-sky-200">
            ❄️ الشتاء: الأسبوعان {calendarSettings.holidays.winterWeeks.join(' و ')}
          </span>
          <span className="bg-indigo-100/90 text-indigo-950 font-bold px-2 py-0.5 rounded-lg border border-indigo-200">
            📝 اختبار 2: الأسبوع {calendarSettings.exams.exam2Week}
          </span>
          <span className="bg-emerald-100/90 text-emerald-950 font-bold px-2 py-0.5 rounded-lg border border-emerald-200">
            🌸 الربيع: الأسبوعان {calendarSettings.holidays.springWeeks.join(' و ')}
          </span>
          <span className="bg-rose-100/90 text-rose-950 font-bold px-2 py-0.5 rounded-lg border border-rose-200">
            🏆 اختبار 3: الأسبوع {calendarSettings.exams.exam3Week}
          </span>
        </div>
      </div>

      }
      {isReferenceLevel && (
        <div className="rounded-2xl border border-emerald-200 bg-gradient-to-r from-[#f0f6fd] via-[#f7f9fc] to-[#ecf4fd] p-3.5 text-xs text-emerald-950 shadow-2xs space-y-2 print:hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 font-black text-[#164b8b]">
            <span className="flex items-center gap-1.5">
              <CalendarCheck size={16} className="text-emerald-700" />
              <span>رزنامة العطل والاختبارات المدرسية المعتمدة للموسم الدراسي 2026–2027</span>
            </span>
            <span className="text-[11px] font-bold text-emerald-800 bg-white/80 border border-emerald-200 px-2.5 py-0.5 rounded-full">
              يمكن النقر على أي خلية في الجدول لتعديلها يدوياً
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="bg-amber-100/90 text-amber-950 font-bold px-2.5 py-1 rounded-lg border border-amber-200">
              🍂 عطلة الخريف: مساء 29 أكتوبر إلى صباح 08 نوفمبر 2026
            </span>
            <span className="bg-emerald-100/90 text-emerald-950 font-bold px-2.5 py-1 rounded-lg border border-emerald-200">
              📝 اختبارات الفصل 1: 06 – 10 ديسمبر 2026
            </span>
            <span className="bg-sky-100/90 text-sky-950 font-bold px-2.5 py-1 rounded-lg border border-sky-200">
              ❄️ عطلة الشتاء: مساء 17 ديسمبر 2026 إلى صباح 03 جانفي 2027
            </span>
            <span className="bg-indigo-100/90 text-indigo-950 font-bold px-2.5 py-1 rounded-lg border border-indigo-200">
              📝 اختبارات الفصل 2: {level === '2am' ? '07 – 11 مارس 2027' : '28 فيفري – 04 مارس 2027'}
            </span>
            <span className="bg-emerald-100/90 text-emerald-950 font-bold px-2.5 py-1 rounded-lg border border-emerald-200">
              🌸 عطلة الربيع: مساء 18 مارس إلى صباح 04 أفريل 2027
            </span>
            <span className="bg-rose-100/90 text-rose-950 font-bold px-2.5 py-1 rounded-lg border border-rose-200">
              🏆 اختبارات الفصل 3: {level === '2am' ? '23 – 27 ماي 2027' : '16 – 20 ماي 2027'}
            </span>
          </div>
        </div>
      )}

      {/* Warning banner if empty session exists */}
      {pages.flat().some(row => !row.session1 && !row.session2 && !row.isHoliday) && (
        <div className="rounded-xl border border-amber-200 bg-[#fff6df] p-3 text-xs font-bold text-[#8a5a00]">
          تنبيه: توجد حصة بلا محتوى. لم يتم اختراع محتوى؛ راجع المورد/النشاط في قاعدة البيانات.
        </div>
      )}

      {/* Main Pages Table Container */}
      <div className="overflow-x-auto page-desk-frame print:border-none print:shadow-none print:overflow-visible">
        <DocumentPages />
      </div>

      {/* Calendar Adjustment Modal */}
      <CalendarAdjustmentModal
        isOpen={isCalendarModalOpen}
        onClose={() => setIsCalendarModalOpen(false)}
        currentSettings={calendarSettings}
        onApply={handleApplyCalendarSettings}
        onReset={handleResetToOfficial}
        totalWeeks={customRows.length || 35}
      />

      {/* Full Screen Preview Modal */}
      {showPreview && (
        <div className="fixed inset-0 z-[100] bg-black/80 flex flex-col print:hidden">
          {/* Modal Header */}
          <div className="bg-white p-4 flex justify-between items-center shadow-md shrink-0">
            <h2 className="text-lg font-bold text-gray-800 flex items-center gap-2">
              <Eye className="text-indigo-600" /> معاينة التدرج السنوي
            </h2>
            <div className="flex gap-2">
              <button onClick={handlePrint} className="px-4 py-2 bg-emerald-600 text-white font-bold rounded-lg hover:bg-emerald-700 flex items-center gap-2 transition cursor-pointer">
                <Printer size={18} /> طباعة
              </button>
              <button onClick={() => setShowPreview(false)} className="px-4 py-2 bg-gray-200 text-gray-700 font-bold rounded-lg hover:bg-gray-300 flex items-center gap-2 transition cursor-pointer">
                <X size={18} /> إغلاق
              </button>
            </div>
          </div>
          
          {/* Modal Body (Scrollable) */}
          <div className="flex-1 overflow-auto p-4 md:p-8 custom-scrollbar page-desk page-desk--distribution-preview">
            <div className="min-w-fit">
              <DocumentPages />
            </div>
          </div>
        </div>
      )}
      <DocxFontFallbackModal
        error={pendingWordFontError}
        onConfirmFallback={confirmWordFallback}
        onExportPdf={exportWordPdfInstead}
        onCancel={cancelWordFallback}
      />
    </div>
  );
};
