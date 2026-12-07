import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import express from 'express';
import multer from 'multer';
import dotenv from 'dotenv';
import { z } from 'zod';
import { createServer as createViteServer } from 'vite';
import {
  AuthenticatedRequest,
  hashPassword,
  rateLimit,
  requireAuth,
  requireRole,
  signSessionToken,
  verifyFirebaseIdToken,
  verifyPassword,
} from './server/auth';
import {
  AiConfigurationError,
  analyzeDocumentWithAi,
  generateQuestionsWithAi,
  getAiProvidersStatus,
  regenerateSingleQuestionWithAi,
  runImageOrPdfVisionOcr,
  suggestWrittenGradeWithAi,
  testAiProviderConnection,
} from './server/ai';
import {
  ALLOWED_EXTENSIONS,
  ALLOWED_MIME_TYPES,
  extractDocumentContent,
} from './server/extractor';
import {
  computeExamAnalytics,
  gradeExamAttempt,
  resolveEffectiveExamStatus,
  shuffleArray,
} from './server/grading';
import {
  UPLOADS_DIR,
  appendActivityLog,
  appendNotification,
  ensureStorageDirs,
  generateId,
  loadDatabase,
  mutateDatabase,
  resolveSafeUploadPath,
  toPublicUser,
} from './server/store';
import {
  canStudentAccessHomework,
  clampHomeworkPoints,
  gradeHomeworkTickAnswers,
  hasHomeworkSubmissionPayload,
  normalizeTickQuestions,
  regradeHomeworkSubmissions,
  resolveAutoCheckedFields,
  sanitizeHomeworkForStudent,
  sanitizeTickAnswers,
  summarizeHomeworkProgress,
} from './server/homework';
import type {
  AiProviderId,
  DifficultyLevel,
  ExamQuestion,
  Examination,
  ExaminationAttempt,
  HomeworkAssignment,
  HomeworkAttachment,
  HomeworkSubmission,
  HomeworkTickQuestion,
  QuestionType,
  UserRecord,
  UserRole,
} from './server/types';

dotenv.config();
ensureStorageDirs();

const app = express();
app.use(express.json({ limit: '10mb' }));

// Configure secure Multer disk storage
const uploadStorage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    ensureStorageDirs();
    cb(null, UPLOADS_DIR);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const safeStem = crypto.randomUUID().replace(/-/g, '');
    cb(null, `${safeStem}${ext}`);
  },
});

const uploadMiddleware = multer({
  storage: uploadStorage,
  limits: {
    fileSize: 25 * 1024 * 1024, // 25 MB max
    files: 10,
  },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      cb(new Error(`File extension ${ext} is not permitted.`));
      return;
    }
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      cb(new Error(`MIME type ${file.mimetype} is not permitted.`));
      return;
    }
    cb(null, true);
  },
});

const EXAM_IMAGE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png']);
const EXAM_IMAGE_MIMES = new Set(['image/jpeg', 'image/jpg', 'image/png']);

const examImageUpload = multer({
  storage: uploadStorage,
  limits: {
    fileSize: 10 * 1024 * 1024, // 10 MB max per exam image
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!EXAM_IMAGE_EXTENSIONS.has(ext) || !EXAM_IMAGE_MIMES.has(file.mimetype)) {
      cb(new Error('Only JPG, JPEG, and PNG images are permitted for examination questions.'));
      return;
    }
    cb(null, true);
  },
});

function sanitizeExamForStudent(exam: Examination, revealAnswers: boolean) {
  return {
    ...exam,
    effectiveStatus: resolveEffectiveExamStatus(exam),
    questions: exam.questions.map((q) => ({
      id: q.id,
      orderIndex: q.orderIndex,
      type: q.type,
      questionText: q.questionText,
      imageUrl: q.imageUrl,
      imageCaption: q.imageCaption,
      options: q.options,
      matchingPairs:
        q.type === 'matching' && !revealAnswers
          ? q.matchingPairs?.map((p) => ({ left: p.left, right: '' }))
          : q.matchingPairs,
      matchingRightOptions:
        q.type === 'matching' && q.matchingPairs
          ? shuffleArray(q.matchingPairs.map((p) => p.right).filter(Boolean))
          : undefined,
      difficulty: q.difficulty,
      topic: q.topic,
      points: q.points,
      sourceReference: q.sourceReference,
      ...(revealAnswers
        ? {
            correctAnswer: q.correctAnswer,
            acceptableAnswers: q.acceptableAnswers,
            explanation: q.explanation,
          }
        : {}),
    })),
  };
}

// ============================================================================
// HEALTH & AUTH ROUTES
// ============================================================================

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'DON BOSCO LEARN' });
});

app.get('/api/auth/bootstrap-status', (_req, res) => {
  const db = loadDatabase();
  const rootAdmin = db.users.find((u) => u.role === 'ADMIN');
  const envPass = process.env.ADMIN_INITIAL_PASSWORD?.trim();
  const adminClaimed = Boolean(envPass) || Boolean(rootAdmin?.passwordHash);

  res.json({
    adminClaimed,
    allowSelfRegister: db.settings.allowStudentSelfRegistration,
    schoolNameTh: db.settings.schoolNameTh,
    schoolNameEn: db.settings.schoolNameEn,
    defaultLanguage: db.settings.defaultLanguage,
  });
});

