import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import test from 'node:test';
import JSZip from 'jszip';
import { extractDocumentContent } from './extractor';
import { UPLOADS_DIR, ensureStorageDirs, resolveSafeUploadPath } from './store';

test('resolveSafeUploadPath prevents directory traversal and stays inside uploads root', () => {
  ensureStorageDirs();
  const safe = resolveSafeUploadPath('../../etc/passwd');
  assert.equal(safe, path.resolve(UPLOADS_DIR, 'passwd'));
  assert.ok(safe.startsWith(UPLOADS_DIR + path.sep));
});

test('extracts Thai and English text and headings from TXT documents', async () => {
  ensureStorageDirs();
  const filename = `test_txt_${Date.now()}.txt`;
  const target = resolveSafeUploadPath(filename);
  fs.writeFileSync(
    target,
    'บทที่ 1 สมการเชิงเส้น\nสมการเชิงเส้นตัวแปรเดียวมีรูปทั่วไปคือ ax + b = 0\n\nChapter 2 Functions\nA function maps each input to a unique output.',
    'utf-8'
  );

  try {
    const extracted = await extractDocumentContent(filename, '.txt', 'text/plain');
    assert.equal(extracted.extractionMethod, 'text');
    assert.ok(extracted.rawText.includes('สมการเชิงเส้น'));
    assert.ok(extracted.headings.some((h) => h.includes('บทที่ 1')));
    assert.ok(extracted.headings.some((h) => h.includes('Chapter 2')));
  } finally {
    if (fs.existsSync(target)) fs.unlinkSync(target);
  }
});

test('extracts slide titles and text runs from PPTX archives', async () => {
  ensureStorageDirs();
  const filename = `test_slides_${Date.now()}.pptx`;
  const target = resolveSafeUploadPath(filename);

  const zip = new JSZip();
  zip.file(
    'ppt/slides/slide1.xml',
    '<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cSld><p:spTree><p:sp><p:txBody><a:p><a:r><a:t>Photosynthesis Overview</a:t></a:r></a:p><a:p><a:r><a:t>Chloroplasts convert light energy into chemical energy.</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>'
  );
  const buffer = await zip.generateAsync({ type: 'nodebuffer' });
  fs.writeFileSync(target, buffer);

  try {
    const extracted = await extractDocumentContent(
      filename,
      '.pptx',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation'
    );
    assert.equal(extracted.extractionMethod, 'pptx-xml');
    assert.equal(extracted.pageOrSlideCount, 1);
    assert.ok(extracted.rawText.includes('Photosynthesis Overview'));
    assert.ok(extracted.rawText.includes('Chloroplasts convert light energy'));
    assert.equal(extracted.headings[0], 'Slide 1: Photosynthesis Overview');
  } finally {
    if (fs.existsSync(target)) fs.unlinkSync(target);
  }
});
