import fs from 'fs';
import JSZip from 'jszip';
import mammoth from 'mammoth';
import { PDFParse } from 'pdf-parse';
import { resolveSafeUploadPath } from './store';
import type { ExtractedDocumentContent } from './types';

export const ALLOWED_EXTENSIONS = new Set([
  '.pdf',
  '.doc',
  '.docx',
  '.ppt',
  '.pptx',
  '.txt',
  '.jpg',
  '.jpeg',
  '.png',
]);

export const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'text/plain',
  'image/jpeg',
  'image/jpg',
  'image/png',
  'application/octet-stream', // some browsers send octet-stream for .doc/.ppt
]);

function detectHeadingsFromText(text: string): string[] {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length >= 3 && l.length <= 120);

  const headings: string[] = [];
  for (const line of lines) {
    if (
      /^(บทที่|หน่วยที่|หัวข้อ|chapter|unit|section|part|\d+\.(\d+)?)\s+/i.test(line) ||
      (/^[A-Z0-9\s\-:]{4,60}$/.test(line) && /[A-Z]/.test(line))
    ) {
      if (!headings.includes(line)) {
        headings.push(line);
      }
    }
    if (headings.length >= 25) break;
  }
  return headings;
}

function extractReadableBinaryText(buffer: Buffer): string {
  const utf8Matches = buffer.toString('utf8').match(/[\u0E00-\u0E7Fa-zA-Z0-9 ,.;:!?()\-\/]{6,}/g) ?? [];
  const utf16Matches = buffer.toString('utf16le').match(/[\u0E00-\u0E7Fa-zA-Z0-9 ,.;:!?()\-\/]{6,}/g) ?? [];
  const combined = [...utf8Matches, ...utf16Matches]
    .map((s) => s.trim())
    .filter((s) => s.length >= 6 && !/^[\d\s.\-/]+$/.test(s));
  return Array.from(new Set(combined)).slice(0, 400).join('\n');
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

function extractHtmlTagsText(html: string, tag: string): string[] {
  const regex = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'gi');
  const results: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = regex.exec(html)) !== null) {
    const clean = match[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    if (clean) results.push(clean);
  }
  return results;
}

export async function extractDocumentContent(
  storedFilename: string,
  extension: string,
  mimeType: string
): Promise<ExtractedDocumentContent> {
  const filePath = resolveSafeUploadPath(storedFilename);
  const ext = extension.toLowerCase();
  const now = new Date().toISOString();

  if (ext === '.txt') {
    const rawText = fs.readFileSync(filePath, 'utf-8').trim();
    return {
      rawText,
      headings: detectHeadingsFromText(rawText),
      tables: [],
      pageOrSlideCount: Math.max(1, Math.ceil(rawText.length / 2200)),
      extractionMethod: 'text',
      extractedAt: now,
    };
  }

  if (ext === '.pdf') {
    const buffer = fs.readFileSync(filePath);
    const parser = new PDFParse({ data: buffer });
    try {
      const parsed = await parser.getText();
      const rawText = (parsed.text ?? '').trim();
      const needsVisionOcr = rawText.length < 40;
      return {
        rawText,
        headings: detectHeadingsFromText(rawText),
        tables: [],
        pageOrSlideCount: parsed.total ?? parsed.pages?.length ?? null,
        extractionMethod: 'pdf-parse',
        extractedAt: now,
        needsVisionOcr,
        warning: needsVisionOcr
          ? 'PDF contains minimal embedded text (may be scanned images). Run AI Vision OCR to extract text.'
          : undefined,
      };
    } finally {
      await parser.destroy().catch(() => {});
    }
  }

  if (ext === '.docx') {
    const buffer = fs.readFileSync(filePath);
    const [rawResult, htmlResult] = await Promise.all([
      mammoth.extractRawText({ buffer }),
      mammoth.convertToHtml({ buffer }),
    ]);
    const rawText = (rawResult.value ?? '').trim();
    const html = htmlResult.value ?? '';
    const headings = [
      ...extractHtmlTagsText(html, 'h1'),
      ...extractHtmlTagsText(html, 'h2'),
      ...extractHtmlTagsText(html, 'h3'),
      ...extractHtmlTagsText(html, 'h4'),
    ];
    const tables = extractHtmlTagsText(html, 'table').slice(0, 15);
    return {
      rawText,
      headings: headings.length > 0 ? headings : detectHeadingsFromText(rawText),
      tables,
      pageOrSlideCount: Math.max(1, Math.ceil(rawText.length / 2000)),
      extractionMethod: 'mammoth',
      extractedAt: now,
    };
  }

  if (ext === '.pptx') {
    const buffer = fs.readFileSync(filePath);
    const zip = await JSZip.loadAsync(buffer);
    const slideFiles = Object.keys(zip.files)
      .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
      .sort((a, b) => {
        const na = Number(a.match(/slide(\d+)\.xml/i)?.[1] ?? 0);
        const nb = Number(b.match(/slide(\d+)\.xml/i)?.[1] ?? 0);
        return na - nb;
      });

    const slideTexts: string[] = [];
    const headings: string[] = [];

    for (let i = 0; i < slideFiles.length; i++) {
      const xml = await zip.files[slideFiles[i]].async('string');
      const textRuns = Array.from(xml.matchAll(/<a:t[^>]*>([\s\S]*?)<\/a:t>/g)).map((m) =>
        decodeXmlEntities(m[1]).trim()
      );
      const nonEmpty = textRuns.filter(Boolean);
      if (nonEmpty.length > 0) {
        const slideTitle = nonEmpty[0];
        headings.push(`Slide ${i + 1}: ${slideTitle}`);
        slideTexts.push(`[Slide ${i + 1}]\n${nonEmpty.join('\n')}`);
      }
    }

    const rawText = slideTexts.join('\n\n').trim();
    return {
      rawText,
      headings,
      tables: [],
      pageOrSlideCount: slideFiles.length,
      extractionMethod: 'pptx-xml',
      extractedAt: now,
    };
  }

  if (ext === '.doc' || ext === '.ppt') {
    const buffer = fs.readFileSync(filePath);
    const rawText = extractReadableBinaryText(buffer);
    return {
      rawText,
      headings: detectHeadingsFromText(rawText),
      tables: [],
      pageOrSlideCount: null,
      extractionMethod: 'binary-fallback',
      extractedAt: now,
      warning:
        rawText.length < 40
          ? 'Legacy binary Office format (.doc/.ppt) yielded limited text. For highest accuracy, export as .docx, .pptx, or .pdf.'
          : undefined,
    };
  }

  if (ext === '.jpg' || ext === '.jpeg' || ext === '.png' || mimeType.startsWith('image/')) {
    return {
      rawText: '',
      headings: [],
      tables: [],
      pageOrSlideCount: 1,
      extractionMethod: 'gemini-vision',
      extractedAt: now,
      needsVisionOcr: true,
      warning: 'Image file requires AI Vision OCR to extract Thai/English text and interpret diagrams.',
    };
  }

  throw new Error(`Unsupported file extension: ${ext}`);
}
