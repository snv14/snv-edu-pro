import { generateIntegrationSolution, mergeIntegrationSolution } from '../services/integrationSituationSolver';
import { editCorrectionQuestion } from '../services/correctionMemoModel';
import { rememberApprovedAnswer, clearApprovedAnswers } from '../services/approvedAnswerStore';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowDown,
  ArrowUp,
  BarChart3,
  BookOpen,
  Bot,
  Calendar,
  Check,
  CheckCircle2,
  ChevronLeft,
  ClipboardCheck,
  ClipboardList,
  Copy,
  FileDown,
  FileText,
  FileUp,
  GitCompare,
  History,
  Layers,
  Loader2,
  MessageSquare,
  PencilLine,
  Plus,
  Printer,
  RefreshCw,
  Save,
  Search,
  Send,
  Sparkles,
  Target,
  Trash2,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import { AssessmentStore as LocalQuestionStore } from '../assessment/assessmentStore';
import { EMPTY_ASSESSMENT } from '../assessment/types';
import { LessonMemo, MemoConfig } from '../types';
import {
  ASSESSMENT_LEVELS,
  ASSESSMENT_STATUSES,
  AssessmentExam,
  AssessmentLevelCode,
  AssessmentStatus,
  EXAM_MODEL_PRESETS,
  ExamModelPreset,
  RemediationArtifact,
  addExamExercise,
  applyFlexibleExamModel,
  createAssessmentExam,
  deriveAssessmentLifecycleStatus,
  duplicateAssessmentExam,
  examCounts,
  examMaqta,
  examMawrid,
  examMaxTotal,
  flattenRefs,
  levelLabelOf,
  makeStudentResult,
  moveExamExercise,
  partOneExercises,
  rebalanceExamPoints,
  removeExamExercise,
  restoreExamVersion,
  setExamMaqta,
  setExamType,
  snapshotExam,
  studentScore20,
  studentTotal,
  toggleExamSituation,
  updateQuestionRubric,
  updateStudentScore,
} from '../services/assessmentModel';
import {
  AssessmentLibrary,
  emptyAssessmentLibrary,
  loadAssessmentLibrary,
  removeExam,
  saveAssessmentLibrary,
  upsertExam,
} from '../services/assessmentStore';
import {
  LearningDifficultyNode,
  RemediationRow,
  analyzeQuestionsInDepth,
  applyAnalysisToMemo,
  buildActionableRemediationArtifact,
  buildAnalysisNarrative,
  buildLearningDifficultiesMap,
  buildRemediationPlan,
  compareAssessmentProgress,
  computeExamStats,
  createRemediationFollowUpExam,
  detectRecurringErrors,
} from '../services/assessmentAnalysis';
import {
  buildRemediationAssistantPrompt,
  generateExamAnswers,
  proposeNextExercise,
  ThirdExerciseProposal,
} from '../services/assessmentLocal';
import {
  ANSWER_STATE_LABEL,
  CorrectionExercise,
  CorrectionMemoData,
  GradingRubricItem,
  QuestionAnswerState,
  exerciseTotal,
  fillFromPlatform,
  formatPoints,
  hasSituationSection,
  hasUnreviewedIntegrationSuggestions,
  overallTotal,
  toNumber,
  uid,
} from '../services/correctionMemoModel';
import { enrichImportedMemoFromCurriculum } from '../services/correctionMemoEnrich';
import {
  importMultipleCorrectionFiles,
  isSupportedCorrectionFile,
} from '../services/correctionMemoImport';
import {
  enrichExamWithSmartAnswers,
  proposeQuestionRubric,
  validateAssessmentReadiness,
} from '../services/smartAnswerEngine';
import {
  AssessmentAssistantAction,
  answerAssessmentAssistantQuery,
} from '../services/assessmentAssistant';
import {
  exportCorrectionMemoDataToDocx,
  exportCorrectionMemoToPdf,
  printCorrectionMemo,
} from '../utils/correctionMemoExport';
import { CorrectionMemoSheet } from './CorrectionMemoSheet';
import { AssessmentExamPaper } from './AssessmentPaper';

type WorkspaceStage = 'exam' | 'answers' | 'memo' | 'grading' | 'analytics' | 'remediation';
type BusyState = 'import' | 'answers' | 'propose' | 'export' | 'word';

const WORKSPACE_STAGES: Array<{ id: WorkspaceStage; step: number; label: string; shortHint: string }> = [
  { id: 'exam', step: 1, label: 'معلومات التقويم والفرض', shortHint: 'الهيكل والأسئلة' },
  { id: 'answers', step: 2, label: 'الإجابة وسلم التنقيط', shortHint: 'البحث والاعتماد' },
  { id: 'memo', step: 3, label: 'مذكرة التصحيح', shortHint: 'القالب الرسمي' },
  { id: 'grading', step: 4, label: 'النتائج', shortHint: 'إدخال العلامات' },
  { id: 'analytics', step: 5, label: 'تحليل النتائج', shortHint: 'خريطة التعثرات' },
  { id: 'remediation', step: 6, label: 'المعالجة والتطور', shortHint: 'الدعم والمقارنة' },
];

const STATUS_STYLE: Record<AssessmentStatus, string> = {
  'مسودة': 'bg-slate-100 text-slate-700 border-slate-200',
  'قيد الإعداد': 'bg-slate-100 text-slate-800 border-slate-300',
  'الفرض جاهز': 'bg-sky-50 text-sky-800 border-sky-200',
  'الإجابة جاهزة': 'bg-indigo-50 text-indigo-800 border-indigo-200',
  'مذكرة التصحيح جاهزة': 'bg-emerald-50 text-emerald-800 border-emerald-200',
  'التصحيح جارٍ': 'bg-amber-50 text-amber-800 border-amber-200',
  'تم التصحيح': 'bg-amber-100/80 text-amber-900 border-amber-300',
  'التحليل جاهز': 'bg-emerald-50 text-emerald-800 border-emerald-200',
  'المعالجة': 'bg-purple-50 text-purple-800 border-purple-200',
  'مغلق / مؤرشف': 'bg-slate-200 text-slate-600 border-slate-300',
  'جاهز': 'bg-sky-50 text-sky-800 border-sky-200',
  'تم التحليل': 'bg-emerald-50 text-emerald-800 border-emerald-200',
};

const ANSWER_STATE_STYLE: Record<QuestionAnswerState, string> = {
  found: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  partial: 'bg-sky-50 text-sky-800 border-sky-200',
  missing: 'bg-slate-100 text-slate-700 border-slate-300',
  suggested: 'bg-amber-50 text-amber-900 border-amber-300',
  approved: 'bg-emerald-600 text-white border-emerald-700',
};

const QUICK_ASSISTANT_PROMPTS = [
  'حلل نتائج الفرض.',
  'ما السؤال الأصعب؟',
  'أين توجد أكبر صعوبة؟',
  'اقترح نشاط معالجة.',
  'أنشئ تقويماً قصيراً لهذا التعثر.',
  'قارن نتائج هذا الفرض بالفرض السابق.',
];

const clone = <T,>(value: T): T => {
  const structured = (globalThis as any)?.structuredClone;
  if (typeof structured === 'function') return structured(value);
  return JSON.parse(JSON.stringify(value)) as T;
};

const formatDate = (isoOrDate?: string): string => {
  if (!isoOrDate) return '—';
  if (/^\d{4}-\d{2}-\d{2}$/.test(isoOrDate)) return isoOrDate;
  try {
    return new Date(isoOrDate).toLocaleDateString('ar-DZ', { day: '2-digit', month: 'short', year: 'numeric' });
  } catch {
    return isoOrDate;
  }
};

const nowIso = () => new Date().toISOString();

const inputClass =
  'w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[12px] font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-600/25 focus:border-emerald-600';

export interface AssessmentHubProps {
  config: MemoConfig;
  curriculumLessons: LessonMemo[];
  initialLevel?: AssessmentLevelCode;
  onOpenAssistant: (context: {
    prompt: string;
    level?: string;
    maqta?: string;
    mawrid?: string;
    error?: string;
    successRate?: string | number;
  }) => void;
  showToast: (message: string) => void;
  currentLesson?: LessonMemo | null;
  assessmentOwner?: string;
  onOpenLocalAssessment?: () => void;
}

const StatusBadge: React.FC<{ status: AssessmentStatus }> = ({ status }) => (
  <span className={`inline-flex shrink-0 items-center rounded-full border px-2.5 py-0.5 text-[10px] font-black ${STATUS_STYLE[status] || STATUS_STYLE['مسودة']}`}>
    {status}
  </span>
);

const Field: React.FC<{ label: string; children: React.ReactNode; hint?: string }> = ({ label, children, hint }) => (
  <label className="block space-y-1">
    <span className="text-[10.5px] font-extrabold text-slate-500">{label}</span>
    {children}
    {hint && <span className="block text-[9.5px] text-slate-400">{hint}</span>}
  </label>
);

