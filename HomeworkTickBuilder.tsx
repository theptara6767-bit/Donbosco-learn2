import React, { useState } from 'react';
import { Check, CheckSquare, Grid, Plus, Trash2 } from 'lucide-react';
import type { HomeworkTickQuestion, LanguageCode } from '../types';

interface HomeworkTickBuilderProps {
  lang: LanguageCode;
  questions: HomeworkTickQuestion[];
  onChange: (questions: HomeworkTickQuestion[]) => void;
  onSyncMaxPoints?: (totalPoints: number) => void;
  onEnableAutoCheck?: () => void;
}

const ALL_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G'] as const;

const makeOptionId = (seed: number, index: number) =>
  `opt_${seed}_${index}_${Math.random().toString(36).slice(2, 6)}`;
const makeQuestionId = (seed: number) =>
  `hwtq_${seed}_${Math.random().toString(36).slice(2, 6)}`;

const isLetterOnlyQuestion = (q: HomeworkTickQuestion) =>
  q.options.length >= 2 && q.options.every((o) => !o.text.trim() && o.label.trim().length > 0);

export const HomeworkTickBuilder: React.FC<HomeworkTickBuilderProps> = ({
  lang,
  questions,
  onChange,
  onSyncMaxPoints,
  onEnableAutoCheck,
}) => {
  const isTh = lang === 'th';

  const [sheetCount, setSheetCount] = useState(5);
  const [choiceCount, setChoiceCount] = useState<4 | 5 | 6 | 7>(7); // Default A-G (7 choices)
  const [sheetPointsEach, setSheetPointsEach] = useState(1);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  const totalTickPoints = questions.reduce((sum, q) => sum + (Number(q.points) || 0), 0);

  const generateAnswerSheet = () => {
    const count = Math.max(1, Math.min(50, Math.round(sheetCount || 5)));
    const pts = Math.max(0.5, Number(sheetPointsEach) || 1);
    const letters = ALL_LETTERS.slice(0, choiceCount);
    const baseSeed = Date.now();
    const generated: HomeworkTickQuestion[] = Array.from({ length: count }, (_, qi) => {
      const seed = baseSeed + qi;
      const options = letters.map((letter, oi) => ({
        id: makeOptionId(seed, oi + 1),
        label: letter,
        text: '',
      }));
      return {
        id: makeQuestionId(seed),
        prompt: '',
        options,
        correctOptionIds: [options[0].id],
        allowMultiple: false,
        points: pts,
      };
    });
    const next = [...questions, ...generated];
    onChange(next);
    const nextTotal = next.reduce((sum, q) => sum + (Number(q.points) || 0), 0);
    if (onSyncMaxPoints && nextTotal > 0) onSyncMaxPoints(nextTotal);
    if (onEnableAutoCheck) onEnableAutoCheck();
  };

  const addSingleLetterRow = () => {
    const seed = Date.now() + questions.length;
    const letters = ALL_LETTERS.slice(0, choiceCount);
    const options = letters.map((letter, oi) => ({
      id: makeOptionId(seed, oi + 1),
      label: letter,
      text: '',
    }));
    const next: HomeworkTickQuestion[] = [
      ...questions,
      {
        id: makeQuestionId(seed),
        prompt: '',
        options,
        correctOptionIds: [options[0].id],
        allowMultiple: false,
        points: 1,
      },
    ];
    onChange(next);
    if (onEnableAutoCheck) onEnableAutoCheck();
  };

  const addTrueFalseQuestion = () => {
    const seed = Date.now() + questions.length;
    const qId = makeQuestionId(seed);
    const opt1 = makeOptionId(seed, 1);
    const opt2 = makeOptionId(seed, 2);
    setExpandedIds((prev) => ({ ...prev, [qId]: true }));
    onChange([
      ...questions,
      {
        id: qId,
        prompt: '',
        options: [
          { id: opt1, label: 'A', text: isTh ? 'ถูก (True)' : 'True' },
          { id: opt2, label: 'B', text: isTh ? 'ผิด (False)' : 'False' },
        ],
        correctOptionIds: [opt1],
        allowMultiple: false,
        points: 1,
      },
    ]);
  };

  const addChoiceQuestion = () => {
    const seed = Date.now() + questions.length;
    const qId = makeQuestionId(seed);
    const letters = ALL_LETTERS.slice(0, 4);
    const options = letters.map((letter, oi) => ({
      id: makeOptionId(seed, oi + 1),
      label: letter,
      text: '',
    }));
    setExpandedIds((prev) => ({ ...prev, [qId]: true }));
    onChange([
      ...questions,
      {
        id: qId,
        prompt: '',
        options,
        correctOptionIds: [options[0].id],
        allowMultiple: false,
        points: 1,
      },
    ]);
  };

  const updateQuestion = (qId: string, updater: (q: HomeworkTickQuestion) => HomeworkTickQuestion) => {
    onChange(questions.map((q) => (q.id === qId ? updater(q) : q)));
  };

  const removeQuestion = (qId: string) => {
    onChange(questions.filter((q) => q.id !== qId));
  };

  const toggleCorrectOption = (q: HomeworkTickQuestion, optId: string) => {
    const current = q.correctOptionIds ?? [];
    let next: string[];
    if (q.allowMultiple) {
      next = current.includes(optId)
        ? current.filter((id) => id !== optId)
        : [...current, optId];
    } else {
      next = [optId];
    }
    updateQuestion(q.id, (item) => ({ ...item, correctOptionIds: next }));
  };

  return (
    <div className="space-y-3.5 p-4 rounded-xl bg-blue-50/40 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-900">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <CheckSquare className="w-4 h-4 text-blue-700 dark:text-blue-400" />
          <div>
            <div className="text-xs font-semibold text-slate-900 dark:text-white">
              {isTh
                ? 'กระดาษคำตอบตัวเลือก (A–G) และข้อติ๊กคำตอบ (ไม่บังคับ)'
                : 'A–G Answer Sheet & Tick Questions (Optional)'}
            </div>
            <div className="text-[11px] text-slate-500">
              {isTh
                ? 'ให้นักเรียนเลือกตอบเฉพาะตัวอักษร A–G หรือติ๊กถูก/ผิด แล้วตรวจคะแนนได้ทันที'
                : 'Let students choose only A–G answer letters or tick checkboxes and check scores.'}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={addSingleLetterRow}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-blue-300 dark:border-blue-800 bg-white dark:bg-slate-900 text-blue-800 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-slate-800"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{isTh ? 'เพิ่มข้อ A–G' : 'Add A–G Item'}</span>
          </button>
          <button
            type="button"
            onClick={addTrueFalseQuestion}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-blue-300 dark:border-blue-800 bg-white dark:bg-slate-900 text-blue-800 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-slate-800"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{isTh ? 'เพิ่มข้อ ถูก/ผิด' : 'Add True/False Tick'}</span>
          </button>
          <button
            type="button"
            onClick={addChoiceQuestion}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-blue-300 dark:border-blue-800 bg-white dark:bg-slate-900 text-blue-800 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-slate-800"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{isTh ? 'เพิ่มข้อติ๊กตัวเลือก (A–D)' : 'Add Choice Tick (A–D)'}</span>
          </button>
        </div>
      </div>

      {/* Quick A-G Answer Sheet Generator */}
      <div className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-wrap items-end gap-3">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-[#0F294A] dark:text-blue-300 mr-1 self-center">
          <Grid className="w-4 h-4" />
          <span>{isTh ? 'สร้างกระดาษคำตอบ A–G ด่วน:' : 'Quick A–G Sheet:'}</span>
        </div>

        <div>
          <label htmlFor="ag-sheet-count" className="block text-[11px] text-slate-500 mb-0.5">
            {isTh ? 'จำนวนข้อ' : 'Questions'}
          </label>
          <input
            id="ag-sheet-count"
            type="number"
            min={1}
            max={50}
            value={sheetCount}
            onChange={(e) => setSheetCount(Number(e.target.value))}
            className="w-20 px-2.5 py-1 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums"
          />
        </div>

        <div>
          <label htmlFor="ag-choice-range" className="block text-[11px] text-slate-500 mb-0.5">
            {isTh ? 'ตัวเลือกคำตอบ' : 'Choices'}
          </label>
          <select
            id="ag-choice-range"
            value={choiceCount}
            onChange={(e) => setChoiceCount(Number(e.target.value) as 4 | 5 | 6 | 7)}
            className="px-2.5 py-1 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
          >
            <option value={4}>A – D (4)</option>
            <option value={5}>A – E (5)</option>
            <option value={6}>A – F (6)</option>
            <option value={7}>A – G (7)</option>
          </select>
        </div>

        <div>
          <label htmlFor="ag-points-each" className="block text-[11px] text-slate-500 mb-0.5">
            {isTh ? 'คะแนน/ข้อ' : 'Pts/item'}
          </label>
          <input
            id="ag-points-each"
            type="number"
            min={0.5}
            max={100}
            step={0.5}
            value={sheetPointsEach}
            onChange={(e) => setSheetPointsEach(Number(e.target.value))}
            className="w-20 px-2.5 py-1 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums"
          />
        </div>

        <button
          type="button"
          onClick={generateAnswerSheet}
          className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#0F294A] hover:bg-blue-900 text-white"
        >
          {isTh ? 'สร้างตารางคำตอบ A–G' : 'Generate A–G Sheet'}
        </button>
      </div>

      {questions.length > 0 && (
        <div className="space-y-2.5">
          {questions.map((q, qIndex) => {
            const compactMode = !expandedIds[q.id] && isLetterOnlyQuestion(q);

            if (compactMode) {
              return (
                <div
                  key={q.id}
                  className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="text-xs font-bold text-[#0F294A] dark:text-blue-300 min-w-12">
                      {isTh ? `ข้อ ${qIndex + 1}` : `Item ${qIndex + 1}`}
                    </span>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {q.options.map((opt) => {
                        const isCorrect = (q.correctOptionIds ?? []).includes(opt.id);
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => toggleCorrectOption(q, opt.id)}
                            aria-pressed={isCorrect}
                            aria-label={
                              isTh
                                ? `เฉลยข้อ ${qIndex + 1} ตัวเลือก ${opt.label}`
                                : `Set key item ${qIndex + 1} option ${opt.label}`
                            }
                            className={`w-8 h-8 rounded-lg border text-xs font-bold flex items-center justify-center transition-colors ${
                              isCorrect
                                ? 'bg-emerald-600 border-emerald-600 text-white'
                                : 'border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:border-emerald-500'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <label className="inline-flex items-center gap-1 text-[11px] cursor-pointer text-slate-600 dark:text-slate-300">
                      <input
                        type="checkbox"
                        checked={q.allowMultiple}
                        onChange={(e) => {
                          const allowMultiple = e.target.checked;
                          updateQuestion(q.id, (item) => ({
                            ...item,
                            allowMultiple,
                            correctOptionIds: allowMultiple
                              ? item.correctOptionIds
                              : (item.correctOptionIds ?? []).slice(0, 1),
                          }));
                        }}
                      />
                      <span>{isTh ? 'หลายคำตอบ' : 'Multi'}</span>
                    </label>

                    <label className="inline-flex items-center gap-1 text-xs">
                      <span className="text-[11px] text-slate-500">{isTh ? 'คะแนน:' : 'Pts:'}</span>
                      <input
                        type="number"
                        min={0.5}
                        max={100}
                        step={0.5}
                        aria-label={
                          isTh
                            ? `คะแนนข้อติ๊กที่ ${qIndex + 1}`
                            : `Points for tick question ${qIndex + 1}`
                        }
                        value={q.points}
                        onChange={(e) =>
                          updateQuestion(q.id, (item) => ({
                            ...item,
                            points: Number(e.target.value) || 1,
                          }))
                        }
                        className="w-14 px-2 py-1 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums"
                      />
                    </label>

                    <button
                      type="button"
                      onClick={() => removeQuestion(q.id)}
                      aria-label={
                        isTh
                          ? `ลบข้อติ๊กที่ ${qIndex + 1}`
                          : `Remove tick question ${qIndex + 1}`
                      }
                      className="p-1 rounded border border-red-200 dark:border-red-900 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            }

            return (
              <div
                key={q.id}
                className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#0F294A] dark:text-blue-300">
                    {isTh ? `ข้อติ๊กที่ ${qIndex + 1}` : `Tick Question #${qIndex + 1}`}
                  </span>
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={q.allowMultiple}
                        onChange={(e) => {
                          const allowMultiple = e.target.checked;
                          updateQuestion(q.id, (item) => ({
                            ...item,
                            allowMultiple,
                            correctOptionIds: allowMultiple
                              ? item.correctOptionIds
                              : (item.correctOptionIds ?? []).slice(0, 1),
                          }));
                        }}
                      />
                      <span>{isTh ? 'ติ๊กได้หลายข้อ' : 'Multi-tick'}</span>
                    </label>

                    <label className="inline-flex items-center gap-1.5 text-xs">
                      <span>{isTh ? 'คะแนน:' : 'Pts:'}</span>
                      <input
                        type="number"
                        min={0.5}
                        max={100}
                        step={0.5}
                        aria-label={
                          isTh
                            ? `คะแนนข้อติ๊กที่ ${qIndex + 1}`
                            : `Points for tick question ${qIndex + 1}`
                        }
                        value={q.points}
                        onChange={(e) =>
                          updateQuestion(q.id, (item) => ({
                            ...item,
                            points: Number(e.target.value) || 1,
                          }))
                        }
                        className="w-16 px-2 py-1 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums"
                      />
                    </label>

                    <button
                      type="button"
                      onClick={() => removeQuestion(q.id)}
                      aria-label={
                        isTh
                          ? `ลบข้อติ๊กที่ ${qIndex + 1}`
                          : `Remove tick question ${qIndex + 1}`
                      }
                      className="p-1 rounded border border-red-200 dark:border-red-900 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <input
                  type="text"
                  value={q.prompt}
                  onChange={(e) =>
                    updateQuestion(q.id, (item) => ({ ...item, prompt: e.target.value }))
                  }
                  aria-label={
                    isTh ? `โจทย์ข้อติ๊กที่ ${qIndex + 1}` : `Tick question ${qIndex + 1} prompt`
                  }
                  placeholder={
                    isTh
                      ? 'พิมพ์คำถามหรือข้อความให้เลือกติ๊กคำตอบ...'
                      : 'Enter the question or statement to tick...'
                  }
                  className="w-full px-3 py-1.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />

                <div className="space-y-1.5">
                  <div className="text-[11px] text-slate-500">
                    {isTh
                      ? 'ติ๊กช่อง ✓ ด้านหน้าเพื่อกำหนดคำตอบที่ถูกต้อง:'
                      : 'Tick the ✓ box next to the correct answer(s):'}
                  </div>
                  {q.options.map((opt, optIdx) => {
                    const isCorrect = (q.correctOptionIds ?? []).includes(opt.id);
                    return (
                      <div key={opt.id} className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => toggleCorrectOption(q, opt.id)}
                          aria-pressed={isCorrect}
                          aria-label={
                            isTh
                              ? `ติ๊กเฉลยข้อ ${qIndex + 1} ตัวเลือก ${opt.label}`
                              : `Mark option ${opt.label} as correct for question ${qIndex + 1}`
                          }
                          className={`w-7 h-7 shrink-0 rounded-lg border flex items-center justify-center transition-colors ${
                            isCorrect
                              ? 'bg-emerald-600 border-emerald-600 text-white'
                              : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-400 hover:border-emerald-500'
                          }`}
                        >
                          <Check className="w-4 h-4" />
                        </button>

                        <span className="text-xs font-semibold text-slate-500 w-5">{opt.label}.</span>

                        <input
                          type="text"
                          value={opt.text}
                          onChange={(e) =>
                            updateQuestion(q.id, (item) => ({
                              ...item,
                              options: item.options.map((o) =>
                                o.id === opt.id ? { ...o, text: e.target.value } : o
                              ),
                            }))
                          }
                          aria-label={
                            isTh
                              ? `ข้อความตัวเลือก ${opt.label} ข้อ ${qIndex + 1}`
                              : `Option ${opt.label} text for question ${qIndex + 1}`
                          }
                          placeholder={isTh ? `ตัวเลือก ${opt.label}` : `Option ${opt.label}`}
                          className="flex-1 px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                        />

                        {q.options.length > 2 && (
                          <button
                            type="button"
                            onClick={() =>
                              updateQuestion(q.id, (item) => {
                                const nextOptions = item.options
                                  .filter((o) => o.id !== opt.id)
                                  .map((o, idx) => ({
                                    ...o,
                                    label: String.fromCharCode(65 + (idx % 26)),
                                  }));
                                return {
                                  ...item,
                                  options: nextOptions,
                                  correctOptionIds: (item.correctOptionIds ?? []).filter(
                                    (id) => id !== opt.id
                                  ),
                                };
                              })
                            }
                            aria-label={
                              isTh
                                ? `ลบตัวเลือก ${opt.label} ข้อ ${qIndex + 1}`
                                : `Remove option ${opt.label}`
                            }
                            className="p-1 text-slate-400 hover:text-red-600"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {optIdx === q.options.length - 1 && q.options.length < 7 && (
                          <button
                            type="button"
                            onClick={() =>
                              updateQuestion(q.id, (item) => {
                                const nextLabel = String.fromCharCode(
                                  65 + (item.options.length % 26)
                                );
                                return {
                                  ...item,
                                  options: [
                                    ...item.options,
                                    {
                                      id: makeOptionId(Date.now(), item.options.length + 1),
                                      label: nextLabel,
                                      text: '',
                                    },
                                  ],
                                };
                              })
                            }
                            className="px-2 py-1 text-[11px] rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                          >
                            +{isTh ? 'ตัวเลือก' : 'Option'}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
            <span className="text-slate-600 dark:text-slate-300 tabular-nums">
              {isTh
                ? `รวมข้อคำตอบ ${questions.length} ข้อ (รวม ${totalTickPoints} คะแนน)`
                : `${questions.length} answer item(s) (${totalTickPoints} pts total)`}
            </span>
            {onSyncMaxPoints && totalTickPoints > 0 && (
              <button
                type="button"
                onClick={() => onSyncMaxPoints(totalTickPoints)}
                className="px-2.5 py-1 rounded-lg border border-blue-300 dark:border-blue-800 bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-300 font-medium hover:bg-blue-50 dark:hover:bg-slate-800"
              >
                {isTh
                  ? `ตั้งคะแนนเต็มเป็น ${totalTickPoints} คะแนน`
                  : `Set Max Points to ${totalTickPoints}`}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
