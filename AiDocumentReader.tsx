import React, { useState } from 'react';
import { AlertTriangle, BookOpen, FileText, Sparkles, ArrowRight } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { t } from '../i18n/translations';
import type { AiStatusResponse, LanguageCode, LearningMaterial, Subject } from '../types';

interface AiDocumentReaderProps {
  lang: LanguageCode;
  materials: LearningMaterial[];
  subjects: Subject[];
  aiStatus: AiStatusResponse | null;
  selectedMaterialId: string | null;
  onSelectMaterialId: (id: string) => void;
  onRefresh: () => Promise<void>;
  onProceedToExamGen: (materialId: string) => void;
}

export const AiDocumentReader: React.FC<AiDocumentReaderProps> = ({
  lang,
  materials,
  subjects,
  aiStatus,
  selectedMaterialId,
  onSelectMaterialId,
  onRefresh,
  onProceedToExamGen,
}) => {
  const isTh = lang === 'th';
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selected =
    materials.find((m) => m.id === selectedMaterialId) ?? materials[0] ?? null;

  const subjectName = (id: string) => {
    const s = subjects.find((item) => item.id === id);
    return s ? (isTh ? `${s.code} ${s.nameTh}` : `${s.code} ${s.nameEn}`) : id;
  };

  const handleAnalyze = async () => {
    if (!selected) return;
    setAnalyzing(true);
    setError(null);
    try {
      await apiRequest(`/api/ai/analyze-material/${selected.id}`, {
        method: 'POST',
        body: JSON.stringify({ language: lang }),
      });
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI document analysis failed');
    } finally {
      setAnalyzing(false);
    }
  };

  return (
    <div className="space-y-6">
      {aiStatus && !aiStatus.activeConfigured && (
        <div
          role="alert"
          className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 flex items-start gap-3"
        >
          <AlertTriangle className="w-5 h-5 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
          <div className="text-xs sm:text-sm text-amber-900 dark:text-amber-200 space-y-1">
            <div className="font-semibold">
              {isTh
                ? 'ยังไม่ได้ตั้งค่าคีย์ผู้ให้บริการ AI บนเซิร์ฟเวอร์'
                : 'AI Provider Credentials Are Not Configured'}
            </div>
            <p>
              {isTh
                ? `ผู้ให้บริการที่เลือก (${aiStatus.activeProvider}) ยังไม่มี API Key ในตัวแปรสภาพแวดล้อมของเซิร์ฟเวอร์ กรุณาตั้งค่า GEMINI_API_KEY ใน Settings > Secrets ก่อนใช้งาน AI วิเคราะห์เอกสาร`
                : `Active provider (${aiStatus.activeProvider}) requires server environment credentials (e.g., GEMINI_API_KEY in Settings > Secrets).`}
            </p>
          </div>
        </div>
      )}

      <div className="grid lg:grid-cols-12 gap-6">
        {/* Left Document Selector */}
        <div className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            {isTh ? 'เลือกเอกสารที่อัปโหลดแล้ว' : 'Select Uploaded Document'}
          </h2>

          {materials.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500">
              {isTh
                ? 'ยังไม่มีเอกสาร กรุณาอัปโหลดไฟล์ในเมนู "อัปโหลดเอกสาร" ก่อน'
                : 'No documents uploaded yet. Upload a material first.'}
            </div>
          ) : (
            <div className="space-y-2 max-h-[520px] overflow-y-auto">
              {materials.map((mat) => {
                const isActive = selected?.id === mat.id;
                return (
                  <button
                    key={mat.id}
                    type="button"
                    onClick={() => onSelectMaterialId(mat.id)}
                    className={`w-full text-left p-3.5 rounded-lg border transition-colors ${
                      isActive
                        ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/30'
                        : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <div className="font-medium text-sm text-slate-900 dark:text-white truncate">
                      {mat.title}
                    </div>
                    <div className="text-xs text-slate-500 mt-1">
                      {mat.extension.replace('.', '').toUpperCase()} · {subjectName(mat.subjectId)}
                      {mat.aiAnalysis && ` · ${isTh ? 'วิเคราะห์แล้ว' : 'Analyzed'}`}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Extraction & Structured AI Analysis */}
        <div className="lg:col-span-8 space-y-5">
          {!selected ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-12 text-center text-sm text-slate-500">
              {isTh
                ? 'เลือกเอกสารจากด้านซ้ายเพื่ออ่านเนื้อหาและให้ AI วิเคราะห์'
                : 'Select a document from the left panel to inspect and analyze.'}
            </div>
          ) : (
            <>
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div className="text-xs text-slate-500">
                      {subjectName(selected.subjectId)} · {selected.originalFilename}
                    </div>
                    <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white mt-0.5">
                      {selected.title}
                    </h2>
                    <div className="text-xs text-slate-500 mt-1">
                      {selected.extracted?.pageOrSlideCount
                        ? `${selected.extracted.pageOrSlideCount} ${isTh ? 'หน้า/สไลด์' : 'Pages/Slides'}`
                        : isTh
                        ? 'ไม่ระบุจำนวนหน้า'
                        : 'Page count N/A'}{' '}
                      · {isTh ? 'วิธีสกัด:' : 'Method:'} {selected.extracted?.extractionMethod}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={analyzing}
                      onClick={handleAnalyze}
                      className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold bg-blue-700 hover:bg-blue-800 text-white rounded-lg transition-colors disabled:opacity-50"
                    >
                      <Sparkles className="w-4 h-4" />
                      <span>
                        {analyzing
                          ? isTh
                            ? 'AI กำลังอ่านและวิเคราะห์...'
                            : 'Analyzing Document...'
                          : selected.aiAnalysis
                          ? isTh
                            ? 'วิเคราะห์ด้วย AI อีกครั้ง'
                            : 'Re-analyze with AI'
                          : t(lang, 'analyzeAi')}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onProceedToExamGen(selected.id)}
                      className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-[#0F294A] hover:bg-blue-900 text-white rounded-lg transition-colors"
                    >
                      <span>{isTh ? 'นำไปสร้างข้อสอบ AI' : 'Generate Exam From This'}</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {error && (
                  <div
                    role="alert"
                    className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300"
                  >
                    {error}
                  </div>
                )}

                {selected.extracted?.warning && (
                  <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-200">
                    {selected.extracted.warning}
                  </div>
                )}

                {/* Extracted Headings & Raw Text Inspection */}
                <details className="border border-slate-200 dark:border-slate-800 rounded-lg p-3">
                  <summary className="cursor-pointer text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-2">
                    <FileText className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                    <span>
                      {isTh
                        ? 'ตรวจสอบข้อความดิบและหัวข้อที่สกัดได้ก่อนสร้างข้อสอบ'
                        : 'Inspect Raw Extracted Text & Headings'}
                    </span>
                  </summary>
                  <div className="mt-3 space-y-3">
                    {selected.extracted && selected.extracted.headings.length > 0 && (
                      <div className="text-xs space-y-1">
                        <div className="font-semibold text-slate-500">
                          {isTh ? 'หัวข้อ/บทเรียน:' : 'Detected Headings:'}
                        </div>
                        <ul className="space-y-0.5 text-slate-700 dark:text-slate-300">
                          {selected.extracted.headings.map((h, i) => (
                            <li key={i}>· {h}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    <pre className="p-3 rounded bg-slate-50 dark:bg-slate-950 text-xs whitespace-pre-wrap font-sans max-h-60 overflow-y-auto text-slate-700 dark:text-slate-300">
                      {selected.extracted?.rawText ||
                        (isTh ? 'ยังไม่มีข้อความดิบ (สำหรับไฟล์ภาพ กดวิเคราะห์ด้วย AI เพื่อทำ OCR)' : 'No raw text yet (click Analyze with AI for image OCR)')}
                    </pre>
                  </div>
                </details>
              </div>

              {/* Structured AI Analysis Output */}
              {selected.aiAnalysis ? (
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-100 dark:border-slate-800">
                    <div className="flex items-center gap-2">
                      <BookOpen className="w-5 h-5 text-blue-700 dark:text-blue-400" />
                      <h3 className="font-display text-lg font-semibold">
                        {isTh ? 'สรุปโครงสร้างบทเรียนจาก AI' : 'Structured AI Material Summary'}
                      </h3>
                    </div>
                    <div className="text-xs text-slate-500 font-mono">
                      {selected.aiAnalysis.provider} · {selected.aiAnalysis.model}
                    </div>
                  </div>

                  <div className="grid sm:grid-cols-3 gap-4 text-sm">
                    <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                      <div className="text-xs text-slate-500">{isTh ? 'ชื่อเอกสาร' : 'Title'}</div>
                      <div className="font-medium mt-0.5">{selected.aiAnalysis.title}</div>
                    </div>
                    <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                      <div className="text-xs text-slate-500">{isTh ? 'รายวิชา' : 'Subject'}</div>
                      <div className="font-medium mt-0.5">{selected.aiAnalysis.subject}</div>
                    </div>
                    <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                      <div className="text-xs text-slate-500">{isTh ? 'จำนวนหน้า/สไลด์' : 'Pages / Slides'}</div>
                      <div className="font-medium mt-0.5 tabular-nums">
                        {selected.aiAnalysis.pageOrSlideCount ?? '—'}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                      {isTh ? 'บทสรุปเนื้อหา' : 'Summary'}
                    </h4>
                    <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                      {selected.aiAnalysis.summary}
                    </p>
                  </div>

                  <div className="grid md:grid-cols-2 gap-6">
                    <div className="space-y-2">
                      <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                        {isTh ? 'หัวข้อหลัก' : 'Main Topics'}
                      </h4>
                      <ul className="space-y-1.5 text-sm text-slate-700 dark:text-slate-300">
                        {selected.aiAnalysis.mainTopics.map((topic, i) => (
                          <li key={i}>· {topic}</li>
                        ))}
                      </ul>
                    </div>

                    <div className="space-y-2">
                      <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                        {isTh ? 'แนวคิดสำคัญ' : 'Important Concepts'}
                      </h4>
                      <ul className="space-y-1.5 text-sm text-slate-700 dark:text-slate-300">
                        {selected.aiAnalysis.importantConcepts.map((c, i) => (
                          <li key={i}>· {c}</li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  {selected.aiAnalysis.keyDefinitions.length > 0 && (
                    <div className="space-y-2">
                      <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                        {isTh ? 'คำศัพท์และนิยามสำคัญ' : 'Key Definitions'}
                      </h4>
                      <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                        <table className="w-full text-sm text-left">
                          <thead className="bg-slate-50 dark:bg-slate-950 text-xs text-slate-500">
                            <tr>
                              <th className="py-2.5 px-4 font-medium">{isTh ? 'คำสำคัญ' : 'Term'}</th>
                              <th className="py-2.5 px-4 font-medium">{isTh ? 'ความหมาย' : 'Definition'}</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                            {selected.aiAnalysis.keyDefinitions.map((d, i) => (
                              <tr key={i}>
                                <td className="py-2.5 px-4 font-medium align-top">{d.term}</td>
                                <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300">
                                  {d.definition}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  <div className="space-y-2">
                    <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                      {isTh ? 'จุดประสงค์การเรียนรู้' : 'Learning Objectives'}
                    </h4>
                    <ul className="space-y-1 text-sm text-slate-700 dark:text-slate-300">
                      {selected.aiAnalysis.learningObjectives.map((obj, i) => (
                        <li key={i}>· {obj}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="text-xs text-slate-500 pt-2 border-t border-slate-100 dark:border-slate-800">
                    {selected.aiAnalysis.sourceGroundingNote}
                  </div>
                </div>
              ) : (
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center space-y-2">
                  <Sparkles className="w-7 h-7 mx-auto text-blue-700 dark:text-blue-400" />
                  <p className="text-sm font-medium">
                    {isTh
                      ? 'ยังไม่ได้ให้ AI สรุปเอกสารฉบับนี้'
                      : 'This document has not been analyzed by AI yet'}
                  </p>
                  <p className="text-xs text-slate-500">
                    {isTh
                      ? 'กดปุ่ม "วิเคราะห์ด้วย AI" ด้านบนเพื่อให้ระบบอ่านเอกสารและสรุปบทเรียนอย่างละเอียด'
                      : 'Click "Analyze with AI" above to generate a grounded structured summary.'}
                  </p>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