app.post('/api/auth/claim-admin', rateLimit(10, 60_000), (req, res) => {
  const schema = z.object({
    password: z.string().min(6).max(128),
    fullName: z.string().min(2).max(120).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Password must be at least 6 characters.' });
    return;
  }

  const envPass = process.env.ADMIN_INITIAL_PASSWORD?.trim();
  if (envPass) {
    res.status(409).json({ error: 'Administrator credentials are managed via environment configuration.' });
    return;
  }

  try {
    const result = mutateDatabase((db) => {
      const rootAdmin = db.users.find((u) => u.role === 'ADMIN');
      if (!rootAdmin) {
        throw new Error('Root administrator record missing');
      }
      if (rootAdmin.passwordHash) {
        throw new Error('ALREADY_CLAIMED');
      }
      rootAdmin.passwordHash = hashPassword(parsed.data.password);
      if (parsed.data.fullName) {
        rootAdmin.fullName = parsed.data.fullName.trim();
      }
      rootAdmin.updatedAt = new Date().toISOString();
      appendActivityLog(
        db,
        { id: rootAdmin.id, fullName: rootAdmin.fullName, role: 'ADMIN' },
        'ADMIN_CLAIMED',
        'user',
        rootAdmin.id,
        'Initial administrator password claimed.'
      );
      return rootAdmin;
    });

    const token = signSessionToken(result);
    res.json({ token, user: toPublicUser(result) });
  } catch (err) {
    if (err instanceof Error && err.message === 'ALREADY_CLAIMED') {
      res.status(409).json({ error: 'Administrator account has already been claimed.' });
      return;
    }
    res.status(500).json({ error: 'Failed to initialize administrator account.' });
  }
});

app.post('/api/auth/login', rateLimit(20, 60_000), (req, res) => {
  const schema = z.object({
    identifier: z.string().min(1).max(200),
    password: z.string().min(1).max(128),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please enter both username/email and password.' });
    return;
  }

  const db = loadDatabase();
  const ident = parsed.data.identifier.trim().toLowerCase();
  const user = db.users.find(
    (u) => u.email.toLowerCase() === ident || u.username.toLowerCase() === ident
  );

  if (!user) {
    res.status(401).json({ error: 'Invalid credentials.' });
    return;
  }
  if (!user.isActive) {
    res.status(403).json({ error: 'This account has been deactivated by an administrator.' });
    return;
  }

  const envAdminPass = process.env.ADMIN_INITIAL_PASSWORD?.trim();
  const isEnvAdminMatch =
    user.id === 'usr_admin_root' && Boolean(envAdminPass) && parsed.data.password === envAdminPass;

  if (!isEnvAdminMatch && !verifyPassword(parsed.data.password, user.passwordHash)) {
    res.status(401).json({ error: 'Invalid credentials.' });
    return;
  }

  mutateDatabase((state) => {
    appendActivityLog(
      state,
      { id: user.id, fullName: user.fullName, role: user.role },
      'USER_LOGIN',
      'auth',
      user.id,
      `${user.username} logged in`
    );
  });

  const token = signSessionToken(user);
  res.json({ token, user: toPublicUser(user) });
});

app.post('/api/auth/firebase-login', rateLimit(20, 60_000), async (req, res) => {
  const schema = z.object({ idToken: z.string().min(10) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Missing Firebase ID token.' });
    return;
  }

  try {
    const decoded = await verifyFirebaseIdToken(parsed.data.idToken);
    const email = (decoded.email ?? '').toLowerCase();
    if (!email) {
      res.status(400).json({ error: 'Google account has no verified email address.' });
      return;
    }

    const user = mutateDatabase((db) => {
      let existing = db.users.find(
        (u) => u.email.toLowerCase() === email || u.firebaseUid === decoded.uid
      );
      const now = new Date().toISOString();

      if (!existing) {
        const isRootAdmin = email === 'theptara6767@gmail.com' && decoded.email_verified;
        existing = {
          id: generateId('usr'),
          username: email.split('@')[0],
          email,
          fullName: decoded.name || email.split('@')[0],
          role: isRootAdmin ? 'ADMIN' : 'STUDENT',
          isActive: true,
          passwordHash: null,
          firebaseUid: decoded.uid,
          classIds: isRootAdmin ? [] : ['cls_m4_1'],
          subjectIds: [],
          preferredLanguage: db.settings.defaultLanguage,
          createdAt: now,
          updatedAt: now,
        };
        db.users.push(existing);
      } else {
        existing.firebaseUid = decoded.uid;
        if (decoded.name && existing.fullName === existing.username) {
          existing.fullName = decoded.name;
        }
        existing.updatedAt = now;
      }

      if (!existing.isActive) {
        throw new Error('ACCOUNT_DISABLED');
      }

      appendActivityLog(
        db,
        { id: existing.id, fullName: existing.fullName, role: existing.role },
        'FIREBASE_LOGIN',
        'auth',
        existing.id,
        `Google Sign-In (${email})`
      );

      return existing;
    });

    const token = signSessionToken(user);
    res.json({ token, user: toPublicUser(user) });
  } catch (err) {
    if (err instanceof Error && err.message === 'ACCOUNT_DISABLED') {
      res.status(403).json({ error: 'This account has been deactivated by an administrator.' });
      return;
    }
    console.error('Firebase token verification failed:', err);
    res.status(401).json({ error: 'Invalid or expired Google session token.' });
  }
});

app.post('/api/auth/register', rateLimit(15, 60_000), (req, res) => {
  const schema = z.object({
    username: z.string().min(3).max(40).regex(/^[a-zA-Z0-9_.\-]+$/),
    email: z.string().email().max(150),
    fullName: z.string().min(2).max(120),
    password: z.string().min(6).max(128),
    classId: z.string().optional(),
    studentCode: z.string().max(40).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please complete all required registration fields validly.' });
    return;
  }

  const dbCheck = loadDatabase();
  if (!dbCheck.settings.allowStudentSelfRegistration) {
    res.status(403).json({ error: 'Student self-registration is currently disabled by administrator.' });
    return;
  }

  try {
    const created = mutateDatabase((db) => {
      const emailLower = parsed.data.email.trim().toLowerCase();
      const userLower = parsed.data.username.trim().toLowerCase();
      const duplicate = db.users.find(
        (u) => u.email.toLowerCase() === emailLower || u.username.toLowerCase() === userLower
      );
      if (duplicate) {
        throw new Error('DUPLICATE_USER');
      }

      const now = new Date().toISOString();
      const chosenClassId =
        parsed.data.classId && db.classes.some((c) => c.id === parsed.data.classId)
          ? parsed.data.classId
          : db.classes[0]?.id;

      // Security: Never trust client-supplied role; self-registration is strictly STUDENT
      const newUser: UserRecord = {
        id: generateId('usr'),
        username: parsed.data.username.trim(),
        email: emailLower,
        fullName: parsed.data.fullName.trim(),
        role: 'STUDENT',
        isActive: true,
        passwordHash: hashPassword(parsed.data.password),
        studentCode: parsed.data.studentCode?.trim(),
        classIds: chosenClassId ? [chosenClassId] : [],
        subjectIds: [],
        preferredLanguage: db.settings.defaultLanguage,
        createdAt: now,
        updatedAt: now,
      };
      db.users.push(newUser);

      if (chosenClassId) {
        const cls = db.classes.find((c) => c.id === chosenClassId);
        if (cls && !cls.studentIds.includes(newUser.id)) {
          cls.studentIds.push(newUser.id);
        }
      }

      appendActivityLog(
        db,
        { id: newUser.id, fullName: newUser.fullName, role: 'STUDENT' },
        'STUDENT_REGISTERED',
        'user',
        newUser.id,
        `New student registered: ${newUser.email}`
      );
      return newUser;
    });

    const token = signSessionToken(created);
    res.status(201).json({ token, user: toPublicUser(created) });
  } catch (err) {
    if (err instanceof Error && err.message === 'DUPLICATE_USER') {
      res.status(409).json({ error: 'Username or email already exists.' });
      return;
    }
    res.status(500).json({ error: 'Registration failed.' });
  }
});

app.post('/api/auth/forgot-password', rateLimit(10, 60_000), (req, res) => {
  const schema = z.object({
    identifier: z.string().min(2).max(200),
    note: z.string().max(300).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please provide your username or email.' });
    return;
  }

  mutateDatabase((db) => {
    const ident = parsed.data.identifier.trim().toLowerCase();
    const target = db.users.find(
      (u) => u.email.toLowerCase() === ident || u.username.toLowerCase() === ident
    );
    if (target) {
      appendNotification(db, {
        recipientId: 'ADMIN',
        recipientRole: 'ADMIN',
        type: 'account',
        titleTh: 'คำขอรีเซ็ตรหัสผ่าน',
        titleEn: 'Password Reset Request',
        messageTh: `ผู้ใช้ ${target.fullName} (${target.email}) ขอให้ผู้ดูแลระบบรีเซ็ตรหัสผ่าน`,
        messageEn: `User ${target.fullName} (${target.email}) requested a password reset.`,
        relatedId: target.id,
      });
      appendActivityLog(
        db,
        { id: target.id, fullName: target.fullName, role: target.role },
        'PASSWORD_RESET_REQUESTED',
        'user',
        target.id,
        parsed.data.note || 'User submitted forgot password request'
      );
    }
  });

  res.json({
    ok: true,
    message:
      'If an account matches that identifier, an administrator has been notified to issue a secure password reset.',
  });
});

app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({ user: toPublicUser(req.currentUser!) });
});

app.patch('/api/auth/profile', requireAuth, (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    fullName: z.string().min(2).max(120).optional(),
    preferredLanguage: z.enum(['th', 'en']).optional(),
    currentPassword: z.string().optional(),
    newPassword: z.string().min(6).max(128).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid profile update input.' });
    return;
  }

  try {
    const updated = mutateDatabase((db) => {
      const user = db.users.find((u) => u.id === req.currentUser!.id);
      if (!user) throw new Error('NOT_FOUND');

      if (parsed.data.newPassword) {
        if (user.passwordHash && !verifyPassword(parsed.data.currentPassword ?? '', user.passwordHash)) {
          throw new Error('BAD_CURRENT_PASSWORD');
        }
        user.passwordHash = hashPassword(parsed.data.newPassword);
      }
      if (parsed.data.fullName) {
        user.fullName = parsed.data.fullName.trim();
      }
      if (parsed.data.preferredLanguage) {
        user.preferredLanguage = parsed.data.preferredLanguage;
      }
      user.updatedAt = new Date().toISOString();
      return user;
    });
    res.json({ user: toPublicUser(updated) });
  } catch (err) {
    if (err instanceof Error && err.message === 'BAD_CURRENT_PASSWORD') {
      res.status(400).json({ error: 'Current password is incorrect.' });
      return;
    }
    res.status(500).json({ error: 'Failed to update profile.' });
  }
});

// ============================================================================
// ADMIN & USER MANAGEMENT ROUTES
// ============================================================================

app.get('/api/admin/stats', requireAuth, requireRole('ADMIN'), (_req, res) => {
  const db = loadDatabase();
  const students = db.users.filter((u) => u.role === 'STUDENT');
  const teachers = db.users.filter((u) => u.role === 'TEACHER');
  const completedAttempts = db.attempts.filter(
    (a) => a.status === 'submitted' || a.status === 'graded'
  );
  const averageScore =
    completedAttempts.length > 0
      ? Number(
          (
            completedAttempts.reduce((acc, a) => acc + a.percentage, 0) /
            completedAttempts.length
          ).toFixed(1)
        )
      : 0;

  const subjectBreakdown = db.subjects.map((sub) => {
    const subExamIds = new Set(
      db.examinations.filter((e) => e.subjectId === sub.id).map((e) => e.id)
    );
    const subAttempts = completedAttempts.filter((a) => subExamIds.has(a.examId));
    const avg =
      subAttempts.length > 0
        ? Number(
            (subAttempts.reduce((s, a) => s + a.percentage, 0) / subAttempts.length).toFixed(1)
          )
        : 0;
    return {
      subjectId: sub.id,
      code: sub.code,
      nameTh: sub.nameTh,
      nameEn: sub.nameEn,
      examsCount: subExamIds.size,
      materialsCount: db.materials.filter((m) => m.subjectId === sub.id).length,
      attemptsCount: subAttempts.length,
      averagePercent: avg,
    };
  });

  res.json({
    totalStudents: students.length,
    totalTeachers: teachers.length,
    totalExaminations: db.examinations.length,
    totalUploadedFiles: db.materials.length,
    totalCompletedExaminations: completedAttempts.length,
    averageStudentScore: averageScore,
    subjectBreakdown,
    aiStatus: getAiProvidersStatus(db.settings.activeAiProvider, db.settings.activeAiModels),
    recentActivity: db.activityLogs.slice(0, 20),
  });
});

app.get('/api/users', requireAuth, requireRole('ADMIN', 'TEACHER'), (req: AuthenticatedRequest, res) => {
  const db = loadDatabase();
  const actor = req.currentUser!;
  if (actor.role === 'ADMIN') {
    res.json({ users: db.users.map(toPublicUser) });
    return;
  }
  // Teachers can view students and fellow non-admin teachers for class management, never admin credentials
  const filtered = db.users.filter((u) => u.role === 'STUDENT').map(toPublicUser);
  res.json({ users: filtered });
});

app.post('/api/users', requireAuth, requireRole('ADMIN'), (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    username: z.string().min(3).max(40).regex(/^[a-zA-Z0-9_.\-]+$/),
    email: z.string().email().max(150),
    fullName: z.string().min(2).max(120),
    role: z.enum(['ADMIN', 'TEACHER', 'STUDENT']),
    password: z.string().min(6).max(128),
    studentCode: z.string().max(40).optional(),
    department: z.string().max(80).optional(),
    classIds: z.array(z.string()).optional(),
    subjectIds: z.array(z.string()).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid user details provided.' });
    return;
  }

  try {
    const created = mutateDatabase((db) => {
      const emailLower = parsed.data.email.trim().toLowerCase();
      const userLower = parsed.data.username.trim().toLowerCase();
      if (
        db.users.some(
          (u) => u.email.toLowerCase() === emailLower || u.username.toLowerCase() === userLower
        )
      ) {
        throw new Error('DUPLICATE_USER');
      }

      const now = new Date().toISOString();
      const user: UserRecord = {
        id: generateId('usr'),
        username: parsed.data.username.trim(),
        email: emailLower,
        fullName: parsed.data.fullName.trim(),
        role: parsed.data.role,
        isActive: true,
        passwordHash: hashPassword(parsed.data.password),
        studentCode: parsed.data.studentCode?.trim(),
        department: parsed.data.department?.trim(),
        classIds: parsed.data.classIds ?? [],
        subjectIds: parsed.data.subjectIds ?? [],
        preferredLanguage: db.settings.defaultLanguage,
        createdAt: now,
        updatedAt: now,
      };
      db.users.push(user);

      // Sync class membership & subject teacher assignment
      for (const cid of user.classIds) {
        const cls = db.classes.find((c) => c.id === cid);
        if (cls && user.role === 'STUDENT' && !cls.studentIds.includes(user.id)) {
          cls.studentIds.push(user.id);
        }
      }
      for (const sid of user.subjectIds) {
        const sub = db.subjects.find((s) => s.id === sid);
        if (sub && user.role === 'TEACHER' && !sub.teacherIds.includes(user.id)) {
          sub.teacherIds.push(user.id);
        }
      }

      appendActivityLog(
        db,
        req.currentUser!,
        'USER_CREATED',
        'user',
        user.id,
        `Admin created ${user.role} account: ${user.fullName} (${user.email})`
      );
      return user;
    });
    res.status(201).json({ user: toPublicUser(created) });
  } catch (err) {
    if (err instanceof Error && err.message === 'DUPLICATE_USER') {
      res.status(409).json({ error: 'Username or email already exists.' });
      return;
    }
    res.status(500).json({ error: 'Failed to create user.' });
  }
});

app.patch('/api/users/:id', requireAuth, requireRole('ADMIN'), (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    fullName: z.string().min(2).max(120).optional(),
    email: z.string().email().max(150).optional(),
    role: z.enum(['ADMIN', 'TEACHER', 'STUDENT']).optional(),
    isActive: z.boolean().optional(),
    studentCode: z.string().max(40).optional(),
    department: z.string().max(80).optional(),
    classIds: z.array(z.string()).optional(),
    subjectIds: z.array(z.string()).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid user update payload.' });
    return;
  }

  try {
    const updated = mutateDatabase((db) => {
      const target = db.users.find((u) => u.id === req.params.id);
      if (!target) throw new Error('NOT_FOUND');

      if (target.id === req.currentUser!.id && parsed.data.isActive === false) {
        throw new Error('CANNOT_DEACTIVATE_SELF');
      }

      if (parsed.data.fullName !== undefined) target.fullName = parsed.data.fullName.trim();
      if (parsed.data.email !== undefined) target.email = parsed.data.email.trim().toLowerCase();
      if (parsed.data.role !== undefined) target.role = parsed.data.role;
      if (parsed.data.isActive !== undefined) target.isActive = parsed.data.isActive;
      if (parsed.data.studentCode !== undefined) target.studentCode = parsed.data.studentCode.trim();
      if (parsed.data.department !== undefined) target.department = parsed.data.department.trim();
      if (parsed.data.classIds !== undefined) target.classIds = parsed.data.classIds;
      if (parsed.data.subjectIds !== undefined) target.subjectIds = parsed.data.subjectIds;
      target.updatedAt = new Date().toISOString();

      appendActivityLog(
        db,
        req.currentUser!,
        'USER_UPDATED',
        'user',
        target.id,
        `Updated user ${target.username} (${target.role})`
      );
      return target;
    });
    res.json({ user: toPublicUser(updated) });
  } catch (err) {
    if (err instanceof Error && err.message === 'NOT_FOUND') {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    if (err instanceof Error && err.message === 'CANNOT_DEACTIVATE_SELF') {
      res.status(400).json({ error: 'Cannot deactivate your own active administrator account.' });
      return;
    }
    res.status(500).json({ error: 'Failed to update user.' });
  }
});

app.post(
  '/api/users/:id/reset-password',
  requireAuth,
  requireRole('ADMIN'),
  (req: AuthenticatedRequest, res) => {
    const schema = z.object({ newPassword: z.string().min(6).max(128) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'New password must be at least 6 characters.' });
      return;
    }

    const updated = mutateDatabase((db) => {
      const target = db.users.find((u) => u.id === req.params.id);
      if (!target) return null;
      target.passwordHash = hashPassword(parsed.data.newPassword);
      target.updatedAt = new Date().toISOString();
      appendActivityLog(
        db,
        req.currentUser!,
        'PASSWORD_RESET',
        'user',
        target.id,
        `Admin reset password for ${target.username}`
      );
      appendNotification(db, {
        recipientId: target.id,
        recipientRole: target.role,
        type: 'account',
        titleTh: 'รหัสผ่านได้รับการรีเซ็ตแล้ว',
        titleEn: 'Your Password Has Been Reset',
        messageTh: 'ผู้ดูแลระบบได้ตั้งรหัสผ่านใหม่ให้บัญชีของคุณเรียบร้อยแล้ว',
        messageEn: 'An administrator has securely reset your account password.',
      });
      return target;
    });

    if (!updated) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    res.json({ ok: true });
  }
);

app.delete('/api/users/:id', requireAuth, requireRole('ADMIN'), (req: AuthenticatedRequest, res) => {
  if (req.params.id === req.currentUser!.id) {
    res.status(400).json({ error: 'Cannot delete your own administrator account.' });
    return;
  }

  const deleted = mutateDatabase((db) => {
    const idx = db.users.findIndex((u) => u.id === req.params.id);
    if (idx === -1) return null;
    const [removed] = db.users.splice(idx, 1);
    for (const cls of db.classes) {
      cls.studentIds = cls.studentIds.filter((sid) => sid !== removed.id);
    }
    for (const sub of db.subjects) {
      sub.teacherIds = sub.teacherIds.filter((tid) => tid !== removed.id);
    }
    appendActivityLog(
      db,
      req.currentUser!,
      'USER_DELETED',
      'user',
      removed.id,
      `Deleted user ${removed.username} (${removed.role})`
    );
    return removed;
  });

  if (!deleted) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  res.json({ ok: true });
});

app.get('/api/admin/logs', requireAuth, requireRole('ADMIN'), (_req, res) => {
  const db = loadDatabase();
  res.json({ logs: db.activityLogs });
});

app.get('/api/admin/settings', requireAuth, requireRole('ADMIN'), (_req, res) => {
  const db = loadDatabase();
  res.json({
    settings: db.settings,
    aiStatus: getAiProvidersStatus(db.settings.activeAiProvider, db.settings.activeAiModels),
  });
});

app.patch('/api/admin/settings', requireAuth, requireRole('ADMIN'), (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    schoolNameTh: z.string().min(2).max(160).optional(),
    schoolNameEn: z.string().min(2).max(160).optional(),
    academicTerm: z.string().min(2).max(80).optional(),
    defaultLanguage: z.enum(['th', 'en']).optional(),
    allowStudentSelfRegistration: z.boolean().optional(),
    maxUploadSizeMb: z.number().min(1).max(100).optional(),
    activeAiProvider: z.enum(['gemini', 'openai', 'compatible']).optional(),
    activeAiModels: z
      .object({
        gemini: z.string().min(1).max(80).optional(),
        openai: z.string().min(1).max(80).optional(),
        compatible: z.string().min(1).max(80).optional(),
      })
      .optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid settings payload.' });
    return;
  }

  const settings = mutateDatabase((db) => {
    if (parsed.data.schoolNameTh !== undefined) db.settings.schoolNameTh = parsed.data.schoolNameTh;
    if (parsed.data.schoolNameEn !== undefined) db.settings.schoolNameEn = parsed.data.schoolNameEn;
    if (parsed.data.academicTerm !== undefined) db.settings.academicTerm = parsed.data.academicTerm;
    if (parsed.data.defaultLanguage !== undefined) db.settings.defaultLanguage = parsed.data.defaultLanguage;
    if (parsed.data.allowStudentSelfRegistration !== undefined) {
      db.settings.allowStudentSelfRegistration = parsed.data.allowStudentSelfRegistration;
    }
    if (parsed.data.maxUploadSizeMb !== undefined) {
      db.settings.maxUploadSizeMb = parsed.data.maxUploadSizeMb;
    }
    if (parsed.data.activeAiProvider !== undefined) {
      db.settings.activeAiProvider = parsed.data.activeAiProvider;
    }
    if (parsed.data.activeAiModels) {
      db.settings.activeAiModels = {
        ...db.settings.activeAiModels,
        ...parsed.data.activeAiModels,
      };
    }
    db.settings.updatedAt = new Date().toISOString();

    appendActivityLog(
      db,
      req.currentUser!,
      'SETTINGS_UPDATED',
      'settings',
      'platform',
      `Updated platform/AI settings (provider: ${db.settings.activeAiProvider})`
    );
    return db.settings;
  });

  res.json({
    settings,
    aiStatus: getAiProvidersStatus(settings.activeAiProvider, settings.activeAiModels),
  });
});

