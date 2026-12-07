import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import type {
  ActivityLog,
  DatabaseState,
  NotificationItem,
  PublicUser,
  UserRecord,
  UserRole,
} from './types';

export const STORAGE_ROOT = path.resolve(process.cwd(), 'storage');
export const UPLOADS_DIR = path.resolve(STORAGE_ROOT, 'uploads');
export const DB_FILE_PATH = path.resolve(STORAGE_ROOT, 'database.json');

export function ensureStorageDirs(): void {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

export function resolveSafeUploadPath(storedFilename: string): string {
  const safeName = path.basename(storedFilename);
  const resolved = path.resolve(UPLOADS_DIR, safeName);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep)) {
    throw new Error('Invalid file path');
  }
  return resolved;
}

export function generateId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
}

export function toPublicUser(user: UserRecord): PublicUser {
  const { passwordHash: _ignored, ...rest } = user;
  return rest;
}

function createInitialState(): DatabaseState {
  const now = new Date().toISOString();
  const subjects = [
    {
      id: 'sub_math',
      code: 'MATH-101',
      nameTh: 'คณิตศาสตร์พื้นฐาน',
      nameEn: 'Mathematics',
      description: 'พีชคณิต เรขาคณิต ฟังก์ชัน และแคลคูลัสเบื้องต้น',
      teacherIds: [],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'sub_eng',
      code: 'ENG-101',
      nameTh: 'ภาษาอังกฤษเพื่อการสื่อสาร',
      nameEn: 'English Grammar & Communication',
      description: 'ไวยากรณ์ การอ่านจับใจความ และการเขียนเชิงวิชาการ',
      teacherIds: [],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'sub_sci',
      code: 'SCI-101',
      nameTh: 'วิทยาศาสตร์กายภาพและชีวภาพ',
      nameEn: 'Science',
      description: 'ฟิสิกส์ เคมี ชีววิทยา และกระบวนการทางวิทยาศาสตร์',
      teacherIds: [],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'sub_cs',
      code: 'CS-101',
      nameTh: 'วิทยาการคำนวณและเทคโนโลยี',
      nameEn: 'Computer Studies',
      description: 'อัลกอริทึม โครงสร้างข้อมูล และการเขียนโปรแกรม',
      teacherIds: [],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'sub_soc',
      code: 'SOC-101',
      nameTh: 'สังคมศึกษา ศาสนา และวัฒนธรรม',
      nameEn: 'Social Studies',
      description: 'ประวัติศาสตร์ หน้าที่พลเมือง เศรษฐศาสตร์ และภูมิศาสตร์',
      teacherIds: [],
      createdAt: now,
      updatedAt: now,
    },
  ];

  const classes = [
    {
      id: 'cls_m4_1',
      name: 'ม.4/1',
      gradeLevel: 'มัธยมศึกษาปีที่ 4',
      academicYear: '2569',
      studentIds: [],
      subjectIds: ['sub_math', 'sub_eng', 'sub_sci', 'sub_cs', 'sub_soc'],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'cls_m5_1',
      name: 'ม.5/1',
      gradeLevel: 'มัธยมศึกษาปีที่ 5',
      academicYear: '2569',
      studentIds: [],
      subjectIds: ['sub_math', 'sub_eng', 'sub_sci', 'sub_cs'],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'cls_m6_1',
      name: 'ม.6/1',
      gradeLevel: 'มัธยมศึกษาปีที่ 6',
      academicYear: '2569',
      studentIds: [],
      subjectIds: ['sub_math', 'sub_eng', 'sub_sci', 'sub_cs', 'sub_soc'],
      createdAt: now,
      updatedAt: now,
    },
  ];

  const adminUser: UserRecord = {
    id: 'usr_admin_root',
    username: 'admin',
    email: 'theptara6767@gmail.com',
    fullName: 'ผู้ดูแลระบบหลัก (Don Bosco Admin)',
    role: 'ADMIN',
    isActive: true,
    passwordHash: null,
    classIds: [],
    subjectIds: [],
    preferredLanguage: 'th',
    createdAt: now,
    updatedAt: now,
  };

  return {
    users: [adminUser],
    subjects,
    classes,
    materials: [],
    examinations: [],
    attempts: [],
    homeworks: [],
    homeworkSubmissions: [],
    notifications: [
      {
        id: 'noti_welcome',
        recipientId: 'ALL',
        recipientRole: 'ALL',
        type: 'account',
        titleTh: 'ยินดีต้อนรับสู่ DON BOSCO LEARN',
        titleEn: 'Welcome to DON BOSCO LEARN',
        messageTh: 'แพลตฟอร์มการจัดการเรียนรู้และระบบสอบออนไลน์อัจฉริยะพร้อมใช้งานแล้ว',
        messageEn: 'The AI-powered learning and examination platform is ready.',
        readBy: [],
        createdAt: now,
      },
    ],
    activityLogs: [
      {
        id: 'log_init',
        actorId: 'system',
        actorName: 'System',
        actorRole: 'SYSTEM',
        action: 'SYSTEM_INITIALIZED',
        targetType: 'platform',
        details: 'Initialized DON BOSCO LEARN school catalog and default configuration.',
        createdAt: now,
      },
    ],
    aiJobs: [],
    settings: {
      schoolNameTh: 'โรงเรียนดอนบอสโก (DON BOSCO LEARN)',
      schoolNameEn: 'DON BOSCO LEARN Academy',
      academicTerm: 'ภาคเรียนที่ 1 / 2569',
      defaultLanguage: 'th',
      allowStudentSelfRegistration: true,
      maxUploadSizeMb: 25,
      activeAiProvider: 'gemini',
      activeAiModels: {
        gemini: 'gemini-4-hydrogen',
        openai: 'gpt-4o-mini',
        compatible: 'gpt-4o-mini',
      },
      updatedAt: now,
    },
  };
}

