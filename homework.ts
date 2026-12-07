import type {
  HomeworkAssignment,
  HomeworkSubmission,
  HomeworkTickQuestion,
  UserRecord,
} from './types';

export function canStudentAccessHomework(
  homework: Pick<HomeworkAssignment, 'classIds'>,
  student: Pick<UserRecord, 'role' | 'classIds'>
): boolean {
  if (student.role !== 'STUDENT') return true;
  if (!homework.classIds || homework.classIds.length === 0) return true;
  return homework.classIds.some((cid) => student.classIds.includes(cid));
}

export function normalizeTickQuestions(raw: unknown): HomeworkTickQuestion[] {
  if (!Array.isArray(raw)) return [];
  const normalized: HomeworkTickQuestion[] = [];
  for (let qi = 0; qi < raw.length; qi += 1) {
    const item = raw[qi];
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const rawPrompt = typeof obj.prompt === 'string' ? obj.prompt.trim() : '';
    const rawOptions = Array.isArray(obj.options) ? obj.options : [];
    const options = rawOptions
      .map((opt, oi) => {
        if (!opt || typeof opt !== 'object') return null;
        const o = opt as Record<string, unknown>;
        const text = typeof o.text === 'string' ? o.text.trim() : '';
        const explicitLabel = typeof o.label === 'string' ? o.label.trim() : '';
        // Allow letter-only answer sheet options (e.g. A..G) even when text is empty,
        // as long as an explicit label is present OR text is non-empty.
        if (!text && !explicitLabel) return null;
        const id =
          typeof o.id === 'string' && o.id.trim()
            ? o.id.trim()
            : `opt_${qi + 1}_${oi + 1}`;
        const label = explicitLabel || String.fromCharCode(65 + (oi % 26));
        return { id, label, text };
      })
      .filter((x): x is { id: string; label: string; text: string } => x !== null);

    if (options.length < 2) continue;
    const hasLetterOnlyOptions = options.every((o) => o.text === '' && o.label.length > 0);
    if (!rawPrompt && !hasLetterOnlyOptions) continue;
    const prompt = rawPrompt || `#${qi + 1}`;

    const validOptionIds = new Set(options.map((o) => o.id));
    const allowMultiple = Boolean(obj.allowMultiple);
    const rawCorrect = Array.isArray(obj.correctOptionIds)
      ? obj.correctOptionIds
          .map(String)
          .filter((id) => validOptionIds.has(id))
      : [];
    const correctOptionIds = allowMultiple ? [...new Set(rawCorrect)] : rawCorrect.slice(0, 1);

    const rawPts = Number(obj.points);
    const points =
      Number.isFinite(rawPts) && rawPts > 0 ? Math.min(1000, Math.round(rawPts * 100) / 100) : 1;

    const id =
      typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : `hwtq_${qi + 1}`;

    normalized.push({
      id,
      prompt,
      options,
      correctOptionIds,
      allowMultiple,
      points,
    });
  }
  return normalized;
}

export function sanitizeTickAnswers(
  raw: unknown,
  tickQuestions: HomeworkTickQuestion[] = []
): Record<string, string[]> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const input = raw as Record<string, unknown>;
  const result: Record<string, string[]> = {};
  for (const q of tickQuestions) {
    const val = input[q.id];
    if (!Array.isArray(val)) continue;
    const validOptIds = new Set(q.options.map((o) => o.id));
    const uniqueSelected = [...new Set(val.map(String).filter((id) => validOptIds.has(id)))];
    const filtered = q.allowMultiple ? uniqueSelected : uniqueSelected.slice(0, 1);
    if (filtered.length > 0) {
      result[q.id] = filtered;
    }
  }
  return result;
}

export function gradeHomeworkTickAnswers(
  tickQuestions: HomeworkTickQuestion[] = [],
  tickAnswers: Record<string, string[]> = {}
): {
  score: number;
  maxTickScore: number;
  tickChecks: Record<string, 'correct' | 'wrong'>;
} {
  let score = 0;
  let maxTickScore = 0;
  const tickChecks: Record<string, 'correct' | 'wrong'> = {};

  for (const q of tickQuestions) {
    const expected = new Set(q.correctOptionIds ?? []);
    if (expected.size === 0) continue;
    maxTickScore += q.points;
    const selected = new Set(tickAnswers[q.id] ?? []);
    const isExactMatch =
      expected.size === selected.size && [...expected].every((id) => selected.has(id));
    tickChecks[q.id] = isExactMatch ? 'correct' : 'wrong';
    if (isExactMatch) {
      score += q.points;
    }
  }

  return {
    score: Math.round(score * 100) / 100,
    maxTickScore: Math.round(maxTickScore * 100) / 100,
    tickChecks,
  };
}

export function hasHomeworkSubmissionPayload(params: {
  answerText: string;
  hasFile: boolean;
  tickAnswers: Record<string, string[]>;
}): boolean {
  if (params.answerText.trim().length > 0) return true;
  if (params.hasFile) return true;
  return Object.values(params.tickAnswers).some((arr) => arr.length > 0);
}

