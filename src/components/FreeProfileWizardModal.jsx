import { useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  X,
  User,
  GraduationCap,
  CalendarPlus,
  Network,
  ChevronLeft,
  ChevronRight,
  Plus,
  Trash2,
  Upload,
  CheckCircle2,
  Sparkles,
  Camera,
  CalendarDays,
} from 'lucide-react';
import { saveManualSession } from '../services/behestan/session';
import { getSnapshot, updatePart } from '../services/behestan/store';
import { estimateCurrentBehestanTermId } from '../services/calendarHelper';
import { importAnonymousCurriculumTemplate } from '../services/dataTransfer';
import { toFaDigits } from '../utils/faDigits';
import SarvDatePickerModal from './SarvDatePickerModal';

const WEEK_DAYS = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه'];
const DEGREES = ['کارشناسی', 'کارشناسی ارشد', 'دکتری', 'کاردانی'];
const QUICK_UNIS = [
  'دانشگاه صنعتی شریف',
  'دانشگاه فردوسی مشهد',
  'دانشگاه تبریز',
  'دانشگاه شیراز',
  'دانشگاه آزاد اسلامی',
  'دانشگاه پیام نور',
];

const STEP_META = [
  { key: 'profile', label: 'مشخصات و دانشگاه', icon: User },
  { key: 'stats', label: 'وضعیت تحصیلی', icon: GraduationCap },
  { key: 'courses', label: 'دروس این ترم', icon: CalendarPlus },
  { key: 'chart', label: 'چارت درسی', icon: Network },
];

function toEnDigits(s) {
  return String(s || '')
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
}

function normalizeBirthDate(raw) {
  const clean = toEnDigits(raw).trim().replace(/[.-]/g, '/');
  if (!clean) return '';
  const m = clean.match(/^(\d{2,4})\/(\d{1,2})\/(\d{1,2})$/);
  if (!m) return clean;
  const yy = m[1].length === 2 ? `13${m[1]}` : m[1];
  return `${yy}/${m[2].padStart(2, '0')}/${m[3].padStart(2, '0')}`;
}

function extractFirstName(fullName) {
  const parts = String(fullName || '').trim().split(/\s+/).filter(Boolean);
  return parts[0] || '';
}

