import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eraser,
  Flag,
  Highlighter,
  LayoutList,
  Send,
  SquareStack,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { addStudentHighlight } from '../lib/highlights';
import { labelQuestionType } from '../i18n/translations';
import type {
  ExamQuestion,
  Examination,
  ExaminationAttempt,
  HighlightColor,
  LanguageCode,
  StudentHighlightSpan,
} from '../types';
import { AuthenticatedImage } from './AuthenticatedImage';
import { HighlightedText } from './HighlightedText';

interface ExamTakerProps {
  examId: string;
  lang: LanguageCode;
  onFinishExit: () => Promise<void>;
}

interface AnswerDraft {
  answer: string;
  matchingSelections?: Record<string, string>;
  flaggedForReview?: boolean;
  highlights?: StudentHighlightSpan[];
}

const PEN_COLORS: Array<{
  color: HighlightColor;
  labelTh: string;
  labelEn: string;
  dotClass: string;
  activeClass: string;
}> = [
  {
    color: 'yellow',
    labelTh: 'เหลือง',
    labelEn: 'Yellow',
    dotClass: 'bg-amber-300 border-amber-500',
    activeClass: 'border-amber-500 bg-amber-50 text-amber-900 dark:bg-amber-950/50 dark:text-amber-200',
  },
  {
    color: 'blue',
    labelTh: 'ฟ้า',
    labelEn: 'Blue',
    dotClass: 'bg-sky-300 border-sky-500',
    activeClass: 'border-sky-500 bg-sky-50 text-sky-900 dark:bg-sky-950/50 dark:text-sky-200',
  },
  {
    color: 'green',
    labelTh: 'เขียว',
    labelEn: 'Green',
    dotClass: 'bg-emerald-300 border-emerald-500',
    activeClass: 'border-emerald-500 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200',
  },
  {
    color: 'pink',
    labelTh: 'ชมพู',
    labelEn: 'Pink',
    dotClass: 'bg-rose-300 border-rose-500',
    activeClass: 'border-rose-500 bg-rose-50 text-rose-900 dark:bg-rose-950/50 dark:text-rose-200',
  },
];

function getSelectionOffsetsInContainer(
  container: HTMLElement
): { start: number; end: number } | null {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return null;
  const range = sel.getRangeAt(0);
  if (!container.contains(range.startContainer) || !container.contains(range.endContainer)) {
    return null;
  }
  const preRange = document.createRange();
  preRange.selectNodeContents(container);
  preRange.setEnd(range.startContainer, range.startOffset);
  const start = preRange.toString().length;
  const selectedLen = range.toString().length;
  const end = start + selectedLen;
  if (end <= start) return null;
  return { start, end };
}

