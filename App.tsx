import React, { useEffect, useState } from 'react';
import { signOut } from 'firebase/auth';
import { auth, testFirestoreConnection } from './lib/firebase';
import { apiRequest, setAuthToken } from './lib/api';
import type {
  Examination,
  LanguageCode,
  LearningMaterial,
  NotificationItem,
  SchoolClass,
  Subject,
  UserProfile,
} from './types';
import { AdminPortal } from './components/AdminPortal';
import { AuthScreenMode, AuthViews } from './components/AuthViews';
import { DashboardShell } from './components/DashboardShell';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LandingPage } from './components/LandingPage';
import { StudentPortal } from './components/StudentPortal';
import { TeacherPortal } from './components/TeacherPortal';

export default function App() {
  const [lang, setLang] = useState<LanguageCode>('th');
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [route, setRoute] = useState<'landing' | 'auth' | 'dashboard'>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('autostart') === '1' ? 'auth' : 'landing';
  });
  const [authMode, setAuthMode] = useState<AuthScreenMode>('login');

  const [adminClaimed, setAdminClaimed] = useState(true);
  const [allowSelfRegister, setAllowSelfRegister] = useState(true);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [activeView, setActiveView] = useState('overview');

  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [materials, setMaterials] = useState<LearningMaterial[]>([]);
  const [exams, setExams] = useState<Examination[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  // Apply dark mode class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme]);

  const loadBootstrap = async () => {
    try {
      const status = await apiRequest<{
        adminClaimed: boolean;
        allowSelfRegister: boolean;
        defaultLanguage: LanguageCode;
      }>('/api/auth/bootstrap-status');
      setAdminClaimed(status.adminClaimed);
      setAllowSelfRegister(status.allowSelfRegister);
    } catch {
      // Ignore if offline
    }
  };

  useEffect(() => {
    testFirestoreConnection();
    loadBootstrap();
  }, []);

  const refreshCoreData = async () => {
    try {
      const [subRes, clsRes, matRes, exRes, notiRes] = await Promise.all([
        apiRequest<{ subjects: Subject[] }>('/api/subjects'),
        apiRequest<{ classes: SchoolClass[] }>('/api/classes'),
        apiRequest<{ materials: LearningMaterial[] }>('/api/materials'),
        apiRequest<{ exams: Examination[] }>('/api/exams'),
        apiRequest<{ notifications: NotificationItem[] }>('/api/notifications'),
      ]);
      setSubjects(subRes.subjects);
      setClasses(clsRes.classes);
      setMaterials(matRes.materials);
      setExams(exRes.exams);
      setNotifications(notiRes.notifications);
    } catch {
      // Handled by individual views if session expires
    }
  };

  const handleAuthenticated = async (loggedInUser: UserProfile, claimedNow?: boolean) => {
    if (claimedNow) setAdminClaimed(true);
    setUser(loggedInUser);
    setActiveView('overview');
    setRoute('dashboard');
    await refreshCoreData();
  };

  const handleMarkNotificationRead = async (id: string) => {
    await apiRequest(`/api/notifications/${id}/read`, { method: 'POST' });
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
  };

  const handleLogout = async () => {
    setAuthToken(null);
    setUser(null);
    setSubjects([]);
    setClasses([]);
    setMaterials([]);
    setExams([]);
    setNotifications([]);
    try {
      await signOut(auth);
    } catch {
      // Ignore if not signed in via Firebase
    }
    await loadBootstrap();
    setAuthMode('login');
    setRoute('auth');
  };

  return (
    <ErrorBoundary>
      {route === 'landing' && (
        <LandingPage
          lang={lang}
          theme={theme}
          onToggleLang={() => setLang((l) => (l === 'th' ? 'en' : 'th'))}
          onToggleTheme={() => setTheme((th) => (th === 'light' ? 'dark' : 'light'))}
          onNavigateAuth={(mode) => {
            setAuthMode(mode);
            setRoute('auth');
          }}
        />
      )}

      {route === 'auth' && (
        <AuthViews
          mode={authMode}
          lang={lang}
          adminClaimed={adminClaimed}
          allowSelfRegister={allowSelfRegister}
          onChangeMode={setAuthMode}
          onBackLanding={() => setRoute('landing')}
          onToggleLang={() => setLang((l) => (l === 'th' ? 'en' : 'th'))}
          onAuthenticated={handleAuthenticated}
        />
      )}

      {route === 'dashboard' && user && (
        <DashboardShell
          user={user}
          lang={lang}
          theme={theme}
          activeView={activeView}
          notifications={notifications}
          onSelectView={setActiveView}
          onToggleLang={() => setLang((l) => (l === 'th' ? 'en' : 'th'))}
          onToggleTheme={() => setTheme((th) => (th === 'light' ? 'dark' : 'light'))}
          onMarkNotificationRead={handleMarkNotificationRead}
          onLogout={handleLogout}
        >
          {user.role === 'ADMIN' && (
            <AdminPortal
              activeView={activeView}
              lang={lang}
              subjects={subjects}
              classes={classes}
              materials={materials}
              exams={exams}
              onRefreshCore={refreshCoreData}
            />
          )}

          {user.role === 'TEACHER' && (
            <TeacherPortal
              user={user}
              activeView={activeView}
              lang={lang}
              subjects={subjects}
              classes={classes}
              materials={materials}
              exams={exams}
              onSelectView={setActiveView}
              onRefreshCore={refreshCoreData}
            />
          )}

          {user.role === 'STUDENT' && (
            <StudentPortal
              user={user}
              activeView={activeView}
              lang={lang}
              subjects={subjects}
              classes={classes}
              materials={materials}
              exams={exams}
              onSelectView={setActiveView}
              onRefreshCore={refreshCoreData}
              onUserUpdated={setUser}
            />
          )}
        </DashboardShell>
      )}
    </ErrorBoundary>
  );
}
