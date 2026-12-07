import fs from 'fs';
import { GoogleGenAI, Type } from '@google/genai';
import { resolveSafeUploadPath } from './store';
import type {
  AiDocumentAnalysis,
  AiProviderId,
  DifficultyLevel,
  ExamQuestion,
  LanguageCode,
  LearningMaterial,
  QuestionType,
} from './types';

function readEnvKey(name: string): string | null {
  const val = process.env[name]?.trim();
  if (!val || val === 'MY_GEMINI_API_KEY' || val === 'MY_APP_URL') {
    return null;
  }
  return val;
}

export interface AiProviderStatus {
  provider: AiProviderId;
  label: string;
  configured: boolean;
  defaultModel: string;
  envVarHint: string;
}

export function getAiProvidersStatus(
  activeProvider: AiProviderId,
  activeModels: Record<AiProviderId, string>
): {
  activeProvider: AiProviderId;
  activeConfigured: boolean;
  providers: AiProviderStatus[];
} {
  const geminiConfigured = Boolean(readEnvKey('GEMINI_API_KEY'));
  const openaiConfigured = Boolean(readEnvKey('OPENAI_API_KEY'));
  const compatibleConfigured = Boolean(
    readEnvKey('AI_COMPATIBLE_API_KEY') && readEnvKey('AI_COMPATIBLE_BASE_URL')
  );

  const providers: AiProviderStatus[] = [
    {
      provider: 'gemini',
      label: 'Google Gemini API',
      configured: geminiConfigured,
      defaultModel: activeModels.gemini || 'gemini-4-hydrogen',
      envVarHint: 'GEMINI_API_KEY',
    },
    {
      provider: 'openai',
      label: 'OpenAI API',
      configured: openaiConfigured,
      defaultModel: activeModels.openai || 'gpt-4o-mini',
      envVarHint: 'OPENAI_API_KEY',
    },
    {
      provider: 'compatible',
      label: 'OpenAI-Compatible Provider',
      configured: compatibleConfigured,
      defaultModel: activeModels.compatible || 'gpt-4o-mini',
      envVarHint: 'AI_COMPATIBLE_BASE_URL + AI_COMPATIBLE_API_KEY',
    },
  ];

  const activeEntry = providers.find((p) => p.provider === activeProvider);
  return {
    activeProvider,
    activeConfigured: Boolean(activeEntry?.configured),
    providers,
  };
}

export class AiConfigurationError extends Error {
  statusCode: number;
  errorCode: string;

  constructor(message: string, errorCode = 'AI_NOT_CONFIGURED', statusCode = 503) {
    super(message);
    this.errorCode = errorCode;
    this.statusCode = statusCode;
  }
}

function createGeminiClient(): GoogleGenAI {
  const apiKey = readEnvKey('GEMINI_API_KEY');
  if (!apiKey) {
    throw new AiConfigurationError(
      'Google Gemini API key (GEMINI_API_KEY) is not configured in server environment variables.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function mapAiError(err: unknown): AiConfigurationError {
  if (err instanceof AiConfigurationError) return err;
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED') || msg.includes('403')) {
    return new AiConfigurationError(
      'AI provider authentication failed. Please verify the API key in Settings > Secrets.',
      'AI_AUTH_FAILED',
      401
    );
  }
  if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
    return new AiConfigurationError(
      'AI provider rate limit or quota reached. Please wait briefly and try again.',
      'AI_RATE_LIMITED',
      429
    );
  }
  if (msg.includes('404') || msg.includes('NOT_FOUND')) {
    return new AiConfigurationError(
      `Configured AI model was not found: ${msg}`,
      'AI_MODEL_NOT_FOUND',
      400
    );
  }
  return new AiConfigurationError(`AI request failed: ${msg}`, 'AI_PROVIDER_ERROR', 502);
}

async function withRetry<T>(fn: () => Promise<T>, maxAttempts = 3): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const retryable = msg.includes('429') || msg.includes('503') || msg.includes('ECONNRESET');
      if (!retryable || attempt === maxAttempts) {
        throw mapAiError(err);
      }
      await new Promise((r) => setTimeout(r, 400 * Math.pow(2, attempt - 1)));
    }
  }
  throw mapAiError(lastErr);
}

