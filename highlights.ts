import type { HighlightColor, StudentHighlightSpan } from '../types';

export interface HighlightSpan {
  start: number;
  end: number;
  color: HighlightColor;
  source: 'teacher' | 'student';
}

export interface TextSegment {
  text: string;
  start: number;
  end: number;
  color: HighlightColor | null;
  source: 'teacher' | 'student' | null;
}

const TEACHER_HIGHLIGHT_RE = /==(?:\[(yellow|blue|green|pink)\])?([\s\S]*?)==/g;

/**
 * Parses teacher highlight markup (`==text==` or `==[blue]text==`) into clean plainText
 * plus character-offset spans without using HTML injection.
 */
export function parseTeacherHighlights(rawText: string): {
  plainText: string;
  spans: HighlightSpan[];
} {
  if (!rawText) return { plainText: '', spans: [] };

  let plainText = '';
  const spans: HighlightSpan[] = [];
  let lastIndex = 0;

  TEACHER_HIGHLIGHT_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = TEACHER_HIGHLIGHT_RE.exec(rawText)) !== null) {
    if (match.index > lastIndex) {
      plainText += rawText.slice(lastIndex, match.index);
    }
    const color = (match[1] as HighlightColor | undefined) ?? 'yellow';
    const content = match[2] ?? '';
    const start = plainText.length;
    plainText += content;
    const end = plainText.length;
    if (end > start) {
      spans.push({ start, end, color, source: 'teacher' });
    }
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < rawText.length) {
    plainText += rawText.slice(lastIndex);
  }

  return { plainText, spans };
}

/**
 * Merges teacher markup highlights and student character-offset highlights into
 * non-overlapping sequential segments for safe React rendering.
 */
export function buildHighlightSegments(
  rawText: string,
  studentHighlights: StudentHighlightSpan[] = []
): { plainText: string; segments: TextSegment[] } {
  const { plainText, spans: teacherSpans } = parseTeacherHighlights(rawText);
  if (!plainText) return { plainText: '', segments: [] };

  const len = plainText.length;
  const clampedStudent: HighlightSpan[] = studentHighlights
    .map((h) => ({
      start: Math.max(0, Math.min(len, h.start)),
      end: Math.max(0, Math.min(len, h.end)),
      color: h.color,
      source: 'student' as const,
    }))
    .filter((h) => h.end > h.start);

  const boundaries = new Set<number>([0, len]);
  for (const sp of teacherSpans) {
    boundaries.add(sp.start);
    boundaries.add(sp.end);
  }
  for (const sp of clampedStudent) {
    boundaries.add(sp.start);
    boundaries.add(sp.end);
  }

  const points = Array.from(boundaries).sort((a, b) => a - b);
  const segments: TextSegment[] = [];

  for (let i = 0; i < points.length - 1; i++) {
    const start = points[i];
    const end = points[i + 1];
    if (end <= start) continue;

    // Student highlights take precedence over teacher highlights for overlapping regions
    const studentMatch = [...clampedStudent]
      .reverse()
      .find((sp) => sp.start <= start && sp.end >= end);
    const teacherMatch = teacherSpans.find((sp) => sp.start <= start && sp.end >= end);
    const active = studentMatch ?? teacherMatch ?? null;

    segments.push({
      text: plainText.slice(start, end),
      start,
      end,
      color: active ? active.color : null,
      source: active ? active.source : null,
    });
  }

  return { plainText, segments };
}

/**
 * Wraps a character range in teacher highlight markup.
 */
export function applyHighlightMarkup(
  text: string,
  selectionStart: number,
  selectionEnd: number,
  color: HighlightColor = 'yellow'
): { nextText: string; wrapped: boolean } {
  if (selectionEnd <= selectionStart || selectionStart < 0 || selectionEnd > text.length) {
    return { nextText: text, wrapped: false };
  }
  const selected = text.slice(selectionStart, selectionEnd);
  if (!selected.trim()) {
    return { nextText: text, wrapped: false };
  }
  const prefix = color === 'yellow' ? '==' : `==[${color}]`;
  const nextText =
    text.slice(0, selectionStart) + `${prefix}${selected}==` + text.slice(selectionEnd);
  return { nextText, wrapped: true };
}

/**
 * Strips all teacher highlight markup from text.
 */
export function stripHighlightMarkup(text: string): string {
  return parseTeacherHighlights(text).plainText;
}

/**
 * Adds or updates a student highlight span cleanly, replacing exact/overlapping spans.
 */
export function addStudentHighlight(
  existing: StudentHighlightSpan[],
  start: number,
  end: number,
  color: HighlightColor
): StudentHighlightSpan[] {
  if (end <= start) return existing;
  const cleaned = existing.filter((s) => s.end <= start || s.start >= end);
  return [...cleaned, { start, end, color }].sort((a, b) => a.start - b.start);
}
