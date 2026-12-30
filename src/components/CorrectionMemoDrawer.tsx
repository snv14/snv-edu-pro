import type { AssessmentStore } from '../assessment/assessmentStore';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle, BookOpen, CheckCircle2, FileDown, FileUp, GraduationCap, Library, Loader2, Printer, RotateCcw,
  Sparkles, Trash2, X, ClipboardPaste,
} from 'lucide-react';
import { LessonMemo, MemoConfig } from '../types';
import {
  CorrectionMemoData, MemoFieldSource, createDefaultCorrectionMemo, fillFromPlatform,
  normalizeCorrectionMemo, overallTotal, validateCorrectionMemo,
} from '../services/correctionMemoModel';
import {
  applyPointSuggestion, buildPointSuggestion, enrichCorrectionMemoFromDb, enrichImportedMemoFromCurriculum, PointSuggestion,
} from '../services/correctionMemoEnrich';
import { importCorrectionFile, importMultipleCorrectionFiles, isSupportedCorrectionFile, readFileAsDataUrl } from '../services/correctionMemoImport';
import { CORRECTION_ACCEPT, CORRECTION_FORMATS_LABEL } from '../services/correctionFileFormats';
import { applyCorrectionSuggestions, suggestAnswersForExercises, syncQuestionRubrics, CorrectionSuggestionsResult } from '../services/correctionMemoLocalAnswers';
import { exportCorrectionMemoDataToDocx, exportCorrectionMemoToPdf, printCorrectionMemo } from '../utils/correctionMemoExport';
import { CorrectionMemoSheet } from './CorrectionMemoSheet';
import { CorrectionImportRecovery, RecoveryPreset, RecoveryStatus, RecoverySummary } from './CorrectionImportRecovery';
import { DocxFontFallbackModal, useDocxFontFallbackDialog } from './DocxFontFallbackModal';
import { DocxFontEmbedError } from '../utils/docxFontEmbed';
import { CorrectionTutorPanel } from './CorrectionTutorPanel';
import { readWithLocalReader } from '../services/localReader';
import {
  BUILT_IN_CORRECTION_MEMO_REFERENCE,
  CORRECTION_MEMO_METHOD_TOPICS,
  correctionMemoMethodologyChecklist,
  learnCorrectionMemoReference,
  referenceTopicLabels,
  type CorrectionMemoReference,
} from '../services/correctionMemoMethodology';
import { deleteCorrectionMemoReference, listCorrectionMemoReferences } from '../services/correctionMemoReferenceLibrary';

export interface CorrectionMeta {
  field: string;
  source: MemoFieldSource;
  confidence: string;
}

const STORAGE_KEY = 'correction_memo_v2';

/** صفحة الاسترداد: حالة القراءة الآلية وتعبئة القالب قبل اعتماد الأستاذ. */
interface RecoveryState {
  status: RecoveryStatus;
  fileName: string;
  fileSize: number;
  summary?: RecoverySummary;
  filled: string[];
  matchedLabel?: string;
  exercises: Array<{ label: string; questionCount: number }>;
  presets: RecoveryPreset[];
  activePreset: number;
  data?: CorrectionMemoData;
  failedStep?: RecoveryStatus;
  error?: string;
  progress?: string;
}

/** توزيعات تنقيط جاهزة: اختبار 6+6+8، فرض 10+10 أو 7+7+6، مع بدائل للتغيير. */
const recoveryPresets = (examType: 'فرض' | 'اختبار', exerciseCount: number): RecoveryPreset[] => {
  if (examType === 'اختبار') {
    return [
      { label: '6 + 6 + وضعية 8', exercisePoints: [6, 6], integrationPoints: 8 },
      { label: '8 + 4 + وضعية 8', exercisePoints: [8, 4], integrationPoints: 8 },
      { label: '5 + 5 + وضعية 10', exercisePoints: [5, 5], integrationPoints: 10 },
    ];
  }
  if (exerciseCount >= 3) {
    return [
      { label: '7 + 7 + 6', exercisePoints: [7, 7, 6], integrationPoints: 0 },
      { label: '6 + 7 + 7', exercisePoints: [6, 7, 7], integrationPoints: 0 },
      { label: '8 + 6 + 6', exercisePoints: [8, 6, 6], integrationPoints: 0 },
    ];
  }
  return [
    { label: '10 + 10', exercisePoints: [10, 10], integrationPoints: 0 },
    { label: '12 + 8', exercisePoints: [12, 8], integrationPoints: 0 },
    { label: '8 + 12', exercisePoints: [8, 12], integrationPoints: 0 },
  ];
};

const loadStored = (): CorrectionMemoData => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultCorrectionMemo();
    return normalizeCorrectionMemo(JSON.parse(raw));
  } catch {
    return createDefaultCorrectionMemo();
  }
};

const saveStored = (data: CorrectionMemoData) => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    /* التخزين المحلي اختياري */
  }
};

const deepClone = <T,>(value: T): T => {
  const clone = (globalThis as any)?.structuredClone;
  if (typeof clone === 'function') return clone(value);
  return JSON.parse(JSON.stringify(value)) as T;
};