// ============================================================================
// SUBJECTS & CLASSES ROUTES
// ============================================================================

app.get('/api/subjects', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = loadDatabase();
  const actor = req.currentUser!;
  if (actor.role === 'TEACHER' && actor.subjectIds.length > 0) {
    // Still show full subject catalog for display, plus mark assigned ones
    res.json({ subjects: db.subjects, assignedSubjectIds: actor.subjectIds });
    return;
  }
  res.json({ subjects: db.subjects, assignedSubjectIds: actor.subjectIds });
});

app.post('/api/subjects', requireAuth, requireRole('ADMIN'), (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    code: z.string().min(2).max(32),
    nameTh: z.string().min(2).max(120),
    nameEn: z.string().min(2).max(120),
    description: z.string().max(400).optional(),
    teacherIds: z.array(z.string()).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid subject fields.' });
    return;
  }

  const subject = mutateDatabase((db) => {
    const now = new Date().toISOString();
    const item = {
      id: generateId('sub'),
      code: parsed.data.code.trim().toUpperCase(),
      nameTh: parsed.data.nameTh.trim(),
      nameEn: parsed.data.nameEn.trim(),
      description: parsed.data.description?.trim() ?? '',
      teacherIds: parsed.data.teacherIds ?? [],
      createdAt: now,
      updatedAt: now,
    };
    db.subjects.push(item);
    appendActivityLog(db, req.currentUser!, 'SUBJECT_CREATED', 'subject', item.id, item.nameTh);
    return item;
  });

  res.status(201).json({ subject });
});

app.patch('/api/subjects/:id', requireAuth, requireRole('ADMIN'), (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    code: z.string().min(2).max(32).optional(),
    nameTh: z.string().min(2).max(120).optional(),
    nameEn: z.string().min(2).max(120).optional(),
    description: z.string().max(400).optional(),
    teacherIds: z.array(z.string()).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid subject update payload.' });
    return;
  }

  const updated = mutateDatabase((db) => {
    const item = db.subjects.find((s) => s.id === req.params.id);
    if (!item) return null;
    if (parsed.data.code !== undefined) item.code = parsed.data.code.trim().toUpperCase();
    if (parsed.data.nameTh !== undefined) item.nameTh = parsed.data.nameTh.trim();
    if (parsed.data.nameEn !== undefined) item.nameEn = parsed.data.nameEn.trim();
    if (parsed.data.description !== undefined) item.description = parsed.data.description.trim();
    if (parsed.data.teacherIds !== undefined) item.teacherIds = parsed.data.teacherIds;
    item.updatedAt = new Date().toISOString();
    return item;
  });

  if (!updated) {
    res.status(404).json({ error: 'Subject not found.' });
    return;
  }
  res.json({ subject: updated });
});

app.delete('/api/subjects/:id', requireAuth, requireRole('ADMIN'), (req: AuthenticatedRequest, res) => {
  const deleted = mutateDatabase((db) => {
    const idx = db.subjects.findIndex((s) => s.id === req.params.id);
    if (idx === -1) return null;
    const [removed] = db.subjects.splice(idx, 1);
    appendActivityLog(db, req.currentUser!, 'SUBJECT_DELETED', 'subject', removed.id, removed.nameTh);
    return removed;
  });
  if (!deleted) {
    res.status(404).json({ error: 'Subject not found.' });
    return;
  }
  res.json({ ok: true });
});

app.get('/api/classes', requireAuth, (_req, res) => {
  const db = loadDatabase();
  res.json({ classes: db.classes });
});

app.post('/api/classes', requireAuth, requireRole('ADMIN'), (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    name: z.string().min(1).max(80),
    gradeLevel: z.string().min(1).max(60),
    academicYear: z.string().min(2).max(20),
    homeroomTeacherId: z.string().optional(),
    subjectIds: z.array(z.string()).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid class fields.' });
    return;
  }

  const cls = mutateDatabase((db) => {
    const now = new Date().toISOString();
    const item = {
      id: generateId('cls'),
      name: parsed.data.name.trim(),
      gradeLevel: parsed.data.gradeLevel.trim(),
      academicYear: parsed.data.academicYear.trim(),
      homeroomTeacherId: parsed.data.homeroomTeacherId,
      studentIds: [],
      subjectIds: parsed.data.subjectIds ?? db.subjects.map((s) => s.id),
      createdAt: now,
      updatedAt: now,
    };
    db.classes.push(item);
    appendActivityLog(db, req.currentUser!, 'CLASS_CREATED', 'class', item.id, item.name);
    return item;
  });

  res.status(201).json({ classItem: cls });
});

app.patch('/api/classes/:id', requireAuth, requireRole('ADMIN'), (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    name: z.string().min(1).max(80).optional(),
    gradeLevel: z.string().min(1).max(60).optional(),
    academicYear: z.string().min(2).max(20).optional(),
    homeroomTeacherId: z.string().optional(),
    subjectIds: z.array(z.string()).optional(),
    studentIds: z.array(z.string()).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid class update payload.' });
    return;
  }

  const updated = mutateDatabase((db) => {
    const item = db.classes.find((c) => c.id === req.params.id);
    if (!item) return null;
    if (parsed.data.name !== undefined) item.name = parsed.data.name.trim();
    if (parsed.data.gradeLevel !== undefined) item.gradeLevel = parsed.data.gradeLevel.trim();
    if (parsed.data.academicYear !== undefined) item.academicYear = parsed.data.academicYear.trim();
    if (parsed.data.homeroomTeacherId !== undefined) {
      item.homeroomTeacherId = parsed.data.homeroomTeacherId;
    }
    if (parsed.data.subjectIds !== undefined) item.subjectIds = parsed.data.subjectIds;
    if (parsed.data.studentIds !== undefined) item.studentIds = parsed.data.studentIds;
    item.updatedAt = new Date().toISOString();
    return item;
  });

  if (!updated) {
    res.status(404).json({ error: 'Class not found.' });
    return;
  }
  res.json({ classItem: updated });
});

app.delete('/api/classes/:id', requireAuth, requireRole('ADMIN'), (req: AuthenticatedRequest, res) => {
  const deleted = mutateDatabase((db) => {
    const idx = db.classes.findIndex((c) => c.id === req.params.id);
    if (idx === -1) return null;
    const [removed] = db.classes.splice(idx, 1);
    appendActivityLog(db, req.currentUser!, 'CLASS_DELETED', 'class', removed.id, removed.name);
    return removed;
  });
  if (!deleted) {
    res.status(404).json({ error: 'Class not found.' });
    return;
  }
  res.json({ ok: true });
});

// ============================================================================
// FILE UPLOAD & LEARNING MATERIALS ROUTES
// ============================================================================

app.get('/api/materials', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = loadDatabase();
  const actor = req.currentUser!;

  let list = db.materials;
  if (actor.role === 'STUDENT') {
    list = list.filter(
      (m) => m.classIds.length === 0 || m.classIds.some((cid) => actor.classIds.includes(cid))
    );
  }
  res.json({ materials: list });
});

app.post(
  '/api/materials/upload',
  requireAuth,
  requireRole('ADMIN', 'TEACHER'),
  (req: AuthenticatedRequest, res, next) => {
    uploadMiddleware.array('files', 10)(req, res, (err) => {
      if (err) {
        res.status(400).json({ error: err.message || 'File upload failed.' });
        return;
      }
      next();
    });
  },
  async (req: AuthenticatedRequest, res) => {
    const files = req.files as Express.Multer.File[] | undefined;
    if (!files || files.length === 0) {
      res.status(400).json({ error: 'No files were uploaded.' });
      return;
    }

    const dbSnapshot = loadDatabase();
    const subjectId =
      typeof req.body.subjectId === 'string' && req.body.subjectId.trim()
        ? req.body.subjectId.trim()
        : dbSnapshot.subjects[0]?.id ?? 'sub_math';
    const category =
      typeof req.body.category === 'string' && req.body.category.trim()
        ? req.body.category.trim()
        : 'เอกสารประกอบการสอน';

    let classIds: string[] = [];
    if (typeof req.body.classIds === 'string' && req.body.classIds.trim()) {
      try {
        const parsed = JSON.parse(req.body.classIds);
        if (Array.isArray(parsed)) classIds = parsed.map(String);
      } catch {
        classIds = req.body.classIds.split(',').map((s: string) => s.trim()).filter(Boolean);
      }
    }

    const customTitle = typeof req.body.title === 'string' ? req.body.title.trim() : '';
    const createdMaterials = [];

    for (const file of files) {
      const ext = path.extname(file.originalname).toLowerCase();
      let extracted;
      try {
        extracted = await extractDocumentContent(file.filename, ext, file.mimetype);
      } catch (extractErr) {
        extracted = {
          rawText: '',
          headings: [],
          tables: [],
          pageOrSlideCount: null,
          extractionMethod: 'binary-fallback' as const,
          extractedAt: new Date().toISOString(),
          warning:
            extractErr instanceof Error
              ? `Extraction error: ${extractErr.message}`
              : 'Extraction failed',
        };
      }

      const material = mutateDatabase((db) => {
        const now = new Date().toISOString();
        const item = {
          id: generateId('mat'),
          title:
            files.length === 1 && customTitle
              ? customTitle
              : path.basename(file.originalname, ext),
          originalFilename: file.originalname,
          storedFilename: file.filename,
          extension: ext,
          mimeType: file.mimetype,
          sizeBytes: file.size,
          category,
          subjectId,
          classIds,
          uploaderId: req.currentUser!.id,
          uploaderName: req.currentUser!.fullName,
          extracted,
          createdAt: now,
          updatedAt: now,
        };
        db.materials.unshift(item);

        appendActivityLog(
          db,
          req.currentUser!,
          'MATERIAL_UPLOADED',
          'material',
          item.id,
          `Uploaded ${item.originalFilename} (${(item.sizeBytes / 1024).toFixed(1)} KB)`
        );
        appendNotification(db, {
          recipientId: 'STUDENT',
          recipientRole: 'STUDENT',
          type: 'new_material',
          titleTh: `เอกสารการเรียนใหม่: ${item.title}`,
          titleEn: `New Learning Material: ${item.title}`,
          messageTh: `${req.currentUser!.fullName} ได้อัปโหลดเอกสาร ${item.originalFilename}`,
          messageEn: `${req.currentUser!.fullName} uploaded ${item.originalFilename}`,
          relatedId: item.id,
        });
        return item;
      });

      createdMaterials.push(material);
    }

    res.status(201).json({ materials: createdMaterials });
  }
);

app.get('/api/materials/:id/download', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = loadDatabase();
  const mat = db.materials.find((m) => m.id === req.params.id);
  if (!mat) {
    res.status(404).json({ error: 'Material not found.' });
    return;
  }

  const actor = req.currentUser!;
  if (
    actor.role === 'STUDENT' &&
    mat.classIds.length > 0 &&
    !mat.classIds.some((cid) => actor.classIds.includes(cid))
  ) {
    res.status(403).json({ error: 'Forbidden: You do not have access to this class material.' });
    return;
  }

  try {
    const filePath = resolveSafeUploadPath(mat.storedFilename);
    if (!fs.existsSync(filePath)) {
      res.status(404).json({ error: 'Stored file missing on disk.' });
      return;
    }
    res.download(filePath, mat.originalFilename);
  } catch {
    res.status(400).json({ error: 'Invalid file reference.' });
  }
});

app.get('/api/materials/:id/preview', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = loadDatabase();
  const mat = db.materials.find((m) => m.id === req.params.id);
  if (!mat) {
    res.status(404).json({ error: 'Material not found.' });
    return;
  }

  const actor = req.currentUser!;
  if (
    actor.role === 'STUDENT' &&
    mat.classIds.length > 0 &&
    !mat.classIds.some((cid) => actor.classIds.includes(cid))
  ) {
    res.status(403).json({ error: 'Forbidden' });
    return;
  }

  try {
    const filePath = resolveSafeUploadPath(mat.storedFilename);
    if (!fs.existsSync(filePath)) {
      res.status(404).json({ error: 'Stored file missing on disk.' });
      return;
    }
    if (['.pdf', '.jpg', '.jpeg', '.png', '.txt'].includes(mat.extension.toLowerCase())) {
      res.setHeader('Content-Type', mat.mimeType || 'application/octet-stream');
      res.setHeader('Content-Disposition', 'inline');
      fs.createReadStream(filePath).pipe(res);
      return;
    }
    res.json({
      id: mat.id,
      title: mat.title,
      extracted: mat.extracted,
      aiAnalysis: mat.aiAnalysis,
    });
  } catch {
    res.status(400).json({ error: 'Invalid file reference.' });
  }
});

app.patch(
  '/api/materials/:id',
  requireAuth,
  requireRole('ADMIN', 'TEACHER'),
  (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      title: z.string().min(1).max(200).optional(),
      category: z.string().min(1).max(80).optional(),
      subjectId: z.string().optional(),
      classIds: z.array(z.string()).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid material update fields.' });
      return;
    }

    const updated = mutateDatabase((db) => {
      const mat = db.materials.find((m) => m.id === req.params.id);
      if (!mat) return null;
      if (req.currentUser!.role === 'TEACHER' && mat.uploaderId !== req.currentUser!.id) {
        throw new Error('FORBIDDEN_OWNER');
      }
      if (parsed.data.title !== undefined) mat.title = parsed.data.title.trim();
      if (parsed.data.category !== undefined) mat.category = parsed.data.category.trim();
      if (parsed.data.subjectId !== undefined) mat.subjectId = parsed.data.subjectId;
      if (parsed.data.classIds !== undefined) mat.classIds = parsed.data.classIds;
      mat.updatedAt = new Date().toISOString();
      return mat;
    });

    if (!updated) {
      res.status(404).json({ error: 'Material not found.' });
      return;
    }
    res.json({ material: updated });
  }
);

