import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { X, Plus, Check, Trash2, BookOpen, GraduationCap } from 'lucide-react';
import { getSnapshot, updatePart } from '../services/behestan/store';
import { termIdToLabel } from '../services/behestan/parsers';
import { estimateCurrentBehestanTermId } from '../services/calendarHelper';
import {
  toEnDigits,
  normalizeManualTermId,
  listChartCoursesForAutocomplete,
  saveManualCourseToSnapshot,
  deleteManualCourseFromSnapshot,
} from '../services/behestan/manualTranscripts';
import { toFaDigits } from '../utils/faDigits';

const STATUS_OPTIONS = [
  { id: 'passed', label: 'قبول', tone: 'bg-success text-white border-success' },
  { id: 'registered', label: 'در حال اخذ', tone: 'bg-primary text-primary-content border-primary' },
  { id: 'failed', label: 'مردود', tone: 'bg-danger text-white border-danger' },
  { id: 'dropped', label: 'حذف اضطراری', tone: 'bg-warn text-white border-warn' },
];

const SEM_OPTIONS = [
  { id: '1', label: 'نیمسال اول (مهر)' },
  { id: '2', label: 'نیمسال دوم (بهمن)' },
  { id: '3', label: 'تابستان' },
];

function splitTermId(termId) {
  const norm = normalizeManualTermId(termId) || estimateCurrentBehestanTermId() || '4051';
  const year = parseInt(`1${norm.slice(0, 3)}`, 10) || 1405;
  const sem = norm.slice(3, 4) || '1';
  return { year, sem: ['1', '2', '3'].includes(sem) ? sem : '1' };
}

function buildTermIdFromParts(year, sem) {
  const y = String(Math.max(1380, Math.min(1420, Number(year) || 1405)));
  return `${y.slice(1)}${['1', '2', '3'].includes(String(sem)) ? sem : '1'}`;
}

