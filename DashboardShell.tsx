import React, { useState } from 'react';
import {
  Activity,
  Award,
  BarChart3,
  Bell,
  BookOpen,
  Bot,
  ClipboardCheck,
  FileText,
  FolderOpen,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  PlusCircle,
  Send,
  Settings,
  Sparkles,
  Sun,
  Upload,
  User as UserIcon,
  Users,
  X,
} from 'lucide-react';
import { t } from '../i18n/translations';
import type { LanguageCode, NotificationItem, UserProfile } from '../types';
import { DonBoscoLogo } from './Logo';

export interface NavItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

interface DashboardShellProps {
  user: UserProfile;
  lang: LanguageCode;
  theme: 'light' | 'dark';
  activeView: string;
  notifications: NotificationItem[];
  onSelectView: (viewId: string) => void;
  onToggleLang: () => void;
  onToggleTheme: () => void;
  onMarkNotificationRead: (id: string) => void;
  onLogout: () => void;
  children: React.ReactNode;
}

export function getNavItemsForRole(user: UserProfile, lang: LanguageCode): NavItem[] {
  if (user.role === 'ADMIN') {
    return [
      { id: 'overview', label: t(lang, 'menuOverview'), icon: LayoutDashboard },
      { id: 'users', label: t(lang, 'menuUsers'), icon: Users },
      { id: 'teachers', label: t(lang, 'menuTeachers'), icon: GraduationCap },
      { id: 'students', label: t(lang, 'menuStudents'), icon: UserIcon },
      { id: 'subjects', label: t(lang, 'menuSubjects'), icon: BookOpen },
      { id: 'classes', label: t(lang, 'menuClasses'), icon: FolderOpen },
      { id: 'exams', label: t(lang, 'menuExams'), icon: ClipboardCheck },
      { id: 'homework', label: t(lang, 'menuHomeworkAdmin'), icon: Send },
      { id: 'materials', label: t(lang, 'menuMaterials'), icon: FileText },
      { id: 'ai_settings', label: t(lang, 'menuAiSettings'), icon: Bot },
      { id: 'platform_settings', label: t(lang, 'menuPlatformSettings'), icon: Settings },
      { id: 'logs', label: t(lang, 'menuLogs'), icon: Activity },
    ];
  }

  if (user.role === 'TEACHER') {
    return [
      { id: 'overview', label: t(lang, 'menuOverview'), icon: LayoutDashboard },
      { id: 'my_classes', label: t(lang, 'menuMyClasses'), icon: FolderOpen },
      { id: 'materials', label: t(lang, 'menuMaterials'), icon: FileText },
      { id: 'upload', label: t(lang, 'menuUpload'), icon: Upload },
      { id: 'ai_reader', label: t(lang, 'menuAiReader'), icon: Sparkles },
      { id: 'ai_exam', label: t(lang, 'menuAiExam'), icon: Bot },
      { id: 'create_exam', label: t(lang, 'menuCreateExam'), icon: PlusCircle },
      { id: 'exams', label: t(lang, 'menuExams'), icon: ClipboardCheck },
      { id: 'homework', label: t(lang, 'menuHomeworkAdmin'), icon: Send },
      { id: 'results', label: t(lang, 'menuResults'), icon: BarChart3 },
    ];
  }

  return [
    { id: 'overview', label: t(lang, 'menuOverview'), icon: LayoutDashboard },
    { id: 'my_classes', label: t(lang, 'menuMyClasses'), icon: BookOpen },
    { id: 'materials', label: t(lang, 'menuMaterials'), icon: FileText },
    { id: 'homework', label: t(lang, 'menuSendHomework'), icon: Send },
    { id: 'available_exams', label: t(lang, 'menuAvailableExams'), icon: ClipboardCheck },
    { id: 'my_results', label: t(lang, 'menuMyResults'), icon: Award },
    { id: 'my_progress', label: t(lang, 'menuMyProgress'), icon: BarChart3 },
    { id: 'profile', label: t(lang, 'menuProfile'), icon: UserIcon },
  ];
}

