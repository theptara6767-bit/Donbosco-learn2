import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookCheck,
  CalendarClock,
  Check,
  CheckCircle2,
  CheckSquare,
  ClipboardCheck,
  Download,
  FileText,
  Highlighter,
  Lock,
  Paperclip,
  Pencil,
  Plus,
  Save,
  Search,
  Send,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import { apiRequest, downloadAuthenticatedFile } from '../lib/api';
import { applyHighlightMarkup, stripHighlightMarkup } from '../lib/highlights';
import { t } from '../i18n/translations';
import type {
  HighlightColor,
  HomeworkAssignment,
  HomeworkSubmission,
  HomeworkTickQuestion,
  LanguageCode,
  SchoolClass,
  Subject,
  UserRole,
} from '../types';
import { AuthenticatedImage } from './AuthenticatedImage';
import { HighlightedText } from './HighlightedText';
import { HomeworkTickBuilder } from './HomeworkTickBuilder';

interface HomeworkCenterProps {
  role: UserRole;
  lang: LanguageCode;
  subjects: Subject[];
  classes: SchoolClass[];
  onRefresh?: () => Promise<void>;
}

interface HomeworkSummary {
  totalAssigned: number;
  submittedCount: number;
  checkedCount: number;
  totalPointsEarned: number;
  totalPointsPossible: number;
}

