import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Trash2, X, RotateCcw } from 'lucide-react';
import { LESSONS_DATA } from '../data/memos/lessonsData';
import { LogbookLessonPicker, type LogbookLessonSelection } from './LogbookLessonPicker';
import type { TimetableGridRow } from './DailyLogbook';
import { browserStorage, listTimetableSections } from '../dailybook/weeklyJournalStore';
import {
  AUTOSAVE_LABELS,
  LogbookAutosaver,
  SESSION_KIND_LABELS,
  addSession,
  createLogbookRecord,
  deleteSession,
  hideRepeatedValues,
  readLogbookRecords,
  recordsForSection,
  saveLogbookRecord,
  updateSession,
  type AutosaveState,
  type LogbookRecord,
  type LogbookRecordsMap,
  type LogbookResult,
  type SessionKind,
} from '../dailybook/logbookRecords';

/** الفترات الصالحة لليوم الدراسي (الفاصل بين الفترتين ليس توقيت حصة). */
const PERIODS = [
  '08:00 - 09:00', '09:00 - 10:00', '10:00 - 11:00', '11:00 - 12:00',
  '13:30 - 14:30', '14:30 - 15:30', '15:30 - 16:30', '16:30 - 17:30',
];
const KIND_OPTIONS = Object.entries(SESSION_KIND_LABELS) as Array<[SessionKind, string]>;

/** قراءة استعمال الزمن فقط (لا تُكتب هنا أبداً). */
export function readTimetableGrid(): TimetableGridRow[] {
  try {
    const storage = browserStorage();
    if (!storage) return [];
    const saved = storage.getItem('algeria_sciences_timetable_grid');
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
    const item = storage.getItem('daftar_table_v2027');
    if (item) {
      const parsed = JSON.parse(item);
      if (Array.isArray(parsed?.gridRows) && parsed.gridRows.length > 0) return parsed.gridRows;
    }
  } catch {
    // تخزين تالف: لا حصص
  }
  return [];
}

const nowIso = () => new Date().toISOString();

