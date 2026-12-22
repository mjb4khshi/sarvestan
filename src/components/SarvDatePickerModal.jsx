import { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  X,
  Check,
  Sparkles,
} from 'lucide-react';
import { toFaDigits } from '../utils/faDigits';
import { jalaliToDate, getExamsView } from '../data/viewModel';

const JALALI_MONTHS = [
  'فروردین',
  'اردیبهشت',
  'خرداد',
  'تیر',
  'مرداد',
  'شهریور',
  'مهر',
  'آبان',
  'آذر',
  'دی',
  'بهمن',
  'اسفند',
];

const WEEKDAY_NAMES = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'];
const FULL_WEEKDAY_NAMES = [
  'شنبه',
  'یکشنبه',
  'دوشنبه',
  'سه‌شنبه',
  'چهارشنبه',
  'پنجشنبه',
  'جمعه',
];

function isJalaliLeapYear(year) {
  const a = year - 474;
  const b = (a % 2820) + 474;
  return ((b * 682) % 2816) < 682;
}

function getDaysInMonth(year, month) {
  if (month <= 6) return 31;
  if (month <= 11) return 30;
  return isJalaliLeapYear(year) ? 30 : 29;
}

function parseJalaliString(str) {
  if (!str) return null;
  const s = String(str)
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  const m = s.match(/(\d{4})[/-](\d{1,2})[/-](\d{1,2})/);
  if (!m) return null;
  const y = parseInt(m[1], 10);
  const mo = parseInt(m[2], 10);
  const da = parseInt(m[3], 10);
  if (y > 1600) {
    try {
      const gDate = new Date(y, mo - 1, da, 12, 0, 0);
      const fmt = new Intl.DateTimeFormat('en-u-ca-persian', {
        year: 'numeric',
        month: 'numeric',
        day: 'numeric',
        timeZone: 'Asia/Tehran',
      });
      const parts = fmt.formatToParts(gDate);
      const get = (k) => Number(parts.find((x) => x.type === k)?.value || 0);
      return {
        year: get('year') || 1404,
        month: get('month') || 1,
        day: get('day') || 1,
      };
    } catch {
      return null;
    }
  }
  return {
    year: y,
    month: Math.max(1, Math.min(12, mo)),
    day: Math.max(1, Math.min(31, da)),
  };
}

function getOffsetJalali(offsetDays = 0) {
  try {
    const d = new Date();
    if (offsetDays !== 0) {
      d.setDate(d.getDate() + offsetDays);
    }
    const fmt = new Intl.DateTimeFormat('en-u-ca-persian', {
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      timeZone: 'Asia/Tehran',
    });
    const parts = fmt.formatToParts(d);
    const get = (k) => Number(parts.find((x) => x.type === k)?.value || 0);
    return {
      year: get('year') || 1404,
      month: get('month') || 1,
      day: get('day') || 1,
    };
  } catch {
    return { year: 1404, month: 1, day: 1 };
  }
}

