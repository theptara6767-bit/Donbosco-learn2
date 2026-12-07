import React, { useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  FileSearch,
  GraduationCap,
  Moon,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import type { LanguageCode } from '../types';
import { t } from '../i18n/translations';
import { DonBoscoLogo } from './Logo';

interface LandingPageProps {
  lang: LanguageCode;
  theme: 'light' | 'dark';
  onToggleLang: () => void;
  onToggleTheme: () => void;
  onNavigateAuth: (mode: 'login' | 'register') => void;
}

export const LandingPage: React.FC<LandingPageProps> = ({
  lang,
  theme,
  onToggleLang,
  onToggleTheme,
  onNavigateAuth,
}) => {
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [readerImgFailed, setReaderImgFailed] = useState(false);
  const [examImgFailed, setExamImgFailed] = useState(false);

  const isTh = lang === 'th';

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 bg-white/95 dark:bg-slate-950/95 backdrop-blur border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between gap-8">
          <a href="#top" className="whitespace-nowrap shrink-0">
            <DonBoscoLogo size={30} />
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600 dark:text-slate-300">
            <a
              href="#capabilities"
              className="hover:text-blue-700 dark:hover:text-blue-400 transition-colors whitespace-nowrap shrink-0"
            >
              {t(lang, 'navFeatures')}
            </a>
            <a
              href="#ai-workflow"
              className="hover:text-blue-700 dark:hover:text-blue-400 transition-colors whitespace-nowrap shrink-0"
            >
              {t(lang, 'navWorkflow')}
            </a>
            <a
              href="#roles"
              className="hover:text-blue-700 dark:hover:text-blue-400 transition-colors whitespace-nowrap shrink-0"
            >
              {t(lang, 'navRoles')}
            </a>
            <button
              type="button"
              onClick={() => onNavigateAuth('login')}
              className="hover:text-blue-700 dark:hover:text-blue-400 transition-colors whitespace-nowrap shrink-0"
            >
              {t(lang, 'navLogin')}
            </button>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onToggleLang}
              className="px-2.5 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-md bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              {isTh ? 'ภาษาไทย / EN' : 'English / ไทย'}
            </button>
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={theme === 'dark' ? t(lang, 'lightMode') : t(lang, 'darkMode')}
              className="p-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-md bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors inline-flex items-center justify-center shrink-0"
            >
              {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => onNavigateAuth('login')}
              className="px-4 py-2 text-sm font-semibold text-white bg-[#0F294A] hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              {t(lang, 'ctaStart')}
            </button>
          </div>
        </div>
      </header>

      <main id="top">
        {/* Hero Section */}
        <section className="max-w-7xl mx-auto px-6 pt-10 pb-14 lg:pt-12 lg:pb-18">
          <div className="flex items-center gap-2 mb-5 text-xs text-slate-500 dark:text-slate-400">
            <span>{isTh ? 'ระบบบริหารการเรียนการสอนโรงเรียนดอนบอสโก' : 'Don Bosco Institutional LMS'}</span>
            <span aria-hidden="true">·</span>
            <span>AI Document Reader &amp; Online Exam</span>
          </div>

          <div className="grid lg:grid-cols-12 gap-10 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-between space-y-8">
              <div className="space-y-5">
                <h1 className="font-display text-3xl sm:text-4xl lg:text-[42px] font-bold tracking-tight leading-[1.18] text-[#0F294A] dark:text-white text-balance">
                  {t(lang, 'heroTitle')}
                </h1>
                <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
                  {t(lang, 'heroSubtitle')}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={() => onNavigateAuth('login')}
                  className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <span>{t(lang, 'ctaStart')}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateAuth('register')}
                  className="inline-flex items-center gap-2 px-5 py-3 text-sm font-medium text-[#0F294A] dark:text-slate-100 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <span>{t(lang, 'ctaRegister')}</span>
                </button>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="h-full min-h-[300px] lg:min-h-[380px] rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-[#0F294A]">
                {!heroImgFailed ? (
                  <img
                    src="/src/assets/images/hero_donbosco_campus_1796561745648.jpg"
                    alt={isTh ? 'ห้องสมุดและการเรียนรู้ดิจิทัล Don Bosco Learn' : 'Don Bosco Learn Digital Library'}
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center p-8 text-white text-center bg-gradient-to-br from-[#0F294A] to-blue-800">
                    <GraduationCap className="w-12 h-12 mb-3 text-amber-300" />
                    <p className="font-display text-xl font-semibold">DON BOSCO LEARN</p>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* 4-column school summary strip below hero */}
          <div className="mt-12 grid grid-cols-2 lg:grid-cols-4 gap-4 border-t border-slate-200 dark:border-slate-800 pt-8">
            <div className="p-4 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {isTh ? 'รูปแบบไฟล์ที่รองรับ' : 'Supported Formats'}
              </div>
              <div className="mt-1 font-display text-xl font-bold text-[#0F294A] dark:text-white tabular-nums">
                9 {isTh ? 'ประเภทไฟล์' : 'File Types'}
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                PDF · DOCX · PPTX · TXT · OCR
              </div>
            </div>
            <div className="p-4 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {isTh ? 'ประเภทคำถาม AI' : 'AI Question Formats'}
              </div>
              <div className="mt-1 font-display text-xl font-bold text-[#0F294A] dark:text-white tabular-nums">
                8 {isTh ? 'รูปแบบข้อสอบ' : 'Question Types'}
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {isTh ? 'ปรนัย · ถูกผิด · จับคู่ · อัตนัย' : 'MCQ · T/F · Matching · Essay'}
              </div>
            </div>
            <div className="p-4 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {isTh ? 'ระบบตรวจคะแนน' : 'Grading Engine'}
              </div>
              <div className="mt-1 font-display text-xl font-bold text-[#0F294A] dark:text-white tabular-nums">
                {isTh ? 'อัตโนมัติ + AI ช่วยตรวจ' : 'Auto + AI Assisted'}
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {isTh ? 'ตรวจทันทีพร้อมเหตุผลประกอบ' : 'Instant objective & guided essay'}
              </div>
            </div>
            <div className="p-4 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {isTh ? 'ความปลอดภัยและสิทธิ์' : 'Access Governance'}
              </div>
              <div className="mt-1 font-display text-xl font-bold text-[#0F294A] dark:text-white tabular-nums">
                3 {isTh ? 'บทบาทหลัก' : 'Core Roles'}
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Admin · Teacher · Student
              </div>
            </div>
          </div>
        </section>

        {/* Capabilities Bento Section */}
        <section
          id="capabilities"
          className="bg-white dark:bg-slate-900 border-y border-slate-200 dark:border-slate-800 py-16"
        >
          <div className="max-w-7xl mx-auto px-6 space-y-10">
            <div className="max-w-2xl space-y-2">
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#0F294A] dark:text-white text-balance">
                {isTh
                  ? 'ครบทุกกระบวนการสอนและการประเมินผลในระบบเดียว'
                  : 'Complete Academic Workflow From Source Upload to Analytics'}
              </h2>
              <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300">
                {isTh
                  ? 'ออกแบบมาเพื่อการทำงานจริงของโรงเรียน จัดเก็บไฟล์บนเซิร์ฟเวอร์ แยกสิทธิ์รายวิชาและห้องเรียนชัดเจน'
                  : 'Engineered for real school operations with persistent file storage, strict role boundaries, and real AI grounding.'}
              </p>
            </div>

            <div className="grid lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-slate-50 dark:bg-slate-950 flex flex-col">
                <div className="h-64 overflow-hidden bg-[#0F294A]">
                  {!readerImgFailed ? (
                    <img
                      src="/src/assets/images/feature_ai_reader_1796561745399.jpg"
                      alt={isTh ? 'ระบบ AI อ่านเอกสารประกอบการสอน' : 'AI Document Reader'}
                      referrerPolicy="no-referrer"
                      onError={() => setReaderImgFailed(true)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-white">
                      <FileSearch className="w-10 h-10" />
                    </div>
                  )}
                </div>
                <div className="p-6 space-y-3">
                  <div className="text-xs font-medium text-blue-700 dark:text-blue-400">
                    {isTh ? '01. ระบบ AI อ่านและวิเคราะห์เอกสาร' : '01. AI Document Reader & OCR'}
                  </div>
                  <h3 className="font-display text-xl font-semibold text-slate-900 dark:text-white">
                    {isTh
                      ? 'ดึงเนื้อหาจริงจาก PDF, Word, PowerPoint และภาพถ่าย'
                      : 'Extract Text, Headings, Tables, Slides, and Diagrams'}
                  </h3>
                  <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    {isTh
                      ? 'สรุปหัวข้อหลัก แนวคิดสำคัญ คำนิยาม และจุดประสงค์การเรียนรู้จากเอกสารที่อัปโหลดจริง โดยไม่แต่งเติมข้อมูลนอกเหนือจากต้นฉบับ'
                      : 'Inspect extracted headings, tables, slide outlines, and key definitions before generating examination items strictly grounded in your uploaded material.'}
                  </p>
                </div>
              </div>

              <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-slate-50 dark:bg-slate-950 flex flex-col">
                <div className="h-64 overflow-hidden bg-[#0F294A]">
                  {!examImgFailed ? (
                    <img
                      src="/src/assets/images/feature_online_exam_1796561747261.jpg"
                      alt={isTh ? 'ห้องสอบออนไลน์จับเวลา' : 'Online Timed Examination'}
                      referrerPolicy="no-referrer"
                      onError={() => setExamImgFailed(true)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-white">
                      <BookOpen className="w-10 h-10" />
                    </div>
                  )}
                </div>
                <div className="p-6 space-y-3">
                  <div className="text-xs font-medium text-blue-700 dark:text-blue-400">
                    {isTh ? '02. ห้องสอบออนไลน์จับเวลาและตรวจอัตโนมัติ' : '02. Timed Exam & Auto-Grading'}
                  </div>
                  <h3 className="font-display text-xl font-semibold text-slate-900 dark:text-white">
                    {isTh
                      ? 'บันทึกคำตอบอัตโนมัติ ป้องกันเฉลยรั่วไหล'
                      : 'Autosave, Flag for Review, and Server-Side Timer'}
                  </h3>
                  <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    {isTh
                      ? 'นักเรียนมองเห็นเฉพาะข้อสอบและตัวนับเวลาถอยหลังฝั่งเซิร์ฟเวอร์ เฉลยถูกซ่อนอย่างปลอดภัยจนกว่าครูจะอนุญาตให้แสดงผล'
                      : 'Server-validated countdown timers, question navigator indicators, review flags, automatic objective grading, and CSV/PDF reporting.'}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 10-Step AI Workflow */}
        <section id="ai-workflow" className="max-w-7xl mx-auto px-6 py-16 space-y-8">
          <div className="max-w-2xl space-y-2">
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#0F294A] dark:text-white text-balance">
              {isTh ? 'ขั้นตอนการทำงานของ AI Exam Generator' : 'Guided AI Exam Generation Workflow'}
            </h2>
            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300">
              {isTh
                ? 'ครูผู้สอนตรวจสอบและแก้ไขทุกข้อสอบได้ก่อนเผยแพร่ ไม่มีการเผยแพร่อัตโนมัติโดยไม่ผ่านการอนุมัติ'
                : 'Mandatory teacher inspection and editing before any generated examination is published to students.'}
            </p>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-4">
            {[
              {
                step: '01',
                title: isTh ? 'อัปโหลดสื่อการสอน' : 'Upload Materials',
                desc: isTh ? 'PDF, DOCX, PPTX, TXT หรือรูปภาพ' : 'PDF, DOCX, PPTX, TXT, or Images',
              },
              {
                step: '02',
                title: isTh ? 'AI อ่านและสรุปเนื้อหา' : 'AI Content Analysis',
                desc: isTh ? 'สกัดหัวข้อ คำนิยาม และวัตถุประสงค์' : 'Topics, definitions, objectives',
              },
              {
                step: '03',
                title: isTh ? 'กำหนดสเปกข้อสอบ' : 'Configure Settings',
                desc: isTh ? 'จำนวนข้อ ความยาก เวลาสอบ และเกณฑ์ผ่าน' : 'Quantity, difficulty, duration, rules',
              },
              {
                step: '04',
                title: isTh ? 'ตรวจสอบและแก้ไข' : 'Review & Edit',
                desc: isTh ? 'แก้ไขโจทย์ ตัวเลือก หรือสุ่มสร้างรายข้อ' : 'Edit items or regenerate individually',
              },
              {
                step: '05',
                title: isTh ? 'เผยแพร่และวัดผล' : 'Publish & Analyze',
                desc: isTh ? 'เปิดสอบออนไลน์และส่งออกรายงาน CSV/PDF' : 'Live testing & CSV/PDF analytics',
              },
            ].map((item) => (
              <div
                key={item.step}
                className="p-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2"
              >
                <div className="font-mono text-xs font-semibold text-blue-700 dark:text-blue-400">
                  {item.step}
                </div>
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  {item.title}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {item.desc}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Three Roles Section */}
        <section
          id="roles"
          className="bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 py-16"
        >
          <div className="max-w-7xl mx-auto px-6 space-y-8">
            <div className="max-w-2xl space-y-2">
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#0F294A] dark:text-white">
                {isTh ? 'สิทธิ์การใช้งานแยกตามบทบาทอย่างชัดเจน' : 'Dedicated Portals for Every Role'}
              </h2>
            </div>

            <div className="grid md:grid-cols-3 gap-6">
              {[
                {
                  icon: ShieldCheck,
                  role: isTh ? 'ผู้ดูแลระบบ (ADMIN)' : 'Administrator (ADMIN)',
                  points: isTh
                    ? [
                        'สร้างและจัดการบัญชีครูและนักเรียน รีเซ็ตรหัสผ่าน',
                        'จัดการรายวิชา ห้องเรียน และไฟล์การสอนทั้งโรงเรียน',
                        'ตั้งค่าผู้ให้บริการ AI และตรวจสอบบันทึกกิจกรรมระบบ',
                      ]
                    : [
                        'Create & manage teacher and student accounts',
                        'Manage subjects, classes, and school-wide materials',
                        'Configure AI providers and inspect activity logs',
                      ],
                },
                {
                  icon: FileSearch,
                  role: isTh ? 'ครูผู้สอน (TEACHER)' : 'Teacher (TEACHER)',
                  points: isTh
                    ? [
                        'อัปโหลดเอกสารประกอบการสอนแยกตามรายวิชาและห้องเรียน',
                        'ใช้ AI อ่านเอกสารและสร้างข้อสอบ 8 รูปแบบพร้อมแก้ไข',
                        'ตรวจข้อสอบอัตนัยด้วย AI ช่วยประเมินและส่งออกรายงาน',
                      ]
                    : [
                        'Upload materials organized by subject and class',
                        'Analyze files with AI and generate 8 question types',
                        'Grade essays with AI guidance and export reports',
                      ],
                },
                {
                  icon: CheckCircle2,
                  role: isTh ? 'นักเรียน (STUDENT)' : 'Student (STUDENT)',
                  points: isTh
                    ? [
                        'เข้าดูรายวิชาและดาวน์โหลดสื่อการสอนของห้องเรียนตน',
                        'เข้าทำข้อสอบออนไลน์พร้อมตัวนับเวลาและบันทึกอัตโนมัติ',
                        'ดูผลคะแนน สถิติความก้าวหน้า และประวัติการสอบส่วนตัว',
                      ]
                    : [
                        'Access class courses and download permitted materials',
                        'Take timed online exams with autosave and review flags',
                        'Track personal score history and subject progress',
                      ],
                },
              ].map((card) => {
                const Icon = card.icon;
                return (
                  <div
                    key={card.role}
                    className="p-6 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-4"
                  >
                    <div className="w-10 h-10 rounded-lg bg-[#0F294A] text-white flex items-center justify-center">
                      <Icon className="w-5 h-5" />
                    </div>
                    <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                      {card.role}
                    </h3>
                    <ul className="space-y-2 text-sm text-slate-600 dark:text-slate-300">
                      {card.points.map((pt) => (
                        <li key={pt} className="leading-relaxed">
                          · {pt}
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 py-8">
        <div className="max-w-7xl mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
          <div className="flex items-center gap-3">
            <DonBoscoLogo size={24} />
            <span>·</span>
            <span>{isTh ? 'ระบบบริหารการเรียนรู้และการสอบออนไลน์' : 'School Learning & Examination Platform'}</span>
          </div>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => onNavigateAuth('login')}
              className="hover:text-slate-900 dark:hover:text-white transition-colors"
            >
              {t(lang, 'navLogin')}
            </button>
            <button
              type="button"
              onClick={() => onNavigateAuth('register')}
              className="hover:text-slate-900 dark:hover:text-white transition-colors"
            >
              {t(lang, 'ctaRegister')}
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
