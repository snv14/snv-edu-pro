import React, { useMemo, useRef, useState } from 'react';
import {
  ClipboardCopy, ClipboardPaste, FileDown, FileText, FileUp, Loader2, Printer, Send, Sparkles, X,
} from 'lucide-react';
import { readWithLocalReader } from '../services/localReader';
import { CORRECTION_ACCEPT, CORRECTION_FORMATS_LABEL } from '../services/correctionFileFormats';
import { isSupportedCorrectionFile } from '../services/correctionMemoImport';
import {
  buildExamFromSource, examToHtml, examToPlainText, ExamAssessment, ExamLevel, GeneratedExam, LEVEL_NAMES,
} from '../services/examFromSource';

interface ExamFromSourceDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  /** إرسال الفرض المولّد وسلّم تصحيحه إلى قالب مذكرة التصحيح. */
  onSendToMemo?: (exam: GeneratedExam) => void;
  defaultSchoolName?: string;
  defaultLevel?: ExamLevel;
  defaultDirectorate?: string;
  defaultTeacherName?: string;
  defaultSchoolYear?: string;
}

const TERMS = ['الفصل الأول', 'الفصل الثاني', 'الفصل الثالث'];

const ASSESSMENTS: ExamAssessment[] = ['فرض', 'اختبار فصلي', 'اختبار قصير'];
const DURATIONS = ['20 دقيقة', '30 دقيقة', 'ساعة واحدة', 'ساعة ونصف', 'ساعتان'];
const DEFAULT_DURATION: Record<ExamAssessment, string> = {
  'فرض': 'ساعة واحدة',
  'اختبار فصلي': 'ساعة واحدة',
  'اختبار قصير': '30 دقيقة',
};
const DEFAULT_COUNT: Record<ExamAssessment, number> = { 'فرض': 2, 'اختبار فصلي': 2, 'اختبار قصير': 1 };

const chip = (active: boolean) => `px-3 py-1.5 rounded-xl text-[11.5px] font-black border transition ${active
  ? 'bg-[#1f6fc9] text-white border-[#1f6fc9]'
  : 'bg-white text-[#152344] border-blue-200 hover:bg-[#eff6fe]'}`;