let cachedState: DatabaseState | null = null;

export function loadDatabase(): DatabaseState {
  ensureStorageDirs();
  if (cachedState) return cachedState;

  if (fs.existsSync(DB_FILE_PATH)) {
    const raw = fs.readFileSync(DB_FILE_PATH, 'utf-8');
    const parsed = JSON.parse(raw) as DatabaseState;
    parsed.homeworks ??= [];
    parsed.homeworkSubmissions ??= [];
    cachedState = parsed;
    return cachedState;
  }

  const initial = createInitialState();
  saveDatabase(initial);
  return initial;
}

export function saveDatabase(state: DatabaseState): void {
  ensureStorageDirs();
  cachedState = state;
  const tempPath = `${DB_FILE_PATH}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(state, null, 2), 'utf-8');
  fs.renameSync(tempPath, DB_FILE_PATH);
}

export function mutateDatabase<T>(fn: (db: DatabaseState) => T): T {
  const db = loadDatabase();
  const result = fn(db);
  saveDatabase(db);
  return result;
}

export function appendActivityLog(
  db: DatabaseState,
  actor: { id: string; fullName: string; role: UserRole | 'SYSTEM' },
  action: string,
  targetType: string,
  targetId: string | undefined,
  details: string
): void {
  const entry: ActivityLog = {
    id: generateId('log'),
    actorId: actor.id,
    actorName: actor.fullName,
    actorRole: actor.role,
    action,
    targetType,
    targetId,
    details,
    createdAt: new Date().toISOString(),
  };
  db.activityLogs.unshift(entry);
  if (db.activityLogs.length > 500) {
    db.activityLogs = db.activityLogs.slice(0, 500);
  }
}

export function appendNotification(
  db: DatabaseState,
  input: Omit<NotificationItem, 'id' | 'readBy' | 'createdAt'>
): void {
  db.notifications.unshift({
    ...input,
    id: generateId('noti'),
    readBy: [],
    createdAt: new Date().toISOString(),
  });
  if (db.notifications.length > 300) {
    db.notifications = db.notifications.slice(0, 300);
  }
}