app.delete(
  '/api/materials/:id',
  requireAuth,
  requireRole('ADMIN', 'TEACHER'),
  (req: AuthenticatedRequest, res) => {
    try {
      const removed = mutateDatabase((db) => {
        const idx = db.materials.findIndex((m) => m.id === req.params.id);
        if (idx === -1) return null;
        const mat = db.materials[idx];
        if (req.currentUser!.role === 'TEACHER' && mat.uploaderId !== req.currentUser!.id) {
          throw new Error('FORBIDDEN_OWNER');
        }
        db.materials.splice(idx, 1);
        appendActivityLog(
          db,
          req.currentUser!,
          'MATERIAL_DELETED',
          'material',
          mat.id,
          `Deleted ${mat.originalFilename}`
        );
        return mat;
      });

      if (!removed) {
        res.status(404).json({ error: 'Material not found.' });
        return;
      }

      try {
        const filePath = resolveSafeUploadPath(removed.storedFilename);
        if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
      } catch {
        // Ignore missing file on disk
      }

      res.json({ ok: true });
    } catch (err) {
      if (err instanceof Error && err.message === 'FORBIDDEN_OWNER') {
        res.status(403).json({ error: 'You can only delete files you uploaded.' });
        return;
      }
      res.status(500).json({ error: 'Failed to delete material.' });
    }
  }
);

// ============================================================================
// AI CONFIGURATION, DOCUMENT READER & EXAM GENERATOR ROUTES
// ============================================================================

app.get('/api/ai/status', requireAuth, requireRole('ADMIN', 'TEACHER'), (_req, res) => {
  const db = loadDatabase();
  res.json(getAiProvidersStatus(db.settings.activeAiProvider, db.settings.activeAiModels));
});

app.post('/api/ai/test-connection', requireAuth, requireRole('ADMIN'), async (req, res) => {
  const schema = z.object({
    provider: z.enum(['gemini', 'openai', 'compatible']).optional(),
    model: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body ?? {});
  const db = loadDatabase();
  const provider: AiProviderId =
    parsed.success && parsed.data.provider
      ? parsed.data.provider
      : db.settings.activeAiProvider;
  const model =
    (parsed.success && parsed.data.model) || db.settings.activeAiModels[provider];

  try {
    const result = await testAiProviderConnection(provider, model);
    res.json(result);
  } catch (err) {
    if (err instanceof AiConfigurationError) {
      res.status(err.statusCode).json({ error: err.message, errorCode: err.errorCode });
      return;
    }
    res.status(500).json({ error: 'Connection test failed.' });
  }
});

app.post(
  '/api/ai/analyze-material/:id',
  requireAuth,
  requireRole('ADMIN', 'TEACHER'),
  rateLimit(20, 60_000),
  async (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const mat = db.materials.find((m) => m.id === req.params.id);
    if (!mat) {
      res.status(404).json({ error: 'Material not found.' });
      return;
    }

    const lang =
      req.body?.language === 'en' || req.body?.language === 'th'
        ? req.body.language
        : req.currentUser!.preferredLanguage;
    const provider = db.settings.activeAiProvider;
    const model = db.settings.activeAiModels[provider];
    const subject = db.subjects.find((s) => s.id === mat.subjectId);
    const subjectName = subject ? `${subject.nameTh} (${subject.nameEn})` : mat.subjectId;

    try {
      let ocrTextUpdate: string | undefined;
      if ((!mat.extracted?.rawText || mat.extracted.rawText.length < 40) && mat.extracted?.needsVisionOcr) {
        ocrTextUpdate = await runImageOrPdfVisionOcr(mat, provider, model);
        mat.extracted.rawText = ocrTextUpdate;
        mat.extracted.needsVisionOcr = false;
        mat.extracted.warning = undefined;
      }

      const analysis = await analyzeDocumentWithAi(mat, subjectName, provider, model, lang);

      const updated = mutateDatabase((state) => {
        const target = state.materials.find((m) => m.id === mat.id);
        if (!target) return null;
        if (ocrTextUpdate && target.extracted) {
          target.extracted.rawText = ocrTextUpdate;
          target.extracted.needsVisionOcr = false;
          target.extracted.warning = undefined;
        }
        target.aiAnalysis = analysis;
        target.updatedAt = new Date().toISOString();
        appendActivityLog(
          state,
          req.currentUser!,
          'AI_DOCUMENT_ANALYZED',
          'material',
          target.id,
          `Analyzed ${target.title} using ${provider}/${model}`
        );
        return target;
      });

      res.json({ material: updated });
    } catch (err) {
      if (err instanceof AiConfigurationError) {
        res.status(err.statusCode).json({ error: err.message, errorCode: err.errorCode });
        return;
      }
      res.status(500).json({ error: 'Document analysis failed.' });
    }
  }
);

app.post(
  '/api/ai/generate-exam',
  requireAuth,
  requireRole('ADMIN', 'TEACHER'),
  rateLimit(15, 60_000),
  async (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      materialIds: z.array(z.string()).min(1),
      examTitle: z.string().min(1).max(160),
      subjectId: z.string().min(1),
      difficulty: z.enum(['easy', 'medium', 'hard', 'very_hard', 'custom']),
      customDifficultyNote: z.string().max(120).optional(),
      questionCount: z.number().int().min(1).max(60),
      totalScore: z.number().min(1).max(500),
      questionTypes: z
        .array(
          z.enum([
            'multiple_choice',
            'true_false',
            'short_answer',
            'fill_blank',
            'matching',
            'essay',
            'problem_solving',
            'critical_thinking',
          ])
        )
        .min(1),
      language: z.enum(['th', 'en']).default('th'),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid AI exam generation configuration.' });
      return;
    }

    const db = loadDatabase();
    const selectedMaterials = db.materials.filter((m) =>
      parsed.data.materialIds.includes(m.id)
    );
    if (selectedMaterials.length === 0) {
      res.status(404).json({ error: 'No matching source materials found.' });
      return;
    }

    const provider = db.settings.activeAiProvider;
    const model = db.settings.activeAiModels[provider];
    const subject = db.subjects.find((s) => s.id === parsed.data.subjectId);
    const subjectName = subject ? `${subject.nameTh} (${subject.nameEn})` : parsed.data.subjectId;

    try {
      const questions = await generateQuestionsWithAi(
        {
          examTitle: parsed.data.examTitle,
          subjectName,
          difficulty: parsed.data.difficulty as DifficultyLevel,
          customDifficultyNote: parsed.data.customDifficultyNote,
          questionCount: parsed.data.questionCount,
          totalScore: parsed.data.totalScore,
          questionTypes: parsed.data.questionTypes as QuestionType[],
          language: parsed.data.language,
        },
        selectedMaterials,
        provider,
        model
      );

      mutateDatabase((state) => {
        state.aiJobs.unshift({
          id: generateId('aijob'),
          teacherId: req.currentUser!.id,
          provider,
          model,
          materialIds: parsed.data.materialIds,
          questionCount: questions.length,
          status: 'completed',
          createdAt: new Date().toISOString(),
        });
        appendActivityLog(
          state,
          req.currentUser!,
          'AI_EXAM_GENERATED',
          'examination',
          undefined,
          `Generated ${questions.length} questions for "${parsed.data.examTitle}" using ${provider}/${model}`
        );
      });

      res.json({ questions, provider, model });
    } catch (err) {
      if (err instanceof AiConfigurationError) {
        mutateDatabase((state) => {
          state.aiJobs.unshift({
            id: generateId('aijob'),
            teacherId: req.currentUser!.id,
            provider,
            model,
            materialIds: parsed.data.materialIds,
            questionCount: parsed.data.questionCount,
            status: 'failed',
            errorMessage: err.message,
            createdAt: new Date().toISOString(),
          });
        });
        res.status(err.statusCode).json({ error: err.message, errorCode: err.errorCode });
        return;
      }
      res.status(500).json({ error: 'AI examination generation failed.' });
    }
  }
);

app.post(
  '/api/ai/regenerate-question',
  requireAuth,
  requireRole('ADMIN', 'TEACHER'),
  rateLimit(25, 60_000),
  async (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      materialIds: z.array(z.string()).min(1),
      subjectId: z.string().min(1),
      language: z.enum(['th', 'en']).default('th'),
      existingQuestion: z.any(),
      otherQuestions: z.array(z.any()).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid regeneration request.' });
      return;
    }

    const db = loadDatabase();
    const materials = db.materials.filter((m) => parsed.data.materialIds.includes(m.id));
    if (materials.length === 0) {
      res.status(404).json({ error: 'Source materials not found.' });
      return;
    }

    const provider = db.settings.activeAiProvider;
    const model = db.settings.activeAiModels[provider];
    const subject = db.subjects.find((s) => s.id === parsed.data.subjectId);
    const subjectName = subject ? `${subject.nameTh} (${subject.nameEn})` : parsed.data.subjectId;

    try {
      const question = await regenerateSingleQuestionWithAi(
        parsed.data.existingQuestion as ExamQuestion,
        (parsed.data.otherQuestions ?? []) as ExamQuestion[],
        materials,
        subjectName,
        parsed.data.language,
        provider,
        model
      );
      res.json({ question });
    } catch (err) {
      if (err instanceof AiConfigurationError) {
        res.status(err.statusCode).json({ error: err.message, errorCode: err.errorCode });
        return;
      }
      res.status(500).json({ error: 'Question regeneration failed.' });
    }
  }
);

app.post(
  '/api/ai/suggest-grade',
  requireAuth,
  requireRole('ADMIN', 'TEACHER'),
  async (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      examId: z.string(),
      attemptId: z.string(),
      questionId: z.string(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid grading suggestion payload.' });
      return;
    }

    const db = loadDatabase();
    const exam = db.examinations.find((e) => e.id === parsed.data.examId);
    const attempt = db.attempts.find((a) => a.id === parsed.data.attemptId);
    if (!exam || !attempt) {
      res.status(404).json({ error: 'Exam or attempt not found.' });
      return;
    }
    const question = exam.questions.find((q) => q.id === parsed.data.questionId);
    if (!question) {
      res.status(404).json({ error: 'Question not found.' });
      return;
    }
    const studentAnswer = attempt.answers[question.id]?.answer ?? '';
    const provider = db.settings.activeAiProvider;
    const model = db.settings.activeAiModels[provider];

    try {
      const suggestion = await suggestWrittenGradeWithAi(
        question,
        studentAnswer,
        req.currentUser!.preferredLanguage,
        provider,
        model
      );
      mutateDatabase((state) => {
        const targetAttempt = state.attempts.find((a) => a.id === attempt.id);
        if (targetAttempt && targetAttempt.answers[question.id]) {
          targetAttempt.answers[question.id].aiSuggestedScore = suggestion.suggestedScore;
          targetAttempt.answers[question.id].aiSuggestedReasoning = suggestion.reasoning;
        }
      });
      res.json(suggestion);
    } catch (err) {
      if (err instanceof AiConfigurationError) {
        res.status(err.statusCode).json({ error: err.message, errorCode: err.errorCode });
        return;
      }
      res.status(500).json({ error: 'Failed to generate AI grading suggestion.' });
    }
  }
);

// ============================================================================
// EXAMINATIONS CRUD ROUTES
// ============================================================================

app.get('/api/exams', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = loadDatabase();
  const actor = req.currentUser!;

  if (actor.role === 'ADMIN') {
    res.json({
      exams: db.examinations.map((e) => ({
        ...e,
        effectiveStatus: resolveEffectiveExamStatus(e),
      })),
    });
    return;
  }

  if (actor.role === 'TEACHER') {
    const teacherExams = db.examinations
      .filter(
        (e) =>
          e.teacherId === actor.id ||
          actor.subjectIds.length === 0 ||
          actor.subjectIds.includes(e.subjectId)
      )
      .map((e) => ({
        ...e,
        effectiveStatus: resolveEffectiveExamStatus(e),
      }));
    res.json({ exams: teacherExams });
    return;
  }

  // Students only see published/scheduled/active/closed exams assigned to their classes (or open)
  const studentExams = db.examinations
    .filter((e) => e.status !== 'draft' && e.status !== 'archived')
    .filter(
      (e) => e.classIds.length === 0 || e.classIds.some((cid) => actor.classIds.includes(cid))
    )
    .map((e) => sanitizeExamForStudent(e, false));

  res.json({ exams: studentExams });
});

app.get('/api/exams/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = loadDatabase();
  const exam = db.examinations.find((e) => e.id === req.params.id);
  if (!exam) {
    res.status(404).json({ error: 'Examination not found.' });
    return;
  }

  const actor = req.currentUser!;
  if (actor.role === 'STUDENT') {
    if (exam.status === 'draft' || exam.status === 'archived') {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }
    res.json({ exam: sanitizeExamForStudent(exam, false) });
    return;
  }

  res.json({ exam: { ...exam, effectiveStatus: resolveEffectiveExamStatus(exam) } });
});

const questionSchema = z.object({
  id: z.string().optional(),
  orderIndex: z.number().optional(),
  type: z.enum([
    'multiple_choice',
    'true_false',
    'short_answer',
    'fill_blank',
    'matching',
    'essay',
    'problem_solving',
    'critical_thinking',
  ]),
  questionText: z.string().min(1),
  imageUrl: z.string().max(500).optional(),
  imageCaption: z.string().max(300).optional(),
  options: z
    .array(
      z.object({
        id: z.string(),
        label: z.string(),
        text: z.string(),
        imageUrl: z.string().max(500).optional(),
      })
    )
    .default([]),
  matchingPairs: z.array(z.object({ left: z.string(), right: z.string() })).optional(),
  correctAnswer: z.string().default(''),
  acceptableAnswers: z.array(z.string()).optional(),
  explanation: z.string().default(''),
  difficulty: z.enum(['easy', 'medium', 'hard', 'very_hard', 'custom']).default('medium'),
  topic: z.string().default('General'),
  points: z.number().min(0.5).max(100).default(1),
  sourceReference: z.string().default(''),
});

