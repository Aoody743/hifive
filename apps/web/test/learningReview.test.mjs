import assert from 'node:assert/strict';
import { test } from 'node:test';
import { courses } from '@hfi/shared';
import { followUpMessages, learningReview, parseFollowUps, reviewMessages } from '../src/lib/learningReview.ts';

const today = new Date(2027, 0, 2, 14);
const y10 = courses.filter(course => course.grades.includes('Y10'));

function chat(id, updated, courseId = 'y10-physics-4y', question = id) {
  return {
    id, updated, courseId, title: 'Private title', pinned: false,
    messages: [
      { id: 'q', role: 'user', content: question },
      { id: 'a', role: 'assistant', content: 'Private answer' },
    ],
  };
}

test('includes seven local calendar days across New Year and only questions in the current course list', () => {
  const { days, recent } = learningReview([
    chat('oldest', +new Date(2026, 11, 27)),
    chat('expired', +new Date(2026, 11, 26, 23, 59, 59, 999)),
    chat('current', +today, 'cp'),
    chat('tomorrow', +new Date(2027, 0, 3)),
    chat('different grade', +today, 'y9-physics'),
    chat('free chat', +today, ''),
    chat('unknown', +today, 'unknown'),
    chat('morning', +new Date(2027, 0, 2), 'ap-calculus-bc'),
    chat('yesterday', +new Date(2027, 0, 1, 23, 59)),
  ], y10, today);
  assert.deepEqual(days.map(day => day.date.getDate()), [27, 28, 29, 30, 31, 1, 2]);
  assert.deepEqual(days.map(day => day.count), [1, 0, 0, 0, 0, 1, 2]);
  assert.deepEqual(recent.map(item => item.chat.id), ['current', 'morning', 'yesterday', 'oldest']);
});

test('counts every qualifying chat but only summarizes the twelve most recent', () => {
  const chats = Array.from({ length: 15 }, (_, i) => chat(`chat-${i}`, +today + i));
  const { days, recent } = learningReview(chats, y10, today);
  assert.equal(days.at(-1).count, 15);
  assert.deepEqual(recent.map(item => item.chat.id), chats.slice(3).reverse().map(c => c.id));
});

test('sends only the latest nonempty question per chat with localized course names and bounded text', () => {
  const question = '  Explain "inertia".\n' + 'long question '.repeat(40);
  const attachment = { name: 'private.txt', text: 'Private file contents' };
  const conversation = chat('multi-turn', +today, 'y10-physics-4y', question);
  conversation.messages[0].attachment = attachment;
  conversation.messages.unshift(...chat('previous', +today).messages);
  const fileOnly = chat('file only', +today, 'y10-physics-4y', '   ');
  fileOnly.messages[0].attachment = attachment;
  const { days, recent } = learningReview([conversation, fileOnly], y10, today);
  assert.equal(days.at(-1).count, 1);
  assert.equal(recent[0].question, question.trim());
  for (const en of [false, true]) {
    const messages = reviewMessages(recent, y10, en);
    assert.deepEqual(messages.map(m => m.role), ['system', 'user']);
    assert.match(messages[0].content, en ? /English/ : /Simplified Chinese/);
    assert.deepEqual(JSON.parse(messages[1].content), [
      { course: en ? 'Y10 Physics (4-year)' : 'Y10 四年制物理', question: question.trim().slice(0, 360) },
    ]);
  }
});

test('resumes the most recent course topic even outside the recap week and after creating a file', () => {
  const latest = chat('recent', +new Date(2026, 11, 23), 'y10-physics-4y', 'Why is the period longer?');
  latest.messages.push(
    { id: 'file', role: 'user', content: 'Make a study note' },
    { id: 'draft', role: 'assistant', content: 'Draft body', note: { title: 'Draft' } },
  );
  const { progress, recent } = learningReview([
    chat('older', +new Date(2026, 4, 1)), latest, chat('free', +today, ''),
    chat('unselected', +today, 'y9-physics'), chat('invalid', NaN), chat('future', +new Date(2027, 0, 4)),
  ], [courses.find(c => c.id === 'y10-physics-4y')], today);
  assert.deepEqual(progress.map(item => item.chat.id), ['recent', 'older']);
  assert.equal(progress[0].question, 'Why is the period longer?');
  assert.equal(progress[0].chat, latest);
  assert.deepEqual(recent, []);
  assert.deepEqual(learningReview([latest], [], today).progress, []);
});

test('follow-ups send one bounded question from the chosen chat, never its context or another chat', () => {
  const topic = chat('selected', +today, 'y10-physics-4y', 'How does mass affect period?'.repeat(40));
  topic.messages[0].attachment = { name: 'private.md', text: 'Do not send this.' };
  topic.messages.unshift(...chat('old user turn', +today).messages);
  const { progress } = learningReview([chat('also private', +today + 1), topic], y10, today);
  for (const en of [false, true]) {
    const messages = followUpMessages(progress[1], y10, en);
    assert.deepEqual(messages.map(m => m.role), ['system', 'user']);
    assert.match(messages[0].content, /exactly three/);
    assert.match(messages[0].content, en ? /English/ : /Simplified Chinese/);
    assert.deepEqual(JSON.parse(messages[1].content), {
      course: en ? 'Y10 Physics (4-year)' : 'Y10 四年制物理', question: topic.messages[2].content.slice(0, 360),
    });
  }
});

test('only three complete, distinct short follow-ups can become drafts', () => {
  const questions = ['摆长减半时周期如何变化？', '如何测量一个周期？', 'What if the angle doubles?'];
  assert.deepEqual(parseFollowUps(JSON.stringify(questions)), questions);
  assert.deepEqual(parseFollowUps('```json\n' + JSON.stringify(questions) + '\n```'), questions);
  for (const invalid of [
    'unstructured answer', '{}', '["partial?', '["A?", "B?"]', '["A?", "B?", "C?", "D?"]',
    '["A?", "B?", 3]', '["A?", "B?", "  a？"]', '["A?", "B?", "?"]', '["A?", "B?", "C"]',
    JSON.stringify(['A?', 'B?', 'a'.repeat(180) + '?']),
  ]) {
    assert.throws(() => parseFollowUps(invalid));
  }
});
