export type UserRole = 'ADMIN' | 'TEACHER' | 'STUDENT';

export type LanguageCode = 'th' | 'en';

export type AiProviderId = 'gemini' | 'openai' | 'compatible';

export type QuestionType =
  | 'multiple_choice'
  | 'true_false'
  | 'short_answer'
  | 'fill_blank'
  | 'matching'
  | 'essay'
  | 'problem_solving'
  | 'critical_thinking';

export type DifficultyLevel = 'easy' | 'medium' | 'hard' | 'very_hard' | 'custom';

export type ExamStatus = 'draft' | 'published' | 'scheduled' | 'active' | 'closed' | 'archived';

export interface UserRecord {
  id: string;
  username: string;
  email: string;
  fullName: string;
  role: UserRole;
  isActive: boolean;
  passwordHash: string | null;
  firebaseUid?: string | null;
  studentCode?: string;
  department?: string;
  classIds: string[];
  subjectIds: string[];
  preferredLanguage: LanguageCode;
  createdAt: string;
  updatedAt: string;
}

export interface PublicUser {
  id: string;
  username: string;
  email: string;
  fullName: string;
  role: UserRole;
  isActive: boolean;
  studentCode?: string;
  department?: string;
  classIds: string[];
  subjectIds: string[];
  preferredLanguage: LanguageCode;
  createdAt: string;
  updatedAt: string;
}