const examPayloadSchema = z.object({
  title: z.string().min(1).max(180),
  description: z.string().max(1000).default(''),
  instructions: z.string().max(1500).default(''),
  subjectId: z.string().min(1),
  classIds: z.array(z.string()).default([]),
  difficulty: z.enum(['easy', 'medium', 'hard', 'very_hard', 'custom']).default('medium'),
  totalScore: z.number().min(1).max(1000).default(20),
  passingScore: z.number().min(0).max(1000).default(10),
  durationMinutes: z.number().int().min(1).max(360).default(60),
  startDate: z.string().nullable().optional(),
  endDate: z.string().nullable().optional(),
  maxAttempts: z.number().int().min(1).max(20).default(1),
  randomizeQuestions: z.boolean().default(false),
  randomizeOptions: z.boolean().default(false),
  showAnswersAfterSubmit: z.boolean().default(true),
  resultsReleased: z.boolean().default(true),
  status: z.enum(['draft', 'published', 'scheduled', 'active', 'closed', 'archived']).default('draft'),
  formViewMode: z.enum(['all_in_one', 'one_by_one']).default('all_in_one'),
  sourceMaterialIds: z.array(z.string()).default([]),
  questions: z.array(questionSchema).min(1),
});

app.post(
  '/api/exams/images',
  requireAuth,
  requireRole('ADMIN', 'TEACHER'),
  (req: AuthenticatedRequest, res) => {
    examImageUpload.single('image')(req, res, (err) => {
      if (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Image upload failed' });
        return;
      }
      if (!req.file) {
        res.status(400).json({ error: 'No image file provided.' });
        return;
      }
      res.status(201).json({
        imageUrl: `/api/exams/images/${req.file.filename}`,
        filename: req.file.filename,
        originalFilename: req.file.originalname,
      });
    });
  }
);

app.get('/api/exams/images/:filename', requireAuth, (req: AuthenticatedRequest, res) => {
  const safeName = path.basename(String(req.params.filename || ''));
  const ext = path.extname(safeName).toLowerCase();
  if (!EXAM_IMAGE_EXTENSIONS.has(ext)) {
    res.status(400).json({ error: 'Invalid image extension.' });
    return;
  }
  try {
    const filePath = resolveSafeUploadPath(safeName);
    if (!fs.existsSync(filePath)) {
      res.status(404).json({ error: 'Image not found.' });
      return;
    }
    res.setHeader('Content-Type', ext === '.png' ? 'image/png' : 'image/jpeg');
    res.setHeader('Content-Disposition', 'inline');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    fs.createReadStream(filePath).pipe(res);
  } catch {
    res.status(400).json({ error: 'Invalid image reference.' });
  }
});

app.post('/api/exams', requireAuth, requireRole('ADMIN', 'TEACHER'), (req: AuthenticatedRequest, res) => {
  const parsed = examPayloadSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid examination configuration or questions.' });
    return;
  }

  const exam = mutateDatabase((db) => {
    const now = new Date().toISOString();
    const normalizedQuestions: ExamQuestion[] = parsed.data.questions.map((q, idx) => ({
      ...q,
      id: q.id || generateId('q'),
      orderIndex: idx + 1,
    }));

    const computedTotal = normalizedQuestions.reduce((sum, q) => sum + q.points, 0);

    const item: Examination = {
      id: generateId('exam'),
      code: `EX-${Math.floor(1000 + Math.random() * 9000)}`,
      title: parsed.data.title.trim(),
      description: parsed.data.description,
      instructions:
        parsed.data.instructions ||
        'กรุณาอ่านคำถามให้ละเอียดและตรวจสอบคำตอบก่อนกดส่งข้อสอบ ระบบจะบันทึกคำตอบอัตโนมัติระหว่างทำข้อสอบ',
      subjectId: parsed.data.subjectId,
      classIds: parsed.data.classIds,
      teacherId: req.currentUser!.id,
      teacherName: req.currentUser!.fullName,
      difficulty: parsed.data.difficulty,
      totalScore: parsed.data.totalScore || computedTotal,
      passingScore: parsed.data.passingScore,
      durationMinutes: parsed.data.durationMinutes,
      startDate: parsed.data.startDate ?? null,
      endDate: parsed.data.endDate ?? null,
      maxAttempts: parsed.data.maxAttempts,
      randomizeQuestions: parsed.data.randomizeQuestions,
      randomizeOptions: parsed.data.randomizeOptions,
      showAnswersAfterSubmit: parsed.data.showAnswersAfterSubmit,
      resultsReleased: parsed.data.resultsReleased,
      status: parsed.data.status,
      formViewMode: parsed.data.formViewMode,
      sourceMaterialIds: parsed.data.sourceMaterialIds,
      questions: normalizedQuestions,
      createdAt: now,
      updatedAt: now,
    };

    db.examinations.unshift(item);
    appendActivityLog(
      db,
      req.currentUser!,
      'EXAM_CREATED',
      'examination',
      item.id,
      `Created exam "${item.title}" (${item.questions.length} questions, status: ${item.status})`
    );

    if (item.status === 'published' || item.status === 'active' || item.status === 'scheduled') {
      appendNotification(db, {
        recipientId: 'STUDENT',
        recipientRole: 'STUDENT',
        type: 'new_exam',
        titleTh: `แบบทดสอบใหม่: ${item.title}`,
        titleEn: `New Examination: ${item.title}`,
        messageTh: `เปิดให้เข้าทำข้อสอบ "${item.title}" (${item.durationMinutes} นาที)`,
        messageEn: `Examination "${item.title}" is now available (${item.durationMinutes} min).`,
        relatedId: item.id,
      });
    }

    return item;
  });

  res.status(201).json({ exam });
});

app.patch(
  '/api/exams/:id',
  requireAuth,
  requireRole('ADMIN', 'TEACHER'),
  (req: AuthenticatedRequest, res) => {
    const partialSchema = examPayloadSchema.partial();
    const parsed = partialSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid examination update fields.' });
      return;
    }

    try {
      const updated = mutateDatabase((db) => {
        const exam = db.examinations.find((e) => e.id === req.params.id);
        if (!exam) return null;
        if (req.currentUser!.role === 'TEACHER' && exam.teacherId !== req.currentUser!.id) {
          throw new Error('FORBIDDEN_OWNER');
        }

        const prevStatus = exam.status;
        const prevReleased = exam.resultsReleased;
        const d = parsed.data;

        if (d.title !== undefined) exam.title = d.title.trim();
        if (d.description !== undefined) exam.description = d.description;
        if (d.instructions !== undefined) exam.instructions = d.instructions;
        if (d.subjectId !== undefined) exam.subjectId = d.subjectId;
        if (d.classIds !== undefined) exam.classIds = d.classIds;
        if (d.difficulty !== undefined) exam.difficulty = d.difficulty;
        if (d.totalScore !== undefined) exam.totalScore = d.totalScore;
        if (d.passingScore !== undefined) exam.passingScore = d.passingScore;
        if (d.durationMinutes !== undefined) exam.durationMinutes = d.durationMinutes;
        if (d.startDate !== undefined) exam.startDate = d.startDate;
        if (d.endDate !== undefined) exam.endDate = d.endDate;
        if (d.maxAttempts !== undefined) exam.maxAttempts = d.maxAttempts;
        if (d.randomizeQuestions !== undefined) exam.randomizeQuestions = d.randomizeQuestions;
        if (d.randomizeOptions !== undefined) exam.randomizeOptions = d.randomizeOptions;
        if (d.showAnswersAfterSubmit !== undefined) {
          exam.showAnswersAfterSubmit = d.showAnswersAfterSubmit;
        }
        if (d.resultsReleased !== undefined) exam.resultsReleased = d.resultsReleased;
        if (d.status !== undefined) exam.status = d.status;
        if (d.formViewMode !== undefined) exam.formViewMode = d.formViewMode;
        if (d.sourceMaterialIds !== undefined) exam.sourceMaterialIds = d.sourceMaterialIds;
        if (d.questions !== undefined) {
          exam.questions = d.questions.map((q, idx) => ({
            ...q,
            id: q.id || generateId('q'),
            orderIndex: idx + 1,
          }));
        }
        exam.updatedAt = new Date().toISOString();

        appendActivityLog(
          db,
          req.currentUser!,
          'EXAM_UPDATED',
          'examination',
          exam.id,
          `Updated exam "${exam.title}" (status: ${exam.status})`
        );

        if (prevStatus === 'draft' && exam.status === 'published') {
          appendNotification(db, {
            recipientId: 'STUDENT',
            recipientRole: 'STUDENT',
            type: 'new_exam',
            titleTh: `ประกาศเปิดสอบ: ${exam.title}`,
            titleEn: `Examination Published: ${exam.title}`,
            messageTh: `แบบทดสอบ "${exam.title}" พร้อมให้เข้าสอบแล้ว`,
            messageEn: `Examination "${exam.title}" has been published.`,
            relatedId: exam.id,
          });
        }
        if (!prevReleased && exam.resultsReleased) {
          appendNotification(db, {
            recipientId: 'STUDENT',
            recipientRole: 'STUDENT',
            type: 'results_released',
            titleTh: `ประกาศผลสอบ: ${exam.title}`,
            titleEn: `Results Released: ${exam.title}`,
            messageTh: `ผลคะแนนแบบทดสอบ "${exam.title}" เปิดให้ตรวจสอบแล้ว`,
            messageEn: `Results for "${exam.title}" are now available.`,
            relatedId: exam.id,
          });
        }
        return exam;
      });

      if (!updated) {
        res.status(404).json({ error: 'Examination not found.' });
        return;
      }
      res.json({ exam: updated });
    } catch (err) {
      if (err instanceof Error && err.message === 'FORBIDDEN_OWNER') {
        res.status(403).json({ error: 'You can only edit examinations you created.' });
        return;
      }
      res.status(500).json({ error: 'Failed to update examination.' });
    }
  }
);

app.post(
  '/api/exams/:id/duplicate',
  requireAuth,
  requireRole('ADMIN', 'TEACHER'),
  (req: AuthenticatedRequest, res) => {
    const duplicated = mutateDatabase((db) => {
      const source = db.examinations.find((e) => e.id === req.params.id);
      if (!source) return null;
      const now = new Date().toISOString();
      const copy: Examination = {
        ...JSON.parse(JSON.stringify(source)),
        id: generateId('exam'),
        code: `EX-${Math.floor(1000 + Math.random() * 9000)}`,
        title: `${source.title} (สำเนา)`,
        teacherId: req.currentUser!.id,
        teacherName: req.currentUser!.fullName,
        status: 'draft',
        createdAt: now,
        updatedAt: now,
      };
      db.examinations.unshift(copy);
      appendActivityLog(
        db,
        req.currentUser!,
        'EXAM_DUPLICATED',
        'examination',
        copy.id,
        `Duplicated from "${source.title}"`
      );
      return copy;
    });

    if (!duplicated) {
      res.status(404).json({ error: 'Examination not found.' });
      return;
    }
    res.status(201).json({ exam: duplicated });
  }
);

app.delete(
  '/api/exams/:id',
  requireAuth,
  requireRole('ADMIN', 'TEACHER'),
  (req: AuthenticatedRequest, res) => {
    try {
      const deleted = mutateDatabase((db) => {
        const idx = db.examinations.findIndex((e) => e.id === req.params.id);
        if (idx === -1) return null;
        const exam = db.examinations[idx];
        if (req.currentUser!.role === 'TEACHER' && exam.teacherId !== req.currentUser!.id) {
          throw new Error('FORBIDDEN_OWNER');
        }
        db.examinations.splice(idx, 1);
        appendActivityLog(
          db,
          req.currentUser!,
          'EXAM_DELETED',
          'examination',
          exam.id,
          `Deleted exam "${exam.title}"`
        );
        return exam;
      });
      if (!deleted) {
        res.status(404).json({ error: 'Examination not found.' });
        return;
      }
      res.json({ ok: true });
    } catch (err) {
      if (err instanceof Error && err.message === 'FORBIDDEN_OWNER') {
        res.status(403).json({ error: 'You can only delete examinations you created.' });
        return;
      }
      res.status(500).json({ error: 'Failed to delete examination.' });
    }
  }
);

// ============================================================================
// ONLINE EXAMINATION ATTEMPTS, AUTOSAVE & GRADING ROUTES
// ============================================================================

