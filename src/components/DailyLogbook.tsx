import React, { useState, useMemo, useEffect } from 'react';
import { generateLogbookDocx, generateTimetableDocx } from "../utils/docxExportLogbook";
import { LogbookLessonPicker } from './LogbookLessonPicker';
import { LESSONS_DATA } from '../data/memos/lessonsData';
import { generatePreviewMatchPdf } from "../utils/pdfExportLogbook";
import { safeHtml2Canvas } from "../utils/html2canvasSanitizer";
import {
  BookOpen,
  Calendar,
  AlertCircle,
  Clock,
  Eraser,
  Eye,
  FileStack,
  FileText,
  Moon,
  Plus,
  RotateCcw,
  Sparkles,
  Sun,
  Table as TableIcon,
  X,
  ZoomIn,
  ZoomOut,
  Printer,
  CheckCircle2,
  GraduationCap,
  Layers,
  ListFilter,
  Save,
  Download,
  PenTool,
  Trash2,
  MoreVertical,
  Archive,
} from 'lucide-react';
import { MemoConfig } from '../types';
import { TeacherOfficialStamp } from './TeacherOfficialStamp';
import { LogbookPrintBook } from './LogbookPrintBook';
import {
  getLogbookPeriodEnd,
  isLogbookRowOnOrAfter,
} from '../utils/dailyLogbookGenerator';
import { collectPreservedRows, preservedRowsInPeriod, logbookRowKey, mergeAnnualSynchronizedRows, isPreservedLogbookRow } from '../utils/logbookPreservation';
import { getGeneratedThrough } from '../utils/logbookWeekly';
import {
  generateAnnualLogbookWeek,
  readAnnualPlan,
  ANNUAL_LEVELS,
  orderLogbookRowsByProgression,
  resolveProgressionAlignedStartDate,
  type LogbookSessionSortMode,
} from '../utils/annualLogbook';
import { DailyLogSheetTemplate, ScienceHeaderLeft, ScienceHeaderRight, CornerLeaves } from './DailyLogSheetTemplate';
import { TealLogSheetTemplate } from './TealLogSheetTemplate';
import { paginateLogbookEntries, type LogbookA4Page } from '../utils/logbookA4Pagination';
import {
  LOGBOOK_PROGRESSIONS,
  logbookProgressionOf,
  type PedagogicalUnitRecord,
} from '../data/logbook';
import { useHandwritingStyle } from '../hooks/useHandwritingStyle';
import { getEffectiveExportFontFamily, isHandwritingActiveFor } from '../services/handwritingStyle';
import { SelectionPenStrip } from './HandwrittenText';
import { HandwritingStylePanel } from './HandwritingStylePanel';
import { recallActivityBundle } from '../data/archive1am';
import type { ActivityRecallBundle } from '../data/memos/archiveSchema';
import { ActionMenu, PageTemplateSwitcher } from './ActionMenu';
import { FlagRibbon } from './FlagRibbon';
import { usePageTemplate } from '../hooks/usePageTemplate';
import { DocxFontFallbackModal, useDocxFontFallbackDialog } from './DocxFontFallbackModal';
import { DocxFontEmbedError } from '../utils/docxFontEmbed';
import {
  CORRECTION_SESSION_ELEMENTS,
  EVALUATION_TYPES,
  allNotePhrases,
  allEvaluationResultPhrases,
  addCustomPhrase,
  removeCustomPhrase,
  updateCustomPhrase,
  readCustomPhrases,
} from '../utils/logbookPhrases';
import { buildLogbookLessonContent } from '../utils/logbookLessonContent';
import type { JournalReview } from '../dailybook/model';
import { annotateJournalRows, preserveApprovedJournalRows } from '../dailybook/journalWorkflow';
import { readJournalStore } from '../dailybook/store';
import { WeeklyJournalPanel } from './WeeklyJournalPanel';
import { runLogbookPurgeOnce } from '../dailybook/logbookPurge';

interface DailyLogbookProps {
  selectedLevel?: '1am' | '2am' | '3am' | '4am';
  setSelectedLevel?: (lvl: '1am' | '2am' | '3am' | '4am') => void;
  config: MemoConfig;
  setConfig?: React.Dispatch<React.SetStateAction<MemoConfig>>;
  showToast: (msg: string) => void;
  initialOpenTimetable?: boolean;
}

export interface CurriculumResourceItem {
  level: string;
  memoNumber?: string;
  midan?: string;
  maqta?: string;
  mawrid?: string;
  ta3alom?: string;
  activities?: string[];
  [key: string]: any;
}



const LEVEL_NAMES_MAP: Record<string, string> = {
  '1م': 'السنة الأولى متوسط (1AM)',
  '2م': 'السنة الثانية متوسط (2AM)',
  '3م': 'السنة الثالثة متوسط (3AM)',
  '4م': 'السنة الرابعة متوسط (4AM - BEM)',
};

const WEEK_DAYS = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس'];

const JS_DAY_NAMES: Record<number, string> = {
  0: 'الأحد',
  1: 'الإثنين',
  2: 'الثلاثاء',
  3: 'الأربعاء',
  4: 'الخميس',
  5: 'الجمعة',
  6: 'السبت',
};

export type ManualLessonStatus =
  | 'normal' | 'changed' | 'teacher_absent' | 'students_absent'
  | 'not_completed' | 'exam' | 'test' | 'correction';

const MANUAL_STATUS_LABELS: Record<ManualLessonStatus, string> = {
  normal: 'حصة مضافة يدوياً',
  changed: 'تغيير محتوى الحصة',
  teacher_absent: 'غياب الأستاذ — الحصة غير منجزة',
  students_absent: 'غياب التلاميذ',
  not_completed: 'الحصة غير مكتملة — يُستكمل المحتوى لاحقاً',
  exam: 'إجراء فرض',
  test: 'إجراء اختبار',
  correction: 'تصحيح فرض أو اختبار',
};

/** Remove the automatic status prefix when reopening an existing row for editing. */
function manualNoteWithoutStatus(note?: string): string {
  let value = String(note || '').trim();
  const labels = Object.values(MANUAL_STATUS_LABELS).sort((a, b) => b.length - a.length);
  for (const label of labels) {
    value = value.split(label).join('');
  }
  return value.replace(/^\s*—\s*/, '').replace(/\s*—\s*$/, '').trim();
}

const MORNING_PERIODS = ['08:00 - 09:00', '09:00 - 10:00', '10:00 - 11:00', '11:00 - 12:00'];
const AFTERNOON_PERIODS = ['13:30 - 14:30', '14:30 - 15:30', '15:30 - 16:30', '16:30 - 17:30'];
const ALL_PERIODS = [...MORNING_PERIODS, ...AFTERNOON_PERIODS];

const TIME_RANK: Record<string, number> = {};
ALL_PERIODS.forEach((t, i) => {
  TIME_RANK[t] = i;
});

function isMorningTime(timeStr: string): boolean {
  return MORNING_PERIODS.includes(timeStr);
}

function isAfternoonTime(timeStr: string): boolean {
  return AFTERNOON_PERIODS.includes(timeStr);
}

function isValidSchoolPeriod(timeStr: string): boolean {
  return ALL_PERIODS.includes(timeStr);
}

function getTimeRank(timeStr: string): number {
  return TIME_RANK[timeStr] ?? 999;
}

export function getTimeMinutes(timeStr: string): number {
  const match = (timeStr || '').match(/(\d{1,2}):(\d{2})/);
  if (!match) return getTimeRank(timeStr);
  return parseInt(match[1], 10) * 60 + parseInt(match[2], 10);
}

function createEmptyDayCells(): Record<string, string> {
  return {
    الأحد: '',
    الإثنين: '',
    الثلاثاء: '',
    الأربعاء: '',
    الخميس: '',
  };
}

export interface TimetableGridRow {
  id: string;
  time: string;
  cells: Record<string, string>;
}

export type CalendarEventType = 'holiday' | 'exam' | 'test' | 'official_exam';

export interface HolidayEntry {
  id?: string;
  startDate: string;
  endDate?: string;
  label: string;
  type?: CalendarEventType;
}

export interface LogEntry {
  journal?: JournalReview;
  id: string;
  dayName: string;
  dateStr: string;
  time: string;
  section: string;
  level: string;
  content: string;
  midan?: string;
  maqta?: string;
  mawrid?: string;
  ta3alom?: string;
  activitiesList?: string[];
  note: string;
  resourceIndex?: number;
  attendance?: string;
  wasail?: string;
  lessonType?: 'curriculum' | 'introductory' | 'opening' | 'health' | 'remediation' | 'assessment' | 'holiday' | 'correction';
  taqwim?: string;
  moshkila?: string;
  /** الواجب المنزلي (اختياري): التمرين/السؤال مع الصفحة ورقم التمرين عند الحاجة. */
  homework?: string;
  /** عناصر التقويم المنجزة في الحصة (تشخيصي/تكويني/ختامي/شفوي/تطبيقي/وضعية). */
  evaluationItems?: string[];
  /** عناصر حصة «تصحيح فرض أو اختبار» المنجزة فعلياً. */
  correctionElements?: string[];
  /** نتيجة التقويم في حصة التصحيح (عبارة جاهزة أو مخصصة). */
  evaluationResult?: string;
  manualContent?: string;
  manualEdited?: boolean;
  sourceAnnualRowId?: string;
  sourceAnnualSession?: 1 | 2;
  sourceSequenceId?: string;
  sourceResourceId?: string;
  sourceLearningUnitId?: string;
  sourceActivityId?: string;
  sourceActivityId2?: string;
  sectionGroup?: string;
  irsaaText?: string;
  progressionUnitId?: string;
  progressionOrder?: number;
  weekNumber?: number;
  sessionNumberInUnit?: number;
  totalSessionsInUnit?: number;
  sessionNumberInActivity?: number;
  totalSessionsInActivity?: number;
  completionStatus?: 'scheduled' | 'in_progress' | 'completed' | 'postponed';
  sourceFile?: { pdfPath: string; sourcePage: number };
  officialDurationSessions?: number | null;
}

const EMPTY_TIMETABLE_ROWS: TimetableGridRow[] = Array.from({ length: 8 }, (_, i) => ({
  id: `r${i + 1}`,
  time: ALL_PERIODS[i],
  cells: createEmptyDayCells(),
}));

// Default rows used by the automatic timetable-fill action (15-hour standard Algerian middle school science schedule: 5 classes × 3h = 15h)
export const AUTO_FILLED_TIMETABLE_ROWS: TimetableGridRow[] = [
  { id: 'r1', time: '08:00 - 09:00', cells: { الأحد: '1م1', الإثنين: '1م5', الثلاثاء: '1م2 ف1', الأربعاء: '1م4 ف1', الخميس: '1م5 ف1' } },
  { id: 'r2', time: '09:00 - 10:00', cells: { الأحد: '1م2', الإثنين: '1م1 ف1', الثلاثاء: '1م2 ف2', الأربعاء: '1م4 ف2', الخميس: '1م5 ف2' } },
  { id: 'r3', time: '10:00 - 11:00', cells: { الأحد: '1م3', الإثنين: '1م1 ف2', الثلاثاء: '1م3 ف1', الأربعاء: '', الخميس: '' } },
  { id: 'r4', time: '11:00 - 12:00', cells: { الأحد: '1م4', الإثنين: '', الثلاثاء: '1م3 ف2', الأربعاء: '', الخميس: '' } },
  { id: 'r5', time: '13:30 - 14:30', cells: createEmptyDayCells() },
  { id: 'r6', time: '14:30 - 15:30', cells: createEmptyDayCells() },
  { id: 'r7', time: '15:30 - 16:30', cells: createEmptyDayCells() },
  { id: 'r8', time: '16:30 - 17:30', cells: createEmptyDayCells() },
];

// رُفعت النسخة بعد إصلاح تكرار آخر حصة على خانات السنة المتبقية؛ فتُعاد
// الحصص المنهجية عند التحميل وتُحفظ الصفوف اليدوية كما هي.
const LOGBOOK_DATA_VERSION = '2026-11-21-no-repeat-after-plan-end-v21';
const getPageDimensions = (orientation: 'portrait' | 'landscape') => orientation === 'landscape' ? { w: 297, h: 210 } : { w: 210, h: 297 };
const PAGE_INNER_PADDING = '12px';

function getSchoolWeekKey(dateStr: string): string {
  const clean = (dateStr || '').split(' ')[0];
  const d = new Date(`${clean}T12:00:00`);
  if (Number.isNaN(d.getTime())) return dateStr;
  d.setDate(d.getDate() - d.getDay());
  return formatDateToIsoString(d);
}

function getSchoolWeekNumber(dateStr: string, startDate: string): number {
  const cleanStart = (startDate || '').split(' ')[0];
  const cleanDate = (dateStr || '').split(' ')[0];
  const start = new Date(cleanStart + 'T12:00:00');
  const current = new Date(cleanDate + 'T12:00:00');
  if (Number.isNaN(start.getTime()) || Number.isNaN(current.getTime())) return 1;
  start.setDate(start.getDate() - start.getDay());
  const diff = Math.floor((current.getTime() - start.getTime()) / 86400000);
  return Math.max(1, Math.floor(diff / 7) + 1);
}

export function detectLevelFromSection(sec: string): '1م' | '2م' | '3م' | '4م' | null {
  if (!sec) return null;
  const s = sec.trim();
  if (s.includes('4م') || s.includes('4 م') || s.startsWith('4')) return '4م';
  if (s.includes('3م') || s.includes('3 م') || s.startsWith('3')) return '3م';
  if (s.includes('2م') || s.includes('2 م') || s.startsWith('2')) return '2م';
  if (s.includes('1م') || s.includes('1 م') || s.startsWith('1')) return '1م';
  return null;
}

/**
 * توحيد تسمية القسم الأساسي وإزالة الفراغات والزوائد
 */
export function normalizeBaseSection(raw: string): string {
  let s = String(raw || '').trim();
  s = s.replace(/([1234])\s*م\s*(\d+)/g, '$1م$2');
  s = s.replace(/[-—–/\\+]+$/, '').trim();
  s = s.replace(/^[-—–/\\+]+/, '').trim();
  s = s.replace(/\(\s*\)/g, '').trim();
  return s || raw;
}

/**
 * استخراج بيانات الفوج والقسم الأساسي:
 * يتعامل مع مختلف صياغات الأساتذة: (ف1)، (فوج 1)، ف1، فوج 1، grp 1، (فوج 1 + فوج 2)، إلخ.
 */
export function extractGroupInfo(sec: string): {
  baseSection: string;
  groupNum?: string;
  rawGroup?: string;
  isGroup?: boolean;
  isMerged?: boolean;
  groupNumbers?: number[];
} {
  const clean = (sec || '').trim();
  if (!clean) return { baseSection: 'قسم غير محدد', isGroup: false, isMerged: false };

  // 1. فحص إذا كان القسم مدمجاً بالفعل (مثل: 1م1 (فوج 1 + فوج 2) أو 1م1 (ف1 + ف2))
  const mergedMatch = clean.match(/(?:[-—/–\s]*\(?(?:أفواج|فوج|فـ|ف)\s*([1234أبab])\s*(?:\+|و|&|\/|مع)\s*(?:أفواج|فوج|فـ|ف)?\s*([1234أبab])\)?\s*)/i);
  if (mergedMatch) {
    const base = normalizeBaseSection(clean.replace(mergedMatch[0], ''));
    const parseNum = (s: string) => {
      const low = s.toLowerCase();
      if (low === 'أ' || low === 'a') return 1;
      if (low === 'ب' || low === 'b') return 2;
      return parseInt(s, 10) || 1;
    };
    const g1 = parseNum(mergedMatch[1]);
    const g2 = parseNum(mergedMatch[2]);
    return {
      baseSection: base || clean,
      groupNum: String(g1),
      groupNumbers: [g1, g2],
      rawGroup: `ف${g1}+ف${g2}`,
      isGroup: true,
      isMerged: true,
    };
  }

  const parseGroupNumber = (str: string): string => {
    const low = str.toLowerCase();
    if (low === 'أ' || low === 'a') return '1';
    if (low === 'ب' || low === 'b') return '2';
    return str;
  };

  // 2. إذا كانت تسمية الفوج في البداية (مثل: ف1 1م1 أو فوج 1 - 1م1)
  const prefixMatch = clean.match(/^(?:\(?\s*(?:فوج|فـ|ف|grp|group|g)\s*([1234أبab])\s*\)?\s*[-—/–\s]*)/i);
  if (prefixMatch) {
    const gNum = parseGroupNumber(prefixMatch[1]);
    const base = normalizeBaseSection(clean.replace(prefixMatch[0], ''));
    return {
      baseSection: base || clean,
      groupNum: gNum,
      rawGroup: `ف${gNum}`,
      isGroup: true,
      isMerged: false,
    };
  }

  // 3. صيغة الفوج مع رقم أو حرف (مثل: 1م1 ف1، 1م1 فوج 2، 4م1 (ف1)، 1م 1 - ف2، 1م1 فوج أ)
  const groupMatch = clean.match(/(?:[-—/–\s]*\(?\s*(?:فوج|فـ|ف|grp|group|g)\s*([1234أبab])\s*\)?\s*)/i);
  if (groupMatch) {
    const gNum = parseGroupNumber(groupMatch[1]);
    const base = normalizeBaseSection(clean.replace(groupMatch[0], ''));
    return {
      baseSection: base || clean,
      groupNum: gNum,
      rawGroup: `ف${gNum}`,
      isGroup: true,
      isMerged: false,
    };
  }

  // 4. وسم الفوج العام دون رقم (مثل: 1م1 فوج، 1م1 مخبر)
  const genericMatch = clean.match(/(?:[-—/–\s]*\(?\s*(?:فوج|مخبر|عمل مخبري)\s*\)?\s*)/i);
  if (genericMatch) {
    const base = normalizeBaseSection(clean.replace(genericMatch[0], ''));
    return {
      baseSection: base || clean,
      groupNum: '1',
      rawGroup: 'فوج',
      isGroup: true,
      isMerged: false,
    };
  }

  return {
    baseSection: normalizeBaseSection(clean),
    isGroup: false,
    isMerged: false,
  };
}

export function getBaseSection(sec: string): string {
  return extractGroupInfo(sec).baseSection;
}

function formatDateToIsoString(d: Date): string {
  return d.toISOString().split('T')[0];
}

/** تاريخ افتراضي محلي للدفتر (أحد الأسبوع الأول للدخول المدرسي)؛ لا يكتب إلى إعدادات التدرج السنوي. */
function getDefaultNotebookStartDate(schoolYear: string): string {
  const match = String(schoolYear || '').match(/(20\d{2})/);
  const year = match ? Number(match[1]) : new Date().getFullYear();
  if (year === 2024) return '2024-09-22';
  if (year === 2025) return '2025-09-21';
  if (year === 2026) return '2026-09-20';
  const date = new Date(year, 8, 20, 12, 0, 0);
  while (date.getDay() !== 0) date.setDate(date.getDate() + 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

const LOGBOOK_ARABIC_MONTHS = ['جانفي','فيفري','مارس','أفريل','ماي','جوان','جويلية','أوت','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];

function formatLogbookDateLabel(dateStr: string): string {
  if (!dateStr) return '';
  if (dateStr.includes('/')) {
    return dateStr
      .split('/')
      .map((part) => {
        const trimmed = part.trim();
        const match = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})(.*)$/);
        if (!match) return trimmed;
        const monthIndex = Number(match[2]) - 1;
        const monthName =
          monthIndex >= 0 && monthIndex < 12 ? LOGBOOK_ARABIC_MONTHS[monthIndex] : match[2];
        return `${match[3]} ${monthName} ${match[1]}${match[4] || ''}`;
      })
      .join(' / ');
  }
  const match = String(dateStr || '').match(/^(\d{4})-(\d{2})-(\d{2})(.*)$/);
  if (!match) return dateStr || '';
  const monthIndex = Number(match[2]) - 1;
  if (monthIndex < 0 || monthIndex > 11) return dateStr;
  return `${match[3]} ${LOGBOOK_ARABIC_MONTHS[monthIndex]} ${match[1]}${match[4] || ''}`;
}

/**
 * دمج الحصص التابعة لنفس القسم (مثل: فوج 1 وفوج 2 لنفس القسم) في خانة واحدة
 * يدمج التوقيت معاً والتاريخ معاً والقسم والمحتوى في حصة واحدة
 */
export function mergeConsecutiveGroupEntries(entries: LogEntry[]): LogEntry[] {
  const result: LogEntry[] = [];
  const visited = new Set<number>();

  for (let i = 0; i < entries.length; i++) {
    if (visited.has(i)) continue;
    const a = entries[i];
    visited.add(i);

    const baseA = getBaseSection(a.section);
    const infoA = extractGroupInfo(a.section);

    // إذا كانت الحصة مدمجة مسبقاً، نحتفظ بها كما هي دون دمج مكرر
    if (infoA.isMerged) {
      result.push(a);
      continue;
    }

    // إذا كانت الحصة فوجاً، نبحث عن حصة الفوج الشريك لنفس القسم في نفس الأسبوع
    let partnerIdx = -1;
    if (infoA.isGroup && !a.sourceAnnualRowId) {
      for (let j = i + 1; j < entries.length; j++) {
        if (visited.has(j)) continue;
        const b = entries[j];
        const infoB = extractGroupInfo(b.section);
        if (
          infoB.isGroup &&
          !b.sourceAnnualRowId &&
          !infoB.isMerged &&
          b.level === a.level &&
          getBaseSection(b.section) === baseA &&
          getSchoolWeekKey(b.dateStr) === getSchoolWeekKey(a.dateStr) &&
          infoB.groupNum !== infoA.groupNum
        ) {
          partnerIdx = j;
          break;
        }
      }
    }

    if (partnerIdx !== -1) {
      const b = entries[partnerIdx];
      visited.add(partnerIdx);
      const infoB = extractGroupInfo(b.section);

      // ترتيب الحصص زمنياً: الأسبق تاريخاً/وقتاً أولاً
      const isBEarlier =
        b.dateStr < a.dateStr ||
        (b.dateStr === a.dateStr && getTimeMinutes(b.time) < getTimeMinutes(a.time));
      const first = isBEarlier ? b : a;
      const second = isBEarlier ? a : b;
      const infoFirst = isBEarlier ? infoB : infoA;
      const infoSecond = isBEarlier ? infoA : infoB;

      const grp1 = infoFirst.groupNum || '1';
      const grp2 = infoSecond.groupNum || '2';

      const sameDay = first.dateStr === second.dateStr;
      const combinedDay = sameDay
        ? (first.dayName || 'الأحد')
        : `${first.dayName || ''} / ${second.dayName || ''}`;
      const combinedDate = sameDay
        ? first.dateStr
        : `${first.dateStr} (ف${grp1}) / ${second.dateStr} (ف${grp2})`;

      const formatSlot = (timeStr: string) =>
        timeStr.includes('➔')
          ? timeStr
          : timeStr.replace(/\s*[-–—→←]\s*/g, ' ➔ ');

      const time1 = formatSlot(first.time);
      const time2 = formatSlot(second.time);

      let combinedTime = '';
      if (time1 !== time2 || !sameDay) {
        combinedTime = `${time1} (ف${grp1}) / ${time2} (ف${grp2})`;
      } else {
        combinedTime = `${time1} (ف${grp1} + ف${grp2})`;
      }

      const combinedSection = `${baseA} (فوج 1 + فوج 2)`;
      const combinedNote = `عمل مخبري (أفواج 1 + 2)`;

      result.push({
        ...first,
        id: `merged-${first.id}-${second.id}`,
        dayName: combinedDay,
        dateStr: combinedDate,
        time: combinedTime,
        section: combinedSection,
        note: combinedNote,
      });
    } else {
      result.push(a);
    }
  }

  return result;
}

/**
 * فصل الحصص المدمجة للأفواج إلى أسطر مستقلة لكل فوج
 * مفيد للأساتذة الذين يطلب منهم المفتش تدوين كل فوج في سطر مستقل
 */
export function splitMergedGroupEntries(entries: LogEntry[]): LogEntry[] {
  const result: LogEntry[] = [];

  for (const entry of entries) {
    const info = extractGroupInfo(entry.section);
    const isMergedSec = info.isMerged || /(?:أفواج|فوج|فـ|ف)\s*[1234أب]\s*[\+و,،/-]\s*(?:أفواج|فوج|فـ|ف)?\s*[1234أب]/i.test(entry.section || '');
    const hasSlashDate = (entry.dateStr || '').includes('/');
    const hasSlashTime = (entry.time || '').includes('/');

    if (isMergedSec && (hasSlashDate || hasSlashTime)) {
      const baseSec = info.baseSection;
      const dateParts = (entry.dateStr || '').split('/').map((s) => s.trim().replace(/\s*\(ف[1234أب]\)/i, ''));
      const dayParts = (entry.dayName || '').split('/').map((s) => s.trim());
      const timeParts = (entry.time || '').split('/').map((s) => s.trim().replace(/\s*\(ف[1234أب](?:\s*\+\s*ف[1234أب])?\)/i, ''));

      const d1 = dateParts[0] || entry.dateStr;
      const d2 = dateParts[1] || dateParts[0] || entry.dateStr;
      const day1 = dayParts[0] || entry.dayName;
      const day2 = dayParts[1] || dayParts[0] || entry.dayName;
      const t1 = timeParts[0] || entry.time;
      const t2 = timeParts[1] || timeParts[0] || entry.time;

      result.push({
        ...entry,
        id: `${entry.id}-grp1`,
        dateStr: d1,
        dayName: day1,
        time: t1,
        section: `${baseSec} (فوج 1)`,
        note: 'عمل مخبري (فوج 1)',
      });
      result.push({
        ...entry,
        id: `${entry.id}-grp2`,
        dateStr: d2,
        dayName: day2,
        time: t2,
        section: `${baseSec} (فوج 2)`,
        note: 'عمل مخبري (فوج 2)',
      });
    } else {
      result.push(entry);
    }
  }

  return result;
}

/**
 * عرض هرمي لمحتوى الدفتر اليومي:
 * - الميدان يكتب ولا يتكرر إلا إذا وجد ميدان جديد.
 * - نفس الشيء للمقطع، المورد، وتعلم المورد.
 * - أسبوع التعارف والصحة المدرسية والمعالجة البيداغوجية ليس لهما ميدان ولا مقطع.
 */