export interface Subject {
  id: string;
  code: string;
  nameTh: string;
  nameEn: string;
  description: string;
  teacherIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface SchoolClass {
  id: string;
  name: string;
  gradeLevel: string;
  academicYear: string;
  homeroomTeacherId?: string;
  studentIds: string[];
  subjectIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface ExtractedDocumentContent {
  rawText: string;
  headings: string[];
  tables: string[];
  pageOrSlideCount: number | null;
  extractionMethod: 'pdf-parse' | 'mammoth' | 'pptx-xml' | 'text' | 'gemini-vision' | 'binary-fallback';
  extractedAt: string;
  needsVisionOcr?: boolean;
  warning?: string;
}

export interface AiDocumentAnalysis {
  title: string;
  subject: string;
  pageOrSlideCount: number | null;
  mainTopics: string[];
  importantConcepts: string[];
  keyDefinitions: Array<{ term: string; definition: string }>;
  summary: string;
  learningObjectives: string[];
  sourceGroundingNote: string;
  analyzedAt: string;
  provider: AiProviderId;
  model: string;
}

export interface LearningMaterial {
  id: string;
  title: string;
  originalFilename: string;
  storedFilename: string;
  extension: string;
  mimeType: string;
  sizeBytes: number;
  category: string;
  subjectId: string;
  classIds: string[];
  uploaderId: string;
  uploaderName: string;
  extracted?: ExtractedDocumentContent;
  aiAnalysis?: AiDocumentAnalysis;
  createdAt: string;
  updatedAt: string;
}

export interface MatchingPair {
  left: string;
  right: string;
}

export type HighlightColor = 'yellow' | 'blue' | 'green' | 'pink';

export interface StudentHighlightSpan {
  start: number;
  end: number;
  color: HighlightColor;
}

export interface ExamQuestion {
  id: string;
  orderIndex: number;
  type: QuestionType;
  questionText: string;
  imageUrl?: string;
  imageCaption?: string;
  options: Array<{ id: string; label: string; text: string; imageUrl?: string }>;
  matchingPairs?: MatchingPair[];
  correctAnswer: string;
  acceptableAnswers?: string[];
  explanation: string;
  difficulty: DifficultyLevel;
  topic: string;
  points: number;
  sourceReference: string;
}

export interface Examination {
  id: string;
  code: string;
  title: string;
  description: string;
  instructions: string;
  subjectId: string;
  classIds: string[];
  teacherId: string;
  teacherName: string;
  difficulty: DifficultyLevel;
  totalScore: number;
  passingScore: number;
  durationMinutes: number;
  startDate: string | null;
  endDate: string | null;
  maxAttempts: number;
  randomizeQuestions: boolean;
  randomizeOptions: boolean;
  showAnswersAfterSubmit: boolean;
  resultsReleased: boolean;
  status: ExamStatus;
  formViewMode?: 'all_in_one' | 'one_by_one';
  sourceMaterialIds: string[];
  questions: ExamQuestion[];
  createdAt: string;
  updatedAt: string;
}

export interface StudentAnswerEntry {
  questionId: string;
  answer: string;
  matchingSelections?: Record<string, string>;
  flaggedForReview?: boolean;
  highlights?: StudentHighlightSpan[];
  autoScore: number | null;
  manualScore: number | null;
  maxScore: number;
  isCorrect: boolean | null;
  needsManualGrading: boolean;
  teacherFeedback?: string;
  aiSuggestedScore?: number;
  aiSuggestedReasoning?: string;
}

export interface ExaminationAttempt {
  id: string;
  examId: string;
  studentId: string;
  studentName: string;
  attemptNumber: number;
  status: 'in_progress' | 'submitted' | 'graded';
  questionOrder: string[];
  startedAt: string;
  expiresAt: string;
  submittedAt: string | null;
  timeTakenSeconds: number;
  answers: Record<string, StudentAnswerEntry>;
  totalScore: number;
  maxScore: number;
  percentage: number;
  passed: boolean;
  autoGradedComplete: boolean;
}

export interface HomeworkAttachment {
  id: string;
  originalFilename: string;
  storedFilename: string;
  mimeType: string;
  sizeBytes: number;
}

export interface HomeworkTickOption {
  id: string;
  label: string;
  text: string;
}

export interface HomeworkTickQuestion {
  id: string;
  prompt: string;
  options: HomeworkTickOption[];
  correctOptionIds: string[];
  allowMultiple: boolean;
  points: number;
}

export interface HomeworkAssignment {
  id: string;
  title: string;
  instructions: string;
  subjectId: string;
  classIds: string[];
  maxPoints: number;
  dueDate: string | null;
  answerKey: string;
  showAnswerKeyAfterGraded: boolean;
  autoCheckOnSubmit?: boolean;
  tickQuestions?: HomeworkTickQuestion[];
  attachment?: HomeworkAttachment | null;
  status: 'open' | 'closed';
  createdById: string;
  createdByName: string;
  createdByRole: UserRole;
  createdAt: string;
  updatedAt: string;
}

export interface HomeworkSubmission {
  id: string;
  homeworkId: string;
  studentId: string;
  studentName: string;
  studentCode?: string;
  answerText: string;
  tickAnswers?: Record<string, string[]>;
  tickChecks?: Record<string, 'correct' | 'wrong'>;
  autoTickScore?: number | null;
  attachment?: HomeworkAttachment | null;
  status: 'submitted' | 'checked';
  pointsEarned: number | null;
  maxPoints: number;
  feedback?: string;
  checkedById?: string;
  checkedByName?: string;
  submittedAt: string;
  checkedAt?: string | null;
  updatedAt: string;
}

export interface NotificationItem {
  id: string;
  recipientId: string; // 'ALL' | role | specific userId
  recipientRole?: UserRole | 'ALL';
  type:
    | 'new_exam'
    | 'upcoming_exam'
    | 'schedule_change'
    | 'results_released'
    | 'new_material'
    | 'new_homework'
    | 'homework_checked'
    | 'account';
  titleTh: string;
  titleEn: string;
  messageTh: string;
  messageEn: string;
  relatedId?: string;
  readBy: string[];
  createdAt: string;
}

export interface ActivityLog {
  id: string;
  actorId: string;
  actorName: string;
  actorRole: UserRole | 'SYSTEM';
  action: string;
  targetType: string;
  targetId?: string;
  details: string;
  createdAt: string;
}

export interface AiGenerationJob {
  id: string;
  teacherId: string;
  provider: AiProviderId;
  model: string;
  materialIds: string[];
  questionCount: number;
  status: 'completed' | 'failed';
  errorMessage?: string;
  createdAt: string;
}

export interface PlatformSettings {
  schoolNameTh: string;
  schoolNameEn: string;
  academicTerm: string;
  defaultLanguage: LanguageCode;
  allowStudentSelfRegistration: boolean;
  maxUploadSizeMb: number;
  activeAiProvider: AiProviderId;
  activeAiModels: Record<AiProviderId, string>;
  updatedAt: string;
}

export interface DatabaseState {
  users: UserRecord[];
  subjects: Subject[];
  classes: SchoolClass[];
  materials: LearningMaterial[];
  examinations: Examination[];
  attempts: ExaminationAttempt[];
  homeworks: HomeworkAssignment[];
  homeworkSubmissions: HomeworkSubmission[];
  notifications: NotificationItem[];
  activityLogs: ActivityLog[];
  aiJobs: AiGenerationJob[];
  settings: PlatformSettings;
}
