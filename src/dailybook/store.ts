import { DEFAULT_JOURNAL_SETTINGS, type JournalReferences, type JournalSettings, type ProgressionWeek } from './model';

export const JOURNAL_STORE_KEY = 'snv_dailyjournal_v1';
export interface JournalStore { settings: JournalSettings; references: JournalReferences }
export function readJournalStore(): JournalStore {
  const empty = { settings: { ...DEFAULT_JOURNAL_SETTINGS }, references: { program: [], weeks: [] } };
  try {
    const raw = typeof localStorage === 'undefined' ? null : localStorage.getItem(JOURNAL_STORE_KEY);
    if (!raw) return empty;
    const data = JSON.parse(raw);
    return { settings: { ...empty.settings, ...data.settings }, references: {
      program: Array.isArray(data.references?.program) ? data.references.program : [],
      weeks: Array.isArray(data.references?.weeks) ? data.references.weeks : [],
    } };
  } catch { return empty; }
}
export function saveJournalStore(store: JournalStore): void {
  localStorage.setItem(JOURNAL_STORE_KEY, JSON.stringify(store));
}
export function mergeJournalReferences(old: JournalReferences, incoming: Partial<JournalReferences>): JournalReferences {
  const program = incoming.program || [], weeks = incoming.weeks || [];
  const pk = new Set(program.map(r => JSON.stringify([r.level, r.subject])));
  const wk = new Set(weeks.map(r => JSON.stringify([r.level, r.subject, r.schoolYear])));
  return {
    program: [...old.program.filter(r => !pk.has(JSON.stringify([r.level, r.subject]))), ...program],
    weeks: [...old.weeks.filter(r => !wk.has(JSON.stringify([r.level, r.subject, r.schoolYear]))), ...weeks],
  };
}
/** Reusable calendar events derived from imported progression weeks. */
export function journalHolidays(weeks: ProgressionWeek[]) {
  const events = new Map<string, { id: string; from: string; to: string; type: 'religious' | 'national' | 'unspecified'; label: string }>();
  for (const w of weeks.filter(w => w.kind === 'holiday')) {
    const label = w.label || 'عطلة';
    const type = /ديني|عيد|رمضان/.test(label) ? 'religious' : /وطنية|استقلال|ثورة/.test(label) ? 'national' : 'unspecified';
    const id = `${w.from}:${w.to}:${label}`;
    events.set(id, { id, from: w.from, to: w.to, type, label });
  }
  return [...events.values()];
}
