import React, { useEffect, useMemo, useState } from 'react';
import type { LogEntry, TimetableGridRow } from './DailyLogbook';
import { NATURE_LABELS, ROLE_LABELS, type JournalLevel, type JournalReferences, type JournalSettings, type ReviewerRole, type SessionNature } from '../dailybook/model';
import { addJournalDays, approveJournalWeek, createJournalRevision, journalDelay, monthlyJournalReport, submitJournalWeek, weekStart } from '../dailybook/journalWorkflow';
import { mergeJournalReferences, readJournalStore, saveJournalStore, type JournalStore } from '../dailybook/store';
import { parseProgramTables, parseProgressionTables, readWordTables } from '../dailybook/wordImport';
import { annualRowWeek, readAnnualPlan } from '../utils/annualLogbook';
import { detectLevelFromSection } from '../utils/dailyLogbookGenerator';
import {
  browserStorage, createOrOpenWeeklyRecord, findWeeklyRecord, linkedEntryIds, listTimetableSections,
  normalizeSectionKey, readWeeklyRecords, refreshWeeklyRecordLinks, type WeeklyJournalRecord,
} from '../dailybook/weeklyJournalStore';

interface Props {
  rows: LogEntry[];
  setRows: React.Dispatch<React.SetStateAction<LogEntry[]>>;
  startDate: string;
  teacher: string;
  gridRows: TimetableGridRow[];
  schoolYear: string;
  subject: string;
  showToast: (message: string) => void;
  onGenerate: (date: string) => boolean;
}
const inputClass = 'rounded border border-slate-300 bg-white px-2 py-1 text-sm text-slate-900';
const buttonClass = 'rounded bg-emerald-700 px-3 py-2 text-sm font-bold text-white disabled:opacity-40';
const levels: JournalLevel[] = ['1am', '2am', '3am', '4am'];
const levelNames: Record<JournalLevel, string> = { '1am': 'الأولى', '2am': 'الثانية', '3am': 'الثالثة', '4am': 'الرابعة' };
const statusNames = { draft: 'مسودة', submitted: 'قيد التأشير', approved: 'معتمد' };