const toolButton = 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-blue-200 text-[#152344] hover:bg-[#eff6fe] text-[11.5px] font-black disabled:opacity-50';

export const CorrectionMemoDrawer: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  currentLesson?: LessonMemo | null;
  curriculumLessons?: LessonMemo[];
  config?: MemoConfig;
  assessmentStore?: AssessmentStore;
  /** «page»: قسم مذكرة التصحيح داخل المنصة (بجانب الشريط الأزرق)، «drawer»: نافذة جانبية فوق الصفحة. */
  variant?: 'drawer' | 'page';
  /** مسودة مهيئة من محادثة «رفيق علوم الطبيعة والحياة» تُنقل إلى القالب دون إعادة إدخال. */
  initialData?: CorrectionMemoData | null;
}> = ({ isOpen, onClose, currentLesson, curriculumLessons = [], config, assessmentStore, variant = 'drawer', initialData }) => {
  const [data, setData] = useState<CorrectionMemoData>(() => initialData ?? loadStored());

  // نقل مسودة من المحادثة: تُطبَّق على القالب مع بقاء مراجعة الأستاذ واعتماده شرطًا للحفظ النهائي.
  const appliedInitialRef = useRef<string>('');
  useEffect(() => {
    if (!initialData || !isOpen) return;
    const signature = `${initialData.title}|${initialData.updatedAt}`;
    if (appliedInitialRef.current === signature) return;
    appliedInitialRef.current = signature;
    setData(initialData);
    setNotice('تم نقل مسودة مذكرة التصحيح من المحادثة إلى القالب المعتمد — راجع الحقول واعتمدها قبل الحفظ أو الطباعة.');
  }, [initialData, isOpen]);
  const [filledFromPlatform, setFilledFromPlatform] = useState<string[]>([]);
  const [skippedFromPlatform, setSkippedFromPlatform] = useState<string[]>([]);
  const [busy, setBusy] = useState<'import' | 'matching' | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [importMeta, setImportMeta] = useState<{ exercises: number; questions: number; points: number; usedAI: boolean; missing: string[] } | null>(null);
  const [localResult, setLocalResult] = useState<CorrectionSuggestionsResult | null>(null);
  const [pointSuggestion, setPointSuggestion] = useState<PointSuggestion | null>(null);
  const [recovery, setRecovery] = useState<RecoveryState | null>(null);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [tutorOpen, setTutorOpen] = useState(false);
  const [pastedText, setPastedText] = useState('');
  const [referenceLibraryOpen, setReferenceLibraryOpen] = useState(false);
  const [referenceBusy, setReferenceBusy] = useState(false);
  const [referenceProgress, setReferenceProgress] = useState('');
  const [referenceDocs, setReferenceDocs] = useState<CorrectionMemoReference[]>([]);
  const sheetRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const referenceFileRef = useRef<HTMLInputElement>(null);
  const printRef = useRef<HTMLDivElement>(null);
  const [savedAt, setSavedAt] = useState<string>('');
  const {
    pendingError: pendingWordFontError,
    askFallbackChoice: askWordFallbackChoice,
    confirmFallback: confirmWordFallback,
    exportPdfInstead: exportWordPdfInstead,
    cancelFallback: cancelWordFallback,
  } = useDocxFontFallbackDialog();

  useEffect(() => {
    if (!isOpen) return;
    const stored = loadStored();
    setData(stored);
    const filled = fillFromPlatform(stored, { config, lesson: currentLesson, curriculum: curriculumLessons, level: currentLesson?.level });
    setData(filled.data);
    setFilledFromPlatform(filled.filled);
    setSkippedFromPlatform(filled.skipped);
  }, [isOpen, config, currentLesson, curriculumLessons]);

  useEffect(() => {
    if (!isOpen) return;
    saveStored(data);
    setSavedAt(new Date().toLocaleTimeString('ar-DZ', { hour: '2-digit', minute: '2-digit' }));
  }, [data, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    void listCorrectionMemoReferences().then(references => {
      if (!cancelled) setReferenceDocs(references);
    }).catch(() => {
      if (!cancelled) setReferenceDocs([]);
    });
    return () => { cancelled = true; };
  }, [isOpen]);

  const warnings = useMemo(() => validateCorrectionMemo(data), [data]);
  const methodologyChecklist = useMemo(() => correctionMemoMethodologyChecklist(data), [data]);
  const total = useMemo(() => overallTotal(data), [data]);

  const mutate = useCallback((updater: (draft: CorrectionMemoData) => void) => {
    setData(previous => {
      const draft = deepClone(previous);
      updater(draft);
      draft.updatedAt = new Date().toISOString();
      return draft;
    });
  }, []);

  const proposePoints = () => {
    setPointSuggestion(buildPointSuggestion(data));
    setNotice('اقتراح تنقيط متوازن جاهز للمراجعة. لم يُطبّق بعد؛ راجع التوزيع ثم اختر «تطبيق التنقيط».');
  };

  const applyPoints = () => {
    if (!pointSuggestion) return;
    const applied = applyPointSuggestion(data, pointSuggestion);
    const synced = syncQuestionRubrics(applied.data);
    setData(synced.data);
    setPointSuggestion(null);
    setNotice(`طُبّق التنقيط المقترح على ${applied.applied} خانة فارغة${synced.updated ? `، ووُزّعت نقاط ${synced.updated} سؤالًا على عناصر الإجابة` : ''}. ما كتبته يدويًا لم يُستبدل.`);
  };

  /** زر واحد: تعبئة بيانات المنصة والمناهج، ثم اقتراح الإجابة النموذجية والتنقيط للمراجعة. */
  const fillAnswersAndPoints = async () => {
    setError('');
    const filled = fillFromPlatform(data, { config, lesson: currentLesson, curriculum: curriculumLessons, level: currentLesson?.level });
    const enriched = enrichCorrectionMemoFromDb(filled.data, { lesson: currentLesson, curriculum: curriculumLessons });
    setData(enriched.data);
    setFilledFromPlatform([...filled.filled, ...enriched.filled]);
    setSkippedFromPlatform(filled.skipped);
    const hasQuestions = enriched.data.exercises.some(exercise => exercise.questions.length);
    setPointSuggestion(hasQuestions ? buildPointSuggestion(enriched.data) : null);
    if (enriched.data.exercises.some(exercise => exercise.questions.some(question => question.text.trim()))) {
      await matchAnswers(enriched.data, 'all');
    } else {
      setNotice('عُبّئت بيانات المنصة واقتُرح التنقيط. لا توجد نصوص أسئلة لاقتراح الإجابة؛ استورد الورقة أو اكتب الإجابة مباشرة في الجداول.');
    }
  };

  /** استرداد الورقة بأي صيغة (أو نص ملصق) ثم تعبئة قالب المذكرة من الملف وقاعدة المنصة. */
  const handleImport = async (file: File | null, viaAgent = false, text = '') => {
    setError('');
    setNotice('');
    if (file && !isSupportedCorrectionFile(file)) {
      setError(`نوع الملف غير مدعوم. المدعوم: ${CORRECTION_FORMATS_LABEL}.`);
      return;
    }
    if (file && file.size > 20 * 1024 * 1024) {
      setError('حجم الملف يتجاوز 20 ميغابايت.');
      return;
    }
    if (!file && !text.trim()) {
      setError('الصق نص الورقة أولًا.');
      return;
    }
    const fileName = file?.name || 'نص الورقة الملصق';
    const fileSize = file?.size || new Blob([text]).size;
    const shell = { fileName, fileSize, filled: [] as string[], exercises: [] as Array<{ label: string; questionCount: number }>, presets: [] as RecoveryPreset[], activePreset: 0 };
    setRecovery({ status: 'reading', ...shell });
    setBusy('import');
    let phase: RecoveryStatus = 'reading';
    const onProgress = (message: string) => setRecovery(previous => previous ? { ...previous, progress: message } : previous);
    try {
      let outcome;
      if (file) {
        const dataUrl = await readFileAsDataUrl(file);
        phase = 'analyzing';
        setRecovery(previous => previous ? { ...previous, status: 'analyzing' } : previous);
        outcome = await importCorrectionFile({ file, dataUrl, examType: data.examType, current: data, lesson: currentLesson, curriculum: curriculumLessons, level: config.level, config, viaAgent, allowFlexibleSituation: true, onProgress });
      } else {
        phase = 'analyzing';
        setRecovery(previous => previous ? { ...previous, status: 'analyzing' } : previous);
        outcome = await importMultipleCorrectionFiles({ files: [], examType: data.examType, current: data, lesson: currentLesson, curriculum: curriculumLessons, level: config.level, config, pastedText: text });
      }
      if (!outcome.extractedExercises && !outcome.extractedQuestions) {
        setRecovery(previous => previous ? { ...previous, status: 'error', failedStep: 'analyzing', error: outcome.notice || 'لم يُقرأ محتوى كافٍ من الملف. جرّب نسخة أوضح أو الصق النص.' } : previous);
        return;
      }
      phase = 'enriching';
      setRecovery(previous => previous ? { ...previous, status: 'enriching', progress: 'تعبئة القالب من قاعدة المنصة…' } : previous);
      const platformFilled = fillFromPlatform(outcome.data, { config, curriculum: curriculumLessons, level: config.level });
      const enriched = enrichImportedMemoFromCurriculum(platformFilled.data, curriculumLessons);
      const part1 = enriched.data.exercises.filter(exercise => exercise.part === 1);
      setRecovery({
        status: 'ready',
        fileName,
        fileSize,
        summary: {
          exercises: outcome.extractedExercises,
          questions: outcome.extractedQuestions,
          points: outcome.extractedPoints,
          usedAI: outcome.usedAI,
          missing: outcome.missing,
          notice: outcome.notice,
          situationText: outcome.situationText,
        },
        filled: [...platformFilled.filled, ...enriched.filled],
        matchedLabel: enriched.matched ? [enriched.matched.mawrid, enriched.matched.maqta].filter(Boolean).join(' — ') : undefined,
        exercises: part1.map(exercise => ({
          label: exercise.label,
          questionCount: exercise.questions.filter(question => question.text.trim()).length,
        })),
        presets: recoveryPresets(enriched.data.examType, part1.length),
        activePreset: 0,
        data: enriched.data,
      });
      if (!file) {
        setPasteOpen(false);
        setPastedText('');
      }
    } catch {
      setRecovery(previous => previous
        ? { ...previous, status: 'error', failedStep: phase, error: 'تعذر استرداد الملف. يمكنك إعادة المحاولة أو لصق نص الورقة أو إدخال التمارين يدويًا.' }
        : previous);
    } finally {
      setBusy(null);
    }
  };

  /** اعتماد نتيجة الاسترداد: تطبيق التنقيط المقترح على الخانات الفارغة ثم فتح المذكرة. */
  const confirmRecovery = () => {
    if (!recovery?.data) return;
    const preset = recovery.presets[recovery.activePreset];
    const suggestion = preset
      ? buildPointSuggestion(recovery.data, { exercisePoints: preset.exercisePoints, integrationPoints: preset.integrationPoints })
      : buildPointSuggestion(recovery.data);
    const applied = applyPointSuggestion(recovery.data, suggestion);
    const next = deepClone(applied.data);
    // لا نمنح نقطة لسؤال فارغ لم يُقرأ من الورقة.
    next.exercises.forEach(exercise => {
      exercise.questions.forEach(question => { if (!question.text.trim()) question.points = ''; });
    });
    next.integration.criteria.forEach(criterion => {
      criterion.indicators.forEach(indicator => { if (!indicator.text.trim()) indicator.points = ''; });
    });
    const withRubrics = syncQuestionRubrics(next).data;
    setData(withRubrics);
    setFilledFromPlatform(recovery.filled);
    setSkippedFromPlatform([]);
    setPointSuggestion(null);
    setImportMeta({
      exercises: recovery.summary?.exercises || 0,
      questions: recovery.summary?.questions || 0,
      points: recovery.summary?.points || 0,
      usedAI: Boolean(recovery.summary?.usedAI),
      missing: recovery.summary?.missing || [],
    });
    setRecovery(null);
    setNotice('عُبّئ قالب المذكرة من الورقة وقاعدة المنصة. جارٍ البحث عن الإجابة النموذجية لكل سؤال…');
    // البحث المباشر عن الإجابات النموذجية: تُعرض للمراجعة ولا تُطبّق إلا باعتماد الأستاذ.
    void matchAnswers(withRubrics, 'all');
  };

  const matchAnswers = async (source: CorrectionMemoData = data, target = 'all') => {
    const targets = target === 'all' ? source.exercises : source.exercises.filter(exercise => exercise.id === target);
    if (!targets.some(exercise => exercise.questions.some(question => question.text.trim()))) {
      setError('لا توجد أسئلة مستوردة لتوليد إجابات لها. استورد ورقة التقييم أو أدخل نص الأسئلة أولًا.');
      return;
    }
    setError('');
    setNotice('');
    setBusy('matching');
    try {
      const result = await suggestAnswersForExercises({ data: source, exercises: targets, lesson: currentLesson, curriculum: curriculumLessons, store: assessmentStore });
      if (!result) {
        setError('لم أجد إجابة نموذجية محفوظة لهذه الأسئلة في المصادر الرسمية أو المناهج أو بنك التقويم. اكتبها مباشرة في خانات «عناصر الإجابة».');
        setLocalResult(null);
        return;
      }
      setLocalResult(result);
      setNotice(`وُجدت إجابة نموذجية مقترحة لـ ${result.suggestions.length} سؤالًا${result.ambiguous.length ? ` (وبقي ${result.ambiguous.length} بلا مصدر يُكتب يدويًا)` : ''}. راجعها ثم اختر «تطبيق المقترحات».`);
    } catch {
      setError('لا توجد عناصر كافية لهذا الدرس. يمكنك إضافة عناصر جديدة إلى بنك التقويم.');
    } finally {
      setBusy(null);
    }
  };

  const applyLocal = () => {
    if (!localResult) return;
    const applied = applyCorrectionSuggestions(data, localResult);
    setData(syncQuestionRubrics(applied.data).data);
    setLocalResult(null);
    setNotice(`طُبّقت ${applied.applied} عنصر إجابة مقترح.${applied.skipped ? ` وتُرك ${applied.skipped} عنصرًا لأنك كتبته يدويًا أو لأن المقترح فارغ.` : ''}`);
  };

  const resetAll = () => {
    const fresh = createDefaultCorrectionMemo(data.examType, data.exercises.filter(exercise => exercise.part === 1).length);
    const filled = fillFromPlatform(fresh, { config, lesson: currentLesson, curriculum: curriculumLessons, level: currentLesson?.level });
    setData(filled.data);
    setFilledFromPlatform(filled.filled);
    setSkippedFromPlatform(filled.skipped);
    setImportMeta(null);
    setLocalResult(null);
    setNotice('أُعيدت المذكرة إلى قالب فارغ مع تعبئة بيانات المنصة.');
    setError('');
  };

  const handleReferenceUpload = async (file: File) => {
    if (!/\.(pdf|docx)$/i.test(file.name)) {
      setError('المكتبة المرجعية تقبل ملفات PDF وWord بصيغة DOCX فقط.');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setError('حجم النموذج المرجعي أكبر من 15 ميغابايت؛ قلّصه ثم أعد رفعه.');
      return;
    }
    setReferenceBusy(true);
    setReferenceProgress('قراءة النموذج المرجعي…');
    setError('');
    try {
      const extracted = await readWithLocalReader({ name: file.name, mimeType: file.type, blob: file }, setReferenceProgress);
      if (!extracted.text.trim()) {
        throw new Error(extracted.notes[0] || 'تعذر استخراج نص من الملف. جرّب PDF نصيًا أو Word DOCX.');
      }
      const existingIds = new Set((await listCorrectionMemoReferences()).map(reference => reference.id));
      const saved = await learnCorrectionMemoReference({
        name: file.name,
        text: extracted.text,
        pageCount: extracted.pages,
        extractionMethod: extracted.method,
        notes: [
          ...extracted.notes,
          ...(extracted.text.length >= 120_000 ? ['بلغ النص المستخرج حد القراءة الحالي؛ قد لا يشمل آخر صفحات الملف.'] : []),
        ],
      });
      setReferenceDocs(await listCorrectionMemoReferences());
      setNotice(`${existingIds.has(saved.id) ? 'هذا النموذج موجود مسبقًا؛ لم تُنشأ نسخة مكررة.' : `أُضيف النموذج «${file.name}» إلى مكتبة المراجع المنهجية.`} حُفظ النص المستخرج وعناوينه المنهجية للاستفادة من الطريقة دون نقل إجابات أو نتائج قديمة.`);
      setReferenceProgress('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذر حفظ النموذج المرجعي.');
    } finally {
      setReferenceBusy(false);
    }
  };

  const handleDeleteReference = async (reference: CorrectionMemoReference) => {
    if (typeof window !== 'undefined' && !window.confirm(`حذف النموذج المرجعي «${reference.title}»؟`)) return;
    try {
      await deleteCorrectionMemoReference(reference.id);
      setReferenceDocs(await listCorrectionMemoReferences());
      setNotice(`حُذف النموذج المرجعي «${reference.title}».`);
    } catch {
      setError('تعذر حذف النموذج من مكتبة المراجع.');
    }
  };

  const handleExportWord = async () => {
    setError('');
    try {
      await exportCorrectionMemoDataToDocx(data, { allowFallback: false });
      setNotice('تم تصدير مذكرة التصحيح بصيغة Word مع تضمين الخط المختار.');
    } catch (err) {
      if (err instanceof DocxFontEmbedError) {
        const choice = await askWordFallbackChoice(err);
        if (choice === 'fallback') {
          try {
            await exportCorrectionMemoDataToDocx(data, { allowFallback: true });
            setNotice('تم تصدير مذكرة التصحيح بخط بديل لعدم توفر تضمين الخط.');
          } catch {
            setError('تعذر تصدير مذكرة التصحيح إلى Word.');
          }
        } else if (choice === 'pdf') {
          if (printRef.current) await exportCorrectionMemoToPdf(printRef.current, data.title);
        } else {
          setNotice('تم إلغاء تصدير Word.');
        }
        return;
      }
      console.error('Correction memo Word export error:', err);
      setError('تعذر تصدير مذكرة التصحيح إلى Word.');
    }
  };

  if (!isOpen) return null;


  const asPage = variant === 'page';

  return (
    <div
      className={asPage ? 'w-full flex justify-center px-2 py-3 sm:px-4 sm:py-5 no-print-shell' : 'fixed inset-0 z-[60] bg-black/45 flex justify-end no-print-shell'}
      onClick={asPage ? undefined : onClose}
    >
      <aside
        className={asPage
          ? 'relative w-full max-w-6xl page-desk page-desk--correction shadow-lg rounded-3xl overflow-clip cm-print-root'
          : 'relative w-full max-w-6xl h-full page-desk page-desk--correction shadow-2xl overflow-y-auto cm-print-root'}
        dir="rtl"
        onClick={event => event.stopPropagation()}
        aria-label="مذكرة التصحيح"
      >
        <header className="sticky top-0 z-20 px-4 py-3 bg-gradient-to-l from-[#164b8b] to-[#1f6fc9] text-white flex justify-between items-center gap-2 cm-toolbar">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-2xl bg-white/15 items-center justify-center shrink-0 hidden sm:flex"><CheckCircle2 className="w-5 h-5" /></div>
            <div className="min-w-0">
              <h2 className="font-black text-[13px] sm:text-[15px] leading-tight">مذكرة التصحيح — الإجابة النموذجية وسلّم التنقيط</h2>
              <p className="text-[10.5px] text-white/80 truncate">
                قالب قابل للتحرير · المجموع الحالي {total} ن · {savedAt ? `حُفظ محليًا ${savedAt}` : 'حفظ محلي'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button type="button" onClick={onClose} aria-label="إغلاق" className="p-1.5 rounded-lg hover:bg-white/15"><X className="w-5 h-5" /></button>
          </div>
        </header>

        <div className="cm-toolbar p-3 space-y-2">
          <div className="flex flex-wrap items-center gap-1.5 bg-white rounded-2xl border border-blue-100 p-2">
            <button type="button" onClick={() => fileRef.current?.click()} disabled={busy !== null} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#1f6fc9] hover:bg-[#1a5aa8] text-white text-[11.5px] font-black disabled:opacity-50">
              {busy === 'import' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileUp className="w-3.5 h-3.5" />}
              استيراد الورقة
            </button>
            <input
              ref={fileRef}
              type="file"
              accept={`${CORRECTION_ACCEPT},image/*`}
              hidden
              onChange={event => {
                const file = event.target.files?.[0];
                if (file) void handleImport(file, false);
                event.target.value = '';
              }}
            />
            <button type="button" onClick={() => setPasteOpen(open => !open)} disabled={busy !== null} aria-expanded={pasteOpen} className={toolButton}>
              <ClipboardPaste className="w-3.5 h-3.5" /> لصق النص
            </button>
            <button type="button" onClick={() => setReferenceLibraryOpen(open => !open)} aria-expanded={referenceLibraryOpen} className={toolButton}>
              <Library className="w-3.5 h-3.5" /> مكتبة النماذج ({referenceDocs.length})
            </button>
            <span className="w-px h-5 bg-blue-100 mx-1" />
            <button type="button" onClick={() => void fillAnswersAndPoints()} disabled={busy !== null} className={toolButton}>
              {busy === 'matching' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              الإجابة النموذجية والتنقيط
            </button>
            <button type="button" onClick={() => setTutorOpen(true)} title="أستاذ افتراضي يراجع التصحيح مع التلميذ سؤالًا بسؤال" className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-[11.5px] font-black">
              <GraduationCap className="w-3.5 h-3.5" /> مراجعة التصحيح مع التلميذ
            </button>
            <button type="button" onClick={resetAll} title="قالب فارغ جديد" className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-slate-500 hover:bg-slate-100 text-[11px] font-black">
              <RotateCcw className="w-3.5 h-3.5" /> قالب جديد
            </button>
            <span className="flex-1" />
            <button type="button" onClick={() => printRef.current && printCorrectionMemo(printRef.current, data.title)} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#152344] text-white text-[11.5px] font-black">
              <Printer className="w-3.5 h-3.5" /> طباعة
            </button>
            <button type="button" onClick={() => void handleExportWord()} className={toolButton}>
              <FileDown className="w-3.5 h-3.5" /> Word
            </button>
            <span className="text-[10px] text-slate-500 font-bold basis-full px-1">{CORRECTION_FORMATS_LABEL} — قراءة محلية، والصور بالتعرف الضوئي. اكتب مباشرة في خانات الورقة أدناه.</span>
          </div>

          {pasteOpen && (
            <div className="bg-white rounded-2xl border border-blue-100 p-2.5 space-y-2">
              <textarea
                value={pastedText}
                onChange={event => setPastedText(event.target.value)}
                rows={6}
                dir="rtl"
                placeholder={'الصق هنا نص الفرض أو الاختبار كما هو، مثل:\nالتمرين الأول: (06 نقاط)\n1) عرّف التنفس. (2 ن)'}
                className="w-full border border-slate-200 rounded-xl p-2 text-[12px] leading-relaxed font-bold"
              />
              <div className="flex items-center gap-1.5">
                <button type="button" onClick={() => void handleImport(null, false, pastedText)} disabled={busy !== null || !pastedText.trim()} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#1f6fc9] text-white text-[11.5px] font-black disabled:opacity-50">
                  <FileUp className="w-3.5 h-3.5" /> قراءة النص وتعبئة القالب
                </button>
                <button type="button" onClick={() => { setPasteOpen(false); setPastedText(''); }} className="px-3 py-1.5 rounded-xl border border-slate-200 text-slate-600 text-[11.5px] font-black">إلغاء</button>
              </div>
            </div>
          )}

          {referenceLibraryOpen && (
            <section className="bg-white rounded-2xl border border-violet-200 p-3 space-y-3" aria-label="مكتبة النماذج المرجعية">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-violet-700" />
                  <h3 className="text-[12px] font-black text-violet-950">مكتبة تعليم منهجية مذكرة التصحيح</h3>
                </div>
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-violet-700 hover:bg-violet-800 text-white text-[11px] font-black cursor-pointer">
                  {referenceBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileUp className="w-3.5 h-3.5" />}
                  إضافة نموذج PDF أو Word
                  <input
                    ref={referenceFileRef}
                    type="file"
                    accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                    hidden
                    disabled={referenceBusy}
                    onChange={event => {
                      const file = event.target.files?.[0];
                      if (file) void handleReferenceUpload(file);
                      event.target.value = '';
                    }}
                  />
                </label>
              </div>
              <p className="text-[10.5px] leading-relaxed text-slate-600">
                تُقرأ الملفات محليًا أو عبر قارئ المنصة، ويُحفظ النص المستخرج والعناوين المنهجية في هذا الجهاز. تُستعمل النماذج لفهم طريقة العمل لا لنسخ إجاباتها أو نتائجها إلى اختبار جديد. تضاف المراجع دون حذف السابقة؛ الحذف يدوي فقط.
              </p>
              {referenceBusy && <p className="text-[10.5px] font-bold text-violet-800" role="status">{referenceProgress || 'جارٍ تحليل النموذج…'}</p>}
              <div className="rounded-xl bg-violet-50 border border-violet-100 p-2.5 space-y-1">
                <div className="text-[10.5px] font-black text-violet-950">منهجية تعلمتها المنصة من النموذج المرجعي المرفق</div>
                {CORRECTION_MEMO_METHOD_TOPICS.map(topic => (
                  <div key={topic.id} className="text-[10px] leading-relaxed text-slate-700"><b>{topic.label}:</b> {topic.guidance}</div>
                ))}
                <div className="text-[9.5px] text-slate-500">{BUILT_IN_CORRECTION_MEMO_REFERENCE.note}</div>
              </div>
              <div className="rounded-xl bg-amber-50 border border-amber-100 p-2.5 space-y-1">
                <div className="text-[10.5px] font-black text-amber-950">قائمة تحقق للمذكرة الحالية</div>
                {methodologyChecklist.map((item, index) => <div key={index} className="text-[10px] text-amber-900">• {item}</div>)}
              </div>
              <div className="space-y-1.5">
                <div className="text-[10.5px] font-black text-slate-800">النماذج المحفوظة ({referenceDocs.length})</div>
                {referenceDocs.length === 0 ? (
                  <p className="text-[10px] text-slate-500">لم تُضف نماذج أخرى بعد. المنهجية العامة أعلاه متاحة الآن، ويمكن إضافة مراجع مستقبلية من هنا.</p>
                ) : referenceDocs.map(reference => (
                  <div key={reference.id} className="flex items-start justify-between gap-2 rounded-xl border border-slate-200 px-2.5 py-2">
                    <div className="min-w-0">
                      <div className="truncate text-[10.5px] font-black text-slate-800">{reference.title}</div>
                      <div className="text-[9.5px] text-slate-500">
                        {reference.sourceFormat.toUpperCase()}{reference.pageCount ? ` · ${reference.pageCount} صفحة` : ''} · {reference.text.length.toLocaleString('ar-DZ')} محرف
                        {reference.extractionMethod ? ` · ${reference.extractionMethod}` : ''}
                      </div>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {referenceTopicLabels(reference.topics).map(label => <span key={label} className="rounded-full bg-violet-50 px-1.5 py-0.5 text-[9px] text-violet-800">{label}</span>)}
                        {!reference.topics.length && <span className="text-[9px] text-amber-700">لم تُتعرف عناوين منهجية؛ يُستخدم كمرجع عام فقط.</span>}
                      </div>
                      {reference.extractionNotes.length > 0 && <div className="mt-1 text-[9px] text-amber-800">{reference.extractionNotes.join(' · ')}</div>}
                    </div>
                    <button type="button" onClick={() => void handleDeleteReference(reference)} aria-label={`حذف النموذج ${reference.title}`} title="حذف هذا النموذج" className="shrink-0 rounded-lg p-1 text-red-600 hover:bg-red-50">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          {notice && <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-[11.5px] font-bold text-emerald-900">{notice}</div>}
          {error && <div className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-[11.5px] font-bold text-red-800">{error}</div>}

          {importMeta && (
            <div className="rounded-xl bg-blue-50 border border-blue-200 px-3 py-2 text-[11px] text-blue-900 space-y-1">
              <div className="font-black">نتيجة الاستيراد: {importMeta.exercises} تمرين · {importMeta.questions} سؤال · {importMeta.points} سؤال بنقطة مقروءة {importMeta.usedAI ? '· عبر خدمة التحليل' : '· قراءة محلية'}.</div>
              {importMeta.missing.length > 0 && <div>لم يأتِ من الملف: {importMeta.missing.join(' · ')}.</div>}
            </div>
          )}

          {warnings.length > 0 && (
            <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-[11px] text-amber-900 space-y-0.5">
              {warnings.map((warning, index) => (
                <div key={index} className={`flex items-start gap-1.5 ${warning.blocking ? 'font-bold' : ''}`}>
                  <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0 text-amber-600" />
                  <span>{warning.message}</span>
                </div>
              ))}
            </div>
          )}

          {filledFromPlatform.length > 0 && (
            <div className="rounded-xl bg-white border border-emerald-100 px-3 py-2 text-[10.5px] text-slate-600">
              <span className="font-black text-emerald-800">عُبّئ من المنصة: </span>{filledFromPlatform.slice(0, 8).join(' · ')}
              {skippedFromPlatform.length > 0 && <span className="block mt-1">لم يُعبّأ لغياب المصدر أو لوجود قيمة يدوية: {skippedFromPlatform.slice(0, 8).join(' · ')}</span>}
            </div>
          )}

          {pointSuggestion && (
            <div className="rounded-xl bg-white border border-indigo-200 p-2.5 space-y-1.5">
              <div className="text-[11px] font-black text-indigo-800">
                اقتراح التنقيط — الجزء الأول {pointSuggestion.part1DeclaredPoints} ن
                {pointSuggestion.integrationDeclaredPoints ? ` + الوضعية الإدماجية ${pointSuggestion.integrationDeclaredPoints} ن` : ''}
                {' '}· المجموع {pointSuggestion.total} ن (لم يُطبّق بعد)
              </div>
              <div className="grid gap-1 sm:grid-cols-2">
                {pointSuggestion.exercises.map(exercise => (
                  <div key={exercise.exerciseId} className="text-[10.5px] text-slate-700 border-t border-slate-100 pt-1">
                    <span className="font-black">{exercise.label}</span> · {exercise.declaredPoints} ن
                    <div className="text-[10px] text-slate-500">
                      {exercise.questions.map(question => `س${question.number}: ${question.points} ن`).join(' · ')}
                    </div>
                  </div>
                ))}
                {pointSuggestion.criteria.length > 0 && (
                  <div className="text-[10.5px] text-slate-700 border-t border-slate-100 pt-1">
                    <span className="font-black">الوضعية الإدماجية</span>
                    <div className="text-[10px] text-slate-500">
                      {pointSuggestion.criteria.map(criterion => `${criterion.label}: ${criterion.indicators.reduce((sum, indicator) => sum + (Number(indicator.points) || 0), 0)} ن`).join(' · ')}
                    </div>
                  </div>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button type="button" onClick={applyPoints} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-700 text-white text-[10.5px] font-black">
                  <CheckCircle2 className="w-3.5 h-3.5" /> تطبيق التنقيط على الخانات الفارغة
                </button>
                <button type="button" onClick={() => setPointSuggestion(null)} className="text-[10px] font-black text-slate-500 hover:text-slate-800">تجاهل</button>
              </div>
            </div>
          )}

          {localResult && (
            <div className="rounded-xl bg-white border border-amber-200 p-2.5 space-y-1.5">
              <div className="text-[11px] font-black text-amber-800">مقترحات لم تُطبَّق بعد — راجعها قبل القبول</div>
              {localResult.suggestions.slice(0, 4).map(suggestion => (
                <div key={suggestion.questionId} className="text-[10.5px] text-slate-700 border-t border-slate-100 pt-1">
                  <span className="font-bold">{suggestion.expected.slice(0, 160) || 'لا يوجد نص'}</span>
                  {suggestion.needsReview && <span className="text-amber-700 font-bold"> · يحتاج مراجعة الأستاذ</span>}
                </div>
              ))}
              {localResult.ambiguous.length > 0 && <div className="text-[10px] text-amber-800">غير واضح: {localResult.ambiguous.slice(0, 3).join(' · ')}</div>}
              <div className="flex flex-wrap items-center gap-1.5">
                <button type="button" onClick={applyLocal} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#1f6fc9] text-white text-[10.5px] font-black">
                  <CheckCircle2 className="w-3.5 h-3.5" /> تطبيق المقترحات ({localResult.suggestions.length})
                </button>
                <button type="button" onClick={() => setLocalResult(null)} className="text-[10px] font-black text-slate-500 hover:text-slate-800">تجاهل</button>
              </div>
            </div>
          )}

        </div>

        <div className="p-3">
          <div ref={sheetRef} className="page-sheet page-sheet--correction mx-auto" style={{ maxWidth: '210mm', padding: '12mm' }}>
            <CorrectionMemoSheet data={data} editable onChange={mutate} />
          </div>
        </div>
        {/* نسخة للقراءة فقط تُستعمل في الطباعة وPDF (بلا خانات إدخال ولا أدوات تحرير). */}
        <div aria-hidden="true" style={{ position: 'absolute', left: '-10000px', top: 0, width: '210mm' }}>
          <div ref={printRef} className="page-sheet page-sheet--correction" style={{ width: '210mm', padding: '12mm', background: '#fff' }}>
            <CorrectionMemoSheet data={data} editable={false} />
          </div>
        </div>

        <div className="cm-toolbar px-3 pb-6 text-[10px] text-slate-500 font-bold">
          الخط الملوّن بجانب الخانة يدل على مصدرها (المنصة، الورقة المستوردة، اقتراح للمراجعة، أو ما كتبته). لا يُستبدل أي نص كتبته يدويًا.
        </div>
        {recovery && (
          <CorrectionImportRecovery
            status={recovery.status}
            failedStep={recovery.failedStep}
            fileName={recovery.fileName}
            fileSize={recovery.fileSize}
            summary={recovery.summary}
            filled={recovery.filled}
            matchedLabel={recovery.matchedLabel}
            exercises={recovery.exercises}
            presets={recovery.presets.length ? recovery.presets : recoveryPresets(data.examType, data.exercises.filter(exercise => exercise.part === 1).length)}
            activePreset={recovery.activePreset}
            suggestedTotal={(() => {
              const presets = recovery.presets.length ? recovery.presets : recoveryPresets(data.examType, 2);
              const chosen = presets[recovery.activePreset] || presets[0];
              return chosen ? chosen.exercisePoints.reduce((sum, value) => sum + value, 0) + chosen.integrationPoints : 0;
            })()}
            totalTarget={20}
            error={recovery.error}
            progress={recovery.progress}
            onPreset={index => setRecovery(previous => previous ? { ...previous, activePreset: index } : previous)}
            onConfirm={confirmRecovery}
            onRetry={() => fileRef.current?.click()}
            onCancel={() => setRecovery(null)}
          />
        )}
      </aside>
      {tutorOpen && <CorrectionTutorPanel data={data} onClose={() => setTutorOpen(false)} />}
      <DocxFontFallbackModal
        error={pendingWordFontError}
        onConfirmFallback={confirmWordFallback}
        onExportPdf={printRef.current ? exportWordPdfInstead : undefined}
        onCancel={cancelWordFallback}
      />
    </div>
  );
};