export const AssessmentHub: React.FC<AssessmentHubProps> = ({
  config,
  curriculumLessons,
  initialLevel,
  onOpenAssistant,
  showToast,
  currentLesson,
  assessmentOwner,
  onOpenLocalAssessment,
}) => {
  const questionStore = useMemo(() => new LocalQuestionStore(assessmentOwner || 'local'), [assessmentOwner]);
  const [library, setLibrary] = useState<AssessmentLibrary>(() => emptyAssessmentLibrary());
  const [ready, setReady] = useState(false);
  const [savedAt, setSavedAt] = useState('');

  // التنقل البسيط بين «الصفحة الرئيسية للتقويم» و«الصفحة الذكية للتقويم المفتوح»
  const [view, setView] = useState<'home' | 'workspace'>('home');
  const [stage, setStage] = useState<WorkspaceStage>('exam');
  const [activeExamId, setActiveExamId] = useState('');
  const [suggestingIntegration, setSuggestingIntegration] = useState(false);
  const [busy, setBusy] = useState<BusyState | null>(null);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'warn' | 'error'; text: string } | null>(null);

  // فلاتر وترقيم الصفحة الرئيسية للتقويم (Pagination للأداء)
  const [query, setQuery] = useState('');
  const [levelFilter, setLevelFilter] = useState('all');
  const [visibleCardsCount, setVisibleCardsCount] = useState(12);

  // نافذة إنشاء تقويم جديد أو استيراد فرض جاهز
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createMode, setCreateMode] = useState<'build' | 'import'>('build');
  const [pastedImportText, setPastedImportText] = useState('');
  const [importProgress, setImportProgress] = useState('');
  const [form, setForm] = useState({
    examType: 'فرض' as 'فرض' | 'اختبار',
    examModel: 'A' as ExamModelPreset,
    level: (initialLevel || config.level || '2am') as AssessmentLevelCode,
    title: '',
    className: '',
    term: 'الفصل الأول',
    examDate: new Date().toISOString().slice(0, 10),
    duration: 'ساعة واحدة',
  });

  // حالة مساحة العمل الذكية
  const [showPaperPreview, setShowPaperPreview] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [proposal, setProposal] = useState<ThirdExerciseProposal | null>(null);
  const [gradingMode, setGradingMode] = useState<'detailed' | 'quick'>('detailed');
  const [showBulkRoster, setShowBulkRoster] = useState(false);
  const [bulkNames, setBulkNames] = useState('');
  const [studentPage, setStudentPage] = useState(1);
  const STUDENTS_PER_PAGE = 35;
  const [compareTargetId, setCompareTargetId] = useState('');

  // المساعد الحواري المدمج داخل التقويم
  const [showInlineAssistant, setShowInlineAssistant] = useState(false);
  const [assistantInput, setAssistantInput] = useState('');
  const [assistantLog, setAssistantLog] = useState<Array<{
    id: string;
    role: 'teacher' | 'assistant';
    text: string;
    actions?: AssessmentAssistantAction[];
  }>>([]);

  const multiFileRef = useRef<HTMLInputElement>(null);
  const workspaceImportRef = useRef<HTMLInputElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const examPaperWrapRef = useRef<HTMLDivElement>(null);
  const hydrated = useRef(false);

  // استرجاع قاعدة التقويم المستقلة دون مساس بأي بيانات سابقة
  useEffect(() => {
    let active = true;
    void loadAssessmentLibrary().then(stored => {
      if (!active) return;
      setLibrary(stored);
      setActiveExamId(stored.lastActiveExamId || '');
      setReady(true);
      hydrated.current = true;
    });
    return () => { active = false; };
  }, []);

  // الحفظ التلقائي السريع في المتصفح (Auto-save)
  useEffect(() => {
    if (!hydrated.current) return;
    const timer = window.setTimeout(() => {
      void saveAssessmentLibrary(library);
      setSavedAt(new Date().toLocaleTimeString('ar-DZ', { hour: '2-digit', minute: '2-digit' }));
    }, 350);
    return () => window.clearTimeout(timer);
  }, [library]);

  const exam = useMemo(
    () => library.exams.find(item => item.id === activeExamId) || null,
    [library.exams, activeExamId],
  );

  const liveWorkspace = useRef({ exam, activeExamId, view });
  liveWorkspace.current = { exam, activeExamId, view };

  // إحصاءات ومؤشرات التقويم المفتوح (مخزنة بـ useMemo للأداء السلس)
  const stats = useMemo(() => (exam ? computeExamStats(exam) : null), [exam]);
  const errors = useMemo(() => (exam ? detectRecurringErrors(exam, stats || undefined) : []), [exam, stats]);
  const plan = useMemo(() => (exam ? buildRemediationPlan(exam, errors) : []), [exam, errors]);
  const narrative = useMemo(() => (exam && stats ? buildAnalysisNarrative(exam, stats, errors) : []), [exam, stats, errors]);
  const questionAnalytics = useMemo(() => (exam ? analyzeQuestionsInDepth(exam, stats || undefined) : []), [exam, stats]);
  const difficultiesMap = useMemo(() => (exam ? buildLearningDifficultiesMap(exam, stats || undefined) : []), [exam, stats]);
  const readiness = useMemo(() => (exam ? validateAssessmentReadiness(exam) : null), [exam]);

  // البحث التلقائي عن تقويم مقارن (الأب، أو تقويم الدعم الابن، أو التقويم السابق لنفس القسم)
  const comparableExams = useMemo(() => {
    if (!exam) return [];
    return library.exams
      .filter(item => item.id !== exam.id && item.level === exam.level)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [exam, library.exams]);

  const selectedComparableExam = useMemo(() => {
    if (!exam) return null;
    if (compareTargetId) {
      const explicit = library.exams.find(item => item.id === compareTargetId);
      if (explicit) return explicit;
    }
    if (exam.parentExamId) {
      const parent = library.exams.find(item => item.id === exam.parentExamId);
      if (parent) return parent;
    }
    const childFollowUp = library.exams.find(item => item.parentExamId === exam.id);
    if (childFollowUp) return childFollowUp;
    return comparableExams.find(item => !exam.className || !item.className || item.className === exam.className) || comparableExams[0] || null;
  }, [exam, compareTargetId, library.exams, comparableExams]);

  const progressComparison = useMemo(() => {
    if (!exam || !selectedComparableExam) return null;
    // إذا كان المختار هو تقويم دعم لاحق للتقويم الحالي، نجعل اللاحق هو الحالي في اتجاه التطور الزمني
    if (selectedComparableExam.parentExamId === exam.id) {
      return compareAssessmentProgress(selectedComparableExam, exam);
    }
    return compareAssessmentProgress(exam, selectedComparableExam);
  }, [exam, selectedComparableExam]);

  const filteredExams = useMemo(() => {
    const q = query.trim();
    return [...library.exams]
      .filter(item => (levelFilter === 'all' ? true : item.level === levelFilter))
      .filter(item => !q
        || item.title.includes(q)
        || examMaqta(item).includes(q)
        || item.className.includes(q)
        || examMawrid(item).includes(q))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [library.exams, levelFilter, query]);

  const commitExam = useCallback((next: AssessmentExam, message?: string, tone: 'ok' | 'warn' | 'error' = 'ok') => {
    const withLifecycle: AssessmentExam = {
      ...next,
      status: next.status === 'مغلق / مؤرشف' ? 'مغلق / مؤرشف' : deriveAssessmentLifecycleStatus(next),
    };
    setLibrary(current => upsertExam(current, withLifecycle));
    setActiveExamId(withLifecycle.id);
    if (message) setNotice({ tone, text: message });
  }, []);

  const updateActive = useCallback((updater: (current: AssessmentExam) => AssessmentExam) => {
    setLibrary(current => {
      const target = current.exams.find(item => item.id === activeExamId);
      if (!target) return current;
      const updated = updater(target);
      const nextStatus = updated.status === 'مغلق / مؤرشف' ? 'مغلق / مؤرشف' : deriveAssessmentLifecycleStatus(updated);
      return upsertExam(current, { ...updated, status: nextStatus, updatedAt: nowIso() });
    });
  }, [activeExamId]);

  const mutateMemo = useCallback((updater: (draft: CorrectionMemoData) => void) => {
    updateActive(current => {
      const draft = clone(current.memo);
      updater(draft);
      draft.updatedAt = nowIso();
      return { ...current, memo: draft, ...(hasUnreviewedIntegrationSuggestions(draft) ? { memoApproved: false } : {}) };
    });
  }, [updateActive]);

  const editSituation = (value: string) => updateActive(current => {
    if (current.integrationSituation === value) return current;
    const memo = clone(current.memo);
    let generated = false;
    memo.integration.criteria.forEach(c => c.indicators.forEach(i => {
      if (typeof i.aiNeedsReview === 'boolean') { i.aiNeedsReview = true; generated = true; }
    }));
    return { ...current, integrationSituation: value, memo, ...(generated ? { memoApproved: false } : {}) };
  });

  const openAssessmentWorkspace = (id: string, initialStage: WorkspaceStage = 'exam') => {
    setActiveExamId(id);
    setStage(initialStage);
    setView('workspace');
    setNotice(null);
  };

  /* ───────────────────── إنشاء تقويم مرن أو استيراد فرض جاهز ───────────────────── */

  const openCreateDialog = (mode: 'build' | 'import' = 'build') => {
    setCreateMode(mode);
    setPastedImportText('');
    setImportProgress('');
    setForm({
      examType: 'فرض',
      examModel: 'A',
      level: (initialLevel || config.level || '2am') as AssessmentLevelCode,
      title: '',
      className: '',
      term: 'الفصل الأول',
      examDate: new Date().toISOString().slice(0, 10),
      duration: 'ساعة واحدة',
    });
    setShowCreateModal(true);
  };

  const handleCreateExam = () => {
    const modelToUse = form.examType === 'فرض' ? form.examModel : undefined;
    const created = createAssessmentExam({
      examType: form.examType,
      examModel: modelToUse,
      examDate: form.examDate,
      level: form.level,
      title: form.title,
      className: form.className,
      term: form.term,
      duration: form.duration,
      schoolYear: config.schoolYear,
      config,
    });
    const filled = fillFromPlatform(created.memo, { config, curriculum: curriculumLessons, lesson: currentLesson });
    created.memo = filled.data;
    if (form.examDate) created.memo.examDate = form.examDate;
    commitExam(created, 'تم إنشاء التقويم بنجاح. يمكنك تحرير الأسئلة بحرية أو رفع ملف الفرض.', 'ok');
    setShowCreateModal(false);
    setStage('exam');
    setView('workspace');
  };

  const handleImportFiles = async (filesList: FileList | File[], intoExisting = false) => {
    const files = Array.from(filesList).filter(Boolean);
    if (!files.length && !pastedImportText.trim()) return;

    for (const file of files) {
      if (!isSupportedCorrectionFile(file)) {
        setNotice({ tone: 'error', text: `الملف «${file.name}» غير مدعوم. الصيغ المدعومة: PDF، Word (.docx)، صور، أو TXT.` });
        return;
      }
      if (file.size > 20 * 1024 * 1024) {
        setNotice({ tone: 'error', text: `حجم الملف «${file.name}» يتجاوز 20 ميغابايت.` });
        return;
      }
    }

    setBusy('import');
    setImportProgress('جاري قراءة الوثائق واكتشاف الوضعية والتمارين والأسئلة والنقاط…');

    try {
      const baseExam = (intoExisting && exam)
        ? clone(exam)
        : createAssessmentExam({
            examType: form.examType,
            level: form.level,
            title: form.title,
            className: form.className,
            term: form.term,
            examDate: form.examDate,
            duration: form.duration,
            schoolYear: config.schoolYear,
            config,
          });

      const outcome = await importMultipleCorrectionFiles({
        files,
        examType: baseExam.examType,
        current: baseExam.memo,
        lesson: currentLesson,
        curriculum: curriculumLessons,
        level: baseExam.level,
        config,
        pastedText: !intoExisting ? pastedImportText : undefined,
      });

      if (outcome.extractedExercises === 0) {
        setImportProgress('');
        setNotice({
          tone: 'warn',
          text: outcome.notice || 'تنبيه: لم يقرأ القارئ البصري المحلي الوثيقة بوضوح. أعد تصويرها بإضاءة جيدة أو الصق النص يدوياً — لم يخترع النظام أي محتوى غير موجود.',
        });
        setBusy(null);
        return;
      }

      setImportProgress('جاري ربط المفاهيم العلمية والموارد من قاعدة المنصة…');
      const filled = fillFromPlatform(outcome.data, { config, curriculum: curriculumLessons, level: baseExam.level });
      const enriched = enrichImportedMemoFromCurriculum(filled.data, curriculumLessons);

      const importedExam: AssessmentExam = {
        ...baseExam,
        memo: enriched.data,
        sourceFileName: files.map(f => f.name).join(' + ') || 'نص_مستورد',
        documents: outcome.detectedDocuments?.length
          ? [baseExam.documents, ...outcome.detectedDocuments].filter(Boolean).join('\n')
          : baseExam.documents,
        integrationSituation: outcome.situationText || baseExam.integrationSituation,
        updatedAt: nowIso(),
      };

      commitExam(
        importedExam,
        `تم استيراد وبناء الهيكل الفعلي (${outcome.extractedExercises} تمارين · ${outcome.extractedQuestions} أسئلة). ${outcome.notice}`,
        outcome.isUnclear ? 'warn' : 'ok',
      );
      setShowCreateModal(false);
      setStage('exam');
      setView('workspace');
    } catch (err) {
      console.error('[assessment] multi-import failed', err);
      setNotice({ tone: 'error', text: 'تعذر تحليل الملف المرفوع. لم يُضف أي محتوى مخترع — راجع الملف أو أدخل النص يدوياً.' });
    } finally {
      setImportProgress('');
      setBusy(null);
    }
  };

  /* ───────────────────── نظام الإجابة الذكية وسلم التنقيط ───────────────────── */

  const handleSmartAnswerSearch = async (overwriteApproved = false) => {
    if (!exam) return;
    setBusy('answers');
    setNotice(null);
    try {
      // 1) مطابقة بنك الأسئلة المحلي أولاً للحفاظ على التكامل الكامل
      const localOutcome = await generateExamAnswers(exam, curriculumLessons, currentLesson, undefined, questionStore);
      const baseExam = localOutcome
        ? { ...exam, memo: { ...localOutcome.memo, updatedAt: nowIso() } }
        : exam;

      // 2) البحث الذكي متعدد الطبقات (المصادر الرسمية -> المحتوى المحفوظ -> التصحيحات السابقة -> اقتراح يحتاج اعتماداً)
      const smartBatch = enrichExamWithSmartAnswers(
        baseExam,
        {
          level: exam.level,
          maqta: examMaqta(exam),
          curriculumLessons,
          previousExams: library.exams,
          currentExamId: exam.id,
        },
        { overwriteTeacherApproved: overwriteApproved },
      );

      commitExam(
        smartBatch.exam,
        `نتيجة البحث الذكي: ${smartBatch.foundCount} إجابة موجودة · ${smartBatch.partialCount} إجابة جزئية · ${smartBatch.suggestedCount} اقتراح ينتظر اعتمادك · ${smartBatch.missingCount} بدون إجابة محفوظة.`,
        smartBatch.missingCount > 0 || smartBatch.suggestedCount > 0 ? 'warn' : 'ok',
      );
    } finally {
      setBusy(null);
    }
  };

  const saveApproved = (current: AssessmentExam, exercise: AssessmentExam['memo']['exercises'][number], q: AssessmentExam['memo']['exercises'][number]['questions'][number]) => {
    if (q.source !== 'teacher' || q.approved !== true || !q.text.trim() || !q.expected.trim()) return;
    void rememberApprovedAnswer({ source: q.source, approved: q.approved, questionText: q.text, answer: q.expected, points: q.points, level: current.level, examType: current.examType, maqta: exercise.maqta, concept: q.concept })
      .catch(() => setNotice({ tone: 'error', text: 'اعتُمدت الإجابة لكن تعذر حفظها في الذاكرة المحلية.' }));
  };
  const approveQuestionAnswer = (exerciseId: string, questionId: string) => {
    const exercise = exam?.memo.exercises.find(ex => ex.id === exerciseId);
    const question = exercise?.questions.find(q => q.id === questionId);
    if (!exam || !exercise || !question) return;
    mutateMemo(draft => {
      const q = draft.exercises.find(ex => ex.id === exerciseId)?.questions.find(item => item.id === questionId);
      if (!q) return;
      q.approved = true;
      q.answerState = 'approved';
      q.source = 'teacher';
      q.needsReview = false;
    });
    saveApproved(exam, exercise, { ...question, approved: true, source: 'teacher' });
    showToast('تم اعتماد الإجابة النموذجية للسؤال');
  };

  const approveAllAnswersAndMemo = () => {
    if (!exam) return;
    if (hasUnreviewedIntegrationSuggestions(exam.memo)) {
      setNotice({ tone: 'warn', text: 'راجع واعتمد كل مؤشر مقترح في جدول الوضعية قبل اعتماد المذكرة.' });
      return;
    }
    updateActive(current => {
      if (hasUnreviewedIntegrationSuggestions(current.memo)) return current;
      const next = snapshotExam(current, 'اعتماد مذكرة التصحيح');
      next.memo.exercises.forEach(ex => {
        ex.questions.forEach(q => {
          if (q.expected.trim()) {
            q.approved = true;
            q.answerState = 'approved';
            q.source = 'teacher';
            q.needsReview = false;
          }
        });
      });
      next.memoApproved = true;
      return next;
    });
    exam.memo.exercises.forEach(ex => ex.questions.forEach(q => {
      if (q.expected.trim()) saveApproved(exam, ex, { ...q, approved: true, source: 'teacher' });
    }));
    showToast('تم اعتماد الإجابات ومذكرة التصحيح الرسمية');
    setNotice({ tone: 'ok', text: 'اعتُمدت مذكرة التصحيح الرسمية وأصبحت جاهزة للتصحيح أو الطباعة.' });
  };

  const handleSuggestIntegration = async () => {
    if (!exam || suggestingIntegration) return;
    if (!exam.integrationSituation.trim()) {
      setNotice({ tone: 'warn', text: 'أدخل نص الوضعية وسندها وتعليماتها أولاً في معلومات التقويم.' });
      return;
    }
    if (exam.memo.integration.criteria.some(c => c.indicators.some(i => i.text.trim())) &&
        !window.confirm('سيستبدل الاقتراح نصوص المؤشرات الحالية فقط، مع الحفاظ على نقاطها. هل تريد المتابعة؟')) return;
    const snapshot = clone(exam.memo.integration.criteria);
    const examId = exam.id;
    const situationText = exam.integrationSituation;
    const level = exam.level;
    setSuggestingIntegration(true);
    setNotice(null);
    try {
      const proposal = await generateIntegrationSolution({ situationText, level: levelLabelOf(level), subject: 'علوم الطبيعة والحياة', criteria: snapshot });
      const latest = liveWorkspace.current;
      const canApply = (current: AssessmentExam) => current.id === examId && current.status !== 'مغلق / مؤرشف' && hasSituationSection(current.memo)
        && current.integrationSituation === situationText && current.level === level
        && mergeIntegrationSolution(current.memo.integration.criteria, snapshot, proposal);
      if (latest.view !== 'workspace' || latest.activeExamId !== examId || !latest.exam || !canApply(latest.exam)) {
        setNotice({ tone: 'warn', text: 'لم يُطبّق الاقتراح لأن التقويم أو الوضعية أو المؤشرات تغيرت أثناء الانتظار. أعد المحاولة.' });
        return;
      }
      setLibrary(current => {
        const target = current.exams.find(item => item.id === examId);
        const merged = target && canApply(target);
        if (!target || !merged || liveWorkspace.current.activeExamId !== examId || liveWorkspace.current.view !== 'workspace') return current;
        const next = { ...target, memoApproved: false, memo: { ...target.memo, integration: { ...target.memo.integration, criteria: merged } }, updatedAt: nowIso() };
        return upsertExam(current, { ...next, status: deriveAssessmentLifecycleStatus(next) });
      });
      setNotice({ tone: 'ok', text: 'أُدرجت المؤشرات المتاحة دون تغيير النقاط؛ لم تُستبدل الخانات التي تعذر اقتراحها. راجع كل اقتراح واعتمده قبل اعتماد المذكرة.' });
    } catch (error) {
      setNotice({ tone: 'error', text: error instanceof Error ? error.message : 'تعذر اقتراح حل الوضعية.' });
    } finally {
      setSuggestingIntegration(false);
    }
  };

  /* ───────────────────── اقتراح وإدارة التمارين ───────────────────── */

  const handleProposeExercise = async () => {
    if (!exam || busy) return;
    setBusy('propose');
    setNotice(null);
    try {
      const outcome = await proposeNextExercise(exam, curriculumLessons, currentLesson, questionStore);
      if (!outcome.proposal) {
        setNotice({ tone: 'warn', text: outcome.error || EMPTY_ASSESSMENT });
        return;
      }
      setProposal(outcome.proposal);
    } catch {
      setNotice({ tone: 'warn', text: EMPTY_ASSESSMENT });
    } finally {
      setBusy(null);
    }
  };

  const applyExerciseProposal = async () => {
    if (!exam || !proposal || busy) return;
    setBusy('propose');
    try {
      await questionStore.save(proposal.bankRecord);
    } catch (error) {
      setNotice({ tone: 'warn', text: error instanceof Error ? error.message : EMPTY_ASSESSMENT });
      setBusy(null);
      return;
    }
    updateActive(current => addExamExercise(snapshotExam(current, 'قبل إضافة تمرين مقترح'), proposal));
    setProposal(null);
    setNotice({ tone: 'ok', text: 'أُضيف التمرين المقترح وأُعيدت موازنة النقاط. راجع الأسئلة والإجابات قبل الاعتماد.' });
    setBusy(null);
  };

  /* ───────────────────── جدول العلامات السريع والتنقل بلوحة المفاتيح ───────────────────── */

  const handleGridKeyDown = (e: React.KeyboardEvent<HTMLInputElement>, rowIdx: number, colKey: string) => {
    if (e.key !== 'Enter' && e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const nextRow = e.key === 'ArrowUp' ? rowIdx - 1 : rowIdx + 1;
    const selector = `input[data-grade-cell="${nextRow}:${colKey}"]`;
    const target = document.querySelector<HTMLInputElement>(selector);
    if (target) {
      target.focus();
      target.select();
    }
  };

  const handleAddBulkRoster = () => {
    const names = bulkNames
      .split(/\r?\n/)
      .map(line => line.trim())
      .filter(Boolean);
    if (!names.length) return;
    updateActive(current => ({
      ...current,
      results: [...current.results, ...names.map(name => makeStudentResult(name))],
    }));
    setBulkNames('');
    setShowBulkRoster(false);
    showToast(`أُضيف ${names.length} تلميذاً إلى جدول الرصد`);
  };

  /* ───────────────────── المعالجة وإعادة التقويم (تقويم الدعم) ───────────────────── */

  const handleGenerateRemediationItem = (node: LearningDifficultyNode, kind: RemediationArtifact['kind']) => {
    if (!exam) return;
    const draft = buildActionableRemediationArtifact(exam, node, kind);
    updateActive(current => ({
      ...current,
      remediationActivities: [draft, ...(current.remediationActivities || [])],
    }));
    setStage('remediation');
    showToast(`أُنشئت مسودة «${kind}» للمراجعة والاعتماد`);
  };

  const handleCreateFollowUpRemediationExam = (node?: LearningDifficultyNode) => {
    if (!exam) return;
    const targetNode: LearningDifficultyNode = node || difficultiesMap[0] || {
      id: 'default-node',
      concept: exam.memo.exercises[0]?.knowledge || 'المفهوم العلمي المستهدف',
      questionLabels: [],
      questionIds: [],
      masteryRate: stats?.hasData ? stats.average20 * 5 : 45,
      classification: 'يحتاج إلى معالجة',
      dominantErrorKind: 'معرفي',
      strugglingStudentNames: [],
      strugglingCount: 0,
    };

    const followUp = createRemediationFollowUpExam(exam, targetNode, curriculumLessons, config);
    commitExam(
      followUp,
      `أُنشئ «${followUp.title}» مرتبطاً بالتقويم الأصلي ومع نقل قائمة تلاميذ القسم لتسهيل مقارنة التطور!`,
      'ok',
    );
    setStage('exam');
    setView('workspace');
  };

  const syncAnalysisToMasterMemo = () => {
    if (!exam || !stats) return;
    updateActive(current => applyAnalysisToMemo(current, stats, errors, plan));
    showToast('نُقل التحليل وخطة المعالجة إلى مذكرة التصحيح الرسمية');
    setNotice({ tone: 'ok', text: 'تم تحديث جدول النتائج والأخطاء المتكررة وخطة المعالجة في القالب الرسمي لمذكرة التصحيح.' });
  };

  /* ───────────────────── المساعد الحواري داخل التقويم ───────────────────── */

  const submitInlineAssistant = (customPrompt?: string) => {
    if (!exam) return;
    const q = (customPrompt ?? assistantInput).trim();
    if (!q) return;
    if (!customPrompt) setAssistantInput('');

    const response = answerAssessmentAssistantQuery(q, exam, library.exams);
    setAssistantLog(prev => [
      ...prev,
      { id: uid('msg'), role: 'teacher', text: q },
      { id: uid('msg'), role: 'assistant', text: response.reply, actions: response.actions },
    ]);
  };

  const executeAssistantAction = (action: AssessmentAssistantAction) => {
    if (!exam) return;
    switch (action.type) {
      case 'jump-stage':
        if (action.targetStage) setStage(action.targetStage);
        break;
      case 'enrich-answers':
        setStage('answers');
        void handleSmartAnswerSearch(false);
        break;
      case 'rebalance-points':
        updateActive(current => rebalanceExamPoints(snapshotExam(current, 'قبل موازنة النقاط')));
        showToast('تمت إعادة موازنة النقاط على 20');
        break;
      case 'add-exercise':
        updateActive(current => addExamExercise(current, {
          label: `التمرين ${partOneExercises(current).length + 1}`,
          source: 'teacher',
          questions: [{ text: '', expected: '', points: '' }],
        }));
        setStage('exam');
        break;
      case 'create-support-activity': {
        const node = difficultiesMap.find(n => n.concept === action.concept) || difficultiesMap[0];
        if (node) handleGenerateRemediationItem(node, 'نشاط دعم');
        break;
      }
      case 'create-remedial-exercise': {
        const node = difficultiesMap.find(n => n.concept === action.concept) || difficultiesMap[0];
        if (node) handleGenerateRemediationItem(node, 'تمرين علاجي');
        break;
      }
      case 'create-followup-exam': {
        const node = difficultiesMap.find(n => n.concept === action.concept) || difficultiesMap[0];
        handleCreateFollowUpRemediationExam(node);
        break;
      }
    }
  };

  /* ───────────────────── التصدير والطباعة ───────────────────── */

  const handlePrintMemo = () => {
    if (!exam) return;
    if (!sheetRef.current) {
      setStage('memo');
      setTimeout(() => {
        if (sheetRef.current) printCorrectionMemo(sheetRef.current, exam.memo.title);
      }, 120);
      return;
    }
    printCorrectionMemo(sheetRef.current, exam.memo.title);
  };

  const handleExportPdf = async () => {
    if (!exam) return;
    if (!sheetRef.current) {
      setStage('memo');
      setNotice({ tone: 'warn', text: 'فُتح القالب الرسمي لمذكرة التصحيح — اضغط تصدير PDF الآن.' });
      return;
    }
    setBusy('export');
    try {
      await exportCorrectionMemoToPdf(sheetRef.current, exam.memo.title);
      showToast('تم تصدير مذكرة التصحيح بصيغة PDF');
    } finally {
      setBusy(null);
    }
  };

  const handleExportWord = async () => {
    if (!exam) return;
    setBusy('word');
    try {
      await exportCorrectionMemoDataToDocx(exam.memo, { allowFallback: true });
      showToast('تم تصدير مذكرة التصحيح بصيغة Word');
    } catch {
      setNotice({ tone: 'error', text: 'تعذر تصدير ملف Word.' });
    } finally {
      setBusy(null);
    }
  };

  const handlePrintExamPaper = () => {
    if (!exam) return;
    setShowPaperPreview(true);
    setTimeout(() => {
      if (examPaperWrapRef.current) {
        printCorrectionMemo(examPaperWrapRef.current, exam.title);
      }
    }, 120);
  };

  /* ═══════════════════════════════════════════════════════════════════════════
   * 1) الصفحة الرئيسية للتقويم (قائمة التقويمات الأخيرة + زر + إنشاء تقويم)
   * ═══════════════════════════════════════════════════════════════════════════ */
  if (view === 'home' || !exam) {
    const pagedExams = filteredExams.slice(0, visibleCardsCount);

    return (
      <main dir="rtl" className="min-h-screen bg-[#f4f7f5] px-3 py-5 text-slate-900 sm:px-6">
        <div className="mx-auto max-w-6xl space-y-5">
          {/* رأس القسم المتناسق مع الهوية البصرية للمنصة */}
          <section className="rounded-3xl bg-gradient-to-l from-[#111f2e] via-[#15273c] to-[#1f6fc9] p-5 text-white shadow-lg sm:p-7">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1.5">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-0.5 text-[10.5px] font-extrabold text-emerald-100">
                  <ClipboardCheck className="h-3.5 w-3.5" /> نظام التقويم والمصحح التربوي الذكي
                </span>
                <h1 className="text-xl font-black tracking-tight sm:text-2xl">
                  إعداد الفروض والاختبارات، التصحيح الذكي، التحليل، والمعالجة
                </h1>
                <p className="max-w-2xl text-[12px] text-emerald-100/85">
                  دورة تربوية متكاملة: إعداد ← تقويم ← تصحيح ← تحليل ← خريطة التعثرات ← معالجة ← إعادة تقويم ومتابعة التطور.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => openCreateDialog('build')}
                  className="inline-flex items-center gap-2 rounded-2xl bg-white px-4 py-2.5 text-[12.5px] font-black text-[#111f2e] shadow-md transition hover:bg-emerald-50"
                >
                  <Plus className="h-4 w-4 stroke-[2.6]" /> إنشاء تقويم
                </button>
                <button
                  type="button"
                  onClick={() => openCreateDialog('import')}
                  className="inline-flex items-center gap-1.5 rounded-2xl border border-white/25 bg-white/10 px-3.5 py-2.5 text-[12px] font-extrabold text-white transition hover:bg-white/20"
                >
                  <FileUp className="h-4 w-4" /> رفع فرض جاهز
                </button>
                {onOpenLocalAssessment && (
                  <button
                    type="button"
                    onClick={onOpenLocalAssessment}
                    className="inline-flex items-center gap-1.5 rounded-2xl border border-white/15 bg-transparent px-3 py-2.5 text-[11.5px] font-bold text-emerald-100 hover:bg-white/10"
                    title="فتح بنك أسئلة المذكرات السريع"
                  >
                    <BookOpen className="h-3.5 w-3.5" /> بنك أسئلة المذكرات
                  </button>
                )}
              </div>
            </div>
          </section>

          {notice && (
            <div className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-2.5 text-[12px] font-bold ${
              notice.tone === 'error'
                ? 'border-red-200 bg-red-50 text-red-900'
                : notice.tone === 'warn'
                  ? 'border-amber-200 bg-amber-50 text-amber-900'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-900'
            }`}>
              <span>{notice.text}</span>
              <button type="button" onClick={() => setNotice(null)} className="text-slate-400 hover:text-slate-700">
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {/* شريط البحث والفلترة الهادئ */}
          <section className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <h2 className="text-[15px] font-black text-slate-900">التقويمات الأخيرة</h2>
              <span className="rounded-full bg-slate-200/80 px-2.5 py-0.5 text-[11px] font-black text-slate-700 tabular-nums">
                {filteredExams.length}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute right-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
                <input
                  value={query}
                  onChange={e => setQuery(e.target.value)}
                  placeholder="ابحث باسم التقويم أو القسم…"
                  className="w-56 rounded-xl border border-slate-200 bg-white py-1.5 pr-8 pl-3 text-[12px] font-bold text-slate-800 focus:border-emerald-600 focus:outline-none"
                />
              </div>
              <select
                value={levelFilter}
                onChange={e => setLevelFilter(e.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[12px] font-bold text-slate-700 focus:border-emerald-600 focus:outline-none"
              >
                <option value="all">كل المستويات</option>
                {ASSESSMENT_LEVELS.map(lvl => (
                  <option key={lvl.code} value={lvl.code}>{lvl.label}</option>
                ))}
              </select>
            </div>
          </section>

          {/* بطاقات التقويمات الأخيرة */}
          {!ready ? (
            <div className="flex items-center justify-center rounded-3xl border border-slate-200 bg-white py-14 text-slate-500">
              <Loader2 className="ml-2 h-5 w-5 animate-spin text-emerald-700" /> جاري تحميل التقويمات المحفوظة…
            </div>
          ) : pagedExams.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
              <ClipboardList className="mx-auto h-11 w-11 text-emerald-700/40" />
              <h3 className="mt-3 text-[15px] font-black text-slate-800">لا توجد تقويمات مطابقة بعد</h3>
              <p className="mx-auto mt-1 max-w-md text-[12px] text-slate-500">
                ابدأ بإنشاء فرض مرن (نموذج A، B، C، D أو حر) أو اختبار فصلي، أو ارفع فرضاً جاهزاً بصيغة PDF أو Word أو صور.
              </p>
              <button
                type="button"
                onClick={() => openCreateDialog('build')}
                className="mt-4 inline-flex items-center gap-1.5 rounded-2xl bg-[#1f6fc9] px-5 py-2.5 text-[12.5px] font-black text-white shadow-sm hover:bg-[#1a5aa8]"
              >
                <Plus className="h-4 w-4" /> إنشاء أول تقويم
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
              {pagedExams.map(item => {
                const itemStats = computeExamStats(item);
                const lifecycle = item.status === 'مغلق / مؤرشف' ? 'مغلق / مؤرشف' : deriveAssessmentLifecycleStatus(item);
                return (
                  <article
                    key={item.id}
                    onClick={() => openAssessmentWorkspace(item.id, 'exam')}
                    className="group cursor-pointer rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs transition hover:-translate-y-0.5 hover:border-emerald-500/60 hover:shadow-md"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className={`rounded-lg px-2 py-0.5 text-[10px] font-black ${
                          item.isRemediationExam
                            ? 'bg-purple-100 text-purple-900'
                            : item.examType === 'فرض'
                              ? 'bg-emerald-50 text-emerald-900'
                              : 'bg-indigo-50 text-indigo-900'
                        }`}>
                          {item.isRemediationExam ? 'تقويم دعم' : item.examType}
                        </span>
                        <span className="text-[10.5px] font-bold text-slate-500">
                          {levelLabelOf(item.level)}{item.className ? ` · ${item.className}` : ''}
                        </span>
                      </div>
                      <StatusBadge status={lifecycle} />
                    </div>

                    <h3 className="mt-2.5 line-clamp-2 text-[14px] font-black leading-snug text-slate-900 group-hover:text-[#1f6fc9]">
                      {item.title}
                    </h3>

                    <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl bg-slate-50/90 px-3 py-2 text-center">
                      <div>
                        <p className="text-[9.5px] font-bold text-slate-400">التاريخ</p>
                        <p className="mt-0.5 text-[11px] font-extrabold text-slate-700 tabular-nums">
                          {formatDate(item.examDate || item.updatedAt)}
                        </p>
                      </div>
                      <div className="border-x border-slate-200/70">
                        <p className="text-[9.5px] font-bold text-slate-400">عدد التلاميذ</p>
                        <p className="mt-0.5 text-[11.5px] font-black text-slate-800 tabular-nums">
                          {itemStats.enrolled}
                        </p>
                      </div>
                      <div>
                        <p className="text-[9.5px] font-bold text-slate-400">المعدل</p>
                        <p className={`mt-0.5 text-[11.5px] font-black tabular-nums ${
                          !itemStats.hasData
                            ? 'text-slate-400'
                            : itemStats.average20 >= 10
                              ? 'text-emerald-700'
                              : 'text-amber-700'
                        }`}>
                          {itemStats.hasData ? `${itemStats.average20}/20` : '—'}
                        </p>
                      </div>
                    </div>

                    <div
                      className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5 text-[11px]"
                      onClick={e => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => openAssessmentWorkspace(item.id, itemStats.hasData ? 'analytics' : 'exam')}
                        className="font-black text-[#1f6fc9] hover:underline"
                      >
                        فتح مساحة التقويم ←
                      </button>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            const copy = duplicateAssessmentExam(item, 'نسخة');
                            commitExam(copy, 'أُنشئت نسخة مستقلة من التقويم.', 'ok');
                          }}
                          title="نسخ التقويم"
                          className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (!window.confirm(`حذف «${item.title}» نهائياً؟`)) return;
                            setLibrary(curr => removeExam(curr, item.id));
                            showToast('حُذف التقويم');
                          }}
                          title="حذف التقويم"
                          className="rounded-lg p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {filteredExams.length > visibleCardsCount && (
            <div className="text-center">
              <button
                type="button"
                onClick={() => setVisibleCardsCount(c => c + 12)}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-[12px] font-black text-slate-700 hover:bg-slate-50"
              >
                عرض المزيد ({filteredExams.length - visibleCardsCount} متبقية)
              </button>
            </div>
          )}
        </div>

        {/* نافذة إنشاء تقويم مرن أو استيراد فرض جاهز */}
        {showCreateModal && (
          <div
            className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-3"
            onClick={() => setShowCreateModal(false)}
            role="dialog"
            aria-modal="true"
          >
            <div
              className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-3xl bg-white p-5 shadow-2xl sm:p-6"
              onClick={e => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-[16px] font-black text-slate-900">إنشاء تقويم جديد</h2>
                  <p className="mt-0.5 text-[11.5px] text-slate-500">
                    اختر بناء الفرض/الاختبار بمرونة كاملة أو ارفع فرضك الجاهز (PDF، Word، صورة أو عدة صور).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* تبديل وضع الإنشاء / الاستيراد */}
              <div className="mt-4 grid grid-cols-2 gap-2 rounded-2xl bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => setCreateMode('build')}
                  className={`rounded-xl py-2 text-[12px] font-black transition ${
                    createMode === 'build' ? 'bg-white text-[#1f6fc9] shadow-xs' : 'text-slate-600'
                  }`}
                >
                  منشئ الفرض والاختبار المرن
                </button>
                <button
                  type="button"
                  onClick={() => setCreateMode('import')}
                  className={`rounded-xl py-2 text-[12px] font-black transition ${
                    createMode === 'import' ? 'bg-white text-[#1f6fc9] shadow-xs' : 'text-slate-600'
                  }`}
                >
                  رفع فرض جاهز (PDF / Word / صور)
                </button>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
                <Field label="نوع التقويم">
                  <select
                    value={form.examType}
                    onChange={e => setForm(prev => ({
                      ...prev,
                      examType: e.target.value as 'فرض' | 'اختبار',
                      duration: e.target.value === 'اختبار' ? 'ساعة ونصف' : 'ساعة واحدة',
                    }))}
                    className={inputClass}
                  >
                    <option value="فرض">فرض محروس (بنية مرنة)</option>
                    <option value="اختبار">اختبار فصلي</option>
                  </select>
                </Field>
                <Field label="المستوى الدراسي">
                  <select
                    value={form.level}
                    onChange={e => setForm(prev => ({ ...prev, level: e.target.value as AssessmentLevelCode }))}
                    className={inputClass}
                  >
                    {ASSESSMENT_LEVELS.map(lvl => (
                      <option key={lvl.code} value={lvl.code}>{lvl.label}</option>
                    ))}
                  </select>
                </Field>
                <Field label="الفصل">
                  <select
                    value={form.term}
                    onChange={e => setForm(prev => ({ ...prev, term: e.target.value }))}
                    className={inputClass}
                  >
                    {['الفصل الأول', 'الفصل الثاني', 'الفصل الثالث'].map(t => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                </Field>
                <Field label="القسم">
                  <input
                    value={form.className}
                    onChange={e => setForm(prev => ({ ...prev, className: e.target.value }))}
                    placeholder="مثال: 2م1"
                    className={inputClass}
                  />
                </Field>
                <Field label="التاريخ">
                  <input
                    type="date"
                    value={form.examDate}
                    onChange={e => setForm(prev => ({ ...prev, examDate: e.target.value }))}
                    className={inputClass}
                  />
                </Field>
                <Field label="المدة">
                  <input
                    value={form.duration}
                    onChange={e => setForm(prev => ({ ...prev, duration: e.target.value }))}
                    placeholder="ساعة واحدة"
                    className={inputClass}
                  />
                </Field>
              </div>

              <div className="mt-3">
                <Field label="عنوان التقويم (اختياري — يُولّد تلقائياً عند تركه فارغاً)">
                  <input
                    value={form.title}
                    onChange={e => setForm(prev => ({ ...prev, title: e.target.value }))}
                    placeholder="مثال: الفرض الأول للفصل الأول في علوم الطبيعة والحياة"
                    className={inputClass}
                  />
                </Field>
              </div>

              {createMode === 'build' && form.examType === 'فرض' && (
                <div className="mt-4 space-y-2">
                  <p className="text-[11px] font-black text-slate-700">
                    اختر بنية الفرض (الوضعية اختيارية وعدد التمارين ديناميكي — لا يفرض النظام أي عنصر إضافي):
                  </p>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {EXAM_MODEL_PRESETS.map(preset => (
                      <button
                        key={preset.code}
                        type="button"
                        onClick={() => setForm(prev => ({ ...prev, examModel: preset.code }))}
                        className={`rounded-2xl border p-2.5 text-right transition ${
                          form.examModel === preset.code
                            ? 'border-[#1f6fc9] bg-emerald-50/60 ring-2 ring-emerald-600/20'
                            : 'border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-[12px] font-black text-slate-900">{preset.label}</span>
                          {form.examModel === preset.code && <CheckCircle2 className="h-4 w-4 text-[#1f6fc9]" />}
                        </div>
                        <p className="mt-0.5 text-[10.5px] text-slate-600">{preset.description}</p>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {createMode === 'import' && (
                <div className="mt-4 space-y-3 rounded-2xl border border-dashed border-emerald-400 bg-emerald-50/40 p-4">
                  <input
                    ref={multiFileRef}
                    type="file"
                    multiple
                    accept=".pdf,.docx,.txt,image/*"
                    className="hidden"
                    onChange={e => {
                      if (e.target.files?.length) void handleImportFiles(e.target.files, false);
                      e.target.value = '';
                    }}
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-[12px] font-black text-slate-900">
                        ارفع ملف PDF، Word (.docx)، صورة، أو عدة صور متتابعة لصفحات الفرض
                      </p>
                      <p className="text-[10.5px] text-slate-600">
                        يكتشف النظام الوضعية والتمارين والأسئلة والوثائق والنقاط، وينبهك بوضوح إن كانت الوثيقة غير واضحة دون اختراع محتوى.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={busy === 'import'}
                      onClick={() => multiFileRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#1f6fc9] px-4 py-2 text-[12px] font-black text-white hover:bg-[#1a5aa8] disabled:opacity-60"
                    >
                      {busy === 'import' ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileUp className="h-4 w-4" />}
                      اختيار ملف أو عدة صور
                    </button>
                  </div>

                  <div>
                    <label className="block text-[10.5px] font-extrabold text-slate-600">
                      أو الصق نص الفرض مباشرة لإعادة بناء الهيكل فوراً:
                    </label>
                    <textarea
                      rows={4}
                      value={pastedImportText}
                      onChange={e => setPastedImportText(e.target.value)}
                      placeholder="مثال:&#10;التمرين الأول:&#10;1) عرّف الهضم الآلي والكيميائي. (4 ن)&#10;التمرين الثاني: ..."
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white p-2.5 text-[11.5px] leading-relaxed focus:border-emerald-600 focus:outline-none"
                    />
                    {pastedImportText.trim() && (
                      <button
                        type="button"
                        disabled={busy === 'import'}
                        onClick={() => void handleImportFiles([], false)}
                        className="mt-2 inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-1.5 text-[11.5px] font-black text-white"
                      >
                        <Sparkles className="h-3.5 w-3.5" /> تحليل النص وبناء الفرض
                      </button>
                    )}
                  </div>

                  <button type="button" className="text-xs font-bold text-rose-700 underline" onClick={() => {
                    if (!window.confirm('مسح جميع إجابات الأستاذ المعتمدة المحفوظة على هذا الجهاز؟')) return;
                    void clearApprovedAnswers().then(() => showToast('مُسحت ذاكرة الإجابات المعتمدة')).catch(() => setNotice({ tone: 'error', text: 'تعذر مسح الذاكرة المحلية.' }));
                  }}>مسح ذاكرة الإجابات المعتمدة</button>
                  {importProgress && (
                    <p className="flex items-center gap-2 text-[11px] font-bold text-emerald-800">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" /> {importProgress}
                    </p>
                  )}
                </div>
              )}

              {createMode === 'build' && (
                <div className="mt-5 flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
                  <button
                    type="button"
                    onClick={() => setShowCreateModal(false)}
                    className="rounded-xl px-4 py-2 text-[12px] font-bold text-slate-600 hover:bg-slate-100"
                  >
                    إلغاء
                  </button>
                  <button
                    type="button"
                    onClick={handleCreateExam}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#1f6fc9] px-5 py-2 text-[12px] font-black text-white hover:bg-[#1a5aa8]"
                  >
                    <Check className="h-4 w-4" /> إنشاء وفتح مساحة التقويم
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </main>
    );
  }

  /* ═══════════════════════════════════════════════════════════════════════════
   * 2) الصفحة الذكية للتقويم المفتوح (المسار الموحّد المترابط + المساعد الحواري)
   * ═══════════════════════════════════════════════════════════════════════════ */
  const exercises = partOneExercises(exam);
  const showSituation = hasSituationSection(exam.memo);
  const refs = flattenRefs(exam).filter(r => r.max > 0 || r.kind === 'question');
  const lifecycleStatus = exam.status === 'مغلق / مؤرشف' ? 'مغلق / مؤرشف' : deriveAssessmentLifecycleStatus(exam);
  const totalPages = Math.max(1, Math.ceil(exam.results.length / STUDENTS_PER_PAGE));
  const safeStudentPage = Math.min(studentPage, totalPages);
  const pagedResults = exam.results.slice((safeStudentPage - 1) * STUDENTS_PER_PAGE, safeStudentPage * STUDENTS_PER_PAGE);

  return (
    <main dir="rtl" className="min-h-screen bg-[#f4f7f5] px-3 py-4 text-slate-900 sm:px-5">
      <div className="mx-auto max-w-7xl space-y-3.5">
        {/* الشريط العلوي لمساحة التقويم المفتوح */}
        <header className="rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => setView('home')}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11.5px] font-black text-slate-700 hover:bg-slate-100"
              >
                <ChevronLeft className="h-3.5 w-3.5 rotate-180" /> التقويمات الأخيرة
              </button>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-[15px] font-black text-slate-900">{exam.title}</h1>
                  <StatusBadge status={lifecycleStatus} />
                  {exam.isRemediationExam && (
                    <span className="rounded-full bg-purple-100 px-2 py-0.5 text-[10px] font-black text-purple-900">
                      تقويم دعم مرتبط
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-500">
                  علوم الطبيعة والحياة · {levelLabelOf(exam.level)}
                  {exam.className ? ` · القسم ${exam.className}` : ''}
                  {exam.examDate ? ` · التاريخ: ${exam.examDate}` : ''}
                  {savedAt ? ` · حُفظ تلقائياً ${savedAt}` : ''}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowInlineAssistant(v => !v)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-[11.5px] font-black transition ${
                  showInlineAssistant
                    ? 'border-[#1f6fc9] bg-[#1f6fc9] text-white'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-900 hover:bg-emerald-100'
                }`}
              >
                <Bot className="h-4 w-4" /> المساعد الحواري للتقويم
              </button>
              <button
                type="button"
                onClick={() => {
                  updateActive(curr => snapshotExam(curr, 'حفظ نسخة مرجعية'));
                  showToast('حُفظت نسخة في سجل النسخ');
                }}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-50"
                title="حفظ نسخة مرجعية قبل التعديل"
              >
                <Save className="h-3.5 w-3.5" /> حفظ نسخة
              </button>
              {exam.versions.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowHistory(v => !v)}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-50"
                >
                  <History className="h-3.5 w-3.5" /> النسخ ({exam.versions.length})
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  updateActive(curr => ({
                    ...curr,
                    status: curr.status === 'مغلق / مؤرشف' ? 'مسودة' : 'مغلق / مؤرشف',
                  }));
                }}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-2.5 py-1.5 text-[11px] font-bold text-slate-600 hover:bg-slate-50"
                title={exam.status === 'مغلق / مؤرشف' ? 'إعادة فتح التقويم للتعديل' : 'أرشفة التقويم'}
              >
                <Archive className="h-3.5 w-3.5" />
                {exam.status === 'مغلق / مؤرشف' ? 'إلغاء الأرشفة' : 'أرشفة'}
              </button>
            </div>
          </div>

          {/* شريط المراحل المترابطة (مسار العمل الذكي الموحّد) */}
          <nav aria-label="مراحل التقويم" className="mt-3 grid grid-cols-2 gap-1.5 border-t border-slate-100 pt-3 sm:grid-cols-3 lg:grid-cols-6">
            {WORKSPACE_STAGES.map(item => {
              const active = stage === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setStage(item.id)}
                  className={`flex items-center gap-2 rounded-xl border px-2.5 py-2 text-right transition ${
                    active
                      ? 'border-[#1f6fc9] bg-[#1f6fc9] text-white shadow-xs'
                      : 'border-slate-200/80 bg-slate-50/70 text-slate-700 hover:bg-white'
                  }`}
                >
                  <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10.5px] font-black ${
                    active ? 'bg-white text-[#1f6fc9]' : 'bg-slate-200 text-slate-700'
                  }`}>
                    {item.step}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[11.5px] font-black">{item.label}</span>
                    <span className={`block truncate text-[9.5px] ${active ? 'text-emerald-100' : 'text-slate-400'}`}>
                      {item.shortHint}
                    </span>
                  </span>
                </button>
              );
            })}
          </nav>
        </header>

        {/* سجل النسخ المرجعية عند فتحه */}
        {showHistory && exam.versions.length > 0 && (
          <section className="rounded-2xl border border-slate-200 bg-white p-3.5">
            <div className="flex items-center justify-between">
              <h3 className="text-[12.5px] font-black text-slate-800">سجل النسخ المحفوظة</h3>
              <button type="button" onClick={() => setShowHistory(false)} className="text-slate-400 hover:text-slate-700">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              {exam.versions.map(ver => (
                <div key={ver.id} className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px]">
                  <span className="font-bold text-slate-800">{ver.label}</span>
                  <span className="text-slate-400">({formatDate(ver.at)})</span>
                  <button
                    type="button"
                    onClick={() => {
                      updateActive(curr => restoreExamVersion(curr, ver.id));
                      showToast('تم استرجاع النسخة المحددة');
                    }}
                    className="font-black text-[#1f6fc9] hover:underline"
                  >
                    استرجاع
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* التنبيهات السياقية */}
        {notice && (
          <div className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-2.5 text-[12px] font-bold ${
            notice.tone === 'error'
              ? 'border-red-200 bg-red-50 text-red-900'
              : notice.tone === 'warn'
                ? 'border-amber-200 bg-amber-50 text-amber-900'
                : 'border-emerald-200 bg-emerald-50 text-emerald-900'
          }`}>
            <span>{notice.text}</span>
            <button type="button" onClick={() => setNotice(null)} className="text-slate-400 hover:text-slate-700">
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* المساعد الحواري المدمج داخل التقويم (المتطلب 23) */}
        {showInlineAssistant && (
          <section className="rounded-2xl border border-emerald-300 bg-white p-4 shadow-md">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-emerald-600 text-white">
                  <MessageSquare className="h-4 w-4" />
                </span>
                <div>
                  <h2 className="text-[13px] font-black text-slate-900">المساعد الحواري الذكي للتقويم</h2>
                  <p className="text-[10.5px] text-slate-500">يجيب فوراً انطلاقاً من بيانات هذا التقويم الفعلية ونتائج تلاميذك</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onOpenAssistant({
                    prompt: buildRemediationAssistantPrompt(exam, {
                      resource: difficultiesMap[0]?.concept || examMawrid(exam) || 'المورد المستهدف',
                      difficulty: difficultiesMap[0]?.dominantErrorKind || 'معرفي',
                      learners: difficultiesMap[0]?.strugglingStudentNames.join('، ') || '',
                      achievement: difficultiesMap[0]?.masteryRate,
                    }),
                    level: exam.level,
                    maqta: examMaqta(exam),
                    mawrid: examMawrid(exam),
                  })}
                  className="rounded-xl border border-slate-200 px-2.5 py-1 text-[10.5px] font-bold text-slate-600 hover:bg-slate-50"
                >
                  فتح المحادثة الموسّعة
                </button>
                <button type="button" onClick={() => setShowInlineAssistant(false)} className="text-slate-400 hover:text-slate-700">
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {QUICK_ASSISTANT_PROMPTS.map(promptText => (
                <button
                  key={promptText}
                  type="button"
                  onClick={() => submitInlineAssistant(promptText)}
                  className="rounded-full border border-emerald-200 bg-emerald-50/70 px-3 py-1 text-[11px] font-bold text-emerald-900 hover:bg-emerald-100"
                >
                  {promptText}
                </button>
              ))}
            </div>

            {assistantLog.length > 0 && (
              <div className="mt-3 max-h-64 space-y-2 overflow-y-auto rounded-xl bg-slate-50 p-3">
                {assistantLog.map(entry => (
                  <div
                    key={entry.id}
                    className={`rounded-xl p-2.5 text-[12px] leading-relaxed ${
                      entry.role === 'teacher'
                        ? 'mr-auto max-w-[85%] bg-[#1f6fc9] font-bold text-white'
                        : 'ml-auto max-w-[95%] border border-slate-200 bg-white text-slate-800'
                    }`}
                  >
                    <p className="whitespace-pre-line">{entry.text}</p>
                    {entry.actions && entry.actions.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {entry.actions.map((act, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => executeAssistantAction(act)}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[10.5px] font-black text-white hover:bg-emerald-700"
                          >
                            <Sparkles className="h-3 w-3" /> {act.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            <div className="mt-2.5 flex items-center gap-2">
              <input
                value={assistantInput}
                onChange={e => setAssistantInput(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') submitInlineAssistant(); }}
                placeholder="اسأل عن نتائج الفرض، السؤال الأصعب، التعثرات، أو اطلب إنشاء نشاط معالجة…"
                className={inputClass}
              />
              <button
                type="button"
                onClick={() => submitInlineAssistant()}
                className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-[#1f6fc9] px-3.5 py-2 text-[12px] font-black text-white hover:bg-[#1a5aa8]"
              >
                <Send className="h-3.5 w-3.5" /> إرسال
              </button>
            </div>
          </section>
        )}

        {/* ───────────────────── المرحلة 1: معلومات التقويم والفرض المرن ───────────────────── */}
        {stage === 'exam' && (
          <section className="space-y-4">
            {/* بطاقة معلومات التقويم وبنية الفرض المرنة */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <h2 className="text-[14px] font-black text-slate-900">1. معلومات التقويم وبنية الورقة المرنة</h2>
                  <p className="text-[11px] text-slate-500">
                    الوضعية اختيارية وعدد التمارين ديناميكي — لا يضيف النظام أي عنصر غير موجود في فرضك.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={workspaceImportRef}
                    type="file"
                    multiple
                    accept=".pdf,.docx,.txt,image/*"
                    className="hidden"
                    onChange={e => {
                      if (e.target.files?.length) void handleImportFiles(e.target.files, true);
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    disabled={busy === 'import'}
                    onClick={() => workspaceImportRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[11.5px] font-black text-emerald-900 hover:bg-emerald-100"
                  >
                    {busy === 'import' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileUp className="h-3.5 w-3.5" />}
                    استيراد ملف PDF / Word / صور
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowPaperPreview(v => !v)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-[11.5px] font-bold text-slate-700 hover:bg-slate-50"
                  >
                    <FileText className="h-3.5 w-3.5" /> {showPaperPreview ? 'إخفاء معاينة الفرض' : 'معاينة قالب الفرض للطباعة'}
                  </button>
                  <button
                    type="button"
                    onClick={handlePrintExamPaper}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-[11.5px] font-bold text-slate-700 hover:bg-slate-50"
                  >
                    <Printer className="h-3.5 w-3.5" /> طباعة الفرض
                  </button>
                </div>
              </div>

              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
                <div className="sm:col-span-2">
                  <Field label="عنوان التقويم">
                    <input
                      value={exam.title}
                      onChange={e => updateActive(curr => ({ ...curr, title: e.target.value }))}
                      className={inputClass}
                    />
                  </Field>
                </div>
                <Field label="النوع">
                  <select
                    value={exam.examType}
                    onChange={e => updateActive(curr => setExamType(curr, e.target.value as 'فرض' | 'اختبار'))}
                    className={inputClass}
                  >
                    <option value="فرض">فرض</option>
                    <option value="اختبار">اختبار</option>
                  </select>
                </Field>
                <Field label="المستوى">
                  <select
                    value={exam.level}
                    onChange={e => updateActive(curr => {
                      const lvl = e.target.value as AssessmentLevelCode;
                      const next = clone(curr);
                      next.level = lvl;
                      next.memo.level = levelLabelOf(lvl);
                      return next;
                    })}
                    className={inputClass}
                  >
                    {ASSESSMENT_LEVELS.map(lvl => (
                      <option key={lvl.code} value={lvl.code}>{lvl.label}</option>
                    ))}
                  </select>
                </Field>
                <Field label="القسم">
                  <input
                    value={exam.className}
                    onChange={e => updateActive(curr => ({ ...curr, className: e.target.value }))}
                    placeholder="2م1"
                    className={inputClass}
                  />
                </Field>
                <Field label="التاريخ">
                  <input
                    type="date"
                    value={exam.examDate || exam.memo.examDate || ''}
                    onChange={e => updateActive(curr => ({
                      ...curr,
                      examDate: e.target.value,
                      memo: { ...curr.memo, examDate: e.target.value },
                    }))}
                    className={inputClass}
                  />
                </Field>
              </div>

              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                <Field label="المدة">
                  <input
                    value={exam.duration || exam.memo.duration}
                    onChange={e => updateActive(curr => ({
                      ...curr,
                      duration: e.target.value,
                      memo: { ...curr.memo, duration: e.target.value },
                    }))}
                    placeholder="ساعة واحدة"
                    className={inputClass}
                  />
                </Field>
                <Field label="المقطع التعلمي">
                  <input
                    value={examMaqta(exam)}
                    onChange={e => updateActive(curr => setExamMaqta(curr, e.target.value))}
                    placeholder="يُعبأ تلقائياً أو يدوياً…"
                    className={inputClass}
                  />
                </Field>
                <Field label="المادة">
                  <input value="علوم الطبيعة والحياة" readOnly className={`${inputClass} bg-slate-50 text-slate-500`} />
                </Field>
              </div>

              {/* شريط النماذج المرنة A / B / C / D والوضعية الاختيارية */}
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-slate-50 p-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="ml-1 text-[11px] font-black text-slate-700">قوالب البنية السريعة:</span>
                  {EXAM_MODEL_PRESETS.filter(p => p.code !== 'custom').map(preset => (
                    <button
                      key={preset.code}
                      type="button"
                      onClick={() => updateActive(curr => applyFlexibleExamModel(snapshotExam(curr, `قبل تطبيق ${preset.label}`), preset.code))}
                      className={`rounded-xl border px-2.5 py-1 text-[11px] font-black transition ${
                        exam.examModel === preset.code
                          ? 'border-[#1f6fc9] bg-[#1f6fc9] text-white'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-emerald-500'
                      }`}
                      title={preset.description}
                    >
                      {preset.label}
                    </button>
                  ))}
                  <label className="mr-2 inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700">
                    <input
                      type="checkbox"
                      checked={showSituation}
                      onChange={e => updateActive(curr => toggleExamSituation(curr, e.target.checked, curr.memo.situationFirst))}
                      className="rounded text-emerald-600"
                    />
                    تضمين وضعية (اختيارية)
                  </label>
                  {showSituation && (
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700">
                      <input
                        type="checkbox"
                        checked={Boolean(exam.memo.situationFirst)}
                        onChange={e => mutateMemo(draft => { draft.situationFirst = e.target.checked; })}
                        className="rounded text-emerald-600"
                      />
                      الوضعية في بداية الورقة (نموذج C/D)
                    </label>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => updateActive(curr => rebalanceExamPoints(snapshotExam(curr, 'قبل موازنة النقاط')))}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-black text-slate-700 hover:bg-slate-100"
                  >
                    <RefreshCw className="h-3.5 w-3.5" /> موازنة النقاط على 20
                  </button>
                  <button
                    type="button"
                    onClick={() => updateActive(curr => addExamExercise(curr, {
                      label: `التمرين ${partOneExercises(curr).length + 1}`,
                      source: 'teacher',
                      questions: [{ text: '', expected: '', points: '' }],
                    }))}
                    className="inline-flex items-center gap-1 rounded-xl bg-[#1f6fc9] px-3 py-1 text-[11px] font-black text-white hover:bg-[#1a5aa8]"
                  >
                    <Plus className="h-3.5 w-3.5" /> إضافة تمرين
                  </button>
                  <button
                    type="button"
                    disabled={busy === 'propose'}
                    onClick={() => void handleProposeExercise()}
                    className="inline-flex items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-black text-emerald-900 hover:bg-emerald-100"
                  >
                    {busy === 'propose' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                    اقتراح تمرين من المنصة
                  </button>
                </div>
              </div>
            </div>

            {/* مقترح تمرين من بنك المنصة المحلي ينتظر اعتماد الأستاذ */}
            {proposal && (
              <div className="rounded-2xl border-2 border-amber-300 bg-amber-50/70 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="rounded-full bg-amber-200 px-2.5 py-0.5 text-[10px] font-black text-amber-950">
                      اقتراح يحتاج إلى اعتماد الأستاذ
                    </span>
                    <h3 className="mt-1 text-[13px] font-black text-slate-900">{proposal.label} — {proposal.knowledge}</h3>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void applyExerciseProposal()}
                      className="inline-flex items-center gap-1 rounded-xl bg-[#1f6fc9] px-3 py-1.5 text-[11.5px] font-black text-white"
                    >
                      <Check className="h-3.5 w-3.5" /> اعتماد وإدراج في الفرض
                    </button>
                    <button
                      type="button"
                      onClick={() => setProposal(null)}
                      className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-[11.5px] font-bold text-slate-700"
                    >
                      تجاهل
                    </button>
                  </div>
                </div>
                <ol className="mt-2 list-decimal space-y-1 pr-5 text-[12px] text-slate-800">
                  {proposal.questions.map((q, i) => (
                    <li key={i}>{q.text}</li>
                  ))}
                </ol>
              </div>
            )}

            {/* الوضعية في بداية الورقة عند اختيار النموذج C أو D */}
            {showSituation && exam.memo.situationFirst && (
              <div className="rounded-2xl border border-emerald-200 bg-white p-4 shadow-xs">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-[13.5px] font-black text-slate-900">الوضعية (في بداية الورقة)</h3>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-bold text-slate-500">النقاط:</span>
                    <input
                      value={exam.memo.integration.declaredPoints}
                      onChange={e => mutateMemo(draft => { draft.integration.declaredPoints = e.target.value; })}
                      className="w-16 rounded-lg border border-slate-200 px-2 py-1 text-center text-[12px] font-black"
                    />
                    <button
                      type="button"
                      onClick={() => updateActive(curr => toggleExamSituation(curr, false))}
                      className="rounded-lg p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                      title="حذف الوضعية"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
                <textarea
                  rows={4}
                  value={exam.integrationSituation}
                  onChange={e => editSituation(e.target.value)}
                  placeholder="اكتب سياق الوضعية، السندات، والتعليمات…"
                  className="mt-2 w-full rounded-xl border border-slate-200 p-2.5 text-[12px] leading-relaxed focus:border-emerald-600 focus:outline-none"
                />
              </div>
            )}

            {/* التمارين والأسئلة الديناميكية (إضافة / حذف / تعديل حر) */}
            <div className="space-y-3">
              {exercises.map((exercise, exIndex) => {
                const exComp = exerciseTotal(exercise);
                return (
                  <div key={exercise.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          value={exercise.label}
                          onChange={e => mutateMemo(draft => {
                            const target = draft.exercises.find(item => item.id === exercise.id);
                            if (target) target.label = e.target.value;
                          })}
                          className="w-44 rounded-xl border border-slate-200 px-2.5 py-1 text-[13px] font-black text-slate-900"
                        />
                        <input
                          value={exercise.knowledge}
                          onChange={e => mutateMemo(draft => {
                            const target = draft.exercises.find(item => item.id === exercise.id);
                            if (target) target.knowledge = e.target.value;
                          })}
                          placeholder="المورد أو المفهوم المستهدف…"
                          className="w-60 rounded-xl border border-slate-200 px-2.5 py-1 text-[11.5px] text-slate-700"
                        />
                      </div>

                      <div className="flex items-center gap-1.5">
                        <span className="text-[11px] font-bold text-slate-500">نقاط التمرين:</span>
                        <input
                          value={exercise.declaredPoints}
                          onChange={e => mutateMemo(draft => {
                            const target = draft.exercises.find(item => item.id === exercise.id);
                            if (target) target.declaredPoints = e.target.value;
                          })}
                          className="w-16 rounded-lg border border-slate-200 px-2 py-1 text-center text-[12px] font-black"
                        />
                        <span className="text-[10.5px] text-slate-400">(محسوب: {formatPoints(exComp)} ن)</span>
                        <button
                          type="button"
                          disabled={exIndex === 0}
                          onClick={() => updateActive(curr => moveExamExercise(curr, exercise.id, -1))}
                          className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 disabled:opacity-30"
                          title="تحريك لأعلى"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={exIndex === exercises.length - 1}
                          onClick={() => updateActive(curr => moveExamExercise(curr, exercise.id, 1))}
                          className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 disabled:opacity-30"
                          title="تحريك لأسفل"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                        {exercises.length > 1 && (
                          <button
                            type="button"
                            onClick={() => updateActive(curr => removeExamExercise(curr, exercise.id))}
                            className="rounded-lg p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                            title="حذف التمرين"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* أسئلة التمرين */}
                    <div className="mt-3 space-y-2">
                      {exercise.questions.map((q, qIdx) => (
                        <div key={q.id} className="flex items-start gap-2 rounded-xl bg-slate-50/80 p-2">
                          <input
                            value={q.number}
                            onChange={e => mutateMemo(draft => {
                              const item = draft.exercises.find(ex => ex.id === exercise.id)?.questions.find(it => it.id === q.id);
                              if (item) item.number = e.target.value;
                            })}
                            aria-label={`رقم السؤال ${qIdx + 1}`}
                            className="w-10 shrink-0 rounded-lg border border-slate-200 bg-white py-1 text-center text-[11.5px] font-black"
                          />
                          <textarea
                            rows={2}
                            value={q.text}
                            onChange={e => mutateMemo(draft => {
                              const item = draft.exercises.find(ex => ex.id === exercise.id)?.questions.find(it => it.id === q.id);
                              if (item) editCorrectionQuestion(item, 'text', e.target.value);
                            })}
                            placeholder={`نص السؤال ${qIdx + 1}…`}
                            className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[12px] leading-relaxed focus:border-emerald-600 focus:outline-none"
                          />
                          <div className="flex shrink-0 items-center gap-1">
                            <input
                              value={q.points}
                              onChange={e => mutateMemo(draft => {
                                const item = draft.exercises.find(ex => ex.id === exercise.id)?.questions.find(it => it.id === q.id);
                                if (item) item.points = e.target.value;
                              })}
                              placeholder="نقطة"
                              className="w-14 rounded-lg border border-slate-200 bg-white py-1 text-center text-[11.5px] font-black"
                            />
                            <span className="text-[10.5px] font-bold text-slate-500">ن</span>
                            {exercise.questions.length > 1 && (
                              <button
                                type="button"
                                onClick={() => mutateMemo(draft => {
                                  const target = draft.exercises.find(ex => ex.id === exercise.id);
                                  if (target) target.questions = target.questions.filter(it => it.id !== q.id);
                                })}
                                className="rounded-lg p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                                title="حذف السؤال"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={() => mutateMemo(draft => {
                        const target = draft.exercises.find(ex => ex.id === exercise.id);
                        if (!target) return;
                        target.questions.push({
                          id: uid('q'),
                          number: String(target.questions.length + 1),
                          text: '',
                          points: '',
                          expected: '',
                          source: 'teacher',
                          needsReview: false,
                        });
                      })}
                      className="mt-2.5 inline-flex items-center gap-1 rounded-xl border border-dashed border-slate-300 px-3 py-1 text-[11px] font-bold text-slate-600 hover:border-emerald-500 hover:text-emerald-800"
                    >
                      <Plus className="h-3.5 w-3.5" /> إضافة سؤال
                    </button>
                  </div>
                );
              })}
            </div>

            {/* الوضعية في نهاية الورقة (عند تفعيلها وعدم وضعها أولاً) */}
            {showSituation && !exam.memo.situationFirst && (
              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-[13.5px] font-black text-slate-900">
                    {exam.examType === 'فرض' ? 'الوضعية (اختيارية)' : 'الجزء الثاني: الوضعية الإدماجية'}
                  </h3>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-bold text-slate-500">النقاط:</span>
                    <input
                      value={exam.memo.integration.declaredPoints}
                      onChange={e => mutateMemo(draft => { draft.integration.declaredPoints = e.target.value; })}
                      className="w-16 rounded-lg border border-slate-200 px-2 py-1 text-center text-[12px] font-black"
                    />
                    <button
                      type="button"
                      onClick={() => updateActive(curr => toggleExamSituation(curr, false))}
                      className="rounded-lg p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                      title="إخفاء/إزالة الوضعية"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
                <textarea
                  rows={4}
                  value={exam.integrationSituation}
                  onChange={e => editSituation(e.target.value)}
                  placeholder="اكتب نص الوضعية، السندات، والتعليمات…"
                  className="mt-2 w-full rounded-xl border border-slate-200 p-2.5 text-[12px] leading-relaxed focus:border-emerald-600 focus:outline-none"
                />
              </div>
            )}

            {/* السندات والوثائق والرسومات والجداول المرفقة */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <Field label="السندات، الوثائق، الجداول أو الرسومات التخطيطية المرفقة بالورقة (اختياري)">
                <textarea
                  rows={2}
                  value={exam.documents}
                  onChange={e => updateActive(curr => ({ ...curr, documents: e.target.value }))}
                  placeholder="مثال: الوثيقة 1: جدول نتائج تجريبية للهضم عند درجة 37°م…"
                  className="w-full rounded-xl border border-slate-200 p-2.5 text-[12px] leading-relaxed focus:border-emerald-600 focus:outline-none"
                />
              </Field>
            </div>

            {/* معاينة قالب الفرض القابل للطباعة */}
            {showPaperPreview && (
              <div className="rounded-2xl border border-slate-300 bg-slate-100 p-4">
                <div ref={examPaperWrapRef}>
                  <AssessmentExamPaper exam={exam} />
                </div>
              </div>
            )}

            <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white px-4 py-3">
              <span className="text-[12px] font-bold text-slate-600">
                المجموع المحسوب حالياً: <strong className="text-slate-900">{formatPoints(overallTotal(exam.memo))} / 20 ن</strong>
              </span>
              <button
                type="button"
                onClick={() => setStage('answers')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#1f6fc9] px-4 py-2 text-[12px] font-black text-white hover:bg-[#1a5aa8]"
              >
                المتابعة إلى الإجابة النموذجية وسلم التنقيط ←
              </button>
            </div>
          </section>
        )}

        {/* ───────────────────── المرحلة 2: الإجابة الذكية وسلم التنقيط والتحقق ───────────────────── */}
        {stage === 'answers' && readiness && (
          <section className="space-y-4">
            {/* شريط البحث الذكي في قاعدة المنصة والتحقق من العلامة */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-[14px] font-black text-slate-900">2. الإجابة النموذجية الذكية وسلّم التنقيط التفصيلي</h2>
                  <p className="text-[11px] text-slate-500">
                    الأولوية: المصادر الرسمية ← المحتوى التربوي المحفوظ ← التصحيحات السابقة ← اقتراح علمي يحتاج إلى اعتمادك.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={busy === 'answers'}
                    onClick={() => void handleSmartAnswerSearch(false)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#1f6fc9] px-4 py-2 text-[12px] font-black text-white shadow-xs hover:bg-[#1a5aa8] disabled:opacity-60"
                  >
                    {busy === 'answers' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                    البحث الذكي عن الإجابات في المنصة
                  </button>
                  <button
                    type="button"
                    onClick={approveAllAnswersAndMemo}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-[11.5px] font-black text-emerald-950 hover:bg-emerald-100"
                  >
                    <CheckCircle2 className="h-4 w-4" /> اعتماد جميع الإجابات المحررة
                  </button>
                </div>
              </div>

              {/* لوحة التحقق من العلامة قبل الاعتماد (المتطلب 11) */}
              <div className={`mt-3 rounded-2xl border p-3 ${
                readiness.isReadyToApprove
                  ? 'border-emerald-200 bg-emerald-50/70'
                  : 'border-amber-200 bg-amber-50/70'
              }`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {readiness.isReadyToApprove ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                    ) : (
                      <AlertTriangle className="h-4 w-4 text-amber-700" />
                    )}
                    <span className="text-[12px] font-black text-slate-900">
                      التحقق من العلامة والاعتماد: المجموع المحسوب {formatPoints(readiness.computedTotal)} / {formatPoints(readiness.targetTotal)} ن
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2 text-[10.5px] font-bold text-slate-700">
                    <span>التمارين: {formatPoints(readiness.part1Computed)} ن</span>
                    {showSituation && <span>الوضعية: {formatPoints(readiness.integrationComputed)} ن</span>}
                  </div>
                </div>

                {(readiness.issues.length > 0 || readiness.duplicatePointAlerts.length > 0) && (
                  <ul className="mt-2 space-y-1 pr-5 list-disc text-[11px] font-bold text-amber-900">
                    {readiness.issues.map((iss, idx) => (
                      <li key={idx} className={iss.severity === 'error' ? 'text-red-800' : 'text-amber-900'}>
                        {iss.message}
                      </li>
                    ))}
                    {readiness.duplicatePointAlerts.map((dup, idx) => (
                      <li key={`dup-${idx}`} className="text-red-800">{dup}</li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            {/* محرر الإجابة البسيط وسلّم التنقيط التفصيلي لكل سؤال (المتطلبات 8 و9 و10) */}
            {exercises.map(exercise => (
              <div key={exercise.id} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <h3 className="text-[13.5px] font-black text-slate-900">
                    {exercise.label} ({formatPoints(exerciseTotal(exercise))} / {exercise.declaredPoints || '—'} ن)
                  </h3>
                  <span className="text-[11px] font-bold text-slate-500">{exercise.knowledge || 'بدون مورد محدد'}</span>
                </div>

                <div className="space-y-3">
                  {exercise.questions.map(q => {
                    const stateKey: QuestionAnswerState = q.approved
                      ? 'approved'
                      : q.answerState || (q.expected.trim() ? 'found' : 'missing');
                    const rubricItems = q.rubric || [];

                    return (
                      <div key={q.id} className="rounded-2xl border border-slate-200 bg-slate-50/60 p-3.5">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="rounded-lg bg-slate-800 px-2 py-0.5 text-[11px] font-black text-white">
                                س {q.number}
                              </span>
                              <span className={`rounded-full border px-2.5 py-0.5 text-[10px] font-black ${ANSWER_STATE_STYLE[stateKey]}`}>
                                {ANSWER_STATE_LABEL[stateKey]}
                              </span>
                              {q.answerSourceLabel && (
                                <span className="text-[10px] font-bold text-slate-500">({q.answerSourceLabel})</span>
                              )}
                            </div>
                            <p className="text-[12.5px] font-extrabold text-slate-900">
                              {q.text.trim() || 'سؤال لم يُكتب نصه بعد…'}
                            </p>
                          </div>

                          <div className="flex items-center gap-2">
                            <span className="text-[11px] font-bold text-slate-500">نقطة السؤال:</span>
                            <input
                              value={q.points}
                              onChange={e => mutateMemo(draft => {
                                const target = draft.exercises.find(ex => ex.id === exercise.id)?.questions.find(it => it.id === q.id);
                                if (target) target.points = e.target.value;
                              })}
                              className="w-16 rounded-lg border border-slate-300 bg-white py-1 text-center text-[12px] font-black"
                            />
                            {!q.approved && q.expected.trim() && (
                              <button
                                type="button"
                                onClick={() => approveQuestionAnswer(exercise.id, q.id)}
                                className="inline-flex items-center gap-1 rounded-xl bg-[#1f6fc9] px-3 py-1 text-[11px] font-black text-white hover:bg-[#1a5aa8]"
                              >
                                <Check className="h-3.5 w-3.5" /> اعتماد الإجابة
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="mt-2.5 grid grid-cols-1 gap-3 lg:grid-cols-12">
                          {/* محرر الإجابة النموذجية والمفهوم والملاحظة */}
                          <div className="space-y-2 lg:col-span-7">
                            <label className="block text-[10.5px] font-extrabold text-slate-600">
                              الإجابة النموذجية (قابلة للتعديل أو إعادة الصياغة بحرية):
                            </label>
                            <textarea
                              rows={3}
                              value={q.expected}
                              onChange={e => mutateMemo(draft => {
                                const target = draft.exercises.find(ex => ex.id === exercise.id)?.questions.find(it => it.id === q.id);
                                if (target) editCorrectionQuestion(target, 'expected', e.target.value);
                              })}
                              placeholder="اكتب الإجابة النموذجية أو ابحث عنها ذكياً من زر الأعلى…"
                              className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-[12px] leading-relaxed focus:border-emerald-600 focus:outline-none"
                            />
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                              <input
                                value={q.concept || ''}
                                onChange={e => mutateMemo(draft => {
                                  const target = draft.exercises.find(ex => ex.id === exercise.id)?.questions.find(it => it.id === q.id);
                                  if (target) target.concept = e.target.value;
                                })}
                                placeholder="المفهوم العلمي (لخريطة التعثرات)…"
                                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] text-slate-700"
                              />
                              <input
                                value={q.teacherNote || ''}
                                onChange={e => mutateMemo(draft => {
                                  const target = draft.exercises.find(ex => ex.id === exercise.id)?.questions.find(it => it.id === q.id);
                                  if (target) target.teacherNote = e.target.value;
                                })}
                                placeholder="ملاحظة خاصة بالأستاذ حول التصحيح…"
                                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] text-slate-700"
                              />
                            </div>
                          </div>

                          {/* محرر سلّم التنقيط التفصيلي (العنصر 1 -> 1 ن، العنصر 2 -> 1 ن...) */}
                          <div className="rounded-xl border border-slate-200 bg-white p-2.5 lg:col-span-5">
                            <div className="flex items-center justify-between">
                              <span className="text-[11px] font-black text-slate-800">عناصر سلّم التنقيط الجزئي</span>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    const generated = proposeQuestionRubric(q.expected, q.points || '2');
                                    updateActive(curr => updateQuestionRubric(curr, exercise.id, q.id, generated));
                                  }}
                                  className="rounded-lg bg-emerald-50 px-2 py-0.5 text-[10px] font-black text-emerald-900 hover:bg-emerald-100"
                                >
                                  تقسيم تلقائي
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const nextRubric: GradingRubricItem[] = [
                                      ...rubricItems,
                                      { id: uid('rub'), element: `العنصر ${rubricItems.length + 1}`, points: '0.5' },
                                    ];
                                    updateActive(curr => updateQuestionRubric(curr, exercise.id, q.id, nextRubric));
                                  }}
                                  className="rounded-lg border border-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-700 hover:bg-slate-50"
                                >
                                  + عنصر
                                </button>
                              </div>
                            </div>

                            {rubricItems.length === 0 ? (
                              <p className="mt-2 text-[10.5px] text-slate-400">
                                اضغط «تقسيم تلقائي» أو «+ عنصر» لتوزيع نقاط السؤال على عناصر الإجابة مع إعادة حساب المجموع تلقائياً.
                              </p>
                            ) : (
                              <div className="mt-2 space-y-1.5">
                                {rubricItems.map((rub, rIdx) => (
                                  <div key={rub.id} className="flex items-center gap-1.5">
                                    <input
                                      value={rub.element}
                                      onChange={e => {
                                        const nextRubric = rubricItems.map((it, idx) => idx === rIdx ? { ...it, element: e.target.value } : it);
                                        updateActive(curr => updateQuestionRubric(curr, exercise.id, q.id, nextRubric));
                                      }}
                                      placeholder={`العنصر ${rIdx + 1}`}
                                      className="flex-1 rounded-lg border border-slate-200 px-2 py-1 text-[11px]"
                                    />
                                    <input
                                      value={rub.points}
                                      onChange={e => {
                                        const nextRubric = rubricItems.map((it, idx) => idx === rIdx ? { ...it, points: e.target.value } : it);
                                        updateActive(curr => updateQuestionRubric(curr, exercise.id, q.id, nextRubric));
                                      }}
                                      className="w-12 rounded-lg border border-slate-200 py-1 text-center text-[11px] font-black"
                                    />
                                    <span className="text-[10px] font-bold text-slate-500">ن</span>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const nextRubric = rubricItems.filter((_, idx) => idx !== rIdx);
                                        updateActive(curr => updateQuestionRubric(curr, exercise.id, q.id, nextRubric));
                                      }}
                                      className="text-slate-400 hover:text-red-600"
                                    >
                                      <X className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}

            <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white px-4 py-3">
              <button
                type="button"
                onClick={() => setStage('exam')}
                className="rounded-xl border border-slate-200 px-3.5 py-2 text-[11.5px] font-bold text-slate-700"
              >
                ← العودة إلى تحرير الفرض
              </button>
              <button
                type="button"
                onClick={() => setStage('memo')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#1f6fc9] px-4 py-2 text-[12px] font-black text-white hover:bg-[#1a5aa8]"
              >
                معاينة واعتماد مذكرة التصحيح الرسمية ←
              </button>
            </div>
          </section>
        )}

        {/* ───────────────────── المرحلة 3: القالب الرسمي لمذكرة التصحيح (Master Template) ───────────────────── */}
        {stage === 'memo' && (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <div>
                <h2 className="text-[14px] font-black text-slate-900">
                  3. مذكرة التصحيح الرسمية (Master Template)
                </h2>
                <p className="text-[11px] text-slate-500">
                  عُبّئت تلقائياً من أسئلتك وإجاباتك وسلم التنقيط مع احترام البنية المرنة (إخفاء التمرين الثالث أو الوضعية إن لم توجدا).
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={approveAllAnswersAndMemo}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-[11.5px] font-black ${
                    exam.memoApproved
                      ? 'bg-emerald-100 text-emerald-900'
                      : 'bg-[#1f6fc9] text-white hover:bg-[#1a5aa8]'
                  }`}
                >
                  <CheckCircle2 className="h-4 w-4" />
                  {exam.memoApproved ? 'مذكرة التصحيح معتمدة' : 'اعتماد مذكرة التصحيح'}
                </button>
                <button
                  type="button"
                  onClick={handlePrintMemo}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-[11.5px] font-bold text-slate-700 hover:bg-slate-50"
                >
                  <Printer className="h-4 w-4" /> طباعة
                </button>
                <button
                  type="button"
                  disabled={busy === 'export'}
                  onClick={() => void handleExportPdf()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-[11.5px] font-bold text-slate-700 hover:bg-slate-50"
                >
                  <FileDown className="h-4 w-4" /> PDF
                </button>
                <button
                  type="button"
                  disabled={busy === 'word'}
                  onClick={() => void handleExportWord()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-[11.5px] font-bold text-slate-700 hover:bg-slate-50"
                >
                  <FileText className="h-4 w-4" /> Word
                </button>
                <button
                  type="button"
                  onClick={() => setStage('grading')}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-[11.5px] font-black text-white"
                >
                  الانتقال إلى رصد العلامات ←
                </button>
              </div>
            </div>

            <div className="overflow-x-auto rounded-2xl border border-slate-300 bg-slate-100 p-3 sm:p-5">
              <div ref={sheetRef}>
                <CorrectionMemoSheet
                  data={exam.memo}
                  editable={exam.status !== 'مغلق / مؤرشف'}
                  onChange={mutateMemo}
                  onSuggestIntegration={() => void handleSuggestIntegration()}
                  suggestingIntegration={suggestingIntegration}
                />
              </div>
            </div>
          </section>
        )}

        {/* ───────────────────── المرحلة 4: جدول إدخال العلامات السريع (المتطلب 16) ───────────────────── */}
        {stage === 'grading' && (
          <section className="space-y-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-[14px] font-black text-slate-900">4. جدول رصد العلامات السريع</h2>
                  <p className="text-[11px] text-slate-500">
                    تنقل سريع بلوحة المفاتيح (Enter / السهم الأسفل للانتقال للتلميذ الموالي) مع حفظ تلقائي وحساب فوري للمجموع.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="rounded-xl bg-slate-100 p-0.5 text-[11px] font-black">
                    <button
                      type="button"
                      onClick={() => setGradingMode('detailed')}
                      className={`rounded-lg px-2.5 py-1 ${gradingMode === 'detailed' ? 'bg-white text-[#1f6fc9] shadow-xs' : 'text-slate-600'}`}
                    >
                      تفصيلي حسب الأسئلة
                    </button>
                    <button
                      type="button"
                      onClick={() => setGradingMode('quick')}
                      className={`rounded-lg px-2.5 py-1 ${gradingMode === 'quick' ? 'bg-white text-[#1f6fc9] shadow-xs' : 'text-slate-600'}`}
                    >
                      علامة إجمالية سريعة
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => updateActive(curr => ({ ...curr, results: [...curr.results, makeStudentResult('')] }))}
                    className="inline-flex items-center gap-1 rounded-xl bg-[#1f6fc9] px-3 py-1.5 text-[11.5px] font-black text-white hover:bg-[#1a5aa8]"
                  >
                    <Plus className="h-3.5 w-3.5" /> إضافة تلميذ
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowBulkRoster(v => !v)}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-[11.5px] font-bold text-slate-700 hover:bg-slate-50"
                  >
                    <Users className="h-3.5 w-3.5" /> لصق قائمة القسم
                  </button>
                </div>
              </div>

              {showBulkRoster && (
                <div className="mt-3 rounded-2xl border border-slate-200 bg-slate-50 p-3">
                  <label className="block text-[11px] font-black text-slate-700">
                    الصق أسماء التلاميذ (تلميذ واحد في كل سطر):
                  </label>
                  <textarea
                    rows={4}
                    value={bulkNames}
                    onChange={e => setBulkNames(e.target.value)}
                    placeholder="أحمد بن علي&#10;سارة بوزيد&#10;ياسين منصوري"
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white p-2.5 text-[12px]"
                  />
                  <div className="mt-2 flex justify-end gap-2">
                    <button type="button" onClick={() => setShowBulkRoster(false)} className="px-3 py-1 text-[11px] font-bold text-slate-600">
                      إلغاء
                    </button>
                    <button
                      type="button"
                      onClick={handleAddBulkRoster}
                      className="rounded-xl bg-[#1f6fc9] px-4 py-1.5 text-[11.5px] font-black text-white"
                    >
                      إدراج التلاميذ
                    </button>
                  </div>
                </div>
              )}

              {exam.results.length === 0 ? (
                <div className="mt-4 rounded-2xl border border-dashed border-slate-300 py-10 text-center">
                  <Users className="mx-auto h-8 w-8 text-slate-300" />
                  <p className="mt-2 text-[12.5px] font-black text-slate-700">لم يُضف تلاميذ بعد</p>
                  <p className="text-[11px] text-slate-500">أضف تلميذاً أو الصق قائمة القسم دفعة واحدة لبدء التصحيح السريع.</p>
                </div>
              ) : (
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full min-w-[760px] border-collapse text-right text-[12px]">
                    <thead>
                      <tr className="border-b-2 border-slate-200 bg-slate-50 text-[10.5px] font-black text-slate-600">
                        <th className="px-2 py-2 w-9">#</th>
                        <th className="px-2 py-2 min-w-[180px]">اسم ولقب التلميذ</th>
                        <th className="px-2 py-2 w-16 text-center">غائب</th>
                        {gradingMode === 'detailed' ? (
                          refs.map(ref => (
                            <th key={ref.id} className="px-1.5 py-2 text-center min-w-[66px]" title={ref.text}>
                              <span className="block truncate max-w-[80px]">
                                {ref.kind === 'integration' ? ref.number.slice(0, 10) : `س${ref.number}`}
                              </span>
                              <span className="text-[9.5px] text-slate-400">/{formatPoints(ref.max)}</span>
                            </th>
                          ))
                        ) : (
                          <th className="px-2 py-2 w-28 text-center">العلامة الإجمالية /{formatPoints(examMaxTotal(exam) || 20)}</th>
                        )}
                        <th className="px-2 py-2 w-24 text-center">المجموع /20</th>
                        <th className="px-2 py-2 min-w-[180px]">ملاحظة الأستاذ</th>
                        <th className="px-1 py-2 w-8" />
                      </tr>
                    </thead>
                    <tbody>
                      {pagedResults.map((res, idx) => {
                        const globalIdx = (safeStudentPage - 1) * STUDENTS_PER_PAGE + idx;
                        const score20 = res.absent ? null : studentScore20(exam, res);
                        return (
                          <tr key={res.id} className="border-b border-slate-100 hover:bg-emerald-50/20">
                            <td className="px-2 py-1.5 font-bold text-slate-400 tabular-nums">{globalIdx + 1}</td>
                            <td className="px-2 py-1.5">
                              <input
                                data-grade-cell={`${idx}:name`}
                                onKeyDown={e => handleGridKeyDown(e, idx, 'name')}
                                value={res.studentName}
                                onChange={e => updateActive(curr => ({
                                  ...curr,
                                  results: curr.results.map(r => r.id === res.id ? { ...r, studentName: e.target.value } : r),
                                }))}
                                placeholder="اسم التلميذ…"
                                className="w-full rounded-lg border border-transparent bg-transparent px-2 py-1 font-bold text-slate-900 focus:border-emerald-600 focus:bg-white focus:outline-none"
                              />
                            </td>
                            <td className="px-2 py-1.5 text-center">
                              <input
                                type="checkbox"
                                checked={res.absent}
                                onChange={e => updateActive(curr => ({
                                  ...curr,
                                  results: curr.results.map(r => r.id === res.id ? { ...r, absent: e.target.checked } : r),
                                }))}
                                className="rounded text-amber-600"
                              />
                            </td>

                            {gradingMode === 'detailed' ? (
                              refs.map(ref => {
                                const val = res.scores?.[ref.id];
                                return (
                                  <td key={ref.id} className="px-1 py-1.5 text-center">
                                    <input
                                      type="number"
                                      step="0.25"
                                      min="0"
                                      max={ref.max || 20}
                                      disabled={res.absent}
                                      data-grade-cell={`${idx}:${ref.id}`}
                                      onKeyDown={e => handleGridKeyDown(e, idx, ref.id)}
                                      value={val ?? ''}
                                      onChange={e => {
                                        const raw = e.target.value.trim();
                                        const num = raw === '' ? null : toNumber(raw);
                                        updateActive(curr => updateStudentScore(curr, res.id, ref.id, num));
                                      }}
                                      className="w-16 rounded-lg border border-slate-200 bg-white py-1 text-center text-[12px] font-black tabular-nums focus:border-emerald-600 focus:outline-none disabled:bg-slate-100"
                                    />
                                  </td>
                                );
                              })
                            ) : (
                              <td className="px-2 py-1.5 text-center">
                                <input
                                  type="number"
                                  step="0.25"
                                  min="0"
                                  max={examMaxTotal(exam) || 20}
                                  disabled={res.absent}
                                  data-grade-cell={`${idx}:quick`}
                                  onKeyDown={e => handleGridKeyDown(e, idx, 'quick')}
                                  value={res.quickTotal ?? ''}
                                  onChange={e => {
                                    const raw = e.target.value.trim();
                                    const num = raw === '' ? null : toNumber(raw);
                                    updateActive(curr => ({
                                      ...curr,
                                      results: curr.results.map(r => r.id === res.id ? { ...r, quickTotal: num } : r),
                                    }));
                                  }}
                                  className="w-20 rounded-lg border border-slate-200 bg-white py-1 text-center text-[12px] font-black tabular-nums focus:border-emerald-600 focus:outline-none"
                                />
                              </td>
                            )}

                            <td className="px-2 py-1.5 text-center">
                              {res.absent ? (
                                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-500">غائب</span>
                              ) : (
                                <span className={`font-black tabular-nums ${
                                  (score20 ?? 0) >= 10 ? 'text-emerald-700' : 'text-red-700'
                                }`}>
                                  {score20 ?? 0}
                                </span>
                              )}
                            </td>

                            <td className="px-2 py-1.5">
                              <input
                                data-grade-cell={`${idx}:note`}
                                onKeyDown={e => handleGridKeyDown(e, idx, 'note')}
                                value={res.note}
                                onChange={e => updateActive(curr => ({
                                  ...curr,
                                  results: curr.results.map(r => r.id === res.id ? { ...r, note: e.target.value } : r),
                                }))}
                                placeholder="ملاحظة تربوية…"
                                className="w-full rounded-lg border border-slate-200/70 bg-white px-2 py-1 text-[11px] focus:border-emerald-600 focus:outline-none"
                              />
                            </td>

                            <td className="px-1 py-1.5 text-center">
                              <button
                                type="button"
                                onClick={() => updateActive(curr => ({
                                  ...curr,
                                  results: curr.results.filter(r => r.id !== res.id),
                                }))}
                                className="text-slate-300 hover:text-red-600"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>

                  {totalPages > 1 && (
                    <div className="mt-3 flex items-center justify-center gap-2 text-[11.5px] font-bold">
                      <button
                        type="button"
                        disabled={safeStudentPage <= 1}
                        onClick={() => setStudentPage(p => Math.max(1, p - 1))}
                        className="rounded-lg border border-slate-200 px-2.5 py-1 disabled:opacity-40"
                      >
                        السابق
                      </button>
                      <span>صفحة {safeStudentPage} من {totalPages}</span>
                      <button
                        type="button"
                        disabled={safeStudentPage >= totalPages}
                        onClick={() => setStudentPage(p => Math.min(totalPages, p + 1))}
                        className="rounded-lg border border-slate-200 px-2.5 py-1 disabled:opacity-40"
                      >
                        التالي
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="flex items-center justify-end">
              <button
                type="button"
                onClick={() => setStage('analytics')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#1f6fc9] px-4 py-2 text-[12px] font-black text-white hover:bg-[#1a5aa8]"
              >
                عرض التحليل الذكي وخريطة التعثرات ←
              </button>
            </div>
          </section>
        )}

        {/* ───────────────────── المرحلة 5: التحليل الذكي للنتائج + تحليل الأسئلة + خريطة التعثرات ───────────────────── */}
        {stage === 'analytics' && stats && (
          <section className="space-y-4">
            {!stats.hasData ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white py-12 text-center">
                <BarChart3 className="mx-auto h-10 w-10 text-slate-300" />
                <h3 className="mt-2 text-[14px] font-black text-slate-800">لا توجد علامات مرصودة بعد</h3>
                <p className="text-[11.5px] text-slate-500">أدخل علامات التلاميذ في مرحلة «النتائج» ليعرض النظام التحليل الدقيق وخريطة التعثرات.</p>
                <button
                  type="button"
                  onClick={() => setStage('grading')}
                  className="mt-3 rounded-xl bg-[#1f6fc9] px-4 py-2 text-[12px] font-black text-white"
                >
                  فتح جدول رصد العلامات
                </button>
              </div>
            ) : (
              <>
                {/* 1. التحليل العام وتوزيع العلامات (المتطلب 17) */}
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                  <div className="rounded-2xl border border-slate-200 bg-white p-3.5 text-center shadow-xs">
                    <p className="text-[10.5px] font-bold text-slate-500">المعدل العام</p>
                    <p className="mt-1 text-xl font-black text-slate-900 tabular-nums">{stats.average20}/20</p>
                  </div>
                  <div className="rounded-2xl border border-slate-200 bg-white p-3.5 text-center shadow-xs">
                    <p className="text-[10.5px] font-bold text-slate-500">أعلى علامة</p>
                    <p className="mt-1 text-xl font-black text-emerald-700 tabular-nums">{stats.highest20}/20</p>
                  </div>
                  <div className="rounded-2xl border border-slate-200 bg-white p-3.5 text-center shadow-xs">
                    <p className="text-[10.5px] font-bold text-slate-500">أدنى علامة</p>
                    <p className="mt-1 text-xl font-black text-red-700 tabular-nums">{stats.lowest20}/20</p>
                  </div>
                  <div className="rounded-2xl border border-slate-200 bg-white p-3.5 text-center shadow-xs">
                    <p className="text-[10.5px] font-bold text-slate-500">عدد الناجحين (≥10)</p>
                    <p className="mt-1 text-xl font-black text-slate-900 tabular-nums">{stats.passCount} / {stats.graded}</p>
                  </div>
                  <div className="rounded-2xl border border-slate-200 bg-white p-3.5 text-center shadow-xs">
                    <p className="text-[10.5px] font-bold text-slate-500">نسبة النجاح</p>
                    <p className="mt-1 text-xl font-black text-[#1f6fc9] tabular-nums">{stats.passRate}%</p>
                  </div>
                </div>

                {/* توزيع العلامات البصري */}
                <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
                  <h3 className="text-[13px] font-black text-slate-900">توزيع العلامات في القسم</h3>
                  <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-5">
                    {stats.distribution.map(bucket => {
                      const pct = stats.graded > 0 ? Math.round((bucket.count / stats.graded) * 100) : 0;
                      return (
                        <div key={bucket.label} className="rounded-xl border border-slate-100 bg-slate-50 p-2.5">
                          <div className="flex items-center justify-between text-[11px] font-bold">
                            <span>{bucket.label}</span>
                            <span className="font-black text-slate-900 tabular-nums">{bucket.count} تلميذ</span>
                          </div>
                          <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-200">
                            <div className="h-full rounded-full bg-[#1f6fc9]" style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* 2. تحليل الأسئلة التفصيلي (المتطلب 18) */}
                <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
                  <h3 className="text-[13.5px] font-black text-slate-900">تحليل أداء القسم حسب كل سؤال</h3>
                  <div className="mt-3 space-y-2.5">
                    {questionAnalytics.map(qa => (
                      <div key={qa.questionId} className="rounded-xl border border-slate-200/80 p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <span className="text-[12px] font-black text-slate-900">
                              {qa.exerciseLabel} · السؤال {qa.number}
                            </span>
                            <span className="mr-2 text-[11px] text-slate-600">{qa.text.slice(0, 100)}</span>
                          </div>
                          <span className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-black ${
                            qa.status === 'متحكم فيه'
                              ? 'bg-emerald-100 text-emerald-900'
                              : qa.status === 'متوسط'
                                ? 'bg-amber-100 text-amber-900'
                                : 'bg-red-100 text-red-900'
                          }`}>
                            نسبة النجاح: {qa.successRate}% · {qa.status}
                          </span>
                        </div>
                        <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100">
                          <div
                            className={`h-full rounded-full ${
                              qa.status === 'متحكم فيه' ? 'bg-emerald-600' : qa.status === 'متوسط' ? 'bg-amber-500' : 'bg-red-600'
                            }`}
                            style={{ width: `${Math.min(100, qa.successRate)}%` }}
                          />
                        </div>
                        <p className="mt-1.5 text-[11px] font-bold text-slate-600">{qa.conclusion}</p>
                      </div>
                    ))}
                  </div>
                </div>

                {/* 3. خريطة التعثرات التربوية (المتطلب 19) */}
                <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-[14px] font-black text-slate-900">خريطة التعثرات حسب المفاهيم العلمية والمهارات</h3>
                      <p className="text-[11px] text-slate-500">تربط كل سؤال بالمفهوم العلمي وتصنف درجة تحكم القسم لبناء معالجة دقيقة.</p>
                    </div>
                    <button
                      type="button"
                      onClick={syncAnalysisToMasterMemo}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#1f6fc9] px-3.5 py-1.5 text-[11.5px] font-black text-white"
                    >
                      <Save className="h-3.5 w-3.5" /> نقل التحليل إلى مذكرة التصحيح الرسمية
                    </button>
                  </div>

                  <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
                    {difficultiesMap.map(node => (
                      <div
                        key={node.id}
                        className={`rounded-2xl border p-3.5 ${
                          node.classification === 'يحتاج إلى معالجة'
                            ? 'border-red-200 bg-red-50/40'
                            : node.classification === 'متوسط'
                              ? 'border-amber-200 bg-amber-50/40'
                              : 'border-emerald-200 bg-emerald-50/40'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h4 className="text-[13px] font-black text-slate-900">{node.concept}</h4>
                            <p className="text-[10.5px] text-slate-500">
                              الأسئلة: {node.questionLabels.join(' · ')} | الصعوبة الغالبة: {node.dominantErrorKind}
                            </p>
                          </div>
                          <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10.5px] font-black ${
                            node.classification === 'يحتاج إلى معالجة'
                              ? 'bg-red-600 text-white'
                              : node.classification === 'متوسط'
                                ? 'bg-amber-500 text-white'
                                : 'bg-emerald-600 text-white'
                          }`}>
                            {node.classification} ({node.masteryRate}%)
                          </span>
                        </div>

                        {node.strugglingStudentNames.length > 0 && (
                          <p className="mt-2 text-[11px] text-slate-700">
                            <strong className="font-black">المتعلمون المتعثرون ({node.strugglingCount}): </strong>
                            {node.strugglingStudentNames.slice(0, 8).join('، ')}
                          </p>
                        )}

                        {node.classification !== 'جيد' && (
                          <div className="mt-2.5 flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleGenerateRemediationItem(node, 'نشاط دعم')}
                              className="rounded-lg bg-white px-2.5 py-1 text-[10.5px] font-black text-emerald-900 shadow-2xs ring-1 ring-slate-200 hover:bg-emerald-50"
                            >
                              + إنشاء نشاط دعم
                            </button>
                            <button
                              type="button"
                              onClick={() => handleGenerateRemediationItem(node, 'تمرين علاجي')}
                              className="rounded-lg bg-white px-2.5 py-1 text-[10.5px] font-black text-emerald-900 shadow-2xs ring-1 ring-slate-200 hover:bg-emerald-50"
                            >
                              + إنشاء تمرين علاجي
                            </button>
                            <button
                              type="button"
                              onClick={() => handleCreateFollowUpRemediationExam(node)}
                              className="rounded-lg bg-[#1f6fc9] px-2.5 py-1 text-[10.5px] font-black text-white hover:bg-[#1a5aa8]"
                            >
                              + إنشاء تقويم قصير لإعادة القياس
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => setStage('remediation')}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#1f6fc9] px-4 py-2 text-[12px] font-black text-white"
                  >
                    المتابعة إلى المعالجة التربوية ومقارنة التطور ←
                  </button>
                </div>
              </>
            )}
          </section>
        )}

        {/* ───────────────────── المرحلة 6: المعالجة التربوية + إعادة التقويم + مقارنة التطور ───────────────────── */}
        {stage === 'remediation' && (
          <section className="space-y-4">
            {/* 1. إجراءات المعالجة التربوية القابلة للتنفيذ والاعتماد (المتطلبان 20 و21) */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-[14px] font-black text-slate-900">
                    6. المعالجة التربوية العملية وإعادة التقويم (تقويم الدعم)
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    كل نشاط أو تمرين علاجي يخضع لمراجعة الأستاذ وتعديله واعتماده قبل حفظه النهائي.
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const target = difficultiesMap[0] || {
                        id: 'manual',
                        concept: examMawrid(exam) || 'المفهوم المستهدف',
                        questionLabels: [],
                        questionIds: [],
                        masteryRate: 45,
                        classification: 'يحتاج إلى معالجة' as const,
                        dominantErrorKind: 'معرفي' as const,
                        strugglingStudentNames: [],
                        strugglingCount: 0,
                      };
                      handleGenerateRemediationItem(target, 'نشاط دعم');
                    }}
                    className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[11.5px] font-black text-emerald-900 hover:bg-emerald-100"
                  >
                    + إنشاء نشاط دعم
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const target = difficultiesMap[0] || {
                        id: 'manual',
                        concept: examMawrid(exam) || 'المفهوم المستهدف',
                        questionLabels: [],
                        questionIds: [],
                        masteryRate: 45,
                        classification: 'يحتاج إلى معالجة' as const,
                        dominantErrorKind: 'معرفي' as const,
                        strugglingStudentNames: [],
                        strugglingCount: 0,
                      };
                      handleGenerateRemediationItem(target, 'تمرين علاجي');
                    }}
                    className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[11.5px] font-black text-emerald-900 hover:bg-emerald-100"
                  >
                    + إنشاء تمرين علاجي
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCreateFollowUpRemediationExam()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#1f6fc9] px-3.5 py-1.5 text-[11.5px] font-black text-white hover:bg-[#1a5aa8]"
                  >
                    <Target className="h-3.5 w-3.5" /> إنشاء تقويم دعم لإعادة القياس
                  </button>
                </div>
              </div>

              {/* قائمة الأنشطة والتمارين العلاجية المحررة */}
              {(!exam.remediationActivities || exam.remediationActivities.length === 0) ? (
                <div className="mt-4 rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-6 text-center text-[12px] text-slate-500">
                  اضغط أحد الأزرار أعلاه لتوليد نشاط دعم أو تمرين علاجي أو تقويم دعم مرتبط مباشرة بالتعثر المشخّص.
                </div>
              ) : (
                <div className="mt-4 space-y-3">
                  {exam.remediationActivities.map(act => (
                    <div key={act.id} className="rounded-2xl border border-slate-200 bg-slate-50/60 p-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="rounded-lg bg-purple-100 px-2.5 py-0.5 text-[10.5px] font-black text-purple-900">
                            {act.kind}
                          </span>
                          <input
                            value={act.title}
                            onChange={e => updateActive(curr => ({
                              ...curr,
                              remediationActivities: (curr.remediationActivities || []).map(it =>
                                it.id === act.id ? { ...it, title: e.target.value } : it,
                              ),
                            }))}
                            className="w-72 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[12.5px] font-black"
                          />
                          <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-black ${
                            act.approved ? 'bg-emerald-600 text-white' : 'bg-amber-100 text-amber-900'
                          }`}>
                            {act.approved ? 'معتمد من الأستاذ' : 'مسودة تحتاج اعتماد الأستاذ'}
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5">
                          {!act.approved && (
                            <button
                              type="button"
                              onClick={() => updateActive(curr => ({
                                ...curr,
                                remediationActivities: (curr.remediationActivities || []).map(it =>
                                  it.id === act.id ? { ...it, approved: true } : it,
                                ),
                              }))}
                              className="inline-flex items-center gap-1 rounded-xl bg-[#1f6fc9] px-3 py-1 text-[11px] font-black text-white"
                            >
                              <Check className="h-3.5 w-3.5" /> اعتماد النشاط
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => updateActive(curr => ({
                              ...curr,
                              remediationActivities: (curr.remediationActivities || []).filter(it => it.id !== act.id),
                            }))}
                            className="rounded-lg p-1 text-slate-400 hover:text-red-600"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>

                      <textarea
                        rows={5}
                        value={act.content}
                        onChange={e => updateActive(curr => ({
                          ...curr,
                          remediationActivities: (curr.remediationActivities || []).map(it =>
                            it.id === act.id ? { ...it, content: e.target.value } : it,
                          ),
                        }))}
                        className="mt-2.5 w-full rounded-xl border border-slate-200 bg-white p-2.5 text-[12px] leading-relaxed focus:border-emerald-600 focus:outline-none"
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* 2. مقارنة التطور بين التقويم الأصلي وتقويم الدعم أو التقويم السابق (المتطلب 22) */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <TrendingUp className="h-5 w-5 text-[#1f6fc9]" />
                  <div>
                    <h3 className="text-[14px] font-black text-slate-900">متابعة التطور ومقارنة النتائج عبر الزمن</h3>
                    <p className="text-[11px] text-slate-500">
                      مقارنة التقويم الأصلي مع تقويم الدعم أو التقويم السابق لقياس أثر المعالجة البيداغوجية.
                    </p>
                  </div>
                </div>

                {comparableExams.length > 0 && (
                  <select
                    value={selectedComparableExam?.id || ''}
                    onChange={e => setCompareTargetId(e.target.value)}
                    className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11.5px] font-bold text-slate-800"
                  >
                    {comparableExams.map(other => (
                      <option key={other.id} value={other.id}>
                        مقارنة مع: {other.title}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {!progressComparison ? (
                <p className="mt-3 rounded-xl bg-slate-50 p-4 text-[12px] text-slate-500">
                  لا يوجد تقويم ثانٍ لنفس المستوى بعد. أنشئ «تقويم دعم لإعادة القياس» بعد حصة المعالجة لمتابعة تطور القسم تلقائياً!
                </p>
              ) : (
                <div className="mt-4 space-y-3">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-center">
                      <p className="truncate text-[10.5px] font-bold text-slate-500">{progressComparison.previousTitle}</p>
                      <p className="mt-1 text-xl font-black text-slate-800 tabular-nums">
                        {progressComparison.previousAverage20}/20
                      </p>
                      <p className="text-[10px] text-slate-500">نسبة النجاح: {progressComparison.previousPassRate}%</p>
                    </div>

                    <div className="flex flex-col items-center justify-center rounded-2xl border border-emerald-200 bg-emerald-50/50 p-3.5 text-center">
                      <GitCompare className="h-5 w-5 text-[#1f6fc9]" />
                      <span className={`mt-1 rounded-full px-3 py-0.5 text-[11.5px] font-black ${
                        progressComparison.verdict === 'تحسن مستوى التحكم'
                          ? 'bg-emerald-600 text-white'
                          : progressComparison.verdict === 'ما زالت الصعوبة قائمة'
                            ? 'bg-red-600 text-white'
                            : 'bg-amber-500 text-white'
                      }`}>
                        {progressComparison.verdict}
                      </span>
                      {progressComparison.hasBothData && (
                        <span className="mt-1 text-[12px] font-black text-slate-800 tabular-nums">
                          الفارق: {progressComparison.averageDelta >= 0 ? `+${progressComparison.averageDelta}` : progressComparison.averageDelta} نقطة
                        </span>
                      )}
                    </div>

                    <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-center">
                      <p className="truncate text-[10.5px] font-bold text-slate-500">{progressComparison.currentTitle}</p>
                      <p className="mt-1 text-xl font-black text-[#1f6fc9] tabular-nums">
                        {progressComparison.currentAverage20}/20
                      </p>
                      <p className="text-[10px] text-slate-500">نسبة النجاح: {progressComparison.currentPassRate}%</p>
                    </div>
                  </div>

                  <p className="rounded-xl bg-slate-50 px-3.5 py-2.5 text-[12px] font-bold text-slate-700">
                    {progressComparison.summary}
                  </p>

                  {progressComparison.studentComparisons.length > 0 && (
                    <div className="overflow-x-auto">
                      <table className="w-full text-right text-[11.5px]">
                        <thead className="border-b border-slate-200 text-[10px] font-black text-slate-500">
                          <tr>
                            <th className="px-2 py-1.5">التلميذ</th>
                            <th className="px-2 py-1.5 text-center">التقويم الأول</th>
                            <th className="px-2 py-1.5 text-center">التقويم الثاني</th>
                            <th className="px-2 py-1.5 text-center">الفارق</th>
                            <th className="px-2 py-1.5 text-center">المسار</th>
                          </tr>
                        </thead>
                        <tbody>
                          {progressComparison.studentComparisons.slice(0, 15).map(st => (
                            <tr key={st.studentName} className="border-b border-slate-100">
                              <td className="px-2 py-1.5 font-bold text-slate-800">{st.studentName}</td>
                              <td className="px-2 py-1.5 text-center tabular-nums">{st.previousScore20}</td>
                              <td className="px-2 py-1.5 text-center font-black tabular-nums">{st.currentScore20}</td>
                              <td className={`px-2 py-1.5 text-center font-black tabular-nums ${
                                st.delta > 0 ? 'text-emerald-700' : st.delta < 0 ? 'text-red-700' : 'text-slate-500'
                              }`}>
                                {st.delta > 0 ? `+${st.delta}` : st.delta}
                              </td>
                              <td className="px-2 py-1.5 text-center">
                                <span className={`rounded-full px-2 py-0.5 text-[10px] font-black ${
                                  st.trend === 'تحسن'
                                    ? 'bg-emerald-100 text-emerald-900'
                                    : st.trend === 'تراجع'
                                      ? 'bg-red-100 text-red-900'
                                      : 'bg-slate-100 text-slate-700'
                                }`}>
                                  {st.trend}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </div>
          </section>
        )}
      </div>
    </main>
  );
};