function buildHierarchicalContent(
  row: LogEntry,
  previous?: LogEntry
): string {
  return buildLogbookLessonContent(row, previous);
}

/**
 * البحث عن آخر حصة لنفس القسم ونفس المستوى بغض النظر عن حدود الأسابيع
 * حتى لا يتكرر الميدان والمقطع والمورد عند الانتقال من أسبوع لآخر
 */
const findPreviousComparableCurriculumRow = (allRows: LogEntry[], currentIndex: number, row: LogEntry): LogEntry | undefined => {
  const baseSection = getBaseSection(row.section);

  for (let i = currentIndex - 1; i >= 0; i--) {
    const candidate = allRows[i];
    if (
      candidate.level === row.level &&
      getBaseSection(candidate.section) === baseSection &&
      (!candidate.lessonType || candidate.lessonType === 'curriculum')
    ) {
      return candidate;
    }
  }
  return undefined;
};

const normalizeDailyLogbookRows = (
  savedRows: LogEntry[],
  _db?: any
): LogEntry[] => {
  return mergeConsecutiveGroupEntries(savedRows);
};

/** Keep teacher-entered or manually changed rows when regenerating the automatic sequence, strictly on or after startDate. */
const mergeGeneratedWithPreservedRows = (
  generatedRows: LogEntry[],
  savedRows: unknown,
  startDate?: string
): LogEntry[] => {
  if (!Array.isArray(savedRows)) return generatedRows;

  const rowKey = logbookRowKey;
  const merged = new Map<string, LogEntry>(generatedRows.map((row) => [rowKey(row), row]));

  const preservedRows = (savedRows as LogEntry[]).filter((row) => {
    if (!row) return false;
    if (startDate && !isLogbookRowOnOrAfter(row.dateStr || '', startDate)) return false;
    return isPreservedLogbookRow(row);
  });

  preservedRows.forEach((row) => {
    // A manual absence/change overrides the generated lesson at the same date, time and class.
    merged.set(rowKey(row), row);
  });

  return orderLogbookRowsByProgression(
    Array.from(merged.values()).filter((row) => {
      return !startDate || isLogbookRowOnOrAfter(row.dateStr || '', startDate);
    }),
    'progression'
  );
};

interface DailyLogbookAudit {
  duplicateRows: string[];
  missingHierarchy: string[];
  missingSource: string[];
  sourceMismatches: string[];
  duplicateActivities: string[];
}

const auditGeneratedDailyLogbook = (
  generatedRows: LogEntry[],
  db: Record<'1م' | '2م' | '3م' | '4م', CurriculumResourceItem[]>
): DailyLogbookAudit => {
  const duplicateRows: string[] = [];
  const missingHierarchy: string[] = [];
  const missingSource: string[] = [];
  const sourceMismatches: string[] = [];
  const duplicateActivities: string[] = [];
  const seenRows = new Set<string>();

  for (const row of generatedRows) {
    const rowKey = row.dateStr + '|' + row.time + '|' + row.section;
    if (seenRows.has(rowKey)) duplicateRows.push(rowKey);
    seenRows.add(rowKey);

    // إذا كانت الحصة غير منهجية (تعارف، صحة مدرسية، معالجة بيداغوجية، تقويم تشخيصي، عطلة)
    const isSpecialLesson =
      (row.lessonType && row.lessonType !== 'curriculum') ||
      !row.midan ||
      !row.maqta ||
      /تعارف|صحة|استقبال|معالجة|تشخيصي/.test(row.mawrid || '') ||
      /تعارف|صحة|استقبال|معالجة|تشخيصي/.test(row.content || '');

    if (isSpecialLesson) continue;

    if (!row.midan || !row.maqta || !row.mawrid || !row.ta3alom) {
      missingHierarchy.push(row.dateStr + ' ' + row.time + ' ' + row.section);
    }

    const activityTitles = Array.from(
      new Set((row.activitiesList || []).map((x) => String(x || '').trim()).filter(Boolean))
    ).slice(0, 2);
    if (activityTitles.length !== (row.activitiesList || []).filter(Boolean).slice(0, 2).length) {
      duplicateActivities.push(row.dateStr + ' ' + row.time + ' ' + row.section);
    }
    if (row.sourceActivityId && row.sourceActivityId2 && row.sourceActivityId === row.sourceActivityId2) {
      sourceMismatches.push(row.dateStr + ' ' + row.time + ' ' + row.section + ': معرف النشاط الأول والثاني متطابقان.');
    }

    const bank = db[row.level as '1م' | '2م' | '3م' | '4م'] || [];
    const resource =
      (row.sourceLearningUnitId
        ? bank.find((r) => r.sourceLearningUnitId === row.sourceLearningUnitId)
        : undefined) ||
      (row.sourceActivityId
        ? bank.find((r) => r.sourceActivityIds?.includes(row.sourceActivityId))
        : undefined) ||
      (row.sourceActivityId2
        ? bank.find((r) => r.sourceActivityIds?.includes(row.sourceActivityId2))
        : undefined) ||
      bank.find((r) =>
        r.midan === row.midan &&
        r.maqta === row.maqta &&
        r.mawrid === row.mawrid &&
        r.ta3alom === row.ta3alom
      ) ||
      (() => {
        const matches = bank.filter((r) =>
          (row.activitiesList || []).some((title) => r.activities.includes(title))
        );
        return matches.length === 1 ? matches[0] : undefined;
      })();

    if (!resource) {
      missingSource.push(row.dateStr + ' ' + row.time + ' ' + row.section);
      continue;
    }

    const hierarchyMatches =
      row.midan === resource.midan &&
      row.maqta === resource.maqta &&
      row.mawrid === resource.mawrid &&
      row.ta3alom === resource.ta3alom;

    if (!hierarchyMatches) {
      sourceMismatches.push(
        row.dateStr + ' ' + row.time + ' ' + row.section + ': بيانات الميدان/المقطع/المورد/تعلم المورد لا تطابق المصدر.'
      );
    }

    for (const title of activityTitles) {
      if (!resource.activities.includes(title)) {
        sourceMismatches.push(
          row.dateStr + ' ' + row.time + ' ' + row.section + ': نشاط غير موجود داخل تعلم المورد المرتبط.'
        );
      }
    }
  }

  return { duplicateRows, missingHierarchy, missingSource, sourceMismatches, duplicateActivities };
};


export function buildCurriculumDatabase(): Record<
  '1م' | '2م' | '3م' | '4م',
  CurriculumResourceItem[]
> {
  // يعتمد الدفتر الرقمي للأستاذ حصراً على ملفات التدرج البيداغوجي الأربعة المرفقة فقط
  return {
    '1م': LOGBOOK_PROGRESSIONS['1am'].map((u) => ({
      ...u,
      level: '1م',
      sourceLearningUnitId: u.id,
    })),
    '2م': LOGBOOK_PROGRESSIONS['2am'].map((u) => ({
      ...u,
      level: '2م',
      sourceLearningUnitId: u.id,
    })),
    '3م': LOGBOOK_PROGRESSIONS['3am'].map((u) => ({
      ...u,
      level: '3م',
      sourceLearningUnitId: u.id,
    })),
    '4م': LOGBOOK_PROGRESSIONS['4am'].map((u) => ({
      ...u,
      level: '4م',
      sourceLearningUnitId: u.id,
    })),
  };
}

