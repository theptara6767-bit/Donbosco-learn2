import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Highlighter,
  ImagePlus,
  Plus,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { applyHighlightMarkup, stripHighlightMarkup } from '../lib/highlights';
import { labelDifficulty, labelQuestionType, t } from '../i18n/translations';
import type {
  AiStatusResponse,
  DifficultyLevel,
  ExamQuestion,
  Examination,
  HighlightColor,
  LanguageCode,
  LearningMaterial,
  QuestionType,
  SchoolClass,
  Subject,
} from '../types';
import { AuthenticatedImage } from './AuthenticatedImage';
import { HighlightedText } from './HighlightedText';

const ALL_QUESTION_TYPES: QuestionType[] = [
  'multiple_choice',
  'true_false',
  'short_answer',
  'fill_blank',
  'matching',
  'essay',
  'problem_solving',
  'critical_thinking',
];

const ALL_DIFFICULTIES: DifficultyLevel[] = ['easy', 'medium', 'hard', 'very_hard', 'custom'];

interface AiExamGeneratorProps {
  mode: 'ai' | 'manual' | 'edit';
  lang: LanguageCode;
  materials: LearningMaterial[];
  subjects: Subject[];
  classes: SchoolClass[];
  aiStatus: AiStatusResponse | null;
  initialMaterialId?: string | null;
  editingExam?: Examination | null;
  onSaved: () => Promise<void>;
}

