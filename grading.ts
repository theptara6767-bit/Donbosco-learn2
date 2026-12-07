import type {
  DifficultyLevel,
  ExamQuestion,
  ExamStatus,
  Examination,
  ExaminationAttempt,
  StudentAnswerEntry,
  StudentHighlightSpan,
} from './types';

function normalizeText(value: string): string {
  return value.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function normalizeTrueFalse(value: string): string {
  const v = normalizeText(value);
  if (['true', 't', 'ถูก', 'จริง', 'yes', '1'].includes(v)) return 'true';
  if (['false', 'f', 'ผิด', 'เท็จ', 'no', '0'].includes(v)) return 'false';
  return v;
}

export function isObjectiveQuestionType(type: ExamQuestion['type']): boolean {
  return (
    type === 'multiple_choice' ||
    type === 'true_false' ||
    type === 'fill_blank' ||
    type === 'short_answer' ||
    type === 'matching'
  );
}

export function gradeSingleAnswer(
  question: ExamQuestion,
  rawAnswer: string,
  matchingSelections?: Record<string, string>,
  flaggedForReview?: boolean
): StudentAnswerEntry {
  const maxScore = Number(question.points) || 1;
  const answer = typeof rawAnswer === 'string' ? rawAnswer : '';

  if (question.type === 'multiple_choice') {
    const trimmed = normalizeText(answer);
    const correctNorm = normalizeText(question.correctAnswer);
    const matchedOption = question.options.find(
      (opt) =>
        normalizeText(opt.id) === trimmed ||
        normalizeText(opt.label) === trimmed ||
        normalizeText(opt.text) === trimmed
    );
    const isCorrect =
      trimmed.length > 0 &&
      (trimmed === correctNorm ||
        (matchedOption ? normalizeText(matchedOption.id) === correctNorm : false) ||
        (matchedOption ? normalizeText(matchedOption.label) === correctNorm : false));
    return {
      questionId: question.id,
      answer,
      flaggedForReview: Boolean(flaggedForReview),
      autoScore: isCorrect ? maxScore : 0,
      manualScore: null,
      maxScore,
      isCorrect,
      needsManualGrading: false,
    };
  }

  if (question.type === 'true_false') {
    const studentVal = normalizeTrueFalse(answer);
    const correctVal = normalizeTrueFalse(question.correctAnswer);
    const isCorrect = studentVal.length > 0 && studentVal === correctVal;
    return {
      questionId: question.id,
      answer,
      flaggedForReview: Boolean(flaggedForReview),
      autoScore: isCorrect ? maxScore : 0,
      manualScore: null,
      maxScore,
      isCorrect,
      needsManualGrading: false,
    };
  }

  if (question.type === 'fill_blank' || question.type === 'short_answer') {
    const studentVal = normalizeText(answer);
    const validTargets = [
      question.correctAnswer,
      ...(question.acceptableAnswers ?? []),
    ]
      .filter((s) => typeof s === 'string' && s.trim().length > 0)
      .map(normalizeText);

    const isCorrect = studentVal.length > 0 && validTargets.includes(studentVal);
    return {
      questionId: question.id,
      answer,
      flaggedForReview: Boolean(flaggedForReview),
      autoScore: isCorrect ? maxScore : 0,
      manualScore: null,
      maxScore,
      isCorrect,
      needsManualGrading: false,
    };
  }

  if (question.type === 'matching') {
    const pairs = question.matchingPairs ?? [];
    if (pairs.length === 0) {
      return {
        questionId: question.id,
        answer,
        matchingSelections: matchingSelections ?? {},
        flaggedForReview: Boolean(flaggedForReview),
        autoScore: 0,
        manualScore: null,
        maxScore,
        isCorrect: false,
        needsManualGrading: false,
      };
    }

    let parsedSelections = matchingSelections ?? {};
    if (Object.keys(parsedSelections).length === 0 && answer.trim().startsWith('{')) {
      try {
        const parsed = JSON.parse(answer) as Record<string, string>;
        if (parsed && typeof parsed === 'object') {
          parsedSelections = parsed;
        }
      } catch {
        // Ignore malformed JSON string
      }
    }

    let correctCount = 0;
    for (const pair of pairs) {
      const selectedRight = parsedSelections[pair.left];
      if (selectedRight && normalizeText(selectedRight) === normalizeText(pair.right)) {
        correctCount += 1;
      }
    }
    const earned = Number(((correctCount / pairs.length) * maxScore).toFixed(2));
    return {
      questionId: question.id,
      answer: JSON.stringify(parsedSelections),
      matchingSelections: parsedSelections,
      flaggedForReview: Boolean(flaggedForReview),
      autoScore: earned,
      manualScore: null,
      maxScore,
      isCorrect: correctCount === pairs.length,
      needsManualGrading: false,
    };
  }

  // Written / essay / problem solving / critical thinking require teacher grading
  return {
    questionId: question.id,
    answer,
    flaggedForReview: Boolean(flaggedForReview),
    autoScore: null,
    manualScore: null,
    maxScore,
    isCorrect: null,
    needsManualGrading: true,
  };
}

export function gradeExamAttempt(
  exam: Examination,
  existingAnswers: Record<
    string,
    {
      answer?: string;
      matchingSelections?: Record<string, string>;
      flaggedForReview?: boolean;
      highlights?: StudentHighlightSpan[];
      manualScore?: number | null;
      teacherFeedback?: string;
    }
  >,
  startedAtIso: string,
  submittedAtIso: string
): {
  gradedAnswers: Record<string, StudentAnswerEntry>;
  totalScore: number;
  maxScore: number;
  percentage: number;
  passed: boolean;
  autoGradedComplete: boolean;
  timeTakenSeconds: number;
} {
  const gradedAnswers: Record<string, StudentAnswerEntry> = {};
  let totalScore = 0;
  let maxScore = 0;
  let needsAnyManual = false;

  for (const question of exam.questions) {
    const entry = existingAnswers[question.id] ?? {};
    const graded = gradeSingleAnswer(
      question,
      entry.answer ?? '',
      entry.matchingSelections,
      entry.flaggedForReview
    );

    if (typeof entry.manualScore === 'number') {
      graded.manualScore = Math.max(0, Math.min(graded.maxScore, entry.manualScore));
      graded.needsManualGrading = false;
      graded.isCorrect = graded.manualScore >= graded.maxScore * 0.5;
    }
    if (entry.teacherFeedback) {
      graded.teacherFeedback = entry.teacherFeedback;
    }
    if (Array.isArray(entry.highlights) && entry.highlights.length > 0) {
      graded.highlights = entry.highlights;
    }

    if (graded.needsManualGrading) {
      needsAnyManual = true;
    }

    const effectiveScore =
      graded.manualScore !== null ? graded.manualScore : graded.autoScore ?? 0;
    totalScore += effectiveScore;
    maxScore += graded.maxScore;
    gradedAnswers[question.id] = graded;
  }

  const roundedTotal = Number(totalScore.toFixed(2));
  const roundedMax = Number(maxScore.toFixed(2));
  const percentage = roundedMax > 0 ? Number(((roundedTotal / roundedMax) * 100).toFixed(2)) : 0;
  const passingThreshold = exam.passingScore > 0 ? exam.passingScore : roundedMax * 0.5;
  const scaledPass =
    exam.totalScore > 0 && roundedMax > 0
      ? (roundedTotal / roundedMax) * exam.totalScore >= passingThreshold
      : roundedTotal >= passingThreshold;

  const startMs = new Date(startedAtIso).getTime();
  const endMs = new Date(submittedAtIso).getTime();
  const rawSeconds = Math.max(1, Math.round((endMs - startMs) / 1000));
  const maxAllowedSeconds = Math.max(60, exam.durationMinutes * 60);

  return {
    gradedAnswers,
    totalScore: roundedTotal,
    maxScore: roundedMax,
    percentage,
    passed: scaledPass,
    autoGradedComplete: !needsAnyManual,
    timeTakenSeconds: Math.min(rawSeconds, maxAllowedSeconds),
  };
}

export function resolveEffectiveExamStatus(exam: Examination, now: Date = new Date()): ExamStatus {
  if (exam.status === 'draft' || exam.status === 'archived' || exam.status === 'closed') {
    return exam.status;
  }
  const nowMs = now.getTime();
  const startMs = exam.startDate ? new Date(exam.startDate).getTime() : null;
  const endMs = exam.endDate ? new Date(exam.endDate).getTime() : null;

  if (endMs && !Number.isNaN(endMs) && nowMs > endMs) {
    return 'closed';
  }
  if (startMs && !Number.isNaN(startMs) && nowMs < startMs) {
    return 'scheduled';
  }
  if (exam.status === 'published' || exam.status === 'scheduled' || exam.status === 'active') {
    return 'active';
  }
  return exam.status;
}

export interface QuestionAccuracyStat {
  questionId: string;
  orderIndex: number;
  topic: string;
  type: ExamQuestion['type'];
  difficulty: DifficultyLevel;
  attemptsCount: number;
  correctCount: number;
  accuracyPercent: number;
}

export interface ExamAnalyticsSummary {
  totalSubmissions: number;
  averageScore: number;
  averagePercent: number;
  highestScore: number;
  lowestScore: number;
  passRate: number;
  questionStats: QuestionAccuracyStat[];
}

export function computeExamAnalytics(
  exam: Examination,
  attempts: ExaminationAttempt[]
): ExamAnalyticsSummary {
  const completed = attempts.filter((a) => a.status === 'submitted' || a.status === 'graded');
  if (completed.length === 0) {
    return {
      totalSubmissions: 0,
      averageScore: 0,
      averagePercent: 0,
      highestScore: 0,
      lowestScore: 0,
      passRate: 0,
      questionStats: exam.questions.map((q) => ({
        questionId: q.id,
        orderIndex: q.orderIndex,
        topic: q.topic,
        type: q.type,
        difficulty: q.difficulty,
        attemptsCount: 0,
        correctCount: 0,
        accuracyPercent: 0,
      })),
    };
  }

  const scores = completed.map((a) => a.totalScore);
  const percents = completed.map((a) => a.percentage);
  const passedCount = completed.filter((a) => a.passed).length;

  const questionStats: QuestionAccuracyStat[] = exam.questions.map((q) => {
    let attemptsCount = 0;
    let correctCount = 0;
    for (const att of completed) {
      const ans = att.answers[q.id];
      if (ans) {
        attemptsCount += 1;
        if (ans.isCorrect === true) {
          correctCount += 1;
        }
      }
    }
    return {
      questionId: q.id,
      orderIndex: q.orderIndex,
      topic: q.topic,
      type: q.type,
      difficulty: q.difficulty,
      attemptsCount,
      correctCount,
      accuracyPercent:
        attemptsCount > 0 ? Number(((correctCount / attemptsCount) * 100).toFixed(1)) : 0,
    };
  });

  return {
    totalSubmissions: completed.length,
    averageScore: Number((scores.reduce((a, b) => a + b, 0) / completed.length).toFixed(2)),
    averagePercent: Number((percents.reduce((a, b) => a + b, 0) / completed.length).toFixed(1)),
    highestScore: Math.max(...scores),
    lowestScore: Math.min(...scores),
    passRate: Number(((passedCount / completed.length) * 100).toFixed(1)),
    questionStats,
  };
}

export function shuffleArray<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