export default function ManualTranscriptModal({
  isOpen,
  mode = 'add-course', // 'add-term' | 'add-course' | 'edit-course'
  initialTermId = '',
  initialCourse = null,
  onClose,
  onSaved,
}) {
  const currentEst = estimateCurrentBehestanTermId() || '4051';
  const currentYear = splitTermId(currentEst).year;
  const yearOptions = useMemo(() => {
    const out = [];
    for (let y = currentYear + 1; y >= currentYear - 7; y -= 1) out.push(y);
    return out;
  }, [currentYear]);

  const [termYear, setTermYear] = useState(currentYear);
  const [termSem, setTermSem] = useState('1');
  const [customTermCode, setCustomTermCode] = useState('');

  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [units, setUnits] = useState('3');
  const [status, setStatus] = useState('passed');
  const [grade, setGrade] = useState('');
  const [err, setErr] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const chartCatalog = useMemo(
    () => (isOpen ? listChartCoursesForAutocomplete(getSnapshot()?.curriculumReport) : []),
    [isOpen],
  );

  useEffect(() => {
    if (!isOpen) return;
    setErr('');
    setConfirmDelete(false);
    const baseTid = normalizeManualTermId(initialTermId) || currentEst;
    const parts = splitTermId(baseTid);
    setTermYear(parts.year);
    setTermSem(parts.sem);
    setCustomTermCode(baseTid);

    if (mode === 'edit-course' && initialCourse) {
      setName(String(initialCourse.name || initialCourse.course || ''));
      setCode(toEnDigits(initialCourse.code || ''));
      setUnits(String(initialCourse.units ?? initialCourse.unit ?? 3));
      const reg = String(initialCourse.regStatus || '').toLowerCase();
      if (reg === 'dropped') setStatus('dropped');
      else if (reg === 'failed') setStatus('failed');
      else if (reg === 'passed') setStatus('passed');
      else if (initialCourse.score !== null && initialCourse.score !== undefined && !isNaN(initialCourse.score)) {
        setStatus(Number(initialCourse.score) >= 10 ? 'passed' : 'failed');
      } else if (initialCourse.grade && !isNaN(Number(toEnDigits(initialCourse.grade)))) {
        setStatus(Number(toEnDigits(initialCourse.grade)) >= 10 ? 'passed' : 'failed');
      } else {
        setStatus('registered');
      }
      const gVal =
        initialCourse.score !== null && initialCourse.score !== undefined && !isNaN(initialCourse.score)
          ? String(initialCourse.score)
          : toEnDigits(initialCourse.grade || '');
      setGrade(gVal);
    } else {
      setName('');
      setCode('');
      setUnits('3');
      setStatus(mode === 'add-term' ? 'passed' : 'passed');
      setGrade('');
    }
  }, [isOpen, mode, initialTermId, initialCourse, currentEst]);

  const activeTermId = useMemo(() => {
    if (mode !== 'add-term') return normalizeManualTermId(initialTermId) || currentEst;
    const typed = normalizeManualTermId(customTermCode);
    return typed.length === 4 ? typed : buildTermIdFromParts(termYear, termSem);
  }, [mode, initialTermId, currentEst, customTermCode, termYear, termSem]);

  const chartSuggestions = useMemo(() => {
    const q = name.trim().toLowerCase();
    if (!q || !chartCatalog.length || mode === 'edit-course') return [];
    return chartCatalog
      .filter((c) => c.name.toLowerCase().includes(q) || c.code.includes(toEnDigits(q)))
      .slice(0, 6);
  }, [name, chartCatalog, mode]);

  const needsGrade = status === 'passed' || status === 'failed';

  const handleGradeChange = (val) => {
    setGrade(val);
    const clean = toEnDigits(val).replace(/[٫,]/g, '.').replace(/[^\d.]/g, '');
    const n = parseFloat(clean);
    if (clean && Number.isFinite(n)) {
      if (n < 10 && status === 'passed') setStatus('failed');
      else if (n >= 10 && status === 'failed') setStatus('passed');
    }
    if (err) setErr('');
  };

  const handlePickSuggestion = (s) => {
    setName(s.name);
    if (s.code) setCode(s.code);
    if (s.units > 0) setUnits(String(s.units));
    if (err) setErr('');
  };

  const handleSave = (addAnother = false) => {
    if (!name.trim()) {
      setErr('نام درس را وارد کن.');
      return;
    }
    if (needsGrade && grade.trim()) {
      const clean = toEnDigits(grade).replace(/[٫,]/g, '.');
      const num = parseFloat(clean);
      if (!Number.isFinite(num) || num < 0 || num > 20) {
        setErr('نمره باید عددی بین ۰ تا ۲۰ باشد.');
        return;
      }
    }
    try {
      const snap = getSnapshot() || {};
      const patch = saveManualCourseToSnapshot(snap, {
        termId: activeTermId,
        originalId: mode === 'edit-course' ? initialCourse?.id || '' : '',
        course: {
          id: mode === 'edit-course' ? initialCourse?.id : undefined,
          name: name.trim(),
          code: code.trim(),
          units,
          status,
          grade: needsGrade ? grade.trim() : '',
        },
      });
      updatePart(patch);
      onSaved?.(activeTermId);
      if (addAnother) {
        setName('');
        setCode('');
        setUnits('3');
        setGrade('');
        setErr('');
      } else {
        onClose?.();
      }
    } catch (e) {
      setErr(String(e?.message || e || 'خطا در ذخیره نمره.'));
    }
  };

  const handleDelete = () => {
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    try {
      const snap = getSnapshot() || {};
      const patch = deleteManualCourseFromSnapshot(snap, {
        termId: activeTermId,
        courseId: initialCourse?.id,
        courseName: initialCourse?.name || initialCourse?.course,
        courseCode: initialCourse?.code,
      });
      updatePart(patch);
      onSaved?.(activeTermId);
      onClose?.();
    } catch (e) {
      setErr(String(e?.message || e || 'خطا در حذف درس.'));
    }
  };

  const termPreviewLabel = termIdToLabel(activeTermId) || `ترم ${toFaDigits(activeTermId)}`;
  const titleText =
    mode === 'add-term'
      ? 'افزودن ترم و نمره دستی'
      : mode === 'edit-course'
        ? 'ویرایش نمره و وضعیت درس'
        : `افزودن درس به ${toFaDigits(termPreviewLabel)}`;

  const content = (
    <AnimatePresence>
      {isOpen && (
        <div
          dir="rtl"
          className="fixed inset-0 z-[1300] flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm"
          onClick={(e) => {
            e.stopPropagation();
            if (e.target === e.currentTarget) onClose?.();
          }}
        >
          <motion.div
            initial={{ scale: 0.96, opacity: 0, y: 12 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.96, opacity: 0, y: 12 }}
            transition={{ duration: 0.16 }}
            style={{ backgroundColor: 'var(--theme-color-base, #161618)' }}
            className="w-full max-w-[420px] max-h-[90dvh] overflow-y-auto rounded-3xl border border-base-500/60 p-5 shadow-2xl space-y-3.5 text-right"
          >
            {/* هدر */}
            <div className="flex items-start justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-9 h-9 rounded-2xl bg-primary-soft text-primary grid place-items-center shrink-0">
                  {mode === 'add-term' ? <GraduationCap className="w-4.5 h-4.5" /> : <BookOpen className="w-4.5 h-4.5" />}
                </span>
                <div className="min-w-0">
                  <h3 className="text-[14.5px] font-black text-base-content truncate">{titleText}</h3>
                  <p className="text-[10.5px] text-neutral mt-0.5">
                    معدل، نمودار روند و چارت درسی خودکار به‌روز می‌شوند
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="w-8 h-8 rounded-full bg-base-500/20 hover:bg-base-500/35 text-neutral grid place-items-center shrink-0 cursor-pointer"
                aria-label="بستن"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* انتخاب ترم (فقط در حالت افزودن ترم جدید) */}
            {mode === 'add-term' && (
              <div className="rounded-2xl bg-base-500/15 border border-base-500/25 p-3 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-neutral">نیمسال تحصیلی</span>
                  <span className="text-[11px] font-black text-primary">
                    {toFaDigits(termPreviewLabel)} ({toFaDigits(activeTermId)})
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {yearOptions.map((y) => (
                    <button
                      key={y}
                      type="button"
                      onClick={() => {
                        setTermYear(y);
                        setCustomTermCode(buildTermIdFromParts(y, termSem));
                      }}
                      className={`px-2 py-1 rounded-lg text-[11px] font-mono font-bold border transition cursor-pointer ${
                        termYear === y
                          ? 'bg-primary text-primary-content border-primary'
                          : 'bg-base/70 border-base-500/30 text-neutral hover:text-base-content'
                      }`}
                    >
                      {toFaDigits(y)}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {SEM_OPTIONS.map((sem) => (
                    <button
                      key={sem.id}
                      type="button"
                      onClick={() => {
                        setTermSem(sem.id);
                        setCustomTermCode(buildTermIdFromParts(termYear, sem.id));
                      }}
                      className={`py-1.5 px-1.5 rounded-xl text-[10.5px] font-bold border transition cursor-pointer ${
                        termSem === sem.id
                          ? 'bg-primary-soft text-primary border-primary/40'
                          : 'bg-base/70 border-base-500/30 text-neutral'
                      }`}
                    >
                      {sem.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* نام درس + پیشنهاد خودکار از چارت واردشده */}
            <div className="space-y-1 relative">
              <label className="text-[11px] font-bold text-neutral px-1">
                نام درس * {chartCatalog.length > 0 && mode !== 'edit-course' ? '(پیشنهاد از چارت درسی)' : ''}
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (err) setErr('');
                }}
                placeholder="مثلاً: ریاضی عمومی ۱"
                className="w-full rounded-xl bg-base-500/15 border border-base-500/35 px-3 py-2 text-[13px] text-base-content outline-none focus:border-primary"
              />
              {chartSuggestions.length > 0 && (
                <div className="rounded-xl bg-base border border-primary/30 shadow-lg divide-y divide-base-500/20 max-h-36 overflow-y-auto">
                  {chartSuggestions.map((s) => (
                    <button
                      key={`${s.code}_${s.name}`}
                      type="button"
                      onClick={() => handlePickSuggestion(s)}
                      className="w-full px-3 py-2 text-right hover:bg-primary-soft/50 transition flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <span className="text-[12px] font-bold text-base-content truncate">{s.name}</span>
                      <span className="text-[10px] text-neutral font-mono shrink-0">
                        {toFaDigits(s.units)} واحد{s.code ? ` · ${toFaDigits(s.code)}` : ''}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* وضعیت درس */}
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-neutral px-1">وضعیت درس</label>
              <div className="grid grid-cols-4 gap-1.5">
                {STATUS_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setStatus(opt.id)}
                    className={`py-2 px-1 rounded-xl text-[10.5px] font-bold border transition cursor-pointer ${
                      status === opt.id
                        ? opt.tone
                        : 'bg-base-500/15 border-base-500/30 text-neutral hover:text-base-content'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* واحد، نمره، کد درس */}
            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-neutral px-1">واحد</label>
                <input
                  type="text"
                  dir="ltr"
                  inputMode="decimal"
                  value={units}
                  onChange={(e) => setUnits(e.target.value)}
                  placeholder="۳"
                  className="w-full rounded-xl bg-base-500/15 border border-base-500/35 px-2.5 py-2 text-[13px] text-base-content outline-none focus:border-primary text-center font-mono"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-neutral px-1">
                  نمره {needsGrade ? '(اختیاری)' : ''}
                </label>
                <input
                  type="text"
                  dir="ltr"
                  inputMode="decimal"
                  disabled={!needsGrade}
                  value={needsGrade ? grade : ''}
                  onChange={(e) => handleGradeChange(e.target.value)}
                  placeholder={needsGrade ? 'مثلاً: ۱۷.۵' : '—'}
                  className="w-full rounded-xl bg-base-500/15 border border-base-500/35 px-2.5 py-2 text-[13px] text-base-content outline-none focus:border-primary text-center font-mono disabled:opacity-40"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-neutral px-1">کد درس</label>
                <input
                  type="text"
                  dir="ltr"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="اختیاری"
                  className="w-full rounded-xl bg-base-500/15 border border-base-500/35 px-2.5 py-2 text-[12px] text-base-content outline-none focus:border-primary text-center font-mono"
                />
              </div>
            </div>

            {err && (
              <p className="text-[11.5px] text-danger bg-danger-soft border border-danger-soft rounded-xl px-3 py-2">
                {err}
              </p>
            )}

            {/* دکمه‌ها */}
            <div className="flex items-center gap-2 pt-1">
              {mode === 'edit-course' && (
                <button
                  type="button"
                  onClick={handleDelete}
                  className={`px-3 py-2.5 rounded-xl text-[11.5px] font-bold flex items-center gap-1 transition cursor-pointer shrink-0 ${
                    confirmDelete
                      ? 'bg-danger text-white shadow-sm'
                      : 'bg-danger-soft text-danger border border-danger/25'
                  }`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {confirmDelete ? 'تأیید حذف' : 'حذف'}
                </button>
              )}

              {mode !== 'edit-course' && (
                <button
                  type="button"
                  onClick={() => handleSave(true)}
                  className="px-3 py-2.5 rounded-xl bg-base-500/20 hover:bg-base-500/35 text-base-content text-[11.5px] font-bold flex items-center gap-1 transition cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  ثبت و بعدی
                </button>
              )}

              <button
                type="button"
                onClick={() => handleSave(false)}
                className="btn btn-primary flex-1 !py-2.5 text-[12.5px] font-bold flex items-center justify-center gap-1.5"
              >
                <Check className="w-4 h-4" />
                {mode === 'edit-course' ? 'ذخیره تغییرات' : 'ثبت نمره'}
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );

  if (typeof document === 'undefined') return null;
  return createPortal(content, document.body);
}