export const DailyLogbook: React.FC<DailyLogbookProps> = ({
  selectedLevel,
  setSelectedLevel: _setSelectedLevel,
  config,
  setConfig,
  showToast,
  initialOpenTimetable = false,
}) => {
  // بيانات PDF القديمة تبقى متاحة للدفاتر المحفوظة؛ التوليد الجديد يستخدم التدرج السنوي.
  const CURRICULUM_DATABASE = useMemo(() => buildCurriculumDatabase(), []);

  const [wilaya, setWilaya] = useState<string>(config.directorate || '');
  const [school, setSchool] = useState<string>(config.schoolName || '');
  const [teacher, setTeacher] = useState<string>(config.teacherName || '');
  const notebookConfig = useMemo<MemoConfig>(() => ({
    ...config,
    teacherName: teacher || config.teacherName || '',
    schoolName: school || config.schoolName || '',
    directorate: wilaya || config.directorate || '',
  }), [config, teacher, school, wilaya]);
  const [subject, setSubject] = useState<string>('علوم الطبيعة والحياة');
  const [showSubjectInHeader, setShowSubjectInHeader] = useState<boolean>(true);
  const [showYearInHeader, setShowYearInHeader] = useState<boolean>(false);
  const {
    pendingError: pendingWordFontError,
    askFallbackChoice: askWordFallbackChoice,
    confirmFallback: confirmWordFallback,
    exportPdfInstead: exportWordPdfInstead,
    cancelFallback: cancelWordFallback,
  } = useDocxFontFallbackDialog();

  // Timetable grid rows with persistent loading
  const [gridRows, setGridRows] = useState<TimetableGridRow[]>(() => {
    try {
      const savedGrid = localStorage.getItem('algeria_sciences_timetable_grid');
      if (savedGrid) {
        const parsed = JSON.parse(savedGrid);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
      const item = localStorage.getItem('daftar_table_v2027');
      if (item) {
        const parsed = JSON.parse(item);
        if (parsed.gridRows && Array.isArray(parsed.gridRows) && parsed.gridRows.length > 0) {
          return parsed.gridRows;
        }
      }
    } catch {}
    return EMPTY_TIMETABLE_ROWS;
  });

  const [isTimetableModalOpen, setIsTimetableModalOpen] = useState<boolean>(Boolean(initialOpenTimetable));
  const [recalled1amBundle, setRecalled1amBundle] = useState<ActivityRecallBundle | null>(null);

  useEffect(() => {
    setIsTimetableModalOpen(Boolean(initialOpenTimetable));
  }, [initialOpenTimetable]);

  // Holidays with date ranges (من تاريخ إلى تاريخ)
  const [holidays, setHolidays] = useState<HolidayEntry[]>([]);
  const [newHolidayStartDate, setNewHolidayStartDate] = useState<string>('');
  const [newHolidayEndDate, setNewHolidayEndDate] = useState<string>('');
  const [newHolidayLabel, setNewHolidayLabel] = useState<string>('');
  const [newHolidayType, setNewHolidayType] = useState<CalendarEventType>('holiday');

  // Generation controls
  const [period, setPeriod] = useState<string>('أسبوع');
  const [storageLoaded, setStorageLoaded] = useState(false);
  const [annualWarnings, setAnnualWarnings] = useState<string[]>([]);
  const [sessionsPerActivity, setSessionsPerActivity] = useState<number>(() => {
    try {
      const item = localStorage.getItem('daftar_table_v2027');
      if (item) {
        const parsed = JSON.parse(item);
        if (parsed.sessionsPerActivity) return Number(parsed.sessionsPerActivity) || 1;
      }
    } catch {}
    return 1;
  });
  const [unitSessionsMap, setUnitSessionsMap] = useState<Record<string, number>>(() => {
    try {
      const item = localStorage.getItem('daftar_table_v2027');
      if (item) {
        const parsed = JSON.parse(item);
        if (parsed.unitSessionsMap && typeof parsed.unitSessionsMap === 'object') {
          return parsed.unitSessionsMap;
        }
      }
    } catch {}
    return {};
  });
  const [orientation, setOrientation] = useState<'portrait' | 'landscape'>('portrait');
  const [sessionSortMode, setSessionSortMode] = useState<LogbookSessionSortMode>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('daftar_table_v2027') || '{}');
      return saved.sessionSortMode === 'chronological' ? 'chronological' : 'progression';
    } catch {
      return 'progression';
    }
  });
  const [isSetupPanelOpen, setIsSetupPanelOpen] = useState<boolean>(false);
  const [pageTemplate, setPageTemplate] = useState<'standard' | 'teal'>(() => {
    try { return localStorage.getItem('logbook_page_template') === 'teal' ? 'teal' : 'standard'; } catch { return 'standard'; }
  });
  const SheetTemplate = pageTemplate === 'teal' ? TealLogSheetTemplate : DailyLogSheetTemplate;
  useEffect(() => { try { localStorage.setItem('logbook_page_template', pageTemplate); } catch {} }, [pageTemplate]);
  const pageDimensions = getPageDimensions(orientation);

  // تاريخ بداية الدفتر: يقرأ من بيانات الدفتر المولّدة صراحةً، أو من أحد أول أسبوع فعلي في التدرج للمستويات المسندة.
  const [startDate, setStartDate] = useState<string>(() => {
    try {
      const item = localStorage.getItem('daftar_table_v2027');
      if (item) {
        const parsed = JSON.parse(item);
        if (
          parsed.explicitlyGeneratedByUser_v2 === true &&
          typeof parsed.startDate === 'string' &&
          /^\d{4}-\d{2}-\d{2}$/.test(parsed.startDate)
        ) {
          return parsed.startDate;
        }
      }
    } catch {}
    return resolveProgressionAlignedStartDate({
      schoolYear: config.schoolYear || '2026-2027',
      gridRows,
    });
  });

  const [sequenceStartDate, setSequenceStartDate] = useState<string>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('daftar_table_v2027') || '{}');
      if (
        saved.explicitlyGeneratedByUser_v2 === true &&
        typeof saved.sequenceStartDate === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(saved.sequenceStartDate) &&
        typeof saved.startDate === 'string' &&
        saved.sequenceStartDate === saved.startDate
      ) {
        return saved.sequenceStartDate;
      }
      if (
        saved.explicitlyGeneratedByUser_v2 === true &&
        typeof saved.startDate === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(saved.startDate)
      ) {
        return saved.startDate;
      }
    } catch {}
    return startDate;
  });
  const [archivedRows, setArchivedRowsRaw] = useState<LogEntry[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('daftar_table_v2027') || '{}');
      const prevArchived = Array.isArray(saved.archivedRows) ? saved.archivedRows : [];
      const prevRows = Array.isArray(saved.rows) ? saved.rows : [];
      return collectPreservedRows(prevArchived, prevRows);
    } catch { return []; }
  });
  const setArchivedRows: React.Dispatch<React.SetStateAction<LogEntry[]>> = (action) => {
    setArchivedRowsRaw(previous => preserveApprovedJournalRows(previous, typeof action === 'function' ? action(previous) : action));
  };

  // لا تظهر صفحات الحصص اليومية إلا بعد ضغط الأستاذ صراحةً على زر التوليد.
  const [hasGeneratedPages, setHasGeneratedPages] = useState<boolean>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('daftar_table_v2027') || '{}');
      return Boolean(saved.explicitlyGeneratedByUser_v2 === true && Array.isArray(saved.rows) && saved.rows.length > 0);
    } catch {
      return false;
    }
  });

  // Exclusive end of the generated range, persisted even for a holiday-only week.
  const [generatedThrough, setGeneratedThrough] = useState<string>(() => {
    try {
      return getGeneratedThrough(startDate, JSON.parse(localStorage.getItem('daftar_table_v2027') || '{}'));
    } catch { return getGeneratedThrough(startDate, {}); }
  });

  // Generated Daily Log Entries — تبقى فارغة قبل التوليد اليدوي؛ تظهر الصفحتان 1 و2 فقط.
  const [rows, setRowsRaw] = useState<LogEntry[]>(() => {
    try {
      const item = localStorage.getItem('daftar_table_v2027');
      if (item) {
        const parsed = JSON.parse(item);
        if (
          parsed.explicitlyGeneratedByUser_v2 === true &&
          parsed.logbookDataVersion === LOGBOOK_DATA_VERSION &&
          Array.isArray(parsed.rows)
        ) {
          const effectiveStart = typeof parsed.startDate === 'string' && parsed.startDate ? parsed.startDate : startDate;
          const normalized = normalizeDailyLogbookRows(
            effectiveStart ? parsed.rows.filter((r: LogEntry) => isLogbookRowOnOrAfter(r.dateStr || '', effectiveStart)) : parsed.rows,
            CURRICULUM_DATABASE
          );
          if (effectiveStart) {
            return normalized.filter((r) => isLogbookRowOnOrAfter(r.dateStr || '', effectiveStart));
          }
          return normalized;
        }
      }
    } catch {}
    return [];
  });
  const setRows: React.Dispatch<React.SetStateAction<LogEntry[]>> = (action) => {
    setRowsRaw(previous => preserveApprovedJournalRows(previous, typeof action === 'function' ? action(previous) : action));
  };

  const [undoSnapshot, setUndoSnapshot] = useState<{
    rows: LogEntry[];
    archivedRows: LogEntry[];
    hasGeneratedPages: boolean;
    startDate: string;
    generatedThrough: string;
    label: string;
  } | null>(null);

  const saveUndoSnapshot = (label: string) => {
    setUndoSnapshot({
      rows: rows.map((r) => ({ ...r })),
      archivedRows: archivedRows.map((r) => ({ ...r })),
      hasGeneratedPages,
      startDate,
      generatedThrough,
      label,
    });
  };

  const handleUndo = () => {
    if (!undoSnapshot) return;
    setRows(undoSnapshot.rows);
    setArchivedRows(undoSnapshot.archivedRows);
    setHasGeneratedPages(undoSnapshot.hasGeneratedPages);
    setStartDate(undoSnapshot.startDate);
    setSequenceStartDate(undoSnapshot.startDate);
    setGeneratedThrough(undoSnapshot.generatedThrough);
    const undoneLabel = undoSnapshot.label;
    setUndoSnapshot(null);
    showToast(`تم التراجع عن: ${undoneLabel}.`);
  };

  const handleUpdateLogbookRow = (rowId: string, updates: Partial<LogEntry>) => {
    setRows(current => current.map(row => row.id === rowId ? { ...row, ...updates, manualEdited: true } : row));
  };

  /** حذف حصة يدوية أضافها الأستاذ فقط؛ الحصص المولّدة من التدرج لا تُحذف حفاظاً على التسلسل. */
  const handleDeleteManualLesson = (rowId: string) => {
    const target = rows.find((row) => row.id === rowId);
    if (!target) return;
    if (target.journal?.status === 'approved') { showToast('أنشئ نسخة تصحيح للحصة المعتمدة.'); return; }
    saveUndoSnapshot('حذف حصة يدوية');
    setRows((current) => current.filter((row) => row.id !== rowId));
    setArchivedRows((current) => current.filter(row => row.id !== rowId));
    showToast('تم حذف الحصة اليدوية من الدفتر.');
  };

  // Modals & UI States
  const [isAddLessonModalOpen, setIsAddLessonModalOpen] = useState(false);
  const [editingRowId, setEditingRowId] = useState<string | null>(null);
  const [customPhrases, setCustomPhrases] = useState<string[]>(() => readCustomPhrases());
  const [customPhraseDraft, setCustomPhraseDraft] = useState('');
  const [editingCustomPhrase, setEditingCustomPhrase] = useState<string | null>(null);
  const [editingCustomPhraseValue, setEditingCustomPhraseValue] = useState('');
  const [correctionElementDraft, setCorrectionElementDraft] = useState('');
  const [showAllTrackerRows, setShowAllTrackerRows] = useState(false);
  const [manualLessonDate, setManualLessonDate] = useState(startDate || getDefaultNotebookStartDate(config.schoolYear || '2026-2027'));
  // أزرار إضافة/حذف الفترات مخفية افتراضياً؛ تُظهر عند الحاجة فقط لتبقى الشبكة نظيفة.
  const [isPeriodsEditable, setIsPeriodsEditable] = useState(false);
  const [manualLessonTime, setManualLessonTime] = useState(ALL_PERIODS[0]);
  const [manualLessonSection, setManualLessonSection] = useState('');
  const [manualLessonStatus, setManualLessonStatus] = useState<ManualLessonStatus>('normal');
  const [manualLessonContent, setManualLessonContent] = useState('');
  const [manualLessonNote, setManualLessonNote] = useState('');
  // البنية الكاملة للحصة اليدوية (الميدان ← المقطع ← المورد ← المشكلة ← الأنشطة ← التقويم ← الواجب)
  const [manualLessonLevel, setManualLessonLevel] = useState<'1م' | '2م' | '3م' | '4م'>('1م');
  const [manualLessonMidan, setManualLessonMidan] = useState('');
  const [manualLessonMaqta, setManualLessonMaqta] = useState('');
  const [manualLessonMawrid, setManualLessonMawrid] = useState('');
  const [manualLessonTa3alom, setManualLessonTa3alom] = useState('');
  const [manualLessonMoshkila, setManualLessonMoshkila] = useState('');
  const [manualLessonActivities, setManualLessonActivities] = useState<string[]>(['']);
  const [manualLessonEvaluation, setManualLessonEvaluation] = useState<string[]>([]);
  const [manualLessonHomework, setManualLessonHomework] = useState('');
  const [manualLessonCorrectionElements, setManualLessonCorrectionElements] = useState<string[]>([]);
  const [manualLessonEvaluationResult, setManualLessonEvaluationResult] = useState('');

  const resetManualLessonFields = () => {
    setManualLessonStatus('normal');
    setManualLessonContent('');
    setManualLessonNote('');
    setManualLessonLevel('1م');
    setManualLessonMidan('');
    setManualLessonMaqta('');
    setManualLessonMawrid('');
    setManualLessonTa3alom('');
    setManualLessonMoshkila('');
    setManualLessonActivities(['']);
    setManualLessonEvaluation([]);
    setManualLessonHomework('');
    setManualLessonCorrectionElements([]);
    setManualLessonEvaluationResult('');
    setCorrectionElementDraft('');
  };

  const closeManualLessonModal = () => {
    setIsAddLessonModalOpen(false);
    setEditingRowId(null);
  };

  const openNewManualLesson = () => {
    resetManualLessonFields();
    setEditingRowId(null);
    setManualLessonDate(startDate || getDefaultNotebookStartDate(config.schoolYear || '2026-2027'));
    setManualLessonTime(ALL_PERIODS[0]);
    setManualLessonSection('');
    setIsAddLessonModalOpen(true);
  };

  const openManualLessonEditor = (row: LogEntry) => {
    const text = `${row.content || ''} ${row.note || ''}`;
    let status: ManualLessonStatus = 'normal';
    if (row.lessonType === 'correction') status = 'correction';
    else if (row.attendance === 'غياب الأستاذ' || text.includes('لم ينجز بسبب غياب الأستاذ')) status = 'teacher_absent';
    else if (row.attendance === 'غياب التلاميذ' || text.includes('غياب التلاميذ')) status = 'students_absent';
    else if (text.includes('لم ينجز بسبب إجراء فرض')) status = 'exam';
    else if (text.includes('لم ينجز بسبب إجراء اختبار') || text.includes('لم ينجز بسبب إجراء إختبار')) status = 'test';
    else if (text.includes('الحصة غير مكتملة') || text.includes('لم يُستكمل')) status = 'not_completed';

    const sourceActivities = row.activitiesList?.length ? [...row.activitiesList] : [];
    const freeText = row.manualContent?.trim() || (!sourceActivities.length ? row.content || '' : '');
    const level = (['1م', '2م', '3م', '4م'].includes(row.level) ? row.level : detectLevelFromSection(row.section)) as '1م' | '2م' | '3م' | '4م' | undefined;
    setEditingRowId(row.id);
    setManualLessonDate(row.dateStr.match(/\d{4}-\d{2}-\d{2}/)?.[0] || startDate || getDefaultNotebookStartDate(config.schoolYear || '2026-2027'));
    setManualLessonTime(row.time || ALL_PERIODS[0]);
    setManualLessonSection(row.section || '');
    setManualLessonLevel(level || '1م');
    setManualLessonStatus(status);
    setManualLessonContent(freeText);
    setManualLessonNote(manualNoteWithoutStatus(row.note));
    setManualLessonMidan(row.midan || '');
    setManualLessonMaqta(row.maqta || '');
    setManualLessonMawrid(row.mawrid || '');
    setManualLessonTa3alom(row.ta3alom || '');
    setManualLessonMoshkila(row.moshkila || '');
    setManualLessonActivities(sourceActivities.length ? sourceActivities : ['']);
    setManualLessonEvaluation([...(row.evaluationItems || [])]);
    setManualLessonHomework(row.homework || '');
    setManualLessonCorrectionElements([...(row.correctionElements || [])]);
    setManualLessonEvaluationResult(row.evaluationResult || '');
    setIsAddLessonModalOpen(true);
  };

  const handleAddManualLesson = () => {
    const existingRow = editingRowId ? rows.find((row) => row.id === editingRowId) : undefined;
    if (editingRowId && !existingRow) {
      closeManualLessonModal();
      return;
    }
    if (!manualLessonDate || !manualLessonSection.trim()) {
      showToast('يرجى تحديد تاريخ الحصة والقسم.');
      return;
    }
    if (startDate && manualLessonDate < startDate) {
      showToast('لا يمكن إضافة حصة قبل تاريخ بداية الدفتر.');
      return;
    }
    const isNonCurriculumStatus = manualLessonStatus === 'teacher_absent' || manualLessonStatus === 'students_absent' || manualLessonStatus === 'exam' || manualLessonStatus === 'test';
    const requiresContent = manualLessonStatus === 'normal' || manualLessonStatus === 'changed' || manualLessonStatus === 'not_completed';
    if (requiresContent && !manualLessonContent.trim() && !manualLessonTa3alom.trim() && !manualLessonActivities.some((a) => a.trim())) {
      showToast('يرجى إدخال محتوى الحصة أو اختيار المورد التعلمي.');
      return;
    }
    if (manualLessonStatus === 'correction' && !manualLessonContent.trim() && !manualLessonCorrectionElements.length && !manualLessonEvaluationResult.trim()) {
      showToast('يرجى إدخال عناصر التصحيح أو نتيجة التقويم.');
      return;
    }

    const date = new Date(`${manualLessonDate}T12:00:00`);
    const specialContent: Record<string, string> = {
      teacher_absent: 'لم ينجز بسبب غياب الأستاذ.',
      exam: 'لم ينجز بسبب إجراء فرض.',
      test: 'لم ينجز بسبب إجراء اختبار.',
    };
    const activitiesList = manualLessonActivities.map((a) => a.trim()).filter(Boolean);
    const freeText = manualLessonContent.trim();
    const statusContent = manualLessonStatus === 'teacher_absent' || manualLessonStatus === 'exam' || manualLessonStatus === 'test'
      ? specialContent[manualLessonStatus]
      : manualLessonStatus === 'students_absent'
        ? 'غياب التلاميذ'
        : freeText || (activitiesList.length === 1 ? activitiesList[0] : '');
    const isManualRow = existingRow ? String(existingRow.id).startsWith('manual-') : true;
    const automaticStatusNote = manualLessonStatus === 'normal' && !isManualRow ? '' : MANUAL_STATUS_LABELS[manualLessonStatus];
    const note = [automaticStatusNote, manualLessonNote.trim()].filter(Boolean).join(' — ');
    const entry: LogEntry = {
      ...(existingRow || {}),
      id: existingRow?.id || `manual-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      dayName: JS_DAY_NAMES[date.getDay()] || '',
      dateStr: manualLessonDate,
      time: manualLessonTime,
      section: manualLessonSection.trim(),
      level: manualLessonLevel || detectLevelFromSection(manualLessonSection) || selectedLevel?.replace('am', 'م') || '1م',
      content: statusContent,
      // Free text is kept separate from the structured fields.  It is no
      // longer an early return that hides the rest of the lesson.
      manualContent: isNonCurriculumStatus ? undefined : freeText || undefined,
      note,
      attendance: manualLessonStatus === 'teacher_absent' ? 'غياب الأستاذ' : manualLessonStatus === 'students_absent' ? 'غياب التلاميذ' : undefined,
      lessonType: manualLessonStatus === 'teacher_absent' || manualLessonStatus === 'students_absent'
        ? 'health'
        : manualLessonStatus === 'exam' || manualLessonStatus === 'test'
          ? 'assessment'
          : manualLessonStatus === 'correction'
            ? 'correction'
            : undefined,
      midan: isNonCurriculumStatus ? undefined : manualLessonMidan.trim() || undefined,
      maqta: isNonCurriculumStatus ? undefined : manualLessonMaqta.trim() || undefined,
      mawrid: isNonCurriculumStatus ? undefined : manualLessonMawrid.trim() || undefined,
      ta3alom: isNonCurriculumStatus ? undefined : manualLessonTa3alom.trim() || undefined,
      moshkila: isNonCurriculumStatus ? undefined : manualLessonMoshkila.trim() || undefined,
      activitiesList: isNonCurriculumStatus ? undefined : activitiesList.length ? activitiesList : undefined,
      evaluationItems: isNonCurriculumStatus ? undefined : manualLessonEvaluation.length ? manualLessonEvaluation : undefined,
      homework: isNonCurriculumStatus ? undefined : manualLessonHomework.trim() || undefined,
      correctionElements: manualLessonStatus === 'correction' && manualLessonCorrectionElements.length ? Array.from(new Set(manualLessonCorrectionElements.map((c) => c.trim()).filter(Boolean))) : undefined,
      evaluationResult: manualLessonStatus === 'correction' && manualLessonEvaluationResult.trim() ? manualLessonEvaluationResult.trim() : undefined,
      completionStatus: isNonCurriculumStatus
        ? 'postponed'
        : existingRow?.completionStatus === 'postponed' && manualLessonStatus === 'normal'
          ? 'scheduled'
          : existingRow?.completionStatus || 'scheduled',
      manualEdited: true,
    };

    if (existingRow) {
      setRows((current) => current.map((row) => row.id === existingRow.id ? { ...row, ...entry, id: row.id, manualEdited: true } : row));
    } else {
      setRows((current) => {
        // Status changes made from the add dialog update the matching slot;
        // ordinary manual lessons remain separate unless explicitly changed.
        const shouldUpdateExisting = manualLessonStatus !== 'normal';
        const existingIndex = shouldUpdateExisting ? current.findIndex((row) => logbookRowKey(row) === logbookRowKey(entry)) : -1;
        if (existingIndex >= 0) {
          const updated = [...current];
          const existing = updated[existingIndex];
          updated[existingIndex] = { ...existing, ...entry, id: existing.id, manualEdited: true };
          return orderLogbookRowsByProgression(updated, sessionSortMode);
        }
        return orderLogbookRowsByProgression([...current, entry], sessionSortMode);
      });
    }
    setHasGeneratedPages(true);
    closeManualLessonModal();
    showToast(existingRow ? 'تم حفظ التعديل البنيوي للحصة في الدفتر.' : manualLessonStatus === 'normal' ? 'تمت إضافة الحصة إلى الدفتر وحفظها تلقائياً.' : 'تم تسجيل التغيير/الغياب. إذا وُجدت حصة مطابقة تم تحديثها بدلاً من تكرارها.');
  };

  const [isElementsModalOpen, setIsElementsModalOpen] = useState<boolean>(false);
  const [modalFilterLevel, setModalFilterLevel] = useState<string>('assigned');
  const [isPreviewModalOpen, setIsPreviewModalOpen] = useState<boolean>(false);
  const [showBooklet, setShowBooklet] = useState<boolean>(false);
  const [previewMode, setPreviewMode] = useState<"all" | "single">("all");
  const [previewZoom, setPreviewZoom] = useState<number>(85);
  const [showEmptyWarning, setShowEmptyWarning] = useState<boolean>(false);
  const [userAlert, setUserAlert] = useState<string | null>(null);

  // Quick Lesson Picker for individual rows
  const [activePickerRowId, setActivePickerRowId] = useState<string | null>(null);

  const displayUserAlert = (msg: string) => {
    setUserAlert(msg);
    setTimeout(() => setUserAlert(null), 3500);
  };

  // Load saved state from localStorage (with recoverable backup of legacy logbook-only records)
  const loadFromStorage = () => {
    try { runLogbookPurgeOnce(localStorage); } catch { /* التنظيف لا يمنع تحميل الدفتر */ }
    const OLD_KEYS_TO_REMOVE = [
      'daftar_table',
      'daftar_table_v1',
      'daftar_table_v2',
    ];
    const backupBundle: Record<string, any> = {};
    for (const oldKey of OLD_KEYS_TO_REMOVE) {
      try {
        const raw = localStorage.getItem(oldKey);
        if (raw) {
          backupBundle[oldKey] = JSON.parse(raw);
          localStorage.removeItem(oldKey);
        }
      } catch {}
    }

    const item = localStorage.getItem('daftar_table_v2027');
    if (item) {
      try {
        const parsed = JSON.parse(item);
        if (parsed.logbookDataVersion !== LOGBOOK_DATA_VERSION) {
          backupBundle['daftar_table_v2027'] = parsed;
        }
        if (Object.keys(backupBundle).length > 0 && !localStorage.getItem('daftar_logbook_legacy_backup_v1')) {
          try {
            localStorage.setItem(
              'daftar_logbook_legacy_backup_v1',
              JSON.stringify({ backedUpAt: new Date().toISOString(), keys: backupBundle })
            );
          } catch {}
        }

        if (parsed.wilaya) setWilaya(parsed.wilaya);
        if (parsed.school) setSchool(parsed.school);
        if (parsed.teacher) setTeacher(parsed.teacher);
        if (parsed.subject !== undefined) setSubject(parsed.subject);
        if (parsed.showSubjectInHeader !== undefined) setShowSubjectInHeader(parsed.showSubjectInHeader);
        if (parsed.showYearInHeader !== undefined) setShowYearInHeader(parsed.showYearInHeader);
        if (parsed.holidays && Array.isArray(parsed.holidays)) {
          const normalized: HolidayEntry[] = parsed.holidays.map((h: any, idx: number) => ({
            id: h.id || `h-${idx}`,
            startDate: h.startDate || h.date || '',
            endDate: h.endDate || h.startDate || h.date || '',
            label: h.label || 'عطلة',
            type: h.type || 'holiday',
          })).filter((h: HolidayEntry) => !!h.startDate);
          if (normalized.length > 0) setHolidays(normalized);
        }

        const restoredSessionsPerActivity = parsed.sessionsPerActivity ? (Number(parsed.sessionsPerActivity) || 1) : sessionsPerActivity;
        if (parsed.sessionsPerActivity) {
          setSessionsPerActivity(restoredSessionsPerActivity);
        }
        const restoredUnitSessionsMap =
          parsed.unitSessionsMap && typeof parsed.unitSessionsMap === 'object'
            ? parsed.unitSessionsMap
            : unitSessionsMap;
        if (parsed.unitSessionsMap && typeof parsed.unitSessionsMap === 'object') {
          setUnitSessionsMap(parsed.unitSessionsMap);
        }

        let effectiveGrid = gridRows;
        if (parsed.gridRows && Array.isArray(parsed.gridRows)) {
          const valid: TimetableGridRow[] = [];
          const seen = new Set<string>();
          for (const row of parsed.gridRows) {
            if (!row.time || !isValidSchoolPeriod(row.time)) continue;
            if (seen.has(row.time)) continue;
            seen.add(row.time);
            const cleanCells = { ...row.cells };
            delete cleanCells['السبت'];
            valid.push({ ...row, cells: cleanCells });
          }
          if (valid.length > 0) {
            valid.sort((a, b) => getTimeRank(a.time) - getTimeRank(b.time));
            setGridRows(valid);
            effectiveGrid = valid;
          }
        }

        const wasExplicitlyGenerated = Boolean(parsed.explicitlyGeneratedByUser_v2 === true);
        const alignedDefaultStart = resolveProgressionAlignedStartDate({
          schoolYear: config.schoolYear || '2026-2027',
          gridRows: effectiveGrid,
        });
        const restoredStartDate =
          wasExplicitlyGenerated &&
          typeof parsed.startDate === 'string' &&
          /^\d{4}-\d{2}-\d{2}$/.test(parsed.startDate)
            ? parsed.startDate
            : alignedDefaultStart;
        const restoredSequenceStartDate =
          wasExplicitlyGenerated &&
          typeof parsed.sequenceStartDate === 'string' &&
          /^\d{4}-\d{2}-\d{2}$/.test(parsed.sequenceStartDate)
            ? parsed.sequenceStartDate
            : restoredStartDate;
        const alignedSequenceStartDate = restoredSequenceStartDate === restoredStartDate ? restoredSequenceStartDate : restoredStartDate;

        setStartDate(restoredStartDate);
        setSequenceStartDate(alignedSequenceStartDate);
        const preservedManual = collectPreservedRows(
          Array.isArray(parsed.archivedRows) ? parsed.archivedRows : [],
          Array.isArray(parsed.rows) ? parsed.rows : []
        );
        setArchivedRows(preservedManual);
        setGeneratedThrough(getGeneratedThrough(restoredStartDate, wasExplicitlyGenerated ? parsed : {}));
        if (parsed.orientation === 'portrait' || parsed.orientation === 'landscape') setOrientation(parsed.orientation);
        if (parsed.sessionSortMode === 'progression' || parsed.sessionSortMode === 'chronological') {
          setSessionSortMode(parsed.sessionSortMode);
        }

        if (wasExplicitlyGenerated && Array.isArray(parsed.rows) && parsed.rows.length > 0) {
          if (parsed.logbookDataVersion === LOGBOOK_DATA_VERSION) {
            const normalized = normalizeDailyLogbookRows(
              restoredStartDate ? parsed.rows.filter((r: LogEntry) => isLogbookRowOnOrAfter(r.dateStr || '', restoredStartDate)) : parsed.rows,
              CURRICULUM_DATABASE
            );
            const filtered = restoredStartDate ? normalized.filter((r) => isLogbookRowOnOrAfter(r.dateStr || '', restoredStartDate)) : normalized;
            setRows(orderLogbookRowsByProgression(filtered, parsed.sessionSortMode === 'chronological' ? 'chronological' : 'progression'));
            setHasGeneratedPages(filtered.length > 0);
          } else {
            const generatedRows = generateAnnualLogbookWeek({
              startDate: restoredStartDate,
              gridRows: effectiveGrid,
              holidays: parsed.holidays || holidays,
              plan: readAnnualPlan(config.schoolYear || '2026-2027'),
              schoolYear: config.schoolYear || '2026-2027',
            }).rows;
            const fresh = mergeGeneratedWithPreservedRows(generatedRows, parsed.rows, restoredStartDate);
            setRows(fresh);
            setHasGeneratedPages(fresh.length > 0);
          }
        } else {
          // قبل ضغط الأستاذ على التوليد لا تُعرض صفحات الحصص؛ تبقى الصفحتان 1 و2 فقط.
          setRows([]);
          setHasGeneratedPages(false);
        }
      } catch {
        // ignore malformed storage
      }
    } else if (Object.keys(backupBundle).length > 0 && !localStorage.getItem('daftar_logbook_legacy_backup_v1')) {
      try {
        localStorage.setItem(
          'daftar_logbook_legacy_backup_v1',
          JSON.stringify({ backedUpAt: new Date().toISOString(), keys: backupBundle })
        );
      } catch {}
    }
  };

  useEffect(() => {
    loadFromStorage();
    setStorageLoaded(true);
    const handleSync = (event: Event) => {
      if ((event as CustomEvent).detail?.type === 'logbook') loadFromStorage();
    };
    window.addEventListener('firebase-sync-complete', handleSync);
    return () => window.removeEventListener('firebase-sync-complete', handleSync);
  }, []);

  // Save to localStorage on change
  useEffect(() => {
    if (!storageLoaded) return;
    const filteredRows = hasGeneratedPages
      ? (startDate ? rows.filter((r) => isLogbookRowOnOrAfter(r.dateStr || '', startDate)) : rows)
      : [];
    const dataToSave = {
      logbookDataVersion: LOGBOOK_DATA_VERSION,
      explicitlyGeneratedByUser_v2: hasGeneratedPages && filteredRows.length > 0,
      wilaya,
      school,
      teacher,
      subject,
      showSubjectInHeader,
      showYearInHeader,
      gridRows,
      holidays,
      rows: filteredRows,
      archivedRows: collectPreservedRows(archivedRows, rows.filter(r => r.journal?.status === 'approved')),
      sequenceStartDate,
      startDate,
      generatedThrough,
      period,
      sessionsPerActivity,
      unitSessionsMap,
      orientation,
      sessionSortMode,
    };
    localStorage.setItem('daftar_table_v2027', JSON.stringify(dataToSave));
    if ((window as any).syncToCloud) {
      (window as any).syncToCloud('logbook', dataToSave);
    }
  }, [wilaya, school, teacher, subject, config.schoolYear, showSubjectInHeader, showYearInHeader, gridRows, holidays, rows, hasGeneratedPages, startDate, period, sessionsPerActivity, unitSessionsMap, orientation, sessionSortMode, storageLoaded, archivedRows, sequenceStartDate, generatedThrough]);

  // Keyboard navigation for preview modal
  useEffect(() => {
    if (!isPreviewModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsPreviewModalOpen(false);
      if (e.key === '+' || e.key === '=') setPreviewZoom((z) => Math.min(150, z + 10));
      if (e.key === '-' || e.key === '_') setPreviewZoom((z) => Math.max(50, z - 10));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isPreviewModalOpen]);

  // اكتشاف المستويات المسندة للأستاذ آلياً من جدول استعمال الزمن
  const assignedLevels = useMemo<('1م' | '2م' | '3م' | '4م')[]>(() => {
    const levelsSet = new Set<string>();
    gridRows.forEach((row) => {
      WEEK_DAYS.forEach((day) => {
        const sec = row.cells[day]?.trim();
        if (sec) {
          const lvl = detectLevelFromSection(sec);
          if (lvl) levelsSet.add(lvl);
        }
      });
    });
    if (levelsSet.size === 0 && config.assignedClasses && config.assignedClasses.length > 0) {
      config.assignedClasses.forEach(sec => {
        const lvl = detectLevelFromSection(sec);
        if (lvl) levelsSet.add(lvl);
      });
    }
    return Array.from(levelsSet).sort() as any;
  }, [gridRows, config.assignedClasses]);

  // الأقسام الفرعية المسندة بالتفصيل
  const assignedSectionsList = useMemo<string[]>(() => {
    const secSet = new Set<string>();
    gridRows.forEach((row) => {
      WEEK_DAYS.forEach((day) => {
        const sec = row.cells[day]?.trim();
        if (sec) secSet.add(sec);
      });
    });
    if (secSet.size > 0) return Array.from(secSet).sort();
    if (config.assignedClasses && config.assignedClasses.length > 0) {
      return [...config.assignedClasses].sort();
    }
    return [];
  }, [gridRows, config.assignedClasses]);

  const levelColors: Record<string, string> = {
    '1م': 'border-emerald-200 bg-emerald-50 text-emerald-800',
    '2م': 'border-blue-200 bg-blue-50 text-blue-800',
    '3م': 'border-amber-200 bg-amber-50 text-amber-800',
    '4م': 'border-rose-200 bg-rose-50 text-rose-800',
  };

  const levelStats = useMemo(() => {
    return assignedLevels.map((level) => {
      const slots = gridRows.reduce((sum, row) =>
        sum + WEEK_DAYS.filter((day) => detectLevelFromSection(row.cells[day] || '') === level).length, 0
      );
      const sections = new Set<string>();
      gridRows.forEach((row) => WEEK_DAYS.forEach((day) => {
        const value = row.cells[day];
        if (value && detectLevelFromSection(value) === level) {
          sections.add(value.trim().replace(/\s*\(?(?:فوج|ف|فـ|g|grp|group)\s*\d+\)?\s*/gi, '').trim());
        }
      }));
      return { level, slots, sections: sections.size };
    });
  }, [assignedLevels, gridRows]);

  // Structured Timetable lookup مع دمج الحصص التي تضم نفس القسم (مثل فوج 1 وفوج 2)
  const timetableSchedule = useMemo(() => {
    const sched: Record<string, { id: string; time: string; section: string; level: '1م' | '2م' | '3م' | '4م' | null }[]> = {
      الأحد: [],
      الإثنين: [],
      الثلاثاء: [],
      الأربعاء: [],
      الخميس: [],
    };

    WEEK_DAYS.forEach((day) => {
      // 1. جمع الحصص لهذا اليوم مرتبة زمنياً
      const rawSessions: Array<{ time: string; section: string; level: '1م' | '2م' | '3م' | '4م' | null; baseSection: string; groupNum?: string; rawGroup?: string }> = [];

      [...gridRows]
        .sort((a, b) => getTimeRank(a.time) - getTimeRank(b.time))
        .forEach((row) => {
          const sec = row.cells[day]?.trim();
          if (!sec) return;
          const level = detectLevelFromSection(sec);
          const { baseSection, groupNum, rawGroup } = extractGroupInfo(sec);
          rawSessions.push({
            time: row.time,
            section: sec,
            level,
            baseSection,
            groupNum,
            rawGroup,
          });
        });

      // 2. دمج الحصص التابعة لنفس القسم (مثل: من 8:00 إلى 9:00 ف1 و 9:00 إلى 10:00 ف2) في خانة واحدة
      const mergedList: Array<{ id: string; time: string; section: string; level: '1م' | '2م' | '3م' | '4م' | null }> = [];
      const visited = new Set<number>();

      for (let i = 0; i < rawSessions.length; i++) {
        if (visited.has(i)) continue;
        const current = rawSessions[i];
        visited.add(i);

        // البحث عن حصة شريكة لنفس القسم في نفس اليوم
        let partnerIndex = -1;
        for (let j = i + 1; j < rawSessions.length; j++) {
          if (visited.has(j)) continue;
          const candidate = rawSessions[j];
          if (candidate.baseSection === current.baseSection && candidate.level === current.level) {
            partnerIndex = j;
            break;
          }
        }

        if (partnerIndex !== -1) {
          const partner = rawSessions[partnerIndex];
          visited.add(partnerIndex);

          const grpA = current.groupNum || (current.rawGroup ? current.rawGroup.replace(/\D/g, '') : '1');
          const grpB = partner.groupNum || (partner.rawGroup ? partner.rawGroup.replace(/\D/g, '') : '2');
          const isGroupSplit = !!current.groupNum || !!partner.groupNum || !!current.rawGroup || !!partner.rawGroup || current.section.includes('ف') || partner.section.includes('ف');

          let mergedTime = '';
          let mergedSection = '';

          if (isGroupSplit) {
            // التوقيت يكتب كما هو: 08:00 - 09:00 (ف1) / 09:00 - 10:00 (ف2)
            mergedTime = `${current.time} (ف${grpA}) / ${partner.time} (ف${grpB})`;
            mergedSection = `${current.baseSection} (فوج 1 + فوج 2)`;
          } else {
            mergedTime = `${current.time} / ${partner.time}`;
            mergedSection = current.baseSection;
          }

          mergedList.push({
            id: `merged-${day}-${i}-${partnerIndex}`,
            time: mergedTime,
            section: mergedSection,
            level: current.level,
          });
        } else {
          mergedList.push({
            id: `single-${day}-${i}`,
            time: current.time,
            section: current.section,
            level: current.level,
          });
        }
      }

      sched[day] = mergedList;
    });

    return sched;
  }, [gridRows]);

  // دالة فحص العطل عبر التواريخ (تاريخ البداية والنهاية)
  const isDateInHoliday = (dateStr: string): boolean => {
    return holidays.some((h) => {
      const start = h.startDate;
      const end = h.endDate || h.startDate;
      return dateStr >= start && dateStr <= end;
    });
  };

  const formatPageNumberLabel = (pgIdx: number, total: number) =>
    `صفحة ${pgIdx + 1} من ${total} - 🇩🇿`;



  // Generate selected calendar period window. Existing weeks are never replaced when appending.
  const generateAndApplyLogbook = (
    targetStartDate: string,
    targetPeriod: string = period,
    targetSessionsPerActivity: number = sessionsPerActivity,
    targetGrid: TimetableGridRow[] = gridRows,
    targetSequenceStart: string = sequenceStartDate || targetStartDate,
    targetUnitSessionsMap: Record<string, number> = unitSessionsMap,
    reset = false,
  ): LogEntry[] => {
    if (!targetStartDate) return [];
    const isGridEmpty = targetGrid.every((r) => Object.values(r.cells || {}).every((cell: any) => !cell || !String(cell).trim()));
    if (isGridEmpty) {
      setAnnualWarnings(['أدخل الأقسام في جدول استعمال الزمن قبل التوليد.']);
      return [];
    }
    const effectiveGrid = targetGrid;
    const effectivePeriod = targetPeriod || 'أسبوع';
    const end = getLogbookPeriodEnd(targetStartDate, effectivePeriod);
    const existing = reset ? [] : rows;
    const result = generateAnnualLogbookWeek({
      startDate: targetStartDate,
      gridRows: effectiveGrid,
      holidays,
      plan: readAnnualPlan(config.schoolYear || '2026-2027'),
      schoolYear: config.schoolYear || '2026-2027',
      period: effectivePeriod,
      repeatLast: readJournalStore().settings.repeatLast,
    });
    const fresh = annotateJournalRows(result.rows);
    setAnnualWarnings(result.warnings);
    const archive = collectPreservedRows(archivedRows, rows);
    setArchivedRows(archive);
    const retained = existing.filter(row => {
      const dates: string[] = row.dateStr.match(/\d{4}-\d{2}-\d{2}/g) || [];
      if (result.warnings.length && !fresh.some(item => logbookRowKey(item) === logbookRowKey(row))) return true;
      return dates.length > 0 && dates.every(date => date < targetStartDate || date >= end);
    });
    const manual = reset
      ? archive.filter((row) => isLogbookRowOnOrAfter(row.dateStr || '', targetStartDate))
      : preservedRowsInPeriod(archive, targetStartDate, effectivePeriod);
    const combined = mergeGeneratedWithPreservedRows([...retained, ...fresh], manual, reset ? targetStartDate : startDate);
    setRows(combined);
    setGeneratedThrough(reset ? end : (end > generatedThrough ? end : generatedThrough));
    return fresh;
  };

  // إعادة تنظيم الحصص اللاحقة عند تمديد درس أو تأجيل حصة
  const handleReorganizeRow = (
    anchorRowId: string,
    options: { extraSessionsForUnit?: number; newStatus?: 'scheduled' | 'in_progress' | 'completed' | 'postponed' }
  ) => {
    handleUpdateLogbookRow(anchorRowId, { completionStatus: options.newStatus || 'scheduled' });
    showToast(options.newStatus === 'postponed' ? 'تم تأشير الحصة مؤجلة؛ لا تُرحّل تلقائياً لأن توزيعها مرتبط بأسبوع التدرج السنوي.' : 'تم تحديث حالة الحصة');
  };

  // توليد نافذة أسبوعية أو فترة محددة من التدرج السنوي لكل مستوى (عند الضغط الصريح على زر التوليد فقط)
  const handleGenerateSmartLogbook = () => {
    if (!startDate) {
      displayUserAlert('يرجى تحديد تاريخ بداية الدفتر أولاً.');
      return;
    }
    const editedCount = rows.filter(isPreservedLogbookRow).length;
    if (
      hasGeneratedPages &&
      editedCount > 0 &&
      !window.confirm(`يوجد ${editedCount} حصة معدلة يدوياً أو خاصة. ستتم إعادة توليد الحصص الآلية فقط مع الاحتفاظ بتعديلاتك اليدوية (يمكنك التراجع بعد ذلك). هل تريد المتابعة؟`)
    ) {
      return;
    }
    saveUndoSnapshot(hasGeneratedPages ? 'إعادة توليد الدفتر' : 'توليد الدفتر');
    let effectiveStart = startDate;
    let fresh = generateAndApplyLogbook(effectiveStart, period, sessionsPerActivity, gridRows, effectiveStart, unitSessionsMap, true);
    if (fresh.length === 0) {
      const alignedFirstWeek = resolveProgressionAlignedStartDate({
        schoolYear: config.schoolYear || '2026-2027',
        gridRows,
      });
      // إذا كان تاريخ الدخول المختار قبل أول أسبوع فعلي في تدرج المستويات المسندة (مثلاً 1م يبدأ 2026-09-27)، نضبط البداية لأول أسبوع فعلي في التدرج.
      if (alignedFirstWeek && effectiveStart < alignedFirstWeek) {
        effectiveStart = alignedFirstWeek;
        setStartDate(alignedFirstWeek);
        setSequenceStartDate(alignedFirstWeek);
        fresh = generateAndApplyLogbook(alignedFirstWeek, period, sessionsPerActivity, gridRows, alignedFirstWeek, unitSessionsMap, true);
      }
    }
    if (fresh.length > 0) {
      setHasGeneratedPages(true);
      showToast(`تم توليد الدفتر حسب التدرجات انطلاقاً من ${effectiveStart} (${fresh.length} حصة) بنجاح 🇩🇿`);
      setTimeout(() => {
        document.getElementById('pages-start')?.scrollIntoView({ behavior: 'smooth' });
      }, 100);
    } else {
      showToast('لا توجد حصص في هذه الفترة. تحقق من استعمال الزمن أو العطل، أو اختر أسبوعاً آخر.');
    }
  };

  const handleGenerateNextWeek = () => {
    if (!startDate || !generatedThrough) return;
    if (gridRows.every(r => Object.values(r.cells || {}).every(cell => !String(cell || '').trim()))) {
      setAnnualWarnings(['أدخل الأقسام في جدول استعمال الزمن قبل التوليد.']);
      return;
    }
    const next = generatedThrough;
    const fresh = generateAndApplyLogbook(next, period, sessionsPerActivity, gridRows, sequenceStartDate || startDate);
    setHasGeneratedPages(true);
    showToast(fresh.length
      ? `تمت إضافة الأسبوع من ${next} (${fresh.length} حصة) مرتبة حسب التدرج مع الحفاظ على الأسابيع السابقة.`
      : `لا توجد حصص في الأسبوع من ${next}؛ تم حفظ الأسبوع ويمكن متابعة الأسبوع التالي.`);
  };

  // Explicitly refresh generated slots without discarding manual edits or unmatched old data.
  const handleSyncAnnualPlan = () => {
    if (!startDate || !generatedThrough) return;
    if (!hasGeneratedPages) {
      showToast('قم بتوليد الدفتر أولاً ثم استخدم المزامنة عند تعديل التدرج السنوي.');
      return;
    }
    if (!window.confirm('تحديث الحصص المولّدة من التدرج السنوي؟ ستبقى التعديلات اليدوية والحصص غير المطابقة كما هي.')) return;
    saveUndoSnapshot('مزامنة مع التدرج السنوي');
    const plan = readAnnualPlan(config.schoolYear || '2026-2027');
    const updated: LogEntry[] = [];
    const warnings = new Set<string>();
    let cursor = startDate;
    for (let i = 0; cursor < generatedThrough && i < 104; i++) {
      const result = generateAnnualLogbookWeek({ startDate: cursor, gridRows, holidays, plan, schoolYear: config.schoolYear || '2026-2027' });
      updated.push(...result.rows);
      result.warnings.forEach(warning => warnings.add(warning));
      cursor = getLogbookPeriodEnd(cursor, 'أسبوع');
    }
    if (cursor < generatedThrough) warnings.add('تم تحديث أول 104 أسابيع فقط؛ تحقق من نطاق الدفتر المحفوظ.');
    const archive = collectPreservedRows(archivedRows, rows);
    setArchivedRows(archive);
    setRows(orderLogbookRowsByProgression(mergeAnnualSynchronizedRows(rows, updated), sessionSortMode));
    setAnnualWarnings([...warnings]);
    showToast(`تمت مزامنة ${updated.length} خانة مطابقة مع التدرج السنوي، مع الاحتفاظ بالتعديلات اليدوية.`);
  };

  // لا نولّد صفحات الحصص تلقائياً عند التصدير؛ قبل التوليد تُصدَّر الصفحة الأولى والثانية فقط.
  const ensureRowsForExport = (): LogEntry[] => {
    return hasGeneratedPages ? orderedRows : [];
  };

  // حفظ استعمال الزمن في التخزين المحلي وتحديث الأقسام المسندة في إعدادات الأستاذ
  const handleSaveTimetable = () => {
    try {
      // 1. حفظ شبكة استعمال الزمن في التخزين المحلي
      localStorage.setItem('algeria_sciences_timetable_grid', JSON.stringify(gridRows));
      
      try {
        const stored = localStorage.getItem('daftar_table_v2027');
        const parsed = stored ? JSON.parse(stored) : {};
        parsed.gridRows = gridRows;
        parsed.logbookDataVersion = LOGBOOK_DATA_VERSION;
        localStorage.setItem('daftar_table_v2027', JSON.stringify(parsed));
      } catch {}

      // 2. استخراج الأقسام المسندة وتحديث إعدادات الأستاذ
      const secSet = new Set<string>();
      gridRows.forEach(row => {
        WEEK_DAYS.forEach(day => {
          const val = row.cells[day]?.trim();
          if (val) secSet.add(val);
        });
      });
      const newSections = Array.from(secSet).sort();

      if (setConfig) {
        setConfig(prev => {
          const updated = {
            ...prev,
            assignedClasses: newSections,
            weeklyHours: totalFilledTimetableSlots,
          };
          try {
            sessionStorage.setItem('algeria_sciences_session_config_v3', JSON.stringify(updated));
          } catch {}
          return updated;
        });
      }

      // 3. التزامن السحابي عند توفره
      if ((window as any).syncToCloud) {
        (window as any).syncToCloud('timetable', {
          gridRows,
          assignedSections: newSections,
          weeklyHours: totalFilledTimetableSlots,
        });
      }

      showToast(`💾 تم حفظ استعمال الزمن بنجاح وتثبيت ${newSections.length} أقسام مسندة (${totalFilledTimetableSlots} حصة/ساعة أسبوعياً)`);
    } catch (err) {
      console.error(err);
      showToast('حدث خطأ أثناء حفظ استعمال الزمن');
    }
  };

  // تصدير جدول استعمال الزمن كملف Word رسمي مستقل
  const handleExportTimetableWord = async () => {
    const runExport = async (allowFallback: boolean) => {
      showToast('جاري تصدير استعمال الزمن كملف Word...');
      const blob = await generateTimetableDocx(
        gridRows,
        notebookConfig,
        assignedLevels,
        assignedSectionsList,
        { allowFallback }
      );
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
        a.download = `استعمال-الزمن-الاسبوعي-${notebookConfig.teacherName || 'الاستاذ'}.docx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => window.URL.revokeObjectURL(url), 10000);
      showToast(
        allowFallback
          ? '⚠️ تم تصدير استعمال الزمن بخط بديل لعدم تضمين الخط'
          : '✅ تم تصدير جدول استعمال الزمن كملف Word بنجاح'
      );
    };

    try {
      await runExport(false);
    } catch (err) {
      if (err instanceof DocxFontEmbedError) {
        const choice = await askWordFallbackChoice(err);
        if (choice === 'fallback') {
          try {
            await runExport(true);
          } catch (fallbackErr) {
            console.error(fallbackErr);
            showToast('تعذر تصدير استعمال الزمن كملف Word');
          }
        } else if (choice === 'pdf') {
          await handleExportTimetablePdf();
        } else {
          showToast('تم إلغاء تصدير Word');
        }
        return;
      }
      console.error(err);
      showToast('تعذر تصدير استعمال الزمن كملف Word');
    }
  };

  // تصدير جدول استعمال الزمن كملف PDF
  const handleExportTimetablePdf = async () => {
    try {
      showToast('جاري تصدير استعمال الزمن PDF...');
      if (!isTimetableModalOpen) {
        setIsTimetableModalOpen(true);
        await new Promise(resolve => setTimeout(resolve, 350));
      }
      const el = document.getElementById('official-printable-timetable');
      if (!el) throw new Error('تعذر العثور على وثيقة استعمال الزمن');

      const { jsPDF } = await import('jspdf');

      const canvas = await safeHtml2Canvas(el, {
        scale: 2,
        useCORS: true,
        backgroundColor: '#ffffff',
      });
      const imgData = canvas.toDataURL('image/png');
      const pdf = new jsPDF({
        orientation: 'landscape',
        unit: 'mm',
        format: 'a4',
      });
      pdf.addImage(imgData, 'PNG', 0, 0, 297, 210);
      pdf.save(`استعمال-الزمن-الاسبوعي-${config.teacherName || 'الاستاذ'}.pdf`);
      showToast('✅ تم تحميل جدول استعمال الزمن PDF بنجاح');
    } catch (err) {
      console.error(err);
      showToast('تعذر تصدير استعمال الزمن PDF');
    }
  };

  // طباعة جدول استعمال الزمن مباشرة
  const handlePrintTimetable = () => {
    setIsTimetableModalOpen(true);
    setTimeout(() => {
      window.print();
    }, 400);
  };

  // تفعيل تصدير Word للدفتر اليومي (يصدّر الصفحتين 1 و2 قبل التوليد، وكامل الدفتر بعد التوليد)
  const handleExportWord = async () => {
    const activeRows = ensureRowsForExport();

    const runExport = async (allowFallback: boolean) => {
      showToast('جاري تصدير الدفتر كملف Word قابل للتعديل...');
      const exportRows = activeRows;
      const exportPages = visiblePaginatedA4Pages.length > 0 ? visiblePaginatedA4Pages : undefined;
      const blob = await generateLogbookDocx(
        exportRows,
        notebookConfig,
        gridRows,
        holidays,
        assignedLevels,
        orientation,
        exportPages,
        pageTemplate,
        { allowFallback, frontPageCount: 2 }
      );
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `الدفتر-اليومي-${notebookConfig.teacherName || 'الاستاذ'}-${orientation === 'landscape' ? 'أفقي' : 'عمودي'}.docx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => window.URL.revokeObjectURL(url), 10000);
      showToast(
        allowFallback
          ? '⚠️ تم تصدير الدفتر بخط بديل لعدم تضمين الخط'
          : '✅ تم تصدير الدفتر كملف Word قابل للتعديل بنجاح'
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
            showToast('تعذر تصدير Word');
          }
        } else if (choice === 'pdf') {
          await handleExportPdf();
        } else {
          showToast('تم إلغاء تصدير Word');
        }
        return;
      }
      console.error(error);
      showToast('تعذر تصدير Word');
    }
  };

  // تفعيل طباعة الدفتر اليومي
  const handlePrintLogbook = async () => {
    try {
      setShowEmptyWarning(false);
      if (!isPreviewModalOpen || previewMode !== 'all') {
        setPreviewMode('all');
        setPreviewZoom(100);
        setIsPreviewModalOpen(true);
      }

      // الانتظار حتى يستقر عرض كافة صفحات الدفتر في الـ DOM
      let renderedPages: HTMLElement[] = [];
      let stableCount = 0;
      let lastCount = -1;
      for (let i = 0; i < 60; i++) {
        await new Promise((resolve) => setTimeout(resolve, 80));
        const modalContainer = document.querySelector('.print-preview-root .preview-scroll');
        const currentPages = modalContainer
          ? Array.from(modalContainer.querySelectorAll<HTMLElement>('[data-preview-export-page="true"]'))
          : [];
        if (currentPages.length >= 2) {
          if (currentPages.length === lastCount) {
            stableCount++;
            if (stableCount >= 2) {
              renderedPages = currentPages;
              break;
            }
          } else {
            lastCount = currentPages.length;
            stableCount = 0;
          }
        }
      }

      if (document.fonts?.ready) await document.fonts.ready;
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

      if (renderedPages.length === 0) {
        // إذا تعذر جلبها من المعاينة نحاول من الصفحة الرئيسية
        const fallbackPages = Array.from(document.querySelectorAll<HTMLElement>('[data-preview-export-page="true"]'));
        if (fallbackPages.length === 0) {
          throw new Error('لم يتم العثور على صفحات الدفتر للطباعة');
        }
      }

      window.print();
    } catch (error) {
      console.error(error);
      showToast('تعذر فتح الطباعة');
    }
  };

  // تفعيل تصدير PDF للدفتر اليومي
  const handleExportPdf = async () => {
    try {
      showToast('جاري تحضير صفحات الدفتر اليومي للتصدير...');
      if (!isPreviewModalOpen || previewMode !== 'all') {
        setPreviewMode('all');
        setIsPreviewModalOpen(true);
      }

      let pages: HTMLElement[] = [];
      let stableCount = 0;
      let lastCount = -1;
      for (let i = 0; i < 60; i++) {
        await new Promise((resolve) => setTimeout(resolve, 80));
        const modalContainer = document.querySelector('.print-preview-root .preview-scroll');
        const currentPages = modalContainer
          ? Array.from(modalContainer.querySelectorAll<HTMLElement>('[data-preview-export-page="true"]'))
          : [];
        if (currentPages.length >= 2) {
          if (currentPages.length === lastCount) {
            stableCount++;
            if (stableCount >= 2) {
              pages = currentPages;
              break;
            }
          } else {
            lastCount = currentPages.length;
            stableCount = 0;
          }
        }
      }

      if (document.fonts?.ready) await document.fonts.ready;
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

      if (pages.length === 0) {
        const fallbackPages = Array.from(document.querySelectorAll<HTMLElement>('[data-preview-export-page="true"]'));
        if (fallbackPages.length > 0) {
          pages = fallbackPages;
        } else {
          throw new Error('لم يتم العثور على صفحات الدفتر لتصدير PDF');
        }
      }

      await generatePreviewMatchPdf(pages, orientation, (current, total) => {
        showToast(`جاري تصدير الصفحة ${current} من ${total}...`);
      });
      showToast(`✅ تم تصدير جميع صفحات الدفتر اليومي (${pages.length} صفحة) كملف PDF بنجاح`);
    } catch (error) {
      console.error(error);
      showToast('تعذر تصدير PDF للدفتر اليومي');
    }
  };

  const orderedRows = useMemo(
    () => (hasGeneratedPages ? orderLogbookRowsByProgression(rows, sessionSortMode) : []),
    [rows, hasGeneratedPages, sessionSortMode]
  );

  const paginatedA4Pages = useMemo<LogbookA4Page<LogEntry>[]>(() => {
    if (!hasGeneratedPages || orderedRows.length === 0) return [];
    return paginateLogbookEntries({
      rows: orderedRows,
      orientation,
      template: pageTemplate,
      buildContent: buildHierarchicalContent,
      findPreviousComparable: findPreviousComparableCurriculumRow,
      getWeekKey: getSchoolWeekKey,
    });
  }, [hasGeneratedPages, orderedRows, orientation, pageTemplate]);

  const visiblePaginatedA4Pages = paginatedA4Pages;
  const paginatedPages = useMemo(() => visiblePaginatedA4Pages.map((p) => p.rows), [visiblePaginatedA4Pages]);
  // The opening and timetable sheets are part of the same numbered document.
  const notebookTotalPages = visiblePaginatedA4Pages.length + 2;
  const pickerRow = activePickerRowId ? rows.find((row) => row.id === activePickerRowId) : undefined;
  const pickerLevel = pickerRow?.level
    ? `${pickerRow.level.charAt(0)}am` as '1am' | '2am' | '3am' | '4am'
    : (config.level || '1am');

  const levelDistributionSummary = useMemo(() => {
    const counts: Record<string, number> = {};
    rows.forEach((r) => {
      counts[r.level] = (counts[r.level] || 0) + 1;
    });
    // نعرض فقط المستويات المسندة التي توجد في الحصص
    return (
      assignedLevels
        .map((lvl) => `${lvl} (${counts[lvl] || 0} حصة)`)
        .join(' • ') || '—'
    );
  }, [rows, assignedLevels]);

  const totalFilledTimetableSlots = useMemo(() => {
    let count = 0;
    gridRows.forEach((row) =>
      WEEK_DAYS.forEach((day) => {
        if (row.cells[day]?.trim()) count++;
      })
    );
    return count;
  }, [gridRows]);

  // Timetable row modifications
  const handleCellChange = (rowId: string, day: string, value: string) => {
    setGridRows((prev) =>
      prev.map((r) => (r.id === rowId ? { ...r, cells: { ...r.cells, [day]: value } } : r))
    );
  };

  const handleTimeChange = (rowId: string, newTime: string, shiftType: 'morning' | 'afternoon') => {
    if (!isValidSchoolPeriod(newTime)) {
      displayUserAlert('الفترة محجوزة للراحة - الصباح 08-12 والمساء 13:30-17:30');
      return;
    }
    if (shiftType === 'morning' && !isMorningTime(newTime)) {
      displayUserAlert('الفترة محجوزة للراحة - الصباح 08-12 والمساء 13:30-17:30');
      return;
    }
    if (shiftType === 'afternoon' && !isAfternoonTime(newTime)) {
      displayUserAlert('الفترة محجوزة للراحة - الصباح 08-12 والمساء 13:30-17:30');
      return;
    }
    if (gridRows.some((r) => r.time === newTime && r.id !== rowId)) {
      displayUserAlert(`التوقيت ${newTime} موجود مسبقاً`);
      return;
    }
    setGridRows((prev) => prev.map((r) => (r.id === rowId ? { ...r, time: newTime } : r)));
  };

  const handleAddMorningRow = () => {
    const existing = new Set(gridRows.map((r) => r.time));
    const available = MORNING_PERIODS.find((t) => !existing.has(t));
    if (!available) {
      displayUserAlert('جميع فترات الصباح (08:00-12:00) ممتلئة');
      return;
    }
    const newRow: TimetableGridRow = {
      id: Math.random().toString(36).slice(2, 7),
      time: available,
      cells: createEmptyDayCells(),
    };
    setGridRows((prev) => [...prev, newRow].sort((a, b) => getTimeRank(a.time) - getTimeRank(b.time)));
    showToast('تمت إضافة فترة صباحية');
  };

  const handleAddAfternoonRow = () => {
    const existing = new Set(gridRows.map((r) => r.time));
    const available = AFTERNOON_PERIODS.find((t) => !existing.has(t));
    if (!available) {
      displayUserAlert('جميع فترات المساء (13:30-17:30) ممتلئة');
      return;
    }
    const newRow: TimetableGridRow = {
      id: Math.random().toString(36).slice(2, 7),
      time: available,
      cells: createEmptyDayCells(),
    };
    setGridRows((prev) => [...prev, newRow].sort((a, b) => getTimeRank(a.time) - getTimeRank(b.time)));
    showToast('تمت إضافة فترة مسائية');
  };

  const handleDeleteGridRow = (rowId: string) => {
    setGridRows((prev) => prev.filter((r) => r.id !== rowId));
  };

  const handleClearGrid = () => {
    setGridRows((prev) => prev.map((r) => ({ ...r, cells: createEmptyDayCells() })));
    showToast('تم مسح الجدول');
  };

  const handleAutoFillGrid = () => {
    setGridRows(
      AUTO_FILLED_TIMETABLE_ROWS.map((r) => ({
        ...r,
        id: Math.random().toString(36).slice(2, 6) + r.id,
      })).sort((a, b) => getTimeRank(a.time) - getTimeRank(b.time))
    );
    showToast('تمت التعبئة التلقائية للجدول بجميع المستويات');
  };

  // إسناد سريع لمستوى محدد (مثلاً أستاذ يدرس 1م و 4م فقط)
  const handleQuickAssignPreset = (presetLevels: ('1م' | '2م' | '3م' | '4م')[]) => {
    const updated = gridRows.map((row) => {
      const newCells = { ...row.cells };
      WEEK_DAYS.forEach((day) => {
        const curSec = newCells[day]?.trim();
        if (curSec) {
          const lvl = detectLevelFromSection(curSec);
          if (lvl && !presetLevels.includes(lvl)) {
            newCells[day] = ''; // مسح الأقسام غير المسندة
          }
        }
      });
      return { ...row, cells: newCells };
    });
    setGridRows(updated);
    showToast(`تم ضبط الأقسام المسندة: ${presetLevels.join(' و ')}`);
  };

  const handleResetDefaultGrid = () => {
    setGridRows(
      EMPTY_TIMETABLE_ROWS.map((r) => ({
        ...r,
        id: Math.random().toString(36).slice(2, 6) + r.id,
      })).sort((a, b) => getTimeRank(a.time) - getTimeRank(b.time))
    );
    showToast('تمت استعادة الجدول الافتراضي');
  };

  const handleAddHoliday = () => {
    if (!newHolidayStartDate) {
      displayUserAlert('يرجى تحديد تاريخ بداية العطلة أو المناسبة');
      return;
    }
    const end = newHolidayEndDate || newHolidayStartDate;
    if (end < newHolidayStartDate) {
      displayUserAlert('تاريخ النهاية يجب أن يكون بعد تاريخ البداية');
      return;
    }
    const defaultLabel =
      newHolidayType === 'test'
        ? 'فرض محروس'
        : newHolidayType === 'exam'
        ? 'اختبار فصلي'
        : newHolidayType === 'official_exam'
        ? 'امتحان رسمي'
        : 'عطلة رسمية';

    setHolidays((prev) =>
      [...prev, {
        id: Math.random().toString(36).slice(2, 7),
        startDate: newHolidayStartDate,
        endDate: end,
        label: newHolidayLabel.trim() || defaultLabel,
        type: newHolidayType,
      }].sort((a, b) => a.startDate.localeCompare(b.startDate))
    );
    setNewHolidayStartDate('');
    setNewHolidayEndDate('');
    setNewHolidayLabel('');
    showToast('تمت إضافة المناسبة بنجاح');
  };

  const handleLoadOfficialCalendar = () => {
    const yearMatch = (config.schoolYear || '2026-2027').match(/(20\d{2})/);
    const startYear = yearMatch ? Number(yearMatch[1]) : 2026;
    const nextYear = startYear + 1;

    const officialEvents: HolidayEntry[] = [
      { id: 'hol-autumn', startDate: `${startYear}-10-27`, endDate: `${startYear}-11-03`, label: 'عطلة الخريف', type: 'holiday' },
      { id: 'test-trim1', startDate: `${startYear}-11-10`, endDate: `${startYear}-11-14`, label: 'فروض الفصل الأول', type: 'test' },
      { id: 'exam-trim1', startDate: `${startYear}-12-01`, endDate: `${startYear}-12-05`, label: 'اختبارات الفصل الأول', type: 'exam' },
      { id: 'hol-winter', startDate: `${startYear}-12-19`, endDate: `${nextYear}-01-04`, label: 'عطلة الشتاء', type: 'holiday' },
      { id: 'test-trim2', startDate: `${nextYear}-02-08`, endDate: `${nextYear}-02-12`, label: 'فروض الفصل الثاني', type: 'test' },
      { id: 'exam-trim2', startDate: `${nextYear}-03-01`, endDate: `${nextYear}-03-05`, label: 'اختبارات الفصل الثاني', type: 'exam' },
      { id: 'hol-spring', startDate: `${nextYear}-03-19`, endDate: `${nextYear}-04-05`, label: 'عطلة الربيع', type: 'holiday' },
      { id: 'test-trim3', startDate: `${nextYear}-04-26`, endDate: `${nextYear}-04-30`, label: 'فروض الفصل الثالث', type: 'test' },
      { id: 'exam-trim3', startDate: `${nextYear}-05-24`, endDate: `${nextYear}-05-28`, label: 'اختبارات الفصل الثالث / شهادة BEM', type: 'exam' },
    ];

    setHolidays(officialEvents);
    showToast('✅ تم تحميل الرزنامة الرسمية (العطل، الفروض، والاختبارات) بنجاح');
  };

  const calculateOptimalFitZoom = (targetOrientation: 'portrait' | 'landscape' = orientation) => {
    if (typeof window === 'undefined') return 85;
    const screenW = window.innerWidth;
    const targetPx = targetOrientation === 'landscape' ? 1123 : 794;
    const availableW = screenW < 640 ? screenW - 24 : screenW < 1024 ? screenW - 48 : screenW - 96;
    const calculated = Math.floor((availableW / targetPx) * 100);
    return Math.min(100, Math.max(30, calculated));
  };

  const handleOpenPreview = (mode: 'all' | 'single') => {
    setPreviewMode(mode);
    setPreviewZoom(calculateOptimalFitZoom());
    setIsPreviewModalOpen(true);
    setShowEmptyWarning(false);
  };


  const previewPagesToDisplay = useMemo(() => {
    if (previewMode === 'single') return paginatedPages.slice(0, 1);
    return paginatedPages;
  }, [paginatedPages, previewMode]);

  const morningRows = useMemo(
    () => gridRows.filter((r) => isMorningTime(r.time)).sort((a, b) => getTimeRank(a.time) - getTimeRank(b.time)),
    [gridRows]
  );
  const afternoonRows = useMemo(
    () => gridRows.filter((r) => isAfternoonTime(r.time)).sort((a, b) => getTimeRank(a.time) - getTimeRank(b.time)),
    [gridRows]
  );

  const renderLunchBreakRow = (key: string) => (
    <tr key={key} className="bg-[#fff6df]">
      <td
        colSpan={6}
        className="border border-amber-200 text-center py-1 text-[10px] font-extrabold text-amber-800 tracking-wide"
      >
        <span className="inline-flex items-center gap-1.5">
          <span>🍽️</span> استراحة الغداء 12:00 - 13:30 - فترة راحة
        </span>
      </td>
    </tr>
  );

  // الصفحة الافتتاحية (الصفحة الأولى): دمج معلومات الصفحتين الأولى والثانية
  // السابقتين في صفحة واحدة دون فقدان أي معلومة — المؤسسة والأستاذ والمادة
  // والمستويات والأقسام والسنة الدراسية وتاريخ البداية والتوقيعات والختم.
  const renderNotebookIntroPage = (isPreview = false) => {
    const totalAssignedHours = levelStats.reduce((sum, item) => sum + item.slots, 0);

    return (
      <div
        id={isPreview ? "preview-page-intro" : "page-intro"}
        data-preview-export-page="true"
        className={isPreview ? "print-page notebook-intro-page page-sheet page-sheet--logbook-intro-preview overflow-hidden mx-auto mb-6 flex flex-col justify-between" : "print-page notebook-intro-page page-sheet page-sheet--logbook-intro overflow-hidden mx-auto mb-6 flex flex-col justify-between"}
        style={{ width: `${pageDimensions.w}mm`, height: `${pageDimensions.h}mm`, minHeight: `${pageDimensions.h}mm`, maxWidth: '100%' }}
        dir="rtl"
      >
        <div>
          {/* Top Algerian Flag Ribbon */}
          <FlagRibbon className="h-1.5" />

          <div className="px-6 sm:px-8 pt-3.5">
            {/* Header with Science Graphics and Official Republic text */}
            <div className="flex items-center justify-between pb-2 border-b-2 border-[#bfdaf8]">
              <ScienceHeaderRight compact />
              <div className="text-center px-3 space-y-0.5">
                <div className="text-[13px] font-extrabold text-zinc-900 flex items-center justify-center gap-1.5">
                  <span>🇩🇿</span> الجمهورية الجزائرية الديمقراطية الشعبية <span>🇩🇿</span>
                </div>
                <div className="text-[11.5px] font-extrabold text-[#1a5aa8]">وزارة التربية الوطنية</div>
                <div className="text-[10.5px] font-bold text-zinc-600">
                  مديرية التربية لولاية {wilaya || '—'} • متوسطة: {school || '—'}
                </div>
              </div>
              <ScienceHeaderLeft compact />
            </div>

            {/* Title Banner */}
            <div className="my-3 text-center">
              <div className="inline-block bg-gradient-to-r from-[#1a5aa8] via-[#1f6fc9] to-[#1a5aa8] text-white px-8 py-2 rounded-2xl shadow-sm border border-[#61a5ec]">
                <h1 className="text-[22px] font-black tracking-tight leading-tight">الدفتر اليومي للأستاذ</h1>
                <div className="text-[12px] font-bold opacity-95 mt-0.5 flex items-center justify-center gap-2">
                  <span>علوم الطبيعة والحياة</span>
                  <span>◆</span>
                  <span>مرحلة التعليم المتوسط</span>
                </div>
              </div>
              <div className="mt-1.5 text-[10.5px] font-bold text-zinc-500">
                وثيقة بيداغوجية رسمية معتمدة لتدوين ومتابعة سير الحصص وفق التدرج السنوي
              </div>
            </div>

            {/* Teacher and School Info Cards (merged from the former two pages) */}
            <div className="grid grid-cols-2 gap-2.5 max-w-[175mm] mx-auto text-[11px]">
              <div className="rounded-xl border border-[#bfdaf8] bg-[#eff6fe] px-3 py-2 flex items-center justify-between shadow-2xs">
                <span className="font-bold text-[#1a5aa8]">الأستاذ(ة):</span>
                <span className="font-extrabold text-zinc-900">{teacher || '—'}</span>
              </div>
              <div className="rounded-xl border border-[#bfdaf8] bg-[#eff6fe] px-3 py-2 flex items-center justify-between shadow-2xs">
                <span className="font-bold text-[#1a5aa8]">المتوسطة:</span>
                <span className="font-extrabold text-zinc-900">{school || '—'}</span>
              </div>
              <div className="rounded-xl border border-[#bfdaf8] bg-[#eff6fe] px-3 py-2 flex items-center justify-between shadow-2xs">
                <span className="font-bold text-[#1a5aa8]">المديرية الولائية:</span>
                <span className="font-extrabold text-zinc-900">ولاية {wilaya || '—'}</span>
              </div>
              <div className="rounded-xl border border-[#bfdaf8] bg-[#eff6fe] px-3 py-2 flex items-center justify-between shadow-2xs">
                <span className="font-bold text-[#1a5aa8]">السنة الدراسية:</span>
                <span className="font-extrabold text-zinc-900 font-mono">{config.schoolYear || '2026-2027'}</span>
              </div>
              <div className="rounded-xl border border-[#bfdaf8] bg-[#eff6fe] px-3 py-2 flex items-center justify-between shadow-2xs">
                <span className="font-bold text-[#1a5aa8]">المادة:</span>
                <span className="font-extrabold text-zinc-900">{showSubjectInHeader && subject ? subject : 'علوم الطبيعة والحياة'}</span>
              </div>
              <div className="rounded-xl border border-[#bfdaf8] bg-[#eff6fe] px-3 py-2 flex items-center justify-between shadow-2xs">
                <span className="font-bold text-[#1a5aa8]">تاريخ بداية الدفتر:</span>
                <span className="font-extrabold text-zinc-900 font-mono">{startDate || '—'}</span>
              </div>
              <div className="col-span-2 rounded-xl border-[1.5px] border-[#1f6fc9] bg-[#e1f0fa] px-3 py-2 flex items-center justify-between shadow-2xs">
                <span className="font-extrabold text-[#1a5aa8]">المستويات المسندة:</span>
                <div className="flex gap-1.5 flex-wrap">
                  {assignedLevels.length > 0 ? (
                    assignedLevels.map((lvl) => (
                      <span key={lvl} className="bg-white border border-[#1f6fc9] text-[#1a5aa8] px-2.5 py-0.5 rounded-full font-black text-[10.5px] shadow-2xs">
                        {lvl}
                      </span>
                    ))
                  ) : (
                    <span className="text-zinc-500 font-bold">لم تُحدد بعد</span>
                  )}
                </div>
              </div>
              <div className="col-span-2 rounded-xl border border-[#bfdaf8] bg-[#eff6fe] px-3 py-2 flex items-center justify-between shadow-2xs">
                <span className="font-bold text-[#1a5aa8]">الأقسام المسندة:</span>
                <span className="font-extrabold text-zinc-900 text-[10px] leading-relaxed text-left">
                  {assignedSectionsList.length > 0 ? assignedSectionsList.join(' • ') : '—'}
                </span>
              </div>
            </div>

            {/* Timetable summary */}
            <div className="max-w-[175mm] mx-auto mt-3.5">
              <div className="flex items-center justify-between mb-1.5">
                <div className="text-[11px] font-black text-zinc-800">ملخص الحجم الساعي الأسبوعي للمستويات المسندة:</div>
                <div className="text-[9.5px] font-bold text-[#1a5aa8] bg-[#eff6fe] border border-[#bfdaf8] px-2 py-0.5 rounded-full">
                  {totalAssignedHours} حصة/ساعة أسبوعياً
                </div>
              </div>
              <div className="grid grid-cols-4 gap-2">
                {levelStats.map((item) => (
                  <div key={item.level} className={`rounded-xl border px-2 py-1.5 text-center ${levelColors[item.level] || 'border-zinc-200 bg-zinc-50 text-zinc-700'}`}>
                    <div className="text-[13.5px] font-black">{item.level}</div>
                    <div className="text-[9.5px] font-bold mt-0.5">{item.slots} ساعة/أسبوع</div>
                    <div className="text-[8.5px] mt-0.5">{item.sections} قسم</div>
                  </div>
                ))}
              </div>
            </div>

            {/* Official Signatures Row (from the former cover page) */}
            <div className="max-w-[175mm] mx-auto mt-3.5 grid grid-cols-4 gap-2 text-[9.5px] text-center items-center">
              <div className="border border-dashed border-zinc-300 rounded-lg p-1.5 bg-[#f8fafc]">
                <div className="font-bold text-zinc-800">توقيع الأستاذ(ة)</div>
                <div className="mt-3 border-t border-dashed border-zinc-400 h-4" />
              </div>
              <div className="border border-dashed border-[#bfdaf8] rounded-lg p-1 bg-[#eff6fe] flex flex-col items-center justify-center">
                <div className="font-bold text-[#1a5aa8] text-[9px] mb-0.5">الختم الرسمي للأستاذ</div>
                <TeacherOfficialStamp config={notebookConfig} size="sm" sizeMm={15} />
              </div>
              <div className="border border-dashed border-zinc-300 rounded-lg p-1.5 bg-[#f8fafc]">
                <div className="font-bold text-zinc-800">تأشيرة السيد المدير</div>
                <div className="mt-3 border-t border-dashed border-zinc-400 h-4" />
              </div>
              <div className="border border-dashed border-zinc-300 rounded-lg p-1.5 bg-[#f8fafc]">
                <div className="font-bold text-zinc-800">تأشيرة السيد المفتش</div>
                <div className="mt-3 border-t border-dashed border-zinc-400 h-4" />
              </div>
            </div>
          </div>
        </div>

        {/* Footer with botanical ornaments and numbering */}
        <div className="px-8 pb-3 shrink-0">
          <div className="flex items-center justify-between border-t border-zinc-200 pt-2">
            <CornerLeaves compact />
            <div className="text-center text-[9.5px] text-zinc-500 space-y-0.5">
              <div>دفتر بيداغوجي لتدوين محتوى الدرس وسير الحصص اليومية وفق التدرج الرسمي</div>
              <div className="inline-block bg-[#eff6fe] border border-[#bfdaf8] text-[#1a5aa8] px-3 py-0.5 rounded-full font-bold">
                الصفحة الافتتاحية — صفحة 1 من {notebookTotalPages} 🇩🇿
              </div>
            </div>
            <CornerLeaves flip={true} compact />
          </div>

          <div className="h-1 flex shrink-0 mt-2 -mx-8">
            <div className="flex-1 bg-[#006233]" />
            <div className="flex-1 bg-[#D21034]" />
          </div>
        </div>
      </div>
    );
  };

  // الصفحة الثانية: قالب استعمال الزمن — يُجلب تلقائياً من قسم استعمال الزمن
  // في المنصة (الأيام والتوقيت والأقسام والمواد) دون إدخال مكرر، ويبقى
  // فارغاً وقابلاً للتعبئة عند غياب استعمال الزمن.
  const renderCoverFirstPage = () => (
    <div
      data-preview-export-page="true"
      className="print-page cover-page page-sheet page-sheet--logbook-cover overflow-hidden mx-auto mb-6 flex flex-col justify-between"
      style={{
        width: `${pageDimensions.w}mm`,
        height: `${pageDimensions.h}mm`,
        minHeight: `${pageDimensions.h}mm`,
        maxWidth: '100%',
      }}
    >
      <div className="min-h-0">
        {/* Header Flag */}
        <div className="h-1 flex -mx-[1px] mb-1.5">
          <div className="flex-1 bg-[#006233]" />
          <div className="flex-1 bg-[#D21034]" />
        </div>

        <div style={{ padding: '0 14px' }}>
          {/* Header with Science Graphics and Official Republic text */}
          <div className="flex items-center justify-between pb-1.5 border-b-2 border-[#bfdaf8]">
            <ScienceHeaderRight compact />
            <div className="text-center px-3 space-y-0.5">
              <div className="text-[12px] font-extrabold flex items-center justify-center gap-1 text-zinc-900">
                <span>🇩🇿</span> الجمهورية الجزائرية الديمقراطية الشعبية <span>🇩🇿</span>
              </div>
              <div className="text-[11px] font-bold text-[#1a5aa8]">وزارة التربية الوطنية</div>
              <div className="text-[10px] font-semibold text-zinc-600">مديرية التربية لولاية {wilaya || '—'} • متوسطة: {school || '—'}</div>
            </div>
            <ScienceHeaderLeft compact />
          </div>

          {/* Cover Title */}
          <div className="my-2 text-center bg-gradient-to-r from-[#1a5aa8] via-[#1f6fc9] to-[#1a5aa8] text-white py-2 rounded-xl shadow-xs border border-[#61a5ec]">
            <h1 className="text-[18px] font-[800] tracking-tight leading-tight">الدفتر اليومي للأستاذ</h1>
            <div className="text-[10.5px] font-medium opacity-95 mt-0.5 flex flex-wrap items-center justify-center gap-2">
              <span>مرحلة التعليم المتوسط {showSubjectInHeader && subject ? `• مادة ${subject}` : ''}</span>
              {showYearInHeader && config.schoolYear && (
                <span className="bg-white/20 px-2 py-0 rounded-full text-[9.5px] font-bold">
                  السنة الدراسية: {config.schoolYear}
                </span>
              )}
            </div>
          </div>

          {/* Compact assignment summary (details are on the opening page) */}
          <div className="flex flex-wrap items-center justify-center gap-1.5 mb-2 text-[9.5px]">
            <span className="bg-[#eff6fe] border border-[#bfdaf8] text-[#1a5aa8] px-2 py-0.5 rounded-full font-bold">
              الأستاذ(ة): {teacher || '—'}
            </span>
            <span className="bg-[#eff6fe] border border-[#bfdaf8] text-[#1a5aa8] px-2 py-0.5 rounded-full font-bold">
              المستويات: {assignedLevels.length > 0 ? assignedLevels.join(' ، ') : '—'}
            </span>
            <span className="bg-[#eff6fe] border border-[#bfdaf8] text-[#1a5aa8] px-2 py-0.5 rounded-full font-bold">
              {totalFilledTimetableSlots} حصة/أسبوع
            </span>
          </div>

          {/* Official Weekly Timetable */}
          <div className="rounded-lg border border-[#bfdaf8] overflow-hidden mb-1.5">
            <div className="bg-[#1f6fc9] text-white px-2.5 py-1 flex items-center justify-between text-[10px] font-bold">
              <span className="flex items-center gap-1.5">
                <TableIcon className="w-3.5 h-3.5" />
                جدول استعمال الزمن الأسبوعي للأستاذ (الأحد — الخميس)
              </span>
              <span className="flex items-center gap-1.5">
                {totalFilledTimetableSlots === 0 && (
                  <button
                    type="button"
                    onClick={() => setIsSetupPanelOpen(true)}
                    className="no-print text-[9px] bg-white text-[#1a5aa8] hover:bg-sky-50 px-2 py-0.5 rounded-full font-black cursor-pointer"
                  >
                    تعبئة استعمال الزمن
                  </button>
                )}
                <span className="text-[9px] bg-white/20 px-2 py-0 rounded-full font-bold">
                  فترة صباحية ومسائية
                </span>
              </span>
            </div>

            <table className="w-full border-collapse text-[9.5px] leading-tight text-center">
              <thead>
                <tr className="bg-[#eff6fe] text-[#1a5aa8] font-bold border-b border-[#bfdaf8]">
                  <th className="border border-[#bfdaf8] px-1.5 py-1 w-[82px]">التوقيت</th>
                  {WEEK_DAYS.map((day) => (
                    <th key={day} className="border border-[#bfdaf8] px-1.5 py-1 font-bold">
                      {day}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {/* Morning Shift */}
                {morningRows.map((row) => (
                  <tr key={row.id} className="hover:bg-amber-50/30">
                    <td className="border border-zinc-200 px-1 py-0.5 font-mono font-bold bg-[#f8fafc] text-zinc-700 text-[9px]">
                      {row.time}
                    </td>
                    {WEEK_DAYS.map((day) => {
                      const cellVal = row.cells[day] || '';
                      const lvl = detectLevelFromSection(cellVal);
                      return (
                        <td key={day} className="border border-zinc-200 px-1 py-0.5 font-bold">
                          {cellVal ? (
                            <span
                              className={`inline-block px-1.5 py-0 rounded text-[9px] border ${
                                lvl === '4م'
                                  ? 'bg-red-50 text-red-800 border-red-200'
                                  : lvl === '3م'
                                  ? 'bg-amber-50 text-amber-800 border-amber-200'
                                  : lvl === '2م'
                                  ? 'bg-blue-50 text-blue-800 border-blue-200'
                                  : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              }`}
                            >
                              {cellVal}
                            </span>
                          ) : (
                            <span className="text-zinc-300">—</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}

                {/* Lunch break */}
                <tr className="bg-[#fffbeb] text-amber-900 font-bold text-[8.5px]">
                  <td colSpan={6} className="border border-amber-200 py-0.5 text-center">
                    🍽️ استراحة الغداء 12:00 - 13:30
                  </td>
                </tr>

                {/* Afternoon Shift */}
                {afternoonRows.map((row) => (
                  <tr key={row.id} className="hover:bg-indigo-50/30">
                    <td className="border border-zinc-200 px-1 py-0.5 font-mono font-bold bg-[#f8fafc] text-zinc-700 text-[9px]">
                      {row.time}
                    </td>
                    {WEEK_DAYS.map((day) => {
                      const cellVal = row.cells[day] || '';
                      const lvl = detectLevelFromSection(cellVal);
                      return (
                        <td key={day} className="border border-zinc-200 px-1 py-0.5 font-bold">
                          {cellVal ? (
                            <span
                              className={`inline-block px-1.5 py-0 rounded text-[9px] border ${
                                lvl === '4م'
                                  ? 'bg-red-50 text-red-800 border-red-200'
                                  : lvl === '3م'
                                  ? 'bg-amber-50 text-amber-800 border-amber-200'
                                  : lvl === '2م'
                                  ? 'bg-blue-50 text-blue-800 border-blue-200'
                                  : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              }`}
                            >
                              {cellVal}
                            </span>
                          ) : (
                            <span className="text-zinc-300">—</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* التوقيعات والختم تظهر مرة واحدة في الصفحة الافتتاحية، لا تتكرر في صفحة الجدول. */}
      <div style={{ padding: '0 14px' }} className="mt-auto pt-1.5 border-t border-[#bfdaf8] shrink-0">
        <div className="flex justify-between items-center text-[8.5px] text-zinc-500 pt-0.5 border-t border-zinc-100">
          <span>قالب استعمال الزمن الأسبوعي</span>
          <span className="font-bold text-[#1a5aa8] bg-[#eff6fe] border border-[#bfdaf8] px-2 py-0 rounded-full">
            صفحة استعمال الزمن — صفحة 2 من {notebookTotalPages} 🇩🇿
          </span>
          <span>الجمهورية الجزائرية الديمقراطية الشعبية 🇩🇿</span>
        </div>

        <div className="h-1 flex -mx-3.5 mt-1">
          <div className="flex-1 bg-[#006233]" />
          <div className="flex-1 bg-[#D21034]" />
        </div>
      </div>
    </div>
  );


  const { settings: hwStyle } = useHandwritingStyle();
  const { template: pageStyleTemplate } = usePageTemplate();
  const [isHwPanelOpen, setIsHwPanelOpen] = useState(false);
  const hwActive = isHandwritingActiveFor('logbook', hwStyle);
  const logbookFontFamily = getEffectiveExportFontFamily('pdf', hwStyle, 'logbook');

  return (
    <div
      dir="rtl"
      className={`min-h-screen page-desk page-desk--logbook-shell ${pageStyleTemplate === 'classic' ? 'grid-paper-bg' : ''} text-zinc-900 selection:bg-[#1f6fc9]/20 ${hwActive ? 'hw-notebook-scope' : ''}`}
      style={{ fontFamily: logbookFontFamily }}
    >
      {isAddLessonModalOpen && (
        <div className="fixed inset-0 z-[140] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4" role="dialog" aria-modal="true" aria-label={editingRowId ? "تعديل حصة" : "إضافة حصة أو تسجيل حالة"}>
          <div className="w-full max-w-2xl rounded-2xl bg-white shadow-2xl border border-zinc-200 overflow-hidden max-h-[92vh] flex flex-col">
            <div className="flex items-center justify-between gap-3 bg-[#164b8b] text-white px-5 py-4 shrink-0">
              <div>
                <h3 className="font-extrabold text-[16px]">{editingRowId ? 'تعديل محتوى الحصة وحقولها' : 'إضافة حصة يدوياً أو تسجيل حالة'}</h3>
                <p className="text-[11px] text-emerald-100 mt-1">يُحفظ التعديل في سجل الدفتر فقط، ولا يغيّر البرنامج المرجعي.</p>
              </div>
              <button type="button" onClick={closeManualLessonModal} className="rounded-lg p-2 hover:bg-white/10" aria-label="إغلاق"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-4 overflow-y-auto">
              <div>
                <label className="block text-[11px] font-bold text-zinc-700 mb-1">التاريخ</label>
                <input type="date" value={manualLessonDate} onChange={(e) => setManualLessonDate(e.target.value)} className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-[12px]" />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-zinc-700 mb-1">التوقيت</label>
                <select value={manualLessonTime} onChange={(e) => setManualLessonTime(e.target.value)} className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-[12px]">
                  {!ALL_PERIODS.includes(manualLessonTime) && <option value={manualLessonTime}>{manualLessonTime}</option>}
                  {ALL_PERIODS.map((time) => <option key={time} value={time}>{time}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-zinc-700 mb-1">المستوى</label>
                <select value={manualLessonLevel} onChange={(e) => setManualLessonLevel(e.target.value as '1م' | '2م' | '3م' | '4م')} className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-[12px]">
                  <option value="1م">السنة الأولى متوسط (1م)</option>
                  <option value="2م">السنة الثانية متوسط (2م)</option>
                  <option value="3م">السنة الثالثة متوسط (3م)</option>
                  <option value="4م">السنة الرابعة متوسط (4م)</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-zinc-700 mb-1">القسم</label>
                <input
                  list="logbook-assigned-sections"
                  value={manualLessonSection}
                  onChange={(e) => setManualLessonSection(e.target.value)}
                  placeholder="مثال: 2م1"
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-[12px]"
                />
                <datalist id="logbook-assigned-sections">
                  {assignedSectionsList.map((sec) => (
                    <option key={sec} value={sec} />
                  ))}
                </datalist>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-bold text-zinc-700 mb-1">نوع الإضافة / الحالة</label>
                <select value={manualLessonStatus} onChange={(e) => setManualLessonStatus(e.target.value as typeof manualLessonStatus)} className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-[12px]">
                  <option value="normal">حصة عادية (إدخال كامل)</option>
                  <option value="changed">تغيّر محتوى الحصة</option>
                  <option value="teacher_absent">غياب الأستاذ — لم تُنجز الحصة</option>
                  <option value="students_absent">غياب التلاميذ</option>
                  <option value="not_completed">لم يكتمل الدرس — متابعة لاحقاً</option>
                  <option value="exam">إجراء فرض</option>
                  <option value="test">إجراء اختبار</option>
                  <option value="correction">تصحيح فرض أو اختبار</option>
                </select>
              </div>

              {/* الحالات الخاصة: لا يُطلب إدخال عناصر الدرس */}
              {(manualLessonStatus === 'teacher_absent' || manualLessonStatus === 'exam' || manualLessonStatus === 'test') && (
                <div className="sm:col-span-2 rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-[11.5px] font-bold text-amber-900">
                  {manualLessonStatus === 'teacher_absent' && 'سيُسجّل تلقائياً: «لم ينجز بسبب غياب الأستاذ.» مع الاحتفاظ بالتاريخ والتوقيت والقسم.'}
                  {manualLessonStatus === 'exam' && 'سيُسجّل تلقائياً: «لم ينجز بسبب إجراء فرض.» مع الاحتفاظ بالتاريخ والتوقيت والقسم.'}
                  {manualLessonStatus === 'test' && 'سيُسجّل تلقائياً: «لم ينجز بسبب إجراء اختبار.» مع الاحتفاظ بالتاريخ والتوقيت والقسم.'}
                </div>
              )}

              {/* حصة تصحيح فرض أو اختبار */}
              {manualLessonStatus === 'correction' && (
                <>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-bold text-zinc-700 mb-1">عناصر التصحيح المنجزة (اختر أو أضف أو عدّل ما تم فعلياً)</label>
                    <div className="grid grid-cols-1 gap-1.5">
                      {Array.from(new Set([...CORRECTION_SESSION_ELEMENTS, ...manualLessonCorrectionElements])).map((el) => (
                        <label key={el} className="flex items-center gap-2 text-[11.5px] font-medium text-zinc-800 bg-zinc-50 border border-zinc-200 rounded-lg px-2.5 py-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={manualLessonCorrectionElements.includes(el)}
                            onChange={(e) => {
                              if (e.target.checked) setManualLessonCorrectionElements((prev) => [...prev, el]);
                              else setManualLessonCorrectionElements((prev) => prev.filter((x) => x !== el));
                            }}
                            className="accent-[#164b8b]"
                          />
                          <span className="flex-1">{el}</span>
                          {!CORRECTION_SESSION_ELEMENTS.includes(el) && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.preventDefault();
                                setManualLessonCorrectionElements((prev) => prev.filter((x) => x !== el));
                              }}
                              className="text-red-600 hover:text-red-800 text-[11px] font-bold px-1"
                              aria-label={`حذف عنصر التصحيح ${el}`}
                            >
                              ×
                            </button>
                          )}
                        </label>
                      ))}
                    </div>
                    <div className="mt-1.5 flex items-center gap-1.5">
                      <input
                        value={correctionElementDraft}
                        onChange={(e) => setCorrectionElementDraft(e.target.value)}
                        placeholder="إضافة عنصر تصحيح مخصص..."
                        className="flex-1 rounded-lg border border-zinc-300 px-2.5 py-1.5 text-[11.5px]"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const clean = correctionElementDraft.trim();
                          if (!clean) return;
                          setManualLessonCorrectionElements((prev) => prev.includes(clean) ? prev : [...prev, clean]);
                          setCorrectionElementDraft('');
                        }}
                        className="rounded-lg bg-[#164b8b] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#0d2747]"
                      >
                        إضافة
                      </button>
                    </div>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-bold text-zinc-700 mb-1">نتيجة التقويم (عبارة جاهزة أو مخصصة)</label>
                    <select value={manualLessonEvaluationResult} onChange={(e) => setManualLessonEvaluationResult(e.target.value)} className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-[12px]">
                      <option value="">— بدون نتيجة —</option>
                      {allEvaluationResultPhrases().map((p) => <option key={p} value={p}>{p}</option>)}
                    </select>
                    <input value={manualLessonEvaluationResult} onChange={(e) => setManualLessonEvaluationResult(e.target.value)} placeholder="أو اكتب عبارة مخصصة..." className="mt-1.5 w-full rounded-lg border border-zinc-300 px-3 py-2 text-[12px]" />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-bold text-zinc-700 mb-1">محتوى الحصة الفعلي (اختياري)</label>
                    <textarea value={manualLessonContent} onChange={(e) => setManualLessonContent(e.target.value)} rows={2} placeholder="اكتب ما نُفّذ خارج العناصر الجاهزة..." className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-[12px] resize-y" />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-bold text-zinc-700 mb-1">الواجب المنزلي (اختياري)</label>
                    <input value={manualLessonHomework} onChange={(e) => setManualLessonHomework(e.target.value)} placeholder="مثال: التمرين 3 ص 45" className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-[12px]" />
                  </div>
                </>
              )}

              {/* البنية الكاملة للحصة العادية */}
              {(manualLessonStatus === 'normal' || manualLessonStatus === 'changed' || manualLessonStatus === 'not_completed') && (() => {
                const levelUnits = LOGBOOK_PROGRESSIONS[manualLessonLevel === '1م' ? '1am' : manualLessonLevel === '2م' ? '2am' : manualLessonLevel === '3م' ? '3am' : '4am'] || [];
                const midanOpts = Array.from(new Set(levelUnits.map((u) => u.midan).filter(Boolean)));
                const maqtaOpts = Array.from(new Set(levelUnits.filter((u) => !manualLessonMidan || u.midan === manualLessonMidan).map((u) => u.maqta).filter(Boolean)));
                const mawridOpts = Array.from(new Set(levelUnits.filter((u) => (!manualLessonMidan || u.midan === manualLessonMidan) && (!manualLessonMaqta || u.maqta === manualLessonMaqta)).map((u) => u.mawrid).filter(Boolean)));
                const ta3alomUnits = levelUnits.filter((u) => (!manualLessonMidan || u.midan === manualLessonMidan) && (!manualLessonMaqta || u.maqta === manualLessonMaqta) && (!manualLessonMawrid || u.mawrid === manualLessonMawrid));
                const applyProgressionUnit = (u: PedagogicalUnitRecord) => {
                  setManualLessonMidan(u.midan);
                  setManualLessonMaqta(u.maqta);
                  setManualLessonMawrid(u.mawrid);
                  setManualLessonTa3alom(u.ta3alom);
                  if (u.moshkila && !manualLessonMoshkila.trim()) setManualLessonMoshkila(u.moshkila);
                  if (u.activities?.length && !manualLessonActivities.some((a) => a.trim())) setManualLessonActivities([...u.activities]);
                };
                return (
                <>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-bold text-zinc-700 mb-1">الميدان</label>
                    <input list="manual-midan-opts" value={manualLessonMidan} onChange={(e) => { setManualLessonMidan(e.target.value); }} placeholder="اختر أو اكتب الميدان..." className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-[12px]" />
                    <datalist id="manual-midan-opts">{midanOpts.map((m) => <option key={m} value={m} />)}</datalist>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-bold text-zinc-700 mb-1">المقطع التعلمي</label>
                    <input list="manual-maqta-opts" value={manualLessonMaqta} onChange={(e) => { setManualLessonMaqta(e.target.value); }} placeholder="اختر أو اكتب المقطع التعلمي..." className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-[12px]" />
                    <datalist id="manual-maqta-opts">{maqtaOpts.map((m) => <option key={m} value={m} />)}</datalist>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-bold text-zinc-700 mb-1">المورد التعلمي</label>
                    <input list="manual-mawrid-opts" value={manualLessonMawrid} onChange={(e) => { setManualLessonMawrid(e.target.value); }} placeholder="اختر أو اكتب المورد التعلمي..." className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-[12px]" />
                    <datalist id="manual-mawrid-opts">{mawridOpts.map((m) => <option key={m} value={m} />)}</datalist>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-bold text-zinc-700 mb-1">تعلم المورد</label>
                    <input
                      list="manual-ta3alom-opts"
                      value={manualLessonTa3alom}
                      onChange={(e) => {
                        const val = e.target.value;
                        setManualLessonTa3alom(val);
                        const match = ta3alomUnits.find((u) => u.ta3alom === val);
                        if (match) applyProgressionUnit(match);
                      }}
                      placeholder="اختر أو اكتب تعلم المورد..."
                      className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-[12px]"
                    />
                    <datalist id="manual-ta3alom-opts">{ta3alomUnits.map((u) => <option key={u.id} value={u.ta3alom} />)}</datalist>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-bold text-zinc-700 mb-1">الوضعية المشكلة التعلمية</label>
                    <textarea value={manualLessonMoshkila} onChange={(e) => setManualLessonMoshkila(e.target.value)} rows={2} placeholder="اكتب الوضعية المشكلة..." className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-[12px] resize-y" />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-bold text-zinc-700 mb-1">الأنشطة التعلمية (أضف/احذف/رتّب بحرية)</label>
                    <div className="space-y-1.5">
                      {manualLessonActivities.map((act, idx) => (
                        <div key={idx} className="flex items-center gap-1.5">
                          <input value={act} onChange={(e) => setManualLessonActivities((prev) => prev.map((a, i) => i === idx ? e.target.value : a))} placeholder={`النشاط ${idx + 1}...`} className="flex-1 rounded-lg border border-zinc-300 px-3 py-2 text-[12px]" />
                          <button type="button" onClick={() => setManualLessonActivities((prev) => prev.filter((_, i) => i !== idx))} className="p-1.5 text-zinc-400 hover:text-red-600" aria-label={`حذف النشاط ${idx + 1}`}><Trash2 className="w-4 h-4" /></button>
                          <button type="button" disabled={idx === 0} onClick={() => setManualLessonActivities((prev) => { const next = [...prev]; const tmp = next[idx - 1]; next[idx - 1] = next[idx]; next[idx] = tmp; return next; })} className="p-1.5 text-zinc-400 hover:text-[#164b8b] disabled:opacity-30" aria-label="نقل لأعلى">↑</button>
                          <button type="button" disabled={idx === manualLessonActivities.length - 1} onClick={() => setManualLessonActivities((prev) => { const next = [...prev]; const tmp = next[idx + 1]; next[idx + 1] = next[idx]; next[idx] = tmp; return next; })} className="p-1.5 text-zinc-400 hover:text-[#164b8b] disabled:opacity-30" aria-label="نقل لأسفل">↓</button>
                        </div>
                      ))}
                    </div>
                    <button type="button" onClick={() => setManualLessonActivities((prev) => [...prev, ''])} className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-bold text-[#164b8b] hover:underline"><Plus className="w-3.5 h-3.5" /> إضافة نشاط</button>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-bold text-zinc-700 mb-1">التقويم (اختر ما نُفّذ — اختياري)</label>
                    <div className="flex flex-wrap gap-1.5">
                      {EVALUATION_TYPES.map((t) => (
                        <label key={t} className={`inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-full border cursor-pointer ${manualLessonEvaluation.includes(t) ? 'bg-[#164b8b] text-white border-[#164b8b]' : 'bg-white text-zinc-700 border-zinc-300'}`}>
                          <input type="checkbox" checked={manualLessonEvaluation.includes(t)} onChange={(e) => { if (e.target.checked) setManualLessonEvaluation((prev) => [...prev, t]); else setManualLessonEvaluation((prev) => prev.filter((x) => x !== t)); }} className="hidden" />
                          {t}
                        </label>
                      ))}
                    </div>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-bold text-zinc-700 mb-1">الواجب المنزلي (اختياري — التمرين/السؤال والصفحة ورقم التمرين)</label>
                    <input value={manualLessonHomework} onChange={(e) => setManualLessonHomework(e.target.value)} placeholder="مثال: التمرين 3 ص 45" className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-[12px]" />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-bold text-zinc-700 mb-1">{manualLessonStatus === 'not_completed' ? 'المحتوى المبرمج / الجزء المتبقي' : 'محتوى الحصة الفعلي (اختياري — يُبنى من العناصر أعلاه)'}</label>
                    <textarea value={manualLessonContent} onChange={(e) => setManualLessonContent(e.target.value)} rows={3} placeholder="اكتب محتوى الحصة كما نُفّذ فعلياً..." className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-[12px] resize-y" />
                  </div>
                </>
                );
              })()}

              <div className="sm:col-span-2">
                <label className="block text-[11px] font-bold text-zinc-700 mb-1">ملاحظة (اختياري — اختر عبارة جاهزة أو اكتب)</label>
                <div className="flex flex-wrap gap-1.5 mb-1.5">
                  {allNotePhrases().map((p) => (
                    <button key={p} type="button" onClick={() => setManualLessonNote((prev) => prev ? `${prev} ${p}` : p)} className="text-[10px] font-bold bg-emerald-50 border border-emerald-200 text-emerald-900 px-2 py-0.5 rounded-full hover:bg-emerald-100">{p}</button>
                  ))}
                </div>
                <textarea value={manualLessonNote} onChange={(e) => setManualLessonNote(e.target.value)} rows={2} placeholder="سبب التغيير، تاريخ التعويض، الجزء المتبقي..." className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-[12px] resize-y" />
                <div className="mt-2 rounded-lg border border-dashed border-emerald-200 bg-emerald-50/50 p-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <input
                      value={customPhraseDraft}
                      onChange={(e) => setCustomPhraseDraft(e.target.value)}
                      placeholder="عبارة خاصة لحفظها في المكتبة..."
                      className="min-w-[180px] flex-1 rounded-lg border border-emerald-200 px-2 py-1.5 text-[11px]"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const next = addCustomPhrase(customPhraseDraft);
                        setCustomPhrases(next);
                        setCustomPhraseDraft('');
                      }}
                      className="rounded-lg bg-emerald-700 px-2.5 py-1.5 text-[10.5px] font-bold text-white hover:bg-emerald-800"
                    >
                      حفظ العبارة
                    </button>
                  </div>
                  {customPhrases.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {customPhrases.map((phrase) => (
                        editingCustomPhrase === phrase ? (
                          <span key={phrase} className="inline-flex items-center gap-1 rounded-lg bg-white border border-emerald-400 px-1.5 py-0.5 text-[10px]">
                            <input
                              value={editingCustomPhraseValue}
                              onChange={(e) => setEditingCustomPhraseValue(e.target.value)}
                              className="w-36 outline-none text-[10.5px]"
                              aria-label="تعديل العبارة الخاصة"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                setCustomPhrases(updateCustomPhrase(phrase, editingCustomPhraseValue));
                                setEditingCustomPhrase(null);
                                setEditingCustomPhraseValue('');
                              }}
                              className="text-emerald-700 font-bold"
                            >
                              حفظ
                            </button>
                            <button
                              type="button"
                              onClick={() => { setEditingCustomPhrase(null); setEditingCustomPhraseValue(''); }}
                              className="text-zinc-500"
                            >
                              إلغاء
                            </button>
                          </span>
                        ) : (
                          <span key={phrase} className="inline-flex items-center gap-1 rounded-full bg-white border border-emerald-200 px-2 py-0.5 text-[10px] text-emerald-900">
                            {phrase}
                            <button
                              type="button"
                              aria-label={`تعديل العبارة ${phrase}`}
                              onClick={() => { setEditingCustomPhrase(phrase); setEditingCustomPhraseValue(phrase); }}
                              className="text-sky-700 hover:text-sky-900 font-bold"
                            >
                              ✎
                            </button>
                            <button type="button" aria-label={`حذف العبارة ${phrase}`} onClick={() => setCustomPhrases(removeCustomPhrase(phrase))} className="text-red-600 hover:text-red-800">×</button>
                          </span>
                        )
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t border-zinc-100 p-4 shrink-0">
              <button type="button" onClick={closeManualLessonModal} className="rounded-lg border border-zinc-300 px-4 py-2 text-[12px] font-bold text-zinc-700">إلغاء</button>
              <button type="button" onClick={handleAddManualLesson} className="rounded-lg bg-[#164b8b] px-5 py-2 text-[12px] font-extrabold text-white hover:bg-[#0d2747]">حفظ في الدفتر</button>
            </div>
          </div>
        </div>
      )}
      <style>{`
        @media print {
          @page {
            size: A4 ${orientation};
            margin: 0 !important;
          }
          html, body {
            margin: 0 !important;
            padding: 0 !important;
            background: #ffffff !important;
            color: #000000 !important;
            width: 100% !important;
            height: auto !important;
            min-height: 0 !important;
            overflow: visible !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          #root, #root > div, .app-shell, main {
            height: auto !important;
            min-height: 0 !important;
            max-height: none !important;
            overflow: visible !important;
            display: block !important;
            position: static !important;
            margin: 0 !important;
            padding: 0 !important;
            width: 100% !important;
          }
          .grid-paper-bg {
            background-color: #ffffff !important;
            background-image: none !important;
            background-size: auto !important;
          }
          .print-preview-root {
            position: static !important;
            inset: auto !important;
            width: 100% !important;
            height: auto !important;
            min-height: 0 !important;
            max-height: none !important;
            background: #ffffff !important;
            overflow: visible !important;
            display: block !important;
            margin: 0 !important;
            padding: 0 !important;
          }
          .preview-controls, .no-print, header, aside, nav, #toast-notification {
            display: none !important;
          }
          .preview-scroll {
            overflow: visible !important;
            padding: 0 !important;
            margin: 0 !important;
            background: #ffffff !important;
            display: block !important;
            height: auto !important;
            min-height: 0 !important;
            max-height: none !important;
            width: 100% !important;
          }
          .preview-scroll > div {
            transform: none !important;
            width: 100% !important;
            gap: 0 !important;
            display: block !important;
            height: auto !important;
            min-height: 0 !important;
            max-height: none !important;
            overflow: visible !important;
            margin: 0 !important;
            padding: 0 !important;
          }
          .print-page, [data-preview-export-page="true"] {
            display: flex !important;
            flex-direction: column !important;
            justify-content: space-between !important;
            visibility: visible !important;
            box-sizing: border-box !important;
            flex: none !important;
            position: relative !important;
            color: #111827 !important;
            background: #ffffff !important;
            box-shadow: none !important;
            margin: 0 auto !important;
            page-break-before: auto !important;
            break-before: auto !important;
            page-break-after: always !important;
            break-after: page !important;
            page-break-inside: avoid !important;
            break-inside: avoid !important;
            overflow: hidden !important;
            width: ${orientation === 'landscape' ? '297mm' : '210mm'} !important;
            height: ${orientation === 'landscape' ? '210mm' : '297mm'} !important;
            min-height: ${orientation === 'landscape' ? '210mm' : '297mm'} !important;
            max-height: ${orientation === 'landscape' ? '210mm' : '297mm'} !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          html[data-page-template="classic"] .logbook-content-page,
          html[data-page-template="classic"] [data-logbook-content-page="true"] {
            border: 2px solid #1f6fc9 !important;
            border-radius: 12px !important;
          }
          html:not([data-page-template="classic"]) .logbook-content-page,
          html:not([data-page-template="classic"]) [data-logbook-content-page="true"] {
            border: none !important;
            border-radius: 0 !important;
          }
          .notebook-intro-page {
            display: flex !important;
            visibility: visible !important;
            flex-direction: column !important;
            justify-content: space-between !important;
            background: #ffffff !important;
            page-break-before: auto !important;
            break-before: auto !important;
          }
          .notebook-intro-page * {
            visibility: visible !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          .print-page:last-child, [data-preview-export-page="true"]:last-child {
            page-break-after: auto !important;
            break-after: auto !important;
          }
          .logbook-table { border-collapse: collapse !important; }
          .logbook-table thead { display: table-header-group !important; }
          .logbook-table tr, table tr { break-inside: avoid !important; page-break-inside: avoid !important; }
          .writing-grid-cell, .logbook-grid-cell { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
        }
        @media screen and (max-width: 820px) {
          main .print-page {
            max-width: 100% !important;
            height: auto !important;
            min-height: 0 !important;
          }
          main .logbook-content-page, main .notebook-intro-page, main .cover-page {
            width: 100% !important;
            max-width: 100% !important;
            min-height: auto !important;
            height: auto !important;
          }
        }
        html[data-page-template="classic"] .cover-page { background-color: #fffdf7; background-image: radial-gradient(circle at 15% 10%, rgba(22, 75, 139,.08), transparent 28%), radial-gradient(circle at 85% 20%, rgba(210,16,52,.06), transparent 25%); }
        .logbook-table { border-collapse: collapse !important; }
        .logbook-table th, .logbook-table td { border: 1.5px solid #64748b !important; }
        .preview-scroll::-webkit-scrollbar { width: 8px; height: 8px; }
        .preview-scroll::-webkit-scrollbar-thumb { background: #4b5563; border-radius: 4px; }
        .preview-scroll::-webkit-scrollbar-track { background: #111827; }
        html[data-page-template="classic"] .grid-paper-bg {
          background-color: #ffffff;
          background-image: linear-gradient(rgba(148,163,184,.22) 1px, transparent 1px),
                            linear-gradient(90deg, rgba(148,163,184,.22) 1px, transparent 1px);
          background-size: 10px 10px;
        }
      `}</style>

      {/* Modern Unified Logbook Workspace (No Legacy Duplicate Header or Sidebar) */}
      <div className="max-w-7xl mx-auto px-3 sm:px-6 py-4 md:py-6 space-y-4">
        {/* Top Streamlined Control Bar */}
        <section className="no-print bg-white rounded-2xl border border-[#dce6f2] p-4 shadow-xs space-y-3.5">
          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
            {/* Right: Title & Assigned Levels Summary */}
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg sm:text-xl font-black text-[#152344] tracking-tight">
                  الدفتر اليومي للأستاذ
                </h1>
                <span className="inline-flex items-center gap-1 bg-[#eef4fb] border border-[#cfe0f5] text-[#1a5aa8] px-2.5 py-0.5 rounded-full text-[11px] font-extrabold">
                  {totalFilledTimetableSlots} حصة/أسبوع
                </span>
                {assignedLevels.map((lvl) => (
                  <span
                    key={lvl}
                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold border ${
                      lvl === '4م'
                        ? 'bg-red-50 border-red-200 text-red-800'
                        : lvl === '3م'
                        ? 'bg-amber-50 border-amber-200 text-amber-800'
                        : lvl === '2م'
                        ? 'bg-blue-50 border-blue-200 text-blue-800'
                        : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    }`}
                  >
                    {lvl}
                  </span>
                ))}
              </div>
              <p className="text-xs text-slate-500 font-medium">
                {hasGeneratedPages && visiblePaginatedA4Pages.length > 0
                  ? `تم التوليد حسب التدرجات السنوية: ${orderedRows.length} حصة موزعة على ${visiblePaginatedA4Pages.length} صفحة حصص (+ الصفحة الافتتاحية وصفحة استعمال الزمن)`
                  : 'الصفحة الافتتاحية وصفحة استعمال الزمن جاهزتان — اضغط «توليد الدفتر» لإظهار صفحات الحصص مرتبة حسب التدرجات.'}
              </p>
            </div>

            {/* Left: Primary Actions */}
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                id="btn-generate-logbook"
                onClick={handleGenerateSmartLogbook}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#164b8b] via-[#1a5aa8] to-emerald-700 hover:from-[#0d2747] hover:to-emerald-800 text-white text-xs sm:text-[13px] font-black shadow-sm transition cursor-pointer"
              >
                <Sparkles className="w-4 h-4 text-emerald-200" />
                <span>{hasGeneratedPages ? 'إعادة توليد الدفتر' : 'توليد الدفتر'}</span>
              </button>

              <button
                type="button"
                onClick={openNewManualLesson}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white hover:bg-slate-50 text-[#164b8b] border border-[#cfe0f5] text-xs font-extrabold transition cursor-pointer"
                title="إضافة حصة يدوياً أو تسجيل غياب أو فرض أو اختبار أو تصحيح"
              >
                <Plus className="w-4 h-4" />
                <span>إضافة حصة يدوياً</span>
              </button>

              {undoSnapshot && (
                <button
                  type="button"
                  onClick={handleUndo}
                  className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 text-xs font-extrabold transition cursor-pointer"
                  title={`التراجع عن: ${undoSnapshot.label}`}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>تراجع</span>
                </button>
              )}

              {hasGeneratedPages && (
                <button
                  type="button"
                  onClick={handleGenerateNextWeek}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-[#164b8b] border border-emerald-300 text-xs font-extrabold transition cursor-pointer"
                  title={`إضافة الأسبوع الموالي انطلاقاً من ${generatedThrough}`}
                >
                  <Plus className="w-4 h-4" />
                  <span>الأسبوع التالي ({generatedThrough})</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setIsSetupPanelOpen((v) => !v)}
                aria-expanded={isSetupPanelOpen}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border text-xs font-extrabold transition cursor-pointer ${
                  isSetupPanelOpen
                    ? 'bg-[#152344] text-white border-[#152344]'
                    : 'bg-white hover:bg-slate-50 text-slate-800 border-slate-300'
                }`}
              >
                <TableIcon className="w-4 h-4 text-emerald-600" />
                <span>استعمال الزمن والرزنامة</span>
              </button>

              <button
                type="button"
                onClick={() => handleOpenPreview('all')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#1f6fc9] hover:bg-[#1a5aa8] text-white text-xs font-extrabold shadow-xs transition cursor-pointer"
              >
                <Eye className="w-4 h-4" />
                <span>معاينة وطباعة</span>
              </button>

              <ActionMenu
                label="تصدير وأدوات"
                items={[
                  { label: 'طباعة مباشرة', onSelect: handlePrintLogbook, icon: <Printer className="w-4 h-4" /> },
                  { label: 'تصدير PDF', onSelect: handleExportPdf, icon: <Download className="w-4 h-4" /> },
                  { label: 'تصدير Word', onSelect: handleExportWord, icon: <FileText className="w-4 h-4" /> },
                  { label: 'عرض كتاب الدفتر', onSelect: () => setShowBooklet(true), icon: <BookOpen className="w-4 h-4" /> },
                  { label: 'وثيقة استعمال الزمن (A4)', onSelect: () => setIsTimetableModalOpen(true), icon: <TableIcon className="w-4 h-4" /> },
                  { label: 'مزامنة مع التدرج السنوي', onSelect: handleSyncAnnualPlan, icon: <RotateCcw className="w-4 h-4" /> },
                  { label: 'عرض التدرجات المرتبطة', onSelect: () => setIsElementsModalOpen(true), icon: <GraduationCap className="w-4 h-4" /> },
                  {
                    label: 'إضافة حصة / تسجيل غياب',
                    onSelect: () => {
                      openNewManualLesson();
                    },
                    icon: <Plus className="w-4 h-4" />,
                  },
                  {
                    label: 'دمج حصص الأفواج (ف1+ف2)',
                    onSelect: () => {
                      if (!rows.length) {
                        showToast('قم بتوليد الدفتر أولاً.');
                        return;
                      }
                      const beforeCount = rows.length;
                      const merged = mergeConsecutiveGroupEntries(rows);
                      setRows(merged);
                      const diff = beforeCount - merged.length;
                      showToast(diff > 0 ? `تم دمج ${diff} حصة للأفواج بنجاح ✅` : 'الحصص مدمجة بالفعل ✅');
                    },
                    icon: <Layers className="w-4 h-4" />,
                  },
                  {
                    label: 'فصل حصص الأفواج',
                    onSelect: () => {
                      if (!rows.length) {
                        showToast('قم بتوليد الدفتر أولاً.');
                        return;
                      }
                      const beforeCount = rows.length;
                      const split = splitMergedGroupEntries(rows);
                      setRows(split);
                      const diff = split.length - beforeCount;
                      showToast(diff > 0 ? `تم فصل الحصص إلى ${split.length} سطر مستقل ✅` : 'الحصص مفصولة بالفعل ✅');
                    },
                    icon: <Layers className="w-4 h-4" />,
                  },
                  {
                    label: 'إخفاء / مسح صفحات الحصص',
                    onSelect: () => {
                      if (!hasGeneratedPages && !rows.length) return;
                      if (window.confirm('هل تريد مسح صفحات الحصص المولّدة والإبقاء على الصفحة الأولى والثانية فقط؟')) {
                        saveUndoSnapshot('مسح صفحات الحصص');
                        setRows([]);
                        setHasGeneratedPages(false);
                        showToast('تم إخفاء صفحات الحصص والإبقاء على الصفحة الأولى والثانية.');
                      }
                    },
                    icon: <Eraser className="w-4 h-4" />,
                  },
                ]}
              />
            </div>
          </div>

          {/* Quick Inline Controls Strip */}
          <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-2 bg-[#f6f9fd] border border-[#dce6f2] rounded-xl px-3 py-1.5">
                <Calendar className="w-3.5 h-3.5 text-[#1a5aa8]" />
                <span className="font-bold text-slate-600">تاريخ البداية:</span>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => {
                    const selectedDate = e.target.value;
                    if (!selectedDate) return;
                    if (
                      hasGeneratedPages &&
                      selectedDate !== startDate &&
                      !window.confirm('تغيير تاريخ البداية سيخفي الحصص الحالية بانتظار إعادة التوليد للتاريخ الجديد. هل تريد المتابعة؟')
                    ) {
                      return;
                    }
                    const archive = collectPreservedRows(archivedRows, rows);
                    setArchivedRows(archive);
                    setStartDate(selectedDate);
                    setSequenceStartDate(selectedDate);
                    setGeneratedThrough(getLogbookPeriodEnd(selectedDate, 'أسبوع'));
                    if (hasGeneratedPages) {
                      setRows([]);
                      setHasGeneratedPages(false);
                      showToast('تم تحديث تاريخ البداية — اضغط «توليد الدفتر» لإظهار صفحات الحصص.');
                    }
                  }}
                  className="bg-transparent font-mono font-extrabold text-[#164b8b] outline-none cursor-pointer"
                />
              </label>

              <label className="inline-flex items-center gap-2 bg-[#f6f9fd] border border-[#dce6f2] rounded-xl px-3 py-1.5">
                <Calendar className="w-3.5 h-3.5 text-[#1a5aa8]" />
                <span className="font-bold text-slate-600">نطاق التوليد:</span>
                <select
                  value={period}
                  onChange={(e) => setPeriod(e.target.value)}
                  className="bg-transparent font-extrabold text-slate-900 outline-none cursor-pointer"
                >
                  <option value="أسبوع">أسبوع واحد</option>
                  <option value="أسبوعين">أسبوعان</option>
                  <option value="شهر">شهر</option>
                  <option value="فصل">فصل دراسي</option>
                  <option value="سنة">سنة دراسية</option>
                </select>
              </label>

              <label className="inline-flex items-center gap-2 bg-[#f6f9fd] border border-[#dce6f2] rounded-xl px-3 py-1.5">
                <ListFilter className="w-3.5 h-3.5 text-[#1a5aa8]" />
                <span className="font-bold text-slate-600">ترتيب الحصص:</span>
                <select
                  value={sessionSortMode}
                  onChange={(e) => setSessionSortMode(e.target.value as LogbookSessionSortMode)}
                  className="bg-transparent font-extrabold text-slate-900 outline-none cursor-pointer"
                >
                  <option value="progression">حسب التدرجات السنوية</option>
                  <option value="chronological">حسب الأيام والتوقيت</option>
                </select>
              </label>

              <label className="inline-flex items-center gap-2 bg-[#f6f9fd] border border-[#dce6f2] rounded-xl px-3 py-1.5">
                <span className="font-bold text-slate-600">اتجاه الورقة:</span>
                <select
                  value={orientation}
                  onChange={(e) => setOrientation(e.target.value as 'portrait' | 'landscape')}
                  className="bg-transparent font-extrabold text-slate-900 outline-none cursor-pointer"
                >
                  <option value="portrait">عمودي (A4)</option>
                  <option value="landscape">أفقي (A4)</option>
                </select>
              </label>

              <label htmlFor="logbook-page-template" className="inline-flex items-center gap-2 bg-[#f6f9fd] border border-[#dce6f2] rounded-xl px-3 py-1.5">
                <span className="font-bold text-slate-600">نموذج صفحات الدفتر:</span>
                <select
                  id="logbook-page-template"
                  value={pageTemplate}
                  onChange={(e) => setPageTemplate(e.target.value as 'standard' | 'teal')}
                  className="bg-transparent font-extrabold text-slate-900 outline-none cursor-pointer"
                >
                  <option value="standard">النموذج الرسمي</option>
                  <option value="teal">النموذج المخطط</option>
                </select>
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <PageTemplateSwitcher />
            </div>
          </div>

          {userAlert && (
            <div className="bg-red-50 border border-red-200 text-red-800 text-xs font-bold rounded-xl px-3 py-2 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{userAlert}</span>
            </div>
          )}

          {annualWarnings.length > 0 && hasGeneratedPages && (
            <div role="status" className="text-[11px] bg-amber-50 border border-amber-200 text-amber-900 rounded-xl p-3 space-y-1">
              <b>تنبيهات الربط بالتدرج السنوي:</b>
              {annualWarnings.slice(0, 8).map((warning) => (
                <div key={warning}>{warning}</div>
              ))}
              {annualWarnings.length > 8 && <div>و{annualWarnings.length - 8} تنبيهات أخرى.</div>}
            </div>
          )}
        </section>

        {/* On-Demand Collapsible Setup Panel (Timetable, Holidays & Institution Fields) */}
        {isSetupPanelOpen && (
          <section className="no-print bg-white rounded-2xl border border-[#dce6f2] p-4 sm:p-5 shadow-sm space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <TableIcon className="w-4 h-4 text-[#1a5aa8]" />
                <h2 className="text-sm font-black text-slate-900">إعداد استعمال الزمن والرزنامة والبيانات</h2>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsPeriodsEditable((v) => !v)}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 text-[11px] font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  {isPeriodsEditable ? 'إنهاء تعديل الفترات' : 'إضافة / حذف فترات'}
                </button>
                <button
                  type="button"
                  onClick={handleSaveTimetable}
                  className="inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-1.5 rounded-lg text-[11px] font-black cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>حفظ استعمال الزمن</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsSetupPanelOpen(false)}
                  className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
                  title="إغلاق اللوحة"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Quick Institution Overrides */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <label className="space-y-1">
                <span className="font-bold text-slate-600">مديرية التربية لولاية:</span>
                <input
                  value={wilaya}
                  onChange={(e) => setWilaya(e.target.value)}
                  placeholder="الولاية"
                  className="w-full border border-slate-200 rounded-xl px-3 py-2 font-bold text-slate-800 outline-none focus:border-emerald-500"
                />
              </label>
              <label className="space-y-1">
                <span className="font-bold text-slate-600">المتوسطة:</span>
                <input
                  value={school}
                  onChange={(e) => setSchool(e.target.value)}
                  placeholder="اسم المتوسطة"
                  className="w-full border border-slate-200 rounded-xl px-3 py-2 font-bold text-slate-800 outline-none focus:border-emerald-500"
                />
              </label>
              <label className="space-y-1">
                <span className="font-bold text-slate-600">الأستاذ(ة):</span>
                <input
                  value={teacher}
                  onChange={(e) => setTeacher(e.target.value)}
                  placeholder="اسم الأستاذ(ة)"
                  className="w-full border border-slate-200 rounded-xl px-3 py-2 font-bold text-slate-800 outline-none focus:border-emerald-500"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-[1.5fr_1fr] gap-4">
              {/* Editable Morning & Afternoon Timetable */}
              <div className="rounded-xl border border-slate-200 overflow-hidden">
                <div className="bg-amber-50/80 border-b border-amber-200 px-3 py-2 flex items-center justify-between">
                  <span className="font-extrabold text-xs text-amber-900">الفترة الصباحية (08:00 - 12:00)</span>
                  {isPeriodsEditable && (
                    <button
                      type="button"
                      onClick={handleAddMorningRow}
                      className="inline-flex items-center gap-1 bg-amber-600 text-white px-2.5 py-1 rounded-full text-[10px] font-bold cursor-pointer"
                    >
                      <Plus className="w-3 h-3" /> إضافة صباح
                    </button>
                  )}
                </div>
                <div className="overflow-auto">
                  <table className="w-full border-collapse text-[11px]">
                    <thead>
                      <tr className="bg-[#92400e] text-white">
                        <th className="border border-[#78350f] px-2 py-1.5 w-[115px]">التوقيت</th>
                        {WEEK_DAYS.map((day) => (
                          <th key={day} className="border border-[#78350f] px-1 py-1.5 text-center">{day}</th>
                        ))}
                        {isPeriodsEditable && <th className="border border-[#78350f] w-[28px]" />}
                      </tr>
                    </thead>
                    <tbody>
                      {morningRows.map((row) => (
                        <tr key={row.id} className="bg-white">
                          <td className="border border-zinc-200 p-0.5">
                            <select
                              value={row.time}
                              onChange={(e) => handleTimeChange(row.id, e.target.value, 'morning')}
                              className="w-full bg-white border border-amber-200 rounded px-1 py-1 text-[11px] font-mono font-bold text-center outline-none"
                            >
                              {MORNING_PERIODS.map((t) => (
                                <option key={t} value={t}>{t.replace(/\s*-\s*/, ' ➔ ')}</option>
                              ))}
                            </select>
                          </td>
                          {WEEK_DAYS.map((day) => {
                            const cellVal = row.cells[day] || '';
                            const lvl = detectLevelFromSection(cellVal);
                            const colorCls = !cellVal
                              ? 'bg-white border-zinc-200 text-zinc-700'
                              : lvl === '4م'
                              ? 'bg-red-50 border-red-200 text-red-800'
                              : lvl === '3م'
                              ? 'bg-amber-50 border-amber-200 text-amber-800'
                              : lvl === '2م'
                              ? 'bg-blue-50 border-blue-200 text-blue-800'
                              : 'bg-emerald-50 border-emerald-200 text-emerald-800';
                            return (
                              <td key={day} className="border border-zinc-200 p-0.5">
                                <input
                                  list="sections-list"
                                  value={cellVal}
                                  onChange={(e) => handleCellChange(row.id, day, e.target.value)}
                                  placeholder="—"
                                  className={`w-full rounded px-1 py-1 text-[11px] font-bold text-center outline-none border ${colorCls}`}
                                />
                              </td>
                            );
                          })}
                          {isPeriodsEditable && (
                            <td className="border border-zinc-200 p-0.5 text-center">
                              <button type="button" onClick={() => handleDeleteGridRow(row.id)} className="text-zinc-400 hover:text-red-600 cursor-pointer">
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="bg-indigo-50/80 border-y border-indigo-200 px-3 py-2 flex items-center justify-between">
                  <span className="font-extrabold text-xs text-indigo-900">الفترة المسائية (13:30 - 17:30)</span>
                  {isPeriodsEditable && (
                    <button
                      type="button"
                      onClick={handleAddAfternoonRow}
                      className="inline-flex items-center gap-1 bg-indigo-600 text-white px-2.5 py-1 rounded-full text-[10px] font-bold cursor-pointer"
                    >
                      <Plus className="w-3 h-3" /> إضافة مساء
                    </button>
                  )}
                </div>
                <div className="overflow-auto">
                  <table className="w-full border-collapse text-[11px]">
                    <thead>
                      <tr className="bg-[#312e81] text-white">
                        <th className="border border-[#1e1b4b] px-2 py-1.5 w-[115px]">التوقيت</th>
                        {WEEK_DAYS.map((day) => (
                          <th key={day} className="border border-[#1e1b4b] px-1 py-1.5 text-center">{day}</th>
                        ))}
                        {isPeriodsEditable && <th className="border border-[#1e1b4b] w-[28px]" />}
                      </tr>
                    </thead>
                    <tbody>
                      {afternoonRows.map((row) => (
                        <tr key={row.id} className="bg-white">
                          <td className="border border-zinc-200 p-0.5">
                            <select
                              value={row.time}
                              onChange={(e) => handleTimeChange(row.id, e.target.value, 'afternoon')}
                              className="w-full bg-white border border-indigo-200 rounded px-1 py-1 text-[11px] font-mono font-bold text-center outline-none"
                            >
                              {AFTERNOON_PERIODS.map((t) => (
                                <option key={t} value={t}>{t.replace(/\s*-\s*/, ' ➔ ')}</option>
                              ))}
                            </select>
                          </td>
                          {WEEK_DAYS.map((day) => {
                            const cellVal = row.cells[day] || '';
                            const lvl = detectLevelFromSection(cellVal);
                            const colorCls = !cellVal
                              ? 'bg-white border-zinc-200 text-zinc-700'
                              : lvl === '4م'
                              ? 'bg-red-50 border-red-200 text-red-800'
                              : lvl === '3م'
                              ? 'bg-amber-50 border-amber-200 text-amber-800'
                              : lvl === '2م'
                              ? 'bg-blue-50 border-blue-200 text-blue-800'
                              : 'bg-emerald-50 border-emerald-200 text-emerald-800';
                            return (
                              <td key={day} className="border border-zinc-200 p-0.5">
                                <input
                                  list="sections-list"
                                  value={cellVal}
                                  onChange={(e) => handleCellChange(row.id, day, e.target.value)}
                                  placeholder="—"
                                  className={`w-full rounded px-1 py-1 text-[11px] font-bold text-center outline-none border ${colorCls}`}
                                />
                              </td>
                            );
                          })}
                          {isPeriodsEditable && (
                            <td className="border border-zinc-200 p-0.5 text-center">
                              <button type="button" onClick={() => handleDeleteGridRow(row.id)} className="text-zinc-400 hover:text-red-600 cursor-pointer">
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="p-2.5 bg-emerald-50/60 border-t border-emerald-100 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <select
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === 'auto15') handleAutoFillGrid();
                      else if (val === '1-4') handleQuickAssignPreset(['1م', '4م']);
                      else if (val === '2-3') handleQuickAssignPreset(['2م', '3م']);
                      else if (val === '4') handleQuickAssignPreset(['4م']);
                      else if (val === 'all') handleQuickAssignPreset(['1م', '2م', '3م', '4م']);
                      e.target.value = '';
                    }}
                    defaultValue=""
                    className="bg-white border border-emerald-300 rounded-lg px-2.5 py-1 font-bold text-emerald-900 outline-none cursor-pointer"
                  >
                    <option value="" disabled>اختر نموذج إسناد سريع...</option>
                    <option value="auto15">نموذج 15 ساعة رسمي (جماعي + أفواج)</option>
                    <option value="1-4">1م + 4م فقط</option>
                    <option value="2-3">2م + 3م فقط</option>
                    <option value="4">4م فقط</option>
                    <option value="all">كافة المستويات (1م إلى 4م)</option>
                  </select>
                  <div className="flex items-center gap-1.5">
                    <button type="button" onClick={handleClearGrid} className="bg-white border border-zinc-200 px-2.5 py-1 rounded-lg font-bold text-zinc-700 cursor-pointer">مسح</button>
                    <button type="button" onClick={handleResetDefaultGrid} className="bg-white border border-zinc-200 px-2.5 py-1 rounded-lg font-bold text-zinc-600 cursor-pointer">افتراضي</button>
                  </div>
                </div>
              </div>

              {/* Official Calendar & Holidays */}
              <div className="rounded-xl border border-slate-200 overflow-hidden flex flex-col justify-between">
                <div>
                  <div className="bg-slate-50 px-3.5 py-2.5 flex items-center justify-between text-xs font-extrabold border-b border-slate-200">
                    <span>الرزنامة الرسمية (العطل والفروض)</span>
                    <button
                      type="button"
                      onClick={handleLoadOfficialCalendar}
                      className="text-[10.5px] bg-emerald-50 hover:bg-emerald-100 text-[#164b8b] border border-emerald-300 font-bold px-2.5 py-1 rounded-lg cursor-pointer"
                    >
                      تحميل الرزنامة الرسمية
                    </button>
                  </div>
                  <div className="p-3 space-y-2 max-h-[240px] overflow-auto text-[11px]">
                    {holidays.length === 0 ? (
                      <div className="text-slate-500 text-center py-4">
                        لا توجد عطل إضافية مخصّصة؛ عطل التدرج السنوي مطبّقة تلقائياً.
                      </div>
                    ) : (
                      holidays.map((h, idx) => (
                        <div key={idx} className="flex items-center gap-2 border border-zinc-200 rounded-lg px-2.5 py-1.5 bg-white">
                          <span className="font-mono text-[10px] bg-zinc-900 text-white px-1.5 py-0.5 rounded">
                            {h.startDate}{h.endDate && h.endDate !== h.startDate ? ` - ${h.endDate}` : ''}
                          </span>
                          <span className="flex-1 font-bold text-zinc-800">{h.label}</span>
                          <button
                            type="button"
                            onClick={() => setHolidays((prev) => prev.filter((_, i) => i !== idx))}
                            className="p-1 text-zinc-400 hover:text-red-600 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>
                <div className="p-2.5 border-t border-slate-200 bg-slate-50 space-y-2 text-xs">
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="date"
                      value={newHolidayStartDate}
                      onChange={(e) => setNewHolidayStartDate(e.target.value)}
                      className="border border-zinc-200 rounded-lg px-2 py-1.5 bg-white outline-none"
                    />
                    <input
                      type="date"
                      value={newHolidayEndDate}
                      onChange={(e) => setNewHolidayEndDate(e.target.value)}
                      className="border border-zinc-200 rounded-lg px-2 py-1.5 bg-white outline-none"
                    />
                  </div>
                  <div className="grid grid-cols-[110px_1fr_auto] gap-2">
                    <select
                      value={newHolidayType}
                      onChange={(e) => setNewHolidayType(e.target.value as CalendarEventType)}
                      className="border border-zinc-200 rounded-lg px-2 py-1.5 text-[11px] font-bold bg-white outline-none"
                    >
                      <option value="holiday">عطلة مدرسية</option>
                      <option value="test">فرض محروس</option>
                      <option value="exam">اختبار فصلي</option>
                      <option value="official_exam">امتحان رسمي</option>
                    </select>
                    <input
                      value={newHolidayLabel}
                      onChange={(e) => setNewHolidayLabel(e.target.value)}
                      placeholder="اسم المناسبة..."
                      className="border border-zinc-200 rounded-lg px-2 py-1.5 bg-white outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleAddHoliday}
                      className="bg-white border border-zinc-300 rounded-lg px-3 font-bold hover:bg-zinc-50 cursor-pointer"
                    >
                      إضافة
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <datalist id="sections-list">
              {['1م1','1م2','1م3','1م4','1م5','1م1 ف1','1م1 ف2','1م2 ف1','1م2 ف2','2م1','2م2','2م3','2م1 ف1','2م1 ف2','3م1','3م2','3م3','3م1 ف1','3م1 ف2','4م1','4م2','4م3','4م1 ف1','4م1 ف2'].map((sec) => (
                <option key={sec} value={sec} />
              ))}
            </datalist>
          </section>
        )}

        {/* Main Printable Area (Full-Width Centered Desk) */}
        <main id="pages-start" className={`page-desk page-desk--logbook rounded-2xl p-2 md:p-6 lg:p-8 ${isPreviewModalOpen ? 'print:hidden' : ''}`}>
          <WeeklyJournalPanel rows={rows} setRows={setRows} startDate={startDate} teacher={teacher} gridRows={gridRows}
            schoolYear={config.schoolYear || '2026-2027'} subject={subject} showToast={showToast}
            onGenerate={(date) => {
              const fresh = generateAndApplyLogbook(date, 'أسبوع');
              if (fresh.length) setHasGeneratedPages(true);
              return fresh.length > 0;
            }} />
          {hasGeneratedPages && orderedRows.length > 0 && (
            <details className="no-print mb-5 rounded-xl border border-emerald-200 bg-white shadow-2xs overflow-hidden">
              <summary className="cursor-pointer px-4 py-3 flex flex-wrap items-center justify-between gap-2 bg-gradient-to-l from-emerald-50 to-white text-[12.5px] font-extrabold text-[#164b8b] select-none">
                <span className="flex items-center gap-2">
                  <Layers className="w-4 h-4 text-emerald-700" />
                  <span>متابعة تنفيذ التدرج السنوي وإدارة الحصص ({orderedRows.length} حصة)</span>
                </span>
                <span className="flex items-center gap-2 text-[10.5px] font-bold">
                  <span className="bg-emerald-100 text-emerald-900 px-2 py-0.5 rounded-full">
                    منجزة: {orderedRows.filter((r) => r.completionStatus === 'completed').length}
                  </span>
                  <span className="bg-sky-100 text-sky-900 px-2 py-0.5 rounded-full">
                    مبرمجة: {orderedRows.filter((r) => !r.completionStatus || r.completionStatus === 'scheduled' || r.completionStatus === 'in_progress').length}
                  </span>
                  <span className="bg-amber-100 text-amber-900 px-2 py-0.5 rounded-full">
                    مؤجلة: {orderedRows.filter((r) => r.completionStatus === 'postponed').length}
                  </span>
                </span>
              </summary>
              <div className="p-3 border-t border-emerald-100 max-h-[340px] overflow-auto space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex-1 min-w-[220px] text-[11px] text-zinc-600 bg-zinc-50 border border-zinc-200 rounded-lg px-3 py-1.5">
                    تُسند حصص التدرج السنوي إلى أسبوعها الدراسي. يمكن تأشير الحصة مؤجلة؛ لا تُرحّل تلقائياً إلى أسبوع آخر. عدّل التدرج أو أضف حصة يدوية عند الحاجة.
                  </div>
                  <button
                    type="button"
                    onClick={() => { openNewManualLesson(); }}
                    className="shrink-0 inline-flex items-center gap-1.5 bg-[#164b8b] hover:bg-[#0d2747] text-white rounded-lg px-3 py-1.5 text-[11px] font-black shadow-xs transition cursor-pointer"
                    title="إضافة حصة يدوية أو تسجيل غياب الأستاذ أو تغيير"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>إضافة حصة / حذف</span>
                  </button>
                </div>
                <div className="divide-y divide-zinc-100 border border-zinc-200 rounded-lg overflow-hidden">
                  {(showAllTrackerRows ? orderedRows : orderedRows.slice(0, 40)).map((r) => (
                    <div key={`tracker-${r.id}`} className="p-2.5 bg-white hover:bg-emerald-50/30 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <div className="space-y-0.5 min-w-[240px] flex-1">
                        <div className="flex flex-wrap items-center gap-1.5 font-bold text-zinc-900">
                          <span className="bg-[#164b8b] text-white px-2 py-0.5 rounded text-[10px]">{r.section}</span>
                          <span className="font-mono text-[10px] text-zinc-600">{r.dayName} {r.dateStr}</span>
                          {r.lessonType === 'correction' ? (
                            <span className="bg-indigo-50 text-indigo-800 border border-indigo-200 px-1.5 py-0.5 rounded text-[9.5px]">تصحيح</span>
                          ) : (r.attendance || String(r.content || '').startsWith('لم ينجز بسبب')) ? (
                            <span className="bg-rose-50 text-rose-800 border border-rose-200 px-1.5 py-0.5 rounded text-[9.5px]">حالة خاصة</span>
                          ) : isPreservedLogbookRow(r) ? (
                            <span className="bg-amber-50 text-amber-900 border border-amber-200 px-1.5 py-0.5 rounded text-[9.5px]">معدلة يدوياً</span>
                          ) : (
                            <span className="bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded text-[9.5px]">مولدة آلياً</span>
                          )}
                          {r.weekNumber && (
                            <span className="bg-sky-50 text-sky-800 border border-sky-200 px-1.5 py-0.5 rounded text-[9.5px]">
                              الأسبوع {r.weekNumber}
                            </span>
                          )}
                          {r.progressionOrder && (
                            <span className="bg-zinc-100 text-zinc-700 px-1.5 py-0.5 rounded text-[9.5px]">
                              {r.sourceAnnualRowId ? 'صف التدرج' : 'درس'} #{r.progressionOrder}
                              {r.totalSessionsInUnit && r.totalSessionsInUnit > 1 ? ` (حصة ${r.sessionNumberInUnit}/${r.totalSessionsInUnit})` : ''}
                            </span>
                          )}
                        </div>
                        <div className="text-zinc-800 font-semibold truncate max-w-[680px]" title={r.content}>
                          {r.maqta ? `${r.maqta} ← ` : ''}{r.content}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <select
                          aria-label={`حالة الحصة ${r.dateStr}`}
                          value={r.completionStatus || 'scheduled'}
                          onChange={(e) =>
                            handleReorganizeRow(r.id, {
                              newStatus: e.target.value as 'scheduled' | 'in_progress' | 'completed' | 'postponed',
                            })
                          }
                          className="border border-zinc-300 rounded-md px-2 py-1 text-[10.5px] font-bold bg-white"
                        >
                          <option value="scheduled">مبرمجة</option>
                          <option value="in_progress">قيد الإنجاز</option>
                          <option value="completed">منجزة</option>
                          <option value="postponed">مؤجلة</option>
                        </select>
                        <ActionMenu
                          label={`إجراءات الحصة ${r.dateStr}`}
                          triggerIcon={<MoreVertical className="w-4 h-4" aria-hidden="true" />}
                          items={[
                            {
                              label: 'تعديل الحصة وحقولها',
                              title: 'تعديل المحتوى البنيوي والتقويم والواجب والملاحظات',
                              icon: <FileText className="w-4 h-4 text-[#164b8b]" aria-hidden="true" />,
                              onSelect: () => openManualLessonEditor(r),
                            },
                            {
                              label: 'اختيار درس من المذكرات',
                              title: 'ربط الحصة بميدان ومقطع ومورد وتعلم مورد من قاعدة المذكرات',
                              icon: <BookOpen className="w-4 h-4 text-sky-700" aria-hidden="true" />,
                              onSelect: () => setActivePickerRowId(r.id),
                            },
                            ...(r.level === '1م' && (r.sourceActivityId || r.sourceLearningUnitId)
                              ? [{
                                  label: 'موارد الأرشيف (1م)',
                                  title: 'استدعاء التجارب والصور الأصلية والجداول والتقويم من أرشيف السنة الأولى متوسط',
                                  icon: <Archive className="w-4 h-4 text-sky-700" aria-hidden="true" />,
                                  onSelect: () => {
                                    const bundle =
                                      (r.sourceActivityId && recallActivityBundle(r.sourceActivityId)) ||
                                      (r.sourceLearningUnitId && recallActivityBundle(r.sourceLearningUnitId)) ||
                                      null;
                                    if (bundle) setRecalled1amBundle(bundle);
                                    else showToast('لا تتوفر حزمة أرشيف مطابقة لهذه الحصة حالياً');
                                  },
                                }]
                              : []),
                            ...(String(r.id).startsWith('manual-')
                              ? [{
                                  label: 'حذف',
                                  title: 'حذف الحصة اليدوية من الدفتر',
                                  icon: <Trash2 className="w-4 h-4 text-[#D21034]" aria-hidden="true" />,
                                  onSelect: () => handleDeleteManualLesson(r.id),
                                }]
                              : []),
                          ]}
                        />
                      </div>
                    </div>
                  ))}
                </div>
                {orderedRows.length > 40 && (
                  <div className="text-center pt-1">
                    <button
                      type="button"
                      onClick={() => setShowAllTrackerRows((v) => !v)}
                      className="text-[11px] font-bold text-[#164b8b] hover:underline cursor-pointer"
                    >
                      {showAllTrackerRows ? 'عرض أول 40 حصة فقط' : `عرض جميع الحصص (${orderedRows.length})`}
                    </button>
                  </div>
                )}
              </div>
            </details>
          )}



          {/* Selection Pen Strip & Handwriting Controls */}
          <div className="no-print w-full flex justify-center mb-3">
            <SelectionPenStrip
              compact
              settings={hwStyle}
              onNotify={showToast}
              onOpenCustomizer={() => setIsHwPanelOpen(true)}
            />
          </div>

          {/* Render Pages: Page 1 (Intro) & Page 2 (Cover + Timetable) ALWAYS visible; Session Pages ONLY after generation */}
          <div className="w-full overflow-x-auto flex flex-col items-center py-2 px-0 sm:px-2">
            <div className="w-full flex flex-col items-center space-y-6 sm:space-y-8" style={{ maxWidth: orientation === 'landscape' ? '297mm' : '210mm' }}>
              {renderNotebookIntroPage(false)}
              {renderCoverFirstPage()}
              {hasGeneratedPages && visiblePaginatedA4Pages.map((pageObj, pageIdx) => (
                <SheetTemplate
                  key={`page-${pageIdx}`}
                  pageRows={pageObj.rows}
                  allRows={orderedRows}
                  pageIndex={pageIdx}
                  totalPages={notebookTotalPages}
                  pageOffset={2}
                  config={notebookConfig}
                  assignedLevels={assignedLevels}
                  startDate={startDate}
                  pageDimensions={pageDimensions}
                  buildHierarchicalContent={buildHierarchicalContent}
                  findPreviousComparableCurriculumRow={findPreviousComparableCurriculumRow}
                  getSchoolWeekKey={getSchoolWeekKey}
                  getSchoolWeekNumber={getSchoolWeekNumber}
                  formatLogbookDateLabel={formatLogbookDateLabel}
                  onUpdateRow={handleUpdateLogbookRow}
                  onEditRow={openManualLessonEditor}
                  emptyFillerRows={pageObj.emptyFillerRows}
                />
              ))}

              {!hasGeneratedPages && (
                <div className="no-print w-full rounded-2xl border border-dashed border-[#b8c5d4] bg-white/95 p-6 text-center space-y-3 shadow-xs">
                  <div className="text-sm font-black text-[#152344]">
                    صفحات الحصص اليومية مخفية بانتظار التوليد
                  </div>
                  <p className="text-xs text-slate-600 max-w-xl mx-auto leading-6">
                    تظهر الصفحة الافتتاحية وصفحة استعمال الزمن أعلاه بشكل دائم. عند الضغط على زر <b>«توليد الدفتر»</b> تُولَّد صفحات الحصص مرتبة وفق التدرجات السنوية للمستويات المسندة ({assignedLevels.join('، ') || '—'}).
                  </p>
                  <div className="pt-1 flex items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={handleGenerateSmartLogbook}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#164b8b] via-[#1a5aa8] to-emerald-700 hover:from-[#0d2747] hover:to-emerald-800 text-white text-xs font-black shadow-sm transition cursor-pointer"
                    >
                      <Sparkles className="w-4 h-4 text-emerald-200" />
                      <span>توليد صفحات الدفتر الآن</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsSetupPanelOpen(true)}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold transition cursor-pointer"
                    >
                      <TableIcon className="w-4 h-4 text-emerald-700" />
                      <span>مراجعة استعمال الزمن</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </main>
      </div>

      {/* Curriculum Database Elements Modal */}
      {isElementsModalOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="التدرج السنوي المرتبط بالدفتر">
          <div className="absolute inset-0 bg-black/50" onClick={() => setIsElementsModalOpen(false)} />
          <div className="relative bg-white rounded-2xl shadow-xl w-full max-w-4xl max-h-[85vh] flex flex-col overflow-hidden">
            <div className="p-4 border-b flex items-center justify-between gap-3">
              <h3 className="font-black text-emerald-900">التدرج السنوي المرتبط بالدفتر</h3>
              <button type="button" aria-label="إغلاق" onClick={() => setIsElementsModalOpen(false)} className="p-2 rounded-lg hover:bg-zinc-100"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-4 overflow-auto space-y-4 text-[11px]">
              <p className="bg-emerald-50 p-3 rounded-lg text-emerald-900">تُقرأ تعديلات التدرج السنوي المحفوظة لكل مستوى عند التوليد أو عند الضغط على «مزامنة الحصص مع التدرج السنوي». التعديلات اليدوية في الدفتر لا تُستبدل. الحصص مرتبطة بالأسبوع، لا بالتسلسل المتواصل.</p>
              {ANNUAL_LEVELS.filter(level => modalFilterLevel === 'all' || assignedLevels.some(assigned => assigned === `${level[0]}م`)).map(level => {
                const plan = readAnnualPlan(config.schoolYear || '2026-2027');
                return <details key={level} className="border border-zinc-200 rounded-lg">
                  <summary className="p-3 font-black text-emerald-900 cursor-pointer">السنة {level[0]} متوسط — {plan.rows[level].length} أسبوعاً</summary>
                  <div className="max-h-60 overflow-auto divide-y divide-zinc-100">
                    {plan.rows[level].map((row, index) => <div key={row.id || index} className="p-2 space-y-1">
                      <b>الأسبوع {row.week || index + 1} · {row.dates}</b>
                      <div>{row.mawrid}</div><div>الحصة 1: {row.session1 || '—'}</div><div>الحصة 2: {row.session2 || '—'}</div>
                    </div>)}
                  </div>
                </details>;
              })}
              <button type="button" onClick={() => setModalFilterLevel(modalFilterLevel === 'all' ? 'assigned' : 'all')} className="text-emerald-800 underline font-bold">{modalFilterLevel === 'all' ? 'المستويات المسندة فقط' : 'عرض كل المستويات'}</button>
            </div>
          </div>
        </div>
      )}

      {/* منتقي الدرس المتسلسل للحصة المحددة فقط */}
      {pickerRow && (
        <div className="no-print mx-auto my-3 max-w-6xl rounded-xl border border-sky-200 bg-sky-50/70 p-3 shadow-2xs" dir="rtl">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs font-extrabold text-sky-900">
            <span>ربط الحصة {pickerRow.dateStr} — {pickerRow.section} من قاعدة المذكرات (الميدان ← المقطع ← المورد ← تعلم مورد)</span>
            <button type="button" onClick={() => setActivePickerRowId(null)} className="rounded-lg p-1 hover:bg-sky-100" aria-label="إغلاق منتقي الدروس"><X className="w-4 h-4" /></button>
          </div>
          <LogbookLessonPicker
            lessons={LESSONS_DATA.filter((lesson) => lesson.level === pickerLevel)}
            value={pickerRow}
            onSelect={(selection) => {
              setRows((prev) => prev.map((row) => row.id === pickerRow.id
                ? { ...row, ...selection, manualContent: '', manualEdited: true }
                : row));
              showToast('تم ربط الحصة بمصدرها من المذكرات وحفظ التعديل.');
            }}
          />
        </div>
      )}

      {/* Full-Screen Print & Preview Modal */}
      {showBooklet && (
        <LogbookPrintBook
          config={notebookConfig}
          gridRows={gridRows}
          entries={orderedRows}
          onClose={() => setShowBooklet(false)}
        />
      )}

      {isPreviewModalOpen && (
        <div className={`fixed inset-0 z-[100] flex flex-col page-desk page-desk--logbook-preview print-preview-root print-orientation-${orientation}`} dir="rtl">
          {/* Preview Modal Header */}
          <div className="preview-controls h-[56px] bg-[#111827] border-b border-zinc-700 flex items-center justify-between px-3 md:px-5 shrink-0">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-white text-[#111827] grid place-items-center font-extrabold text-[14px]">
                👁️
              </div>
              <div>
                <div className="text-white font-extrabold text-[13px] md:text-[14px] leading-none flex items-center gap-2">
                  <span>معاينة الطباعة الرسمية - {notebookTotalPages} صفحات</span>
                  {previewMode === 'single' && (
                    <span className="bg-emerald-600 text-white text-[10px] px-2 py-0.5 rounded-full font-bold">
                      صفحة واحدة (عينة)
                    </span>
                  )}
                </div>
                <div className="text-zinc-400 text-[10px] mt-1 hidden md:block">
                  A4 ({orientation === 'landscape' ? 'أفقي' : 'عمودي'}) • {hasGeneratedPages ? 'شاملة صفحات الحصص المرتبة حسب التدرجات' : 'الصفحة الأولى والثانية فقط'} • المستويات المسندة: {assignedLevels.join('، ') || '—'}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 md:gap-2">
              <PageTemplateSwitcher className="hidden md:inline-flex" />
              <button
                type="button"
                onClick={() => setIsHwPanelOpen(true)}
                className="inline-flex items-center gap-1.5 bg-blue-900/80 hover:bg-blue-800 text-white border border-blue-700 px-2.5 sm:px-3 py-1.5 rounded-full text-[11px] font-bold transition shadow-sm cursor-pointer"
                title="تخصيص خط اليد والأقلام الملونة في الدفتر"
              >
                <PenTool className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">خط اليد والأقلام</span>
              </button>

              <button
                type="button"
                onClick={handleExportWord}
                className="inline-flex items-center gap-1.5 bg-gray-800 hover:bg-gray-700 text-white px-2.5 sm:px-3 py-1.5 rounded-full text-[11px] font-bold transition shadow-sm cursor-pointer"
                title="تصدير كملف Word كامل وطبق الأصل"
              >
                <FileText className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">تصدير</span> Word
              </button>
              <button
                type="button"
                onClick={() => setShowBooklet(true)}
                className="inline-flex items-center gap-1.5 bg-[#1f6fc9] hover:bg-[#1a5aa8] text-white px-2.5 sm:px-3 py-1.5 rounded-full text-[11px] font-bold transition shadow-sm cursor-pointer"
                title="كتاب الدفتر: غلاف، معلومات واستعمال الزمن، إحصائيات، وأسبوع لكل صفحة أو صفحتين — بالختم بحجمه الطبيعي"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>كتاب الدفتر</span>
              </button>
              <button
                type="button"
                onClick={handlePrintLogbook}
                className="inline-flex items-center gap-1.5 bg-white hover:bg-zinc-100 text-[#164b8b] px-2.5 sm:px-3 py-1.5 rounded-full text-[11px] font-bold transition shadow-sm cursor-pointer"
                title="طباعة الدفتر مباشرة"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>طباعة</span>
              </button>
              <button
                type="button"
                onClick={handleExportPdf}
                className="inline-flex items-center gap-1.5 bg-[#1f6fc9] hover:bg-[#1a5aa8] text-white px-2.5 sm:px-3 py-1.5 rounded-full text-[11px] font-bold transition shadow-sm cursor-pointer"
                title="تصدير كملف PDF عالي الجودة"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>PDF</span>
              </button>

              <div className="flex items-center bg-[#1f2937] border border-zinc-600 rounded-full p-0.5">
                <button
                  type="button"
                  onClick={() => setPreviewZoom((v) => Math.max(25, v - 10))}
                  className="w-6 h-6 sm:w-7 sm:h-7 grid place-items-center rounded-full hover:bg-zinc-700 text-white transition cursor-pointer"
                  title="تصغير"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <span className="text-[10.5px] font-bold text-white min-w-[36px] text-center font-mono">
                  {previewZoom}%
                </span>
                <button
                  type="button"
                  onClick={() => setPreviewZoom((v) => Math.min(150, v + 10))}
                  className="w-6 h-6 sm:w-7 sm:h-7 grid place-items-center rounded-full hover:bg-zinc-700 text-white transition cursor-pointer"
                  title="تكبير"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => setPreviewZoom(calculateOptimalFitZoom())}
                className="hidden xs:inline-flex items-center text-[10.5px] bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-600 px-2 py-1 rounded-full font-bold transition cursor-pointer"
                title="ملاءمة حجم الصفحة تلقائياً مع شاشة جهازك"
              >
                ملاءمة
              </button>

              <button
                type="button"
                onClick={() => setIsPreviewModalOpen(false)}
                className="w-7 h-7 sm:w-8 sm:h-8 grid place-items-center bg-zinc-700 hover:bg-zinc-600 text-white rounded-full transition cursor-pointer"
                title="إغلاق المعاينة"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Preview Scrollable Stage */}
          <div className="flex-1 overflow-auto preview-scroll p-4 md:p-8 page-desk page-desk--logbook-preview">
            <div
              className="flex flex-col items-center gap-8 md:gap-10 w-full"
              style={{ transform: `scale(${previewZoom / 100})`, transformOrigin: 'top center' }}
            >
              {renderNotebookIntroPage(true)}
              {React.cloneElement(renderCoverFirstPage(), { 'data-preview-export-page': 'true' })}
              {hasGeneratedPages && previewPagesToDisplay.map((pageRows, pageIdx) => (
                <SheetTemplate
                  key={`preview-page-${pageIdx}`}
                  pageRows={pageRows}
                  allRows={orderedRows}
                  pageIndex={pageIdx}
                  totalPages={notebookTotalPages}
                  pageOffset={2}
                  config={notebookConfig}
                  assignedLevels={assignedLevels}
                  startDate={startDate}
                  pageDimensions={pageDimensions}
                  buildHierarchicalContent={buildHierarchicalContent}
                  findPreviousComparableCurriculumRow={findPreviousComparableCurriculumRow}
                  getSchoolWeekKey={getSchoolWeekKey}
                  getSchoolWeekNumber={getSchoolWeekNumber}
                  formatLogbookDateLabel={formatLogbookDateLabel}
                  onUpdateRow={handleUpdateLogbookRow}
                  onEditRow={openManualLessonEditor}
                  emptyFillerRows={visiblePaginatedA4Pages[previewMode === 'single' ? 0 : pageIdx]?.emptyFillerRows}
                />
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Timetable Standalone Official Modal */}
      {isTimetableModalOpen && (
        <div className="timetable-print-root fixed inset-0 z-[110] flex flex-col bg-[#1f2937]/90 backdrop-blur-sm print:bg-white print:p-0 print:m-0" dir="rtl">
          {/* Top Bar (hidden during print) */}
          <div className="no-print h-[56px] bg-[#111827] border-b border-zinc-700 flex items-center justify-between px-4 md:px-6 shrink-0">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-emerald-700 text-white grid place-items-center font-extrabold text-[14px]">
                <TableIcon className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-white font-extrabold text-[14px]">
                  جدول استعمال الزمن الأسبوعي للأستاذ
                </h3>
                <p className="text-zinc-400 text-[11px]">
                  الوثيقة الرسمية المنظمة للحصص • {totalFilledTimetableSlots} حصة أسبوعياً
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setIsTimetableModalOpen(false);
                  setIsSetupPanelOpen(true);
                }}
                className="inline-flex items-center gap-1.5 bg-amber-500 hover:bg-amber-400 text-zinc-950 px-3.5 py-1.5 rounded-full text-[11px] font-black shadow-sm transition cursor-pointer"
                title="فتح محرر استعمال الزمن لتعديل الأقسام والأفواج"
              >
                <TableIcon className="w-3.5 h-3.5" />
                <span>تعديل الأقسام والجدول</span>
              </button>
              <button
                type="button"
                onClick={() => setIsPeriodsEditable((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-bold shadow-sm transition cursor-pointer border ${isPeriodsEditable ? 'bg-amber-500 hover:bg-amber-400 text-zinc-900 border-amber-300' : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border-zinc-600'}`}
                title="إظهار أو إخفاء أزرار إضافة وحذف الفترات"
              >
                <TableIcon className="w-3.5 h-3.5" />
                <span>{isPeriodsEditable ? 'إنهاء تعديل الفترات' : 'تعديل الفترات'}</span>
              </button>
              <button
                type="button"
                onClick={handleSaveTimetable}
                className="inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-500 text-white px-3.5 py-1.5 rounded-full text-[11px] font-black shadow-sm transition cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>حفظ استعمال الزمن</span>
              </button>
              <button
                type="button"
                onClick={handlePrintTimetable}
                className="inline-flex items-center gap-1.5 bg-white hover:bg-zinc-100 text-[#164b8b] px-3.5 py-1.5 rounded-full text-[11px] font-bold shadow-sm transition cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>طباعة</span>
              </button>
              <button
                type="button"
                onClick={handleExportTimetablePdf}
                className="inline-flex items-center gap-1.5 bg-[#1f6fc9] hover:bg-[#1a5aa8] text-white px-3.5 py-1.5 rounded-full text-[11px] font-bold shadow-sm transition cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>تحميل PDF</span>
              </button>
              <button
                type="button"
                onClick={handleExportTimetableWord}
                className="inline-flex items-center gap-1.5 bg-blue-700 hover:bg-blue-800 text-white px-3.5 py-1.5 rounded-full text-[11px] font-bold shadow-sm transition cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>تحميل Word</span>
              </button>
              <button
                type="button"
                onClick={() => setIsTimetableModalOpen(false)}
                className="w-8 h-8 grid place-items-center bg-zinc-700 hover:bg-zinc-600 text-white rounded-full transition cursor-pointer mr-2"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Timetable Document Sheet */}
          <div className="flex-1 overflow-auto p-4 md:p-8 flex justify-center bg-[#1f2937] print:p-0 print:bg-white">
            <div
              id="official-printable-timetable"
              className="bg-white shadow-[0_25px_80px_rgba(0,0,0,0.5)] rounded-[2px] p-8 w-[297mm] min-h-[210mm] max-w-full print:shadow-none print:w-full print:min-h-0 print:p-6 text-zinc-900 flex flex-col justify-between border border-zinc-200"
            >
              <div>
                {/* Algerian Top Flag Bar */}
                <div className="h-1.5 flex -mx-[2px] mb-4">
                  <div className="flex-1 bg-[#006233]" />
                  <div className="flex-1 bg-[#D21034]" />
                </div>

                {/* Republic Header */}
                <div className="text-center pb-3 border-b-2 border-emerald-900/20">
                  <div className="text-[14px] font-black flex items-center justify-center gap-2 text-zinc-900">
                    <span>🇩🇿</span> الجمهورية الجزائرية الديمقراطية الشعبية
                  </div>
                  <div className="text-[12px] font-bold text-zinc-700 mt-0.5">وزارة التربية الوطنية</div>
                </div>

                {/* Teacher & Institution Info */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 bg-[#f0fdf4] border border-emerald-200 rounded-xl p-3 my-4 text-[11px]">
                  <div>
                    <span className="text-zinc-500 font-medium">مديرية التربية لولاية:</span>{' '}
                    <b className="text-zinc-800">{wilaya || config.directorate || '—'}</b>
                  </div>
                  <div>
                    <span className="text-zinc-500 font-medium">المتوسطة:</span>{' '}
                    <b className="text-zinc-800">{school || config.schoolName || '—'}</b>
                  </div>
                  <div>
                    <span className="text-zinc-500 font-medium">الأستاذ(ة):</span>{' '}
                    <b className="text-zinc-800">{teacher || config.teacherName || '—'}</b>
                  </div>
                  <div>
                    <span className="text-zinc-500 font-medium">المادة:</span>{' '}
                    <b className="text-emerald-900">علوم الطبيعة والحياة</b>
                  </div>
                  <div>
                    <span className="text-zinc-500 font-medium">الرتبة:</span>{' '}
                    <b className="text-zinc-800">{config.teacherGrade || 'أستاذ التعليم المتوسط'}</b>
                  </div>
                  <div>
                    <span className="text-zinc-500 font-medium">السنة الدراسية:</span>{' '}
                    <b className="text-zinc-800">{config.schoolYear || '2026-2027'}</b>
                  </div>
                  <div>
                    <span className="text-zinc-500 font-medium">المستويات المسندة:</span>{' '}
                    <b className="text-zinc-800">{assignedLevels.join(' • ') || '—'}</b>
                  </div>
                  <div>
                    <span className="text-zinc-500 font-medium">الحجم الساعي الأسبوعي:</span>{' '}
                    <b className="text-[#164b8b] font-mono text-[12px]">{totalFilledTimetableSlots} ساعة</b>
                  </div>
                </div>

                {/* Document Title Banner */}
                <div className="bg-[#164b8b] text-white text-center py-2 px-4 rounded-lg font-black text-[14px] mb-4 shadow-sm flex items-center justify-between">
                  <span>جدول استعمال الزمن الأسبوعي الرسمي للأستاذ</span>
                  <span className="text-[11px] bg-white/20 px-3 py-0.5 rounded-full font-bold">
                    نظام الدوام بفترتين: صباحية ومسائية
                  </span>
                </div>

                {/* Timetable Table */}
                <table className="w-full border-collapse border-2 border-emerald-900/30 text-[11px] text-center mb-5">
                  <thead>
                    <tr className="bg-[#164b8b] text-white font-extrabold text-[11px]">
                      <th className="border border-emerald-800 px-3 py-2 w-[120px]">اليوم \ التوقيت</th>
                      {gridRows.map((r) => (
                        <th key={r.id} className="border border-emerald-800 px-2 py-2 font-mono">
                          {(r.time || '').replace(/\s*-\s*/, ' ➔ ')}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {WEEK_DAYS.map((day, idx) => (
                      <tr key={day} className={idx % 2 === 0 ? 'bg-white' : 'bg-zinc-50/70'}>
                        <td className="border border-zinc-300 font-black bg-emerald-50 text-emerald-950 px-3 py-2 text-[12px]">
                          {day}
                        </td>
                        {gridRows.map((r) => {
                          const val = r.cells[day] || '';
                          const lvl = detectLevelFromSection(val);
                          let colorStyle = 'text-zinc-300';
                          if (val) {
                            if (lvl === '4م') colorStyle = 'bg-red-50 text-red-900 font-black border-red-300';
                            else if (lvl === '3م') colorStyle = 'bg-amber-50 text-amber-900 font-black border-amber-300';
                            else if (lvl === '2م') colorStyle = 'bg-blue-50 text-blue-900 font-black border-blue-300';
                            else colorStyle = 'bg-emerald-50 text-emerald-900 font-black border-emerald-300';
                          }
                          return (
                            <td key={r.id} className={`border border-zinc-300 p-2 text-center text-[12px] font-bold ${colorStyle}`}>
                              {val || '—'}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>

                {/* Breakdown Summary */}
                <div className="grid grid-cols-5 gap-2 text-center text-[10px] mb-6">
                  {levelStats.map((item) => (
                    <div key={item.level} className={`rounded-lg border p-2 ${levelColors[item.level] || 'border-zinc-200 bg-zinc-50'}`}>
                      <div className="font-black text-[12px]">{item.level}</div>
                      <div className="font-bold mt-0.5">{item.slots} ساعة أسبوعياً</div>
                      <div className="text-[9px] text-zinc-500">{item.sections} قسم</div>
                    </div>
                  ))}
                  <div className="rounded-lg border border-emerald-300 bg-emerald-50 p-2 text-emerald-950">
                    <div className="font-black text-[12px]">المجموع الكلي</div>
                    <div className="font-extrabold text-[13px] text-[#164b8b] mt-0.5 font-mono">{totalFilledTimetableSlots} ساعة</div>
                    <div className="text-[9px] text-emerald-700">{assignedSectionsList.length} أقسام مسندة</div>
                  </div>
                </div>
              </div>

              {/* Official Signatures Section */}
              <div className="border-t-2 border-dashed border-zinc-300 pt-4 mt-6">
                <div className="grid grid-cols-3 gap-6 text-center text-[11px]">
                  <div className="border border-zinc-200 rounded-lg p-3 bg-zinc-50/50 min-h-[90px] flex flex-col justify-between">
                    <div className="font-extrabold text-zinc-800">تأشيرة وتوقيع الأستاذ(ة)</div>
                    <div className="text-[9px] text-zinc-400 mt-6">التاريخ: ........................</div>
                  </div>
                  <div className="border border-zinc-200 rounded-lg p-3 bg-zinc-50/50 min-h-[90px] flex flex-col justify-between">
                    <div className="font-extrabold text-zinc-800">تأشيرة وتوقيع السيد مدير المؤسسة</div>
                    <div className="text-[9px] text-zinc-400 mt-6">التاريخ: ........................</div>
                  </div>
                  <div className="border border-zinc-200 rounded-lg p-3 bg-zinc-50/50 min-h-[90px] flex flex-col justify-between">
                    <div className="font-extrabold text-zinc-800">تأشيرة السيد مفتش التعليم المتوسط</div>
                    <div className="text-[9px] text-zinc-400 mt-6">التاريخ: ........................</div>
                  </div>
                </div>
                <div className="flex justify-between items-center text-[9px] text-zinc-400 mt-4 pt-2 border-t border-zinc-100">
                  <span>وثيقة رسمية صادرة عن دفتر الأستاذ الرقمي 🇩🇿</span>
                  <span>الجمهورية الجزائرية الديمقراطية الشعبية — وزارة التربية الوطنية</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Page Footer */}
      <footer className="no-print text-center text-[10px] text-zinc-500 py-6 border-t border-zinc-200 bg-white">
        الدفتر اليومي - استعمال زمن جدولي • A4 • توزيع ذكي حسب المحتوى • علوم الطبيعة والحياة للطور المتوسط • 🇩🇿 •{' '}
        {totalFilledTimetableSlots} حصة أسبوعياً • {assignedLevels.length} مستويات مسندة
      </footer>
      <HandwritingStylePanel
        isOpen={isHwPanelOpen}
        onClose={() => setIsHwPanelOpen(false)}
        showToast={showToast}
      />

      {recalled1amBundle && (
        <div
          className="fixed inset-0 z-[120] bg-black/65 backdrop-blur-xs flex items-center justify-center p-4 no-print"
          dir="rtl"
          onClick={() => setRecalled1amBundle(null)}
        >
          <div
            className="bg-white rounded-2xl p-5 max-w-3xl w-full max-h-[88vh] overflow-y-auto shadow-2xl space-y-4 border border-emerald-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between border-b pb-3 gap-2">
              <div>
                <div className="text-xs font-black text-emerald-800">
                  أرشيف السنة الأولى متوسط — مذكرة {recalled1amBundle.lesson.memoNumber} (ص {recalled1amBundle.lesson.sourcePage})
                </div>
                <h3 className="font-black text-base text-slate-900 mt-0.5">
                  {recalled1amBundle.lesson.ta3alom} — {recalled1amBundle.activity.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setRecalled1amBundle(null)}
                className="p-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div className="bg-blue-50/70 p-3 rounded-xl border border-blue-200 whitespace-pre-wrap">
                <strong className="text-blue-950 block mb-1">تعليمات النشاط:</strong>
                {recalled1amBundle.activity.instructions}
              </div>
              <div className="bg-emerald-50/70 p-3 rounded-xl border border-emerald-200 whitespace-pre-wrap">
                <strong className="text-emerald-950 block mb-1">الإجابات والاستنتاجات:</strong>
                {recalled1amBundle.activity.answersAndConclusions}
              </div>
            </div>

            {recalled1amBundle.experiments.length > 0 && (
              <div className="space-y-2 text-xs">
                <strong className="text-indigo-950 block">التجارب المخبرية المرتبطة ({recalled1amBundle.experiments.length}):</strong>
                {recalled1amBundle.experiments.map((exp) => (
                  <div key={exp.id} className="p-2.5 rounded-xl bg-indigo-50/60 border border-indigo-200 space-y-1">
                    <div className="font-black text-indigo-900">{exp.title}</div>
                    <div><strong>الأدوات:</strong> {exp.tools.join('، ')}</div>
                    <div><strong>الملاحظة:</strong> {exp.observation}</div>
                    <div><strong>الاستنتاج:</strong> {exp.conclusion}</div>
                  </div>
                ))}
              </div>
            )}

            {recalled1amBundle.media.length > 0 && (
              <div>
                <strong className="text-cyan-950 text-xs block mb-2">الوسائط الأصلية ({recalled1amBundle.media.length}):</strong>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {recalled1amBundle.media.map((med) => (
                    <div key={med.id} className="border border-slate-200 rounded-xl p-1.5 bg-slate-50 text-center">
                      <img src={med.imageUrl} alt={med.title} className="w-full h-20 object-contain rounded" />
                      <div className="text-[10px] font-bold text-slate-700 mt-1 line-clamp-2">{med.title}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {recalled1amBundle.evaluations[0] && (
              <div className="p-3 rounded-xl bg-rose-50/70 border border-rose-200 text-xs whitespace-pre-wrap">
                <strong className="text-rose-950 block mb-1">تقويم المورد:</strong>
                {recalled1amBundle.evaluations[0].prompt}
              </div>
            )}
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