export const AiExamGenerator: React.FC<AiExamGeneratorProps> = ({
  mode,
  lang,
  materials,
  subjects,
  classes,
  aiStatus,
  initialMaterialId,
  editingExam,
  onSaved,
}) => {
  const isTh = lang === 'th';

  const [selectedMaterialIds, setSelectedMaterialIds] = useState<string[]>(
    editingExam?.sourceMaterialIds ?? (initialMaterialId ? [initialMaterialId] : [])
  );
  const [title, setTitle] = useState(
    editingExam?.title ?? (isTh ? 'แบบทดสอบคณิตศาสตร์ บทที่ 1' : 'Mathematics Chapter 1 Test')
  );
  const [subjectId, setSubjectId] = useState(
    editingExam?.subjectId ?? subjects[0]?.id ?? 'sub_math'
  );
  const [selectedClassIds, setSelectedClassIds] = useState<string[]>(
    editingExam?.classIds ?? []
  );
  const [description, setDescription] = useState(editingExam?.description ?? '');
  const [instructions, setInstructions] = useState(
    editingExam?.instructions ??
      (isTh
        ? 'อ่านคำถามอย่างละเอียด เลือกหรือพิมพ์คำตอบให้ครบถ้วนก่อนกดส่งข้อสอบ'
        : 'Read each question carefully and complete your answers before submitting.')
  );
  const [difficulty, setDifficulty] = useState<DifficultyLevel>(
    editingExam?.difficulty ?? 'medium'
  );
  const [customDifficultyNote, setCustomDifficultyNote] = useState('');
  const [questionCount, setQuestionCount] = useState(
    editingExam?.questions.length ?? 20
  );
  const [totalScore, setTotalScore] = useState(
    editingExam?.totalScore ?? (mode === 'manual' ? 1 : 20)
  );
  const [passingScore, setPassingScore] = useState(
    editingExam?.passingScore ?? (mode === 'manual' ? 1 : 10)
  );
  const [durationMinutes, setDurationMinutes] = useState(
    editingExam?.durationMinutes ?? 45
  );
  const [startDate, setStartDate] = useState(
    editingExam?.startDate ? editingExam.startDate.slice(0, 16) : ''
  );
  const [endDate, setEndDate] = useState(
    editingExam?.endDate ? editingExam.endDate.slice(0, 16) : ''
  );
  const [maxAttempts, setMaxAttempts] = useState(editingExam?.maxAttempts ?? 1);
  const [randomizeQuestions, setRandomizeQuestions] = useState(
    editingExam?.randomizeQuestions ?? false
  );
  const [randomizeOptions, setRandomizeOptions] = useState(
    editingExam?.randomizeOptions ?? false
  );
  const [showAnswersAfterSubmit, setShowAnswersAfterSubmit] = useState(
    editingExam?.showAnswersAfterSubmit ?? true
  );
  const [resultsReleased, setResultsReleased] = useState(
    editingExam?.resultsReleased ?? true
  );
  const [formViewMode, setFormViewMode] = useState<'all_in_one' | 'one_by_one'>(
    editingExam?.formViewMode ?? 'all_in_one'
  );

  const [selectedQuestionTypes, setSelectedQuestionTypes] = useState<QuestionType[]>([
    'multiple_choice',
    'true_false',
    'short_answer',
  ]);
  const [outputLanguage, setOutputLanguage] = useState<LanguageCode>(lang);

  const [questions, setQuestions] = useState<ExamQuestion[]>(
    editingExam?.questions ??
      (mode === 'manual'
        ? [
            {
              id: `q_init_${Date.now()}`,
              orderIndex: 1,
              type: 'multiple_choice',
              questionText: '',
              options: [
                { id: 'A', label: 'A', text: '' },
                { id: 'B', label: 'B', text: '' },
                { id: 'C', label: 'C', text: '' },
                { id: 'D', label: 'D', text: '' },
              ],
              correctAnswer: 'A',
              acceptableAnswers: [],
              explanation: '',
              difficulty: 'medium',
              topic: '',
              points: 1,
              sourceReference: '',
            },
          ]
        : [])
  );

  const [generating, setGenerating] = useState(false);
  const [regeneratingId, setRegeneratingId] = useState<string | null>(null);
  const [uploadingTarget, setUploadingTarget] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const questionTextareaRefs = useRef<Record<string, HTMLTextAreaElement | null>>({});

  useEffect(() => {
    if (initialMaterialId && !selectedMaterialIds.includes(initialMaterialId)) {
      setSelectedMaterialIds([initialMaterialId]);
    }
  }, [initialMaterialId]);

  const toggleMaterial = (id: string) => {
    setSelectedMaterialIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleQuestionType = (qt: QuestionType) => {
    setSelectedQuestionTypes((prev) => {
      if (prev.includes(qt)) {
        return prev.length > 1 ? prev.filter((x) => x !== qt) : prev;
      }
      return [...prev, qt];
    });
  };

  const handleGenerate = async () => {
    if (selectedMaterialIds.length === 0) {
      setError(
        isTh
          ? 'กรุณาเลือกเอกสารอย่างน้อย 1 ฉบับเพื่อให้ AI ออกข้อสอบจากเนื้อหาจริง'
          : 'Please select at least one source document before generating questions.'
      );
      return;
    }
    setError(null);
    setSuccessMsg(null);
    setGenerating(true);

    try {
      const data = await apiRequest<{ questions: ExamQuestion[]; provider: string; model: string }>(
        '/api/ai/generate-exam',
        {
          method: 'POST',
          body: JSON.stringify({
            materialIds: selectedMaterialIds,
            examTitle: title,
            subjectId,
            difficulty,
            customDifficultyNote: difficulty === 'custom' ? customDifficultyNote : undefined,
            questionCount: Number(questionCount),
            totalScore: Number(totalScore),
            questionTypes: selectedQuestionTypes,
            language: outputLanguage,
          }),
        }
      );
      setQuestions(data.questions);
      setSuccessMsg(
        isTh
          ? `AI สร้างข้อสอบจำนวน ${data.questions.length} ข้อเรียบร้อยแล้ว กรุณาตรวจสอบและแก้ไขก่อนเผยแพร่`
          : `Generated ${data.questions.length} questions using ${data.provider}. Review and edit before publishing.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate questions');
    } finally {
      setGenerating(false);
    }
  };

  const handleRegenerateSingle = async (q: ExamQuestion) => {
    if (selectedMaterialIds.length === 0) {
      setError(
        isTh ? 'กรุณาเลือกเอกสารต้นฉบับอย่างน้อย 1 ฉบับ' : 'Select at least one source material.'
      );
      return;
    }
    setRegeneratingId(q.id);
    setError(null);
    try {
      const data = await apiRequest<{ question: ExamQuestion }>('/api/ai/regenerate-question', {
        method: 'POST',
        body: JSON.stringify({
          materialIds: selectedMaterialIds,
          subjectId,
          language: outputLanguage,
          existingQuestion: q,
          otherQuestions: questions.filter((item) => item.id !== q.id),
        }),
      });
      setQuestions((prev) => prev.map((item) => (item.id === q.id ? data.question : item)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Regeneration failed');
    } finally {
      setRegeneratingId(null);
    }
  };

  const updateQuestionField = <K extends keyof ExamQuestion>(
    id: string,
    field: K,
    value: ExamQuestion[K]
  ) => {
    setQuestions((prev) =>
      prev.map((q) => (q.id === id ? { ...q, [field]: value } : q))
    );
  };

  const addBlankQuestion = () => {
    setQuestions((prev) => [
      ...prev,
      {
        id: `q_man_${Date.now()}_${prev.length + 1}`,
        orderIndex: prev.length + 1,
        type: 'multiple_choice',
        questionText: '',
        options: [
          { id: 'A', label: 'A', text: '' },
          { id: 'B', label: 'B', text: '' },
          { id: 'C', label: 'C', text: '' },
          { id: 'D', label: 'D', text: '' },
        ],
        correctAnswer: 'A',
        acceptableAnswers: [],
        explanation: '',
        difficulty: 'medium',
        topic: '',
        points: 1,
        sourceReference: '',
      },
    ]);
  };

  const removeQuestion = (id: string) => {
    setQuestions((prev) =>
      prev
        .filter((q) => q.id !== id)
        .map((q, idx) => ({ ...q, orderIndex: idx + 1 }))
    );
  };

  const handleHighlightSelection = (qId: string, color: HighlightColor) => {
    const textarea = questionTextareaRefs.current[qId];
    const targetQ = questions.find((q) => q.id === qId);
    if (!textarea || !targetQ) return;

    const start = textarea.selectionStart ?? 0;
    const end = textarea.selectionEnd ?? 0;
    const { nextText, wrapped } = applyHighlightMarkup(targetQ.questionText, start, end, color);
    if (!wrapped) {
      setError(
        isTh
          ? 'กรุณาลากคลุมข้อความในช่องคำถามก่อนกดปุ่มไฮไลต์'
          : 'Please highlight/select a phrase in the question text first.'
      );
      return;
    }
    setError(null);
    updateQuestionField(qId, 'questionText', nextText);
  };

  const handleUploadQuestionImage = async (
    file: File,
    targetKey: string,
    onSuccess: (imageUrl: string) => void
  ) => {
    setUploadingTarget(targetKey);
    setError(null);
    try {
      const formData = new FormData();
      formData.append('image', file);
      const data = await apiRequest<{ imageUrl: string }>('/api/exams/images', {
        method: 'POST',
        body: formData,
      });
      onSuccess(data.imageUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Image upload failed');
    } finally {
      setUploadingTarget(null);
    }
  };

  const handleSaveExam = async (publishStatus: 'draft' | 'published') => {
    if (!title.trim()) {
      setError(isTh ? 'กรุณาระบุชื่อชุดข้อสอบ' : 'Please enter an examination name.');
      return;
    }
    if (questions.length === 0 || questions.some((q) => !q.questionText.trim())) {
      setError(
        isTh
          ? 'ต้องมีข้อสอบอย่างน้อย 1 ข้อ และทุกข้อต้องมีคำถาม'
          : 'Please include at least 1 question with non-empty question text.'
      );
      return;
    }

    setSaving(true);
    setError(null);
    setSuccessMsg(null);

    const payload = {
      title: title.trim(),
      description,
      instructions,
      subjectId,
      classIds: selectedClassIds,
      difficulty,
      totalScore: Number(totalScore),
      passingScore: Number(passingScore),
      durationMinutes: Number(durationMinutes),
      startDate: startDate ? new Date(startDate).toISOString() : null,
      endDate: endDate ? new Date(endDate).toISOString() : null,
      maxAttempts: Number(maxAttempts),
      randomizeQuestions,
      randomizeOptions,
      showAnswersAfterSubmit,
      resultsReleased,
      status: publishStatus,
      formViewMode,
      sourceMaterialIds: selectedMaterialIds,
      questions,
    };

    try {
      if (editingExam) {
        await apiRequest(`/api/exams/${editingExam.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      } else {
        await apiRequest('/api/exams', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      setSuccessMsg(
        publishStatus === 'published'
          ? isTh
            ? 'บันทึกและเผยแพร่ข้อสอบให้นักเรียนเรียบร้อยแล้ว'
            : 'Examination saved and published to students!'
          : isTh
          ? 'บันทึกฉบับร่างเรียบร้อยแล้ว'
          : 'Examination draft saved!'
      );
      await onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save examination');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {mode === 'ai' && aiStatus && !aiStatus.activeConfigured && (
        <div
          role="alert"
          className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 flex items-start gap-3"
        >
          <AlertTriangle className="w-5 h-5 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
          <div className="text-xs sm:text-sm text-amber-900 dark:text-amber-200">
            <strong>
              {isTh ? 'AI ยังไม่พร้อมใช้งาน: ' : 'AI Not Configured: '}
            </strong>
            {isTh
              ? `กรุณาตั้งค่า API Key สำหรับ ${aiStatus.activeProvider} ในตัวแปรสภาพแวดล้อมของเซิร์ฟเวอร์ หรือสร้างข้อสอบด้วยตนเองด้านล่าง`
              : `Configure server credentials for ${aiStatus.activeProvider}, or build questions manually below.`}
          </div>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="p-3.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-sm text-red-700 dark:text-red-300"
        >
          {error}
        </div>
      )}

      {successMsg && (
        <div
          role="status"
          className="p-3.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-sm text-emerald-800 dark:text-emerald-200 flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Step 1: Source Materials Selection (for AI Mode) */}
      {mode === 'ai' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              {isTh
                ? 'ขั้นที่ 1: เลือกเอกสารบทเรียนต้นฉบับสำหรับ AI'
                : 'Step 1: Select Source Learning Materials'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {isTh
                ? 'AI จะสร้างคำถามจากเนื้อหาจริงในเอกสารที่เลือกเท่านั้น'
                : 'Questions and answers will be strictly grounded in your selected documents.'}
            </p>
          </div>

          {materials.length === 0 ? (
            <p className="text-xs text-slate-500">
              {isTh
                ? 'ยังไม่มีไฟล์เอกสารในคลัง กรุณาอัปโหลดไฟล์ก่อน'
                : 'No uploaded materials available yet.'}
            </p>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {materials.map((mat) => {
                const checked = selectedMaterialIds.includes(mat.id);
                return (
                  <label
                    key={mat.id}
                    className={`flex items-start gap-3 p-3.5 rounded-lg border cursor-pointer transition-colors ${
                      checked
                        ? 'border-blue-600 bg-blue-50/60 dark:bg-blue-950/30'
                        : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleMaterial(mat.id)}
                      className="mt-1"
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 dark:text-white truncate">
                        {mat.title}
                      </div>
                      <div className="text-xs text-slate-500">
                        {mat.extension.replace('.', '').toUpperCase()} ·{' '}
                        {mat.aiAnalysis
                          ? isTh
                            ? 'วิเคราะห์ AI แล้ว'
                            : 'AI Analyzed'
                          : isTh
                          ? 'สกัดข้อความแล้ว'
                          : 'Extracted'}
                      </div>
                    </div>
                  </label>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Step 2: Examination Settings */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
          {mode === 'ai'
            ? isTh
              ? 'ขั้นที่ 2: ตั้งค่าชุดข้อสอบและพารามิเตอร์ AI'
              : 'Step 2: Examination & AI Configuration'
            : isTh
            ? 'รายละเอียดและการตั้งค่าชุดข้อสอบ'
            : 'Examination Settings'}
        </h2>

        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div className="sm:col-span-2">
            <label htmlFor="exam-title" className="block text-xs font-medium mb-1">
              {isTh ? 'ชื่อชุดข้อสอบ' : 'Examination Name'}
            </label>
            <input
              id="exam-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={isTh ? 'เช่น แบบทดสอบกลางภาควิชาวิทยาศาสตร์' : 'e.g. Science Midterm Test'}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>

          <div>
            <label htmlFor="exam-subject" className="block text-xs font-medium mb-1">
              {isTh ? 'รายวิชา' : 'Subject'}
            </label>
            <select
              id="exam-subject"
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
            <label htmlFor="exam-class" className="block text-xs font-medium mb-1">
              {isTh ? 'ห้องเรียนที่เข้าสอบ' : 'Target Class'}
            </label>
            <select
              id="exam-class"
              value={selectedClassIds[0] ?? 'ALL'}
              onChange={(e) =>
                setSelectedClassIds(e.target.value === 'ALL' ? [] : [e.target.value])
              }
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="ALL">{isTh ? 'ทุกห้องเรียน' : 'All Classes'}</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.gradeLevel})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="exam-difficulty" className="block text-xs font-medium mb-1">
              {isTh ? 'ระดับความยาก' : 'Difficulty'}
            </label>
            <select
              id="exam-difficulty"
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value as DifficultyLevel)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              {ALL_DIFFICULTIES.map((d) => (
                <option key={d} value={d}>
                  {labelDifficulty(d, lang)}
                </option>
              ))}
            </select>
          </div>

          {difficulty === 'custom' && (
            <div>
              <label htmlFor="exam-custom-diff" className="block text-xs font-medium mb-1">
                {isTh ? 'ระบุระดับความยากเอง' : 'Custom Difficulty Note'}
              </label>
              <input
                id="exam-custom-diff"
                type="text"
                value={customDifficultyNote}
                onChange={(e) => setCustomDifficultyNote(e.target.value)}
                placeholder={isTh ? 'เช่น เน้นวิเคราะห์ระดับ ม.ปลาย' : 'e.g. AP level analysis'}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          )}

          {mode === 'ai' && (
            <div>
              <label htmlFor="exam-qcount" className="block text-xs font-medium mb-1">
                {isTh ? 'จำนวนข้อที่ต้องการสร้าง' : 'Number of Questions'}
              </label>
              <input
                id="exam-qcount"
                type="number"
                min={1}
                max={60}
                value={questionCount}
                onChange={(e) => setQuestionCount(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums"
              />
            </div>
          )}

          <div>
            <label htmlFor="exam-total-score" className="block text-xs font-medium mb-1">
              {isTh ? 'คะแนนเต็ม' : 'Total Score'}
            </label>
            <input
              id="exam-total-score"
              type="number"
              min={1}
              max={1000}
              value={totalScore}
              onChange={(e) => setTotalScore(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums"
            />
            {questions.length > 0 && (
              <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
                {isTh
                  ? `รวมคะแนนจากข้อสอบ: ${questions.reduce((acc, q) => acc + (Number(q.points) || 0), 0)} คะแนน`
                  : `Sum of questions: ${questions.reduce((acc, q) => acc + (Number(q.points) || 0), 0)} pts`}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="exam-passing-score" className="block text-xs font-medium mb-1">
              {isTh ? 'เกณฑ์คะแนนผ่าน' : 'Passing Score'}
            </label>
            <input
              id="exam-passing-score"
              type="number"
              min={0}
              max={1000}
              value={passingScore}
              onChange={(e) => setPassingScore(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums"
            />
          </div>

          <div>
            <label htmlFor="exam-duration" className="block text-xs font-medium mb-1">
              {isTh ? 'เวลาสอบ (นาที)' : 'Duration (minutes)'}
            </label>
            <input
              id="exam-duration"
              type="number"
              min={1}
              max={360}
              value={durationMinutes}
              onChange={(e) => setDurationMinutes(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums"
            />
          </div>

          <div>
            <label htmlFor="exam-attempts" className="block text-xs font-medium mb-1">
              {isTh ? 'จำนวนครั้งที่เข้าสอบได้' : 'Max Attempts'}
            </label>
            <input
              id="exam-attempts"
              type="number"
              min={1}
              max={20}
              value={maxAttempts}
              onChange={(e) => setMaxAttempts(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums"
            />
          </div>

          <div>
            <label htmlFor="exam-start" className="block text-xs font-medium mb-1">
              {isTh ? 'วันเวลาเริ่มสอบ (ไม่บังคับ)' : 'Start Date (Optional)'}
            </label>
            <input
              id="exam-start"
              type="datetime-local"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>

          <div>
            <label htmlFor="exam-end" className="block text-xs font-medium mb-1">
              {isTh ? 'วันเวลาปิดสอบ (ไม่บังคับ)' : 'End Date (Optional)'}
            </label>
            <input
              id="exam-end"
              type="datetime-local"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="exam-desc" className="block text-xs font-medium mb-1">
              {isTh ? 'คำอธิบายชุดข้อสอบ' : 'Description'}
            </label>
            <textarea
              id="exam-desc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <div>
            <label htmlFor="exam-inst" className="block text-xs font-medium mb-1">
              {isTh ? 'คำชี้แจงสำหรับผู้เข้าสอบ' : 'Student Instructions'}
            </label>
            <textarea
              id="exam-inst"
              rows={2}
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-5 text-xs">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={randomizeQuestions}
              onChange={(e) => setRandomizeQuestions(e.target.checked)}
            />
            <span>{isTh ? 'สลับลำดับข้อสอบ' : 'Randomize Question Order'}</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={randomizeOptions}
              onChange={(e) => setRandomizeOptions(e.target.checked)}
            />
            <span>{isTh ? 'สลับลำดับตัวเลือก' : 'Randomize Answer Order'}</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={showAnswersAfterSubmit}
              onChange={(e) => setShowAnswersAfterSubmit(e.target.checked)}
            />
            <span>{isTh ? 'แสดงเฉลยหลังส่งข้อสอบ' : 'Show Answers After Submission'}</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={resultsReleased}
              onChange={(e) => setResultsReleased(e.target.checked)}
            />
            <span>{isTh ? 'เปิดเผยผลคะแนนทันที' : 'Release Results to Students'}</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <span className="text-slate-600 dark:text-slate-300">
              {isTh ? 'รูปแบบหน้าสอบ:' : 'Test Layout:'}
            </span>
            <select
              value={formViewMode}
              onChange={(e) =>
                setFormViewMode(e.target.value as 'all_in_one' | 'one_by_one')
              }
              className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="all_in_one">
                {isTh ? 'แบบฟอร์ม Google Forms (ทุกข้อในหน้าเดียว)' : 'Google Forms Style (All Questions)'}
              </option>
              <option value="one_by_one">
                {isTh ? 'แสดงทีละข้อ' : 'One Question at a Time'}
              </option>
            </select>
          </label>
        </div>

        {mode === 'ai' && (
          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                {isTh ? 'รูปแบบคำถามที่ต้องการให้ AI สร้าง' : 'Question Types to Generate'}
              </div>
              <div className="flex items-center gap-2 text-xs">
                <span>{isTh ? 'ภาษาข้อสอบ:' : 'Exam Language:'}</span>
                <select
                  value={outputLanguage}
                  onChange={(e) => setOutputLanguage(e.target.value as LanguageCode)}
                  className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="th">ภาษาไทย (Thai)</option>
                  <option value="en">English</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {ALL_QUESTION_TYPES.map((qt) => {
                const active = selectedQuestionTypes.includes(qt);
                return (
                  <button
                    key={qt}
                    type="button"
                    onClick={() => toggleQuestionType(qt)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                      active
                        ? 'bg-[#0F294A] text-white border-[#0F294A]'
                        : 'bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    {labelQuestionType(qt, lang)}
                  </button>
                );
              })}
            </div>

            <div className="pt-2 flex justify-end">
              <button
                type="button"
                disabled={generating}
                onClick={handleGenerate}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold bg-blue-700 hover:bg-blue-800 text-white rounded-lg transition-colors disabled:opacity-50"
              >
                <Sparkles className="w-4 h-4" />
                <span>
                  {generating
                    ? isTh
                      ? `AI กำลังสร้างข้อสอบ ${questionCount} ข้อ...`
                      : `Generating ${questionCount} Questions...`
                    : isTh
                    ? `สร้างข้อสอบด้วย AI (${questionCount} ข้อ)`
                    : `Generate ${questionCount} Questions with AI`}
                </span>
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Step 3: Question Review, Editing & Teacher Approval */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              {isTh
                ? `ตรวจสอบและแก้ไขข้อสอบ (${questions.length} ข้อ)`
                : `Review & Edit Questions (${questions.length})`}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {isTh
                ? 'ครูผู้สอนต้องตรวจสอบและอนุมัติก่อนเผยแพร่ข้อสอบให้นักเรียน'
                : 'Teacher review and explicit approval are required prior to publishing.'}
            </p>
          </div>
          <button
            type="button"
            onClick={addBlankQuestion}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{isTh ? 'เพิ่มคำถามเอง' : 'Add Question'}</span>
          </button>
        </div>

        {questions.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-500 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
            {isTh
              ? 'ยังไม่มีข้อสอบ กด "สร้างข้อสอบด้วย AI" หรือ "เพิ่มคำถามเอง"'
              : 'No questions yet. Generate with AI or add a manual question.'}
          </div>
        ) : (
          <div className="space-y-4">
            {questions.map((q, index) => (
              <div
                key={q.id}
                className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-mono font-bold text-[#0F294A] dark:text-blue-400">
                      #{index + 1}
                    </span>
                    <select
                      value={q.type}
                      onChange={(e) => {
                        const nextType = e.target.value as QuestionType;
                        setQuestions((prev) =>
                          prev.map((item) => {
                            if (item.id !== q.id) return item;
                            const nextPairs =
                              nextType === 'matching' && (!item.matchingPairs || item.matchingPairs.length === 0)
                                ? [
                                    { left: '', right: '' },
                                    { left: '', right: '' },
                                  ]
                                : item.matchingPairs;
                            return { ...item, type: nextType, matchingPairs: nextPairs };
                          })
                        );
                      }}
                      aria-label={`Question ${index + 1} type`}
                      className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                    >
                      {ALL_QUESTION_TYPES.map((qt) => (
                        <option key={qt} value={qt}>
                          {labelQuestionType(qt, lang)}
                        </option>
                      ))}
                    </select>
                    <span className="text-slate-500">·</span>
                    <input
                      type="text"
                      value={q.topic}
                      onChange={(e) => updateQuestionField(q.id, 'topic', e.target.value)}
                      placeholder={isTh ? 'หัวข้อ' : 'Topic'}
                      className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 w-36"
                    />
                    <span className="text-slate-500">·</span>
                    <label className="inline-flex items-center gap-1">
                      <span>{isTh ? 'คะแนน' : 'Pts'}</span>
                      <input
                        type="number"
                        min={0.5}
                        step={0.5}
                        value={q.points}
                        onChange={(e) =>
                          updateQuestionField(q.id, 'points', Number(e.target.value))
                        }
                        className="w-16 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 tabular-nums"
                      />
                    </label>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {selectedMaterialIds.length > 0 && (
                      <button
                        type="button"
                        disabled={regeneratingId === q.id}
                        onClick={() => handleRegenerateSingle(q)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40"
                      >
                        <RefreshCw
                          className={`w-3 h-3 ${regeneratingId === q.id ? 'animate-spin' : ''}`}
                        />
                        <span>{isTh ? 'สร้างข้อนี้ใหม่' : 'Regenerate'}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => removeQuestion(q.id)}
                      aria-label={`Remove question ${index + 1}`}
                      className="p-1.5 rounded border border-red-200 dark:border-red-900 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="block text-xs font-medium">
                      {isTh ? 'คำถาม' : 'Question Text'}
                    </label>
                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      <span className="inline-flex items-center gap-1 text-slate-500">
                        <Highlighter className="w-3.5 h-3.5" />
                        {isTh ? 'ไฮไลต์คำสำคัญ:' : 'Highlight:'}
                      </span>
                      {(
                        [
                          { color: 'yellow', label: isTh ? 'เหลือง' : 'Yellow', dot: 'bg-amber-300' },
                          { color: 'blue', label: isTh ? 'ฟ้า' : 'Blue', dot: 'bg-sky-300' },
                          { color: 'green', label: isTh ? 'เขียว' : 'Green', dot: 'bg-emerald-300' },
                          { color: 'pink', label: isTh ? 'ชมพู' : 'Pink', dot: 'bg-rose-300' },
                        ] as const
                      ).map((swatch) => (
                        <button
                          key={swatch.color}
                          type="button"
                          onClick={() => handleHighlightSelection(q.id, swatch.color)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <span className={`w-2.5 h-2.5 rounded-full ${swatch.dot}`} />
                          <span>{swatch.label}</span>
                        </button>
                      ))}
                      {q.questionText.includes('==') && (
                        <button
                          type="button"
                          onClick={() =>
                            updateQuestionField(q.id, 'questionText', stripHighlightMarkup(q.questionText))
                          }
                          className="px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          {isTh ? 'ล้างไฮไลต์' : 'Clear'}
                        </button>
                      )}
                    </div>
                  </div>
                  <textarea
                    ref={(el) => {
                      questionTextareaRefs.current[q.id] = el;
                    }}
                    rows={2}
                    value={q.questionText}
                    onChange={(e) => updateQuestionField(q.id, 'questionText', e.target.value)}
                    placeholder={
                      isTh
                        ? 'พิมพ์คำถาม... (ลากคลุมข้อความแล้วกดสีด้านบนเพื่อไฮไลต์)'
                        : 'Enter question... (select text and click a highlight color above)'
                    }
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                  {q.questionText.includes('==') && (
                    <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs">
                      <span className="text-slate-400 mr-2">
                        {isTh ? 'ตัวอย่างการแสดงผล:' : 'Preview:'}
                      </span>
                      <HighlightedText text={q.questionText} />
                    </div>
                  )}
                </div>

                {/* Question Image Attachment (Google Forms Style) */}
                <div className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                      <ImagePlus className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                      <span className="font-medium">
                        {isTh ? 'รูปภาพประกอบคำถาม (JPG/PNG)' : 'Question Image (Optional)'}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
                        <ImagePlus className="w-3.5 h-3.5" />
                        <span>
                          {uploadingTarget === `q_${q.id}`
                            ? isTh
                              ? 'กำลังอัปโหลด...'
                              : 'Uploading...'
                            : q.imageUrl
                            ? isTh
                              ? 'เปลี่ยนรูปภาพ'
                              : 'Replace Image'
                            : isTh
                            ? 'เพิ่มรูปภาพ'
                            : 'Add Image'}
                        </span>
                        <input
                          type="file"
                          accept=".jpg,.jpeg,.png,image/jpeg,image/png"
                          className="sr-only"
                          aria-label={`Upload image for question ${index + 1}`}
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) {
                              handleUploadQuestionImage(file, `q_${q.id}`, (url) =>
                                updateQuestionField(q.id, 'imageUrl', url)
                              );
                            }
                            e.target.value = '';
                          }}
                        />
                      </label>
                      {q.imageUrl && (
                        <button
                          type="button"
                          onClick={() => {
                            updateQuestionField(q.id, 'imageUrl', undefined);
                            updateQuestionField(q.id, 'imageCaption', undefined);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-lg border border-red-200 dark:border-red-900 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>{isTh ? 'ลบรูป' : 'Remove'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                  {q.imageUrl && (
                    <div className="flex flex-col sm:flex-row sm:items-start gap-3">
                      <AuthenticatedImage
                        src={q.imageUrl}
                        alt={`Question ${index + 1} attachment`}
                        className="max-h-40 rounded-lg border border-slate-200 dark:border-slate-700 object-contain"
                      />
                      <input
                        type="text"
                        value={q.imageCaption ?? ''}
                        onChange={(e) => updateQuestionField(q.id, 'imageCaption', e.target.value)}
                        placeholder={isTh ? 'คำอธิบายใต้ภาพ (ไม่บังคับ)' : 'Image caption (optional)'}
                        className="flex-1 px-2.5 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                      />
                    </div>
                  )}
                </div>

                {q.type === 'multiple_choice' && (
                  <div className="grid sm:grid-cols-2 gap-2.5">
                    {q.options.map((opt, oIdx) => (
                      <div key={opt.id} className="space-y-1.5">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-semibold w-5">{opt.label}</span>
                          <input
                            type="text"
                            value={opt.text}
                            onChange={(e) => {
                              const updatedOpts = q.options.map((o, i) =>
                                i === oIdx ? { ...o, text: e.target.value } : o
                              );
                              updateQuestionField(q.id, 'options', updatedOpts);
                            }}
                            className="flex-1 px-2.5 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                          />
                          <label
                            title={isTh ? 'เพิ่มรูปในตัวเลือก' : 'Add option image'}
                            className="p-1.5 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer text-slate-500"
                          >
                            <ImagePlus className="w-3.5 h-3.5" />
                            <input
                              type="file"
                              accept=".jpg,.jpeg,.png,image/jpeg,image/png"
                              className="sr-only"
                              aria-label={`Upload image for question ${index + 1} option ${opt.label}`}
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (file) {
                                  handleUploadQuestionImage(file, `q_${q.id}_${opt.id}`, (url) => {
                                    const updatedOpts = q.options.map((o, i) =>
                                      i === oIdx ? { ...o, imageUrl: url } : o
                                    );
                                    updateQuestionField(q.id, 'options', updatedOpts);
                                  });
                                }
                                e.target.value = '';
                              }}
                            />
                          </label>
                        </div>
                        {opt.imageUrl && (
                          <div className="pl-7 flex items-center gap-2">
                            <AuthenticatedImage
                              src={opt.imageUrl}
                              alt={`Option ${opt.label}`}
                              className="h-16 rounded border border-slate-200 dark:border-slate-700 object-contain"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const updatedOpts = q.options.map((o, i) =>
                                  i === oIdx ? { ...o, imageUrl: undefined } : o
                                );
                                updateQuestionField(q.id, 'options', updatedOpts);
                              }}
                              aria-label={`Remove option ${opt.label} image`}
                              className="p-1 text-red-600 hover:bg-red-50 rounded"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {q.type === 'matching' && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-slate-500">
                        {isTh ? 'คู่คำตอบที่ถูกต้อง (ซ้าย ↔ ขวา)' : 'Matching Pairs (Left ↔ Right)'}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          updateQuestionField(q.id, 'matchingPairs', [
                            ...(q.matchingPairs ?? []),
                            { left: '', right: '' },
                          ])
                        }
                        className="text-xs text-blue-700 dark:text-blue-400 hover:underline"
                      >
                        + {isTh ? 'เพิ่มคู่จับคู่' : 'Add Pair'}
                      </button>
                    </div>
                    {(q.matchingPairs ?? []).map((pair, pIdx) => (
                      <div key={pIdx} className="grid grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={pair.left}
                          placeholder={isTh ? `โจทย์ข้อ ${pIdx + 1}` : `Left item ${pIdx + 1}`}
                          onChange={(e) => {
                            const next = (q.matchingPairs ?? []).map((p, i) =>
                              i === pIdx ? { ...p, left: e.target.value } : p
                            );
                            updateQuestionField(q.id, 'matchingPairs', next);
                          }}
                          className="px-2.5 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                        />
                        <input
                          type="text"
                          value={pair.right}
                          placeholder={isTh ? `คำตอบคู่ที่ ${pIdx + 1}` : `Right match ${pIdx + 1}`}
                          onChange={(e) => {
                            const next = (q.matchingPairs ?? []).map((p, i) =>
                              i === pIdx ? { ...p, right: e.target.value } : p
                            );
                            updateQuestionField(q.id, 'matchingPairs', next);
                          }}
                          className="px-2.5 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                        />
                      </div>
                    ))}
                  </div>
                )}

                <div className="grid sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium mb-1">
                      {isTh ? 'เฉลย / แนวคำตอบ' : 'Correct Answer / Rubric'}
                    </label>
                    <input
                      type="text"
                      value={q.correctAnswer ?? ''}
                      onChange={(e) => updateQuestionField(q.id, 'correctAnswer', e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">
                      {isTh ? 'คำอธิบายเฉลย' : 'Explanation'}
                    </label>
                    <input
                      type="text"
                      value={q.explanation ?? ''}
                      onChange={(e) => updateQuestionField(q.id, 'explanation', e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">
                      {isTh ? 'อ้างอิงจากเอกสาร' : 'Source Reference'}
                    </label>
                    <input
                      type="text"
                      value={q.sourceReference}
                      onChange={(e) =>
                        updateQuestionField(q.id, 'sourceReference', e.target.value)
                      }
                      className="w-full px-2.5 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap justify-end gap-3">
          <button
            type="button"
            disabled={saving || questions.length === 0}
            onClick={() => handleSaveExam('draft')}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            <span>{t(lang, 'saveDraft')}</span>
          </button>
          <button
            type="button"
            disabled={saving || questions.length === 0}
            onClick={() => handleSaveExam('published')}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg bg-blue-700 hover:bg-blue-800 text-white disabled:opacity-50"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>{t(lang, 'publishExam')}</span>
          </button>
        </div>
      </section>
    </div>
  );
};