export const DashboardShell: React.FC<DashboardShellProps> = ({
  user,
  lang,
  theme,
  activeView,
  notifications,
  onSelectView,
  onToggleLang,
  onToggleTheme,
  onMarkNotificationRead,
  onLogout,
  children,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notiOpen, setNotiOpen] = useState(false);

  const navItems = getNavItemsForRole(user, lang);
  const activeNav = navItems.find((n) => n.id === activeView) ?? navItems[0];
  const unreadCount = notifications.filter((n) => !n.isRead).length;
  const isTh = lang === 'th';

  const roleLabel =
    user.role === 'ADMIN'
      ? isTh
        ? 'ผู้ดูแลระบบ'
        : 'Administrator'
      : user.role === 'TEACHER'
      ? isTh
        ? 'ครูผู้สอน'
        : 'Teacher'
      : isTh
      ? 'นักเรียน'
      : 'Student';

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden lg:flex lg:w-64 lg:flex-col bg-[#0F294A] text-slate-100 border-r border-slate-800 shrink-0">
        <div className="px-5 py-5 border-b border-white/10">
          <DonBoscoLogo size={28} inverted />
        </div>

        <nav aria-label="Sidebar" className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = item.id === activeView;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectView(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors text-left ${
                  isActive
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-200/85 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/10 space-y-3">
          <div className="text-xs">
            <div className="font-semibold text-white truncate">{user.fullName}</div>
            <div className="text-slate-300 mt-0.5">
              {roleLabel} · {user.username}
            </div>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium bg-white/10 hover:bg-white/15 text-white rounded-lg transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>{t(lang, 'logout')}</span>
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/50"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-72 max-w-[80vw] bg-[#0F294A] text-white flex flex-col h-full z-10">
            <div className="px-5 py-4 flex items-center justify-between border-b border-white/10">
              <DonBoscoLogo size={26} inverted />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label={t(lang, 'close')}
                className="p-1.5 rounded-lg hover:bg-white/10"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const isActive = item.id === activeView;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelectView(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors text-left ${
                      isActive ? 'bg-blue-600 text-white' : 'text-slate-200 hover:bg-white/10'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-white/10">
              <button
                type="button"
                onClick={onLogout}
                className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium bg-white/10 text-white rounded-lg"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>{t(lang, 'logout')}</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="no-print sticky top-0 z-20 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 py-3 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                DON BOSCO LEARN · {roleLabel}
              </div>
              <h1 className="font-display text-base sm:text-lg font-semibold text-slate-900 dark:text-white truncate">
                {activeNav?.label}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 relative">
            <button
              type="button"
              onClick={onToggleLang}
              className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 whitespace-nowrap"
            >
              {isTh ? 'TH' : 'EN'}
            </button>

            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={theme === 'dark' ? t(lang, 'lightMode') : t(lang, 'darkMode')}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => setNotiOpen((v) => !v)}
              aria-label={t(lang, 'notifications')}
              className="relative p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 text-[10px] font-bold bg-blue-700 text-white rounded-full flex items-center justify-center tabular-nums">
                  {unreadCount}
                </span>
              )}
            </button>

            {notiOpen && (
              <div className="absolute right-0 top-12 w-80 max-w-[90vw] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-lg p-4 z-40 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-display text-sm font-semibold">
                    {t(lang, 'notifications')}
                  </span>
                  <button
                    type="button"
                    onClick={() => setNotiOpen(false)}
                    className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white"
                  >
                    {t(lang, 'close')}
                  </button>
                </div>
                <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                  {notifications.length === 0 ? (
                    <p className="py-6 text-center text-xs text-slate-500">
                      {t(lang, 'noNotifications')}
                    </p>
                  ) : (
                    notifications.slice(0, 10).map((n) => (
                      <div key={n.id} className="py-2.5 space-y-1">
                        <div className="flex items-start justify-between gap-2">
                          <div className="text-xs font-semibold text-slate-900 dark:text-white">
                            {isTh ? n.titleTh : n.titleEn}
                          </div>
                          {!n.isRead && (
                            <button
                              type="button"
                              onClick={() => onMarkNotificationRead(n.id)}
                              className="text-[11px] text-blue-700 dark:text-blue-400 hover:underline shrink-0"
                            >
                              {isTh ? 'อ่านแล้ว' : 'Mark read'}
                            </button>
                          )}
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-300">
                          {isTh ? n.messageTh : n.messageEn}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto">{children}</main>
      </div>
    </div>
  );
};