app.post('/api/exams/:id/start', requireAuth, (req: AuthenticatedRequest, res) => {
  const actor = req.currentUser!;
  try {
    const payload = mutateDatabase((db) => {
      const exam = db.examinations.find((e) => e.id === req.params.id);
      if (!exam) throw new Error('NOT_FOUND');

      const effective = resolveEffectiveExamStatus(exam);
      if (effective !== 'active') {
        throw new Error(`EXAM_NOT_ACTIVE:${effective}`);
      }

      if (
        actor.role === 'STUDENT' &&
        exam.classIds.length > 0 &&
        !exam.classIds.some((cid) => actor.classIds.includes(cid))
      ) {
        throw new Error('NOT_IN_CLASS');
      }

      // Resume existing in-progress attempt if not expired
      const existingInProgress = db.attempts.find(
        (a) => a.examId === exam.id && a.studentId === actor.id && a.status === 'in_progress'
      );
      if (existingInProgress) {
        const expMs = new Date(existingInProgress.expiresAt).getTime();
        if (Date.now() < expMs) {
          return { attempt: existingInProgress, exam };
        }
        // Auto-submit expired attempt
        const graded = gradeExamAttempt(
          exam,
          existingInProgress.answers,
          existingInProgress.startedAt,
          existingInProgress.expiresAt
        );
        existingInProgress.answers = graded.gradedAnswers;
        existingInProgress.totalScore = graded.totalScore;
        existingInProgress.maxScore = graded.maxScore;
        existingInProgress.percentage = graded.percentage;
        existingInProgress.passed = graded.passed;
        existingInProgress.autoGradedComplete = graded.autoGradedComplete;
        existingInProgress.timeTakenSeconds = graded.timeTakenSeconds;
        existingInProgress.submittedAt = existingInProgress.expiresAt;
        existingInProgress.status = graded.autoGradedComplete ? 'graded' : 'submitted';
      }

      const pastAttempts = db.attempts.filter(
        (a) => a.examId === exam.id && a.studentId === actor.id
      );
      if (pastAttempts.length >= exam.maxAttempts) {
        throw new Error('MAX_ATTEMPTS_REACHED');
      }

      const now = new Date();
      const expiresAt = new Date(now.getTime() + exam.durationMinutes * 60 * 1000);
      const questionIds = exam.questions.map((q) => q.id);
      const questionOrder = exam.randomizeQuestions ? shuffleArray(questionIds) : questionIds;

      const attempt: ExaminationAttempt = {
        id: generateId('att'),
        examId: exam.id,
        studentId: actor.id,
        studentName: actor.fullName,
        attemptNumber: pastAttempts.length + 1,
        status: 'in_progress',
        questionOrder,
        startedAt: now.toISOString(),
        expiresAt: expiresAt.toISOString(),
        submittedAt: null,
        timeTakenSeconds: 0,
        answers: {},
        totalScore: 0,
        maxScore: exam.questions.reduce((s, q) => s + q.points, 0),
        percentage: 0,
        passed: false,
        autoGradedComplete: false,
      };
      db.attempts.unshift(attempt);
      return { attempt, exam };
    });

    const sanitized = sanitizeExamForStudent(payload.exam, false);
    const orderedQuestions = payload.attempt.questionOrder
      .map((qid) => sanitized.questions.find((q) => q.id === qid))
      .filter((q): q is NonNullable<typeof q> => Boolean(q))
      .map((q) =>
        payload.exam.randomizeOptions && q.type === 'multiple_choice'
          ? { ...q, options: shuffleArray(q.options) }
          : q
      );

    res.json({
      attempt: payload.attempt,
      exam: { ...sanitized, questions: orderedQuestions },
      serverTime: new Date().toISOString(),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'NOT_FOUND') {
      res.status(404).json({ error: 'Examination not found.' });
      return;
    }
    if (msg === 'MAX_ATTEMPTS_REACHED') {
      res.status(403).json({ error: 'You have used all permitted attempts for this examination.' });
      return;
    }
    if (msg === 'NOT_IN_CLASS') {
      res.status(403).json({ error: 'This examination is not assigned to your class.' });
      return;
    }
    if (msg.startsWith('EXAM_NOT_ACTIVE')) {
      res.status(403).json({ error: 'This examination is not currently open for attempts.' });
      return;
    }
    res.status(500).json({ error: 'Failed to start examination.' });
  }
});

const highlightSpanSchema = z.object({
  start: z.number().int().min(0),
  end: z.number().int().min(1),
  color: z.enum(['yellow', 'blue', 'green', 'pink']),
});

app.patch('/api/attempts/:attemptId/autosave', requireAuth, (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    answers: z.record(
      z.string(),
      z.object({
        answer: z.string().optional(),
        matchingSelections: z.record(z.string(), z.string()).optional(),
        flaggedForReview: z.boolean().optional(),
        highlights: z.array(highlightSpanSchema).max(50).optional(),
      })
    ),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid answer autosave payload.' });
    return;
  }

  try {
    const savedAt = mutateDatabase((db) => {
      const attempt = db.attempts.find((a) => a.id === req.params.attemptId);
      if (!attempt) throw new Error('NOT_FOUND');
      if (attempt.studentId !== req.currentUser!.id) throw new Error('FORBIDDEN');
      if (attempt.status !== 'in_progress') throw new Error('ALREADY_SUBMITTED');

      const exam = db.examinations.find((e) => e.id === attempt.examId);
      if (!exam) throw new Error('NOT_FOUND');

      for (const [qId, entry] of Object.entries(parsed.data.answers)) {
        const question = exam.questions.find((q) => q.id === qId);
        if (!question) continue;
        attempt.answers[qId] = {
          questionId: qId,
          answer: entry.answer ?? '',
          matchingSelections: entry.matchingSelections,
          flaggedForReview: Boolean(entry.flaggedForReview),
          highlights: entry.highlights,
          autoScore: null,
          manualScore: null,
          maxScore: question.points,
          isCorrect: null,
          needsManualGrading: false,
        };
      }
      return new Date().toISOString();
    });

    res.json({ ok: true, savedAt });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'NOT_FOUND') {
      res.status(404).json({ error: 'Attempt not found.' });
      return;
    }
    if (msg === 'FORBIDDEN') {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }
    if (msg === 'ALREADY_SUBMITTED') {
      res.status(409).json({ error: 'This attempt has already been submitted.' });
      return;
    }
    res.status(500).json({ error: 'Autosave failed.' });
  }
});

app.post('/api/attempts/:attemptId/submit', requireAuth, (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    answers: z
      .record(
        z.string(),
        z.object({
          answer: z.string().optional(),
          matchingSelections: z.record(z.string(), z.string()).optional(),
          flaggedForReview: z.boolean().optional(),
          highlights: z.array(highlightSpanSchema).max(50).optional(),
        })
      )
      .optional(),
  });
  const parsed = schema.safeParse(req.body ?? {});

  try {
    const result = mutateDatabase((db) => {
      const attempt = db.attempts.find((a) => a.id === req.params.attemptId);
      if (!attempt) throw new Error('NOT_FOUND');
      if (attempt.studentId !== req.currentUser!.id) throw new Error('FORBIDDEN');
      if (attempt.status !== 'in_progress') {
        const exam = db.examinations.find((e) => e.id === attempt.examId)!;
        return { attempt, exam };
      }

      const exam = db.examinations.find((e) => e.id === attempt.examId);
      if (!exam) throw new Error('NOT_FOUND');

      const mergedAnswers: Record<
        string,
        {
          answer?: string;
          matchingSelections?: Record<string, string>;
          flaggedForReview?: boolean;
          highlights?: Array<{ start: number; end: number; color: 'yellow' | 'blue' | 'green' | 'pink' }>;
        }
      > = { ...attempt.answers };

      if (parsed.success && parsed.data.answers) {
        for (const [qId, entry] of Object.entries(parsed.data.answers)) {
          mergedAnswers[qId] = entry;
        }
      }

      const now = new Date();
      const expiresMs = new Date(attempt.expiresAt).getTime();
      const effectiveSubmit =
        now.getTime() > expiresMs + 15_000 ? attempt.expiresAt : now.toISOString();

      const graded = gradeExamAttempt(exam, mergedAnswers, attempt.startedAt, effectiveSubmit);
      attempt.answers = graded.gradedAnswers;
      attempt.totalScore = graded.totalScore;
      attempt.maxScore = graded.maxScore;
      attempt.percentage = graded.percentage;
      attempt.passed = graded.passed;
      attempt.autoGradedComplete = graded.autoGradedComplete;
      attempt.timeTakenSeconds = graded.timeTakenSeconds;
      attempt.submittedAt = effectiveSubmit;
      attempt.status = graded.autoGradedComplete ? 'graded' : 'submitted';

      appendActivityLog(
        db,
        req.currentUser!,
        'EXAM_SUBMITTED',
        'attempt',
        attempt.id,
        `Submitted "${exam.title}" — ${attempt.totalScore}/${attempt.maxScore} (${attempt.percentage}%)`
      );

      return { attempt, exam };
    });

    const revealAnswers =
      result.exam.resultsReleased && result.exam.showAnswersAfterSubmit;

    res.json({
      attempt: result.exam.resultsReleased
        ? result.attempt
        : {
            id: result.attempt.id,
            examId: result.attempt.examId,
            status: result.attempt.status,
            submittedAt: result.attempt.submittedAt,
            resultsHidden: true,
          },
      exam: sanitizeExamForStudent(result.exam, revealAnswers),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'NOT_FOUND') {
      res.status(404).json({ error: 'Attempt not found.' });
      return;
    }
    if (msg === 'FORBIDDEN') {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }
    res.status(500).json({ error: 'Failed to submit examination.' });
  }
});

app.get('/api/attempts/my', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = loadDatabase();
  const myAttempts = db.attempts
    .filter((a) => a.studentId === req.currentUser!.id)
    .map((a) => {
      const exam = db.examinations.find((e) => e.id === a.examId);
      const subject = exam ? db.subjects.find((s) => s.id === exam.subjectId) : undefined;
      const resultsReleased = exam ? exam.resultsReleased : true;
      const revealAnswers = Boolean(exam && exam.resultsReleased && exam.showAnswersAfterSubmit);

      return {
        ...a,
        examTitle: exam?.title ?? 'Examination',
        subjectId: exam?.subjectId ?? '',
        subjectNameTh: subject?.nameTh ?? '',
        subjectNameEn: subject?.nameEn ?? '',
        resultsReleased,
        totalScore: resultsReleased ? a.totalScore : null,
        percentage: resultsReleased ? a.percentage : null,
        passed: resultsReleased ? a.passed : null,
        answers: resultsReleased ? a.answers : {},
        examQuestions: exam ? sanitizeExamForStudent(exam, revealAnswers).questions : [],
      };
    });

  res.json({ attempts: myAttempts });
});

app.get(
  '/api/exams/:id/results',
  requireAuth,
  requireRole('ADMIN', 'TEACHER'),
  (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const exam = db.examinations.find((e) => e.id === req.params.id);
    if (!exam) {
      res.status(404).json({ error: 'Examination not found.' });
      return;
    }
    if (req.currentUser!.role === 'TEACHER' && exam.teacherId !== req.currentUser!.id) {
      res.status(403).json({ error: 'Forbidden: You can only view results for your own examinations.' });
      return;
    }

    const attempts = db.attempts.filter((a) => a.examId === exam.id);
    const analytics = computeExamAnalytics(exam, attempts);

    res.json({ exam, attempts, analytics });
  }
);

app.patch(
  '/api/attempts/:attemptId/grade',
  requireAuth,
  requireRole('ADMIN', 'TEACHER'),
  (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      grades: z.record(
        z.string(),
        z.object({
          manualScore: z.number().min(0),
          teacherFeedback: z.string().max(1000).optional(),
        })
      ),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid manual grade values.' });
      return;
    }

    try {
      const updated = mutateDatabase((db) => {
        const attempt = db.attempts.find((a) => a.id === req.params.attemptId);
        if (!attempt) throw new Error('NOT_FOUND');
        const exam = db.examinations.find((e) => e.id === attempt.examId);
        if (!exam) throw new Error('NOT_FOUND');
        if (req.currentUser!.role === 'TEACHER' && exam.teacherId !== req.currentUser!.id) {
          throw new Error('FORBIDDEN');
        }

        const merged = { ...attempt.answers } as Record<
          string,
          {
            answer?: string;
            matchingSelections?: Record<string, string>;
            flaggedForReview?: boolean;
            manualScore?: number | null;
            teacherFeedback?: string;
          }
        >;

        for (const [qId, gradeInput] of Object.entries(parsed.data.grades)) {
          merged[qId] = {
            ...merged[qId],
            manualScore: gradeInput.manualScore,
            teacherFeedback: gradeInput.teacherFeedback,
          };
        }

        const regraded = gradeExamAttempt(
          exam,
          merged,
          attempt.startedAt,
          attempt.submittedAt || new Date().toISOString()
        );
        attempt.answers = regraded.gradedAnswers;
        attempt.totalScore = regraded.totalScore;
        attempt.maxScore = regraded.maxScore;
        attempt.percentage = regraded.percentage;
        attempt.passed = regraded.passed;
        attempt.autoGradedComplete = regraded.autoGradedComplete;
        attempt.status = regraded.autoGradedComplete ? 'graded' : 'submitted';

        appendActivityLog(
          db,
          req.currentUser!,
          'WRITTEN_ANSWER_GRADED',
          'attempt',
          attempt.id,
          `Graded attempt for ${attempt.studentName} (${attempt.totalScore}/${attempt.maxScore})`
        );
        return attempt;
      });

      res.json({ attempt: updated });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg === 'NOT_FOUND') {
        res.status(404).json({ error: 'Attempt not found.' });
        return;
      }
      if (msg === 'FORBIDDEN') {
        res.status(403).json({ error: 'Forbidden' });
        return;
      }
      res.status(500).json({ error: 'Failed to save grades.' });
    }
  }
);

app.get(
  '/api/exams/:id/export-csv',
  requireAuth,
  requireRole('ADMIN', 'TEACHER'),
  (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const exam = db.examinations.find((e) => e.id === req.params.id);
    if (!exam) {
      res.status(404).json({ error: 'Examination not found.' });
      return;
    }
    if (req.currentUser!.role === 'TEACHER' && exam.teacherId !== req.currentUser!.id) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }

    const attempts = db.attempts.filter(
      (a) => a.examId === exam.id && (a.status === 'submitted' || a.status === 'graded')
    );

    const escapeCsv = (val: string | number | boolean) =>
      `"${String(val).replace(/"/g, '""')}"`;

    const headers = [
      'Student Name',
      'Attempt',
      'Score',
      'Max Score',
      'Percentage',
      'Status',
      'Passed',
      'Time Taken (sec)',
      'Submitted At',
    ];
    const rows = attempts.map((a) =>
      [
        a.studentName,
        a.attemptNumber,
        a.totalScore,
        a.maxScore,
        `${a.percentage}%`,
        a.status,
        a.passed ? 'PASS' : 'FAIL',
        a.timeTakenSeconds,
        a.submittedAt ?? '',
      ]
        .map(escapeCsv)
        .join(',')
    );

    const csv = '\uFEFF' + [headers.map(escapeCsv).join(','), ...rows].join('\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="donbosco-exam-${exam.code}.csv"`
    );
    res.send(csv);
  }
);

