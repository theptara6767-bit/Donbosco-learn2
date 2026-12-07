import React, { useEffect, useState } from 'react';
import {
  Bot,
  CheckCircle2,
  Copy,
  Edit3,
  FileText,
  PlusCircle,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { labelExamStatus, t } from '../i18n/translations';
import type {
  AiStatusResponse,
  Examination,
  LanguageCode,
  LearningMaterial,
  SchoolClass,
  Subject,
  UserProfile,
} from '../types';
import { AiDocumentReader } from './AiDocumentReader';
import { AiExamGenerator } from './AiExamGenerator';
import { HomeworkCenter } from './HomeworkCenter';
import { MaterialsCenter } from './MaterialsCenter';
import { ResultsAnalytics } from './ResultsAnalytics';

interface TeacherPortalProps {
  user: UserProfile;
  activeView: string;
  lang: LanguageCode;
  subjects: Subject[];
  classes: SchoolClass[];
  materials: LearningMaterial[];
  exams: Examination[];
  onSelectView: (view: string) => void;
  onRefreshCore: () => Promise<void>;
}

export const TeacherPortal: React.FC<TeacherPortalProps> = ({
  user,
  activeView,
  lang,
  subjects,
  classes,
  materials,
  exams,
  onSelectView,
  onRefreshCore,
}) => {
  const isTh = lang === 'th';

  const [aiStatus, setAiStatus] = useState<AiStatusResponse | null>(null);
  const [students, setStudents] = useState<UserProfile[]>([]);
  const [readerMaterialId, setReaderMaterialId] = useState<string | null>(null);
  const [examGenMaterialId, setExamGenMaterialId] = useState<string | null>(null);
  const [editingExam, setEditingExam] = useState<Examination | null>(null);
  const [resultsExamId, setResultsExamId] = useState<string | null>(exams[0]?.id ?? null);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    apiRequest<AiStatusResponse>('/api/ai/status')
      .then(setAiStatus)
      .catch(() => setAiStatus(null));
    apiRequest<{ users: UserProfile[] }>('/api/users')
      .then((res) => setStudents(res.users))
      .catch(() => setStudents([]));
  }, [activeView]);

  useEffect(() => {
    if (!resultsExamId && exams.length > 0) {
      setResultsExamId(exams[0].id);
    }
  }, [exams]);

  const handlePublishToggle = async (exam: Examination) => {
    const nextStatus = exam.status === 'published' ? 'closed' : 'published';
    await apiRequest(`/api/exams/${exam.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: nextStatus }),
    });
    await onRefreshCore();
    setFeedback(
      nextStatus === 'published'
        ? isTh
          ? `เผยแพร่ข้อสอบ "${exam.title}" แล้ว`
          : `Published "${exam.title}"`
        : isTh
        ? `ปิดรับข้อสอบ "${exam.title}" แล้ว`
        : `Closed "${exam.title}"`
    );
  };

  const handleDuplicateExam = async (exam: Examination) => {
    await apiRequest(`/api/exams/${exam.id}/duplicate`, { method: 'POST' });
    await onRefreshCore();
    setFeedback(isTh ? `คัดลอกชุดข้อสอบ "${exam.title}" แล้ว` : `Duplicated "${exam.title}"`);
  };

  const handleDeleteExam = async (exam: Examination) => {
    await apiRequest(`/api/exams/${exam.id}`, { method: 'DELETE' });
    await onRefreshCore();
  };

  const getSubjectName = (id: string) => {
    const s = subjects.find((item) => item.id === id);
    return s ? (isTh ? `${s.code} ${s.nameTh}` : `${s.code} ${s.nameEn}`) : id;
  };

  if (editingExam && activeView === 'edit_exam') {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-bold">
            {isTh ? 'แก้ไขชุดข้อสอบ:' : 'Edit Examination:'} {editingExam.title}
          </h2>
          <button
            type="button"
            onClick={() => {
              setEditingExam(null);
              onSelectView('exams');
            }}
            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700"
          >
            {isTh ? 'กลับไปรายการข้อสอบ' : 'Back to Exams'}
          </button>
        </div>
        <AiExamGenerator
          mode="edit"
          lang={lang}
          materials={materials}
          subjects={subjects}
          classes={classes}
          aiStatus={aiStatus}
          editingExam={editingExam}
          onSaved={async () => {
            await onRefreshCore();
            setEditingExam(null);
            onSelectView('exams');
          }}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {feedback && (
        <div
          role="status"
          className="p-3.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-sm text-emerald-800 dark:text-emerald-200"
        >
          {feedback}
        </div>
      )}

      {activeView === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { label: isTh ? 'เอกสารของฉัน / ทั้งหมด' : 'Learning Materials', val: materials.length },
              { label: isTh ? 'ชุดข้อสอบทั้งหมด' : 'My Examinations', val: exams.length },
              {
                label: isTh ? 'ข้อสอบที่เปิดสอบอยู่' : 'Published Exams',
                val: exams.filter((e) => e.status === 'published' || e.status === 'active').length,
              },
              { label: isTh ? 'นักเรียนในระบบ' : 'Students', val: students.length },
            ].map((kpi) => (
              <div
                key={kpi.label}
                className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
              >
                <div className="text-xs text-slate-500">{kpi.label}</div>
                <div className="mt-1.5 font-display text-2xl font-bold text-[#0F294A] dark:text-white tabular-nums">
                  {kpi.val}
                </div>
              </div>
            ))}
          </div>

          <div className="grid sm:grid-cols-3 gap-4">
            <button
              type="button"
              onClick={() => onSelectView('upload')}
              className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-blue-600 text-left space-y-2 transition-colors"
            >
              <Upload className="w-6 h-6 text-blue-700 dark:text-blue-400" />
              <div className="font-display text-base font-semibold">
                {t(lang, 'menuUpload')}
              </div>
              <p className="text-xs text-slate-500">
                {isTh
                  ? 'อัปโหลด PDF, DOCX, PPTX, TXT หรือภาพถ่าย'
                  : 'Upload PDF, DOCX, PPTX, TXT, or images'}
              </p>
            </button>

            <button
              type="button"
              onClick={() => onSelectView('ai_reader')}
              className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-blue-600 text-left space-y-2 transition-colors"
            >
              <Sparkles className="w-6 h-6 text-blue-700 dark:text-blue-400" />
              <div className="font-display text-base font-semibold">
                {t(lang, 'menuAiReader')}
              </div>
              <p className="text-xs text-slate-500">
                {isTh
                  ? 'ให้ AI อ่านและสรุปหัวข้อ คำนิยาม และวัตถุประสงค์'
                  : 'Analyze documents into structured summaries'}
              </p>
            </button>

            <button
              type="button"
              onClick={() => onSelectView('ai_exam')}
              className="p-5 rounded-xl bg-[#0F294A] text-white border border-[#0F294A] hover:bg-blue-900 text-left space-y-2 transition-colors"
            >
              <Bot className="w-6 h-6 text-amber-300" />
              <div className="font-display text-base font-semibold">
                {t(lang, 'menuAiExam')}
              </div>
              <p className="text-xs text-slate-200">
                {isTh
                  ? 'สร้างข้อสอบจากเอกสารจริง ตรวจสอบและแก้ไขได้ทุกข้อ'
                  : 'Generate grounded exams and edit before publishing'}
              </p>
            </button>
          </div>
        </div>
      )}

      {activeView === 'my_classes' && (
        <div className="grid lg:grid-cols-2 gap-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <h2 className="font-display text-base font-semibold">
              {isTh ? 'รายวิชาที่รับผิดชอบ / ทั้งหมด' : 'Subjects'}
            </h2>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {subjects.map((sub) => (
                <div key={sub.id} className="py-3">
                  <div className="font-medium text-sm">
                    {sub.code} · {isTh ? sub.nameTh : sub.nameEn}
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">{sub.description}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <h2 className="font-display text-base font-semibold">
              {isTh ? 'ห้องเรียนและจำนวนนักเรียน' : 'Classes & Student Roster'}
            </h2>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {classes.map((cls) => (
                <div key={cls.id} className="py-3 flex items-center justify-between">
                  <div>
                    <div className="font-medium text-sm">{cls.name}</div>
                    <div className="text-xs text-slate-500">{cls.gradeLevel}</div>
                  </div>
                  <div className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                    {cls.studentIds.length} {isTh ? 'คน' : 'students'}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {activeView === 'homework' && (
        <HomeworkCenter
          role="TEACHER"
          lang={lang}
          subjects={subjects}
          classes={classes}
          onRefresh={onRefreshCore}
        />
      )}

      {(activeView === 'materials' || activeView === 'upload') && (
        <MaterialsCenter
          role="TEACHER"
          lang={lang}
          materials={materials}
          subjects={subjects}
          classes={classes}
          initialUploadMode={activeView === 'upload'}
          onRefresh={onRefreshCore}
          onOpenInAiReader={(matId) => {
            setReaderMaterialId(matId);
            onSelectView('ai_reader');
          }}
        />
      )}

      {activeView === 'ai_reader' && (
        <AiDocumentReader
          lang={lang}
          materials={materials}
          subjects={subjects}
          aiStatus={aiStatus}
          selectedMaterialId={readerMaterialId}
          onSelectMaterialId={setReaderMaterialId}
          onRefresh={onRefreshCore}
          onProceedToExamGen={(matId) => {
            setExamGenMaterialId(matId);
            onSelectView('ai_exam');
          }}
        />
      )}

      {(activeView === 'ai_exam' || activeView === 'create_exam') && (
        <AiExamGenerator
          key={activeView}
          mode={activeView === 'ai_exam' ? 'ai' : 'manual'}
          lang={lang}
          materials={materials}
          subjects={subjects}
          classes={classes}
          aiStatus={aiStatus}
          initialMaterialId={examGenMaterialId}
          onSaved={async () => {
            await onRefreshCore();
            onSelectView('exams');
          }}
        />
      )}

      {activeView === 'exams' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-lg font-semibold">
              {isTh ? 'จัดการชุดข้อสอบ' : 'Manage Examinations'} ({exams.length})
            </h2>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => onSelectView('ai_exam')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-blue-700 hover:bg-blue-800 text-white rounded-lg"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{t(lang, 'menuAiExam')}</span>
              </button>
              <button
                type="button"
                onClick={() => onSelectView('create_exam')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <PlusCircle className="w-3.5 h-3.5" />
                <span>{t(lang, 'menuCreateExam')}</span>
              </button>
            </div>
          </div>

          {exams.length === 0 ? (
            <div className="py-12 text-center space-y-2 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
              <FileText className="w-8 h-8 mx-auto text-slate-400" />
              <p className="text-sm text-slate-500">
                {isTh ? 'ยังไม่มีชุดข้อสอบ สร้างด้วย AI หรือสร้างเองได้เลย' : 'No examinations yet.'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                    <th className="py-3 pr-4 font-medium">{isTh ? 'ชื่อชุดข้อสอบ' : 'Title'}</th>
                    <th className="py-3 px-3 font-medium">{isTh ? 'รายวิชา' : 'Subject'}</th>
                    <th className="py-3 px-3 font-medium">{isTh ? 'จำนวนข้อ / คะแนน' : 'Items / Points'}</th>
                    <th className="py-3 px-3 font-medium">{isTh ? 'สถานะ' : 'Status'}</th>
                    <th className="py-3 pl-3 font-medium text-right">{isTh ? 'จัดการ' : 'Actions'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {exams.map((ex) => (
                    <tr key={ex.id}>
                      <td className="py-3 pr-4">
                        <div className="font-medium text-slate-900 dark:text-white">{ex.title}</div>
                        <div className="text-xs text-slate-500 font-mono">
                          {ex.code} · {ex.durationMinutes} {isTh ? 'นาที' : 'min'}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-xs">{getSubjectName(ex.subjectId)}</td>
                      <td className="py-3 px-3 text-xs tabular-nums">
                        {ex.questions.length} {isTh ? 'ข้อ' : 'Q'} · {ex.totalScore}{' '}
                        {isTh ? 'คะแนน' : 'pts'}
                      </td>
                      <td className="py-3 px-3 text-xs font-medium">
                        {labelExamStatus(ex.effectiveStatus ?? ex.status, lang)}
                      </td>
                      <td className="py-3 pl-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handlePublishToggle(ex)}
                            className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border ${
                              ex.status === 'published'
                                ? 'border-amber-300 text-amber-800 dark:text-amber-300'
                                : 'border-emerald-300 text-emerald-800 dark:text-emerald-300'
                            }`}
                          >
                            {ex.status === 'published'
                              ? isTh
                                ? 'ปิดสอบ'
                                : 'Close'
                              : isTh
                              ? 'เผยแพร่'
                              : 'Publish'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingExam(ex);
                              onSelectView('edit_exam');
                            }}
                            aria-label={`${t(lang, 'edit')} ${ex.title}`}
                            className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDuplicateExam(ex)}
                            aria-label={`Duplicate ${ex.title}`}
                            className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setResultsExamId(ex.id);
                              onSelectView('results');
                            }}
                            aria-label={`Results for ${ex.title}`}
                            className="p-2 rounded-lg border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-400"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteExam(ex)}
                            aria-label={`${t(lang, 'delete')} ${ex.title}`}
                            className="p-2 rounded-lg border border-red-200 dark:border-red-900 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {activeView === 'results' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center gap-3">
            <label htmlFor="res-exam-select" className="text-xs font-semibold">
              {isTh ? 'เลือกชุดข้อสอบที่ต้องการดูผล:' : 'Select Examination:'}
            </label>
            <select
              id="res-exam-select"
              value={resultsExamId ?? ''}
              onChange={(e) => setResultsExamId(e.target.value)}
              className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              {exams.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  {ex.code} — {ex.title}
                </option>
              ))}
            </select>
          </div>

          {resultsExamId ? (
            <ResultsAnalytics
              examId={resultsExamId}
              lang={lang}
              onRefreshParent={onRefreshCore}
            />
          ) : (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center text-sm text-slate-500">
              {isTh ? 'ยังไม่มีข้อสอบสำหรับแสดงผล' : 'No examinations available.'}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