export function WeeklyJournalPanel({ rows, setRows, startDate, teacher, gridRows, schoolYear, subject, showToast, onGenerate }: Props) {
  const [store, setStore] = useState<JournalStore>(readJournalStore);
  const [settings, setSettings] = useState<JournalSettings>(() => readJournalStore().settings);
  const [date, setDate] = useState(() => weekStart(startDate || new Date().toISOString().slice(0, 10)));
  const [month, setMonth] = useState(date.slice(0, 7));
  const [level, setLevel] = useState<JournalLevel>('2am');
  const [importKind, setImportKind] = useState<'program' | 'weeks'>('weeks');
  const [preview, setPreview] = useState<{ data: Partial<JournalReferences>; warnings: string[] } | null>(null);
  const [revision, setRevision] = useState<{ id: string; content: string } | null>(null);
  const [reviewer, setReviewer] = useState('');
  const [reviewRole, setReviewRole] = useState<ReviewerRole>('manager');
  const [journalSection, setJournalSection] = useState('');
  const [weeklyRecords, setWeeklyRecords] = useState<WeeklyJournalRecord[]>(() => readWeeklyRecords(browserStorage()));
  const [journalNotice, setJournalNotice] = useState<{ tone: 'ok' | 'warn' | 'error'; text: string } | null>(null);
  const sectionOptions = useMemo(() => listTimetableSections(gridRows), [gridRows]);
  useEffect(() => { if (startDate) { setDate(weekStart(startDate)); setMonth(startDate.slice(0, 7)); } }, [startDate]);
  useEffect(() => { if (!settings.approvalOrder.includes(reviewRole)) setReviewRole(settings.approvalOrder[0]); }, [settings.approvalOrder, reviewRole]);
  const week = weekStart(date), end = addJournalDays(week, 7);
  const selected = useMemo(() => rows.filter(r => r.dateStr.slice(0, 10) >= week && r.dateStr.slice(0, 10) < end)
    .sort((a, b) => a.dateStr.localeCompare(b.dateStr) || a.time.localeCompare(b.time)), [rows, week, end]);
  const report = useMemo(() => monthlyJournalReport(rows, month), [rows, month]);
  const pending = selected.some(r => r.journal?.status === 'submitted');
  const visibleSelected = useMemo(() => journalSection
    ? selected.filter(r => normalizeSectionKey(r.section) === journalSection) : selected, [selected, journalSection]);
  const currentRecord = journalSection ? findWeeklyRecord(weeklyRecords, journalSection, week) : undefined;
  const linkedCount = journalSection ? linkedEntryIds(rows, journalSection, week).length : 0;
  useEffect(() => { setJournalNotice(null); }, [journalSection, week]);
  const today = new Date();
  const todayIso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const currentWeek = weekStart(todayIso);
  const needsGeneration = useMemo(() => {
    if (today.getDay() !== 4 || rows.some(r => weekStart(r.dateStr.slice(0, 10)) === currentWeek)) return false;
    const assigned = new Set(gridRows.flatMap(g => Object.values(g.cells || {}).map(s => detectLevelFromSection(String(s || ''))))
      .filter(Boolean).map(l => `${l![0]}am`));
    const plan = readAnnualPlan(schoolYear);
    return (['1am', '2am', '3am', '4am'] as const).some(l => assigned.has(l) && plan.rows[l].some((r, i) =>
      !r.isHoliday && r.lessonType !== 'holiday' && annualRowWeek(r, i, plan.settingsByLevel[l]) === currentWeek));
  }, [todayIso, currentWeek, rows, gridRows, schoolYear, store]);
  const createJournal = () => {
    const storage = browserStorage();
    if (!storage) { setJournalNotice({ tone: 'error', text: 'التخزين المحلي غير متاح في هذا المتصفح.' }); return; }
    const result = createOrOpenWeeklyRecord(storage, { section: journalSection, date }, gridRows, rows, new Date().toISOString());
    if ('message' in result) { setJournalNotice({ tone: 'error', text: result.message }); return; }
    setWeeklyRecords(readWeeklyRecords(storage));
    setJournalNotice(result.status === 'exists'
      ? { tone: 'warn', text: `يوجد دفتر لهذا القسم في هذا الأسبوع (بداية ${result.record.weekStart}). استعمل «فتح الدفتر الموجود» بدل إنشاء نسخة جديدة.` }
      : { tone: 'ok', text: `تم إنشاء دفتر الأسبوع لـ ${journalSection} وربطه بـ ${result.record.entryIds.length} حصة.` });
  };
  const openExistingJournal = () => {
    const storage = browserStorage();
    if (!storage || !currentRecord) return;
    const refreshed = refreshWeeklyRecordLinks(storage, currentRecord, rows, new Date().toISOString());
    setWeeklyRecords(readWeeklyRecords(storage));
    setDate(refreshed.weekStart);
    setJournalNotice({ tone: 'ok', text: `تم فتح دفتر ${refreshed.sectionKey} للأسبوع ${refreshed.weekStart}.` });
  };
  const updateSettings = (patch: Partial<JournalSettings>) => setSettings(s => ({ ...s, ...patch }));
  const run = (action: () => void) => { try { action(); } catch (e) { showToast(e instanceof Error ? e.message : 'تعذر تنفيذ العملية.'); } };
  const persist = (next: JournalStore) => { saveJournalStore(next); setStore(next); };
  const importFile = async (file?: File) => {
    setPreview(null);
    if (!file) return;
    try {
      if (!file.name.toLowerCase().endsWith('.docx')) throw new Error('اختر ملف DOCX.');
      const tables = readWordTables(new Uint8Array(await file.arrayBuffer()));
      if (importKind === 'weeks') {
        const parsed = parseProgressionTables(tables, level, subject, schoolYear);
        setPreview({ data: { weeks: parsed.records }, warnings: parsed.warnings });
      } else {
        const parsed = parseProgramTables(tables, level, subject);
        setPreview({ data: { program: parsed.records }, warnings: parsed.warnings });
      }
    } catch (e) { showToast(e instanceof Error ? e.message : 'تعذر قراءة الملف.'); }
  };
  const saveImport = () => run(() => {
    if (!preview || !(preview.data.program?.length || preview.data.weeks?.length)) return;
    persist({ settings: { ...settings, subject }, references: mergeJournalReferences(store.references, preview.data) });
    setPreview(null); showToast('تم حفظ المرجع بعد المعاينة.');
  });
  const changeRow = (id: string, patch: Partial<LogEntry>) => setRows(old => old.map(r =>
    r.id === id && (!r.journal || r.journal.status === 'draft') ? { ...r, ...patch, manualEdited: true } : r));
  const activeRefs = store.references.weeks.filter(w => w.schoolYear === schoolYear && w.subject === subject && w.from >= week && w.from < end);
  const alerts = levels.flatMap(l => {
    const reference = activeRefs.find(w => w.level === l)?.percent ?? null;
    const total = store.references.weeks.filter(w => w.level === l && w.schoolYear === schoolYear && w.subject === subject && w.kind === 'teaching');
    if (!total.length) return [];
    const done = new Set(rows.filter(r => r.level.startsWith(l[0]) && r.completionStatus === 'completed' && !r.journal?.revisionOf && r.sourceAnnualRowId)
      .map(r => r.sourceAnnualRowId)).size;
    const actual = Math.min(100, done / total.length * 100);
    const delay = journalDelay(actual, reference, settings.delayThreshold);
    return delay === null ? [] : [`السنة ${levelNames[l]} متأخرة بـ ${delay} نقطة مئوية وفق الحصص المنجزة المسجلة.`];
  });
  const previewRows = preview?.data.program || preview?.data.weeks || [];
  return <details dir="rtl" className="no-print mb-5 rounded-xl border border-emerald-200 bg-white p-4 text-slate-800">
    <summary className="cursor-pointer font-bold text-emerald-800">الدفتر اليومي الآلي · الأسبوع والمراجعة
      {needsGeneration && <span className="mr-2 text-amber-700"> · تذكير بتوليد الأسبوع</span>}
      {rows.some(r => r.journal?.status === 'submitted') && <span className="mr-2 text-amber-700"> · أسابيع تنتظر التأشير</span>}
    </summary>
    <div className="mt-4 space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <label>تاريخ الأسبوع <input className={inputClass} type="date" value={date} onChange={e => setDate(e.target.value)} /></label>
        <button className={buttonClass} disabled={!week} onClick={() => run(() => showToast(onGenerate(week) ? 'تم توليد الأسبوع للمراجعة.' : 'لم تُولد حصص. راجع استعمال الزمن وتحذيرات التدرج.'))}>توليد الأسبوع</button>
        <button className={buttonClass} disabled={!selected.length || pending} onClick={() => run(() => {
          submitJournalWeek(rows, week, teacher);
          setRows(old => submitJournalWeek(old, week, teacher)); showToast('تم تقديم الأسبوع للتأشير.');
        })}>تقديم للمراجعة</button>
      </div>
      <div className="space-y-2 rounded border border-emerald-100 p-3">
        <div className="font-bold text-emerald-800">دفتر الأسبوع للقسم</div>
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="القسم" className={inputClass} value={journalSection} onChange={e => setJournalSection(e.target.value)}>
            <option value="">كل الأقسام</option>
            {sectionOptions.map(s => <option key={s} value={s}>{s}</option>)}
          </select>
          <button className={buttonClass} disabled={!journalSection} onClick={createJournal}>إنشاء دفتر الأسبوع</button>
          {currentRecord && <button className="rounded border border-emerald-600 px-3 py-2 text-sm font-bold text-emerald-800" onClick={openExistingJournal}>فتح الدفتر الموجود</button>}
        </div>
        {journalSection && <p className="text-sm">{currentRecord
          ? `دفتر مسجل منذ ${currentRecord.createdAt.slice(0, 10)} · الحصص المرتبطة: ${linkedCount}`
          : `لا يوجد دفتر لهذا القسم في هذا الأسبوع · الحصص الحالية: ${linkedCount}`}</p>}
        {journalNotice && <p className={`rounded p-2 text-sm ${journalNotice.tone === 'error' ? 'bg-red-50 text-red-800' : journalNotice.tone === 'warn' ? 'bg-amber-50 text-amber-800' : 'bg-emerald-50 text-emerald-800'}`}>{journalNotice.text}</p>}
      </div>
      <div className="flex flex-wrap gap-2">
        {[...new Set(rows.filter(r => r.journal?.status === 'submitted').map(r => weekStart(r.dateStr.slice(0, 10))))].map(w =>
          <button key={w} className="rounded border border-amber-300 bg-amber-50 px-2 py-1 text-sm" onClick={() => setDate(w)}>بانتظار التأشير · {w}</button>)}
      </div>
      {selected.some(r => r.journal?.status === 'submitted') && <p className="rounded bg-amber-50 p-2">تنبيه للمؤشرين · الأسبوع ينتظر التأشير حسب ترتيب المراجعة المحدد.</p>}
      {needsGeneration && <p className="rounded bg-amber-50 p-2">اقتربت نهاية أسبوع دراسي ولم يُولد دفتره بعد.
        <button className="mr-2 underline" onClick={() => setDate(currentWeek)}>عرض الأسبوع</button></p>}
      {activeRefs.filter(w => w.kind !== 'teaching').map(w => <p key={w.id} className="rounded bg-slate-100 p-2">
        السنة {levelNames[w.level]} · {w.kind === 'holiday' ? 'عطلة' : 'اختبارات'} · {w.label || w.from}
      </p>)}
      {alerts.map(a => <p key={a} className="rounded bg-amber-50 p-2">{a}</p>)}
      <div className="overflow-x-auto"><table className="w-full text-right text-sm">
        <thead><tr>{['التاريخ والقسم', 'المحتوى', 'طبيعة الحصة', 'الحالة'].map(h => <th key={h} className="border p-2">{h}</th>)}</tr></thead>
        <tbody>{visibleSelected.map(r => <tr key={r.id}>
          <td className="border p-2">{r.dateStr} · {r.section}</td>
          <td className="border p-2"><textarea className={inputClass} value={r.content} readOnly={!!r.journal && r.journal.status !== 'draft'}
            onChange={e => changeRow(r.id, { content: e.target.value, manualContent: e.target.value })} /></td>
          <td className="border p-2"><select className={inputClass} value={r.journal?.nature || 'lesson'} disabled={!!r.journal && r.journal.status !== 'draft'}
            onChange={e => changeRow(r.id, { journal: { status: 'draft', occurrence: r.journal?.occurrence || 1, approvals: {}, events: [], ...r.journal, nature: e.target.value as SessionNature } })}>
            {Object.entries(NATURE_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select></td>
          <td className="border p-2">{statusNames[r.journal?.status || 'draft']}
            {r.journal?.status === 'approved' && <button className="mr-2 underline" onClick={() => setRevision({ id: r.id, content: r.content })}>تصحيح</button>}
          </td>
        </tr>)}</tbody>
      </table></div>
      {revision && <div className="flex flex-wrap gap-2">
        <textarea className={inputClass} value={revision.content} onChange={e => setRevision({ ...revision, content: e.target.value })} />
        <button className={buttonClass} onClick={() => run(() => {
          const original = rows.find(r => r.id === revision.id);
          if (!original) throw new Error('لم يوجد السجل الأصلي.');
          const next = createJournalRevision(original, revision.content, teacher, `manual-revision-${crypto.randomUUID()}`);
          setRows(old => [...old, next]); setRevision(null); showToast('أُنشئت مسودة تصحيح مرتبطة بالأصل.');
        })}>حفظ نسخة التصحيح</button>
        <button onClick={() => setRevision(null)}>إلغاء</button>
      </div>}
      <div className="flex flex-wrap items-center gap-2">
        <select className={inputClass} value={reviewRole} onChange={e => setReviewRole(e.target.value as ReviewerRole)}>
          {settings.approvalOrder.map(role => <option key={role} value={role}>{ROLE_LABELS[role]}</option>)}
        </select>
        <input className={inputClass} placeholder={settings[reviewRole] || 'اسم المؤشر'} value={reviewer} onChange={e => setReviewer(e.target.value)} />
        <button className={buttonClass} disabled={!pending || !reviewer.trim()} onClick={() => run(() => {
          approveJournalWeek(rows, week, reviewRole, reviewer, settings);
          setRows(old => approveJournalWeek(old, week, reviewRole, reviewer, settings)); showToast('تم تسجيل التأشير.');
        })}>تسجيل التأشير</button>
      </div>
      <details className="rounded border p-3"><summary className="cursor-pointer font-bold">الإعدادات والمراجع</summary>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <label>المدير <input className={inputClass} value={settings.manager} onChange={e => updateSettings({ manager: e.target.value })} /></label>
          <label>المفتش <input className={inputClass} value={settings.inspector} onChange={e => updateSettings({ inspector: e.target.value })} /></label>
          <label>ترتيب التأشير <select className={inputClass} value={settings.approvalOrder.join(',')} onChange={e => updateSettings({ approvalOrder: e.target.value.split(',') as ReviewerRole[] })}>
            <option value="manager,inspector">المدير ثم المفتش</option><option value="inspector,manager">المفتش ثم المدير</option>
            <option value="manager">المدير فقط</option><option value="inspector">المفتش فقط</option>
          </select></label>
          <label>حد التنبيه <input className={inputClass} type="number" min="0" max="100" value={settings.delayThreshold}
            onChange={e => updateSettings({ delayThreshold: Math.max(0, Math.min(100, Number(e.target.value))) })} /></label>
          <label><input type="checkbox" checked={settings.repeatLast} onChange={e => updateSettings({ repeatLast: e.target.checked })} /> تكرار الحصة الثانية عند وجود حصة إضافية</label>
          <button className={buttonClass} onClick={() => run(() => { persist({ ...store, settings: { ...settings, subject } }); showToast('تم حفظ الإعدادات.'); })}>حفظ الإعدادات</button>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span>{subject} · {schoolYear}</span>
          <select className={inputClass} value={level} onChange={e => { setLevel(e.target.value as JournalLevel); setPreview(null); }}>
            {levels.map(l => <option key={l} value={l}>{levelNames[l]} متوسط</option>)}
          </select>
          <select className={inputClass} value={importKind} onChange={e => { setImportKind(e.target.value as 'program' | 'weeks'); setPreview(null); }}>
            <option value="weeks">التدرج السنوي</option><option value="program">البرنامج</option>
          </select>
          <input type="file" accept=".docx" onChange={e => void importFile(e.target.files?.[0])} />
        </div>
        {preview && <div className="mt-3 overflow-x-auto">
          {preview.warnings.map((w, i) => <p key={i} className="text-amber-700">{w}</p>)}
          <p>معاينة {previewRows.length} صف</p>
          <table className="w-full text-sm"><tbody>{previewRows.map(r => <tr key={r.id}><td className="border p-1">{r.resource}</td>
            <td className="border p-1">{'from' in r ? `${r.from} / ${r.to}` : r.segment}</td>
            <td className="border p-1">{'session1' in r ? `${r.session1} / ${r.session2} · ${r.percent ?? '—'}%` : r.activities}</td></tr>)}</tbody></table>
          <button className={buttonClass} disabled={!previewRows.length} onClick={saveImport}>اعتماد الاستيراد</button>
        </div>}
        <p className="mt-2 text-xs">المراجع المحفوظة محلياً · {store.references.program.length} مورد و{store.references.weeks.length} أسبوع.</p>
      </details>
      <details className="rounded border p-3"><summary className="cursor-pointer font-bold">التقرير الشهري</summary>
        <input className={inputClass} type="month" value={month} onChange={e => setMonth(e.target.value)} />
        <table className="mt-2 w-full text-sm"><thead><tr>{['القسم', 'الحصص', 'المنجزة', 'المعتمدة'].map(h => <th key={h} className="border p-2">{h}</th>)}</tr></thead>
          <tbody>{report.map(r => <tr key={r.section}>{[r.section, r.total, r.completed, r.approved].map((v, i) => <td key={i} className="border p-2">{v}</td>)}</tr>)}</tbody></table>
      </details>
    </div>
  </details>;
}
