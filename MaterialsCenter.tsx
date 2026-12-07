import React, { useMemo, useRef, useState } from 'react';
import {
  Download,
  Edit3,
  Eye,
  FileText,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  apiRequest,
  downloadAuthenticatedFile,
  fetchAuthenticatedBlobUrl,
  getAuthToken,
} from '../lib/api';
import { t } from '../i18n/translations';
import type {
  LanguageCode,
  LearningMaterial,
  SchoolClass,
  Subject,
  UserRole,
} from '../types';

interface MaterialsCenterProps {
  role: UserRole;
  lang: LanguageCode;
  materials: LearningMaterial[];
  subjects: Subject[];
  classes: SchoolClass[];
  initialUploadMode?: boolean;
  onRefresh: () => Promise<void>;
  onOpenInAiReader?: (materialId: string) => void;
}

export const MaterialsCenter: React.FC<MaterialsCenterProps> = ({
  role,
  lang,
  materials,
  subjects,
  classes,
  initialUploadMode = false,
  onRefresh,
  onOpenInAiReader,
}) => {
  const isTh = lang === 'th';
  const canManage = role === 'ADMIN' || role === 'TEACHER';

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [dragActive, setDragActive] = useState(false);
  const [uploadSubjectId, setUploadSubjectId] = useState(subjects[0]?.id ?? 'sub_math');
  const [uploadClassIds, setUploadClassIds] = useState<string[]>([]);
  const [uploadCategory, setUploadCategory] = useState(
    isTh ? 'เอกสารประกอบการสอน' : 'Lecture Notes'
  );
  const [customTitle, setCustomTitle] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [filterSubject, setFilterSubject] = useState('ALL');
  const [filterClass, setFilterClass] = useState('ALL');

  const [previewMaterial, setPreviewMaterial] = useState<LearningMaterial | null>(null);
  const [previewBlobUrl, setPreviewBlobUrl] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  const [editingMaterial, setEditingMaterial] = useState<LearningMaterial | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editSubjectId, setEditSubjectId] = useState('');
  const [editCategory, setEditCategory] = useState('');

  const [deleteTarget, setDeleteTarget] = useState<LearningMaterial | null>(null);

  const filteredMaterials = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return materials.filter((m) => {
      if (filterSubject !== 'ALL' && m.subjectId !== filterSubject) return false;
      if (
        filterClass !== 'ALL' &&
        m.classIds.length > 0 &&
        !m.classIds.includes(filterClass)
      ) {
        return false;
      }
      if (!q) return true;
      return (
        m.title.toLowerCase().includes(q) ||
        m.originalFilename.toLowerCase().includes(q) ||
        m.category.toLowerCase().includes(q) ||
        m.uploaderName.toLowerCase().includes(q)
      );
    });
  }, [materials, searchQuery, filterSubject, filterClass]);

  const handleFilesChosen = (files: FileList | null) => {
    if (!files) return;
    setSelectedFiles(Array.from(files));
    setFeedback(null);
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedFiles.length === 0) {
      setFeedback({
        type: 'err',
        text: isTh ? 'กรุณาเลือกไฟล์อย่างน้อย 1 ไฟล์' : 'Please select at least one file.',
      });
      return;
    }

    setUploading(true);
    setUploadProgress(10);
    setFeedback(null);

    try {
      const formData = new FormData();
      for (const f of selectedFiles) {
        formData.append('files', f);
      }
      formData.append('subjectId', uploadSubjectId);
      formData.append('category', uploadCategory);
      formData.append('classIds', JSON.stringify(uploadClassIds));
      if (customTitle.trim() && selectedFiles.length === 1) {
        formData.append('title', customTitle.trim());
      }

      await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', '/api/materials/upload');
        const tok = getAuthToken();
        if (tok) xhr.setRequestHeader('Authorization', `Bearer ${tok}`);
        xhr.upload.onprogress = (ev) => {
          if (ev.lengthComputable) {
            setUploadProgress(Math.round((ev.loaded / ev.total) * 90));
          }
        };
        xhr.onload = () => {
          if (xhr.status >= 200 && xhr.status < 300) {
            setUploadProgress(100);
            resolve();
          } else {
            try {
              const err = JSON.parse(xhr.responseText) as { error?: string };
              reject(new Error(err.error || 'Upload failed'));
            } catch {
              reject(new Error(`Upload failed (${xhr.status})`));
            }
          }
        };
        xhr.onerror = () => reject(new Error('Network error during upload'));
        xhr.send(formData);
      });

      setSelectedFiles([]);
      setCustomTitle('');
      if (fileInputRef.current) fileInputRef.current.value = '';
      await onRefresh();
      setFeedback({
        type: 'ok',
        text: isTh
          ? 'อัปโหลดและสกัดเนื้อหาเอกสารเรียบร้อยแล้ว'
          : 'Files uploaded and extracted successfully.',
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Upload failed',
      });
    } finally {
      setUploading(false);
    }
  };

  const handleOpenPreview = async (mat: LearningMaterial) => {
    setPreviewMaterial(mat);
    if (previewBlobUrl) {
      URL.revokeObjectURL(previewBlobUrl);
      setPreviewBlobUrl(null);
    }
    if (['.pdf', '.jpg', '.jpeg', '.png'].includes(mat.extension.toLowerCase())) {
      setPreviewLoading(true);
      try {
        const { blobUrl } = await fetchAuthenticatedBlobUrl(`/api/materials/${mat.id}/preview`);
        setPreviewBlobUrl(blobUrl);
      } catch {
        setPreviewBlobUrl(null);
      } finally {
        setPreviewLoading(false);
      }
    }
  };

  const closePreview = () => {
    if (previewBlobUrl) URL.revokeObjectURL(previewBlobUrl);
    setPreviewBlobUrl(null);
    setPreviewMaterial(null);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMaterial) return;
    try {
      await apiRequest(`/api/materials/${editingMaterial.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          title: editTitle,
          subjectId: editSubjectId,
          category: editCategory,
        }),
      });
      setEditingMaterial(null);
      await onRefresh();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Update failed',
      });
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await apiRequest(`/api/materials/${deleteTarget.id}`, { method: 'DELETE' });
      setDeleteTarget(null);
      await onRefresh();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Delete failed',
      });
    }
  };

  const getSubjectLabel = (id: string) => {
    const sub = subjects.find((s) => s.id === id);
    if (!sub) return id;
    return isTh ? `${sub.code} · ${sub.nameTh}` : `${sub.code} · ${sub.nameEn}`;
  };

  return (
    <div className="space-y-6">
      {feedback && (
        <div
          role="status"
          className={`p-3.5 rounded-lg border text-sm ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-200'
              : 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-900 text-red-700 dark:text-red-300'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {canManage && (
        <section
          aria-label={initialUploadMode ? 'Upload Workspace' : 'Upload Materials'}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                {isTh ? 'อัปโหลดสื่อการเรียนการสอน' : 'Upload Learning Materials'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {isTh
                  ? 'รองรับ PDF, DOC, DOCX, PPT, PPTX, TXT, JPG, JPEG, PNG (สูงสุด 25 MB ต่อไฟล์)'
                  : 'Supports PDF, DOC, DOCX, PPT, PPTX, TXT, JPG, JPEG, PNG (up to 25 MB per file)'}
              </p>
            </div>
          </div>

          <form onSubmit={handleUploadSubmit} className="space-y-4">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                handleFilesChosen(e.dataTransfer.files);
              }}
              className={`border-2 border-dashed rounded-xl p-6 text-center transition-colors ${
                dragActive
                  ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/30'
                  : 'border-slate-300 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-950/50'
              }`}
            >
              <Upload className="w-8 h-8 mx-auto text-blue-700 dark:text-blue-400 mb-2" />
              <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                {isTh
                  ? 'ลากไฟล์มาวางที่นี่ หรือเลือกไฟล์จากเครื่องของคุณ'
                  : 'Drag and drop files here, or browse from your computer'}
              </p>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept=".pdf,.doc,.docx,.ppt,.pptx,.txt,.jpg,.jpeg,.png"
                onChange={(e) => handleFilesChosen(e.target.files)}
                aria-label={isTh ? 'เลือกไฟล์สำหรับอัปโหลด' : 'Select files to upload'}
                className="sr-only"
                id="material-file-input"
              />
              <label
                htmlFor="material-file-input"
                className="mt-3 inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#0F294A] text-white rounded-lg hover:bg-blue-800 cursor-pointer transition-colors"
              >
                {isTh ? 'เลือกไฟล์จากเครื่อง' : 'Browse Files'}
              </label>

              {selectedFiles.length > 0 && (
                <div className="mt-4 text-left max-w-xl mx-auto space-y-1">
                  {selectedFiles.map((f) => (
                    <div
                      key={`${f.name}-${f.size}`}
                      className="flex items-center justify-between text-xs px-3 py-1.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
                    >
                      <span className="truncate font-medium">{f.name}</span>
                      <span className="text-slate-500 tabular-nums shrink-0 ml-2">
                        {(f.size / 1024).toFixed(1)} KB
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label
                  htmlFor="upload-subject"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  {isTh ? 'รายวิชา' : 'Subject'}
                </label>
                <select
                  id="upload-subject"
                  value={uploadSubjectId}
                  onChange={(e) => setUploadSubjectId(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  {subjects.map((sub) => (
                    <option key={sub.id} value={sub.id}>
                      {sub.code} — {isTh ? sub.nameTh : sub.nameEn}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="upload-category"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  {isTh ? 'หมวดหมู่เอกสาร' : 'Category'}
                </label>
                <input
                  id="upload-category"
                  type="text"
                  value={uploadCategory}
                  onChange={(e) => setUploadCategory(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>

              <div>
                <label
                  htmlFor="upload-title"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  {isTh ? 'ชื่อเอกสาร (ถ้ามี 1 ไฟล์)' : 'Document Title (single file)'}
                </label>
                <input
                  id="upload-title"
                  type="text"
                  value={customTitle}
                  onChange={(e) => setCustomTitle(e.target.value)}
                  placeholder={isTh ? 'ใช้ชื่อไฟล์อัตโนมัติถ้าเว้นว่าง' : 'Optional custom title'}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>

              <div>
                <label
                  htmlFor="upload-class"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  {isTh ? 'ห้องเรียนที่อนุญาต' : 'Target Class'}
                </label>
                <select
                  id="upload-class"
                  value={uploadClassIds[0] ?? 'ALL'}
                  onChange={(e) =>
                    setUploadClassIds(e.target.value === 'ALL' ? [] : [e.target.value])
                  }
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="ALL">{isTh ? 'ทุกห้องเรียน' : 'All Classes'}</option>
                  {classes.map((cls) => (
                    <option key={cls.id} value={cls.id}>
                      {cls.name} ({cls.gradeLevel})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {uploading && (
              <div className="space-y-1">
                <div className="flex justify-between text-xs text-slate-500">
                  <span>{isTh ? 'กำลังอัปโหลดและสกัดเนื้อหา...' : 'Uploading and extracting...'}</span>
                  <span className="tabular-nums">{uploadProgress}%</span>
                </div>
                <div className="w-full h-2 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-blue-700 transition-all"
                    style={{ width: `${uploadProgress}%` }}
                  />
                </div>
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={uploading || selectedFiles.length === 0}
                className="px-5 py-2.5 text-sm font-semibold bg-blue-700 hover:bg-blue-800 text-white rounded-lg transition-colors disabled:opacity-50"
              >
                {uploading
                  ? t(lang, 'loading')
                  : `${t(lang, 'upload')}${selectedFiles.length > 0 ? ` (${selectedFiles.length})` : ''}`}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Search & Filters + File Library */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
            {isTh ? 'คลังเอกสารการเรียนรู้' : 'Learning Material Repository'} ({filteredMaterials.length})
          </h2>

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t(lang, 'search')}
                aria-label={t(lang, 'search')}
                className="pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>

            <select
              value={filterSubject}
              onChange={(e) => setFilterSubject(e.target.value)}
              aria-label={isTh ? 'กรองตามรายวิชา' : 'Filter by subject'}
              className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="ALL">{isTh ? 'ทุกรายวิชา' : 'All Subjects'}</option>
              {subjects.map((sub) => (
                <option key={sub.id} value={sub.id}>
                  {sub.code} — {isTh ? sub.nameTh : sub.nameEn}
                </option>
              ))}
            </select>

            <select
              value={filterClass}
              onChange={(e) => setFilterClass(e.target.value)}
              aria-label={isTh ? 'กรองตามห้องเรียน' : 'Filter by class'}
              className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="ALL">{isTh ? 'ทุกห้องเรียน' : 'All Classes'}</option>
              {classes.map((cls) => (
                <option key={cls.id} value={cls.id}>
                  {cls.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {filteredMaterials.length === 0 ? (
          <div className="py-12 text-center space-y-2 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
            <FileText className="w-8 h-8 mx-auto text-slate-400" />
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              {isTh ? 'ยังไม่มีเอกสารในหมวดนี้' : 'No learning materials found'}
            </p>
            <p className="text-xs text-slate-500">
              {canManage
                ? isTh
                  ? 'อัปโหลดไฟล์ PDF, Word, PowerPoint หรือภาพด้านบนเพื่อเริ่มต้น'
                  : 'Upload PDF, DOCX, PPTX, TXT, or image files above to get started.'
                : isTh
                ? 'เมื่อครูผู้สอนอัปโหลดเอกสารแล้วจะปรากฏที่นี่'
                : 'Materials uploaded by your teachers will appear here.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                  <th className="py-3 pr-4 font-medium">{isTh ? 'ชื่อเอกสาร' : 'Title'}</th>
                  <th className="py-3 px-3 font-medium">{isTh ? 'รายวิชา' : 'Subject'}</th>
                  <th className="py-3 px-3 font-medium">{isTh ? 'ประเภท / ขนาด' : 'Type / Size'}</th>
                  <th className="py-3 px-3 font-medium">{isTh ? 'ผู้อัปโหลด / วันที่' : 'Uploader / Date'}</th>
                  <th className="py-3 pl-3 font-medium text-right">{isTh ? 'จัดการ' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredMaterials.map((mat) => (
                  <tr key={mat.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-3.5 pr-4">
                      <div className="font-medium text-slate-900 dark:text-white">{mat.title}</div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {mat.originalFilename} · {mat.category}
                        {mat.aiAnalysis && (
                          <span> · {isTh ? 'วิเคราะห์ AI แล้ว' : 'AI Analyzed'}</span>
                        )}
                      </div>
                    </td>
                    <td className="py-3.5 px-3 text-xs text-slate-600 dark:text-slate-300">
                      {getSubjectLabel(mat.subjectId)}
                    </td>
                    <td className="py-3.5 px-3 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      {mat.extension.replace('.', '').toUpperCase()} · {(mat.sizeBytes / 1024).toFixed(1)} KB
                    </td>
                    <td className="py-3.5 px-3 text-xs text-slate-600 dark:text-slate-300">
                      <div>{mat.uploaderName}</div>
                      <div className="text-slate-400 tabular-nums">
                        {new Date(mat.createdAt).toLocaleDateString(isTh ? 'th-TH' : 'en-US')}
                      </div>
                    </td>
                    <td className="py-3.5 pl-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleOpenPreview(mat)}
                          aria-label={`${t(lang, 'preview')} ${mat.title}`}
                          className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            downloadAuthenticatedFile(
                              `/api/materials/${mat.id}/download`,
                              mat.originalFilename
                            )
                          }
                          aria-label={`${t(lang, 'download')} ${mat.title}`}
                          className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>
                        {canManage && onOpenInAiReader && (
                          <button
                            type="button"
                            onClick={() => onOpenInAiReader(mat.id)}
                            aria-label={`${t(lang, 'analyzeAi')} ${mat.title}`}
                            className="p-2 rounded-lg border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40"
                          >
                            <Sparkles className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {canManage && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingMaterial(mat);
                                setEditTitle(mat.title);
                                setEditSubjectId(mat.subjectId);
                                setEditCategory(mat.category);
                              }}
                              aria-label={`${t(lang, 'edit')} ${mat.title}`}
                              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(mat)}
                              aria-label={`${t(lang, 'delete')} ${mat.title}`}
                              className="p-2 rounded-lg border border-red-200 dark:border-red-900 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Preview Modal */}
      {previewMaterial && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  {previewMaterial.title}
                </h3>
                <div className="text-xs text-slate-500">
                  {previewMaterial.originalFilename} ·{' '}
                  {previewMaterial.extracted?.pageOrSlideCount
                    ? `${previewMaterial.extracted.pageOrSlideCount} ${isTh ? 'หน้า/สไลด์' : 'pages/slides'}`
                    : ''}
                </div>
              </div>
              <button
                type="button"
                onClick={closePreview}
                aria-label={t(lang, 'close')}
                className="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              {previewLoading && (
                <p className="text-sm text-slate-500">{t(lang, 'loading')}</p>
              )}
              {previewBlobUrl && previewMaterial.extension === '.pdf' && (
                <iframe
                  src={previewBlobUrl}
                  title={previewMaterial.title}
                  className="w-full h-[460px] rounded-lg border border-slate-200 dark:border-slate-800"
                />
              )}
              {previewBlobUrl &&
                ['.jpg', '.jpeg', '.png'].includes(previewMaterial.extension.toLowerCase()) && (
                  <img
                    src={previewBlobUrl}
                    alt={previewMaterial.title}
                    referrerPolicy="no-referrer"
                    className="max-h-[420px] mx-auto rounded-lg border border-slate-200 dark:border-slate-800"
                  />
                )}

              {previewMaterial.extracted && (
                <div className="space-y-3">
                  <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {isTh ? 'เนื้อหาที่สกัดได้จากเอกสาร' : 'Extracted Document Content'}
                  </h4>
                  {previewMaterial.extracted.headings.length > 0 && (
                    <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                      <div className="text-xs font-medium text-slate-500 mb-1.5">
                        {isTh ? 'หัวข้อที่ตรวจพบ' : 'Detected Headings'}
                      </div>
                      <ul className="text-xs space-y-1 text-slate-700 dark:text-slate-300">
                        {previewMaterial.extracted.headings.slice(0, 12).map((h, i) => (
                          <li key={i}>· {h}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  <pre className="p-4 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs whitespace-pre-wrap font-sans max-h-64 overflow-y-auto text-slate-700 dark:text-slate-300">
                    {previewMaterial.extracted.rawText ||
                      previewMaterial.extracted.warning ||
                      (isTh ? 'ไม่มีข้อความที่สกัดได้' : 'No extracted text available')}
                  </pre>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Rename / Edit Modal */}
      {editingMaterial && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEdit}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-md w-full p-6 space-y-4"
          >
            <h3 className="font-display text-base font-semibold">
              {isTh ? 'แก้ไขข้อมูลไฟล์' : 'Edit File Metadata'}
            </h3>
            <div>
              <label htmlFor="edit-mat-title" className="block text-xs font-medium mb-1">
                {isTh ? 'ชื่อเอกสาร' : 'Document Title'}
              </label>
              <input
                id="edit-mat-title"
                type="text"
                required
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label htmlFor="edit-mat-sub" className="block text-xs font-medium mb-1">
                {isTh ? 'รายวิชา' : 'Subject'}
              </label>
              <select
                id="edit-mat-sub"
                value={editSubjectId}
                onChange={(e) => setEditSubjectId(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code} — {isTh ? s.nameTh : s.nameEn}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="edit-mat-cat" className="block text-xs font-medium mb-1">
                {isTh ? 'หมวดหมู่' : 'Category'}
              </label>
              <input
                id="edit-mat-cat"
                type="text"
                required
                value={editCategory}
                onChange={(e) => setEditCategory(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingMaterial(null)}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700"
              >
                {t(lang, 'cancel')}
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-700 text-white hover:bg-blue-800"
              >
                {t(lang, 'save')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Confirmation Dialog */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-sm w-full p-6 space-y-4">
            <h3 className="font-display text-base font-semibold text-red-600">
              {isTh ? 'ยืนยันการลบไฟล์' : 'Confirm File Deletion'}
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {isTh
                ? `คุณต้องการลบเอกสาร "${deleteTarget.title}" ออกจากเซิร์ฟเวอร์อย่างถาวรหรือไม่?`
                : `Permanently delete "${deleteTarget.title}" from server storage?`}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700"
              >
                {t(lang, 'cancel')}
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-red-600 text-white hover:bg-red-700"
              >
                {t(lang, 'delete')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
