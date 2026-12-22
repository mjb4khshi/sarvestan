import { useEffect, useState } from 'react';
import { motion, LayoutGroup } from 'framer-motion';
import {
  CalendarDays,
  Award,
  Timer,
  LayoutGrid,
  LayoutDashboard,
  Palette,
  Bell,
  Search,
  Eye,
  EyeOff,
  Minus,
  Square,
  Copy,
  X,
  PanelRightClose,
  PanelRightOpen,
  RefreshCw,
  QrCode,
  Smartphone,
  BookOpen,
  CreditCard,
  Pin,
  PinOff,
} from 'lucide-react';
import { usePrivacyMode } from '../services/privacyMode';
import { useSarvestanData } from '../hooks/useSarvestanData';
import { getLocalNotes, getSnapshot } from '../services/behestan/store';
import { toFaDigits } from '../utils/faDigits';
import { getSelectedUniversity, getUniversityName } from '../services/behestan/session';
import { useAppIcon } from '../services/appIcon';
import { isTauriDesktop } from '../services/behestan/nativeHttp';
import { runFullSync } from '../services/behestan/sync';
import {
  startDesktopNotificationTicker,
  getDesktopAutostart,
  setDesktopAutostart,
} from '../services/desktopNative';
import SarvSwitch from './SarvSwitch';

const NAV_ITEMS = [
  { id: 'home', label: 'میزکار', shortcut: '۱', Icon: LayoutDashboard, activeColor: 'text-primary' },
  { id: 'schedule', label: 'برنامه هفتگی', shortcut: '۲', Icon: CalendarDays, activeColor: 'text-secondary' },
  { id: 'grades', label: 'کارنامه و نمرات', shortcut: '۳', Icon: Award, activeColor: 'text-info' },
  { id: 'study', label: 'مطالعه و پلنر', shortcut: '۴', Icon: Timer, activeColor: 'text-warn' },
  { id: 'more', label: 'سایر خدمات', shortcut: '۵', Icon: LayoutGrid, activeColor: 'text-accent' },
];

function getDesktopOs() {
  if (typeof navigator === 'undefined') return 'other';
  const ua = `${navigator.userAgentData?.platform || ''} ${navigator.platform || ''} ${navigator.userAgent || ''}`;
  if (/mac|darwin/i.test(ua)) return 'mac';
  if (/win/i.test(ua)) return 'windows';
  return 'other';
}

/**
 * نوار عنوان اختصاصی دسکتاپ (Frameless در ویندوز / Overlay بومی در مک)
 * فقط روی محیط دسکتاپ Tauri نمایش داده می‌شود؛ قابلیت درگ پنجره، جستجوی سریع و کنترل‌های پنجره دارد.
 */