export function sanitizeHomeworkForStudent(
  homework: HomeworkAssignment,
  submission: HomeworkSubmission | null
): Omit<HomeworkAssignment, 'answerKey' | 'tickQuestions'> & {
  answerKey?: string;
  tickQuestions?: Array<Omit<HomeworkTickQuestion, 'correctOptionIds'> & { correctOptionIds?: string[] }>;
  mySubmission: HomeworkSubmission | null;
} {
  const revealKey = Boolean(
    homework.showAnswerKeyAfterGraded && submission && submission.status === 'checked'
  );
  const { answerKey, tickQuestions, ...rest } = homework;
  const sanitizedTickQuestions = (tickQuestions ?? []).map((q) => {
    const { correctOptionIds, ...qRest } = q;
    return revealKey ? { ...qRest, correctOptionIds } : qRest;
  });

  return {
    ...rest,
    ...(sanitizedTickQuestions.length > 0 ? { tickQuestions: sanitizedTickQuestions } : {}),
    ...(revealKey && answerKey ? { answerKey } : {}),
    mySubmission: submission,
  };
}

export function clampHomeworkPoints(points: number, maxPoints: number): number {
  if (!Number.isFinite(points) || points < 0) return 0;
  const boundedMax = Math.max(1, maxPoints);
  return Math.min(boundedMax, Math.round(points * 100) / 100);
}

export function resolveAutoCheckedFields(
  hw: Pick<HomeworkAssignment, 'autoCheckOnSubmit' | 'maxPoints' | 'tickQuestions'>,
  tickEval: { score: number; maxTickScore: number; tickChecks: Record<string, 'correct' | 'wrong'> } | null,
  now: string
): {
  status: 'submitted' | 'checked';
  pointsEarned: number | null;
  checkedById?: string;
  checkedByName?: string;
  checkedAt: string | null;
} {
  if (hw.autoCheckOnSubmit && tickEval && tickEval.maxTickScore > 0 && (hw.tickQuestions?.length ?? 0) > 0) {
    return {
      status: 'checked',
      pointsEarned: clampHomeworkPoints(tickEval.score, hw.maxPoints),
      checkedById: 'SYSTEM_AUTO',
      checkedByName: 'Auto Check (ตรวจอัตโนมัติ)',
      checkedAt: now,
    };
  }
  return {
    status: 'submitted',
    pointsEarned: null,
    checkedAt: null,
  };
}

export function summarizeHomeworkProgress(
  homeworks: HomeworkAssignment[],
  submissions: HomeworkSubmission[],
  studentId: string
): {
  totalAssigned: number;
  submittedCount: number;
  checkedCount: number;
  totalPointsEarned: number;
  totalPointsPossible: number;
} {
  const byHw = new Map<string, HomeworkSubmission>();
  for (const sub of submissions) {
    if (sub.studentId === studentId) {
      byHw.set(sub.homeworkId, sub);
    }
  }

  let submittedCount = 0;
  let checkedCount = 0;
  let totalPointsEarned = 0;
  let totalPointsPossible = 0;

  for (const hw of homeworks) {
    const sub = byHw.get(hw.id);
    if (sub) {
      submittedCount += 1;
      if (sub.status === 'checked' && sub.pointsEarned !== null) {
        checkedCount += 1;
        totalPointsEarned += sub.pointsEarned;
        totalPointsPossible += hw.maxPoints;
      }
    }
  }

  return {
    totalAssigned: homeworks.length,
    submittedCount,
    checkedCount,
    totalPointsEarned: Math.round(totalPointsEarned * 100) / 100,
    totalPointsPossible,
  };
}

export function regradeHomeworkSubmissions(
  hw: HomeworkAssignment,
  submissions: HomeworkSubmission[],
  now: string
): { updatedCount: number; regradedCount: number } {
  let updatedCount = 0;
  let regradedCount = 0;
  const tickQuestions = hw.tickQuestions ?? [];

  for (const sub of submissions) {
    if (sub.homeworkId !== hw.id) continue;
    updatedCount += 1;
    sub.maxPoints = hw.maxPoints;

    if (tickQuestions.length > 0) {
      const cleanedTickAnswers = sanitizeTickAnswers(sub.tickAnswers ?? {}, tickQuestions);
      const tickEval = gradeHomeworkTickAnswers(tickQuestions, cleanedTickAnswers);
      sub.tickAnswers = cleanedTickAnswers;
      sub.tickChecks = tickEval.tickChecks;
      sub.autoTickScore = tickEval.score;

      if (sub.status === 'checked' && sub.checkedById === 'SYSTEM_AUTO') {
        sub.pointsEarned = clampHomeworkPoints(tickEval.score, hw.maxPoints);
        sub.checkedAt = now;
        regradedCount += 1;
      } else if (sub.status === 'submitted' && hw.autoCheckOnSubmit && tickEval.maxTickScore > 0) {
        const auto = resolveAutoCheckedFields(hw, tickEval, now);
        sub.status = auto.status;
        sub.pointsEarned = auto.pointsEarned;
        sub.checkedById = auto.checkedById;
        sub.checkedByName = auto.checkedByName;
        sub.checkedAt = auto.checkedAt;
        if (auto.status === 'checked') {
          regradedCount += 1;
        }
      } else if (sub.pointsEarned !== null) {
        sub.pointsEarned = clampHomeworkPoints(sub.pointsEarned, hw.maxPoints);
      }
    } else {
      delete sub.tickChecks;
      sub.autoTickScore = null;
      if (sub.pointsEarned !== null) {
        sub.pointsEarned = clampHomeworkPoints(sub.pointsEarned, hw.maxPoints);
      }
    }

    sub.updatedAt = now;
  }

  return { updatedCount, regradedCount };
}

