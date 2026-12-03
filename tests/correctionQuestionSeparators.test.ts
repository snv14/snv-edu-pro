import test from 'node:test';
import assert from 'node:assert/strict';
import { parseExamTextLocally } from '../src/services/correctionMemoImport';
import { parseAgentExercises } from '../src/services/documentAgent';

const sample = `التمرين الأول
20 دقيقة
1) السؤال الأول (2 نقاط)
2- السؤال الثاني (3 نقاط)`;

test('a duration is not mistaken for a question in either parser', () => {
  const mapping = parseExamTextLocally(sample);
  assert.ok(mapping);
  assert.deepEqual(mapping.exercises[0].questions.map(q => q.number), ['1', '2']);
  assert.deepEqual(mapping.exercises[0].questions.map(q => q.points), [2, 3]);
  const agent = parseAgentExercises(sample);
  assert.deepEqual(agent[0].questions.map(q => q.number), ['1', '2']);
  assert.deepEqual(agent[0].questions.map(q => q.points), [2, 3]);
});

test('all explicit question separators work in the main and fallback parsers', () => {
  const text = `التمرين الأول
20 دقيقة
1) الأول (1 ن)
2- الثاني (2 ن)
3. الثالث (3 ن)
4: الرابع (4 ن)
5– الخامس (5 ن)`;
  const mapping = parseExamTextLocally(text)!;
  assert.deepEqual(mapping.exercises[0].questions.map(q => q.number), ['1', '2', '3', '4', '5']);
  assert.deepEqual(mapping.exercises[0].questions.map(q => q.points), [1, 2, 3, 4, 5]);
  // Prefixing the heading bypasses the primary parser and exercises the agent's fallback.
  assert.equal(parseExamTextLocally(`عنوان ${text}`), null);
  const fallback = parseAgentExercises(`عنوان ${text}`);
  assert.deepEqual(fallback[0].questions.map(q => q.number), ['1', '2', '3', '4', '5']);
  assert.deepEqual(fallback[0].questions.map(q => q.points), [1, 2, 3, 4, 5]);
});
