import React from 'react';
import { motion } from 'framer-motion';
import { Calendar, AlertTriangle, Wrench, EyeOff, Clock } from 'lucide-react';
import { DAY_KEYS, DAY_LABELS_FA, minutesToTime } from '../engine/offeringsSchema.js';
import { toFaDigits, toPersianCourseName } from '../../utils/faDigits.js';

const BLOCK_COLORS = [
  'bg-sky-500/15 border-sky-500 text-sky-400',
  'bg-emerald-500/15 border-emerald-500 text-emerald-400',
  'bg-violet-500/15 border-violet-500 text-violet-400',
  'bg-amber-500/15 border-amber-500 text-amber-400',
  'bg-rose-500/15 border-rose-500 text-rose-400',
  'bg-teal-500/15 border-teal-500 text-teal-400',
  'bg-indigo-500/15 border-indigo-500 text-indigo-400',
];

export default function VahedaTimetable({
  sections = [],
  conflictReport,
  onEditSection,
  onIgnoreConflictPair,
  onRemoveSection,
}) {
  const startDayMin = 7 * 60 + 30;
  const endDayMin = 20 * 60;
  const totalMins = endDayMin - startDayMin;
  const hours = [8, 10, 12, 14, 16, 18, 20];

  const colorMap = new Map();
  sections.forEach((s, idx) => colorMap.set(s.id, BLOCK_COLORS[idx % BLOCK_COLORS.length]));

  const conflictSectionIds = new Set();
  for (const c of conflictReport?.classConflicts || []) {
    conflictSectionIds.add(c.sectionA.id);
    conflictSectionIds.add(c.sectionB.id);
  }

  const examsSorted = sections
    .filter((s) => s.exam?.date)
    .sort((a, b) => String(a.exam.date).localeCompare(String(b.exam.date)));

  return (
    <div className="space-y-4">
      {/* هشدار تداخل‌های سخت با امکان اصلاح دستی یا نادیده گرفتن */}
      {((conflictReport?.classConflicts?.length || 0) > 0 ||
        (conflictReport?.examConflicts?.length || 0) > 0 ||
        (conflictReport?.ruleConflicts?.length || 0) > 0) && (
        <div className="sarv-card p-3.5 border border-danger/40 bg-danger/8 space-y-2">
          <div className="flex items-center gap-2 text-danger text-xs font-black">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>تداخل یا محدودیت آموزشی شناسایی‌شده در برنامه فعلی</span>
          </div>
          {[
            ...(conflictReport?.classConflicts || []),
            ...(conflictReport?.examConflicts || []),
            ...(conflictReport?.ruleConflicts || []),
          ].map(
            (c, idx) => (
              <div
                key={c.pairKey + idx}
                className="p-2.5 rounded-xl bg-base/80 border border-danger/25 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-bold text-base-content">
                    {c.reason
                      ? `${c.reason}: `
                      : c.day
                      ? `تداخل کلاسی (${DAY_LABELS_FA[c.day]}): `
                      : `تداخل امتحانی (${toFaDigits(c.date)}): `}
                    <span className="text-danger">{toPersianCourseName(c.sectionA.name)}</span> و{' '}
                    <span className="text-danger">{toPersianCourseName(c.sectionB.name)}</span>
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                  <button
                    type="button"
                    onClick={() => onEditSection(c.sectionA)}
                    className="px-2 py-1 rounded-lg bg-base-500/20 text-[10.5px] font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Wrench className="w-3 h-3 text-primary" />
                    <span>اصلاح ساعت</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onIgnoreConflictPair(c.pairKey)}
                    className="px-2 py-1 rounded-lg bg-warn-soft text-warn text-[10.5px] font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <EyeOff className="w-3 h-3" />
                    <span>نادیده بگیر</span>
                  </button>
                </div>
              </div>
            )
          )}
        </div>
      )}

      {/* جدول گرافیکی هفتگی */}
      <div className="sarv-card p-3 overflow-x-auto">
        <div className="min-w-[640px]">
          <div className="grid grid-cols-[54px_repeat(6,1fr)] border-b border-base-500/25 pb-2 mb-1 text-center text-[11px] font-black text-neutral">
            <div>ساعت</div>
            {DAY_KEYS.map((d) => (
              <div key={d}>{DAY_LABELS_FA[d]}</div>
            ))}
          </div>

          <div className="relative grid grid-cols-[54px_repeat(6,1fr)] h-[460px]">
            {/* ستون ساعات */}
            <div className="relative border-l border-base-500/20">
              {hours.map((hr) => {
                const topPct = ((hr * 60 - startDayMin) / totalMins) * 100;
                return (
                  <div
                    key={hr}
                    style={{ top: `${topPct}%` }}
                    className="absolute inset-x-0 -translate-y-1/2 text-center text-[10px] font-mono text-neutral"
                  >
                    {toFaDigits(`${String(hr).padStart(2, '0')}:00`)}
                  </div>
                );
              })}
            </div>

            {/* ستون‌های روزها */}
            {DAY_KEYS.map((dayKey) => {
              const dayItems = [];
              sections.forEach((sec) => {
                (sec.slots || []).forEach((sl, sIdx) => {
                  if (sl.day === dayKey) dayItems.push({ sec, sl, key: `${sec.id}_${sIdx}` });
                });
              });

              return (
                <div key={dayKey} className="relative border-l border-base-500/15 last:border-l-0">
                  {hours.map((hr) => {
                    const topPct = ((hr * 60 - startDayMin) / totalMins) * 100;
                    return (
                      <div
                        key={hr}
                        style={{ top: `${topPct}%` }}
                        className="absolute inset-x-0 border-t border-dashed border-base-500/15"
                      />
                    );
                  })}

                  {dayItems.map(({ sec, sl, key }) => {
                    const topPct = ((Math.max(startDayMin, sl.startMin) - startDayMin) / totalMins) * 100;
                    const heightPct = Math.max(
                      7,
                      ((Math.min(endDayMin, sl.endMin) - Math.max(startDayMin, sl.startMin)) / totalMins) * 100
                    );
                    const isConflict = conflictSectionIds.has(sec.id);
                    const colorCls = isConflict
                      ? 'bg-danger/20 border-danger text-danger'
                      : colorMap.get(sec.id);

                    return (
                      <motion.button
                        key={key}
                        type="button"
                        whileTap={{ scale: 0.97 }}
                        onClick={() => onEditSection(sec)}
                        style={{ top: `${topPct}%`, height: `${heightPct}%` }}
                        className={`absolute inset-x-1 rounded-xl border-r-[3px] border px-1.5 py-1 text-right overflow-hidden flex flex-col justify-between cursor-pointer hover:brightness-110 transition ${colorCls}`}
                        title={`${toPersianCourseName(sec.name)} (${sec.codeGroup}) - کلیک برای اصلاح دستی`}
                      >
                        <div className="text-[10px] font-black text-base-content leading-tight line-clamp-2">
                          {toPersianCourseName(sec.name)}
                        </div>
                        <div className="flex items-center justify-between text-[9px] text-neutral font-mono">
                          <span>
                            {toFaDigits(`${minutesToTime(sl.startMin)}-${minutesToTime(sl.endMin)}`)}
                          </span>
                          {sl.parity !== 'all' && (
                            <span className="px-1 rounded bg-base-500/30 text-base-content font-sans">
                              {sl.parity === 'even' ? 'زوج' : 'فرد'}
                            </span>
                          )}
                        </div>
                      </motion.button>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* تایم‌لاین برنامه امتحانات */}
      <div className="sarv-card p-3.5 space-y-2.5">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-black text-base-content flex items-center gap-1.5">
            <Calendar className="w-4 h-4 text-primary" />
            <span>برنامه امتحانات پایان‌ترم</span>
          </h4>
          <span className="text-[10.5px] text-neutral font-bold">
            {toFaDigits(examsSorted.length)} امتحان زمان‌بندی‌شده
          </span>
        </div>

        {(conflictReport?.examWarnings?.length || 0) > 0 && (
          <div className="p-2.5 rounded-xl bg-warn-soft border border-warn/30 text-[11px] text-warn font-bold space-y-1">
            {conflictReport.examWarnings.map((w, i) => (
              <div key={i}>
                {w.level === 'same_day' ? 'دو امتحان در یک روز:' : 'دو امتحان در روزهای پشت‌سرهم:'}{' '}
                {toPersianCourseName(w.sectionA.name)} و {toPersianCourseName(w.sectionB.name)}
              </div>
            ))}
          </div>
        )}

        {examsSorted.length === 0 ? (
          <p className="text-xs text-neutral">هنوز درسی با تاریخ امتحان در این برنامه انتخاب نشده است.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {examsSorted.map((sec) => (
              <div
                key={sec.id}
                className="p-2.5 rounded-xl bg-base-500/10 border border-base-500/20 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <p className="text-xs font-bold text-base-content truncate">{toPersianCourseName(sec.name)}</p>
                  <p className="text-[10.5px] text-neutral truncate">
                    {toPersianCourseName(sec.professor)} • کد {toFaDigits(sec.codeGroup)}
                  </p>
                </div>
                <div className="text-left shrink-0">
                  <span className="text-[11px] font-mono font-black text-primary block" dir="ltr">
                    {toFaDigits(sec.exam.date)}
                  </span>
                  {sec.exam.startMin !== null && (
                    <span className="text-[10px] font-mono text-neutral flex items-center gap-0.5 justify-end" dir="ltr">
                      <Clock className="w-2.5 h-2.5" />
                      {toFaDigits(`${minutesToTime(sec.exam.startMin)}-${minutesToTime(sec.exam.endMin)}`)}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