async function callOpenAiCompatibleJson<T>(
  provider: 'openai' | 'compatible',
  model: string,
  systemInstruction: string,
  userPrompt: string
): Promise<T> {
  const apiKey =
    provider === 'openai' ? readEnvKey('OPENAI_API_KEY') : readEnvKey('AI_COMPATIBLE_API_KEY');
  const baseUrl =
    provider === 'openai'
      ? 'https://api.openai.com/v1'
      : readEnvKey('AI_COMPATIBLE_BASE_URL')?.replace(/\/+$/, '');

  if (!apiKey || !baseUrl) {
    throw new AiConfigurationError(
      `Credentials for ${provider} are not configured in server environment variables.`
    );
  }

  return withRetry(async () => {
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: systemInstruction },
          { role: 'user', content: userPrompt },
        ],
      }),
    });

    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(`HTTP ${res.status}: ${errBody.slice(0, 300)}`);
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = data.choices?.[0]?.message?.content ?? '{}';
    return JSON.parse(content) as T;
  });
}

export async function testAiProviderConnection(
  provider: AiProviderId,
  model: string
): Promise<{ ok: boolean; provider: AiProviderId; model: string; latencyMs: number; message: string }> {
  const start = Date.now();
  if (provider === 'gemini') {
    const ai = createGeminiClient();
    const usedModel = model || 'gemini-4-hydrogen';
    const response = await withRetry(() =>
      ai.models.generateContent({
        model: usedModel,
        contents: 'Respond with exactly: DON BOSCO LEARN AI READY',
      })
    );
    return {
      ok: true,
      provider,
      model: usedModel,
      latencyMs: Date.now() - start,
      message: (response.text ?? 'Connected').trim(),
    };
  }

  const res = await callOpenAiCompatibleJson<{ status?: string }>(
    provider,
    model || 'gpt-4o-mini',
    'Return JSON {"status":"OK"}.',
    'Health check'
  );
  return {
    ok: true,
    provider,
    model: model || 'gpt-4o-mini',
    latencyMs: Date.now() - start,
    message: res.status || 'Connected',
  };
}

export async function runImageOrPdfVisionOcr(
  material: LearningMaterial,
  provider: AiProviderId,
  model: string
): Promise<string> {
  if (provider !== 'gemini') {
    throw new AiConfigurationError(
      'Multimodal OCR for images and scanned PDFs requires Google Gemini (GEMINI_API_KEY).',
      'AI_VISION_REQUIRES_GEMINI',
      400
    );
  }
  const ai = createGeminiClient();
  const filePath = resolveSafeUploadPath(material.storedFilename);
  const fileBytes = fs.readFileSync(filePath);
  const base64Data = fileBytes.toString('base64');
  const usedModel = model || 'gemini-4-hydrogen';

  const mime =
    material.extension === '.pdf'
      ? 'application/pdf'
      : material.extension === '.png'
      ? 'image/png'
      : 'image/jpeg';

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: usedModel,
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: mime,
              data: base64Data,
            },
          },
          {
            text:
              'Extract all readable text (both Thai and English) faithfully from this educational material. If there are diagrams, charts, tables, or formulas, describe their labeled educational content accurately without inventing facts that are not visible.',
          },
        ],
      },
    })
  );

  return (response.text ?? '').trim();
}

