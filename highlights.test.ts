import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addStudentHighlight,
  applyHighlightMarkup,
  buildHighlightSegments,
  parseTeacherHighlights,
  stripHighlightMarkup,
} from './highlights';

test('parses teacher highlight markup across multiple colors into plain text and spans', () => {
  const input = 'Find the ==[blue]chlorophyll== and ==glucose== in ==[green]leaves==.';
  const parsed = parseTeacherHighlights(input);
  assert.equal(parsed.plainText, 'Find the chlorophyll and glucose in leaves.');
  assert.equal(parsed.spans.length, 3);
  assert.deepEqual(parsed.spans[0], { start: 9, end: 20, color: 'blue', source: 'teacher' });
  assert.deepEqual(parsed.spans[1], { start: 25, end: 32, color: 'yellow', source: 'teacher' });
  assert.deepEqual(parsed.spans[2], { start: 36, end: 42, color: 'green', source: 'teacher' });
  assert.equal(stripHighlightMarkup(input), 'Find the chlorophyll and glucose in leaves.');
});

test('merges teacher highlights and student interactive highlights without HTML injection', () => {
  const input = 'The ==energy== comes from sunlight.';
  // plainText: "The energy comes from sunlight."
  // "sunlight" is indices 22..30
  const { plainText, segments } = buildHighlightSegments(input, [
    { start: 22, end: 30, color: 'pink' },
  ]);
  assert.equal(plainText, 'The energy comes from sunlight.');
  assert.equal(
    segments.map((s) => s.text).join(''),
    'The energy comes from sunlight.'
  );
  const teacherSeg = segments.find((s) => s.text === 'energy');
  assert.equal(teacherSeg?.color, 'yellow');
  assert.equal(teacherSeg?.source, 'teacher');
  const studentSeg = segments.find((s) => s.text === 'sunlight');
  assert.equal(studentSeg?.color, 'pink');
  assert.equal(studentSeg?.source, 'student');
});

test('applyHighlightMarkup wraps selected substring and addStudentHighlight merges cleanly', () => {
  const res = applyHighlightMarkup('Photosynthesis makes oxygen', 0, 14, 'blue');
  assert.equal(res.wrapped, true);
  assert.equal(res.nextText, '==[blue]Photosynthesis== makes oxygen');

  const spans = addStudentHighlight([{ start: 0, end: 5, color: 'yellow' }], 3, 10, 'green');
  assert.deepEqual(spans, [{ start: 3, end: 10, color: 'green' }]);
});