export default function SarvDatePickerModal({
  isOpen,
  initialDate = '',
  title = 'انتخاب تاریخ',
  subtitle = 'تقویم رسمی شمسی سروستان',
  mode = 'general', // 'exam' | 'task' | 'birth' | 'general'
  zIndexClass = 'z-[1140]',
  clearLabel = 'پاک کردن روز انتخابی (بی‌تاریخ)',
  onClose,
  onConfirm,
  onClear = null,
}) {
  useBodyScrollLock(Boolean(isOpen));
  const today = useMemo(() => getOffsetJalali(0), []);
  const tomorrow = useMemo(() => getOffsetJalali(1), []);
  const dayAfter = useMemo(() => getOffsetJalali(2), []);
  const examsList = useMemo(() => (isOpen && mode === 'exam' ? getExamsView() || [] : []), [isOpen, mode]);
  const birthQuickYears = useMemo(
    () => [18, 20, 22, 25, 28].map((age) => today.year - age),
    [today.year]
  );
  const selectableYears = useMemo(() => {
    const maxY = mode === 'birth' ? today.year : today.year + 5;
    const minY = mode === 'birth' ? today.year - 90 : today.year - 15;
    const arr = [];
    for (let y = maxY; y >= minY; y -= 1) arr.push(y);
    return arr;
  }, [mode, today.year]);

  const [viewYear, setViewYear] = useState(today.year);
  const [viewMonth, setViewMonth] = useState(today.month);
  const [selectedYear, setSelectedYear] = useState(today.year);
  const [selectedMonth, setSelectedMonth] = useState(today.month);
  const [selectedDay, setSelectedDay] = useState(today.day);
  const [slideDir, setSlideDir] = useState(1);
  const [pickerView, setPickerView] = useState('days'); // 'days' | 'months' | 'years'

  useEffect(() => {
    if (isOpen) {
      setPickerView('days');
      const parsed = parseJalaliString(initialDate);
      if (parsed) {
        setSelectedYear(parsed.year);
        setSelectedMonth(parsed.month);
        setSelectedDay(Math.min(parsed.day, getDaysInMonth(parsed.year, parsed.month)));
        setViewYear(parsed.year);
        setViewMonth(parsed.month);
      } else if (mode === 'birth') {
        const defaultBirthYear = today.year - 22;
        setSelectedYear(defaultBirthYear);
        setSelectedMonth(1);
        setSelectedDay(1);
        setViewYear(defaultBirthYear);
        setViewMonth(1);
      } else {
        setSelectedYear(today.year);
        setSelectedMonth(today.month);
        setSelectedDay(today.day);
        setViewYear(today.year);
        setViewMonth(today.month);
      }
    }
  }, [isOpen, initialDate, today, mode]);

  const daysInCurrentMonth = useMemo(
    () => getDaysInMonth(viewYear, viewMonth),
    [viewYear, viewMonth]
  );

  const startCol = useMemo(() => {
    try {
      const d = jalaliToDate(viewYear, viewMonth, 1);
      if (!d || isNaN(d)) return 0;
      // JS day: 0=Sun, 1=Mon, ..., 6=Sat.
      // Persian week: 0=Sat, 1=Sun, ..., 6=Fri
      return (d.getDay() + 1) % 7;
    } catch {
      return 0;
    }
  }, [viewYear, viewMonth]);

  const selectedWeekdayName = useMemo(() => {
    try {
      const d = jalaliToDate(selectedYear, selectedMonth, selectedDay);
      if (!d || isNaN(d)) return '';
      const pIdx = (d.getDay() + 1) % 7;
      return FULL_WEEKDAY_NAMES[pIdx] || '';
    } catch {
      return '';
    }
  }, [selectedYear, selectedMonth, selectedDay]);

  const handlePrevMonth = () => {
    setSlideDir(-1);
    if (viewMonth === 1) {
      setViewMonth(12);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    setSlideDir(1);
    if (viewMonth === 12) {
      setViewMonth(1);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleSelectDay = (day) => {
    setSelectedYear(viewYear);
    setSelectedMonth(viewMonth);
    setSelectedDay(day);
  };

  const handleConfirm = () => {
    const safeDay = Math.min(selectedDay, getDaysInMonth(selectedYear, selectedMonth));
    const mm = String(selectedMonth).padStart(2, '0');
    const dd = String(safeDay).padStart(2, '0');
    const formatted = `${selectedYear}/${mm}/${dd}`;
    let jsDate = null;
    try {
      jsDate = jalaliToDate(selectedYear, selectedMonth, safeDay);
    } catch (_) {}
    if (!jsDate) {
      const gy = selectedYear + 621;
      const start = new Date(gy, 2, 18, 12, 0, 0).getTime();
      const end = new Date(gy + 1, 3, 5, 12, 0, 0).getTime();
      const fmt = new Intl.DateTimeFormat('en-u-ca-persian', { year: 'numeric', month: 'numeric', day: 'numeric', timeZone: 'Asia/Tehran' });
      for (let t = start; t <= end; t += 86400000) {
        const cur = new Date(t);
        const parts = fmt.formatToParts(cur);
        const get = (k) => Number(parts.find((x) => x.type === k)?.value || 0);
        if (get('year') === selectedYear && get('month') === selectedMonth && get('day') === safeDay) {
          jsDate = cur;
          break;
        }
      }
    }
    onConfirm(toFaDigits(formatted), jsDate);
    onClose();
  };

  const handleJumpTo = (y, m, d) => {
    if (y < viewYear || (y === viewYear && m < viewMonth)) {
      setSlideDir(-1);
    } else if (y > viewYear || (y === viewYear && m > viewMonth)) {
      setSlideDir(1);
    }
    const maxDay = getDaysInMonth(y, m);
    setViewYear(y);
    setViewMonth(m);
    setSelectedYear(y);
    setSelectedMonth(m);
    setSelectedDay(Math.min(d || 1, maxDay));
    setPickerView('days');
  };

  const isTodaySelected =
    selectedYear === today.year &&
    selectedMonth === today.month &&
    selectedDay === today.day;

  const isTomorrowSelected =
    selectedYear === tomorrow.year &&
    selectedMonth === tomorrow.month &&
    selectedDay === tomorrow.day;

  const isDayAfterSelected =
    selectedYear === dayAfter.year &&
    selectedMonth === dayAfter.month &&
    selectedDay === dayAfter.day;

  const content = (
    <AnimatePresence>
      {isOpen && (
        <div
          dir="rtl"
          className={`fixed inset-0 ${zIndexClass} flex items-center justify-center p-4 bg-black/70`}
          onClick={(e) => {
            e.stopPropagation();
            onClose();
          }}
        >
          <motion.div
            initial={{ scale: 0.95, opacity: 0, y: 10 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.95, opacity: 0, y: 10 }}
            transition={{ type: 'spring', damping: 25, stiffness: 350 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm sarv-card p-5 space-y-4 border border-base-500/30 shadow-2xl overflow-hidden select-none"
          >
            {/* سربرگ مودال */}
            <div className="flex items-center justify-between border-b border-base-500/20 pb-3">
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-xl bg-primary/15 text-primary grid place-items-center">
                  <CalendarDays className="w-4.5 h-4.5" />
                </span>
                <div>
                  <h3 className="text-[13.5px] font-bold text-base-content">
                    {title}
                  </h3>
                  <p className="text-[10px] text-neutral">
                    {subtitle}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="w-7 h-7 rounded-lg text-neutral hover:text-base-content hover:bg-base-500/20 grid place-items-center transition active:scale-90"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* نوار جابجایی ماه و سال */}
            <div className="flex items-center justify-between px-1">
              <button
                type="button"
                onClick={handlePrevMonth}
                className="p-1.5 rounded-xl hover:bg-base-500/20 text-base-content active:scale-90 transition"
                title="ماه قبل"
              >
                <ChevronRight className="w-4.5 h-4.5" />
              </button>

              <div className="flex items-center gap-1.5 overflow-hidden min-w-[140px] justify-center">
                <button
                  type="button"
                  onClick={() => setPickerView((v) => (v === 'months' ? 'days' : 'months'))}
                  className={`px-2 py-1 rounded-lg text-[13.5px] font-black transition cursor-pointer ${
                    pickerView === 'months'
                      ? 'bg-primary text-primary-content'
                      : 'text-base-content hover:bg-base-500/20'
                  }`}
                  title="انتخاب ماه"
                >
                  {JALALI_MONTHS[viewMonth - 1]}
                </button>
                <button
                  type="button"
                  onClick={() => setPickerView((v) => (v === 'years' ? 'days' : 'years'))}
                  className={`px-2 py-1 rounded-lg text-[13px] font-bold font-mono transition cursor-pointer ${
                    pickerView === 'years'
                      ? 'bg-primary text-primary-content'
                      : 'text-primary bg-primary-soft/50 hover:bg-primary-soft'
                  }`}
                  title="انتخاب سال"
                >
                  {toFaDigits(viewYear)}
                </button>
              </div>

              <button
                type="button"
                onClick={handleNextMonth}
                className="p-1.5 rounded-xl hover:bg-base-500/20 text-base-content active:scale-90 transition"
                title="ماه بعد"
              >
                <ChevronLeft className="w-4.5 h-4.5" />
              </button>
            </div>

            {pickerView === 'months' && (
              <div className="grid grid-cols-3 gap-1.5 min-h-[246px] content-start pt-1">
                {JALALI_MONTHS.map((mName, idx) => {
                  const mNum = idx + 1;
                  const active = mNum === viewMonth;
                  return (
                    <button
                      key={mName}
                      type="button"
                      onClick={() => {
                        setViewMonth(mNum);
                        setSelectedYear(viewYear);
                        setSelectedMonth(mNum);
                        setSelectedDay((d) => Math.min(d, getDaysInMonth(viewYear, mNum)));
                        setPickerView('days');
                      }}
                      className={`h-11 rounded-xl text-[12px] font-bold transition cursor-pointer active:scale-95 ${
                        active
                          ? 'bg-primary text-primary-content shadow-sm'
                          : 'bg-base-500/15 hover:bg-base-500/25 text-base-content'
                      }`}
                    >
                      {mName}
                    </button>
                  );
                })}
              </div>
            )}

            {pickerView === 'years' && (
              <div className="grid grid-cols-4 gap-1.5 max-h-[246px] overflow-y-auto pl-1 pt-1">
                {selectableYears.map((y) => {
                  const active = y === viewYear;
                  return (
                    <button
                      key={y}
                      type="button"
                      onClick={() => {
                        setViewYear(y);
                        setSelectedYear(y);
                        setSelectedMonth(viewMonth);
                        setSelectedDay((d) => Math.min(d, getDaysInMonth(y, viewMonth)));
                        setPickerView('days');
                      }}
                      className={`h-9 rounded-xl text-[12px] font-mono font-bold transition cursor-pointer active:scale-95 ${
                        active
                          ? 'bg-primary text-primary-content shadow-sm'
                          : 'bg-base-500/15 hover:bg-base-500/25 text-base-content'
                      }`}
                    >
                      {toFaDigits(y)}
                    </button>
                  );
                })}
              </div>
            )}

            {pickerView === 'days' && (
            <>
            {/* سطر نام روزهای هفته */}
            <div className="grid grid-cols-7 gap-1 text-center">
              {WEEKDAY_NAMES.map((name, i) => (
                <div
                  key={name}
                  className={`text-[11px] font-black py-1 ${
                    i === 6 ? 'text-danger/80' : 'text-neutral'
                  }`}
                >
                  {name}
                </div>
              ))}
            </div>

            {/* شبکه تقویم روزها با انیمیشن لغزش */}
            <div className="overflow-hidden min-h-[210px]">
              <AnimatePresence mode="wait" custom={slideDir}>
                <motion.div
                  key={`${viewYear}-${viewMonth}`}
                  custom={slideDir}
                  initial={{ opacity: 0, x: -slideDir * 20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: slideDir * 20 }}
                  transition={{ duration: 0.2, ease: [0.25, 1, 0.5, 1] }}
                  className="grid grid-cols-7 gap-1 text-center"
                >
                  {Array.from({ length: startCol }).map((_, i) => (
                    <div key={`empty-${i}`} className="h-9" />
                  ))}

                  {Array.from({ length: daysInCurrentMonth }, (_, i) => i + 1).map((day) => {
                    const isSelected =
                      selectedYear === viewYear &&
                      selectedMonth === viewMonth &&
                      selectedDay === day;

                    const isToday =
                      today.year === viewYear &&
                      today.month === viewMonth &&
                      today.day === day;

                    const dayIndex = (startCol + day - 1) % 7;
                    const isFriday = dayIndex === 6;

                    const dayExams = mode === 'exam' ? examsList.filter(
                      (e) =>
                        e.jalaliParts &&
                        e.jalaliParts.year === viewYear &&
                        e.jalaliParts.month === viewMonth &&
                        e.jalaliParts.day === day
                    ) : [];
                    const hasExam = dayExams.length > 0;

                    return (
                      <button
                        key={day}
                        type="button"
                        onClick={() => handleSelectDay(day)}
                        className={`h-9 rounded-xl text-[12px] font-mono font-bold transition-all relative grid place-items-center active:scale-90 ${
                          isSelected
                            ? 'bg-primary text-primary-content shadow-md scale-105 z-10'
                            : hasExam
                            ? 'bg-danger-soft/30 text-danger border border-danger/40 font-black'
                            : isToday
                            ? 'bg-primary-soft/60 text-primary border border-primary/30 font-black'
                            : isFriday
                            ? 'text-danger/80 hover:bg-danger-soft/20'
                            : 'text-base-content hover:bg-base-500/20'
                        }`}
                        title={hasExam ? `موعد آزمون: ${dayExams.map((e) => e.course).join('، ')}` : undefined}
                      >
                        <span>{toFaDigits(day)}</span>
                        {hasExam && !isSelected && (
                          <span className="absolute top-1 left-1 w-1.5 h-1.5 rounded-full bg-danger shadow-xs" />
                        )}
                        {isToday && !isSelected && (
                          <span className="absolute bottom-1 w-1 h-1 rounded-full bg-primary" />
                        )}
                      </button>
                    );
                  })}
                </motion.div>
              </AnimatePresence>
            </div>
            </>
            )}

            {/* دکمه‌های پرش سریع یا میانبرهای روزانه */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-1 pb-0.5">
              {mode === 'birth' ? (
                <>
                  {birthQuickYears.map((y) => (
                    <button
                      key={y}
                      type="button"
                      onClick={() => handleJumpTo(y, selectedMonth, selectedDay)}
                      className={`px-2.5 py-1 rounded-lg text-[10.5px] font-mono font-bold whitespace-nowrap transition active:scale-95 cursor-pointer ${
                        selectedYear === y
                          ? 'bg-primary text-primary-content shadow-xs font-black'
                          : 'bg-base-500/15 hover:bg-base-500/25 text-neutral hover:text-base-content'
                      }`}
                    >
                      {toFaDigits(y)}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setPickerView((v) => (v === 'years' ? 'days' : 'years'))}
                    className={`px-2.5 py-1 rounded-lg text-[10.5px] font-bold whitespace-nowrap transition active:scale-95 cursor-pointer ${
                      pickerView === 'years'
                        ? 'bg-primary/20 text-primary border border-primary/30'
                        : 'bg-base-500/15 hover:bg-base-500/25 text-neutral'
                    }`}
                  >
                    سایر سال‌ها
                  </button>
                </>
              ) : mode === 'exam' ? (
                <>
                  <button
                    type="button"
                    onClick={() => handleJumpTo(today.year, today.month, today.day)}
                    className={`px-2.5 py-1 rounded-lg text-[10.5px] font-bold whitespace-nowrap transition active:scale-95 cursor-pointer ${
                      isTodaySelected
                        ? 'bg-primary text-primary-content shadow-xs font-black'
                        : 'bg-base-500/15 hover:bg-base-500/25 text-neutral hover:text-base-content'
                    }`}
                  >
                    امروز
                  </button>
                  <button
                    type="button"
                    onClick={() => handleJumpTo(1404, 3, 20)}
                    className={`px-2.5 py-1 rounded-lg text-[10.5px] font-bold whitespace-nowrap transition active:scale-95 cursor-pointer ${
                      viewMonth === 3
                        ? 'bg-primary/20 text-primary border border-primary/30 font-black'
                        : 'bg-base-500/15 hover:bg-base-500/25 text-neutral'
                    }`}
                  >
                    امتحانات خرداد
                  </button>
                  <button
                    type="button"
                    onClick={() => handleJumpTo(1404, 4, 1)}
                    className={`px-2.5 py-1 rounded-lg text-[10.5px] font-bold whitespace-nowrap transition active:scale-95 cursor-pointer ${
                      viewMonth === 4
                        ? 'bg-primary/20 text-primary border border-primary/30 font-black'
                        : 'bg-base-500/15 hover:bg-base-500/25 text-neutral'
                    }`}
                  >
                    امتحانات تیر
                  </button>
                  <button
                    type="button"
                    onClick={() => handleJumpTo(1404, 10, 15)}
                    className={`px-2.5 py-1 rounded-lg text-[10.5px] font-bold whitespace-nowrap transition active:scale-95 cursor-pointer ${
                      viewMonth === 10
                        ? 'bg-primary/20 text-primary border border-primary/30 font-black'
                        : 'bg-base-500/15 hover:bg-base-500/25 text-neutral'
                    }`}
                  >
                    امتحانات دی
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => handleJumpTo(today.year, today.month, today.day)}
                    className={`flex-1 py-1.5 rounded-xl text-[11px] font-bold whitespace-nowrap transition active:scale-95 cursor-pointer text-center ${
                      isTodaySelected
                        ? 'bg-primary text-primary-content shadow-xs font-black'
                        : 'bg-base-500/15 hover:bg-base-500/25 text-neutral hover:text-base-content'
                    }`}
                  >
                    امروز
                  </button>
                  <button
                    type="button"
                    onClick={() => handleJumpTo(tomorrow.year, tomorrow.month, tomorrow.day)}
                    className={`flex-1 py-1.5 rounded-xl text-[11px] font-bold whitespace-nowrap transition active:scale-95 cursor-pointer text-center ${
                      isTomorrowSelected
                        ? 'bg-primary text-primary-content shadow-xs font-black'
                        : 'bg-base-500/15 hover:bg-base-500/25 text-neutral hover:text-base-content'
                    }`}
                  >
                    فردا
                  </button>
                  <button
                    type="button"
                    onClick={() => handleJumpTo(dayAfter.year, dayAfter.month, dayAfter.day)}
                    className={`flex-1 py-1.5 rounded-xl text-[11px] font-bold whitespace-nowrap transition active:scale-95 cursor-pointer text-center ${
                      isDayAfterSelected
                        ? 'bg-primary text-primary-content shadow-xs font-black'
                        : 'bg-base-500/15 hover:bg-base-500/25 text-neutral hover:text-base-content'
                    }`}
                  >
                    پس‌فردا
                  </button>
                </>
              )}
            </div>

            {/* کارت پیش‌نمایش تاریخ انتخاب شده */}
            <div className="p-2.5 rounded-xl bg-base-500/15 border border-base-500/20 text-center flex items-center justify-center gap-2">
              <span className="text-[11px] text-neutral">تاریخ انتخابی:</span>
              <span className="text-[12px] font-bold text-base-content">
                {selectedWeekdayName ? `${selectedWeekdayName}، ` : ''}
                {toFaDigits(selectedDay)} {JALALI_MONTHS[selectedMonth - 1]} {toFaDigits(selectedYear)}
              </span>
            </div>

            {/* دکمه پاک کردن تاریخ (برای حالت بی‌تاریخ) در صورت فعال بودن */}
            {typeof onClear === 'function' && (
              <button
                type="button"
                onClick={onClear}
                className="w-full py-2 rounded-xl bg-danger-soft/60 hover:bg-danger-soft text-danger text-[11.5px] font-bold transition active:scale-95 cursor-pointer"
              >
                {clearLabel}
              </button>
            )}

            {/* دکمه‌های تایید و لغو */}
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 py-2 rounded-xl bg-base-500/20 hover:bg-base-500/35 text-base-content text-[12px] font-bold transition active:scale-95"
              >
                انصراف
              </button>
              <button
                type="button"
                onClick={handleConfirm}
                className="flex-1 py-2 rounded-xl bg-primary text-primary-content text-[12px] font-bold hover:brightness-110 transition active:scale-95 flex items-center justify-center gap-1.5 shadow-sm"
              >
                <Check className="w-3.5 h-3.5" />
                <span>تایید تاریخ</span>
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
