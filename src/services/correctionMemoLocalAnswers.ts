import type { LessonMemo } from "../types";
import {
  CorrectionExercise,
  CorrectionMemoData,
  toNumber,
} from "./correctionMemoModel";
import { normalize } from "../assessment/types";
import {
  getAssessmentStore,
  type AssessmentStore,
} from "../assessment/assessmentStore";
import { lessonData } from "../assessment/types";
import type {
  GradingRubricItem,
  QuestionAnswerState,
} from "./correctionMemoModel";
import {
  proposeQuestionRubric,
  resolveSmartAnswerForQuestion,
} from "./smartAnswerEngine";
export interface CorrectionSuggestion {
  exerciseId: string;
  questionId: string;
  expected: string;
  points?: string;
  needsReview: boolean;
  note?: string;
  /** مصدر الإجابة النموذجية وحالتها وسلّم تنقيطها التفصيلي. */
  sourceLabel?: string;
  answerState?: QuestionAnswerState;
  concept?: string;
  rubric?: GradingRubricItem[];
}
export interface CorrectionSuggestionsResult {
  suggestions: CorrectionSuggestion[];
  ambiguous: string[];
}
/**
 * الإجابة النموذجية لكل سؤال، محليًا وبالترتيب:
 * 1) نفس السؤال حرفيًا في البنك أو أنشطة الدروس (إجابة مرتبطة مباشرة).
 * 2) البحث الذكي: المصادر الرسمية ← المناهج والبنك ← التصحيحات السابقة (تطابق دلالي واضح فقط).
 * كل مقترح يبقى «يحتاج مراجعة» حتى يعتمده الأستاذ، ويرافقه سلّم تنقيط تفصيلي.
 * ما لا يوجد له مصدر يُترك فارغًا ولا يُخترع.
 */