export const ExamTaker: React.FC<ExamTakerProps> = ({ examId, lang, onFinishExit }) => {
  const isTh = lang === 'th';

  const [exam, setExam] = useState<Examination | null>(null);
  const [attempt, setAttempt] = useState<ExaminationAttempt | null>(null);
  const [answers, setAnswers] = useState<Record<string, AnswerDraft>>({});
  const [currentIndex, setCurrentIndex] = useState(0);
  const [viewMode, setViewMode] = useState<'all_in_one' | 'one_by_one'>('all_in_one');
  const [activePenColor, setActivePenColor] = useState<HighlightColor | null>('yellow');
  const [pendingSelection, setPendingSelection] = useState<{
    questionId: string;
    start: number;
    end: number;
  } | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);
  const [saveNote, setSaveNote] = useState<string>('');
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [submittedResult, setSubmittedResult] = useState<{
    attempt: any;
    exam: Examination;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const answersRef = useRef(answers);
  answersRef.current = answers;
  const attemptRef = useRef(attempt);
  attemptRef.current = attempt;
  const autoSubmittedRef = useRef(false);
  const questionTextRefs = useRef<Record<string, HTMLSpanElement | null>>({});

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    apiRequest<{
      attempt: ExaminationAttempt;
      exam: Examination;
      serverTime: string;
    }>(`/api/exams/${examId}/start`, { method: 'POST' })
      .then((res) => {
        if (cancelled) return;
        setExam(res.exam);
        setAttempt(res.attempt);
        setViewMode(res.exam.formViewMode ?? 'all_in_one');

        const restored: Record<string, AnswerDraft> = {};
        for (const [qId, entry] of Object.entries(res.attempt.answers ?? {})) {
          restored[qId] = {
            answer: entry.answer ?? '',
            matchingSelections: entry.matchingSelections,
            flaggedForReview: entry.flaggedForReview,
            highlights: entry.highlights,
          };
        }
        setAnswers(restored);

        const expMs = new Date(res.attempt.expiresAt).getTime();
        const srvMs = new Date(res.serverTime).getTime();
        setRemainingSeconds(Math.max(0, Math.floor((expMs - srvMs) / 1000)));
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to start examination');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [examId]);

  const submitFinal = async () => {
    const activeAtt = attemptRef.current;
    if (!activeAtt || submitting) return;
    setSubmitting(true);
    setShowConfirmModal(false);
    try {
      const res = await apiRequest<{ attempt: any; exam: Examination }>(
        `/api/attempts/${activeAtt.id}/submit`,
        {
          method: 'POST',
          body: JSON.stringify({ answers: answersRef.current }),
        }
      );
      setSubmittedResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Submission failed');
    } finally {
      setSubmitting(false);
    }
  };

  // Server-anchored countdown timer
  useEffect(() => {
    if (remainingSeconds === null || submittedResult) return;
    if (remainingSeconds <= 0) {
      if (!autoSubmittedRef.current) {
        autoSubmittedRef.current = true;
        submitFinal();
      }
      return;
    }

    const timer = window.setInterval(() => {
      setRemainingSeconds((prev) => {
        if (prev === null) return null;
        if (prev <= 1) return 0;
        return prev - 1;
      });
    }, 1000);

    return () => window.clearInterval(timer);
  }, [remainingSeconds, submittedResult]);

  // Debounced autosave
  useEffect(() => {
    if (!attempt || submittedResult) return;
    const handle = window.setTimeout(async () => {
      if (Object.keys(answers).length === 0) return;
      try {
        await apiRequest(`/api/attempts/${attempt.id}/autosave`, {
          method: 'PATCH',
          body: JSON.stringify({ answers }),
        });
        setSaveNote(isTh ? 'บันทึกคำตอบอัตโนมัติแล้ว' : 'Autosaved');
      } catch {
        // Ignore transient autosave failure
      }
    }, 800);

    return () => window.clearTimeout(handle);
  }, [answers, attempt?.id, submittedResult, isTh]);

  const questions = exam?.questions ?? [];
  const currentQuestion = questions[currentIndex] ?? null;

  const unansweredCount = useMemo(() => {
    return questions.filter((q) => {
      const a = answers[q.id];
      if (!a) return true;
      if (q.type === 'matching') {
        const selectedCount = Object.values(a.matchingSelections ?? {}).filter(Boolean).length;
        return selectedCount === 0;
      }
      return !a.answer || !a.answer.trim();
    }).length;
  }, [questions, answers]);

  const updateAnswer = (qId: string, patch: Partial<AnswerDraft>) => {
    setAnswers((prev) => ({
      ...prev,
      [qId]: {
        answer: prev[qId]?.answer ?? '',
        matchingSelections: prev[qId]?.matchingSelections,
        flaggedForReview: prev[qId]?.flaggedForReview,
        highlights: prev[qId]?.highlights,
        ...patch,
      },
    }));
  };

  const applyHighlightToQuestion = (
    qId: string,
    start: number,
    end: number,
    color: HighlightColor
  ) => {
    setAnswers((prev) => {
      const existing = prev[qId]?.highlights ?? [];
      const nextHighlights = addStudentHighlight(existing, start, end, color);
      return {
        ...prev,
        [qId]: {
          answer: prev[qId]?.answer ?? '',
          matchingSelections: prev[qId]?.matchingSelections,
          flaggedForReview: prev[qId]?.flaggedForReview,
          highlights: nextHighlights,
        },
      };
    });
  };

  const handleQuestionTextMouseUp = (qId: string) => {
    const container = questionTextRefs.current[qId];
    if (!container) return;
    const offsets = getSelectionOffsetsInContainer(container);
    if (!offsets) {
      setPendingSelection(null);
      return;
    }

    if (activePenColor) {
      applyHighlightToQuestion(qId, offsets.start, offsets.end, activePenColor);
      window.getSelection()?.removeAllRanges();
      setPendingSelection(null);
    } else {
      setPendingSelection({ questionId: qId, start: offsets.start, end: offsets.end });
    }
  };

  const handlePenButtonClick = (color: HighlightColor) => {
    if (pendingSelection) {
      applyHighlightToQuestion(
        pendingSelection.questionId,
        pendingSelection.start,
        pendingSelection.end,
        color
      );
      window.getSelection()?.removeAllRanges();
      setPendingSelection(null);
      setActivePenColor(color);
      return;
    }
    setActivePenColor((prev) => (prev === color ? null : color));
  };

  const formatTimer = (sec: number) => {
    const mins = Math.floor(sec / 60);
    const rem = sec % 60;
    return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  };

  const handleNavigatorClick = (idx: number, qId: string) => {
    setCurrentIndex(idx);
    if (viewMode === 'all_in_one') {
      const el = document.getElementById(`exam-q-${qId}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
  };

  if (loading) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center text-sm text-slate-500">
        {isTh ? 'กำลังเตรียมห้องสอบ...' : 'Preparing examination room...'}
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 max-w-lg mx-auto space-y-4">
        <div className="flex items-center gap-2 text-red-600 font-semibold">
          <AlertCircle className="w-5 h-5" />
          <span>{isTh ? 'ไม่สามารถเข้าทำข้อสอบได้' : 'Unable to Start Examination'}</span>
        </div>
        <p className="text-sm text-slate-600 dark:text-slate-300">{error}</p>
        <button
          type="button"
          onClick={onFinishExit}
          className="px-4 py-2 text-sm font-medium bg-[#0F294A] text-white rounded-lg"
        >
          {isTh ? 'กลับหน้าหลัก' : 'Back'}
        </button>
      </div>
    );
  }

  if (submittedResult) {
    const resAtt = submittedResult.attempt;
    return (
      <div className="max-w-3xl mx-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 border-t-4 border-t-[#0F294A] dark:border-t-blue-500 rounded-xl p-8 space-y-6">
        <div className="flex items-center gap-3">
          <CheckCircle2 className="w-8 h-8 text-emerald-600 shrink-0" />
          <div>
            <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
              {isTh ? 'ส่งข้อสอบเรียบร้อยแล้ว' : 'Examination Submitted'}
            </h2>
            <p className="text-sm text-slate-500">{submittedResult.exam.title}</p>
          </div>
        </div>

        {resAtt.resultsHidden ? (
          <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm">
            {isTh
              ? 'คำตอบของคุณถูกบันทึกแล้ว กรุณารอครูผู้สอนประกาศผลคะแนน'
              : 'Your submission has been recorded. Results will be visible once released by your teacher.'}
          </div>
        ) : (
          <div className="grid sm:grid-cols-3 gap-4">
            <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-500">{isTh ? 'คะแนนที่ได้' : 'Score'}</div>
              <div className="font-display text-2xl font-bold tabular-nums mt-1">
                {resAtt.totalScore} / {resAtt.maxScore}
              </div>
            </div>
            <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-500">{isTh ? 'ร้อยละ' : 'Percentage'}</div>
              <div className="font-display text-2xl font-bold tabular-nums mt-1">
                {resAtt.percentage}%
              </div>
            </div>
            <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-500">{isTh ? 'ผลการประเมิน' : 'Outcome'}</div>
              <div className="font-display text-xl font-bold mt-1">
                {!resAtt.autoGradedComplete
                  ? isTh
                    ? 'รอครูตรวจอัตนัย'
                    : 'Pending Essay Grade'
                  : resAtt.passed
                  ? isTh
                    ? 'สอบผ่าน'
                    : 'PASSED'
                  : isTh
                  ? 'ไม่ผ่านเกณฑ์'
                  : 'NOT PASSED'}
              </div>
            </div>
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="button"
            onClick={onFinishExit}
            className="px-5 py-2.5 text-sm font-semibold bg-blue-700 hover:bg-blue-800 text-white rounded-lg"
          >
            {isTh ? 'กลับไปหน้าผลสอบของฉัน' : 'Return to My Results'}
          </button>
        </div>
      </div>
    );
  }

  if (!exam || questions.length === 0) return null;

  const renderQuestionCard = (q: ExamQuestion, idx: number) => {
    const ans = answers[q.id] ?? { answer: '' };
    const studentHighlights = ans.highlights ?? [];
    const matchingRightPool =
      q.type === 'matching'
        ? Array.from(
            new Set(
              q.matchingRightOptions && q.matchingRightOptions.length > 0
                ? q.matchingRightOptions
                : q.matchingPairs?.map((p) => p.right).filter(Boolean) ?? []
            )
          )
        : [];

    return (
      <article
        key={q.id}
        id={`exam-q-${q.id}`}
        onClick={() => setCurrentIndex(idx)}
        className="scroll-mt-24 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-5 shadow-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <span className="font-semibold text-[#0F294A] dark:text-blue-300">
              {isTh ? `ข้อที่ ${idx + 1}` : `Question ${idx + 1}`}
            </span>
            <span>·</span>
            <span>{labelQuestionType(q.type, lang)}</span>
            <span>·</span>
            <span className="tabular-nums font-medium">
              {q.points} {isTh ? 'คะแนน' : 'pts'}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {studentHighlights.length > 0 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  updateAnswer(q.id, { highlights: [] });
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Eraser className="w-3.5 h-3.5" />
                <span>{isTh ? 'ล้างไฮไลต์' : 'Clear Highlights'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                updateAnswer(q.id, {
                  flaggedForReview: !ans.flaggedForReview,
                });
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded-lg border transition-colors ${
                ans.flaggedForReview
                  ? 'border-amber-400 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              }`}
            >
              <Flag className="w-3.5 h-3.5" />
              <span>
                {ans.flaggedForReview
                  ? isTh
                    ? 'ทำเครื่องหมายทบทวนแล้ว'
                    : 'Marked for Review'
                  : isTh
                  ? 'ทำเครื่องหมายทบทวน'
                  : 'Mark for Review'}
              </span>
            </button>
          </div>
        </div>

        {/* Question Prompt with Teacher + Student Highlighting */}
        <div className="space-y-3">
          <div className="text-base sm:text-lg font-medium text-slate-900 dark:text-white leading-relaxed select-text">
            <span className="font-mono font-bold text-[#0F294A] dark:text-blue-400 mr-2 select-none">
              {idx + 1}.
            </span>
            <span
              ref={(el) => {
                questionTextRefs.current[q.id] = el;
              }}
              data-question-text={q.id}
              onMouseUp={() => handleQuestionTextMouseUp(q.id)}
              className={activePenColor ? 'cursor-text' : ''}
            >
              <HighlightedText text={q.questionText} studentHighlights={studentHighlights} />
            </span>
          </div>

          {q.imageUrl && (
            <div className="pt-1">
              <AuthenticatedImage
                src={q.imageUrl}
                alt={q.imageCaption || `${isTh ? 'ภาพประกอบข้อที่' : 'Question image'} ${idx + 1}`}
                caption={q.imageCaption}
              />
            </div>
          )}
        </div>

        {/* Question Type Inputs */}
        {q.type === 'multiple_choice' && (
          <div className="space-y-2.5">
            {q.options.map((opt) => {
              const selected = ans.answer === opt.id;
              return (
                <div
                  key={opt.id}
                  className={`p-3.5 rounded-lg border transition-colors ${
                    selected
                      ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/30'
                      : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                  }`}
                >
                  <label className="flex items-start gap-3 cursor-pointer">
                    <input
                      type="radio"
                      name={`q_${q.id}`}
                      checked={selected}
                      onChange={() => updateAnswer(q.id, { answer: opt.id })}
                      className="mt-1"
                    />
                    <span className="font-mono text-sm font-semibold">{opt.label}.</span>
                    <span className="text-sm flex-1">{opt.text}</span>
                  </label>
                  {opt.imageUrl && (
                    <div className="pl-7 mt-2.5">
                      <AuthenticatedImage
                        src={opt.imageUrl}
                        alt={`${opt.label} ${opt.text}`}
                        className="max-h-44 w-auto rounded-md border border-slate-200 dark:border-slate-700 object-contain"
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {q.type === 'true_false' && (
          <div className="grid grid-cols-2 gap-3">
            {[
              { val: 'true', label: isTh ? 'ถูก (True)' : 'True' },
              { val: 'false', label: isTh ? 'ผิด (False)' : 'False' },
            ].map((choice) => {
              const selected = ans.answer === choice.val;
              return (
                <button
                  key={choice.val}
                  type="button"
                  onClick={() => updateAnswer(q.id, { answer: choice.val })}
                  className={`p-4 rounded-lg border text-sm font-semibold transition-colors ${
                    selected
                      ? 'border-blue-600 bg-blue-50 text-blue-800 dark:bg-blue-950/40 dark:text-blue-200'
                      : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                  }`}
                >
                  {choice.label}
                </button>
              );
            })}
          </div>
        )}

        {(q.type === 'short_answer' || q.type === 'fill_blank') && (
          <div>
            <label htmlFor={`short-ans-${q.id}`} className="block text-xs font-medium mb-1.5">
              {isTh ? 'พิมพ์คำตอบของคุณ' : 'Your Answer'}
            </label>
            <input
              id={`short-ans-${q.id}`}
              type="text"
              value={ans.answer}
              onChange={(e) => updateAnswer(q.id, { answer: e.target.value })}
              placeholder={isTh ? 'กรอกคำตอบ...' : 'Type your answer...'}
              className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
        )}

        {q.type === 'matching' && q.matchingPairs && (
          <div className="space-y-3">
            <div className="text-xs text-slate-500">
              {isTh ? 'เลือกจับคู่คำตอบที่สอดคล้องกัน' : 'Select the matching answer for each item'}
            </div>
            {q.matchingPairs.map((pair, pIdx) => (
              <div
                key={pIdx}
                className="grid sm:grid-cols-2 gap-3 items-center p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
              >
                <div className="text-sm font-medium">{pair.left}</div>
                {matchingRightPool.length > 0 ? (
                  <select
                    aria-label={`Match for ${pair.left}`}
                    value={ans.matchingSelections?.[pair.left] ?? ''}
                    onChange={(e) =>
                      updateAnswer(q.id, {
                        matchingSelections: {
                          ...(ans.matchingSelections ?? {}),
                          [pair.left]: e.target.value,
                        },
                      })
                    }
                    className="px-3 py-1.5 text-sm rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  >
                    <option value="">
                      {isTh ? '-- เลือกคำตอบ --' : '-- Select match --'}
                    </option>
                    {matchingRightPool.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    value={ans.matchingSelections?.[pair.left] ?? ''}
                    onChange={(e) =>
                      updateAnswer(q.id, {
                        matchingSelections: {
                          ...(ans.matchingSelections ?? {}),
                          [pair.left]: e.target.value,
                        },
                      })
                    }
                    placeholder={isTh ? 'พิมพ์คำตอบคู่กัน...' : 'Enter match...'}
                    className="px-3 py-1.5 text-sm rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                )}
              </div>
            ))}
          </div>
        )}

        {(q.type === 'essay' ||
          q.type === 'problem_solving' ||
          q.type === 'critical_thinking') && (
          <div>
            <label htmlFor={`essay-ans-${q.id}`} className="block text-xs font-medium mb-1.5">
              {isTh ? 'พิมพ์คำตอบและคำอธิบายอย่างละเอียด' : 'Detailed Written Response'}
            </label>
            <textarea
              id={`essay-ans-${q.id}`}
              rows={5}
              value={ans.answer}
              onChange={(e) => updateAnswer(q.id, { answer: e.target.value })}
              placeholder={isTh ? 'เขียนคำตอบของคุณที่นี่...' : 'Write your response here...'}
              className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
        )}

        {viewMode === 'one_by_one' && (
          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <button
              type="button"
              disabled={currentIndex === 0}
              onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 disabled:opacity-40"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>{isTh ? 'ข้อก่อนหน้า' : 'Previous'}</span>
            </button>

            {currentIndex < questions.length - 1 ? (
              <button
                type="button"
                onClick={() => setCurrentIndex((i) => Math.min(questions.length - 1, i + 1))}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-lg bg-[#0F294A] text-white hover:bg-blue-900"
              >
                <span>{isTh ? 'ข้อถัดไป' : 'Next'}</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setShowConfirmModal(true)}
                className="inline-flex items-center gap-1.5 px-5 py-2 text-sm font-semibold rounded-lg bg-blue-700 hover:bg-blue-800 text-white"
              >
                <Send className="w-4 h-4" />
                <span>{isTh ? 'ส่งข้อสอบ' : 'Submit Exam'}</span>
              </button>
            )}
          </div>
        )}
      </article>
    );
  };

  return (
    <div className="space-y-5">
      {/* Google Forms-Style Exam Header Banner */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 border-t-4 border-t-[#0F294A] dark:border-t-blue-500 rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs text-slate-500 tabular-nums">
              {exam.code} · {questions.length} {isTh ? 'ข้อ' : 'Questions'} · {exam.totalScore}{' '}
              {isTh ? 'คะแนน' : 'pts'}
            </div>
            <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
              {exam.title}
            </h2>
            {exam.instructions && (
              <p className="text-sm text-slate-600 dark:text-slate-300">{exam.instructions}</p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {saveNote && (
              <span className="text-xs text-slate-500 hidden sm:inline">{saveNote}</span>
            )}
            <div
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border font-mono text-sm font-bold tabular-nums ${
                (remainingSeconds ?? 999) < 120
                  ? 'border-red-300 bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300'
                  : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950'
              }`}
            >
              <Clock className="w-4 h-4" />
              <span>{remainingSeconds !== null ? formatTimer(remainingSeconds) : '--:--'}</span>
            </div>
          </div>
        </div>

        {/* Highlighter Bar + View Mode Switcher */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 mr-1">
              <Highlighter className="w-3.5 h-3.5 text-amber-500" />
              <span>{isTh ? 'ปากกาไฮไลต์โจทย์:' : 'Highlighter:'}</span>
            </span>
            {PEN_COLORS.map((pen) => {
              const active = activePenColor === pen.color;
              return (
                <button
                  key={pen.color}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => handlePenButtonClick(pen.color)}
                  aria-pressed={active}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-lg border transition-colors ${
                    active
                      ? pen.activeClass
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <span className={`w-2.5 h-2.5 rounded-full border ${pen.dotClass}`} />
                  <span>{isTh ? pen.labelTh : pen.labelEn}</span>
                </button>
              );
            })}
            <span className="text-[11px] text-slate-400 hidden md:inline">
              {activePenColor
                ? isTh
                  ? '(ลากคลุมข้อความในโจทย์เพื่อไฮไลต์)'
                  : '(Drag over question text to highlight)'
                : isTh
                ? '(ปิดปากกาชั่วคราว)'
                : '(Highlighter paused)'}
            </span>
          </div>

          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 bg-slate-50 dark:bg-slate-950">
            <button
              type="button"
              onClick={() => setViewMode('all_in_one')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded-md transition-colors ${
                viewMode === 'all_in_one'
                  ? 'bg-[#0F294A] text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
              }`}
            >
              <LayoutList className="w-3.5 h-3.5" />
              <span>{isTh ? 'แบบฟอร์ม (ทุกข้อ)' : 'Form View'}</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('one_by_one')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded-md transition-colors ${
                viewMode === 'one_by_one'
                  ? 'bg-[#0F294A] text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
              }`}
            >
              <SquareStack className="w-3.5 h-3.5" />
              <span>{isTh ? 'ทีละข้อ' : 'One by One'}</span>
            </button>
          </div>
        </div>
      </div>

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Main Questions Area */}
        <div className="lg:col-span-8 space-y-4">
          {viewMode === 'all_in_one' ? (
            <>
              {questions.map((q, idx) => renderQuestionCard(q, idx))}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
                <div className="text-sm text-slate-600 dark:text-slate-300 tabular-nums">
                  {isTh
                    ? `ตอบแล้ว ${questions.length - unansweredCount} จาก ${questions.length} ข้อ`
                    : `Answered ${questions.length - unansweredCount} of ${questions.length} questions`}
                </div>
                <button
                  type="button"
                  onClick={() => setShowConfirmModal(true)}
                  className="inline-flex items-center gap-2 px-6 py-2.5 text-sm font-semibold rounded-lg bg-blue-700 hover:bg-blue-800 text-white"
                >
                  <Send className="w-4 h-4" />
                  <span>{isTh ? 'ส่งข้อสอบทั้งหมด' : 'Submit Examination'}</span>
                </button>
              </div>
            </>
          ) : (
            currentQuestion && renderQuestionCard(currentQuestion, currentIndex)
          )}
        </div>

        {/* Sticky Question Navigator Panel */}
        <aside className="lg:col-span-4 lg:sticky lg:top-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 h-fit">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-semibold">
              {isTh ? 'แผนผังข้อสอบ' : 'Question Navigator'}
            </h3>
            <span className="text-xs text-slate-500 tabular-nums">
              {questions.length - unansweredCount}/{questions.length}
            </span>
          </div>

          <div className="grid grid-cols-5 gap-2">
            {questions.map((q, idx) => {
              const draft = answers[q.id];
              const isAnswered =
                draft &&
                (q.type === 'matching'
                  ? Object.values(draft.matchingSelections ?? {}).some(Boolean)
                  : Boolean(draft.answer?.trim()));
              const isFlagged = Boolean(draft?.flaggedForReview);
              const isCurrent = idx === currentIndex;

              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => handleNavigatorClick(idx, q.id)}
                  aria-label={`Question ${idx + 1}${isFlagged ? ' (flagged)' : ''}`}
                  className={`relative py-2 rounded-lg text-xs font-mono font-semibold border transition-colors tabular-nums ${
                    isCurrent
                      ? `border-blue-700 bg-blue-700 text-white ${isFlagged ? 'ring-2 ring-amber-400 ring-offset-1 dark:ring-offset-slate-900' : ''}`
                      : isFlagged
                      ? 'border-amber-400 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                      : isAnswered
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {idx + 1}
                  {isFlagged && (
                    <span
                      aria-hidden="true"
                      className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-amber-400 border border-white dark:border-slate-900"
                    />
                  )}
                </button>
              );
            })}
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2 text-xs text-slate-500">
            <div>
              · {isTh ? `ยังไม่ได้ตอบ: ${unansweredCount} ข้อ` : `Unanswered: ${unansweredCount}`}
            </div>
            <button
              type="button"
              onClick={() => setShowConfirmModal(true)}
              className="w-full py-2.5 px-4 text-sm font-semibold rounded-lg bg-blue-700 hover:bg-blue-800 text-white"
            >
              {isTh ? 'ส่งข้อสอบทั้งหมด' : 'Submit Examination'}
            </button>
          </div>
        </aside>
      </div>

      {/* Submission Confirmation Modal */}
      {showConfirmModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-md w-full p-6 space-y-4">
            <h3 className="font-display text-base font-semibold">
              {isTh ? 'ยืนยันการส่งข้อสอบ' : 'Confirm Examination Submission'}
            </h3>
            {unansweredCount > 0 ? (
              <p className="text-sm text-amber-700 dark:text-amber-300">
                {isTh
                  ? `คำเตือน: คุณยังมีข้อสอบที่ยังไม่ได้ตอบอีก ${unansweredCount} ข้อ ต้องการส่งคำตอบเลยหรือไม่?`
                  : `Warning: You still have ${unansweredCount} unanswered question(s). Submit anyway?`}
              </p>
            ) : (
              <p className="text-sm text-slate-600 dark:text-slate-300">
                {isTh
                  ? 'คุณได้ตอบคำถามครบทุกข้อแล้ว ยืนยันการส่งคำตอบเพื่อตรวจคะแนนหรือไม่?'
                  : 'All questions answered. Confirm submission now?'}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowConfirmModal(false)}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700"
              >
                {isTh ? 'กลับไปทำต่อ' : 'Keep Working'}
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={submitFinal}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-700 hover:bg-blue-800 text-white"
              >
                {submitting
                  ? isTh
                    ? 'กำลังส่ง...'
                    : 'Submitting...'
                  : isTh
                  ? 'ยืนยันส่งข้อสอบ'
                  : 'Confirm Submit'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