function resizePhotoToDataUrl(file, maxSize = 256) {
  return new Promise((resolve, reject) => {
    if (!file || !String(file.type || '').startsWith('image/')) {
      reject(new Error('لطفاً یک فایل تصویر معتبر انتخاب کن.'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('خطا در خواندن تصویر.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('قالب تصویر پشتیبانی نمی‌شود.'));
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          const side = Math.min(img.width, img.height);
          const sx = Math.max(0, (img.width - side) / 2);
          const sy = Math.max(0, (img.height - side) / 2);
          const target = Math.min(maxSize, Math.max(64, side));
          canvas.width = target;
          canvas.height = target;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, sx, sy, side, side, 0, 0, target, target);
          resolve(canvas.toDataURL('image/jpeg', 0.82));
        } catch {
          reject(new Error('خطا در پردازش تصویر.'));
        }
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

function buildInitialDraft(mode) {
  const defaultTerm = estimateCurrentBehestanTermId() || '4051';
  if (mode !== 'edit') {
    return {
      fullName: '',
      universityName: '',
      faculty: '',
      major: '',
      degree: 'کارشناسی',
      studentId: '',
      birthDate: '',
      photo: '',
      currentTerm: defaultTerm,
      gpa: '',
      passedUnits: '',
      totalUnits: '',
      courses: [],
    };
  }
  const snap = getSnapshot() || {};
  const p = snap.profile || {};
  const st = snap.curriculumStats || {};
  const term = p.currentTerm || defaultTerm;
  const sched = Array.isArray(snap.schedule?.[term]) ? snap.schedule[term] : [];
  const courses = sched.map((c, idx) => {
    const firstSlot = Array.isArray(c.daySlots) && c.daySlots[0] ? c.daySlots[0] : {};
    const timeStr = String(c.time || firstSlot.time || '08:00-10:00');
    const [stTime, enTime] = timeStr.split('-').map((x) => (x || '').trim());
    return {
      id: c.id || `manual_${idx}_${Date.now()}`,
      name: c.name || '',
      code: c.code || '',
      units: c.units || 3,
      professor: c.professor && c.professor !== 'ـ' ? c.professor : '',
      days: Array.isArray(c.days) && c.days.length
        ? c.days
        : firstSlot.day
          ? [firstSlot.day]
          : ['شنبه'],
      startTime: firstSlot.startTime || stTime || '08:00',
      endTime: firstSlot.endTime || enTime || '10:00',
      hall: c.hall || firstSlot.room || '',
      examDate: c.examDate || '',
      examTime: c.examTime || '',
    };
  });
  return {
    fullName: p.fullName || '',
    universityName: p.universityName || '',
    faculty: p.faculty || '',
    major: p.major || '',
    degree: p.degree || 'کارشناسی',
    studentId: p.studentId || '',
    birthDate: p.birthDate || '',
    photo: p.photo || '',
    currentTerm: term,
    gpa: p.gpa != null && p.gpa !== '' ? String(p.gpa) : '',
    passedUnits: p.passedUnits != null && p.passedUnits !== '' ? String(p.passedUnits) : (st.passedUnits ? String(st.passedUnits) : ''),
    totalUnits: p.totalUnits != null && p.totalUnits !== '' ? String(p.totalUnits) : (st.totalUnits ? String(st.totalUnits) : ''),
    courses,
  };
}

export default function FreeProfileWizardModal({ mode = 'create', onClose, onComplete }) {
  const initial = useMemo(() => buildInitialDraft(mode), [mode]);
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState(initial);
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);
  const [birthPickerOpen, setBirthPickerOpen] = useState(false);

  // فرم افزودن درس در گام ۳
  const [cName, setCName] = useState('');
  const [cCode, setCCode] = useState('');
  const [cUnits, setCUnits] = useState('3');
  const [cProf, setCProf] = useState('');
  const [cDays, setCDays] = useState(['شنبه']);
  const [cStart, setCStart] = useState('08:00');
  const [cEnd, setCEnd] = useState('10:00');
  const [cHall, setCHall] = useState('');
  const [cExamDate, setCExamDate] = useState('');
  const [cExamTime, setCExamTime] = useState('09:00');

  // چارت بی‌نام اختیاری در گام ۴
  const fileInputRef = useRef(null);
  const photoInputRef = useRef(null);
  const [chartTemplate, setChartTemplate] = useState(null);
  const [chartStatus, setChartStatus] = useState('');

  const handlePhotoFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await resizePhotoToDataUrl(file);
      updateField('photo', dataUrl);
    } catch (ex) {
      setErr(String(ex?.message || ex || 'خطا در انتخاب عکس.'));
    } finally {
      e.target.value = '';
    }
  };

  const updateField = (key, val) => {
    setDraft((prev) => ({ ...prev, [key]: val }));
    if (err) setErr('');
  };

  const toggleDay = (d) => {
    setCDays((prev) => (prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d]));
  };

  const addCourse = () => {
    const name = cName.trim();
    if (!name) {
      setErr('نام درس را وارد کن.');
      return;
    }
    const item = {
      id: `manual_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name,
      code: toEnDigits(cCode).trim(),
      units: Math.max(0, Number(toEnDigits(cUnits)) || 0),
      professor: cProf.trim(),
      days: cDays.length ? [...cDays] : ['شنبه'],
      startTime: toEnDigits(cStart).trim() || '08:00',
      endTime: toEnDigits(cEnd).trim() || '10:00',
      hall: cHall.trim(),
      examDate: toEnDigits(cExamDate).trim().replace(/[.-]/g, '/'),
      examTime: toEnDigits(cExamTime).trim(),
    };
    setDraft((prev) => ({ ...prev, courses: [...prev.courses, item] }));
    setCName('');
    setCCode('');
    setCUnits('3');
    setCProf('');
    setCHall('');
    setCExamDate('');
    setCExamTime('09:00');
    setErr('');
  };

  const removeCourse = (id) => {
    setDraft((prev) => ({ ...prev, courses: prev.courses.filter((c) => c.id !== id) }));
  };

  const handleChartFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const txt = await file.text();
      const parsed = JSON.parse(txt);
      if (parsed?.type !== 'sarvestan_curriculum_template' || !parsed?.blueprint284?.categories?.length) {
        setChartStatus('فایل انتخاب‌شده قالب بی‌نام معتبر چارت سروستان نیست.');
        setChartTemplate(null);
        return;
      }
      const catCount = parsed.blueprint284.categories.length;
      const courseCount = parsed.blueprint284.categories.reduce(
        (sum, c) => sum + (Array.isArray(c.courses) ? c.courses.length : 0),
        0,
      );
      setChartTemplate(parsed);
      setChartStatus(`قالب چارت آماده است (${catCount} سرفصل، ${courseCount} درس).`);
    } catch {
      setChartStatus('خطا در خواندن فایل JSON چارت.');
      setChartTemplate(null);
    } finally {
      e.target.value = '';
    }
  };

  const handleNext = () => {
    if (step === 0) {
      if (!draft.universityName.trim()) {
        setErr('لطفاً نام دانشگاه را وارد کن (یا یکی از پیشنهادها را بزن).');
        return;
      }
      if (!draft.fullName.trim()) {
        setErr('لطفاً نام خودت را وارد کن.');
        return;
      }
    }
    setErr('');
    setStep((s) => Math.min(STEP_META.length - 1, s + 1));
  };

  const handleFinish = async () => {
    if (!draft.universityName.trim() || !draft.fullName.trim()) {
      setStep(0);
      setErr('نام و نام دانشگاه الزامی است.');
      return;
    }
    setSaving(true);
    setErr('');
    try {
      const snap = getSnapshot() || {};
      const prevProf = snap.profile || {};
      const termId = toEnDigits(draft.currentTerm).trim() || estimateCurrentBehestanTermId() || '4051';
      const uniName = draft.universityName.trim();
      const fullName = draft.fullName.trim();
      const birthDate = normalizeBirthDate(draft.birthDate);
      const gpaNum = toEnDigits(draft.gpa).trim();
      const passedNum = Number(toEnDigits(draft.passedUnits));
      const totalNum = Number(toEnDigits(draft.totalUnits));
      const studentId = toEnDigits(draft.studentId).trim();

      const nextProfile = {
        ...prevProf,
        fullName,
        firstName: extractFirstName(fullName),
        university: 'custom',
        universityName: uniName,
        faculty: draft.faculty.trim() || uniName,
        major: draft.major.trim(),
        degree: draft.degree || 'کارشناسی',
        studentId: studentId || '',
        birthDate: birthDate || '',
        photo: draft.photo || '',
        currentTerm: termId,
        gpa: gpaNum || '',
        manualBaseGpa: gpaNum || '',
        passedUnits: !Number.isNaN(passedNum) && passedNum > 0 ? passedNum : undefined,
        manualBasePassedUnits: !Number.isNaN(passedNum) && passedNum > 0 ? passedNum : 0,
        totalUnits: !Number.isNaN(totalNum) && totalNum > 0 ? totalNum : undefined,
        isManualGpaComputed: false,
        isManualPassedComputed: false,
        isManualProfile: true,
        isLoggedIn: true,
      };

      const nextStats = {
        ...(snap.curriculumStats || {}),
        ...(nextProfile.passedUnits ? { passedUnits: nextProfile.passedUnits } : {}),
        ...(nextProfile.totalUnits ? { totalUnits: nextProfile.totalUnits } : {}),
        ...(gpaNum ? { gpa: Number(gpaNum) || gpaNum } : {}),
      };

      const scheduleCourses = draft.courses.map((c, idx) => {
        const timeRange = `${c.startTime || '08:00'}-${c.endTime || '10:00'}`;
        const days = Array.isArray(c.days) && c.days.length ? c.days : ['شنبه'];
        return {
          id: c.id || `manual_${termId}_${idx}`,
          code: c.code || '',
          name: c.name,
          group: '01',
          units: Number(c.units) || 0,
          professor: c.professor || 'ـ',
          days,
          time: timeRange,
          hall: c.hall || '',
          examDate: c.examDate || '',
          examTime: c.examTime || '',
          daySlots: days.map((day) => ({
            day,
            time: timeRange,
            startTime: c.startTime || '08:00',
            endTime: c.endTime || '10:00',
            room: c.hall || '',
            hall: c.hall || '',
          })),
          isLive: true,
          isManualEntry: true,
        };
      });

      const termExams = scheduleCourses
        .filter((c) => Boolean(c.examDate))
        .map((c) => ({
          id: `exam_${c.id}`,
          code: c.code || '',
          name: c.name,
          course: c.name,
          examDate: c.examDate,
          examTime: c.examTime || '09:00',
          hall: c.hall || '',
          category: 'final',
          termId,
          isManualEntry: true,
        }));

      const prevSched = snap.schedule && typeof snap.schedule === 'object' ? snap.schedule : {};
      const prevExams = snap.exams && typeof snap.exams === 'object' ? snap.exams : {};
      const prevCourses = Array.isArray(snap.courses) ? snap.courses : [];
      const nonManualSameTerm = prevCourses.filter(
        (c) => c?.isManualGrade || !(c?.isManualEntry && String(c?.termId || '') === termId),
      );
      const gradedIds = new Set(nonManualSameTerm.map((c) => String(c?.id || '')).filter(Boolean));
      const manualTermCourses = scheduleCourses
        .filter((c) => !gradedIds.has(String(c?.id || '')))
        .map((c) => ({
          ...c,
          termId,
          regStatus: 'enrolled',
        }));

      if (mode === 'create') {
        saveManualSession(
          {
            authMode: 'manual',
            isLoggedIn: true,
            university: 'custom',
            universityName: uniName,
            studentId: studentId || '',
          },
          { replace: true },
        );
      } else {
        saveManualSession({
          university: 'custom',
          universityName: uniName,
          studentId: studentId || '',
        });
      }

      updatePart({
        profile: nextProfile,
        curriculumStats: Object.keys(nextStats).length ? nextStats : undefined,
        schedule: { ...prevSched, [termId]: scheduleCourses },
        exams: { ...prevExams, [termId]: termExams },
        courses: [...nonManualSameTerm, ...manualTermCourses],
      });

      if (chartTemplate) {
        await importAnonymousCurriculumTemplate(chartTemplate, { preserveManualOverrides: true });
      }

      try {
        sessionStorage.removeItem('sarvestan_manual_logout');
        window.dispatchEvent(new CustomEvent('sarvBirthdayUpdated'));
      } catch {}

      try {
        const alarms = await import('../services/classAlarms');
        alarms.scheduleSpecialDayReminders?.();
        alarms.rearmIfEnabled?.(true);
      } catch {}

      if (typeof onComplete === 'function') {
        onComplete(nextProfile);
      } else if (typeof onClose === 'function') {
        onClose();
      }
    } catch (e) {
      setErr(String(e?.message || e || 'خطا در ذخیره پروفایل آزاد.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[1400] flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm"
      dir="rtl"
      onClick={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget && !saving) onClose?.();
      }}
    >
      <motion.div
        initial={{ scale: 0.96, opacity: 0, y: 12 }}
        animate={{ scale: 1, opacity: 1, y: 0 }}
        exit={{ scale: 0.96, opacity: 0, y: 12 }}
        style={{ backgroundColor: 'var(--theme-color-base, #161618)' }}
        className="w-full max-w-[440px] max-h-[92dvh] overflow-y-auto rounded-3xl border border-base-500/60 p-5 shadow-2xl space-y-4 text-right"
      >
        {/* هدر */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-10 h-10 rounded-2xl bg-primary-soft text-primary grid place-items-center shrink-0">
              <Sparkles className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <h3 className="text-[15px] font-black text-base-content">
                {mode === 'edit' ? 'ویرایش پروفایل آزاد' : 'راه‌اندازی پروفایل آزاد (آفلاین)'}
              </h3>
              <p className="text-[11px] text-neutral mt-0.5">
                بدون نیاز به رمز · هر مرحله قابل رد کردن و ویرایش بعدی است
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="w-8 h-8 rounded-full bg-base-500/20 hover:bg-base-500/35 text-neutral grid place-items-center cursor-pointer shrink-0"
            aria-label="بستن"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* نوار پیشرفت ۴ مرحله‌ای */}
        <div className="grid grid-cols-4 gap-1.5">
          {STEP_META.map((meta, idx) => {
            const Icon = meta.icon;
            const active = idx === step;
            const passed = idx < step;
            return (
              <button
                key={meta.key}
                type="button"
                onClick={() => {
                  if (idx === 0 || (draft.fullName.trim() && draft.universityName.trim())) {
                    setErr('');
                    setStep(idx);
                  }
                }}
                className={`rounded-xl px-1.5 py-2 border text-center transition cursor-pointer ${
                  active
                    ? 'bg-primary-soft border-primary/40 text-primary'
                    : passed
                      ? 'bg-success-soft/60 border-success-soft text-success'
                      : 'bg-base-500/15 border-base-500/25 text-neutral'
                }`}
              >
                <Icon className="w-3.5 h-3.5 mx-auto mb-1" />
                <span className="block text-[9.5px] font-bold leading-tight truncate">{meta.label}</span>
              </button>
            );
          })}
        </div>

        {/* بدنه مرحله */}
        <AnimatePresence mode="wait">
          <motion.div
            key={step}
            initial={{ opacity: 0, x: -10 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 10 }}
            transition={{ duration: 0.16 }}
            className="space-y-3"
          >
            {step === 0 && (
              <>
                <div className="flex items-center gap-3 rounded-2xl bg-base-500/15 border border-base-500/25 p-3">
                  <div className="w-16 h-16 rounded-2xl overflow-hidden bg-primary-soft border border-primary/25 grid place-items-center shrink-0">
                    {draft.photo ? (
                      <img src={draft.photo} alt="عکس پروفایل" className="w-full h-full object-cover" />
                    ) : (
                      <User className="w-7 h-7 text-primary" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0 space-y-1.5">
                    <p className="text-[12px] font-bold text-base-content">عکس پروفایل (اختیاری)</p>
                    <p className="text-[10px] text-neutral leading-snug">
                      فقط در حالت پروفایل آزاد قابل تغییر است و محلی ذخیره می‌شود.
                    </p>
                    <div className="flex items-center gap-1.5">
                      <input
                        ref={photoInputRef}
                        type="file"
                        accept="image/*"
                        onChange={handlePhotoFile}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={() => photoInputRef.current?.click()}
                        className="px-2.5 py-1.5 rounded-xl bg-primary-soft text-primary border border-primary/30 text-[10.5px] font-bold inline-flex items-center gap-1 cursor-pointer hover:bg-primary/20 transition"
                      >
                        <Camera className="w-3 h-3" />
                        {draft.photo ? 'تغییر عکس' : 'انتخاب عکس'}
                      </button>
                      {draft.photo && (
                        <button
                          type="button"
                          onClick={() => updateField('photo', '')}
                          className="px-2.5 py-1.5 rounded-xl bg-danger-soft text-danger border border-danger-soft text-[10.5px] font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                          حذف
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-[11.5px] font-bold text-neutral px-1">نام و نام خانوادگی *</label>
                  <input
                    type="text"
                    value={draft.fullName}
                    onChange={(e) => updateField('fullName', e.target.value)}
                    placeholder="مثلاً: سارا محمدی"
                    className="w-full rounded-xl bg-base-500/15 border border-base-500/35 px-3 py-2.5 text-[13px] text-base-content outline-none focus:border-primary"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11.5px] font-bold text-neutral px-1">نام دانشگاه *</label>
                  <input
                    type="text"
                    value={draft.universityName}
                    onChange={(e) => updateField('universityName', e.target.value)}
                    placeholder="نام دانشگاه یا مؤسسه آموزشی"
                    className="w-full rounded-xl bg-base-500/15 border border-base-500/35 px-3 py-2.5 text-[13px] text-base-content outline-none focus:border-primary"
                  />
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {QUICK_UNIS.map((u) => (
                      <button
                        key={u}
                        type="button"
                        onClick={() => updateField('universityName', u)}
                        className="text-[10px] font-bold px-2 py-1 rounded-lg bg-base-500/20 hover:bg-primary-soft hover:text-primary text-neutral transition cursor-pointer"
                      >
                        {u}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-neutral px-1">رشته تحصیلی</label>
                    <input
                      type="text"
                      value={draft.major}
                      onChange={(e) => updateField('major', e.target.value)}
                      placeholder="مثلاً: مهندسی کامپیوتر"
                      className="w-full rounded-xl bg-base-500/15 border border-base-500/35 px-3 py-2 text-[12.5px] text-base-content outline-none focus:border-primary"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-neutral px-1">دانشکده (اختیاری)</label>
                    <input
                      type="text"
                      value={draft.faculty}
                      onChange={(e) => updateField('faculty', e.target.value)}
                      placeholder="نام دانشکده"
                      className="w-full rounded-xl bg-base-500/15 border border-base-500/35 px-3 py-2 text-[12.5px] text-base-content outline-none focus:border-primary"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-neutral px-1">مقطع</label>
                  <div className="grid grid-cols-4 gap-1.5">
                    {DEGREES.map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => updateField('degree', d)}
                        className={`py-2 px-1 rounded-xl text-[10.5px] font-bold border transition cursor-pointer ${
                          draft.degree === d
                            ? 'bg-primary text-primary-content border-primary'
                            : 'bg-base-500/15 border-base-500/30 text-neutral hover:text-base-content'
                        }`}
                      >
                        {d}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-neutral px-1">شماره دانشجویی (اختیاری)</label>
                    <input
                      type="text"
                      dir="ltr"
                      value={draft.studentId}
                      onChange={(e) => updateField('studentId', e.target.value)}
                      placeholder="اختیاری"
                      className="w-full rounded-xl bg-base-500/15 border border-base-500/35 px-3 py-2 text-[12.5px] text-base-content outline-none focus:border-primary font-mono"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-neutral px-1">تاریخ تولد (اختیاری)</label>
                    <button
                      type="button"
                      onClick={() => setBirthPickerOpen(true)}
                      className="w-full rounded-xl bg-base-500/15 hover:border-primary/50 border border-base-500/35 px-3 py-2 text-[12.5px] text-base-content outline-none flex items-center justify-between gap-2 transition cursor-pointer"
                    >
                      <span className={`font-mono truncate ${draft.birthDate ? 'text-base-content font-bold' : 'text-neutral/70'}`}>
                        {draft.birthDate ? toFaDigits(draft.birthDate) : '۱۳۸۳/۰۲/۱۵'}
                      </span>
                      <CalendarDays className="w-4 h-4 text-primary shrink-0" />
                    </button>
                  </div>
                </div>
              </>
            )}

            {step === 1 && (
              <>
                <p className="text-[11.5px] text-neutral leading-relaxed bg-base-500/15 border border-base-500/25 rounded-2xl p-3">
                  این اطلاعات برای نمایش نوار پیشرفت تحصیلی، کارت معدل و استوری‌ها استفاده می‌شود. همه اختیاری هستند.
                </p>
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-neutral px-1">کد ترم جاری</label>
                    <input
                      type="text"
                      dir="ltr"
                      value={draft.currentTerm}
                      onChange={(e) => updateField('currentTerm', e.target.value)}
                      placeholder="۴۰۵۱"
                      className="w-full rounded-xl bg-base-500/15 border border-base-500/35 px-3 py-2 text-[13px] text-base-content outline-none focus:border-primary font-mono"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-neutral px-1">معدل کل (۰ تا ۲۰)</label>
                    <input
                      type="text"
                      dir="ltr"
                      value={draft.gpa}
                      onChange={(e) => updateField('gpa', e.target.value)}
                      placeholder="مثلاً: ۱۷.۲۵"
                      className="w-full rounded-xl bg-base-500/15 border border-base-500/35 px-3 py-2 text-[13px] text-base-content outline-none focus:border-primary font-mono"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-neutral px-1">واحدهای گذرانده</label>
                    <input
                      type="text"
                      dir="ltr"
                      value={draft.passedUnits}
                      onChange={(e) => updateField('passedUnits', e.target.value)}
                      placeholder="مثلاً: ۶۴"
                      className="w-full rounded-xl bg-base-500/15 border border-base-500/35 px-3 py-2 text-[13px] text-base-content outline-none focus:border-primary font-mono"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-neutral px-1">کل واحدهای دوره</label>
                    <input
                      type="text"
                      dir="ltr"
                      value={draft.totalUnits}
                      onChange={(e) => updateField('totalUnits', e.target.value)}
                      placeholder="مثلاً: ۱۴۰"
                      className="w-full rounded-xl bg-base-500/15 border border-base-500/35 px-3 py-2 text-[13px] text-base-content outline-none focus:border-primary font-mono"
                    />
                  </div>
                </div>
              </>
            )}

            {step === 2 && (
              <div className="space-y-3">
                <div className="rounded-2xl bg-base-500/15 border border-base-500/25 p-3 space-y-2.5">
                  <div className="grid grid-cols-3 gap-2">
                    <input
                      type="text"
                      value={cName}
                      onChange={(e) => setCName(e.target.value)}
                      placeholder="نام درس *"
                      className="col-span-2 rounded-xl bg-base/70 border border-base-500/35 px-2.5 py-2 text-[12px] text-base-content outline-none focus:border-primary"
                    />
                    <input
                      type="text"
                      dir="ltr"
                      value={cUnits}
                      onChange={(e) => setCUnits(e.target.value)}
                      placeholder="واحد"
                      className="rounded-xl bg-base/70 border border-base-500/35 px-2.5 py-2 text-[12px] text-base-content outline-none focus:border-primary text-center font-mono"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={cProf}
                      onChange={(e) => setCProf(e.target.value)}
                      placeholder="نام استاد (اختیاری)"
                      className="rounded-xl bg-base/70 border border-base-500/35 px-2.5 py-2 text-[12px] text-base-content outline-none focus:border-primary"
                    />
                    <input
                      type="text"
                      value={cHall}
                      onChange={(e) => setCHall(e.target.value)}
                      placeholder="کلاس / سالن (اختیاری)"
                      className="rounded-xl bg-base/70 border border-base-500/35 px-2.5 py-2 text-[12px] text-base-content outline-none focus:border-primary"
                    />
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {WEEK_DAYS.map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => toggleDay(d)}
                        className={`px-2 py-1 rounded-lg text-[10.5px] font-bold border transition cursor-pointer ${
                          cDays.includes(d)
                            ? 'bg-primary text-primary-content border-primary'
                            : 'bg-base/60 border-base-500/30 text-neutral'
                        }`}
                      >
                        {d}
                      </button>
                    ))}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      dir="ltr"
                      value={cStart}
                      onChange={(e) => setCStart(e.target.value)}
                      placeholder="شروع ۰۸:۰۰"
                      className="rounded-xl bg-base/70 border border-base-500/35 px-2.5 py-1.5 text-[12px] text-base-content outline-none focus:border-primary font-mono text-center"
                    />
                    <input
                      type="text"
                      dir="ltr"
                      value={cEnd}
                      onChange={(e) => setCEnd(e.target.value)}
                      placeholder="پایان ۱۰:۰۰"
                      className="rounded-xl bg-base/70 border border-base-500/35 px-2.5 py-1.5 text-[12px] text-base-content outline-none focus:border-primary font-mono text-center"
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <input
                      type="text"
                      dir="ltr"
                      value={cExamDate}
                      onChange={(e) => setCExamDate(e.target.value)}
                      placeholder="تاریخ امتحان ۱۴۰۵/۱۰/۲۰"
                      className="col-span-2 rounded-xl bg-base/70 border border-base-500/35 px-2.5 py-1.5 text-[11.5px] text-base-content outline-none focus:border-primary font-mono"
                    />
                    <input
                      type="text"
                      dir="ltr"
                      value={cExamTime}
                      onChange={(e) => setCExamTime(e.target.value)}
                      placeholder="ساعت ۰۹:۰۰"
                      className="rounded-xl bg-base/70 border border-base-500/35 px-2.5 py-1.5 text-[11.5px] text-base-content outline-none focus:border-primary font-mono text-center"
                    />
                  </div>
                  <input
                    type="text"
                    dir="ltr"
                    value={cCode}
                    onChange={(e) => setCCode(e.target.value)}
                    placeholder="کد درس (اختیاری)"
                    className="w-full rounded-xl bg-base/70 border border-base-500/35 px-2.5 py-1.5 text-[11.5px] text-base-content outline-none focus:border-primary font-mono"
                  />
                  <button
                    type="button"
                    onClick={addCourse}
                    className="w-full py-2 rounded-xl bg-primary-soft text-primary border border-primary/30 text-[12px] font-bold flex items-center justify-center gap-1.5 hover:bg-primary/20 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    افزودن درس به برنامه
                  </button>
                </div>

                {draft.courses.length > 0 && (
                  <div className="space-y-1.5 max-h-[160px] overflow-y-auto pl-1">
                    {draft.courses.map((c) => (
                      <div
                        key={c.id}
                        className="flex items-center justify-between gap-2 rounded-xl bg-base-500/15 border border-base-500/25 px-3 py-2"
                      >
                        <div className="min-w-0">
                          <p className="text-[12px] font-bold text-base-content truncate">
                            {c.name} <span className="text-[10.5px] text-neutral font-normal">({c.units} واحد)</span>
                          </p>
                          <p className="text-[10px] text-neutral truncate">
                            {c.days.join('، ')} · {c.startTime}-{c.endTime}
                            {c.examDate ? ` · امتحان ${c.examDate}` : ''}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeCourse(c.id)}
                          className="w-7 h-7 rounded-lg bg-danger-soft text-danger grid place-items-center shrink-0 cursor-pointer"
                          aria-label="حذف درس"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {step === 3 && (
              <div className="space-y-3">
                <p className="text-[11.5px] text-neutral leading-relaxed bg-base-500/15 border border-base-500/25 rounded-2xl p-3">
                  اگر یکی از هم‌رشته‌ای‌هات «قالب بی‌نام چارت» رو از سروستان خروجی گرفته، می‌تونی همین‌جا واردش کنی. اگر نداری، بدون چارت وارد شو و بعداً بساز یا وارد کن.
                </p>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/json,.json"
                  onChange={handleChartFile}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full py-3.5 px-4 rounded-2xl border-2 border-dashed border-primary/40 bg-primary-soft/40 hover:bg-primary-soft/70 text-primary text-[12.5px] font-bold flex items-center justify-center gap-2 transition cursor-pointer"
                >
                  <Upload className="w-4 h-4" />
                  انتخاب فایل JSON قالب بی‌نام چارت
                </button>
                {chartStatus && (
                  <p
                    className={`text-[11.5px] rounded-xl px-3 py-2 border flex items-center gap-1.5 ${
                      chartTemplate
                        ? 'bg-success-soft text-success border-success-soft'
                        : 'bg-danger-soft text-danger border-danger-soft'
                    }`}
                  >
                    {chartTemplate && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
                    <span>{chartStatus}</span>
                  </p>
                )}
                <div className="rounded-2xl bg-base-500/10 border border-base-500/20 p-3 text-[11px] text-neutral leading-relaxed">
                  هر زمان خواستی می‌تونی از بخش <strong>خدمات و تنظیمات</strong> پروفایل آزاد رو ویرایش کنی یا به سامانه دانشگاه وصل شی؛ اون‌موقع خودِ اپ می‌پرسه اطلاعات قبلی جایگزین شن یا فقط بخش‌های خالی پر شن!
                </div>
              </div>
            )}
          </motion.div>
        </AnimatePresence>

        {err && (
          <p className="text-[11.5px] text-danger bg-danger-soft border border-danger-soft rounded-xl px-3 py-2">
            {err}
          </p>
        )}

        {/* دکمه‌های ناوبری پایین */}
        <div className="flex items-center gap-2 pt-1">
          {step > 0 ? (
            <button
              type="button"
              onClick={() => {
                setErr('');
                setStep((s) => Math.max(0, s - 1));
              }}
              disabled={saving}
              className="btn bg-base-500/20 text-base-content px-3 py-2.5 text-[12.5px] font-bold rounded-xl flex items-center gap-1 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
              قبلی
            </button>
          ) : (
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="btn bg-base-500/20 text-neutral px-3 py-2.5 text-[12.5px] font-bold rounded-xl cursor-pointer"
            >
              انصراف
            </button>
          )}

          {step < STEP_META.length - 1 ? (
            <>
              {step > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setErr('');
                    setStep((s) => Math.min(STEP_META.length - 1, s + 1));
                  }}
                  disabled={saving}
                  className="text-[11.5px] font-bold text-neutral hover:text-base-content px-2.5 py-2 cursor-pointer"
                >
                  رد کردن
                </button>
              )}
              <button
                type="button"
                onClick={handleNext}
                className="btn btn-primary flex-1 !py-2.5 text-[13px] font-bold flex items-center justify-center gap-1"
              >
                مرحله بعدی
                <ChevronLeft className="w-4 h-4" />
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={handleFinish}
              disabled={saving}
              className="btn btn-primary flex-1 !py-2.5 text-[13px] font-bold flex items-center justify-center gap-1.5"
            >
              <CheckCircle2 className="w-4 h-4" />
              {saving ? 'در حال ذخیره…' : mode === 'edit' ? 'ذخیره تغییرات' : 'ساخت پروفایل و ورود'}
            </button>
          )}
        </div>
      </motion.div>

      <SarvDatePickerModal
        isOpen={birthPickerOpen}
        initialDate={draft.birthDate}
        title="انتخاب تاریخ تولد"
        subtitle="تقویم شمسی سروستان (برای تبریک تولد)"
        mode="birth"
        zIndexClass="z-[1500]"
        clearLabel="پاک کردن تاریخ تولد"
        onClose={() => setBirthPickerOpen(false)}
        onClear={() => {
          updateField('birthDate', '');
          setBirthPickerOpen(false);
        }}
        onConfirm={(faDate) => {
          updateField('birthDate', normalizeBirthDate(faDate));
          setBirthPickerOpen(false);
        }}
      />
    </div>
  );
}