export async function suggestAnswersForExercises(args: {
  data: CorrectionMemoData;
  exercises: CorrectionExercise[];
  lesson?: LessonMemo | null;
  curriculum: LessonMemo[];
  store?: AssessmentStore;
}): Promise<CorrectionSuggestionsResult | null> {
  const { lesson, exercises, curriculum, data } = args;
  const pool = curriculum.filter(
    (l) => !lesson || (l.level === lesson.level && l.midan === lesson.midan),
  );
  const pairs = pool.flatMap((l) =>
    l.anshita
      .filter((a) => a.asila?.trim() && a.ajwiba?.trim())
      .map((a) => ({ question: a.asila, answer: a.ajwiba })),
  );
  if (lesson) {
    try {
      const bank = await (args.store || getAssessmentStore()).candidates(
        lessonData(lesson),
      );
      pairs.push(
        ...bank
          .filter((i) => i.expectedAnswer?.trim())
          .map((i) => ({ question: i.question, answer: i.expectedAnswer! })),
      );
    } catch {
      /* Platform pairs remain usable without browser storage. */
    }
  }
  const level = lesson?.level || data.level || "";
  const levelLessons = curriculum.filter(
    (l) => !level || !l.level || l.level.toLowerCase() === level.toLowerCase(),
  );
  const suggestions: CorrectionSuggestion[] = [];
  const ambiguous: string[] = [];
  for (const exercise of exercises)
    for (const question of exercise.questions) {
      const text = normalize(question.text);
      if (!text) continue;
      const match = pairs.find((p) => normalize(p.question) === text);
      if (match) {
        suggestions.push({
          exerciseId: exercise.id,
          questionId: question.id,
          expected: match.answer,
          needsReview: true,
          note: "إجابة مرتبطة بنفس السؤال في البنك؛ يراجعها الأستاذ.",
          sourceLabel: "بنك التقويم — نفس السؤال",
          answerState: "found",
          rubric: proposeQuestionRubric(match.answer, question.points),
        });
        continue;
      }
      let resolved: ReturnType<typeof resolveSmartAnswerForQuestion> | null = null;
      try {
        resolved = resolveSmartAnswerForQuestion(question, exercise, {
          level,
          maqta: exercise.maqta || lesson?.maqta || "",
          curriculumLessons: levelLessons.length ? levelLessons : curriculum,
          bankQuestions: pairs.map((p) => ({ prompt: p.question, expectedAnswer: p.answer })),
        });
      } catch {
        resolved = null;
      }
      // نقبل فقط التطابق الدلالي الواضح (موجودة/جزئية)؛ الاقتراح الضعيف لا يُعرض كي لا تُخترع إجابة.
      if (resolved && (resolved.state === "found" || resolved.state === "partial") && resolved.answer.trim()) {
        suggestions.push({
          exerciseId: exercise.id,
          questionId: question.id,
          expected: resolved.answer,
          needsReview: true,
          note: resolved.sourceLabel,
          sourceLabel: resolved.sourceLabel,
          answerState: resolved.state,
          concept: resolved.concept,
          rubric: resolved.proposedRubric,
        });
      } else ambiguous.push(question.number || question.id);
    }
  return suggestions.length ? { suggestions, ambiguous } : null;
}
export function applyCorrectionSuggestions(
  data: CorrectionMemoData,
  result: CorrectionSuggestionsResult,
): { data: CorrectionMemoData; applied: number; skipped: number } {
  const next: CorrectionMemoData = structuredClone(data);
  let applied = 0;
  let skipped = 0;

  result.suggestions.forEach((suggestion) => {
    const exercise =
      next.exercises.find((item) => item.id === suggestion.exerciseId) ||
      next.exercises.find((item) =>
        item.questions.some(
          (question) => question.id === suggestion.questionId,
        ),
      );
    const question = exercise?.questions.find(
      (item) => item.id === suggestion.questionId,
    );
    if (!question) return;
    if (question.source === "teacher" && question.expected.trim()) {
      skipped += 1;
      return;
    }
    if (!suggestion.expected.trim() && !suggestion.points) {
      skipped += 1;
      return;
    }
    if (suggestion.expected.trim()) {
      question.expected = suggestion.expected.trim();
      question.source = "platform";
      question.needsReview = suggestion.needsReview;
      question.approved = false;
      if (suggestion.answerState) question.answerState = suggestion.answerState;
      if (suggestion.sourceLabel) question.answerSourceLabel = suggestion.sourceLabel;
      if (suggestion.concept && !question.concept) question.concept = suggestion.concept;
      if (suggestion.rubric?.length && !question.rubric?.some((item) => item.element.trim())) {
        question.rubric = suggestion.rubric;
      }
    }
    if (suggestion.points && !toNumber(question.points)) {
      question.points = suggestion.points;
      question.needsReview = suggestion.needsReview || question.needsReview;
    }
    applied += 1;
  });

  next.updatedAt = new Date().toISOString();
  return { data: next, applied, skipped };
}

/**
 * مزامنة سلّم التنقيط التفصيلي مع نقطة كل سؤال بعد تطبيق التنقيط أو الإجابة:
 * يُعاد توزيع نقطة السؤال على عناصر الإجابة إذا كان السلّم فارغًا أو مجموعه لا يساوي نقطة السؤال.
 * لا يُلمس سلّم سؤال اعتمده الأستاذ.
 */
export function syncQuestionRubrics(data: CorrectionMemoData): { data: CorrectionMemoData; updated: number } {
  const next: CorrectionMemoData = structuredClone(data);
  let updated = 0;
  next.exercises.forEach((exercise) => {
    exercise.questions.forEach((question) => {
      if (question.approved || !question.expected.trim()) return;
      const points = toNumber(question.points) || 0;
      if (points <= 0) return;
      const sum = (question.rubric || []).reduce((total, item) => total + (toNumber(item.points) || 0), 0);
      if (question.rubric?.length && Math.abs(sum - points) < 0.01) return;
      question.rubric = proposeQuestionRubric(question.expected, points);
      updated += 1;
    });
  });
  return { data: next, updated };
}
