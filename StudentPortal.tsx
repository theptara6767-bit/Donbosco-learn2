import React, { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ClipboardCheck, PlayCircle, Search } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { labelDifficulty, labelExamStatus, t } from '../i18n/translations';
import type {
  Examination,
  ExaminationAttempt,
  LanguageCode,
  LearningMaterial,
  SchoolClass,
  Subject,
  UserProfile,
} from '../types';
import { AuthenticatedImage } from './AuthenticatedImage';
import { ExamTaker } from './ExamTaker';
import { HighlightedText } from './HighlightedText';
import { HomeworkCenter } from './HomeworkCenter';
import { MaterialsCenter } from './MaterialsCenter';

interface StudentPortalProps {
  user: UserProfile;
  activeView: string;
  lang: LanguageCode;
  subjects: Subject[];
  classes: SchoolClass[];
  materials: LearningMaterial[];
  exams: Examination[];
  onSelectView: (view: string) => void;
  onRefreshCore: () => Promise<void>;
  onUserUpdated: (user: UserProfile) => void;
}

export const StudentPortal: React.FC<StudentPortalProps> = ({
  user,
  activeView,
  lang,
  subjects,
  classes,
  materials,
  exams,
  onSelectView,
  onRefreshCore,
  onUserUpdated,
}) => {
  const isTh = lang === 'th';

  const [myAttempts, setMyAttempts] = useState<ExaminationAttempt[]>([]);
  const [activeExamId, setActiveExamId] = useState<string | null>(null);
  const [searchExam, setSearchExam] = useState('');
  const [filterSub, setFilterSub] = useState('ALL');
  const [expandedAttemptId, setExpandedAttemptId] = useState<string | null>(null);

  // Profile fields
  const [fullName, setFullName] = useState(user.fullName);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [profileMsg, setProfileMsg] = useState<string | null>(null);
  const [profileErr, setProfileErr] = useState<string | null>(null);

  const loadAttempts = async () => {
    try {
      const res = await apiRequest<{ attempts: ExaminationAttempt[] }>('/api/attempts/my');
      setMyAttempts(res.attempts);
    } catch {
      setMyAttempts([]);
    }
  };

  useEffect(() => {
    loadAttempts();
  }, [activeView]);

  const completedAttempts = useMemo(
    () => myAttempts.filter((a) => a.status === 'submitted' || a.status === 'graded'),
    [myAttempts]
  );

  const releasedAttempts = useMemo(
    () => completedAttempts.filter((a) => a.resultsReleased && a.percentage !== null),
    [completedAttempts]
  );

  const avgScore = useMemo(() => {
    if (releasedAttempts.length === 0) return 0;
    const sum = releasedAttempts.reduce((acc, a) => acc + (a.percentage ?? 0), 0);
    return Number((sum / releasedAttempts.length).toFixed(1));
  }, [releasedAttempts]);

  const filteredExams = useMemo(() => {
    const q = searchExam.trim().toLowerCase();
    return exams.filter((ex) => {
      if (filterSub !== 'ALL' && ex.subjectId !== filterSub) return false;
      if (!q) return true;
      return (
        ex.title.toLowerCase().includes(q) ||
        ex.code.toLowerCase().includes(q) ||
        ex.description.toLowerCase().includes(q)
      );
    });
  }, [exams, searchExam, filterSub]);

  const getSubjectName = (id: string) => {
    const s = subjects.find((item) => item.id === id);
    return s ? (isTh ? `${s.code} · ${s.nameTh}` : `${s.code} · ${s.nameEn}`) : id;
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileMsg(null);
    setProfileErr(null);
    try {
      const res = await apiRequest<{ user: UserProfile }>('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          fullName,
          currentPassword: newPassword ? currentPassword : undefined,
          newPassword: newPassword || undefined,
        }),
      });
      onUserUpdated(res.user);
      setCurrentPassword('');
      setNewPassword('');
      setProfileMsg(isTh ? 'บันทึกข้อมูลส่วนตัวเรียบร้อยแล้ว' : 'Profile updated successfully.');
    } catch (err) {
      setProfileErr(err instanceof Error ? err.message : 'Update failed');
    }
  };

  if (activeExamId) {
    return (
      <ExamTaker
        examId={activeExamId}
        lang={lang}
        onFinishExit={async () => {
          setActiveExamId(null);
          await loadAttempts();
          await onRefreshCore();
          onSelectView('my_results');
        }}
      />
    );
  }

  return (
    <div className="space-y-6">
      {activeView === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              {
                label: isTh ? 'ข้อสอบที่เปิดสอบ' : 'Available Exams',
                val: exams.filter((e) => (e.effectiveStatus ?? e.status) === 'active').length,
              },
              {
                label: isTh ? 'สอบเสร็จแล้ว' : 'Completed Exams',
                val: completedAttempts.length,
              },
              {
                label: isTh ? 'คะแนนเฉลี่ยของฉัน' : 'My Average',
                val: `${avgScore}%`,
              },
              {
                label: isTh ? 'สื่อการเรียนที่เข้าถึงได้' : 'Materials',
                val: materials.length,
              },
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

          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-semibold">
                {isTh ? 'การสอบที่เปิดให้เข้าสอบขณะนี้' : 'Active Examinations'}
              </h2>
              <button
                type="button"
                onClick={() => onSelectView('available_exams')}
                className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline"
              >
                {isTh ? 'ดูทั้งหมด' : 'View All'}
              </button>
            </div>
            {exams.filter((e) => (e.effectiveStatus ?? e.status) === 'active').length === 0 ? (
              <p className="text-sm text-slate-500 py-6 text-center">
                {isTh ? 'ยังไม่มีข้อสอบที่เปิดสอบในขณะนี้' : 'No active examinations right now.'}
              </p>
            ) : (
              <div className="grid md:grid-cols-2 gap-4">
                {exams
                  .filter((e) => (e.effectiveStatus ?? e.status) === 'active')
                  .slice(0, 4)
                  .map((ex) => (
                    <div
                      key={ex.id}
                      className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4"
                    >
                      <div className="min-w-0">
                        <div className="text-xs text-slate-500">{getSubjectName(ex.subjectId)}</div>
                        <div className="font-semibold text-sm truncate mt-0.5">{ex.title}</div>
                        <div className="text-xs text-slate-500 mt-1 tabular-nums">
                          {ex.questions.length} {isTh ? 'ข้อ' : 'Q'} · {ex.durationMinutes}{' '}
                          {isTh ? 'นาที' : 'min'}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveExamId(ex.id)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-blue-700 hover:bg-blue-800 text-white rounded-lg shrink-0"
                      >
                        <PlayCircle className="w-4 h-4" />
                        <span>{isTh ? 'เข้าสอบ' : 'Start'}</span>
                      </button>
                    </div>
                  ))}
              </div>
            )}
          </section>
        </div>
      )}

      {activeView === 'my_classes' && (
        <div className="grid md:grid-cols-2 gap-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <h2 className="font-display text-base font-semibold">
              {isTh ? 'ห้องเรียนของฉัน' : 'My Enrolled Classes'}
            </h2>
            {classes.filter((c) => user.classIds.includes(c.id)).length === 0 ? (
              <p className="text-sm text-slate-500">
                {isTh ? 'ยังไม่ได้ระบุห้องเรียน' : 'No assigned classes yet.'}
              </p>
            ) : (
              classes
                .filter((c) => user.classIds.includes(c.id))
                .map((cls) => (
                  <div key={cls.id} className="p-4 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                    <div className="font-semibold">{cls.name}</div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {cls.gradeLevel} · {isTh ? 'ปีการศึกษา' : 'Year'} {cls.academicYear}
                    </div>
                  </div>
                ))
            )}
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <h2 className="font-display text-base font-semibold">
              {isTh ? 'รายวิชาทั้งหมด' : 'Available Subjects'}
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
        </div>
      )}

      {activeView === 'homework' && (
        <HomeworkCenter
          role="STUDENT"
          lang={lang}
          subjects={subjects}
          classes={classes}
          onRefresh={onRefreshCore}
        />
      )}

      {activeView === 'materials' && (
        <MaterialsCenter
          role="STUDENT"
          lang={lang}
          materials={materials}
          subjects={subjects}
          classes={classes}
          onRefresh={onRefreshCore}
        />
      )}

      {activeView === 'available_exams' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="font-display text-lg font-semibold">
              {t(lang, 'menuAvailableExams')} ({filteredExams.length})
            </h2>
            <div className="flex flex-wrap gap-2">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="search"
                  value={searchExam}
                  onChange={(e) => setSearchExam(e.target.value)}
                  placeholder={t(lang, 'search')}
                  aria-label={t(lang, 'search')}
                  className="pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <select
                value={filterSub}
                onChange={(e) => setFilterSub(e.target.value)}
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
            </div>
          </div>

          {filteredExams.length === 0 ? (
            <div className="py-12 text-center space-y-2 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
              <ClipboardCheck className="w-8 h-8 mx-auto text-slate-400" />
              <p className="text-sm text-slate-500">
                {isTh ? 'ไม่พบชุดข้อสอบที่เปิดให้เข้าสอบ' : 'No examinations found.'}
              </p>
            </div>
          ) : (
            <div className="grid md:grid-cols-2 gap-4">
              {filteredExams.map((ex) => {
                const effStatus = ex.effectiveStatus ?? ex.status;
                const usedCount = myAttempts.filter((a) => a.examId === ex.id).length;
                const inProgress = myAttempts.some(
                  (a) => a.examId === ex.id && a.status === 'in_progress'
                );
                const canStart = effStatus === 'active' && (inProgress || usedCount < ex.maxAttempts);

                return (
                  <div
                    key={ex.id}
                    className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3 flex flex-col justify-between"
                  >
                    <div className="space-y-1.5">
                      <div className="text-xs text-slate-500">
                        {getSubjectName(ex.subjectId)} · {labelDifficulty(ex.difficulty, lang)} ·{' '}
                        {labelExamStatus(effStatus, lang)}
                      </div>
                      <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                        {ex.title}
                      </h3>
                      {ex.description && (
                        <p className="text-xs text-slate-600 dark:text-slate-300">
                          {ex.description}
                        </p>
                      )}
                    </div>

                    <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
                      <div className="text-xs text-slate-500 tabular-nums">
                        {ex.questions.length} {isTh ? 'ข้อ' : 'Q'} · {ex.durationMinutes}{' '}
                        {isTh ? 'นาที' : 'min'} · {isTh ? 'สิทธิ์สอบ' : 'Attempts'}: {usedCount}/{ex.maxAttempts}
                      </div>
                      <button
                        type="button"
                        disabled={!canStart}
                        onClick={() => setActiveExamId(ex.id)}
                        className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-700 hover:bg-blue-800 text-white disabled:opacity-40"
                      >
                        {inProgress
                          ? isTh
                            ? 'ทำข้อสอบต่อ'
                            : 'Resume'
                          : isTh
                          ? 'เริ่มทำข้อสอบ'
                          : 'Start Exam'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {activeView === 'my_results' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <h2 className="font-display text-lg font-semibold">{t(lang, 'menuMyResults')}</h2>
          {completedAttempts.length === 0 ? (
            <p className="text-sm text-slate-500 py-8 text-center">
              {isTh ? 'ยังไม่มีประวัติการส่งข้อสอบ' : 'You have not completed any examinations yet.'}
            </p>
          ) : (
            <div className="space-y-3">
              {completedAttempts.map((att) => (
                <div
                  key={att.id}
                  className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="font-semibold text-sm">{att.examTitle}</div>
                      <div className="text-xs text-slate-500">
                        {isTh ? att.subjectNameTh : att.subjectNameEn} ·{' '}
                        {att.submittedAt
                          ? new Date(att.submittedAt).toLocaleString(isTh ? 'th-TH' : 'en-US')
                          : ''}
                      </div>
                    </div>

                    <div className="flex items-center gap-4">
                      {att.resultsReleased ? (
                        <div className="text-right tabular-nums">
                          <div className="font-display text-base font-bold">
                            {att.totalScore} / {att.maxScore} ({att.percentage}%)
                          </div>
                          <div className="text-xs">
                            {!att.autoGradedComplete
                              ? isTh
                                ? 'รอครูตรวจอัตนัย'
                                : 'Pending grading'
                              : att.passed
                              ? isTh
                                ? 'สอบผ่าน'
                                : 'Passed'
                              : isTh
                              ? 'ไม่ผ่านเกณฑ์'
                              : 'Not passed'}
                          </div>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-500">
                          {isTh ? 'รอประกาศผล' : 'Results hidden'}
                        </span>
                      )}

                      {att.resultsReleased && (att.examQuestions?.length ?? 0) > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedAttemptId(expandedAttemptId === att.id ? null : att.id)
                          }
                          className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700"
                        >
                          {expandedAttemptId === att.id
                            ? isTh
                              ? 'ซ่อนรายละเอียด'
                              : 'Hide Details'
                            : isTh
                            ? 'ดูเฉลย / คะแนนรายข้อ'
                            : 'Inspect Details'}
                        </button>
                      )}
                    </div>
                  </div>

                  {expandedAttemptId === att.id && att.examQuestions && (
                    <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
                      {att.examQuestions.map((q, idx) => {
                        const ans = att.answers[q.id];
                        return (
                          <div
                            key={q.id}
                            className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 text-xs space-y-1"
                          >
                            <div className="font-semibold">
                              #{idx + 1}.{' '}
                              <HighlightedText
                                text={q.questionText}
                                studentHighlights={ans?.highlights ?? []}
                              />
                            </div>
                            {q.imageUrl && (
                              <div className="pt-1">
                                <AuthenticatedImage
                                  src={q.imageUrl}
                                  alt={q.imageCaption || `Question ${idx + 1}`}
                                  caption={q.imageCaption}
                                  className="max-h-48 w-auto rounded-md border border-slate-200 dark:border-slate-700 object-contain"
                                />
                              </div>
                            )}
                            <div>
                              <span className="text-slate-500">{isTh ? 'คำตอบของคุณ: ' : 'Your answer: '}</span>
                              <span>{ans?.answer || '—'}</span>
                              {q.correctAnswer && (
                                <span className="ml-3 text-emerald-700 dark:text-emerald-400">
                                  ({isTh ? 'เฉลย:' : 'Key:'} {q.correctAnswer})
                                </span>
                              )}
                            </div>
                            {q.explanation && (
                              <div className="text-slate-500">
                                {isTh ? 'คำอธิบาย:' : 'Explanation:'} {q.explanation}
                              </div>
                            )}
                            {ans?.teacherFeedback && (
                              <div className="text-blue-700 dark:text-blue-400">
                                {isTh ? 'ความเห็นครู:' : 'Teacher feedback:'} {ans.teacherFeedback}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {activeView === 'my_progress' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
          <h2 className="font-display text-lg font-semibold">{t(lang, 'menuMyProgress')}</h2>
          {releasedAttempts.length === 0 ? (
            <p className="text-sm text-slate-500 py-8 text-center">
              {isTh
                ? 'เมื่อคุณสอบและมีผลคะแนนแล้ว กราฟพัฒนาการจะแสดงที่นี่'
                : 'Your score trend chart will appear once you complete an exam.'}
            </p>
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={releasedAttempts.map((a) => ({
                    name: a.examTitle?.slice(0, 18) ?? 'Exam',
                    percent: a.percentage ?? 0,
                  }))}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar
                    dataKey="percent"
                    name={isTh ? 'คะแนน (%)' : 'Score (%)'}
                    fill="#1d4ed8"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      )}

      {activeView === 'profile' && (
        <form
          onSubmit={handleSaveProfile}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4 max-w-lg"
        >
          <h2 className="font-display text-lg font-semibold">{t(lang, 'menuProfile')}</h2>
          {profileMsg && (
            <div className="p-3 rounded-lg bg-emerald-50 text-emerald-800 text-xs">{profileMsg}</div>
          )}
          {profileErr && (
            <div className="p-3 rounded-lg bg-red-50 text-red-700 text-xs">{profileErr}</div>
          )}

          <div>
            <label htmlFor="prof-name" className="block text-xs font-medium mb-1">
              {isTh ? 'ชื่อ-นามสกุล' : 'Full Name'}
            </label>
            <input
              id="prof-name"
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>

          <div className="text-xs text-slate-500">
            {isTh ? 'ชื่อผู้ใช้:' : 'Username:'} {user.username} · {isTh ? 'อีเมล:' : 'Email:'}{' '}
            {user.email}
            {user.studentCode ? ` · ${user.studentCode}` : ''}
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
            <div className="text-xs font-semibold">
              {isTh ? 'เปลี่ยนรหัสผ่าน (ถ้าต้องการ)' : 'Change Password (Optional)'}
            </div>
            <div>
              <label htmlFor="prof-cur-pw" className="block text-xs font-medium mb-1">
                {isTh ? 'รหัสผ่านปัจจุบัน' : 'Current Password'}
              </label>
              <input
                id="prof-cur-pw"
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label htmlFor="prof-new-pw" className="block text-xs font-medium mb-1">
                {isTh ? 'รหัสผ่านใหม่' : 'New Password'}
              </label>
              <input
                id="prof-new-pw"
                type="password"
                minLength={6}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          </div>

          <button
            type="submit"
            className="px-5 py-2.5 text-sm font-semibold bg-blue-700 hover:bg-blue-800 text-white rounded-lg"
          >
            {t(lang, 'save')}
          </button>
        </form>
      )}
    </div>
  );
};
