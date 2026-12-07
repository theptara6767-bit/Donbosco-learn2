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
import {
  Activity,
  CheckCircle2,
  Edit3,
  KeyRound,
  Plus,
  Search,
  Trash2,
  UserCheck,
  UserX,
  Zap,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { labelExamStatus, t } from '../i18n/translations';
import type {
  ActivityLog,
  AiProviderId,
  AiStatusResponse,
  Examination,
  LanguageCode,
  LearningMaterial,
  PlatformSettings,
  SchoolClass,
  Subject,
  UserProfile,
  UserRole,
} from '../types';
import { HomeworkCenter } from './HomeworkCenter';
import { MaterialsCenter } from './MaterialsCenter';
import { ResultsAnalytics } from './ResultsAnalytics';

interface AdminStats {
  totalStudents: number;
  totalTeachers: number;
  totalExaminations: number;
  totalUploadedFiles: number;
  totalCompletedExaminations: number;
  averageStudentScore: number;
  subjectBreakdown: Array<{
    subjectId: string;
    code: string;
    nameTh: string;
    nameEn: string;
    examsCount: number;
    materialsCount: number;
    attemptsCount: number;
    averagePercent: number;
  }>;
  aiStatus: AiStatusResponse;
  recentActivity: ActivityLog[];
}

interface AdminPortalProps {
  activeView: string;
  lang: LanguageCode;
  subjects: Subject[];
  classes: SchoolClass[];
  materials: LearningMaterial[];
  exams: Examination[];
  onRefreshCore: () => Promise<void>;
}

export const AdminPortal: React.FC<AdminPortalProps> = ({
  activeView,
  lang,
  subjects,
  classes,
  materials,
  exams,
  onRefreshCore,
}) => {
  const isTh = lang === 'th';

  const [stats, setStats] = useState<AdminStats | null>(null);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [settings, setSettings] = useState<PlatformSettings | null>(null);
  const [aiStatus, setAiStatus] = useState<AiStatusResponse | null>(null);
  const [selectedResultsExamId, setSelectedResultsExamId] = useState<string | null>(null);

  // User management form state
  const [userSearch, setUserSearch] = useState('');
  const [userPage, setUserPage] = useState(1);
  const [showUserModal, setShowUserModal] = useState(false);
  const [editingUser, setEditingUser] = useState<UserProfile | null>(null);
  const [uUsername, setUUsername] = useState('');
  const [uEmail, setUEmail] = useState('');
  const [uFullName, setUFullName] = useState('');
  const [uRole, setURole] = useState<UserRole>('STUDENT');
  const [uPassword, setUPassword] = useState('');
  const [uStudentCode, setUStudentCode] = useState('');
  const [uClassIds, setUClassIds] = useState<string[]>([]);
  const [uSubjectIds, setUSubjectIds] = useState<string[]>([]);

  const [resetTarget, setResetTarget] = useState<UserProfile | null>(null);
  const [resetPasswordVal, setResetPasswordVal] = useState('');

  // Subject form
  const [subCode, setSubCode] = useState('');
  const [subNameTh, setSubNameTh] = useState('');
  const [subNameEn, setSubNameEn] = useState('');
  const [subDesc, setSubDesc] = useState('');

  // Class form
  const [clsName, setClsName] = useState('');
  const [clsGrade, setClsGrade] = useState('');
  const [clsYear, setClsYear] = useState('2569');

  // Test AI connection state
  const [testingAi, setTestingAi] = useState(false);
  const [aiTestResult, setAiTestResult] = useState<{
    ok: boolean;
    message: string;
    latencyMs?: number;
  } | null>(null);

  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadAdminData = async () => {
    try {
      const [statsRes, usersRes, logsRes, settingsRes] = await Promise.all([
        apiRequest<AdminStats>('/api/admin/stats'),
        apiRequest<{ users: UserProfile[] }>('/api/users'),
        apiRequest<{ logs: ActivityLog[] }>('/api/admin/logs'),
        apiRequest<{ settings: PlatformSettings; aiStatus: AiStatusResponse }>(
          '/api/admin/settings'
        ),
      ]);
      setStats(statsRes);
      setUsers(usersRes.users);
      setLogs(logsRes.logs);
      setSettings(settingsRes.settings);
      setAiStatus(settingsRes.aiStatus);
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to load admin data',
      });
    }
  };

  useEffect(() => {
    loadAdminData();
  }, [activeView]);

  const roleFilteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return users.filter((u) => {
      if (activeView === 'teachers' && u.role !== 'TEACHER') return false;
      if (activeView === 'students' && u.role !== 'STUDENT') return false;
      if (!q) return true;
      return (
        u.fullName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q) ||
        (u.studentCode ?? '').toLowerCase().includes(q)
      );
    });
  }, [users, activeView, userSearch]);

  const pageSize = 10;
  const totalUserPages = Math.max(1, Math.ceil(roleFilteredUsers.length / pageSize));
  const pagedUsers = roleFilteredUsers.slice((userPage - 1) * pageSize, userPage * pageSize);

  const openCreateUser = (defaultRole: UserRole) => {
    setEditingUser(null);
    setUUsername('');
    setUEmail('');
    setUFullName('');
    setURole(defaultRole);
    setUPassword('');
    setUStudentCode('');
    setUClassIds(defaultRole === 'STUDENT' && classes[0] ? [classes[0].id] : []);
    setUSubjectIds([]);
    setShowUserModal(true);
  };

  const openEditUser = (u: UserProfile) => {
    setEditingUser(u);
    setUUsername(u.username);
    setUEmail(u.email);
    setUFullName(u.fullName);
    setURole(u.role);
    setUPassword('');
    setUStudentCode(u.studentCode ?? '');
    setUClassIds(u.classIds);
    setUSubjectIds(u.subjectIds);
    setShowUserModal(true);
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      if (editingUser) {
        await apiRequest(`/api/users/${editingUser.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            fullName: uFullName,
            email: uEmail,
            role: uRole,
            studentCode: uStudentCode,
            classIds: uClassIds,
            subjectIds: uSubjectIds,
          }),
        });
      } else {
        await apiRequest('/api/users', {
          method: 'POST',
          body: JSON.stringify({
            username: uUsername,
            email: uEmail,
            fullName: uFullName,
            role: uRole,
            password: uPassword,
            studentCode: uStudentCode || undefined,
            classIds: uClassIds,
            subjectIds: uSubjectIds,
          }),
        });
      }
      setShowUserModal(false);
      await loadAdminData();
      await onRefreshCore();
      setFeedback({
        type: 'ok',
        text: isTh ? 'บันทึกข้อมูลผู้ใช้งานเรียบร้อยแล้ว' : 'User account saved successfully.',
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to save user',
      });
    }
  };

  const handleToggleActive = async (u: UserProfile) => {
    try {
      await apiRequest(`/api/users/${u.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !u.isActive }),
      });
      await loadAdminData();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Action failed',
      });
    }
  };

  const handleDeleteUser = async (u: UserProfile) => {
    try {
      await apiRequest(`/api/users/${u.id}`, { method: 'DELETE' });
      await loadAdminData();
      setFeedback({
        type: 'ok',
        text: isTh ? `ลบบัญชี ${u.fullName} แล้ว` : `Deleted ${u.fullName}.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Delete failed',
      });
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    try {
      await apiRequest(`/api/users/${resetTarget.id}/reset-password`, {
        method: 'POST',
        body: JSON.stringify({ newPassword: resetPasswordVal }),
      });
      setResetTarget(null);
      setResetPasswordVal('');
      setFeedback({
        type: 'ok',
        text: isTh
          ? `รีเซ็ตรหัสผ่านให้ ${resetTarget.fullName} สำเร็จ`
          : `Password reset for ${resetTarget.fullName}.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Reset failed',
      });
    }
  };

  const handleCreateSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/subjects', {
        method: 'POST',
        body: JSON.stringify({
          code: subCode,
          nameTh: subNameTh,
          nameEn: subNameEn,
          description: subDesc,
        }),
      });
      setSubCode('');
      setSubNameTh('');
      setSubNameEn('');
      setSubDesc('');
      await onRefreshCore();
      await loadAdminData();
      setFeedback({ type: 'ok', text: isTh ? 'เพิ่มรายวิชาสำเร็จ' : 'Subject added.' });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to create subject',
      });
    }
  };

  const handleDeleteSubject = async (id: string) => {
    try {
      await apiRequest(`/api/subjects/${id}`, { method: 'DELETE' });
      await onRefreshCore();
      await loadAdminData();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Delete failed' });
    }
  };

  const handleCreateClass = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/classes', {
        method: 'POST',
        body: JSON.stringify({
          name: clsName,
          gradeLevel: clsGrade,
          academicYear: clsYear,
        }),
      });
      setClsName('');
      setClsGrade('');
      await onRefreshCore();
      await loadAdminData();
      setFeedback({ type: 'ok', text: isTh ? 'เพิ่มห้องเรียนสำเร็จ' : 'Class added.' });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to create class',
      });
    }
  };

  const handleDeleteClass = async (id: string) => {
    try {
      await apiRequest(`/api/classes/${id}`, { method: 'DELETE' });
      await onRefreshCore();
      await loadAdminData();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Delete failed' });
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    try {
      const res = await apiRequest<{ settings: PlatformSettings; aiStatus: AiStatusResponse }>(
        '/api/admin/settings',
        {
          method: 'PATCH',
          body: JSON.stringify(settings),
        }
      );
      setSettings(res.settings);
      setAiStatus(res.aiStatus);
      setFeedback({
        type: 'ok',
        text: isTh ? 'บันทึกการตั้งค่าเรียบร้อยแล้ว' : 'Settings saved.',
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to save settings',
      });
    }
  };

  const handleTestAiConnection = async () => {
    if (!settings) return;
    setTestingAi(true);
    setAiTestResult(null);
    try {
      const res = await apiRequest<{
        ok: boolean;
        provider: string;
        model: string;
        latencyMs: number;
        message: string;
      }>('/api/ai/test-connection', {
        method: 'POST',
        body: JSON.stringify({
          provider: settings.activeAiProvider,
          model: settings.activeAiModels[settings.activeAiProvider],
        }),
      });
      setAiTestResult({
        ok: res.ok,
        latencyMs: res.latencyMs,
        message: `${res.provider} (${res.model}) · ${res.latencyMs}ms · ${res.message}`,
      });
    } catch (err) {
      setAiTestResult({
        ok: false,
        message: err instanceof Error ? err.message : 'Connection failed',
      });
    } finally {
      setTestingAi(false);
    }
  };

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

      {/* ADMIN OVERVIEW */}
      {activeView === 'overview' && stats && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
            {[
              { label: isTh ? 'นักเรียนทั้งหมด' : 'Total Students', val: stats.totalStudents },
              { label: isTh ? 'ครูผู้สอนทั้งหมด' : 'Total Teachers', val: stats.totalTeachers },
              { label: isTh ? 'ชุดข้อสอบทั้งหมด' : 'Total Exams', val: stats.totalExaminations },
              { label: isTh ? 'ไฟล์ที่อัปโหลด' : 'Uploaded Files', val: stats.totalUploadedFiles },
              {
                label: isTh ? 'การสอบที่เสร็จสิ้น' : 'Completed Exams',
                val: stats.totalCompletedExaminations,
              },
              {
                label: isTh ? 'คะแนนเฉลี่ยรวม' : 'Average Score',
                val: `${stats.averageStudentScore}%`,
              },
            ].map((kpi) => (
              <div
                key={kpi.label}
                className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
              >
                <div className="text-xs text-slate-500 dark:text-slate-400">{kpi.label}</div>
                <div className="mt-1.5 font-display text-2xl font-bold text-[#0F294A] dark:text-white tabular-nums">
                  {kpi.val}
                </div>
              </div>
            ))}
          </div>

          <div className="grid lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
              <h2 className="font-display text-base font-semibold">
                {isTh ? 'ภาพรวมผลสัมฤทธิ์และสื่อแยกตามรายวิชา' : 'Subject Activity & Average Score (%)'}
              </h2>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={stats.subjectBreakdown}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="code" tick={{ fontSize: 12 }} />
                    <YAxis tick={{ fontSize: 12 }} />
                    <Tooltip />
                    <Bar
                      dataKey="averagePercent"
                      name={isTh ? 'คะแนนเฉลี่ย (%)' : 'Average (%)'}
                      fill="#1d4ed8"
                      radius={[4, 4, 0, 0]}
                    />
                    <Bar
                      dataKey="examsCount"
                      name={isTh ? 'จำนวนข้อสอบ' : 'Exams'}
                      fill="#0f294a"
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
              <h2 className="font-display text-base font-semibold">
                {isTh ? 'กิจกรรมล่าสุดในระบบ' : 'Recent Platform Activity'}
              </h2>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-64 overflow-y-auto">
                {stats.recentActivity.slice(0, 8).map((log) => (
                  <div key={log.id} className="py-2.5 text-xs space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {log.actorName}
                      </span>
                      <span className="text-slate-400 font-mono tabular-nums">
                        {new Date(log.createdAt).toLocaleTimeString(isTh ? 'th-TH' : 'en-US')}
                      </span>
                    </div>
                    <div className="text-slate-600 dark:text-slate-300">
                      {log.action} · {log.details}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* USER / TEACHER / STUDENT MANAGEMENT */}
      {(activeView === 'users' || activeView === 'teachers' || activeView === 'students') && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="search"
                value={userSearch}
                onChange={(e) => {
                  setUserSearch(e.target.value);
                  setUserPage(1);
                }}
                placeholder={t(lang, 'search')}
                aria-label={t(lang, 'search')}
                className="pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {activeView !== 'students' && (
                <button
                  type="button"
                  onClick={() => openCreateUser('TEACHER')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#0F294A] hover:bg-blue-900 text-white rounded-lg"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{isTh ? 'สร้างบัญชีครู' : 'Create Teacher'}</span>
                </button>
              )}
              {activeView !== 'teachers' && (
                <button
                  type="button"
                  onClick={() => openCreateUser('STUDENT')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-blue-700 hover:bg-blue-800 text-white rounded-lg"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{isTh ? 'สร้างบัญชีนักเรียน' : 'Create Student'}</span>
                </button>
              )}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                  <th className="py-3 pr-4 font-medium">{isTh ? 'ชื่อ-นามสกุล / บัญชี' : 'Name / Account'}</th>
                  <th className="py-3 px-3 font-medium">{isTh ? 'บทบาท' : 'Role'}</th>
                  <th className="py-3 px-3 font-medium">{isTh ? 'สถานะ' : 'Status'}</th>
                  <th className="py-3 pl-3 font-medium text-right">{isTh ? 'จัดการ' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {pagedUsers.map((u) => (
                  <tr key={u.id}>
                    <td className="py-3 pr-4">
                      <div className="font-medium text-slate-900 dark:text-white">
                        {u.fullName}
                      </div>
                      <div className="text-xs text-slate-500">
                        {u.username} · {u.email}
                        {u.studentCode ? ` · ${u.studentCode}` : ''}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-xs font-medium">{u.role}</td>
                    <td className="py-3 px-3 text-xs">
                      <span
                        className={
                          u.isActive ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-600'
                        }
                      >
                        {u.isActive
                          ? isTh
                            ? 'ใช้งานปกติ'
                            : 'Active'
                          : isTh
                          ? 'ระงับใช้งาน'
                          : 'Inactive'}
                      </span>
                    </td>
                    <td className="py-3 pl-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditUser(u)}
                          aria-label={`${t(lang, 'edit')} ${u.fullName}`}
                          className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setResetTarget(u);
                            setResetPasswordVal('');
                          }}
                          aria-label={`Reset password for ${u.fullName}`}
                          className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleActive(u)}
                          aria-label={`${u.isActive ? 'Deactivate' : 'Activate'} ${u.fullName}`}
                          className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          {u.isActive ? (
                            <UserX className="w-3.5 h-3.5" />
                          ) : (
                            <UserCheck className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteUser(u)}
                          aria-label={`${t(lang, 'delete')} ${u.fullName}`}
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

          {totalUserPages > 1 && (
            <div className="flex items-center justify-between text-xs pt-2">
              <span className="text-slate-500 tabular-nums">
                {isTh ? `หน้า ${userPage} จาก ${totalUserPages}` : `Page ${userPage} of ${totalUserPages}`}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={userPage <= 1}
                  onClick={() => setUserPage((p) => p - 1)}
                  className="px-3 py-1.5 rounded border border-slate-300 dark:border-slate-700 disabled:opacity-40"
                >
                  {isTh ? 'ก่อนหน้า' : 'Prev'}
                </button>
                <button
                  type="button"
                  disabled={userPage >= totalUserPages}
                  onClick={() => setUserPage((p) => p + 1)}
                  className="px-3 py-1.5 rounded border border-slate-300 dark:border-slate-700 disabled:opacity-40"
                >
                  {isTh ? 'ถัดไป' : 'Next'}
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {/* SUBJECT MANAGEMENT */}
      {activeView === 'subjects' && (
        <div className="grid lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleCreateSubject}
            className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4 h-fit"
          >
            <h2 className="font-display text-base font-semibold">
              {isTh ? 'เพิ่มรายวิชาใหม่' : 'Add New Subject'}
            </h2>
            <div>
              <label htmlFor="sub-code" className="block text-xs font-medium mb-1">
                {isTh ? 'รหัสวิชา' : 'Subject Code'}
              </label>
              <input
                id="sub-code"
                type="text"
                required
                value={subCode}
                onChange={(e) => setSubCode(e.target.value)}
                placeholder="PHY-201"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label htmlFor="sub-th" className="block text-xs font-medium mb-1">
                {isTh ? 'ชื่อวิชา (ภาษาไทย)' : 'Name (Thai)'}
              </label>
              <input
                id="sub-th"
                type="text"
                required
                value={subNameTh}
                onChange={(e) => setSubNameTh(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label htmlFor="sub-en" className="block text-xs font-medium mb-1">
                {isTh ? 'ชื่อวิชา (English)' : 'Name (English)'}
              </label>
              <input
                id="sub-en"
                type="text"
                required
                value={subNameEn}
                onChange={(e) => setSubNameEn(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label htmlFor="sub-desc" className="block text-xs font-medium mb-1">
                {isTh ? 'คำอธิบายรายวิชา' : 'Description'}
              </label>
              <textarea
                id="sub-desc"
                rows={2}
                value={subDesc}
                onChange={(e) => setSubDesc(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <button
              type="submit"
              className="w-full py-2.5 text-sm font-semibold bg-blue-700 hover:bg-blue-800 text-white rounded-lg"
            >
              {t(lang, 'create')}
            </button>
          </form>

          <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <h2 className="font-display text-base font-semibold">
              {isTh ? 'รายวิชาทั้งหมด' : 'All Subjects'} ({subjects.length})
            </h2>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {subjects.map((sub) => (
                <div key={sub.id} className="py-3.5 flex items-center justify-between gap-4">
                  <div>
                    <div className="font-medium text-sm">
                      {sub.code} · {sub.nameTh} ({sub.nameEn})
                    </div>
                    {sub.description && (
                      <div className="text-xs text-slate-500 mt-0.5">{sub.description}</div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteSubject(sub.id)}
                    aria-label={`${t(lang, 'delete')} ${sub.nameTh}`}
                    className="p-2 rounded-lg border border-red-200 dark:border-red-900 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* CLASS MANAGEMENT */}
      {activeView === 'classes' && (
        <div className="grid lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleCreateClass}
            className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4 h-fit"
          >
            <h2 className="font-display text-base font-semibold">
              {isTh ? 'สร้างห้องเรียนใหม่' : 'Add New Class'}
            </h2>
            <div>
              <label htmlFor="cls-name" className="block text-xs font-medium mb-1">
                {isTh ? 'ชื่อห้องเรียน' : 'Class Name'}
              </label>
              <input
                id="cls-name"
                type="text"
                required
                value={clsName}
                onChange={(e) => setClsName(e.target.value)}
                placeholder="ม.4/2"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label htmlFor="cls-grade" className="block text-xs font-medium mb-1">
                {isTh ? 'ระดับชั้น' : 'Grade Level'}
              </label>
              <input
                id="cls-grade"
                type="text"
                required
                value={clsGrade}
                onChange={(e) => setClsGrade(e.target.value)}
                placeholder="มัธยมศึกษาปีที่ 4"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label htmlFor="cls-year" className="block text-xs font-medium mb-1">
                {isTh ? 'ปีการศึกษา' : 'Academic Year'}
              </label>
              <input
                id="cls-year"
                type="text"
                required
                value={clsYear}
                onChange={(e) => setClsYear(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <button
              type="submit"
              className="w-full py-2.5 text-sm font-semibold bg-blue-700 hover:bg-blue-800 text-white rounded-lg"
            >
              {t(lang, 'create')}
            </button>
          </form>

          <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <h2 className="font-display text-base font-semibold">
              {isTh ? 'ห้องเรียนทั้งหมด' : 'All Classes'} ({classes.length})
            </h2>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {classes.map((cls) => (
                <div key={cls.id} className="py-3.5 flex items-center justify-between gap-4">
                  <div>
                    <div className="font-medium text-sm">
                      {cls.name} · {cls.gradeLevel}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                      {isTh ? 'ปีการศึกษา' : 'Year'} {cls.academicYear} · {cls.studentIds.length}{' '}
                      {isTh ? 'นักเรียน' : 'students'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteClass(cls.id)}
                    aria-label={`${t(lang, 'delete')} ${cls.name}`}
                    className="p-2 rounded-lg border border-red-200 dark:border-red-900 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* EXAMINATIONS OVERVIEW & RESULTS */}
      {activeView === 'exams' && (
        <div className="space-y-6">
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <h2 className="font-display text-base font-semibold">
              {isTh ? 'การสอบทั้งหมดในโรงเรียน' : 'All School Examinations'} ({exams.length})
            </h2>
            {exams.length === 0 ? (
              <p className="text-sm text-slate-500 py-8 text-center">
                {isTh ? 'ยังไม่มีชุดข้อสอบในระบบ' : 'No examinations created yet.'}
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                      <th className="py-3 pr-4 font-medium">{isTh ? 'ชุดข้อสอบ' : 'Exam'}</th>
                      <th className="py-3 px-3 font-medium">{isTh ? 'ผู้สร้าง' : 'Teacher'}</th>
                      <th className="py-3 px-3 font-medium">{isTh ? 'จำนวนข้อ / เวลา' : 'Items / Time'}</th>
                      <th className="py-3 px-3 font-medium">{isTh ? 'สถานะ' : 'Status'}</th>
                      <th className="py-3 pl-3 font-medium text-right">{isTh ? 'ผลสอบ' : 'Results'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {exams.map((ex) => (
                      <tr key={ex.id}>
                        <td className="py-3 pr-4">
                          <div className="font-medium">{ex.title}</div>
                          <div className="text-xs text-slate-500 font-mono">{ex.code}</div>
                        </td>
                        <td className="py-3 px-3 text-xs">{ex.teacherName}</td>
                        <td className="py-3 px-3 text-xs tabular-nums">
                          {ex.questions.length} · {ex.durationMinutes} {isTh ? 'นาที' : 'min'}
                        </td>
                        <td className="py-3 px-3 text-xs">
                          {labelExamStatus(ex.effectiveStatus ?? ex.status, lang)}
                        </td>
                        <td className="py-3 pl-3 text-right">
                          <button
                            type="button"
                            onClick={() => setSelectedResultsExamId(ex.id)}
                            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            {isTh ? 'ดูผลและวิเคราะห์' : 'View Analytics'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {selectedResultsExamId && (
            <ResultsAnalytics
              examId={selectedResultsExamId}
              lang={lang}
              onRefreshParent={onRefreshCore}
            />
          )}
        </div>
      )}

      {/* HOMEWORK & CHECK-POINTS */}
      {activeView === 'homework' && (
        <HomeworkCenter
          role="ADMIN"
          lang={lang}
          subjects={subjects}
          classes={classes}
          onRefresh={onRefreshCore}
        />
      )}

      {/* MATERIALS REVIEW */}
      {activeView === 'materials' && (
        <MaterialsCenter
          role="ADMIN"
          lang={lang}
          materials={materials}
          subjects={subjects}
          classes={classes}
          onRefresh={onRefreshCore}
        />
      )}

      {/* AI SETTINGS */}
      {activeView === 'ai_settings' && settings && aiStatus && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6">
          <div>
            <h2 className="font-display text-lg font-semibold">
              {isTh ? 'การตั้งค่าผู้ให้บริการ AI (Server-Side)' : 'Server-Side AI Provider Configuration'}
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              {isTh
                ? 'API Key ทั้งหมดถูกจัดเก็บและเรียกใช้งานผ่าน Environment Variables บนเซิร์ฟเวอร์เท่านั้น เพื่อความปลอดภัยสูงสุด'
                : 'Credentials are stored strictly in server environment variables and never exposed to browsers.'}
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-4">
            {aiStatus.providers.map((p) => (
              <div
                key={p.provider}
                className={`p-4 rounded-xl border space-y-2 ${
                  settings.activeAiProvider === p.provider
                    ? 'border-blue-600 bg-blue-50/40 dark:bg-blue-950/20'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display text-sm font-semibold">{p.label}</span>
                  <span
                    className={`text-xs font-medium ${
                      p.configured ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    {p.configured
                      ? isTh
                        ? 'พร้อมใช้งาน'
                        : 'Configured'
                      : isTh
                      ? 'ยังไม่พบคีย์'
                      : 'Missing Key'}
                  </span>
                </div>
                <div className="text-xs text-slate-500 font-mono">ENV: {p.envVarHint}</div>
                <div className="text-xs text-slate-500 font-mono">Model: {p.defaultModel}</div>
              </div>
            ))}
          </div>

          <form onSubmit={handleSaveSettings} className="space-y-4 pt-4 border-t border-slate-100 dark:border-slate-800">
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="ai-provider" className="block text-xs font-medium mb-1">
                  {isTh ? 'ผู้ให้บริการ AI หลัก' : 'Active AI Provider'}
                </label>
                <select
                  id="ai-provider"
                  value={settings.activeAiProvider}
                  onChange={(e) =>
                    setSettings({ ...settings, activeAiProvider: e.target.value as AiProviderId })
                  }
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="gemini">Google Gemini API</option>
                  <option value="openai">OpenAI API</option>
                  <option value="compatible">OpenAI-Compatible Provider</option>
                </select>
              </div>
              <div>
                <label htmlFor="ai-model" className="block text-xs font-medium mb-1">
                  {isTh ? 'ชื่อโมเดลสำหรับผู้ให้บริการที่เลือก' : 'Active Model Name'}
                </label>
                <input
                  id="ai-model"
                  type="text"
                  value={settings.activeAiModels[settings.activeAiProvider]}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      activeAiModels: {
                        ...settings.activeAiModels,
                        [settings.activeAiProvider]: e.target.value,
                      },
                    })
                  }
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="submit"
                className="px-4 py-2 text-sm font-semibold bg-blue-700 hover:bg-blue-800 text-white rounded-lg"
              >
                {t(lang, 'save')}
              </button>
              <button
                type="button"
                disabled={testingAi}
                onClick={handleTestAiConnection}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Zap className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                <span>
                  {testingAi
                    ? isTh
                      ? 'กำลังทดสอบ...'
                      : 'Testing...'
                    : isTh
                    ? 'ทดสอบการเชื่อมต่อ AI'
                    : 'Test AI Connection'}
                </span>
              </button>
            </div>

            {aiTestResult && (
              <div
                className={`p-3 rounded-lg text-xs border ${
                  aiTestResult.ok
                    ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 text-emerald-800 dark:text-emerald-200'
                    : 'bg-red-50 dark:bg-red-950/40 border-red-200 text-red-700 dark:text-red-300'
                }`}
              >
                {aiTestResult.ok ? (
                  <span className="inline-flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4" />
                    {aiTestResult.message}
                  </span>
                ) : (
                  aiTestResult.message
                )}
              </div>
            )}
          </form>
        </div>
      )}

      {/* PLATFORM SETTINGS */}
      {activeView === 'platform_settings' && settings && (
        <form
          onSubmit={handleSaveSettings}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5 max-w-2xl"
        >
          <h2 className="font-display text-lg font-semibold">
            {isTh ? 'ตั้งค่าทั่วไปของแพลตฟอร์ม' : 'Platform Configuration'}
          </h2>
          <div className="space-y-4">
            <div>
              <label htmlFor="set-th" className="block text-xs font-medium mb-1">
                {isTh ? 'ชื่อสถานศึกษา (ภาษาไทย)' : 'School Name (Thai)'}
              </label>
              <input
                id="set-th"
                type="text"
                value={settings.schoolNameTh}
                onChange={(e) => setSettings({ ...settings, schoolNameTh: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label htmlFor="set-en" className="block text-xs font-medium mb-1">
                {isTh ? 'ชื่อสถานศึกษา (English)' : 'School Name (English)'}
              </label>
              <input
                id="set-en"
                type="text"
                value={settings.schoolNameEn}
                onChange={(e) => setSettings({ ...settings, schoolNameEn: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label htmlFor="set-term" className="block text-xs font-medium mb-1">
                  {isTh ? 'ภาคการศึกษา' : 'Academic Term'}
                </label>
                <input
                  id="set-term"
                  type="text"
                  value={settings.academicTerm}
                  onChange={(e) => setSettings({ ...settings, academicTerm: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label htmlFor="set-lang" className="block text-xs font-medium mb-1">
                  {isTh ? 'ภาษาเริ่มต้น' : 'Default Language'}
                </label>
                <select
                  id="set-lang"
                  value={settings.defaultLanguage}
                  onChange={(e) =>
                    setSettings({ ...settings, defaultLanguage: e.target.value as LanguageCode })
                  }
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="th">ไทย (Thai)</option>
                  <option value="en">English</option>
                </select>
              </div>
            </div>
            <label className="inline-flex items-center gap-2 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={settings.allowStudentSelfRegistration}
                onChange={(e) =>
                  setSettings({ ...settings, allowStudentSelfRegistration: e.target.checked })
                }
              />
              <span>
                {isTh
                  ? 'อนุญาตให้นักเรียนลงทะเบียนบัญชีด้วยตนเองได้'
                  : 'Allow student self-registration'}
              </span>
            </label>
          </div>
          <button
            type="submit"
            className="px-5 py-2.5 text-sm font-semibold bg-blue-700 hover:bg-blue-800 text-white rounded-lg"
          >
            {t(lang, 'save')}
          </button>
        </form>
      )}

      {/* SYSTEM ACTIVITY LOGS */}
      {activeView === 'logs' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Activity className="w-5 h-5 text-blue-700 dark:text-blue-400" />
            <h2 className="font-display text-base font-semibold">
              {isTh ? 'บันทึกกิจกรรมระบบทั้งหมด' : 'System Activity Audit Logs'} ({logs.length})
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-2.5 pr-4 font-medium">{isTh ? 'เวลา' : 'Timestamp'}</th>
                  <th className="py-2.5 px-3 font-medium">{isTh ? 'ผู้ดำเนินการ' : 'Actor'}</th>
                  <th className="py-2.5 px-3 font-medium">{isTh ? 'เหตุการณ์' : 'Action'}</th>
                  <th className="py-2.5 pl-3 font-medium">{isTh ? 'รายละเอียด' : 'Details'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {logs.slice(0, 60).map((log) => (
                  <tr key={log.id}>
                    <td className="py-2.5 pr-4 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                      {new Date(log.createdAt).toLocaleString(isTh ? 'th-TH' : 'en-US')}
                    </td>
                    <td className="py-2.5 px-3 font-medium">
                      {log.actorName} ({log.actorRole})
                    </td>
                    <td className="py-2.5 px-3 font-mono">{log.action}</td>
                    <td className="py-2.5 pl-3 text-slate-600 dark:text-slate-300">{log.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* CREATE / EDIT USER MODAL */}
      {showUserModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveUser}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-lg w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <h3 className="font-display text-base font-semibold">
              {editingUser
                ? isTh
                  ? 'แก้ไขบัญชีผู้ใช้'
                  : 'Edit User Account'
                : uRole === 'TEACHER'
                ? isTh
                  ? 'สร้างบัญชีครูผู้สอน'
                  : 'Create Teacher Account'
                : isTh
                ? 'สร้างบัญชีนักเรียน'
                : 'Create Student Account'}
            </h3>

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="u-fullname" className="block text-xs font-medium mb-1">
                  {isTh ? 'ชื่อ-นามสกุล' : 'Full Name'}
                </label>
                <input
                  id="u-fullname"
                  type="text"
                  required
                  value={uFullName}
                  onChange={(e) => setUFullName(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label htmlFor="u-role" className="block text-xs font-medium mb-1">
                  {isTh ? 'บทบาท' : 'Role'}
                </label>
                <select
                  id="u-role"
                  value={uRole}
                  onChange={(e) => setURole(e.target.value as UserRole)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="STUDENT">STUDENT</option>
                  <option value="TEACHER">TEACHER</option>
                  <option value="ADMIN">ADMIN</option>
                </select>
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              {!editingUser && (
                <div>
                  <label htmlFor="u-username" className="block text-xs font-medium mb-1">
                    {isTh ? 'ชื่อผู้ใช้ (Username)' : 'Username'}
                  </label>
                  <input
                    id="u-username"
                    type="text"
                    required
                    value={uUsername}
                    onChange={(e) => setUUsername(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
              )}
              <div>
                <label htmlFor="u-email" className="block text-xs font-medium mb-1">
                  {isTh ? 'อีเมล' : 'Email'}
                </label>
                <input
                  id="u-email"
                  type="email"
                  required
                  value={uEmail}
                  onChange={(e) => setUEmail(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
            </div>

            {!editingUser && (
              <div>
                <label htmlFor="u-pass" className="block text-xs font-medium mb-1">
                  {t(lang, 'password')}
                </label>
                <input
                  id="u-pass"
                  type="password"
                  required
                  minLength={6}
                  value={uPassword}
                  onChange={(e) => setUPassword(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
            )}

            {uRole === 'STUDENT' && (
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="u-stucode" className="block text-xs font-medium mb-1">
                    {isTh ? 'รหัสนักเรียน' : 'Student ID'}
                  </label>
                  <input
                    id="u-stucode"
                    type="text"
                    value={uStudentCode}
                    onChange={(e) => setUStudentCode(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label htmlFor="u-cls" className="block text-xs font-medium mb-1">
                    {isTh ? 'ห้องเรียน' : 'Assigned Class'}
                  </label>
                  <select
                    id="u-cls"
                    value={uClassIds[0] ?? ''}
                    onChange={(e) => setUClassIds(e.target.value ? [e.target.value] : [])}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="">{isTh ? '— ไม่ระบุ —' : '— None —'}</option>
                    {classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {uRole === 'TEACHER' && (
              <div>
                <div className="text-xs font-medium mb-1.5">
                  {isTh ? 'รายวิชาที่รับผิดชอบ' : 'Assigned Subjects'}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {subjects.map((sub) => (
                    <label key={sub.id} className="inline-flex items-center gap-2 text-xs">
                      <input
                        type="checkbox"
                        checked={uSubjectIds.includes(sub.id)}
                        onChange={() =>
                          setUSubjectIds((prev) =>
                            prev.includes(sub.id)
                              ? prev.filter((x) => x !== sub.id)
                              : [...prev, sub.id]
                          )
                        }
                      />
                      <span className="truncate">
                        {sub.code} {isTh ? sub.nameTh : sub.nameEn}
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowUserModal(false)}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700"
              >
                {t(lang, 'cancel')}
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-700 hover:bg-blue-800 text-white"
              >
                {t(lang, 'save')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* RESET PASSWORD MODAL */}
      {resetTarget && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleResetPassword}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-sm w-full p-6 space-y-4"
          >
            <h3 className="font-display text-base font-semibold">
              {isTh ? 'รีเซ็ตรหัสผ่านผู้ใช้' : 'Reset User Password'}
            </h3>
            <p className="text-xs text-slate-500">
              {resetTarget.fullName} ({resetTarget.email})
            </p>
            <div>
              <label htmlFor="reset-pass-val" className="block text-xs font-medium mb-1">
                {isTh ? 'รหัสผ่านใหม่ (อย่างน้อย 6 ตัวอักษร)' : 'New Password (min 6 chars)'}
              </label>
              <input
                id="reset-pass-val"
                type="password"
                required
                minLength={6}
                value={resetPasswordVal}
                onChange={(e) => setResetPasswordVal(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700"
              >
                {t(lang, 'cancel')}
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-700 hover:bg-blue-800 text-white"
              >
                {t(lang, 'save')}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
