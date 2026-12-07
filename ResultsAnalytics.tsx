import React, { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, Eye, EyeOff, Printer, Sparkles } from 'lucide-react';
import { apiRequest, downloadAuthenticatedFile } from '../lib/api';
import { t } from '../i18n/translations';
import type { Examination, ExaminationAttempt, LanguageCode } from '../types';
import { AuthenticatedImage } from './AuthenticatedImage';
import { HighlightedText } from './HighlightedText';

interface QuestionStat {
  questionId: string;
  orderIndex: number;
  topic: string;
  type: string;
  attemptsCount: number;
  correctCount: number;
  accuracyPercent: number;
}

interface AnalyticsSummary {
  totalSubmissions: number;
  averageScore: number;
  averagePercent: number;
  highestScore: number;
  lowestScore: number;
  passRate: number;
  questionStats: QuestionStat[];
}

interface ResultsAnalyticsProps {
  examId: string;
  lang: LanguageCode;
  onRefreshParent: () => Promise<void>;
}

export const ResultsAnalytics: React.FC<ResultsAnalyticsProps> = ({
  examId,
  lang,
  onRefreshParent,
}) => {
  const isTh = lang === 'th';
  const [exam, setExam] = useState<Examination | null>(null);
  const [attempts, setAttempts] = useState<ExaminationAttempt[]>([]);
  const [analytics, setAnalytics] = useState<AnalyticsSummary | null>(null);
  const [gradingAttempt, setGradingAttempt] = useState<ExaminationAttempt | null>(null);
  const [manualGrades, setManualGrades] = useState<
    Record<string, { manualScore: number; teacherFeedback: string }>
  >({});
  const [aiBusyQ, setAiBusyQ] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const loadResults = async () => {
    setErr(null);
    try {
      const res = await apiRequest<{
        exam: Examination;
        attempts: ExaminationAttempt[];
        analytics: AnalyticsSummary;
      }>(`/api/exams/${examId}/results`);
      setExam(res.exam);
      setAttempts(res.attempts);
      setAnalytics(res.analytics);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to load results');
    }
  };

  useEffect(() => {
    loadResults();
  }, [examId]);

  const handleToggleRelease = async () => {
    if (!exam) return;
    try {
      await apiRequest(`/api/exams/${exam.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ resultsReleased: !exam.resultsReleased }),
      });
      await loadResults();
      await onRefreshParent();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to toggle release');
    }
  };

  const openGradingDrawer = (att: ExaminationAttempt) => {
    setGradingAttempt(att);
    const initial: Record<string, { manualScore: number; teacherFeedback: string }> = {};
    for (const [qId, ans] of Object.entries(att.answers)) {
      if (ans.needsManualGrading || ans.manualScore !== null) {
        initial[qId] = {
          manualScore: ans.manualScore ?? ans.aiSuggestedScore ?? 0,
          teacherFeedback: ans.teacherFeedback ?? '',
        };
      }
    }
    setManualGrades(initial);
  };

  const handleAiSuggestGrade = async (questionId: string) => {
    if (!exam || !gradingAttempt) return;
    setAiBusyQ(questionId);
    setErr(null);
    try {
      const res = await apiRequest<{ suggestedScore: number; reasoning: string }>(
        '/api/ai/suggest-grade',
        {
          method: 'POST',
          body: JSON.stringify({
            examId: exam.id,
            attemptId: gradingAttempt.id,
            questionId,
          }),
        }
      );
      setManualGrades((prev) => ({
        ...prev,
        [questionId]: {
          manualScore: res.suggestedScore,
          teacherFeedback: res.reasoning,
        },
      }));
      await loadResults();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'AI grading suggestion failed');
    } finally {
      setAiBusyQ(null);
    }
  };

  const handleConfirmGrades = async () => {
    if (!gradingAttempt) return;
    try {
      await apiRequest(`/api/attempts/${gradingAttempt.id}/grade`, {
        method: 'PATCH',
        body: JSON.stringify({ grades: manualGrades }),
      });
      setGradingAttempt(null);
      setMsg(isTh ? 'บันทึกคะแนนตรวจอัตนัยเรียบร้อยแล้ว' : 'Written grades confirmed and saved.');
      await loadResults();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to save grades');
    }
  };

  if (!exam || !analytics) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 text-sm text-slate-500">
        {err || t(lang, 'loading')}
      </div>
    );
  }

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <div className="text-xs text-slate-500 font-mono">{exam.code}</div>
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
            {isTh ? 'ผลสอบและการวิเคราะห์:' : 'Results & Analytics:'} {exam.title}
          </h2>
        </div>

        <div className="no-print flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleToggleRelease}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            {exam.resultsReleased ? (
              <>
                <EyeOff className="w-3.5 h-3.5" />
                <span>{isTh ? 'ซ่อนผลสอบจากนักเรียน' : 'Hide Results'}</span>
              </>
            ) : (
              <>
                <Eye className="w-3.5 h-3.5" />
                <span>{isTh ? 'เปิดเผยผลสอบให้นักเรียน' : 'Release Results'}</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() =>
              downloadAuthenticatedFile(
                `/api/exams/${exam.id}/export-csv`,
                `donbosco-${exam.code}-results.csv`
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-[#0F294A] text-white hover:bg-blue-900"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{isTh ? 'ส่งออก CSV' : 'Export CSV'}</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>{isTh ? 'พิมพ์ / PDF' : 'Print / PDF'}</span>
          </button>
        </div>
      </div>

      {msg && (
        <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 text-xs text-emerald-800 dark:text-emerald-200">
          {msg}
        </div>
      )}
      {err && (
        <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 text-xs text-red-700 dark:text-red-300">
          {err}
        </div>
      )}

      {/* KPI Row */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        {[
          { label: isTh ? 'ผู้ส่งข้อสอบ' : 'Submissions', val: analytics.totalSubmissions },
          {
            label: isTh ? 'คะแนนเฉลี่ย' : 'Class Average',
            val: `${analytics.averageScore} (${analytics.averagePercent}%)`,
          },
          { label: isTh ? 'คะแนนสูงสุด' : 'Highest Score', val: analytics.highestScore },
          { label: isTh ? 'คะแนนต่ำสุด' : 'Lowest Score', val: analytics.lowestScore },
          { label: isTh ? 'อัตราการสอบผ่าน' : 'Pass Rate', val: `${analytics.passRate}%` },
        ].map((item) => (
          <div
            key={item.label}
            className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
          >
            <div className="text-xs text-slate-500">{item.label}</div>
            <div className="mt-1 font-display text-lg font-bold tabular-nums">{item.val}</div>
          </div>
        ))}
      </div>

      {/* Question Accuracy Chart */}
      {analytics.questionStats.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-sm font-semibold">
            {isTh ? 'ความแม่นยำรายข้อ (%)' : 'Per-Question Accuracy (%)'}
          </h3>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={analytics.questionStats.map((q) => ({
                  name: `#${q.orderIndex}`,
                  accuracy: q.accuracyPercent,
                }))}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar
                  dataKey="accuracy"
                  name={isTh ? 'อัตราตอบถูก (%)' : 'Accuracy (%)'}
                  fill="#1d4ed8"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Student Submissions Table */}
      <div className="space-y-3">
        <h3 className="text-sm font-semibold">
          {isTh ? 'รายชื่อผู้เข้าสอบและคะแนน' : 'Student Results'}
        </h3>
        {attempts.length === 0 ? (
          <p className="text-sm text-slate-500 py-6 text-center">
            {isTh ? 'ยังไม่มีนักเรียนส่งคำตอบในชุดข้อสอบนี้' : 'No student submissions yet.'}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                  <th className="py-2.5 pr-4 font-medium">{isTh ? 'นักเรียน' : 'Student'}</th>
                  <th className="py-2.5 px-3 font-medium">{isTh ? 'คะแนน' : 'Score'}</th>
                  <th className="py-2.5 px-3 font-medium">{isTh ? 'ผลประเมิน' : 'Result'}</th>
                  <th className="py-2.5 px-3 font-medium">{isTh ? 'เวลาที่ใช้' : 'Duration'}</th>
                  <th className="py-2.5 px-3 font-medium">{isTh ? 'วันที่ส่ง' : 'Submitted'}</th>
                  <th className="no-print py-2.5 pl-3 font-medium text-right">
                    {isTh ? 'ตรวจคำตอบ' : 'Review'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {attempts.map((att) => (
                  <tr key={att.id}>
                    <td className="py-3 pr-4 font-medium">{att.studentName}</td>
                    <td className="py-3 px-3 font-mono tabular-nums">
                      {att.totalScore} / {att.maxScore} ({att.percentage}%)
                    </td>
                    <td className="py-3 px-3 text-xs font-semibold">
                      {!att.autoGradedComplete ? (
                        <span className="text-amber-700 dark:text-amber-400">
                          {isTh ? 'รอตรวจอัตนัย' : 'Needs Grading'}
                        </span>
                      ) : att.passed ? (
                        <span className="text-emerald-700 dark:text-emerald-400">
                          {isTh ? 'ผ่าน' : 'PASS'}
                        </span>
                      ) : (
                        <span className="text-red-600">{isTh ? 'ไม่ผ่าน' : 'FAIL'}</span>
                      )}
                    </td>
                    <td className="py-3 px-3 text-xs tabular-nums">
                      {Math.floor(att.timeTakenSeconds / 60)}m {att.timeTakenSeconds % 60}s
                    </td>
                    <td className="py-3 px-3 text-xs tabular-nums text-slate-500">
                      {att.submittedAt
                        ? new Date(att.submittedAt).toLocaleString(isTh ? 'th-TH' : 'en-US')
                        : isTh
                        ? 'กำลังทำ'
                        : 'In Progress'}
                    </td>
                    <td className="no-print py-3 pl-3 text-right">
                      <button
                        type="button"
                        onClick={() => openGradingDrawer(att)}
                        className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        {isTh ? 'ดู/ให้คะแนนอัตนัย' : 'Inspect / Grade'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Written Answer Grading Modal */}
      {gradingAttempt && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="font-display text-base font-semibold">
                  {isTh ? 'ตรวจคำตอบของ' : 'Grading Submission:'} {gradingAttempt.studentName}
                </h3>
                <div className="text-xs text-slate-500 tabular-nums">
                  {gradingAttempt.totalScore} / {gradingAttempt.maxScore}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setGradingAttempt(null)}
                className="text-xs px-3 py-1.5 rounded border border-slate-300 dark:border-slate-700"
              >
                {t(lang, 'close')}
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-4">
              {exam.questions.map((q, idx) => {
                const ans = gradingAttempt.answers[q.id];
                const isWritten =
                  q.type === 'essay' ||
                  q.type === 'problem_solving' ||
                  q.type === 'critical_thinking';
                const gradeState = manualGrades[q.id];

                return (
                  <div
                    key={q.id}
                    className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold">
                        #{idx + 1} ·{' '}
                        <HighlightedText
                          text={q.questionText}
                          studentHighlights={ans?.highlights ?? []}
                        />
                      </span>
                      <span className="font-mono tabular-nums text-slate-500">
                        {isTh ? 'เต็ม' : 'Max'} {q.points}
                      </span>
                    </div>
                    {q.imageUrl && (
                      <AuthenticatedImage
                        src={q.imageUrl}
                        alt={q.imageCaption || `Question ${idx + 1}`}
                        caption={q.imageCaption}
                        className="max-h-44 w-auto rounded-md border border-slate-200 dark:border-slate-700 object-contain"
                      />
                    )}
                    <div className="text-xs bg-slate-50 dark:bg-slate-950 p-2.5 rounded border border-slate-200 dark:border-slate-800">
                      <span className="text-slate-500">{isTh ? 'คำตอบนักเรียน: ' : 'Answer: '}</span>
                      <span>{ans?.answer || (isTh ? '(ไม่ได้ตอบ)' : '(No answer)')}</span>
                    </div>

                    {isWritten ? (
                      <div className="space-y-2 pt-2">
                        <div className="flex flex-wrap items-center gap-3">
                          <label className="text-xs inline-flex items-center gap-2">
                            <span>{isTh ? 'ให้คะแนน:' : 'Score:'}</span>
                            <input
                              type="number"
                              min={0}
                              max={q.points}
                              step={0.5}
                              value={gradeState?.manualScore ?? 0}
                              onChange={(e) =>
                                setManualGrades((prev) => ({
                                  ...prev,
                                  [q.id]: {
                                    manualScore: Number(e.target.value),
                                    teacherFeedback: prev[q.id]?.teacherFeedback ?? '',
                                  },
                                }))
                              }
                              className="w-20 px-2 py-1 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums"
                            />
                          </label>
                          <button
                            type="button"
                            disabled={aiBusyQ === q.id}
                            onClick={() => handleAiSuggestGrade(q.id)}
                            className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/30"
                          >
                            <Sparkles className="w-3.5 h-3.5" />
                            <span>
                              {aiBusyQ === q.id
                                ? isTh
                                  ? 'AI กำลังประเมิน...'
                                  : 'Evaluating...'
                                : isTh
                                ? 'ขอคำแนะนำคะแนนจาก AI'
                                : 'AI Grading Suggestion'}
                            </span>
                          </button>
                        </div>
                        <input
                          type="text"
                          value={gradeState?.teacherFeedback ?? ''}
                          onChange={(e) =>
                            setManualGrades((prev) => ({
                              ...prev,
                              [q.id]: {
                                manualScore: prev[q.id]?.manualScore ?? 0,
                                teacherFeedback: e.target.value,
                              },
                            }))
                          }
                          placeholder={isTh ? 'ความเห็น/เหตุผลสำหรับนักเรียน' : 'Teacher feedback / reasoning'}
                          className="w-full px-3 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                        />
                      </div>
                    ) : (
                      <div className="text-xs text-slate-500 tabular-nums">
                        {isTh ? 'ตรวจอัตโนมัติ:' : 'Auto-graded:'} {ans?.autoScore ?? 0} / {q.points} ·{' '}
                        {isTh ? 'เฉลย:' : 'Key:'} {q.correctAnswer}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setGradingAttempt(null)}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700"
              >
                {t(lang, 'cancel')}
              </button>
              <button
                type="button"
                onClick={handleConfirmGrades}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-700 hover:bg-blue-800 text-white"
              >
                {isTh ? 'ยืนยันและบันทึกคะแนน' : 'Confirm & Save Grades'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
