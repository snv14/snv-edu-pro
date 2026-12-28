export type JournalLevel = '1am' | '2am' | '3am' | '4am';
export type WeekKind = 'teaching' | 'holiday' | 'exam';
export type SessionNature = 'lesson' | 'test' | 'exam' | 'test_correction' | 'exam_correction' | 'absence' | 'other_subject';
export type ReviewStatus = 'draft' | 'submitted' | 'approved';
export type ReviewerRole = 'manager' | 'inspector';

export interface ProgramResource {
  id: string;
  level: JournalLevel;
  subject: string;
  domaine: string;
  segment: string;
  resource: string;
  sousResource: string;
  problem: string;
  activities: string;
  evaluation: string;
}

export interface ProgressionWeek {
  id: string;
  level: JournalLevel;
  subject: string;
  schoolYear: string;
  week: number;
  from: string;
  to: string;
  domaine: string;
  segment: string;
  resource: string;
  session1: string;
  session2: string;
  percent: number | null;
  kind: WeekKind;
  label?: string;
}

export interface JournalReview {
  status: ReviewStatus;
  nature: SessionNature;
  occurrence: number;
  approvals: Partial<Record<ReviewerRole, { name: string; at: string }>>;
  events: Array<{ action: 'submitted' | 'approved' | 'revision'; at: string; by: string }>;
  revisionOf?: string;
}

export interface JournalSettings {
  subject: string;
  manager: string;
  inspector: string;
  approvalOrder: ReviewerRole[];
  delayThreshold: number;
  repeatLast: boolean;
}

export interface JournalReferences {
  program: ProgramResource[];
  weeks: ProgressionWeek[];
}

export const DEFAULT_JOURNAL_SETTINGS: JournalSettings = {
  subject: 'علوم الطبيعة والحياة',
  manager: '',
  inspector: '',
  approvalOrder: ['manager', 'inspector'],
  delayThreshold: 8,
  repeatLast: true,
};

export const NATURE_LABELS: Record<SessionNature, string> = {
  lesson: 'درس', test: 'فرض محروس', exam: 'اختبار', test_correction: 'تصحيح فرض',
  exam_correction: 'تصحيح اختبار', absence: 'غياب', other_subject: 'فرض مادة أخرى',
};
export const ROLE_LABELS: Record<ReviewerRole, string> = { manager: 'المدير', inspector: 'المفتش' };
