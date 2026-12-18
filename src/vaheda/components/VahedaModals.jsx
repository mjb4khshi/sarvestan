import React, { useState } from 'react';
import {
  X,
  Wrench,
  RotateCcw,
  Plus,
  Check,
  AlertTriangle,
  ShieldCheck,
  Upload,
  Users,
} from 'lucide-react';
import {
  parseScheduleSlots,
  parseExamInfo,
  minutesToTime,
  DAY_LABELS_FA,
} from '../engine/offeringsSchema.js';
import { normalizeManualSection } from '../adapters/offeringsRegistry.js';

function formatSlotsForInput(slots = []) {
  return (slots || [])
    .map((sl) => {
      const dayFa = DAY_LABELS_FA[sl.day] || sl.day;
      const parityFa = sl.parity === 'even' ? ' زوج' : sl.parity === 'odd' ? ' فرد' : '';
      const roomFa = sl.room ? ` مکان: ${sl.room}` : '';
      return `${dayFa} ${minutesToTime(sl.startMin)}-${minutesToTime(sl.endMin)}${parityFa}${roomFa}`;
    })
    .join('، ');
}

/**
 * مودال اصلاح دستی خطاها (تصحیح ساعت کلاس/امتحان اشتباه بهستان + نادیده گرفتن خطای پیش‌نیاز/محدودیت)
 */
