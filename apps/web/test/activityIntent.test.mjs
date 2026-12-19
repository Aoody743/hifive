import { test } from 'node:test';
import assert from 'node:assert/strict';
import { activityCourseFor, activityExplanationPrompt } from '../src/lib/activityIntent.ts';

test('explicit C-Test and generic GE practice requests open the supported activity', () => {
  for (const text of ['生成一套 C-Test 练习', 'Give me a Complete the Words exercise', '练习一下托福单词补全', '来一套 TOEFL 补词题']) {
    assert.equal(activityCourseFor(text, 'y10-general-english'), 'y10-general-english', text);
  }
  assert.equal(activityCourseFor('为 Y10 GE 生成 C-Test', 'y9-general-english'), 'y10-general-english');
  assert.equal(activityCourseFor('创建 Y9 Complete the Words 练习', ''), 'y9-general-english');
  assert.equal(activityCourseFor('Make a C-Test about biology', 'ap-biology'), 'y9-general-english');
  assert.equal(activityCourseFor('来一套练习', 'y10-general-english'), 'y10-general-english');
  assert.equal(activityCourseFor('帮我出一套 Y9 GE 练习', ''), 'y9-general-english');
  assert.equal(activityCourseFor('Give me Y10 General English practice', ''), 'y10-general-english');
  assert.equal(activityCourseFor('给我一道 GE 阅读练习', ''), 'y9-general-english');
  assert.equal(activityCourseFor('来一套练习', 'ap-biology'), undefined);
});

test('questions, reviews, other formats and negative requests remain normal chat', () => {
  for (const text of [
    'TOEFL 是什么', 'C-Test 是什么', '解释 C-Test 练习', 'How do I create a C-Test?',
    'Explain Complete the Words practice', '帮我讲评上次的 C-Test 练习', 'Review my C-Test answers',
    '不要生成 C-Test 练习', "Don't create a C-Test", '不想做 C-Test 练习',
    '不要C-Test练习', '别给我 C-Test 练习', '我不需要练习，只想聊聊', '给我检查这份C-Test练习的答案',
    '制定一个Y9 GE练习计划', '给我一些Y9数学练习', 'Give me math practice', 'No C-Test exercises',
    '给我一道 GE 单选练习', 'Generate a TOEFL listening quiz', '生成一套 C-Test 和听力练习',
    '帮我准备 TOEFL', 'C-Test', 'a C-Testing library',
  ]) assert.equal(activityCourseFor(text, 'y10-general-english'), undefined, text);
  assert.equal(activityCourseFor('来一套 TOEFL 练习', ''), undefined);
});

test('result review includes context only after submission and never generates another activity', () => {
  const data = { activity: { id: 'activity', title: 'Coastal plants', grade: 'Y9' }, spec: {
    passage: [{ type: 'text', value: 'The plants ' }, { type: 'gap', id: 'gap-1', prefix: 'ad', missingLength: 3 }, { type: 'text', value: ' to salt.' }],
  } };
  const attempt = { activityId: 'activity', status: 'submitted', result: { correct: 0, total: 1,
    items: [{ gapId: 'gap-1', response: 'apt', correct: false, answer: 'adapt', explanation: 'Verb form.' }] } };
  for (const english of [true, false]) {
    const prompt = activityExplanationPrompt(data, attempt, english);
    const review = JSON.parse(prompt.slice(prompt.indexOf('{')));
    assert.equal(review.passage, 'The plants adapt to salt.');
    assert.equal(review.score, '0/1');
    assert.equal(review.answers[0].enteredEnding, 'apt');
    assert.equal(activityCourseFor(prompt, 'y9-general-english'), undefined);
  }
  assert.equal(activityExplanationPrompt(data, { ...attempt, status: 'in_progress' }, false), undefined);
  assert.equal(activityExplanationPrompt(data, { ...attempt, activityId: 'other' }, false), undefined);
  assert.equal(activityExplanationPrompt(data, { ...attempt, result: undefined }, false), undefined);
});