const download = (content: string, fileName: string, type: string) => {
  const url = URL.createObjectURL(new Blob(['\ufeff', content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
};

/** توليد فرض/اختبار جاهز للطباعة من ملف درس — بالاعتماد على محتوى الملف وحده، مع سلّم تصحيح نموذجي. */
export function ExamFromSourceDrawer({
  isOpen, onClose, onSendToMemo, defaultSchoolName = '', defaultLevel = '1am', defaultDirectorate = '', defaultTeacherName = '', defaultSchoolYear = '',
}: ExamFromSourceDrawerProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [sourceText, setSourceText] = useState('');
  const [sourceName, setSourceName] = useState('');
  const [pasteOpen, setPasteOpen] = useState(false);
  const [reading, setReading] = useState(false);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [level, setLevel] = useState<ExamLevel>(defaultLevel);
  const [assessment, setAssessment] = useState<ExamAssessment>('فرض');
  const [duration, setDuration] = useState(DEFAULT_DURATION['فرض']);
  const [exerciseCount, setExerciseCount] = useState(DEFAULT_COUNT['فرض']);
  const [schoolName, setSchoolName] = useState(defaultSchoolName);
  const [number, setNumber] = useState('1');
  const [directorate, setDirectorate] = useState(defaultDirectorate);
  const [teacherName, setTeacherName] = useState(defaultTeacherName);
  const [schoolYear, setSchoolYear] = useState(defaultSchoolYear);
  const [term, setTerm] = useState(TERMS[0]);
  const termExam = assessment === 'اختبار فصلي';
  const [exam, setExam] = useState<GeneratedExam | null>(null);
  const [showKey, setShowKey] = useState(true);

  const html = useMemo(() => (exam ? examToHtml(exam, showKey) : ''), [exam, showKey]);

  if (!isOpen) return null;

  const readFile = async (file: File) => {
    setError('');
    setNotice('');
    if (!isSupportedCorrectionFile(file) && !file.type.startsWith('image/')) {
      setError(`نوع الملف غير مدعوم. المدعوم: ${CORRECTION_FORMATS_LABEL}.`);
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      setError('حجم الملف يتجاوز 20 ميغابايت.');
      return;
    }
    setReading(true);
    setProgress('قراءة الملف…');
    try {
      const result = await readWithLocalReader({ name: file.name, mimeType: file.type, blob: file }, setProgress);
      if (!result.text.trim()) {
        setError(result.needsVision
          ? 'تعذّرت قراءة نص من هذا الملف المصوّر. جرّب صورة أوضح أو الصق نص الدرس.'
          : 'لم يُعثر على نص في الملف. الصق نص الدرس يدويًا.');
        return;
      }
      setSourceText(result.text);
      setSourceName(file.name);
      setExam(null);
      setNotice(`قُرئ الملف «${file.name}»${result.pages ? ` (${result.pages} صفحة)` : ''}${result.method === 'ocr' ? ' بالتعرف الضوئي — راجع النص قبل التوليد' : ''}.`);
    } catch (err) {
      console.error('Exam source read error:', err);
      setError('تعذّرت قراءة الملف. الصق نص الدرس بدلًا من ذلك.');
    } finally {
      setReading(false);
      setProgress('');
    }
  };

  const changeAssessment = (value: ExamAssessment) => {
    setAssessment(value);
    setDuration(DEFAULT_DURATION[value]);
    setExerciseCount(DEFAULT_COUNT[value]);
  };

  const generate = () => {
    setError('');
    if (!sourceText.trim()) {
      setError('أضف ملف الدرس أو الصق نصه أولًا.');
      return;
    }
    const built = buildExamFromSource(sourceText, {
      level, assessment, duration, exerciseCount, schoolName: schoolName.trim(), number: number.trim(), sourceTitle: sourceName || undefined,
      directorate: directorate.trim(), teacherName: teacherName.trim(), schoolYear: schoolYear.trim(), term,
    });
    if (!built.exercises.length) {
      setExam(null);
      setError('لم يُعثر في الملف على تعاريف أو علاقات أو قوائم أو جداول كافية لصياغة أسئلة. أضف نص الدرس كاملًا.');
      return;
    }
    setExam(built);
    setNotice('');
  };

  const printExam = () => {
    const frame = frameRef.current;
    if (frame?.contentWindow) {
      frame.contentWindow.focus();
      frame.contentWindow.print();
    }
  };

  const copyText = async () => {
    if (!exam) return;
    try {
      await navigator.clipboard.writeText(examToPlainText(exam, showKey));
      setNotice('نُسخ النص.');
    } catch {
      setError('تعذّر النسخ من المتصفح.');
    }
  };

  const baseName = exam ? `${exam.options.assessment}-${LEVEL_NAMES[exam.options.level]}-متوسط` : 'وثيقة';

  return (
    <div className="fixed inset-0 z-[70] bg-[#152344]/45 flex justify-end no-print-shell" onClick={onClose}>
      <aside
        dir="rtl"
        aria-label="توليد فرض أو اختبار من درس"
        onClick={event => event.stopPropagation()}
        className="relative w-full max-w-5xl h-full bg-[#f1f4fa] shadow-2xl overflow-y-auto"
      >
        <header className="sticky top-0 z-10 px-4 py-3 bg-gradient-to-l from-[#164b8b] to-[#1f6fc9] text-white flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-2xl bg-white/15 items-center justify-center shrink-0 hidden sm:flex"><FileText className="w-5 h-5" /></div>
            <div className="min-w-0">
              <h2 className="font-black text-[14px] sm:text-[15px] leading-tight">فرض أو اختبار من ملف الدرس</h2>
              <p className="text-[10.5px] text-white/80 truncate">الأسئلة والإجابات من محتوى الملف وحده · المجموع 20 نقطة · مع مذكرة التصحيح</p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="إغلاق" className="p-1.5 rounded-lg hover:bg-white/15"><X className="w-5 h-5" /></button>
        </header>

        <div className="p-3 sm:p-4 space-y-3">
          <section className="bg-white rounded-2xl border border-blue-100 p-3 space-y-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-black text-slate-500 px-1">ملف الدرس</span>
              <button type="button" onClick={() => fileRef.current?.click()} disabled={reading} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#1f6fc9] hover:bg-[#1a5aa8] text-white text-[11.5px] font-black disabled:opacity-50">
                {reading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileUp className="w-3.5 h-3.5" />}
                اختيار ملف
              </button>
              <button type="button" onClick={() => setPasteOpen(open => !open)} aria-expanded={pasteOpen} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-blue-200 text-[#152344] text-[11.5px] font-black">
                <ClipboardPaste className="w-3.5 h-3.5" /> {pasteOpen ? 'إخفاء النص' : 'لصق / مراجعة النص'}
              </button>
              <input
                ref={fileRef}
                type="file"
                hidden
                accept={`${CORRECTION_ACCEPT},image/*`}
                onChange={event => {
                  const file = event.target.files?.[0];
                  if (file) void readFile(file);
                  event.target.value = '';
                }}
              />
              {sourceText && !reading && (
                <span className="text-[10.5px] font-bold text-[#1a5aa8] bg-[#eff6fe] rounded-lg px-2 py-0.5 truncate max-w-[16rem]">
                  {sourceName || 'نص ملصق'} · {sourceText.length.toLocaleString('ar-DZ')} حرف
                </span>
              )}
              <span className="text-[10px] text-slate-500 font-bold basis-full">{reading && progress ? progress : `الصيغ: ${CORRECTION_FORMATS_LABEL} — القراءة محلية داخل المنصة`}</span>
            </div>
            {pasteOpen && (
              <textarea
                value={sourceText}
                onChange={event => { setSourceText(event.target.value); setExam(null); if (!event.target.value) setSourceName(''); }}
                rows={8}
                dir="rtl"
                placeholder={'الصق نص الدرس هنا، مثل:\nالتنفس هو …\nيؤدي نقص … إلى …\nتتمثل مراحل … في: … ، … ، …'}
                className="w-full border border-blue-100 rounded-xl p-2 text-[12px] leading-relaxed font-bold focus:outline-none focus:ring-2 focus:ring-[#3b8fe6]/40"
              />
            )}
          </section>

          <section className="bg-white rounded-2xl border border-blue-100 p-3 space-y-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-black text-slate-500 w-20">السنة</span>
              {(Object.keys(LEVEL_NAMES) as ExamLevel[]).map(value => (
                <button key={value} type="button" aria-pressed={level === value} onClick={() => setLevel(value)} className={chip(level === value)}>
                  {LEVEL_NAMES[value]} متوسط
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-black text-slate-500 w-20">نوع الورقة</span>
              {ASSESSMENTS.map(value => (
                <button key={value} type="button" aria-pressed={assessment === value} onClick={() => changeAssessment(value)} className={chip(assessment === value)}>{value}</button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-black text-slate-500 w-20">{termExam ? 'البنية' : 'عدد التمارين'}</span>
              {termExam ? (
                <>
                  <span className="px-3 py-1.5 rounded-xl text-[11.5px] font-black bg-[#eff6fe] text-[#1a5aa8] border border-blue-100">تمرينان 06 + 06 ووضعية إدماجية 08</span>
                  <select value={term} onChange={event => setTerm(event.target.value)} aria-label="الفصل" className="border border-blue-200 rounded-xl px-2 py-1.5 text-[11.5px] font-black text-[#152344] bg-white">
                    {TERMS.map(value => <option key={value} value={value}>{value}</option>)}
                  </select>
                </>
              ) : [1, 2, 3, 4].map(value => (
                <button key={value} type="button" aria-pressed={exerciseCount === value} onClick={() => setExerciseCount(value)} className={chip(exerciseCount === value)}>{value}</button>
              ))}
              <span className="text-[11px] font-black text-slate-500 ms-3">المدة</span>
              <select value={duration} onChange={event => setDuration(event.target.value)} className="border border-blue-200 rounded-xl px-2 py-1.5 text-[11.5px] font-black text-[#152344] bg-white">
                {DURATIONS.map(value => <option key={value} value={value}>{value}</option>)}
              </select>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-black text-slate-500 w-20">المتوسطة</span>
              <input value={schoolName} onChange={event => setSchoolName(event.target.value)} placeholder="اسم المتوسطة" className="flex-1 min-w-[10rem] border border-blue-200 rounded-xl px-2 py-1.5 text-[11.5px] font-bold" />
              {!termExam && (
                <>
                  <span className="text-[11px] font-black text-slate-500">رقم</span>
                  <input value={number} onChange={event => setNumber(event.target.value)} className="w-14 border border-blue-200 rounded-xl px-2 py-1.5 text-[11.5px] font-bold text-center" />
                </>
              )}
            </div>
            {termExam && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-black text-slate-500 w-20">الترويسة</span>
                <input value={directorate} onChange={event => setDirectorate(event.target.value)} placeholder="مديرية التربية لولاية" className="flex-1 min-w-[8rem] border border-blue-200 rounded-xl px-2 py-1.5 text-[11.5px] font-bold" />
                <input value={teacherName} onChange={event => setTeacherName(event.target.value)} placeholder="الأستاذ(ة)" className="flex-1 min-w-[8rem] border border-blue-200 rounded-xl px-2 py-1.5 text-[11.5px] font-bold" />
                <input value={schoolYear} onChange={event => setSchoolYear(event.target.value)} placeholder="2026/2027" className="w-28 border border-blue-200 rounded-xl px-2 py-1.5 text-[11.5px] font-bold text-center" />
              </div>
            )}
            <div className="flex justify-end">
              <button type="button" onClick={generate} disabled={reading || !sourceText.trim()} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1f6fc9] hover:bg-[#1a5aa8] text-white text-[12px] font-black disabled:opacity-50">
                <Sparkles className="w-4 h-4" /> {exam ? 'إعادة التوليد' : 'توليد الورقة'}
              </button>
            </div>
          </section>

          {error && <p role="alert" className="text-[11.5px] font-bold text-rose-700 bg-rose-50 border border-rose-100 rounded-xl px-3 py-2">{error}</p>}
          {notice && <p className="text-[11.5px] font-bold text-[#1a5aa8] bg-[#eff6fe] border border-blue-100 rounded-xl px-3 py-2">{notice}</p>}

          {exam && (
            <section className="space-y-2">
              {exam.warnings.length > 0 && (
                <ul className="text-[11px] font-bold text-amber-800 bg-amber-50 border border-amber-100 rounded-xl px-3 py-2 list-disc ps-6 space-y-0.5">
                  {exam.warnings.map(warning => <li key={warning}>{warning}</li>)}
                </ul>
              )}
              <div className="flex flex-wrap items-center gap-1.5 bg-white rounded-2xl border border-blue-100 p-2">
                <label className="inline-flex items-center gap-1.5 text-[11.5px] font-black text-[#152344] px-1 cursor-pointer">
                  <input type="checkbox" checked={showKey} onChange={event => setShowKey(event.target.checked)} className="accent-[#1f6fc9]" />
                  {termExam ? 'مذكرة التصحيح' : 'سلّم التصحيح النموذجي'}
                </label>
                <span className="flex-1" />
                <button type="button" onClick={printExam} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#1f6fc9] text-white text-[11.5px] font-black"><Printer className="w-3.5 h-3.5" /> طباعة</button>
                <button type="button" onClick={() => download(html, `${baseName}.doc`, 'application/msword')} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-blue-200 text-[#152344] text-[11.5px] font-black"><FileDown className="w-3.5 h-3.5" /> Word</button>
                <button type="button" onClick={() => void copyText()} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-blue-200 text-[#152344] text-[11.5px] font-black"><ClipboardCopy className="w-3.5 h-3.5" /> نسخ النص</button>
                {onSendToMemo && (
                  <button type="button" onClick={() => onSendToMemo(exam)} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-blue-200 text-[#152344] text-[11.5px] font-black"><Send className="w-3.5 h-3.5" /> إلى مذكرة التصحيح</button>
                )}
              </div>
              <iframe
                ref={frameRef}
                title="معاينة الورقة"
                srcDoc={html}
                className="w-full h-[78vh] bg-white rounded-2xl border border-blue-100 shadow-sm"
              />
              <p className="text-[10px] text-slate-500 font-bold px-1">
                صيغت الأسئلة{exam.situation ? ' والوضعية الإدماجية' : ''} آليًا من جمل الملف ({exam.facts.definitions} تعريف، {exam.facts.causes} علاقة سببية، {exam.facts.lists} قائمة، {exam.facts.tables} جدول). راجعها قبل الطباعة.
              </p>
            </section>
          )}
        </div>
      </aside>
    </div>
  );
}

export default ExamFromSourceDrawer;