export const HomeworkCenter: React.FC<HomeworkCenterProps> = ({
  role,
  lang,
  subjects,
  classes,
  onRefresh,
}) => {
  const isTh = lang === 'th';
  const canManage = role === 'ADMIN' || role === 'TEACHER';

  const [homeworks, setHomeworks] = useState<HomeworkAssignment[]>([]);
  const [summary, setSummary] = useState<HomeworkSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [filterSubject, setFilterSubject] = useState('ALL');
  const [filterStatus, setFilterStatus] = useState<'ALL' | 'pending' | 'submitted' | 'checked'>('ALL');

  // Admin / Teacher Create & Edit Homework form
  const [editingHw, setEditingHw] = useState<HomeworkAssignment | null>(null);
  const [title, setTitle] = useState('');
  const [subjectId, setSubjectId] = useState(subjects[0]?.id ?? '');
  const [selectedClassIds, setSelectedClassIds] = useState<string[]>([]);
  const [maxPoints, setMaxPoints] = useState(10);
  const [dueDate, setDueDate] = useState('');
  const [instructions, setInstructions] = useState('');
  const [answerKey, setAnswerKey] = useState('');
  const [showAnswerKeyAfterGraded, setShowAnswerKeyAfterGraded] = useState(true);
  const [autoCheckOnSubmit, setAutoCheckOnSubmit] = useState(false);
  const [tickQuestions, setTickQuestions] = useState<HomeworkTickQuestion[]>([]);
  const [assignFile, setAssignFile] = useState<File | null>(null);
  const [removeExistingAttachment, setRemoveExistingAttachment] = useState(false);
  const [creating, setCreating] = useState(false);

  const formRef = useRef<HTMLFormElement | null>(null);
  const instructionsRef = useRef<HTMLTextAreaElement | null>(null);
  const assignFileInputRef = useRef<HTMLInputElement | null>(null);
  const checkingPanelRef = useRef<HTMLElement | null>(null);

  // Admin / Teacher Checking Submissions drawer
  const [checkingHw, setCheckingHw] = useState<HomeworkAssignment | null>(null);
  const [submissions, setSubmissions] = useState<HomeworkSubmission[]>([]);
  const [loadingSubs, setLoadingSubs] = useState(false);
  const [gradeDrafts, setGradeDrafts] = useState<
    Record<
      string,
      { pointsEarned: string; feedback: string; tickChecks: Record<string, 'correct' | 'wrong'> }
    >
  >({});
  const [savingSubId, setSavingSubId] = useState<string | null>(null);

  // Student Submission drafts per homeworkId
  const [studentDrafts, setStudentDrafts] = useState<
    Record<string, { answerText: string; tickAnswers: Record<string, string[]>; file: File | null }>
  >({});
  const [submittingHwId, setSubmittingHwId] = useState<string | null>(null);

  useEffect(() => {
    if (!subjectId && subjects[0]) {
      setSubjectId(subjects[0].id);
    }
  }, [subjects, subjectId]);

  const loadHomeworks = async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{
        homeworks: HomeworkAssignment[];
        summary?: HomeworkSummary;
      }>('/api/homework');
      setHomeworks(res.homeworks);
      setSummary(res.summary ?? null);

      // Initialize student drafts for existing submissions
      if (!canManage) {
        setStudentDrafts((prev) => {
          const next = { ...prev };
          for (const hw of res.homeworks) {
            if (!next[hw.id]) {
              next[hw.id] = {
                answerText: hw.mySubmission?.answerText ?? '',
                tickAnswers: hw.mySubmission?.tickAnswers ?? {},
                file: null,
              };
            }
          }
          return next;
        });
      }
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to load homework.',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadHomeworks();
  }, [role]);

  const getSubjectLabel = (id: string) => {
    const s = subjects.find((item) => item.id === id);
    return s ? (isTh ? `${s.code} · ${s.nameTh}` : `${s.code} · ${s.nameEn}`) : id;
  };

  const handleHighlightInstructions = (color: HighlightColor) => {
    const ta = instructionsRef.current;
    if (!ta) return;
    const start = ta.selectionStart ?? 0;
    const end = ta.selectionEnd ?? 0;
    const { nextText, wrapped } = applyHighlightMarkup(instructions, start, end, color);
    if (!wrapped) {
      setFeedback({
        type: 'err',
        text: isTh
          ? 'กรุณาลากคลุมข้อความในช่องคำสั่งการบ้านก่อนกดสีไฮไลต์'
          : 'Select text in the instructions box before clicking a highlight color.',
      });
      return;
    }
    setInstructions(nextText);
  };

  const toDatetimeLocalValue = (val: string | null | undefined): string => {
    if (!val) return '';
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(val)) return val;
    const d = new Date(val);
    if (Number.isNaN(d.getTime())) return '';
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
      d.getHours()
    )}:${pad(d.getMinutes())}`;
  };

  const resetHomeworkForm = () => {
    setEditingHw(null);
    setTitle('');
    setSubjectId(subjects[0]?.id ?? '');
    setSelectedClassIds([]);
    setMaxPoints(10);
    setDueDate('');
    setInstructions('');
    setAnswerKey('');
    setShowAnswerKeyAfterGraded(true);
    setAutoCheckOnSubmit(false);
    setTickQuestions([]);
    setAssignFile(null);
    setRemoveExistingAttachment(false);
    if (assignFileInputRef.current) assignFileInputRef.current.value = '';
  };

  const startEditingHomework = (hw: HomeworkAssignment) => {
    setEditingHw(hw);
    setTitle(hw.title);
    setSubjectId(hw.subjectId);
    setSelectedClassIds(hw.classIds ? [...hw.classIds] : []);
    setMaxPoints(hw.maxPoints);
    setDueDate(toDatetimeLocalValue(hw.dueDate));
    setInstructions(hw.instructions ?? '');
    setAnswerKey(hw.answerKey ?? '');
    setShowAnswerKeyAfterGraded(Boolean(hw.showAnswerKeyAfterGraded));
    setAutoCheckOnSubmit(Boolean(hw.autoCheckOnSubmit));
    setTickQuestions(
      (hw.tickQuestions ?? []).map((q) => ({
        ...q,
        options: q.options.map((o) => ({ ...o })),
        correctOptionIds: [...(q.correctOptionIds ?? [])],
      }))
    );
    setAssignFile(null);
    setRemoveExistingAttachment(false);
    if (assignFileInputRef.current) assignFileInputRef.current.value = '';
    setFeedback(null);
    window.requestAnimationFrame(() => {
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  const handleSaveHomework = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !subjectId) return;
    setCreating(true);
    setFeedback(null);
    try {
      const validTickQuestions = tickQuestions.filter((q) => {
        const nonEmptyTextOpts = q.options.filter((o) => o.text.trim().length > 0).length;
        const letterOnly =
          q.options.length >= 2 &&
          q.options.every((o) => !o.text.trim() && o.label.trim().length > 0);
        if (letterOnly) return true;
        return q.prompt.trim().length > 0 && nonEmptyTextOpts >= 2;
      });
      if (tickQuestions.length > 0 && validTickQuestions.length !== tickQuestions.length) {
        setCreating(false);
        setFeedback({
          type: 'err',
          text: isTh
            ? 'กรุณากรอกโจทย์และตัวเลือกอย่างน้อย 2 ข้อในข้อคำถามแบบข้อความ หรือกดลบข้อที่ยังว่าง'
            : 'Please fill in the prompt and at least 2 options for every text tick question.',
        });
        return;
      }

      const fd = new FormData();
      fd.append('title', title.trim());
      fd.append('instructions', instructions.trim());
      fd.append('subjectId', subjectId);
      fd.append('classIds', JSON.stringify(selectedClassIds));
      fd.append('maxPoints', String(maxPoints));
      fd.append('answerKey', answerKey.trim());
      fd.append('showAnswerKeyAfterGraded', String(showAnswerKeyAfterGraded));
      fd.append('autoCheckOnSubmit', String(autoCheckOnSubmit));
      if (assignFile) fd.append('file', assignFile);

      if (editingHw) {
        const targetId = editingHw.id;
        fd.append('dueDate', dueDate);
        fd.append('tickQuestions', JSON.stringify(validTickQuestions));
        fd.append('removeAttachment', String(removeExistingAttachment));

        const res = await apiRequest<{ homework: HomeworkAssignment; regradedCount?: number }>(
          `/api/homework/${targetId}`,
          { method: 'PATCH', body: fd }
        );
        const savedTitle = res.homework.title;
        const regradedCount = res.regradedCount ?? 0;

        resetHomeworkForm();
        await loadHomeworks();
        if (checkingHw?.id === targetId) {
          await openCheckingPanel(res.homework);
        }
        if (onRefresh) await onRefresh();
        setFeedback({
          type: 'ok',
          text:
            regradedCount > 0
              ? isTh
                ? `แก้ไขการบ้าน "${savedTitle}" และคำนวณคะแนนใหม่ ${regradedCount} รายการเรียบร้อยแล้ว`
                : `Updated "${savedTitle}" and recalculated ${regradedCount} auto-checked submission(s).`
              : isTh
              ? `บันทึกการแก้ไขการบ้าน "${savedTitle}" เรียบร้อยแล้ว`
              : `Updated homework "${savedTitle}" successfully.`,
        });
      } else {
        if (dueDate) fd.append('dueDate', dueDate);
        if (validTickQuestions.length > 0) {
          fd.append('tickQuestions', JSON.stringify(validTickQuestions));
        }
        fd.append('status', 'open');

        await apiRequest('/api/homework', { method: 'POST', body: fd });
        resetHomeworkForm();
        await loadHomeworks();
        if (onRefresh) await onRefresh();
        setFeedback({
          type: 'ok',
          text: isTh
            ? 'สร้างการบ้านและบันทึกแนวคำตอบเรียบร้อยแล้ว'
            : 'Homework assignment and answer key saved.',
        });
      }
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to save homework',
      });
    } finally {
      setCreating(false);
    }
  };

  const handleToggleStatus = async (hw: HomeworkAssignment) => {
    const nextStatus = hw.status === 'open' ? 'closed' : 'open';
    try {
      await apiRequest(`/api/homework/${hw.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      await loadHomeworks();
      setFeedback({
        type: 'ok',
        text:
          nextStatus === 'open'
            ? isTh
              ? `เปิดรับส่งงาน "${hw.title}" แล้ว`
              : `Opened "${hw.title}"`
            : isTh
            ? `ปิดรับส่งงาน "${hw.title}" แล้ว`
            : `Closed "${hw.title}"`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Update failed',
      });
    }
  };

  const handleDeleteHomework = async (hw: HomeworkAssignment) => {
    try {
      await apiRequest(`/api/homework/${hw.id}`, { method: 'DELETE' });
      if (checkingHw?.id === hw.id) {
        setCheckingHw(null);
        setSubmissions([]);
      }
      if (editingHw?.id === hw.id) {
        resetHomeworkForm();
      }
      await loadHomeworks();
      setFeedback({
        type: 'ok',
        text: isTh ? `ลบการบ้าน "${hw.title}" แล้ว` : `Deleted "${hw.title}"`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Delete failed',
      });
    }
  };

  const openCheckingPanel = async (hw: HomeworkAssignment) => {
    setCheckingHw(hw);
    setLoadingSubs(true);
    window.requestAnimationFrame(() => {
      checkingPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    try {
      const res = await apiRequest<{
        homework: HomeworkAssignment;
        submissions: HomeworkSubmission[];
      }>(`/api/homework/${hw.id}/submissions`);
      setCheckingHw(res.homework);
      setSubmissions(res.submissions);
      const drafts: Record<
        string,
        { pointsEarned: string; feedback: string; tickChecks: Record<string, 'correct' | 'wrong'> }
      > = {};
      for (const s of res.submissions) {
        const defaultPoints =
          s.pointsEarned !== null
            ? s.pointsEarned
            : s.autoTickScore !== undefined && s.autoTickScore !== null
            ? s.autoTickScore
            : res.homework.maxPoints;
        drafts[s.id] = {
          pointsEarned: String(defaultPoints),
          feedback: s.feedback ?? '',
          tickChecks: s.tickChecks ?? {},
        };
      }
      setGradeDrafts(drafts);
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to load submissions',
      });
    } finally {
      setLoadingSubs(false);
    }
  };

  const toggleTeacherTickCheck = (
    sub: HomeworkSubmission,
    questionId: string,
    mark: 'correct' | 'wrong'
  ) => {
    if (!checkingHw) return;
    setGradeDrafts((prev) => {
      const current = prev[sub.id] ?? {
        pointsEarned: String(sub.pointsEarned ?? sub.autoTickScore ?? checkingHw.maxPoints),
        feedback: sub.feedback ?? '',
        tickChecks: sub.tickChecks ?? {},
      };
      const nextChecks: Record<string, 'correct' | 'wrong'> = {
        ...current.tickChecks,
        [questionId]: mark,
      };
      const tickTotal = (checkingHw.tickQuestions ?? []).reduce(
        (sum, q) => sum + (nextChecks[q.id] === 'correct' ? q.points : 0),
        0
      );
      return {
        ...prev,
        [sub.id]: {
          ...current,
          tickChecks: nextChecks,
          pointsEarned: String(Math.min(checkingHw.maxPoints, Math.round(tickTotal * 100) / 100)),
        },
      };
    });
  };

  const handleCheckSubmission = async (sub: HomeworkSubmission) => {
    if (!checkingHw) return;
    const draft = gradeDrafts[sub.id];
    const pts = Number(draft?.pointsEarned ?? 0);
    setSavingSubId(sub.id);
    setFeedback(null);
    try {
      const res = await apiRequest<{ submission: HomeworkSubmission }>(
        `/api/homework/submissions/${sub.id}/check`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            pointsEarned: pts,
            feedback: draft?.feedback ?? '',
            tickChecks: draft?.tickChecks,
          }),
        }
      );
      setSubmissions((prev) =>
        prev.map((item) => (item.id === sub.id ? res.submission : item))
      );
      await loadHomeworks();
      setFeedback({
        type: 'ok',
        text: isTh
          ? `ตรวจให้คะแนน ${sub.studentName} (${res.submission.pointsEarned}/${checkingHw.maxPoints} คะแนน) แล้ว`
          : `Checked ${sub.studentName}: ${res.submission.pointsEarned}/${checkingHw.maxPoints} pts`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to save check point',
      });
    } finally {
      setSavingSubId(null);
    }
  };

  const toggleStudentTickOption = (
    hw: HomeworkAssignment,
    questionId: string,
    optionId: string,
    allowMultiple: boolean
  ) => {
    setStudentDrafts((prev) => {
      const current = prev[hw.id] ?? {
        answerText: hw.mySubmission?.answerText ?? '',
        tickAnswers: hw.mySubmission?.tickAnswers ?? {},
        file: null,
      };
      const prevSelected = current.tickAnswers[questionId] ?? [];
      let nextSelected: string[];
      if (allowMultiple) {
        nextSelected = prevSelected.includes(optionId)
          ? prevSelected.filter((id) => id !== optionId)
          : [...prevSelected, optionId];
      } else {
        nextSelected = [optionId];
      }
      return {
        ...prev,
        [hw.id]: {
          ...current,
          tickAnswers: {
            ...current.tickAnswers,
            [questionId]: nextSelected,
          },
        },
      };
    });
  };

  const handleStudentSubmit = async (hw: HomeworkAssignment) => {
    const draft = studentDrafts[hw.id] ?? {
      answerText: '',
      tickAnswers: {},
      file: null,
    };
    const hasTicks = Object.values(draft.tickAnswers ?? {}).some((arr) => arr.length > 0);
    if (!draft.answerText.trim() && !draft.file && !hasTicks) {
      setFeedback({
        type: 'err',
        text: isTh
          ? 'กรุณาติ๊กคำตอบ พิมพ์คำตอบ หรือแนบไฟล์งานก่อนกดส่งการบ้าน'
          : 'Please tick an answer, enter text, or attach a file before submitting.',
      });
      return;
    }

    setSubmittingHwId(hw.id);
    setFeedback(null);
    try {
      const fd = new FormData();
      fd.append('answerText', draft.answerText);
      if (hw.tickQuestions && hw.tickQuestions.length > 0) {
        fd.append('tickAnswers', JSON.stringify(draft.tickAnswers ?? {}));
      }
      if (draft.file) fd.append('file', draft.file);

      const res = await apiRequest<{ submission: HomeworkSubmission }>(
        `/api/homework/${hw.id}/submit`,
        {
          method: 'POST',
          body: fd,
        }
      );

      setStudentDrafts((prev) => ({
        ...prev,
        [hw.id]: {
          answerText: draft.answerText,
          tickAnswers: draft.tickAnswers ?? {},
          file: null,
        },
      }));
      await loadHomeworks();
      setFeedback({
        type: 'ok',
        text:
          res.submission?.status === 'checked'
            ? isTh
              ? `ส่งการบ้าน "${hw.title}" และตรวจคะแนนแล้ว! ได้ ${res.submission.pointsEarned}/${hw.maxPoints} คะแนน`
              : `Submitted "${hw.title}" & Checked Score: ${res.submission.pointsEarned}/${hw.maxPoints} pts!`
            : isTh
            ? `ส่งการบ้าน "${hw.title}" เรียบร้อยแล้ว`
            : `Submitted "${hw.title}" successfully.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Submission failed',
      });
    } finally {
      setSubmittingHwId(null);
    }
  };

  const filteredHomeworks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return homeworks.filter((hw) => {
      if (filterSubject !== 'ALL' && hw.subjectId !== filterSubject) return false;
      if (!canManage && filterStatus !== 'ALL') {
        const st = hw.mySubmission?.status ?? 'pending';
        if (filterStatus !== st) return false;
      }
      if (!q) return true;
      return (
        hw.title.toLowerCase().includes(q) ||
        hw.instructions.toLowerCase().includes(q) ||
        getSubjectLabel(hw.subjectId).toLowerCase().includes(q)
      );
    });
  }, [homeworks, searchQuery, filterSubject, filterStatus, canManage]);

  const adminTotals = useMemo(() => {
    return homeworks.reduce(
      (acc, hw) => {
        acc.totalSubmitted += hw.submittedCount ?? 0;
        acc.totalChecked += hw.checkedCount ?? 0;
        return acc;
      },
      { totalSubmitted: 0, totalChecked: 0 }
    );
  }, [homeworks]);

  return (
    <div className="space-y-6">
      {feedback && (
        <div
          role="status"
          className={`p-3.5 rounded-lg border text-sm ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-200'
              : 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-900 text-red-700 dark:text-red-300'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Summary Strip */}
      {canManage ? (
        <div className="grid grid-cols-3 gap-4">
          <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="text-xs text-slate-500">
              {isTh ? 'งาน / การบ้านทั้งหมด' : 'Total Homework'}
            </div>
            <div className="mt-1.5 font-display text-2xl font-bold text-[#0F294A] dark:text-white tabular-nums">
              {homeworks.length}
            </div>
          </div>
          <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="text-xs text-slate-500">
              {isTh ? 'จำนวนงานที่นักเรียนส่ง' : 'Total Submissions'}
            </div>
            <div className="mt-1.5 font-display text-2xl font-bold text-blue-700 dark:text-blue-400 tabular-nums">
              {adminTotals.totalSubmitted}
            </div>
          </div>
          <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="text-xs text-slate-500">
              {isTh ? 'ตรวจให้คะแนนแล้ว' : 'Checked Submissions'}
            </div>
            <div className="mt-1.5 font-display text-2xl font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
              {adminTotals.totalChecked}
            </div>
          </div>
        </div>
      ) : (
        summary && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-500">
                {isTh ? 'การบ้านที่ได้รับ' : 'Assigned Homework'}
              </div>
              <div className="mt-1.5 font-display text-2xl font-bold text-[#0F294A] dark:text-white tabular-nums">
                {summary.totalAssigned}
              </div>
            </div>
            <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-500">{isTh ? 'ส่งงานแล้ว' : 'Submitted'}</div>
              <div className="mt-1.5 font-display text-2xl font-bold text-blue-700 dark:text-blue-400 tabular-nums">
                {summary.submittedCount}
              </div>
            </div>
            <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-500">{isTh ? 'ตรวจแล้ว' : 'Checked'}</div>
              <div className="mt-1.5 font-display text-2xl font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                {summary.checkedCount}
              </div>
            </div>
            <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-500">
                {isTh ? 'คะแนนสะสมการบ้าน' : 'Check Points Earned'}
              </div>
              <div className="mt-1.5 font-display text-2xl font-bold text-[#0F294A] dark:text-white tabular-nums">
                {summary.totalPointsEarned} / {summary.totalPointsPossible}
              </div>
            </div>
          </div>
        )
      )}

      {/* Admin / Teacher Create & Edit Homework + Answer Key Form */}
      {canManage && (
        <form
          ref={formRef}
          onSubmit={handleSaveHomework}
          className={`scroll-mt-20 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 border-t-4 rounded-xl p-6 space-y-5 ${
            editingHw
              ? 'border-t-amber-500 ring-1 ring-amber-300/60 dark:ring-amber-800/60'
              : 'border-t-[#0F294A] dark:border-t-blue-500'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {editingHw ? (
                <Pencil className="w-5 h-5 text-amber-600 dark:text-amber-400" />
              ) : (
                <Plus className="w-5 h-5 text-blue-700 dark:text-blue-400" />
              )}
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                {editingHw
                  ? isTh
                    ? `แก้ไขการบ้าน: "${editingHw.title}"`
                    : `Edit Homework: "${editingHw.title}"`
                  : isTh
                  ? 'เพิ่มการบ้าน / มอบหมายงานและแนวคำตอบ'
                  : 'Add Homework & Answer Key for Point Checking'}
              </h2>
            </div>

            {editingHw && (
              <button
                type="button"
                onClick={resetHomeworkForm}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <X className="w-3.5 h-3.5" />
                <span>{isTh ? 'ยกเลิกการแก้ไข' : 'Cancel Edit'}</span>
              </button>
            )}
          </div>

          {editingHw && (editingHw.submittedCount ?? 0) > 0 && (
            <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-xs text-amber-900 dark:text-amber-200">
              {isTh
                ? `การบ้านนี้มีนักเรียนส่งแล้ว ${editingHw.submittedCount} คน — หากแก้ไขเฉลยข้อติ๊ก / A–G หรือคะแนนเต็ม ระบบจะคำนวณคะแนนที่ตรวจอัตโนมัติใหม่ให้อัตโนมัติ`
                : `${editingHw.submittedCount} student(s) have already submitted — updating tick / A–G answer keys or max points will automatically re-grade auto-checked scores.`}
            </div>
          )}

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="sm:col-span-2">
              <label htmlFor="hw-title" className="block text-xs font-medium mb-1">
                {isTh ? 'หัวข้อการบ้าน / ชื่องาน' : 'Homework Title'}
              </label>
              <input
                id="hw-title"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={
                  isTh
                    ? 'เช่น แบบฝึกหัดบทที่ 1 การหาพื้นที่รูปเรขาคณิต'
                    : 'e.g. Chapter 1 Geometry Exercise'
                }
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>

            <div>
              <label htmlFor="hw-subject" className="block text-xs font-medium mb-1">
                {isTh ? 'รายวิชา' : 'Subject'}
              </label>
              <select
                id="hw-subject"
                required
                value={subjectId}
                onChange={(e) => setSubjectId(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                {subjects.map((sub) => (
                  <option key={sub.id} value={sub.id}>
                    {sub.code} — {isTh ? sub.nameTh : sub.nameEn}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="hw-points" className="block text-xs font-medium mb-1">
                {isTh ? 'คะแนนเต็ม (Check Points)' : 'Max Check Points'}
              </label>
              <input
                id="hw-points"
                type="number"
                min={1}
                max={1000}
                step={0.5}
                required
                value={maxPoints}
                onChange={(e) => setMaxPoints(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="hw-due" className="block text-xs font-medium mb-1">
                {isTh ? 'กำหนดส่ง (ไม่บังคับ)' : 'Due Date (Optional)'}
              </label>
              <input
                id="hw-due"
                type="datetime-local"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>

            <div>
              <label htmlFor="hw-file-input" className="block text-xs font-medium mb-1">
                {editingHw
                  ? isTh
                    ? 'เปลี่ยนไฟล์โจทย์ / ภาพประกอบ (ไม่บังคับ)'
                    : 'Replace Worksheet / Image (Optional)'
                  : isTh
                  ? 'แนบไฟล์โจทย์ / ภาพประกอบ (ไม่บังคับ)'
                  : 'Attach Worksheet / Image (Optional)'}
              </label>
              <input
                id="hw-file-input"
                ref={assignFileInputRef}
                type="file"
                accept=".pdf,.doc,.docx,.ppt,.pptx,.txt,.jpg,.jpeg,.png"
                onChange={(e) => {
                  const file = e.target.files?.[0] ?? null;
                  setAssignFile(file);
                  if (file) setRemoveExistingAttachment(false);
                }}
                className="w-full text-xs file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border file:border-slate-300 dark:file:border-slate-700 file:bg-slate-50 dark:file:bg-slate-800 file:text-xs file:font-medium"
              />
              {editingHw?.attachment && !assignFile && (
                <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px]">
                  <span
                    className={`inline-flex items-center gap-1 ${
                      removeExistingAttachment
                        ? 'line-through text-slate-400'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <Paperclip className="w-3 h-3" />
                    <span>{editingHw.attachment.originalFilename}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setRemoveExistingAttachment((v) => !v)}
                    className="px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    {removeExistingAttachment
                      ? isTh
                        ? 'เก็บไฟล์เดิมไว้'
                        : 'Keep existing file'
                      : isTh
                      ? 'ลบไฟล์แนบเดิม'
                      : 'Remove file'}
                  </button>
                </div>
              )}
            </div>
          </div>

          {classes.length > 0 && (
            <div>
              <div className="text-xs font-medium mb-1.5">
                {isTh
                  ? 'ห้องเรียนที่มอบหมาย (ไม่เลือก = เปิดให้ทุกห้องเรียน)'
                  : 'Assigned Classes (Leave unchecked for all classes)'}
              </div>
              <div className="flex flex-wrap gap-2">
                {classes.map((cls) => {
                  const checked = selectedClassIds.includes(cls.id);
                  return (
                    <label
                      key={cls.id}
                      className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs cursor-pointer ${
                        checked
                          ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/30 text-blue-800 dark:text-blue-200'
                          : 'border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setSelectedClassIds((prev) =>
                            prev.includes(cls.id)
                              ? prev.filter((id) => id !== cls.id)
                              : [...prev, cls.id]
                          )
                        }
                      />
                      <span>{cls.name}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {/* Instructions + Highlight Toolbar */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="hw-instructions" className="block text-xs font-medium">
                {isTh ? 'คำสั่งการบ้าน / โจทย์' : 'Homework Instructions / Questions'}
              </label>
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="inline-flex items-center gap-1 text-slate-500">
                  <Highlighter className="w-3.5 h-3.5" />
                  {isTh ? 'ไฮไลต์:' : 'Highlight:'}
                </span>
                {(
                  [
                    { color: 'yellow', label: isTh ? 'เหลือง' : 'Yellow', dot: 'bg-amber-300' },
                    { color: 'blue', label: isTh ? 'ฟ้า' : 'Blue', dot: 'bg-sky-300' },
                    { color: 'green', label: isTh ? 'เขียว' : 'Green', dot: 'bg-emerald-300' },
                    { color: 'pink', label: isTh ? 'ชมพู' : 'Pink', dot: 'bg-rose-300' },
                  ] as const
                ).map((sw) => (
                  <button
                    key={sw.color}
                    type="button"
                    onClick={() => handleHighlightInstructions(sw.color)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <span className={`w-2.5 h-2.5 rounded-full ${sw.dot}`} />
                    <span>{sw.label}</span>
                  </button>
                ))}
                {instructions.includes('==') && (
                  <button
                    type="button"
                    onClick={() => setInstructions(stripHighlightMarkup(instructions))}
                    className="px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                  >
                    {isTh ? 'ล้างไฮไลต์' : 'Clear'}
                  </button>
                )}
              </div>
            </div>
            <textarea
              id="hw-instructions"
              ref={instructionsRef}
              rows={3}
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              placeholder={
                isTh
                  ? 'อธิบายรายละเอียดการบ้านหรือโจทย์ที่ต้องการให้นักเรียนส่ง...'
                  : 'Describe the homework prompt or questions for students...'
              }
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            {instructions.includes('==') && (
              <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs">
                <span className="text-slate-400 mr-2">{isTh ? 'ตัวอย่าง:' : 'Preview:'}</span>
                <HighlightedText text={instructions} />
              </div>
            )}
          </div>

          {/* Tick-Answer Builder */}
          <HomeworkTickBuilder
            lang={lang}
            questions={tickQuestions}
            onChange={setTickQuestions}
            onSyncMaxPoints={(pts) => setMaxPoints(pts)}
            onEnableAutoCheck={() => setAutoCheckOnSubmit(true)}
          />

          {/* Reference Answer Key */}
          <div className="space-y-2.5 p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
            <label htmlFor="hw-answer-key" className="block text-xs font-semibold">
              {isTh
                ? 'เฉลย / แนวคำตอบสำหรับตรวจคะแนน (Answer Key)'
                : 'Reference Answer / Key for Checking Points'}
            </label>
            <textarea
              id="hw-answer-key"
              rows={2}
              value={answerKey}
              onChange={(e) => setAnswerKey(e.target.value)}
              placeholder={
                isTh
                  ? 'ระบุคำตอบที่ถูกต้องหรือเกณฑ์ให้คะแนนเพื่อใช้อ้างอิงตอนตรวจงานนักเรียน...'
                  : 'Enter the expected answer or grading rubric...'
              }
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
            />
            <div className="flex flex-col sm:flex-row sm:flex-wrap gap-3 pt-1">
              <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={showAnswerKeyAfterGraded}
                  onChange={(e) => setShowAnswerKeyAfterGraded(e.target.checked)}
                />
                <span>
                  {isTh
                    ? 'แสดงแนวคำตอบและเฉลยข้อติ๊กให้นักเรียนเห็นหลังจากตรวจให้คะแนนแล้ว'
                    : 'Show reference answer & tick key to student after homework is checked'}
                </span>
              </label>

              {tickQuestions.length > 0 && (
                <label className="inline-flex items-center gap-2 text-xs font-medium text-blue-800 dark:text-blue-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoCheckOnSubmit}
                    onChange={(e) => setAutoCheckOnSubmit(e.target.checked)}
                  />
                  <span>
                    {isTh
                      ? 'ตรวจคะแนนอัตโนมัติทันทีเมื่อนักเรียนส่งคำตอบ (Check Score ทันที)'
                      : 'Auto-check and show score immediately when student submits'}
                  </span>
                </label>
              )}
            </div>
          </div>

          <div className="flex flex-wrap justify-end gap-2.5">
            {editingHw && (
              <button
                type="button"
                onClick={resetHomeworkForm}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
                <span>{isTh ? 'ยกเลิก' : 'Cancel'}</span>
              </button>
            )}
            <button
              type="submit"
              disabled={creating}
              className={`inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg text-white disabled:opacity-50 ${
                editingHw
                  ? 'bg-amber-600 hover:bg-amber-700'
                  : 'bg-blue-700 hover:bg-blue-800'
              }`}
            >
              {editingHw ? <Save className="w-4 h-4" /> : <Send className="w-4 h-4" />}
              <span>
                {creating
                  ? isTh
                    ? 'กำลังบันทึก...'
                    : 'Saving...'
                  : editingHw
                  ? isTh
                    ? 'บันทึกการแก้ไข'
                    : 'Save Changes'
                  : isTh
                  ? 'สร้างและส่งการบ้านให้นักเรียน'
                  : 'Assign Homework'}
              </span>
            </button>
          </div>
        </form>
      )}

      {/* Admin / Teacher Submissions Check-Point Drawer */}
      {canManage && checkingHw && (
        <section
          ref={checkingPanelRef}
          className="scroll-mt-20 bg-white dark:bg-slate-900 border border-blue-300 dark:border-blue-800 rounded-xl p-6 space-y-5"
        >
          <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
            <div>
              <div className="text-xs text-blue-700 dark:text-blue-400 font-semibold">
                {isTh ? 'ตรวจคำตอบและให้คะแนน (Check Points)' : 'Check Answers & Award Points'}
              </div>
              <h3 className="font-display text-lg font-bold mt-0.5">{checkingHw.title}</h3>
              <div className="text-xs text-slate-500 mt-0.5">
                {getSubjectLabel(checkingHw.subjectId)} ·{' '}
                {isTh ? `คะแนนเต็ม ${checkingHw.maxPoints} คะแนน` : `Max ${checkingHw.maxPoints} pts`}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setCheckingHw(null)}
              className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700"
            >
              {t(lang, 'close')}
            </button>
          </div>

          {checkingHw.answerKey && (
            <div className="p-3.5 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-xs space-y-1">
              <div className="font-semibold text-emerald-900 dark:text-emerald-200">
                {isTh ? 'แนวคำตอบอ้างอิง (Answer Key):' : 'Reference Answer Key:'}
              </div>
              <div className="text-slate-700 dark:text-slate-200 whitespace-pre-wrap">
                {checkingHw.answerKey}
              </div>
            </div>
          )}

          {loadingSubs ? (
            <div className="py-8 text-center text-sm text-slate-500">{t(lang, 'loading')}</div>
          ) : submissions.length === 0 ? (
            <div className="py-8 text-center text-sm text-slate-500 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
              {isTh ? 'ยังไม่มีนักเรียนส่งการบ้านชุดนี้' : 'No student submissions yet.'}
            </div>
          ) : (
            <div className="space-y-4">
              {submissions.map((sub) => {
                const draft = gradeDrafts[sub.id] ?? {
                  pointsEarned: String(
                    sub.pointsEarned ?? sub.autoTickScore ?? checkingHw.maxPoints
                  ),
                  feedback: sub.feedback ?? '',
                  tickChecks: sub.tickChecks ?? {},
                };
                const isImage = Boolean(sub.attachment?.mimeType?.startsWith('image/'));
                const tickQuestionsList = checkingHw.tickQuestions ?? [];

                return (
                  <div
                    key={sub.id}
                    className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/60 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-semibold text-sm">{sub.studentName}</span>
                        {sub.studentCode && (
                          <span className="ml-2 text-xs font-mono text-slate-500">
                            {sub.studentCode}
                          </span>
                        )}
                        <div className="text-xs text-slate-500">
                          {isTh ? 'ส่งเมื่อ:' : 'Submitted:'}{' '}
                          {new Date(sub.submittedAt).toLocaleString(isTh ? 'th-TH' : 'en-US')}
                        </div>
                      </div>
                      <span
                        className={`text-xs font-semibold ${
                          sub.status === 'checked'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {sub.status === 'checked'
                          ? isTh
                            ? `ตรวจแล้ว (${sub.pointsEarned}/${checkingHw.maxPoints} คะแนน)`
                            : `Checked (${sub.pointsEarned}/${checkingHw.maxPoints} pts)`
                          : isTh
                          ? 'รอตรวจ'
                          : 'Pending Check'}
                      </span>
                    </div>

                    {tickQuestionsList.length > 0 && (
                      <div className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-900 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-[#0F294A] dark:text-blue-300 inline-flex items-center gap-1.5">
                            <CheckSquare className="w-3.5 h-3.5" />
                            {isTh
                              ? 'ตรวจคำตอบที่นักเรียนติ๊ก (Tick Answers)'
                              : 'Ticked Answer Check'}
                          </span>
                          {sub.autoTickScore !== undefined && sub.autoTickScore !== null && (
                            <span className="text-blue-700 dark:text-blue-300 font-semibold tabular-nums">
                              {isTh
                                ? `คะแนนอัตโนมัติจากข้อติ๊ก: ${sub.autoTickScore} คะแนน`
                                : `Auto tick score: ${sub.autoTickScore} pts`}
                            </span>
                          )}
                        </div>

                        <div className="space-y-2">
                          {tickQuestionsList.map((q, qIdx) => {
                            const selectedIds = sub.tickAnswers?.[q.id] ?? [];
                            const expectedIds = q.correctOptionIds ?? [];
                            const checkMark = draft.tickChecks?.[q.id];
                            return (
                              <div
                                key={q.id}
                                className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                              >
                                <div className="space-y-1">
                                  <div className="font-medium text-slate-900 dark:text-white">
                                    {q.prompt && !q.prompt.startsWith('#')
                                      ? `${qIdx + 1}. ${q.prompt}`
                                      : isTh
                                      ? `ข้อ ${qIdx + 1}`
                                      : `Item ${qIdx + 1}`}{' '}
                                    <span className="text-slate-500 font-normal">
                                      ({q.points} {isTh ? 'คะแนน' : 'pts'})
                                    </span>
                                  </div>
                                  <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px]">
                                    <span>
                                      <span className="text-slate-500">
                                        {isTh ? 'นักเรียนติ๊ก: ' : 'Student ticked: '}
                                      </span>
                                      <span className="font-semibold text-blue-700 dark:text-blue-300">
                                        {selectedIds.length > 0
                                          ? q.options
                                              .filter((o) => selectedIds.includes(o.id))
                                              .map((o) =>
                                                o.text ? `${o.label}. ${o.text}` : o.label
                                              )
                                              .join(', ')
                                          : isTh
                                          ? '— ไม่ได้ติ๊ก —'
                                          : '— None —'}
                                      </span>
                                    </span>
                                    {expectedIds.length > 0 && (
                                      <span>
                                        <span className="text-slate-500">
                                          {isTh ? 'เฉลย: ' : 'Key: '}
                                        </span>
                                        <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                                          {q.options
                                            .filter((o) => expectedIds.includes(o.id))
                                            .map((o) =>
                                              o.text ? `${o.label}. ${o.text}` : o.label
                                            )
                                            .join(', ')}
                                        </span>
                                      </span>
                                    )}
                                  </div>
                                </div>

                                <div className="flex items-center gap-1.5 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => toggleTeacherTickCheck(sub, q.id, 'correct')}
                                    aria-label={
                                      isTh
                                        ? `ติ๊กถูกข้อ ${qIdx + 1} ของ ${sub.studentName}`
                                        : `Mark question ${qIdx + 1} correct`
                                    }
                                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-[11px] font-semibold ${
                                      checkMark === 'correct'
                                        ? 'bg-emerald-600 border-emerald-600 text-white'
                                        : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                                    }`}
                                  >
                                    <Check className="w-3 h-3" />
                                    <span>{isTh ? 'ถูก' : 'Right'}</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => toggleTeacherTickCheck(sub, q.id, 'wrong')}
                                    aria-label={
                                      isTh
                                        ? `ติ๊กผิดข้อ ${qIdx + 1} ของ ${sub.studentName}`
                                        : `Mark question ${qIdx + 1} wrong`
                                    }
                                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-[11px] font-semibold ${
                                      checkMark === 'wrong'
                                        ? 'bg-red-600 border-red-600 text-white'
                                        : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                                    }`}
                                  >
                                    <X className="w-3 h-3" />
                                    <span>{isTh ? 'ผิด' : 'Wrong'}</span>
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {sub.answerText && (
                      <div className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm whitespace-pre-wrap">
                        {sub.answerText}
                      </div>
                    )}

                    {sub.attachment && (
                      <div className="space-y-2">
                        {isImage && (
                          <AuthenticatedImage
                            src={`/api/homework/files/submission/${sub.id}?preview=1`}
                            alt={sub.attachment.originalFilename}
                            className="max-h-56 rounded-lg border border-slate-200 dark:border-slate-700 object-contain"
                          />
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            downloadAuthenticatedFile(
                              `/api/homework/files/submission/${sub.id}`,
                              sub.attachment!.originalFilename
                            )
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>{sub.attachment.originalFilename}</span>
                        </button>
                      </div>
                    )}

                    <div className="pt-2 border-t border-slate-200 dark:border-slate-800 grid sm:grid-cols-12 gap-3 items-end">
                      <div className="sm:col-span-3">
                        <label
                          htmlFor={`pts-${sub.id}`}
                          className="block text-xs font-medium mb-1"
                        >
                          {isTh
                            ? `คะแนนที่ได้ (เต็ม ${checkingHw.maxPoints})`
                            : `Points (max ${checkingHw.maxPoints})`}
                        </label>
                        <div className="flex gap-1.5">
                          <input
                            id={`pts-${sub.id}`}
                            type="number"
                            min={0}
                            max={checkingHw.maxPoints}
                            step={0.5}
                            value={draft.pointsEarned}
                            onChange={(e) =>
                              setGradeDrafts((prev) => ({
                                ...prev,
                                [sub.id]: { ...draft, pointsEarned: e.target.value },
                              }))
                            }
                            className="w-full px-2.5 py-1.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 tabular-nums"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setGradeDrafts((prev) => ({
                                ...prev,
                                [sub.id]: {
                                  ...draft,
                                  pointsEarned: String(checkingHw.maxPoints),
                                },
                              }))
                            }
                            className="px-2 py-1 text-[11px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 whitespace-nowrap"
                          >
                            {isTh ? 'เต็ม' : 'Full'}
                          </button>
                        </div>
                      </div>

                      <div className="sm:col-span-6">
                        <label
                          htmlFor={`fb-${sub.id}`}
                          className="block text-xs font-medium mb-1"
                        >
                          {isTh ? 'ความเห็นเพิ่มเติม (ไม่บังคับ)' : 'Feedback (Optional)'}
                        </label>
                        <input
                          id={`fb-${sub.id}`}
                          type="text"
                          value={draft.feedback}
                          onChange={(e) =>
                            setGradeDrafts((prev) => ({
                              ...prev,
                              [sub.id]: { ...draft, feedback: e.target.value },
                            }))
                          }
                          placeholder={
                            isTh ? 'เช่น ทำได้ดีมาก / แสดงวิธีทำครบถ้วน' : 'e.g. Well done!'
                          }
                          className="w-full px-3 py-1.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                        />
                      </div>

                      <div className="sm:col-span-3">
                        <button
                          type="button"
                          disabled={savingSubId === sub.id}
                          onClick={() => handleCheckSubmission(sub)}
                          className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white disabled:opacity-50"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>
                            {savingSubId === sub.id
                              ? isTh
                                ? 'กำลังบันทึก...'
                                : 'Saving...'
                              : isTh
                              ? 'บันทึกคะแนน'
                              : 'Save Points'}
                          </span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Homework List (Both Admin/Teacher Management and Student Send Menu) */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="font-display text-lg font-semibold">
            {canManage
              ? isTh
                ? `รายการการบ้านทั้งหมด (${filteredHomeworks.length})`
                : `Assigned Homework (${filteredHomeworks.length})`
              : isTh
              ? `ส่งการบ้านและงานที่ได้รับมอบหมาย (${filteredHomeworks.length})`
              : `Send Homework & Check Points (${filteredHomeworks.length})`}
          </h2>

          <div className="flex flex-wrap gap-2">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t(lang, 'search')}
                aria-label={t(lang, 'search')}
                className="pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>

            <select
              value={filterSubject}
              onChange={(e) => setFilterSubject(e.target.value)}
              aria-label={isTh ? 'กรองตามวิชา' : 'Filter by subject'}
              className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="ALL">{isTh ? 'ทุกรายวิชา' : 'All Subjects'}</option>
              {subjects.map((sub) => (
                <option key={sub.id} value={sub.id}>
                  {sub.code} — {isTh ? sub.nameTh : sub.nameEn}
                </option>
              ))}
            </select>

            {!canManage && (
              <select
                value={filterStatus}
                onChange={(e) =>
                  setFilterStatus(e.target.value as 'ALL' | 'pending' | 'submitted' | 'checked')
                }
                aria-label={isTh ? 'กรองตามสถานะ' : 'Filter by status'}
                className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="ALL">{isTh ? 'ทุกสถานะ' : 'All Statuses'}</option>
                <option value="pending">{isTh ? 'ยังไม่ส่ง' : 'Not Submitted'}</option>
                <option value="submitted">{isTh ? 'ส่งแล้ว (รอตรวจ)' : 'Submitted'}</option>
                <option value="checked">{isTh ? 'ตรวจแล้ว' : 'Checked'}</option>
              </select>
            )}
          </div>
        </div>

        {loading ? (
          <div className="py-10 text-center text-sm text-slate-500">{t(lang, 'loading')}</div>
        ) : filteredHomeworks.length === 0 ? (
          <div className="py-12 text-center space-y-2 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
            <BookCheck className="w-8 h-8 mx-auto text-slate-400" />
            <p className="text-sm text-slate-500">
              {canManage
                ? isTh
                  ? 'ยังไม่มีรายการการบ้าน เริ่มสร้างด้านบนได้เลย'
                  : 'No homework assigned yet.'
                : isTh
                ? 'ยังไม่มีการบ้านที่มอบหมายให้คุณในขณะนี้'
                : 'No homework assignments available right now.'}
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {filteredHomeworks.map((hw) => {
              const isAssignImg = Boolean(hw.attachment?.mimeType?.startsWith('image/'));
              const sub = hw.mySubmission ?? null;
              const draft = studentDrafts[hw.id] ?? {
                answerText: sub?.answerText ?? '',
                tickAnswers: sub?.tickAnswers ?? {},
                file: null,
              };
              const hwTickQuestions = hw.tickQuestions ?? [];

              return (
                <article
                  key={hw.id}
                  className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="text-xs text-slate-500 flex flex-wrap items-center gap-2">
                        <span>{getSubjectLabel(hw.subjectId)}</span>
                        <span>·</span>
                        <span className="font-semibold text-[#0F294A] dark:text-blue-300 tabular-nums">
                          {isTh ? `คะแนนเต็ม ${hw.maxPoints} คะแนน` : `${hw.maxPoints} pts`}
                        </span>
                        {hwTickQuestions.length > 0 && (
                          <>
                            <span>·</span>
                            <span className="inline-flex items-center gap-1 font-medium text-blue-700 dark:text-blue-300">
                              <CheckSquare className="w-3.5 h-3.5" />
                              {isTh
                                ? `${hwTickQuestions.length} ข้อติ๊กคำตอบ`
                                : `${hwTickQuestions.length} tick item(s)`}
                            </span>
                          </>
                        )}
                        {hw.autoCheckOnSubmit && hwTickQuestions.length > 0 && (
                          <>
                            <span>·</span>
                            <span className="font-medium text-emerald-700 dark:text-emerald-400">
                              {isTh ? 'ตรวจคะแนนอัตโนมัติทันที' : 'Instant Score Check'}
                            </span>
                          </>
                        )}
                        {hw.dueDate && (
                          <>
                            <span>·</span>
                            <span className="inline-flex items-center gap-1">
                              <CalendarClock className="w-3.5 h-3.5" />
                              {isTh ? 'กำหนดส่ง:' : 'Due:'}{' '}
                              {new Date(hw.dueDate).toLocaleString(isTh ? 'th-TH' : 'en-US')}
                            </span>
                          </>
                        )}
                      </div>
                      <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                        {hw.title}
                      </h3>
                      <div className="text-xs text-slate-500">
                        {isTh ? 'มอบหมายโดย:' : 'Assigned by:'} {hw.createdByName}
                      </div>
                    </div>

                    {canManage ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs text-slate-500 tabular-nums mr-1">
                          {isTh
                            ? `ส่ง ${hw.submittedCount ?? 0} · ตรวจ ${hw.checkedCount ?? 0}`
                            : `${hw.submittedCount ?? 0} sent · ${hw.checkedCount ?? 0} checked`}
                        </span>
                        <button
                          type="button"
                          onClick={() => openCheckingPanel(hw)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#0F294A] hover:bg-blue-900 text-white"
                        >
                          <ClipboardCheck className="w-3.5 h-3.5" />
                          <span>
                            {isTh ? 'ตรวจคำตอบและให้คะแนน' : 'Check Answers & Points'}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => startEditingHomework(hw)}
                          aria-label={`${isTh ? 'แก้ไข' : 'Edit'} ${hw.title}`}
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                            editingHw?.id === hw.id
                              ? 'border-amber-500 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200'
                              : 'border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                          }`}
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>{isTh ? 'แก้ไข' : 'Edit'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleStatus(hw)}
                          aria-label={`${hw.status === 'open' ? 'Close' : 'Open'} ${hw.title}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          {hw.status === 'open' ? (
                            <>
                              <Lock className="w-3.5 h-3.5" />
                              <span>{isTh ? 'ปิดรับส่ง' : 'Close'}</span>
                            </>
                          ) : (
                            <>
                              <Unlock className="w-3.5 h-3.5" />
                              <span>{isTh ? 'เปิดรับส่ง' : 'Reopen'}</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteHomework(hw)}
                          aria-label={`${t(lang, 'delete')} ${hw.title}`}
                          className="p-1.5 rounded-lg border border-red-200 dark:border-red-900 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <div className="text-right text-xs font-semibold">
                        {sub?.status === 'checked' ? (
                          <span className="text-emerald-700 dark:text-emerald-400 tabular-nums">
                            {isTh
                              ? `ตรวจแล้ว · ${sub.pointsEarned}/${hw.maxPoints} คะแนน`
                              : `Checked · ${sub.pointsEarned}/${hw.maxPoints} pts`}
                          </span>
                        ) : sub ? (
                          <span className="text-blue-700 dark:text-blue-400">
                            {isTh ? 'ส่งแล้ว · รอตรวจคะแนน' : 'Submitted · Pending Check'}
                          </span>
                        ) : hw.status === 'closed' ? (
                          <span className="text-red-600">{isTh ? 'ปิดรับส่งแล้ว' : 'Closed'}</span>
                        ) : (
                          <span className="text-amber-700 dark:text-amber-400">
                            {isTh ? 'ยังไม่ส่งงาน' : 'Not Submitted'}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {hw.instructions && (
                    <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm whitespace-pre-wrap">
                      <HighlightedText text={hw.instructions} />
                    </div>
                  )}

                  {hw.attachment && (
                    <div className="space-y-2">
                      {isAssignImg && (
                        <AuthenticatedImage
                          src={`/api/homework/files/assignment/${hw.id}?preview=1`}
                          alt={hw.attachment.originalFilename}
                          className="max-h-56 rounded-lg border border-slate-200 dark:border-slate-700 object-contain"
                        />
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          downloadAuthenticatedFile(
                            `/api/homework/files/assignment/${hw.id}`,
                            hw.attachment!.originalFilename
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>
                          {isTh ? 'ดาวน์โหลดไฟล์โจทย์:' : 'Attachment:'}{' '}
                          {hw.attachment.originalFilename}
                        </span>
                      </button>
                    </div>
                  )}

                  {canManage && (hw.answerKey || hwTickQuestions.length > 0) && (
                    <div className="p-3 rounded-lg bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900 text-xs space-y-1.5">
                      {hw.answerKey && (
                        <div>
                          <span className="font-semibold text-emerald-800 dark:text-emerald-300">
                            {isTh ? 'แนวคำตอบ: ' : 'Answer Key: '}
                          </span>
                          <span className="text-slate-700 dark:text-slate-300">{hw.answerKey}</span>
                        </div>
                      )}
                      {hwTickQuestions.length > 0 && (
                        <div className="space-y-1">
                          <div className="font-semibold text-emerald-800 dark:text-emerald-300">
                            {isTh ? 'เฉลยข้อติ๊กคำตอบ:' : 'Tick Answer Key:'}
                          </div>
                          {hwTickQuestions.map((q, qi) => (
                            <div key={q.id} className="text-slate-700 dark:text-slate-300">
                              {q.prompt && !q.prompt.startsWith('#')
                                ? `${qi + 1}. ${q.prompt}`
                                : isTh
                                ? `ข้อ ${qi + 1}`
                                : `Item ${qi + 1}`}{' '}
                              →{' '}
                              <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                                {q.options
                                  .filter((o) => (q.correctOptionIds ?? []).includes(o.id))
                                  .map((o) => (o.text ? `${o.label}. ${o.text}` : o.label))
                                  .join(', ') || '—'}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Student Checked Score + Feedback + Answer Key */}
                  {!canManage && sub?.status === 'checked' && (
                    <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 space-y-3 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-emerald-900 dark:text-emerald-200 inline-flex items-center gap-1.5">
                          <CheckCircle2 className="w-4 h-4" />
                          {isTh
                            ? `ตรวจให้คะแนนแล้วโดย ${sub.checkedByName ?? 'ผู้สอน'}`
                            : `Checked by ${sub.checkedByName ?? 'Reviewer'}`}
                        </span>
                        <span className="font-display text-base font-bold text-emerald-800 dark:text-emerald-300 tabular-nums">
                          {sub.pointsEarned} / {hw.maxPoints} {isTh ? 'คะแนน' : 'pts'}
                        </span>
                      </div>
                      {sub.feedback && (
                        <div className="text-slate-700 dark:text-slate-200">
                          <span className="font-semibold">
                            {isTh ? 'ความเห็นผู้ตรวจ: ' : 'Feedback: '}
                          </span>
                          {sub.feedback}
                        </div>
                      )}
                      {hwTickQuestions.length > 0 && (
                        <div className="pt-2 border-t border-emerald-200 dark:border-emerald-800 space-y-2">
                          <div className="font-semibold text-emerald-900 dark:text-emerald-200">
                            {isTh ? 'ผลการตรวจข้อติ๊กคำตอบ:' : 'Checked Tick Answers:'}
                          </div>
                          {hwTickQuestions.map((q, qi) => {
                            const selectedIds = sub.tickAnswers?.[q.id] ?? [];
                            const expectedIds = q.correctOptionIds ?? [];
                            const mark = sub.tickChecks?.[q.id];
                            const letterOnly = q.options.every((o) => !o.text.trim());
                            return (
                              <div
                                key={q.id}
                                className="p-2.5 rounded-lg bg-white/80 dark:bg-slate-900/70 border border-emerald-200/80 dark:border-emerald-800/70 space-y-1.5"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-semibold text-slate-900 dark:text-white">
                                    {q.prompt && !q.prompt.startsWith('#')
                                      ? `${qi + 1}. ${q.prompt}`
                                      : isTh
                                      ? `ข้อ ${qi + 1}`
                                      : `Item ${qi + 1}`}
                                  </span>
                                  {mark === 'correct' ? (
                                    <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400">
                                      <Check className="w-3.5 h-3.5" />
                                      {isTh ? 'ถูกต้อง' : 'Correct'}
                                    </span>
                                  ) : mark === 'wrong' ? (
                                    <span className="inline-flex items-center gap-1 font-semibold text-red-600 dark:text-red-400">
                                      <X className="w-3.5 h-3.5" />
                                      {isTh ? 'ไม่ถูกต้อง' : 'Incorrect'}
                                    </span>
                                  ) : null}
                                </div>
                                <div className="flex flex-wrap gap-2">
                                  {q.options.map((opt) => {
                                    const picked = selectedIds.includes(opt.id);
                                    const isKey = expectedIds.includes(opt.id);
                                    return (
                                      <span
                                        key={opt.id}
                                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded border text-[11px] ${
                                          isKey
                                            ? 'border-emerald-500 bg-emerald-100/70 dark:bg-emerald-900/40 text-emerald-900 dark:text-emerald-200 font-semibold'
                                            : picked
                                            ? 'border-blue-400 bg-blue-50 dark:bg-blue-950/40 text-blue-800 dark:text-blue-200'
                                            : 'border-slate-200 dark:border-slate-700 text-slate-500'
                                        }`}
                                      >
                                        <span>
                                          {picked ? '☑' : '☐'}{' '}
                                          {letterOnly ? opt.label : `${opt.label}. ${opt.text}`}
                                        </span>
                                        {isKey && (
                                          <span className="text-emerald-700 dark:text-emerald-300">
                                            ({isTh ? 'เฉลย' : 'Key'})
                                          </span>
                                        )}
                                      </span>
                                    );
                                  })}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                      {hw.answerKey && (
                        <div className="pt-2 border-t border-emerald-200 dark:border-emerald-800 text-slate-800 dark:text-slate-200">
                          <span className="font-semibold">
                            {isTh ? 'แนวคำตอบอ้างอิง: ' : 'Reference Answer: '}
                          </span>
                          <span className="whitespace-pre-wrap">{hw.answerKey}</span>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Student Submission Form */}
                  {!canManage && hw.status === 'open' && sub?.status !== 'checked' && (
                    <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-4">
                      {hwTickQuestions.length > 0 && (
                        <div className="p-3.5 rounded-xl bg-blue-50/50 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-900 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-[#0F294A] dark:text-blue-300">
                            <span className="inline-flex items-center gap-2">
                              <CheckSquare className="w-4 h-4" />
                              <span>
                                {isTh
                                  ? 'เลือกคำตอบ (A–G / ติ๊กคำตอบ)'
                                  : 'Choose Answer (A–G / Tick Answers)'}
                              </span>
                            </span>
                            {hw.autoCheckOnSubmit && (
                              <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                                {isTh
                                  ? 'ส่งแล้วทราบผลคะแนนทันที'
                                  : 'Instant score check on submit'}
                              </span>
                            )}
                          </div>
                          <div className="space-y-2.5">
                            {hwTickQuestions.map((q, qi) => {
                              const selected = draft.tickAnswers?.[q.id] ?? [];
                              const letterOnly = q.options.every((o) => !o.text.trim());

                              if (letterOnly) {
                                return (
                                  <div
                                    key={q.id}
                                    className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3"
                                  >
                                    <div className="flex items-center gap-2 text-xs">
                                      <span className="font-bold text-[#0F294A] dark:text-blue-300 min-w-12">
                                        {q.prompt && !q.prompt.startsWith('#')
                                          ? `${qi + 1}. ${q.prompt}`
                                          : isTh
                                          ? `ข้อ ${qi + 1}`
                                          : `Item ${qi + 1}`}
                                      </span>
                                      <span className="text-[11px] text-slate-400 tabular-nums">
                                        ({q.points} {isTh ? 'คะแนน' : 'pts'})
                                      </span>
                                    </div>

                                    <div className="flex flex-wrap items-center gap-1.5">
                                      {q.options.map((opt) => {
                                        const isPicked = selected.includes(opt.id);
                                        return (
                                          <label
                                            key={opt.id}
                                            className={`w-9 h-9 rounded-lg border text-xs font-bold flex items-center justify-center cursor-pointer transition-colors ${
                                              isPicked
                                                ? 'border-blue-700 bg-blue-700 text-white'
                                                : 'border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:border-blue-500'
                                            }`}
                                          >
                                            <input
                                              type={q.allowMultiple ? 'checkbox' : 'radio'}
                                              name={`hw-${hw.id}-tq-${q.id}`}
                                              checked={isPicked}
                                              aria-label={
                                                isTh
                                                  ? `ข้อ ${qi + 1} ตัวเลือก ${opt.label}`
                                                  : `Item ${qi + 1} choice ${opt.label}`
                                              }
                                              onChange={() =>
                                                toggleStudentTickOption(
                                                  hw,
                                                  q.id,
                                                  opt.id,
                                                  q.allowMultiple
                                                )
                                              }
                                              className="sr-only"
                                            />
                                            <span>{opt.label}</span>
                                          </label>
                                        );
                                      })}
                                    </div>
                                  </div>
                                );
                              }

                              return (
                                <div
                                  key={q.id}
                                  className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2"
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                    <span className="font-semibold text-slate-900 dark:text-white">
                                      {qi + 1}. {q.prompt}
                                    </span>
                                    <span className="text-[11px] text-slate-500">
                                      {q.allowMultiple
                                        ? isTh
                                          ? 'ติ๊กได้หลายคำตอบ'
                                          : 'Multi-tick'
                                        : isTh
                                        ? 'ติ๊กได้ 1 คำตอบ'
                                        : 'Single tick'}{' '}
                                      · {q.points} {isTh ? 'คะแนน' : 'pts'}
                                    </span>
                                  </div>
                                  <div className="grid sm:grid-cols-2 gap-2">
                                    {q.options.map((opt) => {
                                      const isPicked = selected.includes(opt.id);
                                      return (
                                        <label
                                          key={opt.id}
                                          className={`flex items-center gap-2.5 px-3 py-2 rounded-lg border text-xs cursor-pointer transition-colors ${
                                            isPicked
                                              ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-900 dark:text-blue-200 font-semibold'
                                              : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                                          }`}
                                        >
                                          <input
                                            type={q.allowMultiple ? 'checkbox' : 'radio'}
                                            name={`hw-${hw.id}-tq-${q.id}`}
                                            checked={isPicked}
                                            onChange={() =>
                                              toggleStudentTickOption(
                                                hw,
                                                q.id,
                                                opt.id,
                                                q.allowMultiple
                                              )
                                            }
                                          />
                                          <span>
                                            {opt.label}. {opt.text}
                                          </span>
                                        </label>
                                      );
                                    })}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      <div>
                        <label
                          htmlFor={`stu-ans-${hw.id}`}
                          className="block text-xs font-semibold mb-1.5"
                        >
                          {isTh
                            ? hwTickQuestions.length > 0
                              ? 'หมายเหตุ / คำอธิบายเพิ่มเติม (ไม่บังคับ)'
                              : 'ส่งคำตอบ / งานของคุณ (Send Homework)'
                            : hwTickQuestions.length > 0
                            ? 'Additional Written Answer / Notes (Optional)'
                            : 'Your Homework Answer / Submission'}
                        </label>
                        <textarea
                          id={`stu-ans-${hw.id}`}
                          rows={hwTickQuestions.length > 0 ? 2 : 3}
                          value={draft.answerText}
                          onChange={(e) =>
                            setStudentDrafts((prev) => ({
                              ...prev,
                              [hw.id]: { ...draft, answerText: e.target.value },
                            }))
                          }
                          placeholder={
                            isTh
                              ? 'พิมพ์คำตอบหรือคำอธิบายงานที่ส่งที่นี่...'
                              : 'Write your homework answer here...'
                          }
                          className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
                            <Paperclip className="w-3.5 h-3.5" />
                            <span>
                              {draft.file
                                ? draft.file.name
                                : sub?.attachment
                                ? isTh
                                  ? `เปลี่ยนไฟล์ (${sub.attachment.originalFilename})`
                                  : `Replace (${sub.attachment.originalFilename})`
                                : isTh
                                ? 'แนบไฟล์งาน / รูปภาพ (PDF, DOCX, JPG, PNG)'
                                : 'Attach File / Image'}
                            </span>
                            <input
                              type="file"
                              accept=".pdf,.doc,.docx,.ppt,.pptx,.txt,.jpg,.jpeg,.png"
                              className="sr-only"
                              aria-label={`Attach homework file for ${hw.title}`}
                              onChange={(e) => {
                                const file = e.target.files?.[0] ?? null;
                                setStudentDrafts((prev) => ({
                                  ...prev,
                                  [hw.id]: { ...draft, file },
                                }));
                              }}
                            />
                          </label>
                          {sub?.attachment && (
                            <button
                              type="button"
                              onClick={() =>
                                downloadAuthenticatedFile(
                                  `/api/homework/files/submission/${sub.id}`,
                                  sub.attachment!.originalFilename
                                )
                              }
                              className="inline-flex items-center gap-1 text-xs text-blue-700 dark:text-blue-400 hover:underline"
                            >
                              <FileText className="w-3.5 h-3.5" />
                              <span>{sub.attachment.originalFilename}</span>
                            </button>
                          )}
                        </div>

                        <button
                          type="button"
                          disabled={submittingHwId === hw.id}
                          onClick={() => handleStudentSubmit(hw)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-blue-700 hover:bg-blue-800 text-white disabled:opacity-50"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>
                            {submittingHwId === hw.id
                              ? isTh
                                ? 'กำลังส่ง...'
                                : 'Sending...'
                              : sub
                              ? isTh
                                ? 'อัปเดตงานที่ส่ง'
                                : 'Update Submission'
                              : hw.autoCheckOnSubmit && hwTickQuestions.length > 0
                              ? isTh
                                ? 'ส่งคำตอบและตรวจคะแนน'
                                : 'Send & Check Score'
                              : isTh
                              ? 'ส่งการบ้าน'
                              : 'Send Homework'}
                          </span>
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Read-only view of Student's own submitted work after checked */}
                  {!canManage && sub?.status === 'checked' && (sub.answerText || sub.attachment) && (
                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800 text-xs space-y-2">
                      <div className="font-semibold text-slate-500">
                        {isTh ? 'คำตอบที่คุณส่งไว้:' : 'Your Submitted Answer:'}
                      </div>
                      {sub.answerText && (
                        <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 whitespace-pre-wrap">
                          {sub.answerText}
                        </div>
                      )}
                      {sub.attachment && (
                        <button
                          type="button"
                          onClick={() =>
                            downloadAuthenticatedFile(
                              `/api/homework/files/submission/${sub.id}`,
                              sub.attachment!.originalFilename
                            )
                          }
                          className="inline-flex items-center gap-1.5 text-blue-700 dark:text-blue-400 hover:underline"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>{sub.attachment.originalFilename}</span>
                        </button>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