// ============================================================================
// HOMEWORK & CHECK-POINT ROUTES
// ============================================================================

app.get('/api/homework', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = loadDatabase();
  const actor = req.currentUser!;
  const allHw = db.homeworks ?? [];
  const allSubs = db.homeworkSubmissions ?? [];

  if (actor.role === 'STUDENT') {
    const visible = allHw.filter((hw) => canStudentAccessHomework(hw, actor));
    const items = visible.map((hw) => {
      const mySub =
        allSubs.find((s) => s.homeworkId === hw.id && s.studentId === actor.id) ?? null;
      return sanitizeHomeworkForStudent(hw, mySub);
    });
    const summary = summarizeHomeworkProgress(visible, allSubs, actor.id);
    res.json({ homeworks: items, summary });
    return;
  }

  const items = allHw.map((hw) => {
    const subs = allSubs.filter((s) => s.homeworkId === hw.id);
    return {
      ...hw,
      submittedCount: subs.length,
      checkedCount: subs.filter((s) => s.status === 'checked').length,
    };
  });
  res.json({ homeworks: items });
});

app.post(
  '/api/homework',
  requireAuth,
  requireRole('ADMIN', 'TEACHER'),
  uploadMiddleware.single('file'),
  (req: AuthenticatedRequest, res) => {
    const cleanupUploaded = () => {
      if (req.file?.path && fs.existsSync(req.file.path)) {
        try {
          fs.unlinkSync(req.file.path);
        } catch {
          // ignore cleanup failure
        }
      }
    };

    try {
      const rawClassIds = req.body.classIds;
      let parsedClassIds: string[] = [];
      if (Array.isArray(rawClassIds)) {
        parsedClassIds = rawClassIds.map(String).filter(Boolean);
      } else if (typeof rawClassIds === 'string' && rawClassIds.trim()) {
        try {
          const decoded = JSON.parse(rawClassIds);
          if (Array.isArray(decoded)) {
            parsedClassIds = decoded.map(String).filter(Boolean);
          }
        } catch {
          parsedClassIds = rawClassIds
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
        }
      }

      let parsedTickQuestions: HomeworkTickQuestion[] = [];
      const rawTickQuestions = req.body.tickQuestions;
      if (Array.isArray(rawTickQuestions)) {
        parsedTickQuestions = normalizeTickQuestions(rawTickQuestions);
      } else if (typeof rawTickQuestions === 'string' && rawTickQuestions.trim()) {
        try {
          parsedTickQuestions = normalizeTickQuestions(JSON.parse(rawTickQuestions));
        } catch {
          cleanupUploaded();
          res.status(400).json({ error: 'Invalid tick-answer question format.' });
          return;
        }
      }

      const schema = z.object({
        title: z.string().min(2).max(200),
        instructions: z.string().max(10000).optional(),
        subjectId: z.string().min(1),
        maxPoints: z.coerce.number().min(1).max(1000).default(10),
        dueDate: z.string().nullable().optional(),
        answerKey: z.string().max(10000).optional(),
        showAnswerKeyAfterGraded: z
          .union([z.boolean(), z.string()])
          .optional()
          .transform((v) => v === true || v === 'true'),
        autoCheckOnSubmit: z
          .union([z.boolean(), z.string()])
          .optional()
          .transform((v) => v === true || v === 'true'),
        status: z.enum(['open', 'closed']).default('open'),
      });

      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        cleanupUploaded();
        res.status(400).json({ error: 'Invalid homework assignment details.' });
        return;
      }

      const db = loadDatabase();
      const subjectExists = db.subjects.some((s) => s.id === parsed.data.subjectId);
      if (!subjectExists) {
        cleanupUploaded();
        res.status(400).json({ error: 'Selected subject does not exist.' });
        return;
      }

      let attachment: HomeworkAttachment | null = null;
      if (req.file) {
        attachment = {
          id: generateId('hwatt'),
          originalFilename: req.file.originalname,
          storedFilename: req.file.filename,
          mimeType: req.file.mimetype,
          sizeBytes: req.file.size,
        };
      }

      const created = mutateDatabase((state) => {
        state.homeworks ??= [];
        const now = new Date().toISOString();
        const actor = req.currentUser!;
        const hw: HomeworkAssignment = {
          id: generateId('hw'),
          title: parsed.data.title.trim(),
          instructions: (parsed.data.instructions ?? '').trim(),
          subjectId: parsed.data.subjectId,
          classIds: parsedClassIds,
          maxPoints: Math.round(parsed.data.maxPoints * 100) / 100,
          dueDate: parsed.data.dueDate ? parsed.data.dueDate : null,
          answerKey: (parsed.data.answerKey ?? '').trim(),
          showAnswerKeyAfterGraded: Boolean(parsed.data.showAnswerKeyAfterGraded),
          autoCheckOnSubmit: Boolean(parsed.data.autoCheckOnSubmit),
          ...(parsedTickQuestions.length > 0 ? { tickQuestions: parsedTickQuestions } : {}),
          attachment,
          status: parsed.data.status,
          createdById: actor.id,
          createdByName: actor.fullName,
          createdByRole: actor.role,
          createdAt: now,
          updatedAt: now,
        };
        state.homeworks.unshift(hw);

        appendNotification(state, {
          recipientId: 'ALL',
          recipientRole: 'STUDENT',
          type: 'new_homework',
          titleTh: `การบ้านใหม่: ${hw.title}`,
          titleEn: `New Homework: ${hw.title}`,
          messageTh: `${actor.fullName} มอบหมายงานใหม่ (${hw.maxPoints} คะแนน)`,
          messageEn: `${actor.fullName} assigned homework (${hw.maxPoints} pts).`,
          relatedId: hw.id,
        });

        appendActivityLog(
          state,
          actor,
          'HOMEWORK_CREATED',
          'homework',
          hw.id,
          `Created homework "${hw.title}" (${hw.maxPoints} pts)`
        );

        return hw;
      });

      res.status(201).json({
        homework: { ...created, submittedCount: 0, checkedCount: 0 },
      });
    } catch {
      cleanupUploaded();
      res.status(500).json({ error: 'Failed to create homework assignment.' });
    }
  }
);

app.patch(
  '/api/homework/:id',
  requireAuth,
  requireRole('ADMIN', 'TEACHER'),
  uploadMiddleware.single('file'),
  (req: AuthenticatedRequest, res) => {
    const cleanupUploaded = () => {
      if (req.file?.path && fs.existsSync(req.file.path)) {
        try {
          fs.unlinkSync(req.file.path);
        } catch {
          // ignore cleanup failure
        }
      }
    };

    const parseOptionalBool = (v: unknown): boolean | undefined => {
      if (v === undefined) return undefined;
      if (typeof v === 'boolean') return v;
      if (v === 'true') return true;
      if (v === 'false') return false;
      return undefined;
    };

    let hasClassIds = false;
    let parsedClassIds: string[] = [];
    if (req.body.classIds !== undefined) {
      hasClassIds = true;
      const rawClassIds = req.body.classIds;
      if (Array.isArray(rawClassIds)) {
        parsedClassIds = rawClassIds.map(String).filter(Boolean);
      } else if (typeof rawClassIds === 'string' && rawClassIds.trim()) {
        try {
          const decoded = JSON.parse(rawClassIds);
          if (Array.isArray(decoded)) {
            parsedClassIds = decoded.map(String).filter(Boolean);
          }
        } catch {
          parsedClassIds = rawClassIds
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
        }
      }
    }

    let hasTickQuestions = false;
    let parsedTickQuestions: HomeworkTickQuestion[] = [];
    if (req.body.tickQuestions !== undefined) {
      hasTickQuestions = true;
      const rawTickQuestions = req.body.tickQuestions;
      if (Array.isArray(rawTickQuestions)) {
        parsedTickQuestions = normalizeTickQuestions(rawTickQuestions);
      } else if (typeof rawTickQuestions === 'string') {
        if (rawTickQuestions.trim()) {
          try {
            parsedTickQuestions = normalizeTickQuestions(JSON.parse(rawTickQuestions));
          } catch {
            cleanupUploaded();
            res.status(400).json({ error: 'Invalid tick-answer question format.' });
            return;
          }
        }
      }
    }

    const schema = z.object({
      title: z.string().min(2).max(200).optional(),
      instructions: z.string().max(10000).optional(),
      subjectId: z.string().min(1).optional(),
      maxPoints: z.coerce.number().min(1).max(1000).optional(),
      dueDate: z.string().nullable().optional(),
      answerKey: z.string().max(10000).optional(),
      showAnswerKeyAfterGraded: z.union([z.boolean(), z.string()]).optional(),
      autoCheckOnSubmit: z.union([z.boolean(), z.string()]).optional(),
      removeAttachment: z.union([z.boolean(), z.string()]).optional(),
      status: z.enum(['open', 'closed']).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      cleanupUploaded();
      res.status(400).json({ error: 'Invalid homework update payload.' });
      return;
    }

    try {
      const result = mutateDatabase((db) => {
        db.homeworks ??= [];
        db.homeworkSubmissions ??= [];
        const hw = db.homeworks.find((h) => h.id === req.params.id);
        if (!hw) throw new Error('NOT_FOUND');
        if (req.currentUser!.role === 'TEACHER' && hw.createdById !== req.currentUser!.id) {
          throw new Error('FORBIDDEN');
        }

        if (parsed.data.subjectId !== undefined) {
          const subjectExists = db.subjects.some((s) => s.id === parsed.data.subjectId);
          if (!subjectExists) throw new Error('INVALID_SUBJECT');
          hw.subjectId = parsed.data.subjectId;
        }
        if (hasClassIds) {
          hw.classIds = parsedClassIds;
        }
        if (parsed.data.title !== undefined) hw.title = parsed.data.title.trim();
        if (parsed.data.instructions !== undefined) hw.instructions = parsed.data.instructions.trim();

        const pointsChanged = parsed.data.maxPoints !== undefined;
        if (parsed.data.maxPoints !== undefined) {
          hw.maxPoints = Math.round(parsed.data.maxPoints * 100) / 100;
        }
        if (parsed.data.dueDate !== undefined) {
          hw.dueDate = parsed.data.dueDate && parsed.data.dueDate.trim() ? parsed.data.dueDate.trim() : null;
        }
        if (parsed.data.answerKey !== undefined) hw.answerKey = parsed.data.answerKey.trim();

        const showKeyFlag = parseOptionalBool(parsed.data.showAnswerKeyAfterGraded);
        if (showKeyFlag !== undefined) hw.showAnswerKeyAfterGraded = showKeyFlag;

        const autoCheckFlag = parseOptionalBool(parsed.data.autoCheckOnSubmit);
        const autoCheckChanged = autoCheckFlag !== undefined && autoCheckFlag !== hw.autoCheckOnSubmit;
        if (autoCheckFlag !== undefined) hw.autoCheckOnSubmit = autoCheckFlag;

        if (hasTickQuestions) {
          if (parsedTickQuestions.length > 0) {
            hw.tickQuestions = parsedTickQuestions;
          } else {
            delete hw.tickQuestions;
          }
        }
        if (parsed.data.status !== undefined) hw.status = parsed.data.status;

        const removeExistingAttachment = parseOptionalBool(parsed.data.removeAttachment) === true;
        let oldFileToDelete: string | null = null;
        if (req.file) {
          if (hw.attachment?.storedFilename) {
            oldFileToDelete = hw.attachment.storedFilename;
          }
          hw.attachment = {
            id: generateId('hwatt'),
            originalFilename: req.file.originalname,
            storedFilename: req.file.filename,
            mimeType: req.file.mimetype,
            sizeBytes: req.file.size,
          };
        } else if (removeExistingAttachment && hw.attachment) {
          oldFileToDelete = hw.attachment.storedFilename;
          hw.attachment = null;
        }

        const now = new Date().toISOString();
        hw.updatedAt = now;

        let regradedCount = 0;
        if (hasTickQuestions || pointsChanged || autoCheckChanged) {
          const regrade = regradeHomeworkSubmissions(hw, db.homeworkSubmissions, now);
          regradedCount = regrade.regradedCount;
        }

        if (oldFileToDelete) {
          try {
            const oldPath = resolveSafeUploadPath(oldFileToDelete);
            if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
          } catch {
            // ignore unlink errors
          }
        }

        const subs = db.homeworkSubmissions.filter((s) => s.homeworkId === hw.id);

        appendActivityLog(
          db,
          req.currentUser!,
          'HOMEWORK_UPDATED',
          'homework',
          hw.id,
          `Updated homework "${hw.title}" (${hw.status})${
            regradedCount > 0 ? ` · regraded ${regradedCount} submission(s)` : ''
          }`
        );

        return {
          homework: {
            ...hw,
            submittedCount: subs.length,
            checkedCount: subs.filter((s) => s.status === 'checked').length,
          },
          regradedCount,
        };
      });

      res.json(result);
    } catch (err) {
      cleanupUploaded();
      const msg = err instanceof Error ? err.message : '';
      if (msg === 'NOT_FOUND') {
        res.status(404).json({ error: 'Homework not found.' });
        return;
      }
      if (msg === 'FORBIDDEN') {
        res.status(403).json({ error: 'Forbidden' });
        return;
      }
      if (msg === 'INVALID_SUBJECT') {
        res.status(400).json({ error: 'Selected subject does not exist.' });
        return;
      }
      res.status(500).json({ error: 'Failed to update homework.' });
    }
  }
);

app.delete(
  '/api/homework/:id',
  requireAuth,
  requireRole('ADMIN', 'TEACHER'),
  (req: AuthenticatedRequest, res) => {
    try {
      mutateDatabase((db) => {
        db.homeworks ??= [];
        db.homeworkSubmissions ??= [];
        const idx = db.homeworks.findIndex((h) => h.id === req.params.id);
        if (idx === -1) throw new Error('NOT_FOUND');
        const hw = db.homeworks[idx];
        if (req.currentUser!.role === 'TEACHER' && hw.createdById !== req.currentUser!.id) {
          throw new Error('FORBIDDEN');
        }

        const filesToRemove: string[] = [];
        if (hw.attachment?.storedFilename) filesToRemove.push(hw.attachment.storedFilename);
        for (const sub of db.homeworkSubmissions) {
          if (sub.homeworkId === hw.id && sub.attachment?.storedFilename) {
            filesToRemove.push(sub.attachment.storedFilename);
          }
        }

        db.homeworks.splice(idx, 1);
        db.homeworkSubmissions = db.homeworkSubmissions.filter((s) => s.homeworkId !== hw.id);

        for (const storedName of filesToRemove) {
          try {
            const p = resolveSafeUploadPath(storedName);
            if (fs.existsSync(p)) fs.unlinkSync(p);
          } catch {
            // ignore unlink errors
          }
        }

        appendActivityLog(
          db,
          req.currentUser!,
          'HOMEWORK_DELETED',
          'homework',
          hw.id,
          `Deleted homework "${hw.title}"`
        );
      });

      res.json({ ok: true });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg === 'NOT_FOUND') {
        res.status(404).json({ error: 'Homework not found.' });
        return;
      }
      if (msg === 'FORBIDDEN') {
        res.status(403).json({ error: 'Forbidden' });
        return;
      }
      res.status(500).json({ error: 'Failed to delete homework.' });
    }
  }
);

