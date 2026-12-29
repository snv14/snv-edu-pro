import test from 'node:test';
import assert from 'node:assert/strict';
import { LESSONS_3AM } from '../src/data/memos/lessons3am';
import { EVALUATION_3AM } from '../src/data/memos/evaluationIndicators3am';

test('third year resource evaluations and summaries reach the memo', () => {
  for (const [resourceId, evaluation] of Object.entries(EVALUATION_3AM)) {
    const lessons = LESSONS_3AM.filter(lesson => lesson.sourceResourceId === resourceId);
    assert.ok(lessons.length, resourceId);
    for (const lesson of lessons) {
      assert.ok(lesson.ma3ayirTaqwim, resourceId);
      assert.ok(lesson.moashiratTaqwim?.includes(evaluation.indicators[0]), resourceId);
      assert.ok(lesson.irsae, resourceId);
    }
  }
});
