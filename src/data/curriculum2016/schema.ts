import type { YearLevel } from '../../services/yearReferences';

/** معلومات إضافية اختيارية لمركّب الكفاءة كما وردت في وثيقة المستخدم. */
export interface CurriculumTopicMeta {
  /** رقم المركّب في الوثيقة (مثل 2.1). */
  code?: string;
  /** ساعات التعلم المخصصة للمركّب. */
  hours?: number;
  /** ساعات وضعية الإدماج المذكورة مع المركّب، منفصلة عن ساعات التعلم. */
  integrationHours?: number;
}

/** ملخص المستخدم، لا يُعامل بوصفه نقلاً حرفياً من ملف الوزارة. */
export interface CurriculumTopic extends CurriculumTopicMeta {
  title: string;
  competencies: string;
  resources: string;
  situations: string;
  assessment: string;
  duration: string;
}
export interface CurriculumDomain {
  title: string;
  total: string;
  finalCompetency: string;
  topics: CurriculumTopic[];
}
export interface CurriculumTimeRow {
  unit: string;
  /** الحجم الزمني الكلي للسطر. */
  hours: number;
  /** عدد مركبات الكفاءة في المقطع (اختياري، كما ورد في جدول الحصيلة). */
  components?: number;
  /** الحجم الزمني للموارد المعرفية كما ورد في جدول الحصيلة. */
  learningHours?: number;
  /** ساعات وضعيات الإدماج كما وردت في جدول الحصيلة. */
  integrationHours?: number;
  /** تقديم المقطع كما ورد في الوثيقة. */
  description?: string;
}
/** نص معنون (قيمة، كفاءة عرضية، توصية منهجية…). */
export interface CurriculumLabeledText {
  title: string;
  text: string;
}
export type CurriculumRecommendation = CurriculumLabeledText;
export interface CurriculumYear {
  level: YearLevel;
  overallCompetency: string;
  domains: CurriculumDomain[];
  discrepancy?: string;
  sourcePages: number[];
  /** عنوان الوثيقة التي قدّمها المستخدم لهذه السنة. */
  documentTitle?: string;
  /** الإطار المرجعي والتنظيمي العام للسنة. */
  framework?: string;
  /** البعد المنهجي والقيمي (صياغة مختصرة). */
  methodology?: string;
  /** القيم والمواقف المستهدفة. */
  values?: CurriculumLabeledText[];
  /** الكفاءات العرضية. */
  transversalCompetencies?: CurriculumLabeledText[];
  /** التوزيع الزمني الإجمالي للوحدات والتقويم. */
  timeDistribution?: CurriculumTimeRow[];
  annualTotal?: { label: string; hours: number };
  /** التوصيات المنهجية لتطبيق البرنامج. */
  recommendations?: CurriculumRecommendation[];
  /** الدليل المعياري لشبكة التقويم الكلي. */
  assessmentCriteria?: CurriculumLabeledText[];
}
export const topic = (
  title: string,
  competencies: string,
  resources: string,
  situations: string,
  assessment: string,
  duration: string,
  meta: CurriculumTopicMeta = {},
): CurriculumTopic => ({ title, competencies, resources, situations, assessment, duration, ...meta });