export function DesktopTitleBar({ onOpenSearch }) {
  const inTauri = isTauriDesktop();
  const isMac = getDesktopOs() === 'mac';
  const [maximized, setMaximized] = useState(false);
  const [pinned, setPinned] = useState(false);
  const { currentIcon } = useAppIcon();
  useSarvestanData();
  const uniName = getUniversityName(getSelectedUniversity());

  useEffect(() => {
    if (!inTauri) return;
    startDesktopNotificationTicker();
    let unlisten;
    (async () => {
      try {
        const { getCurrentWindow } = await import('@tauri-apps/api/window');
        const win = getCurrentWindow();
        setMaximized(await win.isMaximized());
        setPinned(await win.isAlwaysOnTop());
        unlisten = await win.onResized(async () => {
          try {
            setMaximized(await win.isMaximized());
          } catch {}
        });
      } catch {}
    })();
    return () => {
      if (typeof unlisten === 'function') unlisten();
    };
  }, [inTauri]);

  if (!inTauri) return null;

  const winAction = async (fn) => {
    try {
      const { getCurrentWindow } = await import('@tauri-apps/api/window');
      const win = getCurrentWindow();
      if (fn === 'min') await win.minimize();
      else if (fn === 'max') {
        await win.toggleMaximize();
        setMaximized(await win.isMaximized());
      } else if (fn === 'pin') {
        const next = !pinned;
        await win.setAlwaysOnTop(next);
        setPinned(next);
      } else if (fn === 'close') await win.hide();
    } catch {}
  };

  return (
    <header
      dir="rtl"
      data-tauri-drag-region
      className={`h-10 shrink-0 flex items-center justify-between bg-base/95 border-b border-base-500/40 select-none z-[120] ${
        isMac ? 'pr-3 pl-20' : 'px-3'
      }`}
    >
      {/* راست: هویت سروستان و دانشگاه */}
      <div data-tauri-drag-region className="flex items-center gap-2 min-w-0">
        <svg
          viewBox="0 0 1080 1080"
          className="w-4 h-4 shrink-0"
          style={{ fill: currentIcon?.leaf || 'var(--color-primary, #10b981)' }}
        >
          <path d="M540,167.08 C540,167.08 213.25,912.92 540,912.92 C866.75,912.92 540,167.08 540,167.08 Z" />
        </svg>
        <span data-tauri-drag-region className="text-[12px] font-black text-base-content">
          سروستان
        </span>
        <span className="text-[9.5px] font-bold px-1.5 py-0.5 rounded-md bg-primary/15 text-primary">
          رومیزی
        </span>
        <span data-tauri-drag-region className="text-[10.5px] text-neutral truncate hidden sm:inline">
          · {uniName}
        </span>
      </div>

      {/* وسط: نوار جستجوی سریع (Ctrl+K) */}
      <button
        type="button"
        onClick={onOpenSearch}
        className="hidden md:flex items-center justify-between gap-4 w-72 h-7 px-3 rounded-lg bg-base-500/20 hover:bg-base-500/35 border border-base-500/30 text-neutral hover:text-base-content transition-colors cursor-pointer"
      >
        <span className="flex items-center gap-1.5 text-[11px]">
          <Search className="w-3.5 h-3.5" />
          جستجو در دروس، چارت، ابزارها...
        </span>
        <kbd className="text-[9.5px] font-mono px-1.5 py-0.5 rounded bg-base-500/30 text-neutral">
          {isMac ? '⌘K' : 'Ctrl+K'}
        </kbd>
      </button>

      {/* چپ: دکمه‌های کنترل پنجره (در مک دکمه‌های بومی Traffic Lights نمایش داده می‌شوند) */}
      {isMac ? (
        <div dir="ltr" className="flex items-center h-full">
          <button
            type="button"
            onClick={() => winAction('pin')}
            title={pinned ? 'برداشتن سنجاق پنجره' : 'سنجاق کردن پنجره (همیشه روی همه)'}
            aria-label={pinned ? 'برداشتن سنجاق پنجره' : 'سنجاق کردن پنجره'}
            className={`w-8 h-7 rounded-lg grid place-items-center transition-colors cursor-pointer ${
              pinned
                ? 'bg-primary/15 text-primary'
                : 'text-neutral hover:bg-base-500/30 hover:text-base-content'
            }`}
          >
            {pinned ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
          </button>
        </div>
      ) : (
        <div dir="ltr" className="flex items-center -ml-3 h-full">
        <button
          type="button"
          onClick={() => winAction('close')}
          aria-label="بستن"
          className="w-11 h-full grid place-items-center text-neutral hover:bg-danger hover:text-white transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => winAction('max')}
          aria-label={maximized ? 'بازگردانی اندازه' : 'بزرگ‌نمایی'}
          className="w-11 h-full grid place-items-center text-neutral hover:bg-base-500/30 hover:text-base-content transition-colors"
        >
          {maximized ? <Copy className="w-3.5 h-3.5" /> : <Square className="w-3.5 h-3.5" />}
        </button>
        <button
          type="button"
          onClick={() => winAction('min')}
          aria-label="کمینه کردن"
          className="w-11 h-full grid place-items-center text-neutral hover:bg-base-500/30 hover:text-base-content transition-colors"
        >
          <Minus className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => winAction('pin')}
          title={pinned ? 'لغو پین بالای پنجره‌ها' : 'پین روی همهٔ پنجره‌ها (Always on Top)'}
          aria-label="پین بالای پنجره‌ها"
          className={`w-10 h-full grid place-items-center transition-colors cursor-pointer ${
            pinned
              ? 'bg-primary/20 text-primary hover:bg-primary/30'
              : 'text-neutral hover:bg-base-500/30 hover:text-base-content'
          }`}
        >
          {pinned ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
        </button>
      </div>
      )}
    </header>
  );
}

/**
 * هدر فضای کاری دسکتاپ (بالای محتوای اصلی در نمایشگرهای lg+)
 * حس اپ بومی ویندوز ۱۱: عنوان صفحه + دسترسی سریع چارت، مالی، جستجو و انتقال به آیفون/وب
 */
export function DesktopWorkspaceHeader({ title, onOpenSearch, onOpenExport, onNavigate }) {
  useSarvestanData();
  const uniName = getUniversityName(getSelectedUniversity());

  return (
    <div
      dir="rtl"
      className="hidden lg:flex sticky top-0 z-30 bg-base/95 backdrop-blur-md items-center justify-between gap-4 -mx-7 px-7 -mt-5 pt-5 pb-4 mb-2 border-b border-base-500/25"
    >
      <div className="min-w-0">
        <h1 className="text-[20px] font-black text-base-content tracking-tight truncate">
          {title || 'میزکار'}
        </h1>
        <p className="text-[11px] text-neutral mt-0.5 truncate">{uniName}</p>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={() => onNavigate?.('chart')}
          className="h-9 px-3 rounded-xl bg-base-500/15 hover:bg-base-500/30 border border-base-500/30 text-base-content text-[11.5px] font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
        >
          <BookOpen className="w-4 h-4 text-accent" />
          چارت درسی
        </button>
        <button
          type="button"
          onClick={() => onNavigate?.('finance')}
          className="h-9 px-3 rounded-xl bg-base-500/15 hover:bg-base-500/30 border border-base-500/30 text-base-content text-[11.5px] font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
        >
          <CreditCard className="w-4 h-4 text-success" />
          امور مالی
        </button>
        <button
          type="button"
          onClick={onOpenExport}
          className="h-9 px-3.5 rounded-xl bg-info/15 hover:bg-info/25 border border-info/30 text-info text-[11.5px] font-black flex items-center gap-1.5 transition-colors cursor-pointer"
        >
          <QrCode className="w-4 h-4" />
          انتقال به آیفون / وب
        </button>
      </div>
    </div>
  );
}

/**
 * سایدبار تمام‌قد و قابل جمع‌شدن دسکتاپ (lg به بالا)
 */
export function DesktopSidebar({ active, onChange, onOpenExport }) {
  const [collapsed, setCollapsed] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [autostartOn, setAutostartOn] = useState(false);
  const inTauri = isTauriDesktop();
  const { workflows } = useSarvestanData();
  const profile = getSnapshot()?.profile || {};
  const studentName = (profile.fullName && profile.fullName !== 'ـ') ? profile.fullName : 'دانشجو';
  const studentPhoto = profile.photo || null;
  const studentInitial = studentName.trim().charAt(0) || 'د';
  const { currentIcon } = useAppIcon();
  const [privacyOn, setPrivacyOn] = usePrivacyMode();
  const unread = Math.min(9, (workflows || []).length + getLocalNotes().length);
  const uniName = getUniversityName(getSelectedUniversity());

  useEffect(() => {
    if (!inTauri) return;
    getDesktopAutostart().then(setAutostartOn).catch(() => {});
  }, [inTauri]);

  const handleToggleAutostart = async (next) => {
    setAutostartOn(next);
    const actual = await setDesktopAutostart(next);
    setAutostartOn(actual);
  };

  const handleQuickSync = async () => {
    if (syncing) return;
    setSyncing(true);
    try {
      await runFullSync({ force: true });
    } catch {}
    setTimeout(() => setSyncing(false), 600);
  };

  return (
    <aside
      dir="rtl"
      aria-label="ناوبری دسکتاپ"
      className={`hidden lg:flex flex-col shrink-0 bg-base-500/10 border-l border-base-500/35 transition-[width] duration-200 select-none ${
        collapsed ? 'w-[72px]' : 'w-60'
      }`}
    >
      {/* هدر سایدبار: پروفایل کاربر (عکس + نام + دانشگاه) */}
      <div className="flex items-center justify-between gap-2 px-3.5 pt-4 pb-3 border-b border-base-500/25">
        {!collapsed && (
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="relative w-9 h-9 rounded-xl overflow-hidden bg-primary/15 text-primary border border-primary/25 grid place-items-center shrink-0 shadow-xs">
              {studentPhoto ? (
                <img
                  src={studentPhoto}
                  alt={studentName}
                  className={`w-full h-full object-cover transition-all ${privacyOn ? 'blur-md scale-110' : ''}`}
                />
              ) : (
                <span className="text-[14px] font-black">{studentInitial}</span>
              )}
            </div>
            <div className="min-w-0">
              <div
                className={`text-[12.5px] font-black text-base-content truncate leading-tight transition-all ${
                  privacyOn ? 'blur-xs select-none' : ''
                }`}
              >
                {studentName}
              </div>
              <div className="text-[10px] text-neutral truncate mt-0.5">{uniName}</div>
            </div>
          </div>
        )}
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          title={collapsed ? 'باز کردن منو' : 'جمع کردن منو'}
          className={`w-8 h-8 rounded-xl bg-base-500/20 hover:bg-base-500/40 text-neutral hover:text-base-content grid place-items-center transition-colors cursor-pointer shrink-0 ${
            collapsed ? 'mx-auto' : ''
          }`}
        >
          {collapsed ? <PanelRightOpen className="w-4 h-4" /> : <PanelRightClose className="w-4 h-4" />}
        </button>
      </div>

      {/* لیست تب‌های اصلی */}
      <nav className="flex-1 p-2.5 space-y-1 overflow-y-auto">
        <LayoutGroup id="sarvDesktopNav">
          {NAV_ITEMS.map(({ id, label, shortcut, Icon, activeColor }) => {
            const isActive = active === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onChange(id)}
                title={collapsed ? label : undefined}
                aria-current={isActive ? 'page' : undefined}
                className={`relative w-full h-11 flex items-center ${
                  collapsed ? 'justify-center px-0' : 'justify-between px-3'
                } rounded-xl transition-colors cursor-pointer outline-none ${
                  isActive ? 'font-bold text-base-content' : 'text-neutral hover:text-base-content hover:bg-base-500/15'
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId="desktopSidePill"
                    className="absolute inset-0 rounded-xl bg-base-500/30 border border-base-500/45 shadow-xs z-0"
                    transition={{ type: 'tween', duration: 0.18, ease: [0.2, 0.8, 0.2, 1] }}
                  />
                )}
                <span className="relative z-10 flex items-center gap-3 min-w-0">
                  <Icon
                    className={`w-5 h-5 shrink-0 ${isActive ? `${activeColor} stroke-[2.3]` : 'stroke-[1.8]'}`}
                  />
                  {!collapsed && <span className="text-[12.5px] truncate">{label}</span>}
                </span>
                {!collapsed && (
                  <span className="relative z-10 flex items-center gap-1.5">
                    {isActive ? (
                      <span className={`w-1.5 h-1.5 rounded-full bg-current ${activeColor}`} />
                    ) : (
                      <span className="text-[10px] text-neutral/50 font-mono">Alt+{shortcut}</span>
                    )}
                  </span>
                )}
              </button>
            );
          })}
        </LayoutGroup>
      </nav>

      {/* ابزارهای سریع پایین سایدبار */}
      <div className="p-2.5 border-t border-base-500/25 space-y-2">
        {/* دکمه ویژه و مشخص انتقال داده برای آیفون و نسخه وب */}
        <button
          type="button"
          onClick={onOpenExport}
          title="انتقال داده‌ها به آیفون و نسخه وب (QR)"
          className={`w-full rounded-xl bg-gradient-to-l from-info/20 via-primary/15 to-secondary/15 hover:from-info/30 hover:to-secondary/25 border border-info/35 text-base-content transition-all cursor-pointer ${
            collapsed ? 'h-10 grid place-items-center' : 'px-3 py-2.5 flex items-center gap-2.5 text-right'
          }`}
        >
          <span className="w-8 h-8 rounded-lg bg-info/20 text-info grid place-items-center shrink-0">
            <Smartphone className="w-4 h-4" />
          </span>
          {!collapsed && (
            <span className="min-w-0 flex-1">
              <span className="block text-[11.5px] font-black text-base-content leading-tight truncate">
                انتقال به آیفون و وب
              </span>
              <span className="block text-[9.5px] text-neutral mt-0.5 truncate">
                اسکن QR بدون نیاز به ورود مجدد
              </span>
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={handleQuickSync}
          disabled={syncing}
          title="همگام‌سازی فوری"
          className={`w-full h-9 rounded-xl bg-primary/15 hover:bg-primary/25 text-primary border border-primary/25 flex items-center justify-center gap-2 text-[11.5px] font-bold transition-colors cursor-pointer ${
            syncing ? 'opacity-70' : ''
          }`}
        >
          <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />
          {!collapsed && <span>{syncing ? 'در حال سنک...' : 'به‌روزرسانی زنده'}</span>}
        </button>

        {inTauri && !collapsed && (
          <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-base-500/15 border border-base-500/25">
            <span className="text-[11px] font-bold text-base-content truncate">
              {getDesktopOs() === 'mac'
                ? 'اجرا با شروع مک'
                : getDesktopOs() === 'windows'
                ? 'اجرا با شروع ویندوز'
                : 'اجرا با شروع سیستم'}
            </span>
            <SarvSwitch
              size="sm"
              checked={autostartOn}
              onChange={handleToggleAutostart}
              aria-label="اجرای خودکار با روشن شدن سیستم"
            />
          </div>
        )}

        <div className={`grid ${collapsed ? 'grid-cols-1 gap-1.5' : 'grid-cols-3 gap-1.5'}`}>
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent('sarvestan-open-theme-picker'))}
            title="تغییر تم"
            className="h-9 rounded-xl bg-base-500/20 hover:bg-base-500/35 text-neutral hover:text-base-content flex items-center justify-center transition-colors cursor-pointer"
          >
            <Palette className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent('sarvestan-open-notifications'))}
            title="اعلانات"
            className="relative h-9 rounded-xl bg-base-500/20 hover:bg-base-500/35 text-neutral hover:text-base-content flex items-center justify-center transition-colors cursor-pointer"
          >
            <Bell className="w-4 h-4" />
            {unread > 0 && (
              <span className="absolute top-1.5 right-2 w-2 h-2 rounded-full bg-danger" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setPrivacyOn(!privacyOn)}
            title={privacyOn ? 'خروج از حالت محرمانه' : 'حالت محرمانه (تار کردن نمرات)'}
            className={`h-9 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
              privacyOn
                ? 'bg-warn/20 text-warn'
                : 'bg-base-500/20 hover:bg-base-500/35 text-neutral hover:text-base-content'
            }`}
          >
            {privacyOn ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        </div>
      </div>
    </aside>
  );
}
