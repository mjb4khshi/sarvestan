import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';
import {
  QrCode,
  Upload,
  ShieldCheck,
  Download,
  Smartphone,
  HelpCircle,
  X,
  Monitor,
  Share,
  ChevronLeft,
  Sparkles,
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { useSarvestanData } from '../hooks/useSarvestanData';
import { applyBundleToStorage } from '../services/dataTransfer';
import WebQrScannerModal from './WebQrScannerModal';
import FreeProfileWizardModal from './FreeProfileWizardModal';

export default function WebConnectGate({ onDataLoaded, forceShow = false }) {
  const { live, profile } = useSarvestanData();
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [isGuideOpen, setIsGuideOpen] = useState(false);
  const [showFreeWizard, setShowFreeWizard] = useState(false);
  const [guideTab, setGuideTab] = useState('desktop'); // 'desktop' | 'android'
  const [isUploading, setIsUploading] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);
  const [canInstallPwa, setCanInstallPwa] = useState(Boolean(typeof window !== 'undefined' && window.__pwaInstallPrompt));
  const [isIosDevice, setIsIosDevice] = useState(false);
  const fileInputRef = useRef(null);

  useEffect(() => {
    const handlePwaReady = () => setCanInstallPwa(true);
    window.addEventListener('pwa-installable', handlePwaReady);

    if (typeof navigator !== 'undefined' && /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream) {
      // Check if already in standalone mode
      const isStandalone = window.navigator.standalone || window.matchMedia('(display-mode: standalone)').matches;
      if (!isStandalone) {
        setIsIosDevice(true);
      }
    }

    return () => window.removeEventListener('pwa-installable', handlePwaReady);
  }, []);

  useEffect(() => {
    if (!isGuideOpen) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setIsGuideOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isGuideOpen]);

  const handleInstallPwa = async () => {
    if (window.__pwaInstallPrompt) {
      window.__pwaInstallPrompt.prompt();
      try {
        const choice = await window.__pwaInstallPrompt.userChoice;
        if (choice.outcome === 'accepted') {
          window.__pwaInstallPrompt = null;
          setCanInstallPwa(false);
        }
      } catch {}
    }
  };

  // If already logged in with live data, don't show gate
  const isDismissed = !forceShow && Boolean(live || profile?.isLoggedIn);
  useBodyScrollLock(!isDismissed);
  if (isDismissed) return null;

  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      setIsUploading(true);
      setErrorMsg(null);
      const text = await file.text();
      const bundle = JSON.parse(text);
      await applyBundleToStorage(bundle);
      try {
        confetti({ particleCount: 70, spread: 60, origin: { y: 0.6 } });
      } catch {}
      if (onDataLoaded) onDataLoaded(bundle);
    } catch (err) {
      setErrorMsg('فایل انتخاب‌شده معتبر نیست: ' + (err.message || err));
    } finally {
      setIsUploading(false);
    }
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-base/95 overflow-y-auto" dir="rtl">
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        className="w-full max-w-md rounded-3xl bg-base border border-base-500/40 p-6 sm:p-7 shadow-2xl text-right my-auto space-y-4"
      >
        {/* Brand Icon & Heading */}
        <div className="flex flex-col items-center text-center">
          <div className="w-16 h-16 rounded-3xl bg-base-500/15 border border-base-500/40 shadow-md flex items-center justify-center mb-3.5 p-2.5">
            <img src="./sarv-logo.png" alt="سروستان" className="w-10 h-10 object-contain" />
          </div>
          <h2 className="text-xl sm:text-2xl font-black text-base-content">
            سروستان | نسخه وب و آیفون
          </h2>
          <p className="text-xs text-neutral mt-1 max-w-xs leading-relaxed">
            داشبورد مدرن، برنامه هفتگی و کارنامه بدون نیاز به سرور واسط و ۱۰۰٪ آفلاین
          </p>
        </div>

        {errorMsg && (
          <div className="p-3 rounded-2xl bg-warn/15 border border-warn/30 text-xs text-neutral leading-relaxed">
            {errorMsg}
          </div>
        )}

        {typeof window !== 'undefined' && window.isSecureContext === false && (
          <div className="p-3 rounded-2xl bg-warn/15 border border-warn/30 text-[11.5px] text-neutral leading-relaxed">
            توجه: روی آدرس‌های HTTP شبکه محلی (غیر HTTPS)، مرورگرها دسترسی به دوربین و نصب خودکار PWA را مسدود می‌کنند. برای اتصال می‌توانید از <strong>بارگذاری فایل پشتیبان (JSON)</strong> استفاده فرمایید.
          </div>
        )}

        {/* PWA Install Action (Chrome / Edge / Android) */}
        {canInstallPwa && (
          <button
            type="button"
            onClick={handleInstallPwa}
            className="w-full p-3.5 rounded-2xl bg-base-500/25 hover:bg-base-500/35 border border-base-500/50 flex items-center justify-between transition-all cursor-pointer shadow-sm active:scale-[0.98] group"
          >
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white grid place-items-center shrink-0 shadow-sm group-hover:scale-105 transition-transform">
                <Download className="w-4.5 h-4.5" />
              </div>
              <div className="text-right">
                <div className="font-bold text-[13px] text-base-content">نصب به عنوان وب‌اپلیکیشن (PWA)</div>
                <div className="text-[11px] text-neutral mt-0.5 font-normal">افزودن به صفحه اصلی و اجرای تمام‌صفحه</div>
              </div>
            </div>
            <span className="text-[11px] px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold shadow-xs transition-colors">
              نصب
            </span>
          </button>
        )}

        {/* iOS Safari Add to Home Screen Tip */}
        {isIosDevice && (
          <div className="p-3.5 rounded-2xl bg-base-500/15 border border-base-500/35 flex items-start gap-2.5 text-[11px] text-neutral leading-relaxed">
            <Smartphone className="w-4.5 h-4.5 text-emerald-600 shrink-0 mt-0.5" />
            <div>
              <strong className="text-base-content font-bold">راهنمای نصب در آیفون:</strong> در مرورگر سافاری روی دکمه <span className="font-bold text-base-content">Share</span> (مربع با فلش رو به بالا) بزنید و گزینه <span className="font-bold text-base-content">«Add to Home Screen»</span> را انتخاب کنید تا برنامه روی صفحه اصلی گوشی اضافه شود.
            </div>
          </div>
        )}

        {/* Actions */}
        <div className="space-y-3">
          <button
            type="button"
            onClick={() => setIsScannerOpen(true)}
            className="w-full p-4 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-sm flex items-center justify-between shadow-lg shadow-emerald-600/20 transition-all cursor-pointer group"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-base-content/15 flex items-center justify-center group-hover:scale-105 transition-transform">
                <QrCode className="w-5 h-5 text-white" />
              </div>
              <div className="text-right">
                <div className="font-bold">اسکن QR متحرک</div>
                <div className="text-[11px] opacity-90 font-medium">از روی نسخه ویندوز یا گوشی اندروید</div>
              </div>
            </div>
            <span className="text-xs px-2.5 py-1 rounded-full bg-base-content/15 font-mono font-bold">
              دوربین
            </span>
          </button>

          {/* Primary Action 2: JSON File Upload */}
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={handleFileUpload}
          />
          <button
            type="button"
            disabled={isUploading}
            onClick={() => fileInputRef.current?.click()}
            className="w-full p-4 rounded-2xl bg-slate-100/90 dark:bg-base-500/20 hover:bg-slate-200 dark:hover:bg-base-500/35 border border-base-500/30 text-base-content font-bold text-sm flex items-center justify-between transition-all cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-base-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                <Upload className="w-5 h-5" />
              </div>
              <div className="text-right">
                <div>بارگذاری فایل پشتیبان</div>
                <div className="text-[11px] text-neutral font-medium">فایل JSON خروجی گرفته‌شده</div>
              </div>
            </div>
            <span className="text-xs text-neutral font-mono font-bold px-2 py-0.5 rounded bg-base-500/20">
              .json
            </span>
          </button>

          {/* Action 3: Free / Manual Offline Profile */}
          <button
            type="button"
            onClick={() => setShowFreeWizard(true)}
            className="w-full p-4 rounded-2xl bg-base-500/15 hover:bg-primary-soft/50 border border-base-500/30 hover:border-primary/40 text-base-content font-bold text-sm flex items-center justify-between transition-all cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-primary-soft text-primary flex items-center justify-center shrink-0">
                <Sparkles className="w-5 h-5" />
              </div>
              <div className="text-right">
                <div>پروفایل آزاد (ورود دستی)</div>
                <div className="text-[11px] text-neutral font-medium">نیاز به ورود اطلاعات به‌صورت دستی (بدون اتصال به دانشگاه)</div>
              </div>
            </div>
            <span className="text-[10.5px] text-primary font-bold px-2 py-0.5 rounded-lg bg-primary-soft shrink-0">
              آفلاین
            </span>
          </button>

          {/* دکمه باز کردن دیالوگ راهنمای ورود */}
          <button
            type="button"
            onClick={() => setIsGuideOpen(true)}
            className="w-full px-4 py-3 rounded-2xl bg-emerald-500/10 hover:bg-emerald-500/15 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 font-bold text-xs sm:text-[13px] flex items-center justify-between transition-all cursor-pointer active:scale-[0.99]"
          >
            <span className="flex items-center gap-2">
              <HelpCircle className="w-4 h-4 shrink-0" />
              <span>چطور وارد نسخه وب و آیفون بشم؟ (راهنمای گام‌به‌گام)</span>
            </span>
            <ChevronLeft className="w-4 h-4 shrink-0 opacity-75" />
          </button>
        </div>

        {/* Security notice */}
        <div className="pt-2 border-t border-base-500/20 flex flex-col items-center gap-1.5">
          <div className="flex items-center gap-1.5 text-[11px] text-neutral/70">
            <ShieldCheck className="w-3.5 h-3.5 text-success" />
            <span>۱۰۰٪ امن و آفلاین — بدون دخالت سرور واسط (Zero MITM)</span>
          </div>
        </div>
      </motion.div>

      {/* دیالوگ راهنمای گام‌به‌گام ورود به نسخه وب و آیفون */}
      <AnimatePresence>
        {isGuideOpen && (
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="راهنمای اتصال به نسخه وب و آیفون سروستان"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={(e) => {
              if (e.target === e.currentTarget) setIsGuideOpen(false);
            }}
            className="fixed inset-0 z-[70] bg-black/65 backdrop-blur-sm p-3 sm:p-5 flex items-end sm:items-center justify-center"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 16 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              className="w-full max-w-lg max-h-[88dvh] rounded-3xl bg-base border border-base-500/40 shadow-2xl flex flex-col overflow-hidden text-right"
            >
              {/* هدر دیالوگ */}
              <div className="shrink-0 px-5 py-4 border-b border-base-500/25 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 grid place-items-center shrink-0">
                    <HelpCircle className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm sm:text-[16px] font-black text-base-content">
                      راهنمای اتصال نسخه وب و آیفون
                    </h3>
                    <p className="text-[11px] text-neutral">
                      در کمتر از ۱ دقیقه داده‌هایت را منتقل کن
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsGuideOpen(false)}
                  aria-label="بستن راهنما"
                  className="p-2 rounded-xl bg-base-500/15 hover:bg-base-500/25 text-neutral hover:text-base-content transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* بدنه اسکرول‌پذیر */}
              <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-4">
                {/* توضیح شفاف چرا فرم رمز ندارد */}
                <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 text-xs text-base-content leading-relaxed space-y-1">
                  <div className="font-black text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 shrink-0" />
                    <span>چرا اینجا نام کاربری و رمز عبور نمی‌گیرد؟</span>
                  </div>
                  <p className="text-[11.5px] text-neutral leading-relaxed">
                    سروستان هیچ سرور واسطه‌ای ندارد و مرورگرها اجازه اتصال مستقیم وب‌سایت به سامانه دانشگاه را نمی‌دهند. به همین دلیل اطلاعاتت را یک‌بار از طریق <strong>اپلیکیشن ویندوز (رومیزی)</strong> یا <strong>اپ اندروید</strong> می‌گیری و با QR یا فایل JSON به اینجا منتقل می‌کنی. اگر هم دانشگاهت هنوز پشتیبانی نمی‌شود، می‌توانی با <strong>پروفایل آزاد</strong> داده‌هایت را به‌صورت دستی و آفلاین وارد کنی.
                  </p>
                </div>

                {/* انتخاب روش انتقال */}
                <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-base-500/15 border border-base-500/25">
                  <button
                    type="button"
                    onClick={() => setGuideTab('desktop')}
                    className={`py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                      guideTab === 'desktop'
                        ? 'bg-emerald-600 text-white shadow-sm'
                        : 'text-neutral hover:text-base-content'
                    }`}
                  >
                    <Monitor className="w-3.5 h-3.5" />
                    <span>از اپ ویندوز</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setGuideTab('android')}
                    className={`py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                      guideTab === 'android'
                        ? 'bg-emerald-600 text-white shadow-sm'
                        : 'text-neutral hover:text-base-content'
                    }`}
                  >
                    <Smartphone className="w-3.5 h-3.5" />
                    <span>از اپ اندروید</span>
                  </button>
                </div>

                {/* قدم‌های شماره‌دار */}
                {guideTab === 'desktop' ? (
                  <ol className="space-y-2.5 text-xs">
                    {[
                      {
                        step: '۱',
                        title: 'نصب اپلیکیشن ویندوز سروستان',
                        desc: 'نسخه ویندوز سروستان را از صفحه ریلیزها نصب کن و یک‌بار وارد سامانه دانشگاهت (بهستان یا گلستان) شو تا برنامه و کارنامه‌ات خودکار همگام شوند.',
                      },
                      {
                        step: '۲',
                        title: 'ساخت QR یا خروجی فایل JSON',
                        desc: 'در اپلیکیشن ویندوز به تب «بیشتر ← انتقال داده (QR / JSON)» برو تا کد QR متحرک نمایش داده شود یا فایل پشتیبان .json را ذخیره کنی.',
                      },
                      {
                        step: '۳',
                        title: 'اسکن یا بارگذاری در همین صفحه',
                        desc: 'در همین صفحه روی «اسکن QR متحرک» بزن و دوربین را روبه‌روی صفحه کامپیوتر بگیر، یا فایل JSON را بارگذاری کن.',
                      },
                    ].map((item) => (
                      <li
                        key={item.step}
                        className="p-3 rounded-2xl bg-base-500/10 border border-base-500/25 flex items-start gap-3"
                      >
                        <span className="w-6 h-6 rounded-full bg-emerald-600 text-white font-black text-xs grid place-items-center shrink-0 mt-0.5">
                          {item.step}
                        </span>
                        <div className="space-y-0.5">
                          <div className="font-extrabold text-base-content">{item.title}</div>
                          <p className="text-[11.5px] text-neutral leading-relaxed">{item.desc}</p>
                        </div>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <ol className="space-y-2.5 text-xs">
                    {[
                      {
                        step: '۱',
                        title: 'همگام‌سازی در اپلیکیشن اندروید',
                        desc: 'در نسخه اندروید سروستان وارد حساب دانشگاهی خود شو و مطمئن شو برنامه هفتگی و نمراتت همگام شده‌اند.',
                      },
                      {
                        step: '۲',
                        title: 'باز کردن بخش انتقال داده',
                        desc: 'به تب «بیشتر ← انتقال داده (QR / JSON)» برو تا کد QR متحرک ساخته شود یا فایل پشتیبان .json را ذخیره کنی.',
                      },
                      {
                        step: '۳',
                        title: 'اسکن با دوربین یا آپلود فایل',
                        desc: 'دکمه «اسکن QR متحرک» همین صفحه را بزن و گوشی را روبه‌روی QR بگیر، یا فایل .json را در این دستگاه بارگذاری کن.',
                      },
                    ].map((item) => (
                      <li
                        key={item.step}
                        className="p-3 rounded-2xl bg-base-500/10 border border-base-500/25 flex items-start gap-3"
                      >
                        <span className="w-6 h-6 rounded-full bg-emerald-600 text-white font-black text-xs grid place-items-center shrink-0 mt-0.5">
                          {item.step}
                        </span>
                        <div className="space-y-0.5">
                          <div className="font-extrabold text-base-content">{item.title}</div>
                          <p className="text-[11.5px] text-neutral leading-relaxed">{item.desc}</p>
                        </div>
                      </li>
                    ))}
                  </ol>
                )}

                {/* توضیح حالت پروفایل آزاد (آفلاین) */}
                <div className="p-3.5 rounded-2xl bg-primary-soft/50 border border-primary/25 text-xs space-y-2">
                  <div className="flex items-center gap-1.5 font-black text-primary">
                    <Sparkles className="w-4 h-4 shrink-0" />
                    <span>پروفایل آزاد (ورود دستی و کاملاً آفلاین)</span>
                  </div>
                  <p className="text-[11.5px] text-neutral leading-relaxed">
                    اگر دانشگاهت هنوز در لیست اتصال خودکار نیست یا نمی‌خواهی به سامانه وصل شوی، با «پروفایل آزاد» می‌توانی مشخصات دانشجویی، نام دانشگاه، برنامه هفتگی و حتی ترم‌ها و نمرات کارنامه را به‌صورت دستی وارد کنی و هر زمان خواستی بعداً به دانشگاه متصل شوی.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setIsGuideOpen(false);
                      setShowFreeWizard(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-primary text-white text-[11px] font-bold hover:opacity-90 transition-opacity cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>ساخت پروفایل آزاد</span>
                  </button>
                </div>

                {/* نکته نصب روی آیفون */}
                <div className="p-3 rounded-2xl bg-base-500/10 border border-base-500/25 flex items-start gap-2.5 text-[11px] text-neutral leading-relaxed">
                  <Share className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <div>
                    <strong className="text-base-content font-bold">نکته برای کاربران آیفون:</strong>{' '}
                    برای اینکه سروستان مثل اپلیکیشن بومی تمام‌صفحه باز شود، در سافاری دکمه <strong className="text-base-content">Share</strong> و سپس <strong className="text-base-content">Add to Home Screen</strong> را بزن.
                  </div>
                </div>
              </div>

              {/* فوتر با دکمه‌های اقدام سریع */}
              <div className="shrink-0 p-4 border-t border-base-500/25 bg-base flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setIsGuideOpen(false);
                    setIsScannerOpen(true);
                  }}
                  className="flex-1 py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black flex items-center justify-center gap-1.5 shadow-sm transition-colors cursor-pointer"
                >
                  <QrCode className="w-4 h-4" />
                  <span>شروع اسکن QR</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsGuideOpen(false);
                    fileInputRef.current?.click();
                  }}
                  className="flex-1 py-2.5 px-3 rounded-xl bg-base-500/15 hover:bg-base-500/25 border border-base-500/30 text-base-content text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Upload className="w-4 h-4" />
                  <span>انتخاب فایل JSON</span>
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* QR Scanner Modal */}
      <WebQrScannerModal
        isOpen={isScannerOpen}
        onClose={() => setIsScannerOpen(false)}
        onSuccess={(bundle) => {
          if (onDataLoaded) onDataLoaded(bundle);
        }}
      />

      {/* Free Profile Wizard Modal */}
      {showFreeWizard && (
        <FreeProfileWizardModal
          mode="create"
          onClose={() => setShowFreeWizard(false)}
          onComplete={() => {
            setShowFreeWizard(false);
            try {
              confetti({ particleCount: 70, spread: 60, origin: { y: 0.6 } });
            } catch {}
            if (onDataLoaded) onDataLoaded({ manual: true });
          }}
        />
      )}
    </div>,
    document.body,
  );
}
