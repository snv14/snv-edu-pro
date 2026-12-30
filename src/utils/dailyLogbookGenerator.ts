import type { LogEntry, TimetableGridRow, HolidayEntry } from '../components/DailyLogbook';

/** A merged group row may contain more than one ISO date. */
export function isLogbookRowOnOrAfter(dateStr: string, startDate: string): boolean {
  const dates: string[] = dateStr.match(/\d{4}-\d{2}-\d{2}/g) || [];
  return dates.every((date) => date >= startDate);
}

export function formatDateToIsoString(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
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

export function normalizeBaseSection(raw: string): string {
  let s = String(raw || '').trim();
  s = s.replace(/([1234])\s*م\s*(\d+)/g, '$1م$2');
  s = s.replace(/[-—–/\\+]+$/, '').trim();
  s = s.replace(/^[-—–/\\+]+/, '').trim();
  s = s.replace(/\(\s*\)/g, '').trim();
  return s || raw;
}

export function extractGroupInfo(sec: string): {
  baseSection: string;
  isGroup: boolean;
  groupNumber: number;
  rawGroup?: string;
  level: '1م' | '2م' | '3م' | '4م';
  isMerged?: boolean;
  groupNumbers?: number[];
} {
  const raw = String(sec || '').trim();
  const level = detectLevelFromSection(raw) || '1م';

  if (!raw) {
    return {
      baseSection: 'قسم غير محدد',
      isGroup: false,
      groupNumber: 0,
      level,
      isMerged: false,
    };
  }

  const mergedMatch = raw.match(/(?:[-—/–\s]*\(?(?:أفواج|فوج|فـ|ف)\s*([1234أبab])\s*(?:\+|و|&|\/|مع)\s*(?:أفواج|فوج|فـ|ف)?\s*([1234أبab])\)?\s*)/i);
  if (mergedMatch) {
    const base = normalizeBaseSection(raw.replace(mergedMatch[0], ''));
    const parseNum = (s: string) => {
      const low = s.toLowerCase();
      if (low === 'أ' || low === 'a') return 1;
      if (low === 'ب' || low === 'b') return 2;
      return parseInt(s, 10) || 1;
    };
    const g1 = parseNum(mergedMatch[1]);
    const g2 = parseNum(mergedMatch[2]);
    return {
      baseSection: base || raw,
      isGroup: true,
      isMerged: true,
      groupNumber: g1,
      groupNumbers: [g1, g2],
      rawGroup: `ف${g1}+ف${g2}`,
      level,
    };
  }

  const parseGroupNumber = (str: string): number => {
    const low = str.toLowerCase();
    if (low === 'أ' || low === 'a') return 1;
    if (low === 'ب' || low === 'b') return 2;
    return parseInt(str, 10) || 1;
  };

  const prefixMatch = raw.match(/^(?:\(?\s*(?:فوج|فـ|ف|grp|group|g)\s*([1234أبab])\s*\)?\s*[-—/–\s]*)/i);
  if (prefixMatch) {
    const gNum = parseGroupNumber(prefixMatch[1]);
    const base = normalizeBaseSection(raw.replace(prefixMatch[0], ''));
    return {
      baseSection: base || raw,
      isGroup: true,
      isMerged: false,
      groupNumber: gNum,
      rawGroup: `ف${gNum}`,
      level,
    };
  }

  const groupMatch = raw.match(/(?:[-—/–\s]*\(?\s*(?:فوج|فـ|ف|grp|group|g)\s*([1234أبab])\s*\)?\s*)/i);
  if (groupMatch) {
    const gNum = parseGroupNumber(groupMatch[1]);
    const base = normalizeBaseSection(raw.replace(groupMatch[0], ''));
    return {
      baseSection: base || raw,
      isGroup: true,
      isMerged: false,
      groupNumber: gNum,
      rawGroup: `ف${gNum}`,
      level,
    };
  }

  const genericMatch = raw.match(/(?:[-—/–\s]*\(?\s*(?:فوج|مخبر|عمل مخبري)\s*\)?\s*)/i);
  if (genericMatch) {
    const base = normalizeBaseSection(raw.replace(genericMatch[0], ''));
    return {
      baseSection: base || raw,
      isGroup: true,
      isMerged: false,
      groupNumber: 1,
      rawGroup: 'فوج',
      level,
    };
  }

  return {
    baseSection: normalizeBaseSection(raw),
    isGroup: false,
    groupNumber: 0,
    level,
    isMerged: false,
  };
}

export function getBaseSection(sec: string): string {
  return extractGroupInfo(sec).baseSection;
}

function getTimeMinutes(timeStr: string): number {
  if (!timeStr) return 9999;
  const match = timeStr.match(/(\d{1,2})[:h](\d{2})/i);
  if (match) {
    return parseInt(match[1], 10) * 60 + parseInt(match[2], 10);
  }
  return 9999;
}

function getEndTimeMinutes(timeStr: string): number | null {
  if (!timeStr) return null;
  const matches = Array.from(timeStr.matchAll(/(\d{1,2})[:h](\d{2})/gi));
  if (matches.length >= 2) {
    return parseInt(matches[1][1], 10) * 60 + parseInt(matches[1][2], 10);
  }
  return null;
}

/**
 * التحقق من أن الحصة تقع حصراً ضمن فترات الدوام الرسمي المعتمد (الصباح 08:00-12:00 أو المساء 13:30-17:30).
 */
export function isValidTimetablePeriod(timeStr: string): boolean {
  const start = getTimeMinutes(timeStr);
  if (start === 9999) return false;
  const end = getEndTimeMinutes(timeStr);
  const inMorning = start >= 8 * 60 && start < 12 * 60 && (end === null || end <= 12 * 60);
  const inAfternoon = start >= 13 * 60 + 30 && start < 17 * 60 + 30 && (end === null || end <= 17 * 60 + 30);
  return inMorning || inAfternoon;
}

export type CalendarEventType = 'holiday' | 'exam' | 'test' | 'official_exam';

/** End of the selected calendar period, exclusive. */
export function getLogbookPeriodEnd(startDate: string, period = 'سنة'): string {
  const date = new Date(`${startDate}T12:00:00`);
  if (Number.isNaN(date.getTime())) return '';
  const days =
    period === 'أسبوع' || period === 'أسبوع واحد'
      ? 7
      : period === 'أسبوعين'
      ? 14
      : period === 'شهر'
      ? 30
      : period === 'فصل' || period === 'ثلاثي'
      ? 90
      : 365;
  date.setDate(date.getDate() + days);
  return formatDateToIsoString(date);
}