export async function analyzeDocumentWithAi(
  material: LearningMaterial,
  subjectName: string,
  provider: AiProviderId,
  model: string,
  language: LanguageCode
): Promise<AiDocumentAnalysis> {
  let sourceText = material.extracted?.rawText ?? '';

  if ((!sourceText || sourceText.length < 40) && material.extracted?.needsVisionOcr) {
    sourceText = await runImageOrPdfVisionOcr(material, provider, model);
  }

  if (!sourceText || sourceText.trim().length < 10) {
    throw new AiConfigurationError(
      'The uploaded file has no extractable text to analyze. Please upload a text-rich document or configure Gemini Vision OCR.',
      'EMPTY_DOCUMENT_TEXT',
      400
    );
  }

  const trimmedText = sourceText.slice(0, 35000);
  const langLabel = language === 'th' ? 'Thai (ภาษาไทย)' : 'English';
  const systemInstruction =
    `You are an academic curriculum analyst for DON BOSCO LEARN. Analyze ONLY the provided educational document text. ` +
    `Do NOT invent facts, chapters, or definitions not present in the source text. ` +
    `Write the analysis output in ${langLabel}.`;

  const prompt =
    `Document title: ${material.title}\n` +
    `Subject: ${subjectName}\n` +
    `Detected pages/slides: ${material.extracted?.pageOrSlideCount ?? 'Unknown'}\n\n` +
    `Extracted document content:\n"""\n${trimmedText}\n"""\n\n` +
    `Return a structured analysis strictly grounded in this source content.`;

  if (provider === 'gemini') {
    const ai = createGeminiClient();
    const usedModel = model || 'gemini-4-hydrogen';
    const response = await withRetry(() =>
      ai.models.generateContent({
        model: usedModel,
        contents: prompt,
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              subject: { type: Type.STRING },
              mainTopics: { type: Type.ARRAY, items: { type: Type.STRING } },
              importantConcepts: { type: Type.ARRAY, items: { type: Type.STRING } },
              keyDefinitions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    term: { type: Type.STRING },
                    definition: { type: Type.STRING },
                  },
                },
              },
              summary: { type: Type.STRING },
              learningObjectives: { type: Type.ARRAY, items: { type: Type.STRING } },
              sourceGroundingNote: { type: Type.STRING },
            },
          },
        },
      })
    );

    const parsed = JSON.parse((response.text ?? '{}').trim()) as Omit<
      AiDocumentAnalysis,
      'pageOrSlideCount' | 'analyzedAt' | 'provider' | 'model'
    >;

    return {
      title: parsed.title || material.title,
      subject: parsed.subject || subjectName,
      pageOrSlideCount: material.extracted?.pageOrSlideCount ?? null,
      mainTopics: Array.isArray(parsed.mainTopics) ? parsed.mainTopics : [],
      importantConcepts: Array.isArray(parsed.importantConcepts) ? parsed.importantConcepts : [],
      keyDefinitions: Array.isArray(parsed.keyDefinitions) ? parsed.keyDefinitions : [],
      summary: parsed.summary || '',
      learningObjectives: Array.isArray(parsed.learningObjectives) ? parsed.learningObjectives : [],
      sourceGroundingNote: parsed.sourceGroundingNote || 'Grounded strictly in uploaded material.',
      analyzedAt: new Date().toISOString(),
      provider,
      model: usedModel,
    };
  }

  const usedModel = model || 'gpt-4o-mini';
  const parsed = await callOpenAiCompatibleJson<
    Omit<AiDocumentAnalysis, 'pageOrSlideCount' | 'analyzedAt' | 'provider' | 'model'>
  >(
    provider,
    usedModel,
    `${systemInstruction} Return JSON with keys: title, subject, mainTopics (string[]), importantConcepts (string[]), keyDefinitions ([{term, definition}]), summary (string), learningObjectives (string[]), sourceGroundingNote (string).`,
    prompt
  );

  return {
    title: parsed.title || material.title,
    subject: parsed.subject || subjectName,
    pageOrSlideCount: material.extracted?.pageOrSlideCount ?? null,
    mainTopics: Array.isArray(parsed.mainTopics) ? parsed.mainTopics : [],
    importantConcepts: Array.isArray(parsed.importantConcepts) ? parsed.importantConcepts : [],
    keyDefinitions: Array.isArray(parsed.keyDefinitions) ? parsed.keyDefinitions : [],
    summary: parsed.summary || '',
    learningObjectives: Array.isArray(parsed.learningObjectives) ? parsed.learningObjectives : [],
    sourceGroundingNote: parsed.sourceGroundingNote || 'Grounded strictly in uploaded material.',
    analyzedAt: new Date().toISOString(),
    provider,
    model: usedModel,
  };
}

export interface GenerateQuestionsParams {
  examTitle: string;
  subjectName: string;
  difficulty: DifficultyLevel;
  customDifficultyNote?: string;
  questionCount: number;
  totalScore: number;
  questionTypes: QuestionType[];
  language: LanguageCode;
}

interface RawAiQuestion {
  type: QuestionType;
  questionText: string;
  options?: Array<{ id: string; label: string; text: string }>;
  matchingPairs?: Array<{ left: string; right: string }>;
  correctAnswer: string;
  acceptableAnswers?: string[];
  explanation: string;
  difficulty: DifficultyLevel;
  topic: string;
  points: number;
  sourceReference: string;
}