app.get(
  '/api/homework/:id/submissions',
  requireAuth,
  requireRole('ADMIN', 'TEACHER'),
  (req: AuthenticatedRequest, res) => {
    const db = loadDatabase();
    const hw = (db.homeworks ?? []).find((h) => h.id === req.params.id);
    if (!hw) {
      res.status(404).json({ error: 'Homework not found.' });
      return;
    }
    const submissions = (db.homeworkSubmissions ?? []).filter((s) => s.homeworkId === hw.id);
    res.json({ homework: hw, submissions });
  }
);

app.post(
  '/api/homework/:id/submit',
  requireAuth,
  uploadMiddleware.single('file'),
  (req: AuthenticatedRequest, res) => {
    const cleanupUploaded = () => {
      if (req.file?.path && fs.existsSync(req.file.path)) {
        try {
          fs.unlinkSync(req.file.path);
        } catch {
          // ignore
        }
      }
    };

    try {
      const answerText = typeof req.body.answerText === 'string' ? req.body.answerText.trim() : '';
      let rawTickAnswers: unknown = {};
      if (typeof req.body.tickAnswers === 'string' && req.body.tickAnswers.trim()) {
        try {
          rawTickAnswers = JSON.parse(req.body.tickAnswers);
        } catch {
          cleanupUploaded();
          res.status(400).json({ error: 'Invalid tick answers format.' });
          return;
        }
      } else if (req.body.tickAnswers && typeof req.body.tickAnswers === 'object') {
        rawTickAnswers = req.body.tickAnswers;
      }

      const submission = mutateDatabase((db) => {
        db.homeworks ??= [];
        db.homeworkSubmissions ??= [];
        const hw = db.homeworks.find((h) => h.id === req.params.id);
        if (!hw) throw new Error('NOT_FOUND');

        const actor = req.currentUser!;
        if (!canStudentAccessHomework(hw, actor)) {
          throw new Error('FORBIDDEN');
        }
        if (hw.status !== 'open') {
          throw new Error('CLOSED');
        }

        const sanitizedTickAnswers = sanitizeTickAnswers(rawTickAnswers, hw.tickQuestions ?? []);
        const hasAnyContent = hasHomeworkSubmissionPayload({
          answerText,
          hasFile: Boolean(req.file),
          tickAnswers: sanitizedTickAnswers,
        });

        const now = new Date().toISOString();
        const existing = db.homeworkSubmissions.find(
          (s) => s.homeworkId === hw.id && s.studentId === actor.id
        );

        if (existing?.status === 'checked') {
          throw new Error('ALREADY_CHECKED');
        }

        if (!hasAnyContent && !existing?.attachment) {
          throw new Error('EMPTY_SUBMISSION');
        }

        let attachment: HomeworkAttachment | null = existing?.attachment ?? null;
        if (req.file) {
          if (existing?.attachment?.storedFilename) {
            try {
              const oldPath = resolveSafeUploadPath(existing.attachment.storedFilename);
              if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
            } catch {
              // ignore
            }
          }
          attachment = {
            id: generateId('hwsubatt'),
            originalFilename: req.file.originalname,
            storedFilename: req.file.filename,
            mimeType: req.file.mimetype,
            sizeBytes: req.file.size,
          };
        }

        const tickEval =
          (hw.tickQuestions?.length ?? 0) > 0
            ? gradeHomeworkTickAnswers(hw.tickQuestions, sanitizedTickAnswers)
            : null;
        const autoChecked = resolveAutoCheckedFields(hw, tickEval, now);

        if (existing) {
          existing.answerText = answerText || existing.answerText;
          existing.tickAnswers = sanitizedTickAnswers;
          existing.tickChecks = tickEval?.tickChecks;
          existing.autoTickScore = tickEval ? tickEval.score : null;
          existing.attachment = attachment;
          existing.status = autoChecked.status;
          existing.pointsEarned = autoChecked.pointsEarned;
          existing.checkedById = autoChecked.checkedById;
          existing.checkedByName = autoChecked.checkedByName;
          existing.checkedAt = autoChecked.checkedAt;
          existing.submittedAt = now;
          existing.updatedAt = now;

          appendActivityLog(
            db,
            actor,
            autoChecked.status === 'checked' ? 'HOMEWORK_CHECKED' : 'HOMEWORK_SUBMITTED',
            'homework_submission',
            existing.id,
            autoChecked.status === 'checked'
              ? `Submitted & auto-checked "${hw.title}" (${autoChecked.pointsEarned}/${hw.maxPoints})`
              : `Updated homework submission for "${hw.title}"`
          );
          return existing;
        }

        const created: HomeworkSubmission = {
          id: generateId('hwsub'),
          homeworkId: hw.id,
          studentId: actor.id,
          studentName: actor.fullName,
          studentCode: actor.studentCode,
          answerText,
          ...(Object.keys(sanitizedTickAnswers).length > 0 || (hw.tickQuestions?.length ?? 0) > 0
            ? {
                tickAnswers: sanitizedTickAnswers,
                tickChecks: tickEval?.tickChecks,
                autoTickScore: tickEval ? tickEval.score : null,
              }
            : {}),
          attachment,
          status: autoChecked.status,
          pointsEarned: autoChecked.pointsEarned,
          maxPoints: hw.maxPoints,
          checkedById: autoChecked.checkedById,
          checkedByName: autoChecked.checkedByName,
          submittedAt: now,
          checkedAt: autoChecked.checkedAt,
          updatedAt: now,
        };
        db.homeworkSubmissions.unshift(created);

        if (autoChecked.status === 'checked') {
          appendNotification(db, {
            recipientId: actor.id,
            type: 'homework_checked',
            titleTh: `ตรวจคะแนนอัตโนมัติ: ${hw.title}`,
            titleEn: `Auto-Checked Score: ${hw.title}`,
            messageTh: `ได้คะแนน ${autoChecked.pointsEarned}/${hw.maxPoints} คะแนน`,
            messageEn: `Score: ${autoChecked.pointsEarned}/${hw.maxPoints} pts`,
            relatedId: hw.id,
          });
        }

        appendActivityLog(
          db,
          actor,
          autoChecked.status === 'checked' ? 'HOMEWORK_CHECKED' : 'HOMEWORK_SUBMITTED',
          'homework_submission',
          created.id,
          autoChecked.status === 'checked'
            ? `Submitted & auto-checked "${hw.title}" (${autoChecked.pointsEarned}/${hw.maxPoints})`
            : `Submitted homework "${hw.title}"`
        );
        return created;
      });

      res.status(201).json({ submission });
    } catch (err) {
      cleanupUploaded();
      const msg = err instanceof Error ? err.message : '';
      if (msg === 'ALREADY_CHECKED') {
        res.status(400).json({ error: 'This homework has already been checked and locked.' });
        return;
      }
      if (msg === 'EMPTY_SUBMISSION') {
        res.status(400).json({ error: 'Please tick an answer, type text, or attach a homework file.' });
        return;
      }
      if (msg === 'NOT_FOUND') {
        res.status(404).json({ error: 'Homework assignment not found.' });
        return;
      }
      if (msg === 'FORBIDDEN') {
        res.status(403).json({ error: 'You are not assigned to this homework.' });
        return;
      }
      if (msg === 'CLOSED') {
        res.status(400).json({ error: 'Homework submission is closed.' });
        return;
      }
      res.status(500).json({ error: 'Failed to submit homework.' });
    }
  }
);

app.patch(
  '/api/homework/submissions/:submissionId/check',
  requireAuth,
  requireRole('ADMIN', 'TEACHER'),
  (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      pointsEarned: z.coerce.number().min(0),
      feedback: z.string().max(2000).optional(),
      tickChecks: z.record(z.string(), z.enum(['correct', 'wrong'])).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid score or feedback values.' });
      return;
    }

    try {
      const checked = mutateDatabase((db) => {
        db.homeworks ??= [];
        db.homeworkSubmissions ??= [];
        const sub = db.homeworkSubmissions.find((s) => s.id === req.params.submissionId);
        if (!sub) throw new Error('NOT_FOUND');
        const hw = db.homeworks.find((h) => h.id === sub.homeworkId);
        if (!hw) throw new Error('NOT_FOUND');

        const actor = req.currentUser!;
        const now = new Date().toISOString();
        sub.pointsEarned = clampHomeworkPoints(parsed.data.pointsEarned, hw.maxPoints);
        sub.maxPoints = hw.maxPoints;
        sub.feedback = (parsed.data.feedback ?? '').trim();
        if (parsed.data.tickChecks) {
          sub.tickChecks = parsed.data.tickChecks;
        }
        sub.status = 'checked';
        sub.checkedById = actor.id;
        sub.checkedByName = actor.fullName;
        sub.checkedAt = now;
        sub.updatedAt = now;

        appendNotification(db, {
          recipientId: sub.studentId,
          type: 'homework_checked',
          titleTh: `ตรวจการบ้านแล้ว: ${hw.title}`,
          titleEn: `Homework Checked: ${hw.title}`,
          messageTh: `ได้คะแนน ${sub.pointsEarned}/${hw.maxPoints} คะแนน`,
          messageEn: `Score: ${sub.pointsEarned}/${hw.maxPoints} pts`,
          relatedId: hw.id,
        });

        appendActivityLog(
          db,
          actor,
          'HOMEWORK_CHECKED',
          'homework_submission',
          sub.id,
          `Checked "${hw.title}" for ${sub.studentName} (${sub.pointsEarned}/${hw.maxPoints})`
        );
        return sub;
      });

      res.json({ submission: checked });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg === 'NOT_FOUND') {
        res.status(404).json({ error: 'Homework submission not found.' });
        return;
      }
      res.status(500).json({ error: 'Failed to check homework submission.' });
    }
  }
);

app.get('/api/homework/files/:type/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const { type, id } = req.params;
  const db = loadDatabase();
  const actor = req.currentUser!;

  let attachment: HomeworkAttachment | null | undefined = null;

  if (type === 'assignment') {
    const hw = (db.homeworks ?? []).find((h) => h.id === id);
    if (!hw || !hw.attachment) {
      res.status(404).json({ error: 'Attachment not found.' });
      return;
    }
    if (!canStudentAccessHomework(hw, actor)) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }
    attachment = hw.attachment;
  } else if (type === 'submission') {
    const sub = (db.homeworkSubmissions ?? []).find((s) => s.id === id);
    if (!sub || !sub.attachment) {
      res.status(404).json({ error: 'Attachment not found.' });
      return;
    }
    if (actor.role === 'STUDENT' && sub.studentId !== actor.id) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }
    attachment = sub.attachment;
  } else {
    res.status(400).json({ error: 'Invalid attachment type.' });
    return;
  }

  try {
    const filePath = resolveSafeUploadPath(attachment.storedFilename);
    if (!fs.existsSync(filePath)) {
      res.status(404).json({ error: 'File missing on server storage.' });
      return;
    }
    const isPreview = req.query.preview === '1';
    res.setHeader('Content-Type', attachment.mimeType || 'application/octet-stream');
    res.setHeader(
      'Content-Disposition',
      `${isPreview ? 'inline' : 'attachment'}; filename="${encodeURIComponent(attachment.originalFilename)}"`
    );
    fs.createReadStream(filePath).pipe(res);
  } catch {
    res.status(400).json({ error: 'Invalid file path.' });
  }
});

// ============================================================================
// NOTIFICATIONS ROUTES
// ============================================================================

app.get('/api/notifications', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = loadDatabase();
  const actor = req.currentUser!;
  const items = db.notifications
    .filter(
      (n) =>
        n.recipientId === 'ALL' ||
        n.recipientId === actor.id ||
        n.recipientRole === 'ALL' ||
        n.recipientRole === actor.role
    )
    .slice(0, 40)
    .map((n) => ({
      ...n,
      isRead: n.readBy.includes(actor.id),
    }));

  res.json({ notifications: items });
});

app.post('/api/notifications/:id/read', requireAuth, (req: AuthenticatedRequest, res) => {
  mutateDatabase((db) => {
    const item = db.notifications.find((n) => n.id === req.params.id);
    if (item && !item.readBy.includes(req.currentUser!.id)) {
      item.readBy.push(req.currentUser!.id);
    }
  });
  res.json({ ok: true });
});

// ============================================================================
// VITE DEV SERVER OR STATIC PRODUCTION BUNDLE
// ============================================================================

async function startServer() {
  const PORT = Number(process.env.PORT) || 3000;

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`DON BOSCO LEARN server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
