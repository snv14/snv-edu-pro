import type { LogEntry } from '../components/DailyLogbook';
import { DEFAULT_JOURNAL_SETTINGS, type JournalReview, type JournalSettings, type ReviewerRole, type SessionNature } from './model';

export function weekStart(date: string): string {
  const d = new Date(`${date}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return '';
  d.setUTCDate(d.getUTCDate() - d.getUTCDay());
  return d.toISOString().slice(0, 10);
}
export function addJournalDays(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return '';
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
export function sessionNature(text: string): SessionNature {
  if (/تصحيح.*اختبار/.test(text)) return 'exam_correction';
  if (/تصحيح.*فرض/.test(text)) return 'test_correction';
  if (/غياب/.test(text)) return 'absence';
  if (/فرض.*مادة اخرى/.test(text)) return 'other_subject';
  if (/اختبار|إختبار|امتحان/.test(text)) return 'exam';
  if (/فرض/.test(text)) return 'test';
  return 'lesson';
}
export function draftReview(row: LogEntry, occurrence = 1): JournalReview {
  return { status: 'draft', nature: sessionNature(row.content), occurrence, approvals: {}, events: [] };
}
export function annotateJournalRows(rows: LogEntry[]): LogEntry[] {
  const counts = new Map<string, number>();
  const sorted = [...rows].sort((a, b) => a.dateStr.localeCompare(b.dateStr) || a.time.localeCompare(b.time));
  const annotated = new Map<string, LogEntry>();
  for (const row of sorted) {
    const key = `${weekStart(row.dateStr.slice(0, 10))}|${row.section.replace(/\s*\(فوج.*$/, '').trim()}`;
    const occurrence = (counts.get(key) || 0) + 1;
    counts.set(key, occurrence);
    annotated.set(row.id, { ...row, journal: row.journal || draftReview(row, occurrence) });
  }
  return rows.map(row => annotated.get(row.id)!);
}
export function submitJournalWeek(rows: LogEntry[], date: string, teacher: string, at = new Date().toISOString()): LogEntry[] {
  const start = weekStart(date), end = addJournalDays(start, 7);
  if (!start || !teacher.trim()) throw new Error('أدخل اسم الأستاذ قبل تقديم الأسبوع.');
  const pending = rows.filter(r => weekStart(r.dateStr.slice(0, 10)) === start && r.journal?.status !== 'approved');
  if (!pending.length || pending.some(r => !r.content.trim())) throw new Error('راجع محتوى جميع حصص الأسبوع أولاً.');
  return rows.map(row => {
    if (row.dateStr.slice(0, 10) < start || row.dateStr.slice(0, 10) >= end || row.journal?.status === 'approved' || row.journal?.status === 'submitted') return row;
    const journal = row.journal || draftReview(row);
    return { ...row, journal: { ...journal, status: 'submitted', events: [...journal.events, { action: 'submitted', at, by: teacher }] } };
  });
}
export function approveJournalWeek(
  rows: LogEntry[], date: string, role: ReviewerRole, name: string,
  settings: JournalSettings = DEFAULT_JOURNAL_SETTINGS, at = new Date().toISOString(),
): LogEntry[] {
  const start = weekStart(date);
  if (!start || !name.trim()) throw new Error('أدخل اسم المؤشر.');
  const week = rows.filter(r => weekStart(r.dateStr.slice(0, 10)) === start && r.journal?.status !== 'approved');
  if (!week.length || week.some(r => r.journal?.status !== 'submitted')) throw new Error('قدّم الأسبوع للمراجعة أولاً.');
  if (!settings.approvalOrder.includes(role)) throw new Error('هذا التأشير غير مطلوب.');
  const prior = settings.approvalOrder.slice(0, settings.approvalOrder.indexOf(role));
  if (week.some(r => prior.some(p => !r.journal?.approvals[p]))) throw new Error('أكمل التأشير السابق أولاً.');
  return rows.map(row => {
    if (weekStart(row.dateStr.slice(0, 10)) !== start || row.journal?.status !== 'submitted' || row.journal.approvals[role]) return row;
    const approvals = { ...row.journal.approvals, [role]: { name: name.trim(), at } };
    return { ...row, journal: { ...row.journal, approvals,
      status: settings.approvalOrder.every(r => approvals[r]) ? 'approved' : 'submitted',
      events: [...row.journal.events, { action: 'approved', at, by: name.trim() }] } };
  });
}
/** An approved record is immutable. Corrections are new, linked drafts. */
export function createJournalRevision(row: LogEntry, content: string, by: string, id: string, at = new Date().toISOString()): LogEntry {
  if (row.journal?.status !== 'approved' || !content.trim() || !by.trim() || !id || id === row.id) throw new Error('تعذر إنشاء التعديل.');
  return { ...row, id, content: content.trim(), manualContent: content.trim(), manualEdited: true,
    journal: { ...draftReview(row, row.journal.occurrence), revisionOf: row.id,
      events: [{ action: 'revision', at, by: by.trim() }] } };
}
export function preserveApprovedJournalRows(previous: LogEntry[], next: LogEntry[]): LogEntry[] {
  const approved = new Map(previous.filter(r => r.journal?.status === 'approved').map(r => [r.id, r]));
  if (!approved.size) return next;
  const result = next.map(row => approved.get(row.id) || row);
  const ids = new Set(result.map(r => r.id));
  for (const row of approved.values()) if (!ids.has(row.id)) result.push(row);
  return result;
}
export function journalDelay(actual: number | null, reference: number | null, threshold = 8): number | null {
  if (actual === null || reference === null) return null;
  const delay = Math.max(0, reference - actual);
  return delay > threshold ? Math.round(delay * 10) / 10 : null;
}
export function sectionJournalProgress(rows: LogEntry[], date: string) {
  const start = weekStart(date), end = addJournalDays(start, 7);
  const week = rows.filter(r => r.dateStr.slice(0, 10) >= start && r.dateStr.slice(0, 10) < end && !r.journal?.revisionOf);
  return [...new Set(week.map(r => r.section.replace(/\s*\(فوج.*$/, '').trim()))].map(section => {
    const entries = week.filter(r => r.section.replace(/\s*\(فوج.*$/, '').trim() === section);
    return { section, currentWeek: entries.find(r => r.weekNumber)?.weekNumber ?? null,
      sessionsDone: entries.filter(r => r.completionStatus === 'completed').length };
  });
}
export function monthlyJournalReport(rows: LogEntry[], month: string) {
  const selected = rows.filter(r => r.dateStr.startsWith(month) && !r.journal?.revisionOf);
  const bySection = new Map<string, { total: number; completed: number; approved: number }>();
  for (const r of selected) {
    const item = bySection.get(r.section) || { total: 0, completed: 0, approved: 0 };
    item.total++;
    if (r.completionStatus === 'completed') item.completed++;
    if (r.journal?.status === 'approved') item.approved++;
    bySection.set(r.section, item);
  }
  return [...bySection].map(([section, counts]) => ({ section, ...counts }));
}