function normalizeGeneratedQuestion(
  raw: RawAiQuestion,
  index: number,
  defaultPoints: number,
  fallbackDifficulty: DifficultyLevel
): ExamQuestion {
  const allowedTypes: QuestionType[] = [
    'multiple_choice',
    'true_false',
    'short_answer',
    'fill_blank',
    'matching',
    'essay',
    'problem_solving',
    'critical_thinking',
  ];
  const type = allowedTypes.includes(raw.type) ? raw.type : 'multiple_choice';
  const options =
    type === 'multiple_choice'
      ? (raw.options && raw.options.length >= 2
          ? raw.options.slice(0, 4).map((o, idx) => ({
              id: ['A', 'B', 'C', 'D'][idx] ?? o.id ?? String(idx + 1),
              label: ['A', 'B', 'C', 'D'][idx] ?? o.label ?? String(idx + 1),
              text: o.text || `Option ${idx + 1}`,
            }))
          : [
              { id: 'A', label: 'A', text: 'Option A' },
              { id: 'B', label: 'B', text: 'Option B' },
              { id: 'C', label: 'C', text: 'Option C' },
              { id: 'D', label: 'D', text: 'Option D' },
            ])
      : [];

  return {
    id: `q_${Date.now()}_${index + 1}_${Math.random().toString(36).slice(2, 6)}`,
    orderIndex: index + 1,
    type,
    questionText: raw.questionText?.trim() || `Question ${index + 1}`,
    options,
    matchingPairs: type === 'matching' ? raw.matchingPairs ?? [] : undefined,
    correctAnswer: raw.correctAnswer?.trim() || (type === 'multiple_choice' ? 'A' : ''),
    acceptableAnswers: Array.isArray(raw.acceptableAnswers) ? raw.acceptableAnswers : [],
    explanation: raw.explanation?.trim() || '',
    difficulty: raw.difficulty || fallbackDifficulty,
    topic: raw.topic?.trim() || 'General',
    points: Number(raw.points) > 0 ? Number(raw.points) : defaultPoints,
    sourceReference: raw.sourceReference?.trim() || 'Uploaded material',
  };
}

export async function generateQuestionsWithAi(
  params: GenerateQuestionsParams,
  materials: LearningMaterial[],
  provider: AiProviderId,
  model: string
): Promise<ExamQuestion[]> {
  const sourceBundle = materials
    .map((m, idx) => {
      const text = (m.extracted?.rawText ?? '').slice(0, 14000);
      const summary = m.aiAnalysis
        ? `Summary: ${m.aiAnalysis.summary}\nTopics: ${m.aiAnalysis.mainTopics.join(', ')}\nConcepts: ${m.aiAnalysis.importantConcepts.join(', ')}`
        : '';
      return `=== SOURCE ${idx + 1}: ${m.title} (${m.originalFilename}) ===\n${summary}\n${text}`;
    })
    .join('\n\n')
    .slice(0, 42000);

  if (!sourceBundle.trim()) {
    throw new AiConfigurationError(
      'Selected materials have no extracted text. Please extract or run OCR on the documents first.',
      'EMPTY_SOURCE_MATERIALS',
      400
    );
  }

  const totalCount = Math.max(1, Math.min(60, Math.round(params.questionCount)));
  const pointsPerQuestion = Number((params.totalScore / totalCount).toFixed(2)) || 1;
  const langLabel = params.language === 'th' ? 'Thai (ภาษาไทย)' : 'English';
  const typesList = params.questionTypes.length > 0 ? params.questionTypes : ['multiple_choice'];

  const collected: ExamQuestion[] = [];
  const batchSize = 15;

  while (collected.length < totalCount) {
    const remaining = totalCount - collected.length;
    const countThisBatch = Math.min(batchSize, remaining);
    const existingStems = collected.map((q, i) => `${i + 1}. ${q.questionText}`).join('\n');

    const systemInstruction =
      `You are a rigorous school examination author for DON BOSCO LEARN. ` +
      `Generate exactly ${countThisBatch} unique, unambiguous, age-appropriate educational questions in ${langLabel}. ` +
      `Every single question, answer choice, and correct answer MUST be strictly supported by the provided source materials. Never invent facts not in the materials. ` +
      `Distribute across the requested question types: ${typesList.join(', ')}. ` +
      `For multiple_choice, always provide 4 meaningful options labeled A, B, C, D and set correctAnswer to "A", "B", "C", or "D". ` +
      `For true_false, set correctAnswer to "true" or "false". ` +
      `For matching, provide 3-4 matchingPairs [{left, right}] and set correctAnswer to a concise summary string. ` +
      `For short_answer and fill_blank, include acceptableAnswers array with valid variations.`;

    const userPrompt =
      `Exam Title: ${params.examTitle}\n` +
      `Subject: ${params.subjectName}\n` +
      `Target Difficulty: ${params.difficulty}${params.customDifficultyNote ? ` (${params.customDifficultyNote})` : ''}\n` +
      `Points per question: ${pointsPerQuestion}\n` +
      `Questions already generated (DO NOT duplicate these):\n${existingStems || 'None yet'}\n\n` +
      `Source Materials:\n${sourceBundle}`;

    let rawList: RawAiQuestion[] = [];

    if (provider === 'gemini') {
      const ai = createGeminiClient();
      const usedModel = model || 'gemini-4-hydrogen';
      const response = await withRetry(() =>
        ai.models.generateContent({
          model: usedModel,
          contents: userPrompt,
          config: {
            systemInstruction,
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  type: { type: Type.STRING },
                  questionText: { type: Type.STRING },
                  options: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        id: { type: Type.STRING },
                        label: { type: Type.STRING },
                        text: { type: Type.STRING },
                      },
                    },
                  },
                  matchingPairs: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        left: { type: Type.STRING },
                        right: { type: Type.STRING },
                      },
                    },
                  },
                  correctAnswer: { type: Type.STRING },
                  acceptableAnswers: { type: Type.ARRAY, items: { type: Type.STRING } },
                  explanation: { type: Type.STRING },
                  difficulty: { type: Type.STRING },
                  topic: { type: Type.STRING },
                  points: { type: Type.NUMBER },
                  sourceReference: { type: Type.STRING },
                },
              },
            },
          },
        })
      );

      rawList = JSON.parse((response.text ?? '[]').trim()) as RawAiQuestion[];
    } else {
      const usedModel = model || 'gpt-4o-mini';
      const parsed = await callOpenAiCompatibleJson<{ questions?: RawAiQuestion[] }>(
        provider,
        usedModel,
        `${systemInstruction} Return JSON {"questions": [...]}.`,
        userPrompt
      );
      rawList = Array.isArray(parsed.questions) ? parsed.questions : [];
    }

    if (!Array.isArray(rawList) || rawList.length === 0) {
      break;
    }

    for (const raw of rawList) {
      if (collected.length >= totalCount) break;
      collected.push(
        normalizeGeneratedQuestion(raw, collected.length, pointsPerQuestion, params.difficulty)
      );
    }
  }

  return collected;
}

