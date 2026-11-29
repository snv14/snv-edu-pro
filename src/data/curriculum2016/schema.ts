import type { YearLevel } from '../../services/yearReferences';

/** ملخص المستخدم، لا يُعامل بوصفه نقلاً حرفياً من ملف الوزارة. */
export interface CurriculumTopic {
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
export interface CurriculumYear {
  level: YearLevel;
  overallCompetency: string;
  domains: CurriculumDomain[];
  discrepancy?: string;
  sourcePages: number[];
}
export const topic = (title: string, competencies: string, resources: string, situations: string, assessment: string, duration: string): CurriculumTopic => ({ title, competencies, resources, situations, assessment, duration });
