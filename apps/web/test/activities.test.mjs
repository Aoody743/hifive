import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  activityDraftKey, activityElapsed, activityGaps, adjacentGapIndex, normalizeGapAnswer,
  responseSignature, restoreActivityDraft, shouldAdvanceGap,
} from '../src/lib/activities.ts';

const passage = [{ type: 'text', value: 'A ' }, { type: 'gap', id: 'gap-1', prefix: 'pla', missingLength: 3 },
  { type: 'text', value: ' needs ' }, { type: 'gap', id: 'gap-2', prefix: 'wa', missingLength: 3 }];
const attempt = { id: 'attempt-1', activityId: 'activity-1', status: 'in_progress', version: 0, responses: {},
  startedAt: '2026-12-18T10:00:00.000Z', updatedAt: '2026-12-18T10:00:00.000Z' };

test('drafts are account/attempt scoped and response signatures ignore empty entries and key ordering', () => {
  assert.notEqual(activityDraftKey('alice', 'same'), activityDraftKey('bob', 'same'));
  assert.notEqual(activityDraftKey('alice', 'one'), activityDraftKey('alice', 'two'));
  assert.equal(responseSignature({ 'gap-2': 'ter', 'gap-1': 'nts', unused: '' }), responseSignature({ 'gap-1': 'nts', 'gap-2': 'ter' }));
  assert.deepEqual(activityGaps(passage).map(gap => gap.id), ['gap-1', 'gap-2']);
});

test('valid offline drafts restore at version zero and stale drafts remain visible as conflicts', () => {
  const raw = JSON.stringify({ baseVersion: 0, responses: { 'gap-1': 'nts', 'gap-2': '' } });
  assert.deepEqual(restoreActivityDraft(raw, attempt, passage), { responses: { 'gap-1': 'nts', 'gap-2': '' }, conflict: false });
  assert.equal(restoreActivityDraft(raw, { ...attempt, version: 1 }, passage).conflict, true);
  assert.equal(restoreActivityDraft(raw, { ...attempt, version: 1, responses: { 'gap-1': 'nts' } }, passage), null);
  assert.equal(restoreActivityDraft(raw, { ...attempt, status: 'submitted' }, passage), null);
});

test('corrupt, unknown-gap, non-letter and oversized drafts never replace server answers', () => {
  for (const raw of ['{', 'null', '[]', JSON.stringify({ baseVersion: -1, responses: {} }),
    JSON.stringify({ baseVersion: 0, responses: { 'gap-3': 'bad' } }),
    JSON.stringify({ baseVersion: 0, responses: { 'gap-1': '中文' } }),
    JSON.stringify({ baseVersion: 0, responses: { 'gap-1': 'toolong' } }),
    JSON.stringify({ baseVersion: 0, responses: [] }), ' '.repeat(32_769)]) {
    assert.equal(restoreActivityDraft(raw, attempt, passage), null);
  }
});

test('only completed endings advance, and keyboard navigation respects selection and boundaries', () => {
  assert.equal(normalizeGapAnswer('n T!s中文', 3), 'nTs');
  assert.equal(normalizeGapAnswer('abcdef', 3), 'abc');
  assert.equal(shouldAdvanceGap('nt', 'nts', 3), true);
  assert.equal(shouldAdvanceGap('nts', 'abc', 3), false);
  assert.equal(shouldAdvanceGap('', 'nt', 3), false);
  assert.equal(adjacentGapIndex('ArrowRight', 3, 3, 3, 0, 10), 1);
  assert.equal(adjacentGapIndex('ArrowRight', 1, 1, 3, 0, 10), null);
  assert.equal(adjacentGapIndex('ArrowRight', 0, 3, 3, 0, 10), null);
  assert.equal(adjacentGapIndex('ArrowLeft', 0, 0, 3, 1, 10), 0);
  assert.equal(adjacentGapIndex('Backspace', 0, 0, 0, 1, 10), 0);
  assert.equal(adjacentGapIndex('Backspace', 0, 0, 3, 1, 10), null);
  assert.equal(adjacentGapIndex('Enter', 3, 3, 3, 9, 10), null);
  assert.equal(adjacentGapIndex('ArrowLeft', 0, 0, 0, 0, 10), null);
});

test('submitted elapsed time freezes at submission across reopening and clock changes', () => {
  assert.equal(activityElapsed(attempt, Date.parse('2026-12-18T10:02:03Z')), '02:03');
  const submitted = { ...attempt, status: 'submitted', result: { submittedAt: '2026-12-18T10:02:03Z' } };
  assert.equal(activityElapsed(submitted, Date.parse('2026-12-19T10:02:03Z')), '02:03');
  assert.equal(activityElapsed({ ...attempt, startedAt: 'invalid' }, 0), '00:00');
});