export async function regenerateSingleQuestionWithAi(
  existingQuestion: ExamQuestion,
  otherQuestions: ExamQuestion[],
  materials: LearningMaterial[],
  subjectName: string,
  language: LanguageCode,
  provider: AiProviderId,
  model: string
): Promise<ExamQuestion> {
  const result = await generateQuestionsWithAi(
    {
      examTitle: 'Single Question Regeneration',
      subjectName,
      difficulty: existingQuestion.difficulty,
      questionCount: 1,
      totalScore: existingQuestion.points,
      questionTypes: [existingQuestion.type],
      language,
    },
    materials,
    provider,
    model
  );

  if (result.length === 0) {
    throw new AiConfigurationError('Failed to regenerate question.', 'AI_EMPTY_OUTPUT', 502);
  }
  const q = result[0];
  return {
    ...q,
    id: existingQuestion.id,
    orderIndex: existingQuestion.orderIndex,
    points: existingQuestion.points,
  };
}

export async function suggestWrittenGradeWithAi(
  question: ExamQuestion,
  studentAnswer: string,
  language: LanguageCode,
  provider: AiProviderId,
  model: string
): Promise<{ suggestedScore: number; reasoning: string }> {
  const langLabel = language === 'th' ? 'Thai (ภาษาไทย)' : 'English';
  const prompt =
    `Question (${question.points} points max): ${question.questionText}\n` +
    `Reference Answer / Rubric: ${question.correctAnswer}\n` +
    `Explanation: ${question.explanation}\n` +
    `Student Answer: ${studentAnswer || '(No answer submitted)'}\n\n` +
    `Evaluate the student answer fairly in ${langLabel}. Suggest a numeric score between 0 and ${question.points} and explain your reasoning concisely.`;

  if (provider === 'gemini') {
    const ai = createGeminiClient();
    const usedModel = model || 'gemini-4-hydrogen';
    const response = await withRetry(() =>
      ai.models.generateContent({
        model: usedModel,
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              suggestedScore: { type: Type.NUMBER },
              reasoning: { type: Type.STRING },
            },
          },
        },
      })
    );
    const parsed = JSON.parse((response.text ?? '{}').trim()) as {
      suggestedScore?: number;
      reasoning?: string;
    };
    return {
      suggestedScore: Math.max(0, Math.min(question.points, Number(parsed.suggestedScore ?? 0))),
      reasoning: parsed.reasoning || '',
    };
  }

  const parsed = await callOpenAiCompatibleJson<{ suggestedScore?: number; reasoning?: string }>(
    provider,
    model || 'gpt-4o-mini',
    'Return JSON {"suggestedScore": number, "reasoning": string}.',
    prompt
  );
  return {
    suggestedScore: Math.max(0, Math.min(question.points, Number(parsed.suggestedScore ?? 0))),
    reasoning: parsed.reasoning || '',
  };
}