export function ManualOverrideModal({
  section,
  isPrereqIgnored,
  hasPatch,
  onSavePatch,
  onResetPatch,
  onToggleIgnorePrereq,
  onClose,
}) {
  const [scheduleText, setScheduleText] = useState(
    () => formatSlotsForInput(section?.slots) || section?.scheduleRaw || ''
  );
  const [examText, setExamText] = useState(() =>
    section?.exam?.date
      ? `تاریخ: ${section.exam.date}${
          section.exam.startMin !== null
            ? ` ساعت: ${minutesToTime(section.exam.startMin)}-${minutesToTime(section.exam.endMin)}`
            : ''
        }`
      : section?.examRaw || ''
  );
  const [professor, setProfessor] = useState(section?.professor || '');
  const [units, setUnits] = useState(String(section?.units ?? 3));

  if (!section) return null;

  const handleSave = (e) => {
    e.preventDefault();
    const parsedSlots = parseScheduleSlots(scheduleText);
    const parsedExam = parseExamInfo(examText);
    onSavePatch(section.id, {
      slots: parsedSlots,
      scheduleRaw: scheduleText,
      exam: parsedExam,
      examRaw: examText,
      professor: professor.trim() || section.professor,
      units: Number(units) || section.units,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[130] flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div onClick={onClose} className="fixed inset-0 bg-black/70 backdrop-blur-sm" />
      <form
        onSubmit={handleSave}
        dir="rtl"
        className="relative z-10 w-full max-w-lg rounded-t-3xl sm:rounded-3xl bg-base border border-base-500/40 shadow-2xl p-4 sm:p-5 space-y-3.5 max-h-[88vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between gap-2 border-b border-base-500/20 pb-3">
          <div className="flex items-center gap-2 min-w-0">
            <Wrench className="w-4 h-4 text-primary shrink-0" />
            <div className="min-w-0">
              <h3 className="text-sm font-black text-base-content truncate">
                اصلاح دستی: {section.name}
              </h3>
              <p className="text-[11px] text-neutral font-mono">
                {section.codeGroup}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-neutral hover:bg-base-500/20 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* نادیده گرفتن خطای پیش‌نیاز / هم‌نیاز / محدودیت بهستان */}
        <label className="flex items-start gap-2.5 p-3 rounded-2xl bg-warn-soft border border-warn/30 cursor-pointer">
          <input
            type="checkbox"
            checked={Boolean(isPrereqIgnored)}
            onChange={() => onToggleIgnorePrereq(section.code)}
            className="mt-0.5 accent-primary"
          />
          <div className="text-xs space-y-0.5">
            <p className="font-bold text-base-content">
              نادیده گرفتن خطای پیش‌نیاز / هم‌نیاز / محدودیت دانشکده
            </p>
            <p className="text-[10.5px] text-neutral leading-relaxed">
              اگر قانون پیش‌نیاز در بهستان اشتباه ثبت شده یا با نظر آموزش مجاز به اخذ این درس هستی، این گزینه را فعال کن.
            </p>
          </div>
        </label>

        {/* ویرایش ساعت کلاس */}
        <div className="space-y-1">
          <label className="text-[11px] font-bold text-base-content block">
            زمان و مکان کلاس (مثال: شنبه 09:00-10:30، دوشنبه 09:00-10:30 مکان: کلاس 201)
          </label>
          <textarea
            rows={2}
            value={scheduleText}
            onChange={(e) => setScheduleText(e.target.value)}
            className="w-full p-2.5 rounded-xl bg-base-500/15 border border-base-500/30 text-xs text-base-content focus:outline-none focus:border-primary"
          />
        </div>

        {/* ویرایش تاریخ و ساعت امتحان */}
        <div className="space-y-1">
          <label className="text-[11px] font-bold text-base-content block">
            تاریخ و ساعت امتحان (مثال: تاریخ: 1405/10/23 ساعت: 08:00-10:30)
          </label>
          <input
            type="text"
            value={examText}
            onChange={(e) => setExamText(e.target.value)}
            className="w-full p-2.5 rounded-xl bg-base-500/15 border border-base-500/30 text-xs text-base-content focus:outline-none focus:border-primary"
          />
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div className="space-y-1">
            <label className="text-[11px] font-bold text-base-content block">نام استاد</label>
            <input
              type="text"
              value={professor}
              onChange={(e) => setProfessor(e.target.value)}
              className="w-full p-2 rounded-xl bg-base-500/15 border border-base-500/30 text-xs text-base-content"
            />
          </div>
          <div className="space-y-1">
            <label className="text-[11px] font-bold text-base-content block">تعداد واحد</label>
            <input
              type="number"
              min="0"
              max="6"
              step="0.5"
              value={units}
              onChange={(e) => setUnits(e.target.value)}
              className="w-full p-2 rounded-xl bg-base-500/15 border border-base-500/30 text-xs text-base-content"
              dir="ltr"
            />
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 pt-2">
          {hasPatch ? (
            <button
              type="button"
              onClick={() => {
                onResetPatch(section.id);
                onClose();
              }}
              className="px-3 py-2 rounded-xl bg-danger/10 text-danger text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>بازنشانی به بهستان</span>
            </button>
          ) : (
            <div />
          )}
          <button
            type="submit"
            className="px-4 py-2 rounded-xl bg-primary text-primary-content text-xs font-black flex items-center gap-1.5 cursor-pointer"
          >
            <Check className="w-3.5 h-3.5" />
            <span>ذخیره اصلاح دستی</span>
          </button>
        </div>
      </form>
    </div>
  );
}

/**
 * مودال افزودن درس دستی یا ایمپورت فایل JSON ارائه دروس (پشتیبان همه دانشگاه‌ها)
 */
export function AddManualCourseModal({ onAddSection, onImportJson, onClose }) {
  const [tab, setTab] = useState('single'); // 'single' | 'json'
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [group, setGroup] = useState('01');
  const [units, setUnits] = useState('3');
  const [professor, setProfessor] = useState('');
  const [scheduleRaw, setScheduleRaw] = useState('شنبه 09:00-10:30، دوشنبه 09:00-10:30');
  const [examRaw, setExamRaw] = useState('');
  const [notes, setNotes] = useState('');
  const [jsonError, setJsonError] = useState('');

  const handleSubmitSingle = (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    const sec = normalizeManualSection({
      name,
      code: code || String(Math.floor(1000000 + Math.random() * 8999999)),
      group,
      units: Number(units) || 3,
      professor,
      scheduleRaw,
      examRaw,
      notes,
      source: 'manual',
    });
    onAddSection(sec);
    onClose();
  };

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setJsonError('');
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const list = Array.isArray(parsed) ? parsed : parsed.sections;
      if (!Array.isArray(list) || list.length === 0) {
        setJsonError('فایل JSON باید شامل آرایه‌ای از دروس (یا کلید sections) باشد.');
        return;
      }
      onImportJson(list.map(normalizeManualSection));
      onClose();
    } catch {
      setJsonError('ساختار فایل JSON معتبر نیست.');
    }
  };

  return (
    <div className="fixed inset-0 z-[130] flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div onClick={onClose} className="fixed inset-0 bg-black/70 backdrop-blur-sm" />
      <div
        dir="rtl"
        className="relative z-10 w-full max-w-lg rounded-t-3xl sm:rounded-3xl bg-base border border-base-500/40 shadow-2xl p-4 sm:p-5 space-y-3.5 max-h-[88vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between border-b border-base-500/20 pb-3">
          <h3 className="text-sm font-black text-base-content flex items-center gap-2">
            <Plus className="w-4 h-4 text-primary" />
            <span>افزودن دستی یا ایمپورت دروس ارائه‌شده</span>
          </h3>
          <button type="button" onClick={onClose} className="p-1.5 rounded-xl text-neutral cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-base-500/15">
          <button
            type="button"
            onClick={() => setTab('single')}
            className={`py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
              tab === 'single' ? 'bg-primary text-primary-content' : 'text-neutral'
            }`}
          >
            افزودن تکی درس
          </button>
          <button
            type="button"
            onClick={() => setTab('json')}
            className={`py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
              tab === 'json' ? 'bg-primary text-primary-content' : 'text-neutral'
            }`}
          >
            ایمپورت فایل JSON
          </button>
        </div>

        {tab === 'single' ? (
          <form onSubmit={handleSubmitSingle} className="space-y-2.5">
            <input
              type="text"
              required
              placeholder="نام درس (مثلاً ساختمان داده‌ها)"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full p-2.5 rounded-xl bg-base-500/15 border border-base-500/30 text-xs"
            />
            <div className="grid grid-cols-3 gap-2">
              <input
                type="text"
                placeholder="کد درس"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                className="p-2 rounded-xl bg-base-500/15 border border-base-500/30 text-xs font-mono"
                dir="ltr"
              />
              <input
                type="text"
                placeholder="گروه (01)"
                value={group}
                onChange={(e) => setGroup(e.target.value)}
                className="p-2 rounded-xl bg-base-500/15 border border-base-500/30 text-xs font-mono"
                dir="ltr"
              />
              <input
                type="number"
                step="0.5"
                placeholder="واحد"
                value={units}
                onChange={(e) => setUnits(e.target.value)}
                className="p-2 rounded-xl bg-base-500/15 border border-base-500/30 text-xs font-mono"
                dir="ltr"
              />
            </div>
            <input
              type="text"
              placeholder="نام استاد"
              value={professor}
              onChange={(e) => setProfessor(e.target.value)}
              className="w-full p-2.5 rounded-xl bg-base-500/15 border border-base-500/30 text-xs"
            />
            <input
              type="text"
              placeholder="زمان کلاس (شنبه 09:00-10:30، دوشنبه 09:00-10:30)"
              value={scheduleRaw}
              onChange={(e) => setScheduleRaw(e.target.value)}
              className="w-full p-2.5 rounded-xl bg-base-500/15 border border-base-500/30 text-xs"
            />
            <input
              type="text"
              placeholder="زمان امتحان (اختیاری: 1405/10/20 ساعت: 09:00-11:00)"
              value={examRaw}
              onChange={(e) => setExamRaw(e.target.value)}
              className="w-full p-2.5 rounded-xl bg-base-500/15 border border-base-500/30 text-xs"
            />
            <input
              type="text"
              placeholder="ملاحظات / توضیحات (اختیاری)"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full p-2.5 rounded-xl bg-base-500/15 border border-base-500/30 text-xs"
            />
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-primary text-primary-content text-xs font-black cursor-pointer"
            >
              افزودن به لیست ارائه
            </button>
          </form>
        ) : (
          <div className="space-y-3">
            <label className="block p-6 rounded-2xl border-2 border-dashed border-primary/40 bg-primary/5 text-center cursor-pointer hover:bg-primary/10 transition">
              <Upload className="w-6 h-6 text-primary mx-auto mb-2" />
              <span className="text-xs font-bold text-base-content block">
                انتخاب فایل JSON لیست دروس ارائه‌شده
              </span>
              <input type="file" accept=".json,application/json" onChange={handleFileChange} className="hidden" />
            </label>
            {jsonError && <p className="text-xs text-danger font-bold">{jsonError}</p>}
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * مودال پیش‌نمایش و انتخاب تعاملی برنامه اشتراک‌گذاری‌شده توسط دوست
 */
export function FriendShareImportModal({
  sharedPayload,
  getCourseStatusForReceiver,
  onImportSections,
  onClose,
}) {
  const sections = sharedPayload?.sections || [];
  const [selectedIds, setSelectedIds] = useState(() => sections.map((s) => s.id));

  if (!sharedPayload) return null;

  const toggleId = (id) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const chosen = sections.filter((s) => selectedIds.includes(s.id));

  return (
    <div className="fixed inset-0 z-[135] flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div onClick={onClose} className="fixed inset-0 bg-black/75 backdrop-blur-sm" />
      <div
        dir="rtl"
        className="relative z-10 w-full max-w-xl rounded-t-3xl sm:rounded-3xl bg-base border border-base-500/40 shadow-2xl p-4 sm:p-5 space-y-3.5 max-h-[88vh] flex flex-col overflow-hidden"
      >
        <div className="flex items-center justify-between gap-2 border-b border-base-500/20 pb-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Users className="w-4.5 h-4.5 text-primary shrink-0" />
            <div className="min-w-0">
              <h3 className="text-sm font-black text-base-content truncate">
                {sharedPayload.title || 'برنامه پیشنهادی دوست'}
              </h3>
              {sharedPayload.sender && (
                <p className="text-[11px] text-neutral truncate">ارسال‌شده توسط: {sharedPayload.sender}</p>
              )}
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-xl text-neutral cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center justify-between text-xs shrink-0">
          <span className="font-bold text-neutral">
            دروس دلخواهت را تیک بزن تا وارد انتخاب واحد تو شوند:
          </span>
          <button
            type="button"
            onClick={() =>
              setSelectedIds(selectedIds.length === sections.length ? [] : sections.map((s) => s.id))
            }
            className="text-primary font-bold cursor-pointer"
          >
            {selectedIds.length === sections.length ? 'لغو همه' : 'انتخاب همه'}
          </button>
        </div>

        <div className="flex-1 overflow-y-auto space-y-2 pr-0.5">
          {sections.map((sec) => {
            const checked = selectedIds.includes(sec.id);
            const status = getCourseStatusForReceiver ? getCourseStatusForReceiver(sec) : null;
            return (
              <label
                key={sec.id}
                className={`flex items-start gap-2.5 p-3 rounded-2xl border cursor-pointer transition ${
                  checked ? 'bg-primary/8 border-primary/40' : 'bg-base-500/10 border-base-500/20'
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleId(sec.id)}
                  className="mt-1 accent-primary"
                />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-black text-base-content truncate">{sec.name}</span>
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-base-500/20 shrink-0">
                      {sec.codeGroup}
                    </span>
                  </div>
                  <p className="text-[10.5px] text-neutral truncate">
                    {sec.professor} • {sec.units} واحد
                    {sec.exam?.date ? ` • امتحان ${sec.exam.date}` : ''}
                  </p>
                  {status?.badge && (
                    <span
                      className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md ${
                        status.tone === 'danger'
                          ? 'bg-danger/15 text-danger'
                          : status.tone === 'warn'
                          ? 'bg-warn-soft text-warn'
                          : 'bg-success-soft text-success'
                      }`}
                    >
                      {status.tone === 'success' ? (
                        <ShieldCheck className="w-3 h-3" />
                      ) : (
                        <AlertTriangle className="w-3 h-3" />
                      )}
                      <span>{status.badge}</span>
                    </span>
                  )}
                </div>
              </label>
            );
          })}
        </div>

        <div className="grid grid-cols-2 gap-2 pt-2 border-t border-base-500/20 shrink-0">
          <button
            type="button"
            disabled={chosen.length === 0}
            onClick={() => {
              onImportSections(chosen, 'merge');
              onClose();
            }}
            className="py-2.5 px-3 rounded-xl bg-base-500/20 hover:bg-base-500/30 text-base-content text-xs font-bold cursor-pointer disabled:opacity-40"
          >
            افزودن به برنامه فعلی ({chosen.length})
          </button>
          <button
            type="button"
            disabled={chosen.length === 0}
            onClick={() => {
              onImportSections(chosen, 'new_scenario');
              onClose();
            }}
            className="py-2.5 px-3 rounded-xl bg-primary text-primary-content text-xs font-black cursor-pointer disabled:opacity-40"
          >
            ساخت سناریوی جدید ({chosen.length})
          </button>
        </div>
      </div>
    </div>
  );
}
