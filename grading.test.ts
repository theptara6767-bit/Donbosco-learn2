import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeExamAnalytics,
  gradeExamAttempt,
  gradeSingleAnswer,
  resolveEffectiveExamStatus,
} from './grading';
import type { Examination, ExaminationAttempt, ExamQuestion } from './types';

function makeQuestion(partial: Partial<ExamQuestion>): ExamQuestion {
  return {
    id: partial.id ?? 'q1',
    orderIndex: partial.orderIndex ?? 1,
    type: partial.type ?? 'multiple_choice',
    questionText: partial.questionText ?? 'Sample question',
    options: partial.options ?? [
      { id: 'A', label: 'A', text: 'Option A' },
      { id: 'B', label: 'B', text: 'Option B' },
    ],
    matchingPairs: partial.matchingPairs,
    correctAnswer: partial.correctAnswer ?? 'A',
    acceptableAnswers: partial.acceptableAnswers,
    explanation: partial.explanation ?? 'Explanation',
    difficulty: partial.difficulty ?? 'medium',
    topic: partial.topic ?? 'Algebra',
    points: partial.points ?? 2,
    sourceReference: partial.sourceReference ?? 'Page 1',
  };
}

test('grades multiple choice and true/false in Thai and English', () => {
  const mcq = makeQuestion({ id: 'q1', type: 'multiple_choice', correctAnswer: 'B', points: 2 });
  assert.equal(gradeSingleAnswer(mcq, 'B').autoScore, 2);
  assert.equal(gradeSingleAnswer(mcq, 'Option B').autoScore, 2);
  assert.equal(gradeSingleAnswer(mcq, 'A').autoScore, 0);

  const tf = makeQuestion({ id: 'q2', type: 'true_false', correctAnswer: 'true', options: [], points: 1 });
  assert.equal(gradeSingleAnswer(tf, 'ถูก').autoScore, 1);
  assert.equal(gradeSingleAnswer(tf, 'True').autoScore, 1);
  assert.equal(gradeSingleAnswer(tf, 'ผิด').autoScore, 0);
});

test('grades short answer with teacher-defined acceptableAnswers and matching partial credit', () => {
  const sa = makeQuestion({
    id: 'q3',
    type: 'short_answer',
    correctAnswer: 'Photosynthesis',
    acceptableAnswers: ['การสังเคราะห์ด้วยแสง', 'photosynthesis'],
    options: [],
    points: 3,
  });
  assert.equal(gradeSingleAnswer(sa, '  การสังเคราะห์ด้วยแสง  ').autoScore, 3);
  assert.equal(gradeSingleAnswer(sa, 'respiration').autoScore, 0);

  const match = makeQuestion({
    id: 'q4',
    type: 'matching',
    options: [],
    matchingPairs: [
      { left: 'H2O', right: 'Water' },
      { left: 'CO2', right: 'Carbon Dioxide' },
    ],
    correctAnswer: 'H2O->Water; CO2->Carbon Dioxide',
    points: 4,
  });
  const half = gradeSingleAnswer(match, '', { H2O: 'Water', CO2: 'Oxygen' });
  assert.equal(half.autoScore, 2);
  assert.equal(half.isCorrect, false);

  const full = gradeSingleAnswer(match, '', { H2O: 'Water', CO2: 'Carbon Dioxide' });
  assert.equal(full.autoScore, 4);
  assert.equal(full.isCorrect, true);
});