export const LogbookScreen: React.FC = () => {
  const storage = browserStorage();
  const [grid, setGrid] = useState<TimetableGridRow[]>(readTimetableGrid);
  const sections = useMemo(() => listTimetableSections(grid), [grid]);
  const [section, setSection] = useState('');
  const [weekDate, setWeekDate] = useState('');
  const [records, setRecords] = useState<LogbookRecordsMap>(() => readLogbookRecords(storage));
  const [activeId, setActiveId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [duplicateId, setDuplicateId] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<AutosaveState>('idle');
  const [newSession, setNewSession] = useState<{ date: string; time: string; kind: SessionKind }>({
    date: '', time: PERIODS[0], kind: 'extra',
  });

  const saverRef = useRef<LogbookAutosaver | null>(null);
  if (!saverRef.current) {
    saverRef.current = new LogbookAutosaver(rec => (storage ? saveLogbookRecord(storage, rec) : false));
  }
  const saver = saverRef.current;
  const timerRef = useRef<number | null>(null);

  const active: LogbookRecord | undefined = activeId ? records[activeId] : undefined;
  const editing = active && editingId ? active.sessions.find(s => s.id === editingId) : undefined;
  const shownSessions = useMemo(() => (active ? hideRepeatedValues(active.sessions) : []), [active]);
  const sectionRecords = useMemo(() => (section ? recordsForSection(records, section) : []), [records, section]);

  // تحديث استعمال الزمن عند العودة إلى النافذة (قد يكون عُدّل في محرره)
  useEffect(() => {
    const refresh = () => setGrid(readTimetableGrid());
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, []);

  // تحذير قبل المغادرة مع وجود تغييرات غير محفوظة، وحفظ ما تبقّى عند الإغلاق
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (saver.hasUnsaved) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      if (timerRef.current) window.clearTimeout(timerRef.current);
      saver.flush();
    };
  }, [saver]);

  /** تسجيل تعديل على الدفتر النشط فقط، ثم حفظ تلقائي بعد توقف قصير. */
  const commit = (next: LogbookRecord) => {
    setRecords(prev => ({ ...prev, [next.id]: next }));
    saver.change(next);
    setSaveState('dirty');
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      setSaveState(saver.flush());
    }, 600);
  };

  const applyResult = (result: LogbookResult): boolean => {
    if (result.ok === false) {
      setError(result.message);
      return false;
    }
    setError(null);
    commit(result.value);
    return true;
  };

  const onCreate = () => {
    setError(null);
    setDuplicateId(null);
    const fresh = readTimetableGrid();
    setGrid(fresh);
    if (!storage) {
      setError('التخزين غير متاح في هذا المتصفح.');
      return;
    }
    const result = createLogbookRecord(storage, fresh, section, weekDate, nowIso());
    if (result.ok === false) {
      setError(result.message);
      setDuplicateId(result.duplicateId ?? null);
      return;
    }
    setRecords(readLogbookRecords(storage));
    setActiveId(result.value.id);
    setEditingId(null);
    setSaveState('saved');
  };

  const openRecord = (id: string) => {
    flushPending();
    setActiveId(id);
    setEditingId(null);
    setError(null);
    setDuplicateId(null);
  };

  const flushPending = () => {
    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setSaveState(saver.flush());
  };

  const retrySave = () => {
    setSaveState(saver.retry());
  };

  const onAddSession = () => {
    if (!active) return;
    applyResult(addSession(active, { date: newSession.date, time: newSession.time, kind: newSession.kind }, nowIso()));
  };

  const onPickLesson = (sel: LogbookLessonSelection) => {
    if (!active || !editingId) return;
    applyResult(updateSession(active, editingId, {
      field: sel.midan,
      topic: sel.maqta,
      content: sel.ta3alom || sel.mawrid,
    }, nowIso()));
  };

  const patchEditing = (patch: Parameters<typeof updateSession>[2]) => {
    if (!active || !editingId) return;
    applyResult(updateSession(active, editingId, patch, nowIso()));
  };

  const onDeleteSession = (id: string) => {
    if (!active) return;
    if (editingId === id) setEditingId(null);
    applyResult(deleteSession(active, id, nowIso()));
  };

  const openTimetable = () => {
    window.dispatchEvent(new CustomEvent('logbook:open-timetable'));
  };

  const levelKey = section.match(/([1-4])\s*م/)?.[1];
  const lessons = useMemo(
    () => (levelKey ? LESSONS_DATA.filter(l => l.level === `${levelKey}am`) : LESSONS_DATA),
    [levelKey],
  );

  return (
    <div dir="rtl" className="max-w-7xl mx-auto px-3 sm:px-6 py-4 space-y-4">
      <header className="flex flex-wrap items-end gap-3 bg-white border border-zinc-200 rounded-xl p-3">
        <label className="flex flex-col text-[12px] font-bold text-slate-700">
          القسم
          <select
            value={section}
            onChange={(e) => { setSection(e.target.value); setActiveId(null); setDuplicateId(null); setError(null); }}
            className="mt-1 border border-zinc-300 rounded-lg px-2 py-1.5 min-w-[9rem]"
          >
            <option value="">— اختر القسم —</option>
            {sections.map(s => <option key={s} value={s}>{s}</option>)}
          </select>
        </label>

        <label className="flex flex-col text-[12px] font-bold text-slate-700">
          أي يوم من الأسبوع
          <input
            type="date"
            value={weekDate}
            onChange={(e) => setWeekDate(e.target.value)}
            className="mt-1 border border-zinc-300 rounded-lg px-2 py-1.5"
          />
        </label>

        <button type="button" onClick={onCreate} className="inline-flex items-center gap-1.5 bg-[#164b8b] text-white px-4 py-2 rounded-lg text-[12px] font-bold">
          <Plus className="w-4 h-4" /> إنشاء دفتر الأسبوع
        </button>

        {duplicateId && (
          <button type="button" onClick={() => openRecord(duplicateId)} className="bg-amber-100 text-amber-900 border border-amber-300 px-4 py-2 rounded-lg text-[12px] font-bold">
            فتح الدفتر الموجود
          </button>
        )}

        <button type="button" onClick={openTimetable} className="bg-white border border-zinc-300 text-[#164b8b] px-4 py-2 rounded-lg text-[12px] font-bold">
          استعمال الزمن
        </button>

        <div className="ms-auto flex items-center gap-2 text-[12px] font-bold">
          {saveState !== 'idle' && (
            <span className={saveState === 'failed' ? 'text-red-700' : 'text-emerald-700'} role="status">
              {AUTOSAVE_LABELS[saveState]}
            </span>
          )}
          {saveState === 'failed' && (
            <button type="button" onClick={retrySave} className="inline-flex items-center gap-1 bg-red-600 text-white px-3 py-1.5 rounded-lg">
              <RotateCcw className="w-3.5 h-3.5" /> إعادة المحاولة
            </button>
          )}
        </div>
      </header>

      {error && (
        <div role="alert" className="bg-red-50 border border-red-200 text-red-800 rounded-lg px-3 py-2 text-[12px] font-bold">
          {error}
        </div>
      )}

      {section && sectionRecords.length > 0 && (
        <nav className="flex flex-wrap gap-2" aria-label="دفاتر القسم">
          {sectionRecords.map(r => (
            <button
              key={r.id}
              type="button"
              onClick={() => openRecord(r.id)}
              className={`px-3 py-1.5 rounded-full border text-[12px] font-bold ${r.id === activeId ? 'bg-[#164b8b] text-white border-[#164b8b]' : 'bg-white border-zinc-300 text-slate-700'}`}
            >
              أسبوع {r.weekStart}
            </button>
          ))}
        </nav>
      )}

      {active && (
        <div className="flex gap-4 items-start">
          <section className="flex-1 min-w-0 bg-white border border-zinc-200 rounded-xl overflow-x-auto">
            <table className="w-full text-[12px]">
              <thead className="bg-zinc-50 text-slate-700">
                <tr>
                  <th className="p-2 text-right">التاريخ</th>
                  <th className="p-2 text-right">التوقيت</th>
                  <th className="p-2 text-right">النوع</th>
                  <th className="p-2 text-right">القسم</th>
                  <th className="p-2 text-right">الميدان</th>
                  <th className="p-2 text-right">الموضوع</th>
                  <th className="p-2 text-right">المحتوى</th>
                  <th className="p-2" />
                </tr>
              </thead>
              <tbody>
                {shownSessions.map(s => (
                  <tr key={s.id} className={`border-t border-zinc-100 cursor-pointer ${s.id === editingId ? 'bg-sky-50' : ''}`} onClick={() => setEditingId(s.id)}>
                    <td className="p-2">{s.date}</td>
                    <td className="p-2">{s.time}</td>
                    <td className="p-2">{SESSION_KIND_LABELS[s.kind]}</td>
                    <td className="p-2">{s.showSection ? s.section : ''}</td>
                    <td className="p-2">{s.showField ? s.field : ''}</td>
                    <td className="p-2">{s.showTopic ? s.topic : ''}</td>
                    <td className="p-2 max-w-[18rem] truncate">{s.content}</td>
                    <td className="p-2">
                      <button
                        type="button"
                        aria-label="حذف الحصة"
                        onClick={(e) => { e.stopPropagation(); onDeleteSession(s.id); }}
                        className="text-zinc-400 hover:text-red-600"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="flex flex-wrap items-end gap-2 p-3 border-t border-zinc-200">
              <input type="date" aria-label="تاريخ الحصة الجديدة" value={newSession.date} onChange={(e) => setNewSession({ ...newSession, date: e.target.value })} className="border border-zinc-300 rounded-lg px-2 py-1.5" />
              <select aria-label="توقيت الحصة الجديدة" value={newSession.time} onChange={(e) => setNewSession({ ...newSession, time: e.target.value })} className="border border-zinc-300 rounded-lg px-2 py-1.5">
                {PERIODS.map(p => <option key={p} value={p}>{p}</option>)}
              </select>
              <select aria-label="نوع الحصة الجديدة" value={newSession.kind} onChange={(e) => setNewSession({ ...newSession, kind: e.target.value as SessionKind })} className="border border-zinc-300 rounded-lg px-2 py-1.5">
                {KIND_OPTIONS.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
              </select>
              <button type="button" onClick={onAddSession} className="inline-flex items-center gap-1 bg-[#164b8b] text-white px-3 py-1.5 rounded-lg text-[12px] font-bold">
                <Plus className="w-4 h-4" /> إضافة حصة
              </button>
            </div>
          </section>

          {editing && (
            <aside className="w-[22rem] shrink-0 bg-white border border-zinc-200 rounded-xl p-3 space-y-3" aria-label="لوحة الحصة">
              <div className="flex items-center justify-between">
                <h2 className="font-extrabold text-[14px] text-slate-800">تفاصيل الحصة</h2>
                <button type="button" aria-label="إغلاق اللوحة" onClick={() => setEditingId(null)} className="text-zinc-500 hover:text-zinc-800">
                  <X className="w-4 h-4" />
                </button>
              </div>

              <label className="block text-[12px] font-bold text-slate-700">
                نوع الحصة
                <select value={editing.kind} onChange={(e) => patchEditing({ kind: e.target.value as SessionKind })} className="mt-1 w-full border border-zinc-300 rounded-lg px-2 py-1.5">
                  {KIND_OPTIONS.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                </select>
              </label>

              <div className="grid grid-cols-2 gap-2">
                <label className="block text-[12px] font-bold text-slate-700">
                  التاريخ
                  <input type="date" value={editing.date} onChange={(e) => patchEditing({ date: e.target.value })} className="mt-1 w-full border border-zinc-300 rounded-lg px-2 py-1.5" />
                </label>
                <label className="block text-[12px] font-bold text-slate-700">
                  التوقيت
                  <select value={editing.time} onChange={(e) => patchEditing({ time: e.target.value })} className="mt-1 w-full border border-zinc-300 rounded-lg px-2 py-1.5">
                    {PERIODS.map(p => <option key={p} value={p}>{p}</option>)}
                  </select>
                </label>
              </div>

              <div>
                <p className="text-[12px] font-bold text-slate-700 mb-1">اختيار من مكتبة الدروس</p>
                <LogbookLessonPicker lessons={lessons} onSelect={onPickLesson} />
              </div>

              <label className="block text-[12px] font-bold text-slate-700">
                الميدان
                <input value={editing.field} onChange={(e) => patchEditing({ field: e.target.value })} className="mt-1 w-full border border-zinc-300 rounded-lg px-2 py-1.5" />
              </label>
              <label className="block text-[12px] font-bold text-slate-700">
                الموضوع
                <input value={editing.topic} onChange={(e) => patchEditing({ topic: e.target.value })} className="mt-1 w-full border border-zinc-300 rounded-lg px-2 py-1.5" />
              </label>
              <label className="block text-[12px] font-bold text-slate-700">
                محتوى الحصة
                <textarea value={editing.content} onChange={(e) => patchEditing({ content: e.target.value })} rows={4} className="mt-1 w-full border border-zinc-300 rounded-lg px-2 py-1.5" />
              </label>
              <label className="block text-[12px] font-bold text-slate-700">
                ملاحظة
                <input value={editing.note} onChange={(e) => patchEditing({ note: e.target.value })} className="mt-1 w-full border border-zinc-300 rounded-lg px-2 py-1.5" />
              </label>

              <button type="button" onClick={() => onDeleteSession(editing.id)} className="w-full inline-flex items-center justify-center gap-1 text-red-700 border border-red-200 rounded-lg py-1.5 text-[12px] font-bold">
                <Trash2 className="w-4 h-4" /> حذف الحصة
              </button>
            </aside>
          )}
        </div>
      )}

      {!active && section && (
        <p className="text-[12px] text-zinc-600">اختر أسبوعاً من القائمة أو أنشئ دفتراً جديداً لهذا القسم.</p>
      )}
      {!section && (
        <p className="text-[12px] text-zinc-600">اختر القسم من استعمال الزمن للبدء.</p>
      )}
    </div>
  );
};

export default LogbookScreen;
