import React, { useState } from 'react';
import { ArrowLeft, KeyRound, Lock, Mail, ShieldAlert, User, UserPlus } from 'lucide-react';
import { signInWithPopup } from 'firebase/auth';
import { auth, googleAuthProvider } from '../lib/firebase';
import { apiRequest, setAuthToken } from '../lib/api';
import { t } from '../i18n/translations';
import type { LanguageCode, UserProfile } from '../types';
import { DonBoscoLogo } from './Logo';

export type AuthScreenMode = 'login' | 'register' | 'forgot';

interface AuthViewsProps {
  mode: AuthScreenMode;
  lang: LanguageCode;
  adminClaimed: boolean;
  allowSelfRegister: boolean;
  onChangeMode: (mode: AuthScreenMode) => void;
  onBackLanding: () => void;
  onToggleLang: () => void;
  onAuthenticated: (user: UserProfile, adminClaimedNow?: boolean) => void;
}

export const AuthViews: React.FC<AuthViewsProps> = ({
  mode,
  lang,
  adminClaimed,
  allowSelfRegister,
  onChangeMode,
  onBackLanding,
  onToggleLang,
  onAuthenticated,
}) => {
  const isTh = lang === 'th';

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [studentCode, setStudentCode] = useState('');
  const [claimPassword, setClaimPassword] = useState('');
  const [claimName, setClaimName] = useState('');
  const [forgotNote, setForgotNote] = useState('');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const data = await apiRequest<{ token: string; user: UserProfile }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ identifier, password }),
      });
      setAuthToken(data.token);
      onAuthenticated(data.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setBusy(false);
    }
  };

  const handleClaimAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const data = await apiRequest<{ token: string; user: UserProfile }>('/api/auth/claim-admin', {
        method: 'POST',
        body: JSON.stringify({
          password: claimPassword,
          fullName: claimName.trim() || undefined,
        }),
      });
      setAuthToken(data.token);
      onAuthenticated(data.user, true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Admin setup failed');
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setBusy(true);
    try {
      const cred = await signInWithPopup(auth, googleAuthProvider);
      const idToken = await cred.user.getIdToken();
      const data = await apiRequest<{ token: string; user: UserProfile }>(
        '/api/auth/firebase-login',
        {
          method: 'POST',
          body: JSON.stringify({ idToken }),
        }
      );
      setAuthToken(data.token);
      onAuthenticated(data.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed');
    } finally {
      setBusy(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const data = await apiRequest<{ token: string; user: UserProfile }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          username,
          email,
          fullName,
          password,
          studentCode: studentCode || undefined,
        }),
      });
      setAuthToken(data.token);
      onAuthenticated(data.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed');
    } finally {
      setBusy(false);
    }
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);
    setBusy(true);
    try {
      const data = await apiRequest<{ message: string }>('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ identifier, note: forgotNote }),
      });
      setInfoMessage(
        isTh
          ? 'ส่งคำขอรีเซ็ตรหัสผ่านไปยังผู้ดูแลระบบเรียบร้อยแล้ว'
          : data.message
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col">
      <header className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950">
        <div className="max-w-5xl mx-auto px-6 py-4 flex items-center justify-between gap-6">
          <button
            type="button"
            onClick={onBackLanding}
            className="inline-flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{isTh ? 'หน้าหลัก' : 'Home'}</span>
          </button>
          <DonBoscoLogo size={28} />
          <button
            type="button"
            onClick={onToggleLang}
            className="px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            {isTh ? 'EN' : 'ไทย'}
          </button>
        </div>
      </header>

      <div className="flex-1 flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-md space-y-6">
          {!adminClaimed && mode === 'login' && (
            <div className="p-5 rounded-xl bg-blue-50 dark:bg-slate-900 border border-blue-200 dark:border-blue-800 space-y-4">
              <div className="flex items-start gap-3">
                <ShieldAlert className="w-5 h-5 text-blue-700 dark:text-blue-400 shrink-0 mt-0.5" />
                <div>
                  <h2 className="font-display text-sm font-semibold text-[#0F294A] dark:text-white">
                    {isTh
                      ? 'ตั้งค่ารหัสผ่านผู้ดูแลระบบครั้งแรก (First-Run Admin Setup)'
                      : 'First-Run Administrator Setup'}
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                    {isTh
                      ? 'ตั้งรหัสผ่านสำหรับบัญชีผู้ดูแลระบบหลัก (admin / theptara6767@gmail.com) เพื่อเข้าใช้งานทันที'
                      : 'Claim the root administrator account (username: admin) by choosing an initial password.'}
                  </p>
                </div>
              </div>
              <form onSubmit={handleClaimAdmin} className="space-y-3">
                <div>
                  <label
                    htmlFor="claim-name"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    {isTh ? 'ชื่อผู้ดูแลระบบ (ไม่บังคับ)' : 'Admin Display Name (Optional)'}
                  </label>
                  <input
                    id="claim-name"
                    type="text"
                    value={claimName}
                    onChange={(e) => setClaimName(e.target.value)}
                    placeholder={isTh ? 'ผู้ดูแลระบบ DON BOSCO' : 'DON BOSCO Admin'}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label
                    htmlFor="claim-password"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    {isTh ? 'รหัสผ่านผู้ดูแลระบบ (อย่างน้อย 6 ตัวอักษร)' : 'Admin Password (min 6 chars)'}
                  </label>
                  <input
                    id="claim-password"
                    type="password"
                    required
                    minLength={6}
                    value={claimPassword}
                    onChange={(e) => setClaimPassword(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#0F294A] hover:bg-blue-800 rounded-lg transition-colors disabled:opacity-60"
                >
                  {busy
                    ? t(lang, 'loading')
                    : isTh
                    ? 'ยืนยันตั้งค่าผู้ดูแลระบบและเข้าใช้งาน'
                    : 'Claim Admin Account & Sign In'}
                </button>
              </form>
            </div>
          )}

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-7 space-y-6">
            <div className="space-y-1">
              <h1 className="font-display text-xl font-bold text-[#0F294A] dark:text-white">
                {mode === 'login' && t(lang, 'loginTitle')}
                {mode === 'register' && t(lang, 'registerTitle')}
                {mode === 'forgot' && t(lang, 'forgotTitle')}
              </h1>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                {mode === 'login' && t(lang, 'loginSubtitle')}
                {mode === 'register' &&
                  (isTh
                    ? 'สร้างบัญชีนักเรียนเพื่อเข้าเรียนและทำข้อสอบออนไลน์'
                    : 'Create a student account to access courses and online exams')}
                {mode === 'forgot' &&
                  (isTh
                    ? 'ระบุชื่อผู้ใช้หรืออีเมลเพื่อส่งคำขอรีเซ็ตรหัสผ่านถึงผู้ดูแลระบบ'
                    : 'Enter your username or email to notify an administrator')}
              </p>
            </div>

            {error && (
              <div
                role="alert"
                className="p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300"
              >
                {error}
              </div>
            )}
            {infoMessage && (
              <div
                role="status"
                className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-700 dark:text-emerald-300"
              >
                {infoMessage}
              </div>
            )}

            {mode === 'login' && (
              <>
                <form onSubmit={handleLogin} className="space-y-4">
                  <div>
                    <label
                      htmlFor="login-identifier"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      {t(lang, 'usernameOrEmail')}
                    </label>
                    <div className="relative">
                      <User className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                      <input
                        id="login-identifier"
                        type="text"
                        required
                        value={identifier}
                        onChange={(e) => setIdentifier(e.target.value)}
                        placeholder="admin / teacher@donbosco.ac.th"
                        className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="login-password"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      {t(lang, 'password')}
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                      <input
                        id="login-password"
                        type="password"
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors disabled:opacity-60"
                  >
                    {busy ? t(lang, 'loading') : t(lang, 'signInBtn')}
                  </button>
                </form>

                <div className="relative flex items-center py-1">
                  <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
                  <span className="px-3 text-xs text-slate-400">
                    {isTh ? 'หรือ' : 'OR'}
                  </span>
                  <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
                </div>

                <button
                  type="button"
                  disabled={busy}
                  onClick={handleGoogleSignIn}
                  className="w-full py-2.5 px-4 text-sm font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors"
                >
                  {t(lang, 'googleSignInBtn')}
                </button>

                <div className="flex items-center justify-between text-xs pt-2 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      onChangeMode('forgot');
                    }}
                    className="text-blue-700 dark:text-blue-400 hover:underline"
                  >
                    {isTh ? 'ลืมรหัสผ่าน?' : 'Forgot password?'}
                  </button>
                  {allowSelfRegister && (
                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        onChangeMode('register');
                      }}
                      className="text-blue-700 dark:text-blue-400 hover:underline inline-flex items-center gap-1"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>{t(lang, 'ctaRegister')}</span>
                    </button>
                  )}
                </div>
              </>
            )}

            {mode === 'register' && (
              <form onSubmit={handleRegister} className="space-y-4">
                <div>
                  <label htmlFor="reg-fullname" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {isTh ? 'ชื่อ-นามสกุล' : 'Full Name'}
                  </label>
                  <input
                    id="reg-fullname"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="reg-username" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {isTh ? 'ชื่อผู้ใช้ (Username)' : 'Username'}
                    </label>
                    <input
                      id="reg-username"
                      type="text"
                      required
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label htmlFor="reg-stucode" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {isTh ? 'รหัสนักเรียน' : 'Student ID'}
                    </label>
                    <input
                      id="reg-stucode"
                      type="text"
                      value={studentCode}
                      onChange={(e) => setStudentCode(e.target.value)}
                      placeholder="DB-69001"
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="reg-email" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {isTh ? 'อีเมล' : 'Email'}
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                    <input
                      id="reg-email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="reg-password" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {t(lang, 'password')}
                  </label>
                  <input
                    id="reg-password"
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors"
                >
                  {busy ? t(lang, 'loading') : t(lang, 'ctaRegister')}
                </button>
                <button
                  type="button"
                  onClick={() => onChangeMode('login')}
                  className="w-full text-xs text-blue-700 dark:text-blue-400 hover:underline text-center"
                >
                  {t(lang, 'backToLogin')}
                </button>
              </form>
            )}

            {mode === 'forgot' && (
              <form onSubmit={handleForgot} className="space-y-4">
                <div>
                  <label htmlFor="forgot-ident" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {t(lang, 'usernameOrEmail')}
                  </label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                    <input
                      id="forgot-ident"
                      type="text"
                      required
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="forgot-note" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {isTh ? 'หมายเหตุเพิ่มเติมถึงผู้ดูแลระบบ' : 'Note to Administrator'}
                  </label>
                  <textarea
                    id="forgot-note"
                    rows={2}
                    value={forgotNote}
                    onChange={(e) => setForgotNote(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors"
                >
                  {busy ? t(lang, 'loading') : isTh ? 'ส่งคำขอรีเซ็ตรหัสผ่าน' : 'Submit Reset Request'}
                </button>
                <button
                  type="button"
                  onClick={() => onChangeMode('login')}
                  className="w-full text-xs text-blue-700 dark:text-blue-400 hover:underline text-center"
                >
                  {t(lang, 'backToLogin')}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