test('marks essay questions for manual grading and computes attempt totals', () => {
  const exam: Examination = {
    id: 'exam1',
    code: 'MATH-101',
    title: 'Math Test',
    description: '',
    instructions: '',
    subjectId: 'sub1',
    classIds: ['cls1'],
    teacherId: 't1',
    teacherName: 'Teacher',
    difficulty: 'medium',
    totalScore: 10,
    passingScore: 5,
    durationMinutes: 30,
    startDate: null,
    endDate: null,
    maxAttempts: 1,
    randomizeQuestions: false,
    randomizeOptions: false,
    showAnswersAfterSubmit: true,
    resultsReleased: true,
    status: 'published',
    sourceMaterialIds: [],
    questions: [
      makeQuestion({ id: 'q1', type: 'multiple_choice', correctAnswer: 'A', points: 5 }),
      makeQuestion({ id: 'q2', type: 'essay', correctAnswer: 'Rubric', options: [], points: 5 }),
    ],
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  };

  const result = gradeExamAttempt(
    exam,
    { q1: { answer: 'A' }, q2: { answer: 'My essay explanation' } },
    '2026-01-01T10:00:00Z',
    '2026-01-01T10:12:00Z'
  );
  assert.equal(result.totalScore, 5);
  assert.equal(result.maxScore, 10);
  assert.equal(result.autoGradedComplete, false);
  assert.equal(result.gradedAnswers.q2.needsManualGrading, true);
  assert.equal(result.timeTakenSeconds, 720);
});

test('resolves exam schedule status and computes analytics summary', () => {
  const baseExam: Examination = {
    id: 'exam2',
    code: 'SCI-101',
    title: 'Science Test',
    description: '',
    instructions: '',
    subjectId: 'sub2',
    classIds: ['cls1'],
    teacherId: 't1',
    teacherName: 'Teacher',
    difficulty: 'easy',
    totalScore: 4,
    passingScore: 2,
    durationMinutes: 20,
    startDate: '2026-06-01T08:00:00Z',
    endDate: '2026-06-01T12:00:00Z',
    maxAttempts: 1,
    randomizeQuestions: false,
    randomizeOptions: false,
    showAnswersAfterSubmit: true,
    resultsReleased: true,
    status: 'published',
    sourceMaterialIds: [],
    questions: [makeQuestion({ id: 'q1', points: 4, correctAnswer: 'A' })],
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  };

  assert.equal(resolveEffectiveExamStatus(baseExam, new Date('2026-06-01T07:00:00Z')), 'scheduled');
  assert.equal(resolveEffectiveExamStatus(baseExam, new Date('2026-06-01T09:00:00Z')), 'active');
  assert.equal(resolveEffectiveExamStatus(baseExam, new Date('2026-06-01T13:00:00Z')), 'closed');

  const attempts: ExaminationAttempt[] = [
    {
      id: 'a1',
      examId: 'exam2',
      studentId: 's1',
      studentName: 'Student 1',
      attemptNumber: 1,
      status: 'graded',
      questionOrder: ['q1'],
      startedAt: '2026-06-01T09:00:00Z',
      expiresAt: '2026-06-01T09:20:00Z',
      submittedAt: '2026-06-01T09:10:00Z',
      timeTakenSeconds: 600,
      answers: {
        q1: {
          questionId: 'q1',
          answer: 'A',
          autoScore: 4,
          manualScore: null,
          maxScore: 4,
          isCorrect: true,
          needsManualGrading: false,
        },
      },
      totalScore: 4,
      maxScore: 4,
      percentage: 100,
      passed: true,
      autoGradedComplete: true,
    },
    {
      id: 'a2',
      examId: 'exam2',
      studentId: 's2',
      studentName: 'Student 2',
      attemptNumber: 1,
      status: 'graded',
      questionOrder: ['q1'],
      startedAt: '2026-06-01T09:00:00Z',
      expiresAt: '2026-06-01T09:20:00Z',
      submittedAt: '2026-06-01T09:15:00Z',
      timeTakenSeconds: 900,
      answers: {
        q1: {
          questionId: 'q1',
          answer: 'B',
          autoScore: 0,
          manualScore: null,
          maxScore: 4,
          isCorrect: false,
          needsManualGrading: false,
        },
      },
      totalScore: 0,
      maxScore: 4,
      percentage: 0,
      passed: false,
      autoGradedComplete: true,
    },
  ];

  const analytics = computeExamAnalytics(baseExam, attempts);
  assert.equal(analytics.totalSubmissions, 2);
  assert.equal(analytics.averageScore, 2);
  assert.equal(analytics.passRate, 50);
  assert.equal(analytics.questionStats[0].accuracyPercent, 50);
});
