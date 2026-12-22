import { useEffect, useRef, useState, useSyncExternalStore, lazy, Suspense } from 'react';
import { AnimatePresence, motion, MotionConfig } from 'framer-motion';
import { FEATURES } from './constants/features';
import { extractVahedaShareTokenFromUrl } from './vaheda/engine/shareLink';
import { fetchOfferedCourses102 } from './services/behestan/client';

const VahedaApp = lazy(() => import('./vaheda/VahedaApp'));
const YaldaFalPage = lazy(() => import('./components/YaldaFalPage'));
const ScheduleScreen = lazy(() => import('./screens/ScheduleScreen'));
const GradesScreen = lazy(() => import('./screens/GradesScreen'));
const StudyScreen = lazy(() => import('./screens/StudyScreen'));
const MoreScreen = lazy(() => import('./screens/MoreScreen'));
const CurriculumChartModal = lazy(() => import('./components/CurriculumChartModal'));
const FinanceModal = lazy(() => import('./components/FinanceModal'));
const StoryPreviewScreen = lazy(() => import('./screens/StoryPreviewScreen'));
const WidgetPreviewScreen = lazy(() => import('./screens/WidgetPreviewScreen'));
const LandingPage = lazy(() => import('./components/LandingPage'));
const CommandPalette = lazy(() => import('./components/CommandPalette'));
const WebConnectGate = lazy(() => import('./components/WebConnectGate'));
const AnimatedQrExportModal = lazy(() => import('./components/AnimatedQrExportModal'));
import { getAnimationLevel } from './services/animationSettings';
import { ThemeProvider } from './context/ThemeContext';
import ErrorBoundary from './components/ErrorBoundary';
import DataBootstrap from './components/DataBootstrap';
import TopBar from './components/TopBar';
import BottomNav from './components/BottomNav';
import SideNav from './components/SideNav';
import HomeScreen from './screens/HomeScreen';
import { getViewModel } from './data/viewModel';
import LoginScreen from './screens/LoginScreen';
import { extractSsoCodeFromUrl, completeCentralSsoLogin } from './services/behestan/login';
import { useSarvestanData } from './hooks/useSarvestanData';
import {
  subscribeLogin,
  getLoginSnapshot,
  openLoginModal,
  closeLoginModal,
  isLoginModalOpen,
} from './services/loginFlow';
import { getUniversityOrigin, getUniversityLmsUrl, isSessionAlive } from './services/behestan/session';
import { hasLiveData } from './services/behestan/store';
import UpdateModal from './components/UpdateModal';
import BatBackground from './components/BatBackground';
import { checkForUpdate, hasDismissedUpdate, dismissUpdate } from './services/updater';
import { isBatNotifEnabled, scheduleBatNightNotification, initBatWebTimer } from './services/batMode';
import { rearmIfEnabled } from './services/classAlarms';
import { initExtensionBridge, isBehestanOverlay } from './services/extensionBridge';
import { initMehestanBridge } from './services/mehestanBridge';
import { isExtensionRuntime } from './services/extensionRuntime';
import ExtensionConnectGate from './components/ExtensionConnectGate';
import CelebrationBanner from './components/CelebrationBanner';
import PurePersianRuntime from './components/PurePersianRuntime';
import { togglePrivacyMode, usePrivacyMode } from './services/privacyMode';

const TITLES = {
  schedule: 'برنامه هفتگی',
  grades: 'کارنامه و نمرات',
  study: 'مطالعه و پلنر',
  more: 'خدمات و تنظیمات',
  widgets: 'ویجت‌های هوم‌اسکرین',
};

const TABS_ORDER = ['schedule', 'grades', 'home', 'study', 'more'];

const pageVariants = {
  enter: (direction) => ({
    x: direction > 0 ? -28 : 28,
    opacity: 0,
    scale: 0.99,
  }),
  center: {
    x: 0,
    opacity: 1,
    scale: 1,
    transition: {
      x: { type: 'spring', stiffness: 380, damping: 34, mass: 0.8 },
      opacity: { duration: 0.16, ease: 'easeOut' },
      scale: { duration: 0.16, ease: 'easeOut' },
    },
  },
  exit: (direction) => ({
    x: direction > 0 ? 28 : -28,
    opacity: 0,
    scale: 0.99,
    transition: {
      x: { duration: 0.14, ease: [0.32, 0, 0.67, 0] },
      opacity: { duration: 0.12, ease: 'linear' },
      scale: { duration: 0.14 },
    },
  }),
};

function SsoCallbackBridge() {
  useEffect(() => {
    const code = extractSsoCodeFromUrl();
    if (!code) return;
    completeCentralSsoLogin(code)
      .then(async () => {
        const { runFullSync } = await import('./services/behestan/sync');
        await runFullSync({ force: true });
        window.location.href = '/?sso=1';
      })
      .catch((e) => {
        console.warn('[SSO]', e);
        const msg = encodeURIComponent(String(e?.message || e));
        window.location.href = `/?sso_error=${msg}`;
      });
  }, []);
  return null;
}

function Shell() {
  const [animLevel, setAnimLevel] = useState(getAnimationLevel);

  useEffect(() => {
    const handleAnimChange = (e) => {
      setAnimLevel(e.detail?.level ?? getAnimationLevel());
    };
    window.addEventListener('sarvestanAnimationLevelChanged', handleAnimChange);
    return () => window.removeEventListener('sarvestanAnimationLevelChanged', handleAnimChange);
  }, []);

  const [tab, setTab] = useState('home');
  const [visitedTabs, setVisitedTabs] = useState(() => new Set(['home']));
  const [scheduleDefaultView, setScheduleDefaultView] = useState('cards');
  const [chartModalOpen, setChartModalOpen] = useState(false);
  const [vahedaOpen, setVahedaOpen] = useState(false);
  const [vahedaShareToken, setVahedaShareToken] = useState(null);

  useEffect(() => {
    if (!FEATURES.vaheda) return undefined;
    const onOpenVaheda = (e) => {
      if (e?.detail?.shareToken) setVahedaShareToken(e.detail.shareToken);
      setVahedaOpen(true);
    };
    window.addEventListener('sarvestan-open-vaheda', onOpenVaheda);

    // بررسی لینک اشتراک‌گذاری برنامه دوست (?vahedaShare=...) هنگام ورود به صفحه وب
    try {
      const token = extractVahedaShareTokenFromUrl(window.location.href);
      if (token && window.location.href.includes('vahedaShare=')) {
        setVahedaShareToken(token);
        setVahedaOpen(true);
      }
    } catch {}

    return () => window.removeEventListener('sarvestan-open-vaheda', onOpenVaheda);
  }, []);
  const [financeModalOpen, setFinanceModalOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  usePrivacyMode();
  const [exitToast, setExitToast] = useState(false);
  const lastBackPressRef = useRef(0);
  const [slideDir, setSlideDir] = useState(0);
  const showBack = tab !== 'home';
  const pointerStartRef = useRef(null);
  const vm = getViewModel();

  useEffect(() => {
    const qs = new URLSearchParams(window.location.search);
    if (qs.get('sso') || qs.get('sso_error')) {
      setTab('more');
      try {
        window.history.replaceState({}, '', window.location.pathname);
      } catch {}
    }

    const triggerTarget = (rawTarget) => {
      const target = String(rawTarget || '').toLowerCase();
      if (target === 'schedule') {
        handleNavigate('schedule');
      } else if (target === 'study' || target === 'tasks' || target === 'kanban') {
        handleNavigate('study');
      } else if (target === 'grades') {
        handleNavigate('grades');
      } else if (target === 'behestan') {
        window.open(getUniversityOrigin() + '/', '_blank');
      } else if (target === 'vc') {
        window.open(getUniversityLmsUrl(), '_blank');
      }
    };

    const onShortcut = (e) => {
      triggerTarget(e?.detail);
    };

    window.addEventListener('sarvShortcut', onShortcut);

    try {
      const { Plugins } = window.Capacitor || {};
      if (Plugins?.SarvestanIcon?.getPendingShortcut) {
        Plugins.SarvestanIcon.getPendingShortcut().then((res) => {
          if (res?.target) {
            triggerTarget(res.target);
          }
        }).catch(() => {});
      }
    } catch {}

    return () => window.removeEventListener('sarvShortcut', onShortcut);
  }, []);

  // راه‌اندازی و بررسی زمان‌بندی اعلان شبانه بت‌سیگنال (ساعت ۱۱ شب) و اتصال به افزونه
  useEffect(() => {
    initExtensionBridge();
    const cleanupMehestan = initMehestanBridge();
    const onOpenPalette = () => setPaletteOpen(true);
    const onTogglePrivacy = () => togglePrivacyMode();
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key?.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      } else if (e.ctrlKey && e.shiftKey && e.key?.toLowerCase() === 'p') {
        e.preventDefault();
        togglePrivacyMode();
      }
    };
    window.addEventListener('sarvOpenCommandPalette', onOpenPalette);
    window.addEventListener('sarvTogglePrivacyShortcut', onTogglePrivacy);
    window.addEventListener('keydown', onKeyDown);
    if (isBatNotifEnabled()) {
      scheduleBatNightNotification().catch(() => {});
      initBatWebTimer();
    }
    rearmIfEnabled();
    return () => {
      cleanupMehestan?.();
      window.removeEventListener('sarvOpenCommandPalette', onOpenPalette);
      window.removeEventListener('sarvTogglePrivacyShortcut', onTogglePrivacy);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  // مدیریت رویداد دکمه فیزیکی یا ژست بازگشت (Back) اندروید
  useEffect(() => {
    const onBackButton = (e) => {
      // ۱. اگر مودال لاگین باز باشد
      if (isLoginModalOpen()) {
        closeLoginModal();
        e?.preventDefault?.();
        return;
      }

      // ۲. تلاش برای بستن هر مودال باز در صفحات (چارت، مالی، آلارم، ...)
      const closeEvent = new CustomEvent('sarvCloseTopModal', { cancelable: true });
      const notHandled = window.dispatchEvent(closeEvent);
      if (!notHandled) {
        // یکی از کامپوننت‌ها رویداد را مصرف و بسته شد
        e?.preventDefault?.();
        return;
      }

      if (chartModalOpen) {
        setChartModalOpen(false);
        e?.preventDefault?.();
        return;
      }

      if (financeModalOpen) {
        setFinanceModalOpen(false);
        e?.preventDefault?.();
        return;
      }

      // ۳. اگر در تب دیگری غیر از خانه (میز کار) هستیم -> بازگشت به خانه
      if (tab !== 'home') {
        changeTabWithDirection('home');
        e?.preventDefault?.();
        return;
      }

      // ۴. در صفحه خانه: با دوبار فشردن دکمه بازگشت خارج می‌شود
      const now = Date.now();
      if (now - lastBackPressRef.current < 2000) {
        // بدون preventDefault: اجازه خروج به MainActivity داده می‌شود
        return;
      }

      lastBackPressRef.current = now;
      e?.preventDefault?.();
      setExitToast(true);
      setTimeout(() => setExitToast(false), 2000);
    };

    window.addEventListener('sarvBackButton', onBackButton);
    return () => window.removeEventListener('sarvBackButton', onBackButton);
  }, [tab, chartModalOpen, financeModalOpen]);

  const changeTabWithDirection = (targetTab, explicitDir = null) => {
    const currentIndex = TABS_ORDER.indexOf(tab);
    const nextIndex = TABS_ORDER.indexOf(targetTab);
    if (explicitDir !== null) {
      setSlideDir(explicitDir);
    } else if (currentIndex >= 0 && nextIndex >= 0) {
      const dir = nextIndex > currentIndex ? 1 : -1;
      setSlideDir(dir);
    }
    setVisitedTabs((prev) => (prev.has(targetTab) ? prev : new Set([...prev, targetTab])));
    setTab(targetTab);
  };

  const handleNavigate = (targetTab, options = {}) => {
    if (targetTab === 'timetable') {
      setScheduleDefaultView('matrix');
      changeTabWithDirection('schedule');
    } else if (targetTab === 'schedule') {
      if (options.view) setScheduleDefaultView(options.view);
      changeTabWithDirection('schedule');
    } else if (targetTab === 'chart') {
      setChartModalOpen(true);
      setFinanceModalOpen(false);
    } else if (targetTab === 'finance') {
      setFinanceModalOpen(true);
      setChartModalOpen(false);
    } else {
      changeTabWithDirection(targetTab);
    }
  };

  // جلوگیری از تداخل با اسکرول افقی جدول‌ها، ورودی‌های متنی، دکمه‌ها و لینک‌ها
  const isNoSwipeElement = (target) => {
    if (!target || typeof target.closest !== 'function') return false;
    return Boolean(
      target.closest(
        'input, textarea, select, [data-no-swipe], .no-swipe, .overflow-x-auto, table, [role="slider"], button, a'
      )
    );
  };

  const handlePointerDown = (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    if (isNoSwipeElement(e.target)) return;
    pointerStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      time: Date.now(),
    };
  };

  const handlePointerUp = (e) => {
    if (!pointerStartRef.current) return;
    const { x: startX, y: startY, time: startTime } = pointerStartRef.current;
    pointerStartRef.current = null;

    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    const elapsed = Date.now() - startTime;

    if (elapsed > 450) return;
    if (Math.abs(dx) < 35 || Math.abs(dx) <= Math.abs(dy) * 1.3) return;

    const currentIndex = TABS_ORDER.indexOf(tab);
    if (currentIndex < 0) return;

    // کشیدن انگشت به راست (dx > 0): رفتن به تب بعدی
    // کشیدن انگشت به چپ (dx < 0): رفتن به تب قبلی
    if (dx > 0 && currentIndex < TABS_ORDER.length - 1) {
      changeTabWithDirection(TABS_ORDER[currentIndex + 1]);
    } else if (dx < 0 && currentIndex > 0) {
      changeTabWithDirection(TABS_ORDER[currentIndex - 1]);
    }
  };

  const handlePointerCancel = () => {
    pointerStartRef.current = null;
  };

  return (
    <MotionConfig reducedMotion={animLevel === 0 ? 'always' : 'never'}>
    <div className="min-h-full bg-base text-base-content selection:bg-primary/30 selection:text-primary">
      {/* دسکتاپ: ناوبری کناری + ستون محتوا — همان زبان طراحی، چینش داشبوردی */}
      <div className="lg:flex lg:justify-center lg:items-stretch lg:gap-4 lg:px-4">
        <SideNav active={tab} onChange={changeTabWithDirection} />
        <div className="mobile-shell min-h-screen relative flex flex-col justify-between">
        <TopBar
          title={TITLES[tab] || null}
          onBack={showBack ? () => changeTabWithDirection('home') : undefined}
          onNavigate={handleNavigate}
        />

        <div
          className="flex-1 flex flex-col min-w-0 overflow-x-clip touch-pan-y select-none"
          onPointerDown={handlePointerDown}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerCancel}
        >
          <main className="flex-1 min-w-0">
            {(() => {
              const tabAnim = animLevel === 0 ? '' : slideDir > 0 ? 'sarv-tab-in-next' : 'sarv-tab-in-prev';
              return (
                <>
                  {visitedTabs.has('home') && (
                    <div className={tab === 'home' ? `block ${tabAnim}` : 'hidden'}>
                      <HomeScreen onNavigate={handleNavigate} />
                    </div>
                  )}
                  {visitedTabs.has('schedule') && (
                    <div className={tab === 'schedule' ? `block ${tabAnim}` : 'hidden'}>
                      <Suspense fallback={null}>
                        <ScheduleScreen
                          initialView={scheduleDefaultView}
                          onViewChange={setScheduleDefaultView}
                        />
                      </Suspense>
                    </div>
                  )}
                  {visitedTabs.has('grades') && (
                    <div className={tab === 'grades' ? `block ${tabAnim}` : 'hidden'}>
                      <Suspense fallback={null}>
                        <GradesScreen onNavigate={handleNavigate} />
                      </Suspense>
                    </div>
                  )}
                  {visitedTabs.has('study') && (
                    <div className={tab === 'study' ? `block ${tabAnim}` : 'hidden'}>
                      <Suspense fallback={null}>
                        <StudyScreen onNavigate={handleNavigate} />
                      </Suspense>
                    </div>
                  )}
                  {visitedTabs.has('more') && (
                    <div className={tab === 'more' ? `block ${tabAnim}` : 'hidden'}>
                      <Suspense fallback={null}>
                        <MoreScreen onNavigate={handleNavigate} />
                      </Suspense>
                    </div>
                  )}
                  {tab === 'widgets' && (
                    <div className={tabAnim}>
                      <Suspense fallback={null}>
                        <WidgetPreviewScreen onBack={() => changeTabWithDirection('more')} />
                      </Suspense>
                    </div>
                  )}
                </>
              );
            })()}
          </main>
        </div>

        {/* مودال چارت تحصیلی در سطح سراسری برنامه */}
        {chartModalOpen && (
          <Suspense fallback={null}>
            <CurriculumChartModal
              isOpen={chartModalOpen}
              onClose={() => setChartModalOpen(false)}
              curriculumState={vm?.curriculum}
              student={vm?.student}
            />
          </Suspense>
        )}

        {/* مودال امور مالی و شهریه در سطح سراسری برنامه */}
        {financeModalOpen && (
          <Suspense fallback={null}>
            <FinanceModal
              isOpen={financeModalOpen}
              onClose={() => setFinanceModalOpen(false)}
              onNavigate={handleNavigate}
            />
          </Suspense>
        )}

        {/* مینی‌اپ ایزوله «واحدا» (دستیار انتخاب واحد) با بارگذاری تنبل */}
        {FEATURES.vaheda && vahedaOpen && (
          <Suspense fallback={null}>
            <VahedaApp
              isOpen={vahedaOpen}
              onClose={() => {
                setVahedaOpen(false);
                setVahedaShareToken(null);
              }}
              initialShareToken={vahedaShareToken}
              onFetchOfferingsLive={() => fetchOfferedCourses102()}
            />
          </Suspense>
        )}

        {/* پالت جستجوی سریع سراسری */}
        {paletteOpen && (
          <Suspense fallback={null}>
            <CommandPalette
              isOpen={paletteOpen}
              onClose={() => setPaletteOpen(false)}
              onNavigate={handleNavigate}
            />
          </Suspense>
        )}

        <CelebrationBanner />

        {/* توست تأیید خروج هنگام دکمه بازگشت */}
        <AnimatePresence>
          {exitToast && (
            <motion.div
              initial={{ opacity: 0, y: 24, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 16, scale: 0.95 }}
              transition={{ duration: 0.16 }}
              className="fixed bottom-20 left-4 right-4 z-[70] mx-auto max-w-xs px-4 py-2.5 rounded-2xl bg-base-content text-base text-[12px] font-bold text-center shadow-2xl border border-base-500/30 pointer-events-none"
            >
              برای خروج از برنامه، دوباره بازگشت را بزنید
            </motion.div>
          )}
        </AnimatePresence>

        <BottomNav active={tab} onChange={changeTabWithDirection} />
        </div>
      </div>
    </div>
      </MotionConfig>
  );
}

export default function App() {
  const [globalExportOpen, setGlobalExportOpen] = useState(false);

  useEffect(() => {
    const handler = () => setGlobalExportOpen(true);
    window.addEventListener('sarvestan-open-export-modal', handler);
    return () => window.removeEventListener('sarvestan-open-export-modal', handler);
  }, []);
  const isExtension = typeof window !== 'undefined' && window.location.protocol === 'chrome-extension:';
  const isNative = typeof window !== 'undefined' && (
    window.Capacitor?.isNativePlatform?.() ||
    window.location.protocol === 'capacitor:'
  );

  try {
    const qs = new URLSearchParams(window.location.search);
    // صفحهٔ شبیه‌ساز استوری و پوستر با ?story=1
    if (qs.has('story') || qs.has('preview')) {
      return (
        <ErrorBoundary>
          <ThemeProvider>
            <Suspense fallback={null}>
              <StoryPreviewScreen onBack={() => { window.location.href = '/'; }} />
            </Suspense>
          </ThemeProvider>
        </ErrorBoundary>
      );
    }
    // صفحهٔ پیش‌نمایش ویجت‌های اندروید با ?widgets=1 یا ?widget=1
    if (qs.has('widget') || qs.has('widgets')) {
      return (
        <ErrorBoundary>
          <ThemeProvider>
            <Suspense fallback={null}>
              <WidgetPreviewScreen onBack={() => { window.location.href = '/'; }} />
            </Suspense>
          </ThemeProvider>
        </ErrorBoundary>
      );
    }
    // صفحهٔ لاگین تمام‌صفحه با ?login=1 (برای خروج دستی و لینک مستقیم)
    if (qs.has('login')) {
      return (
        <ErrorBoundary>
          <ThemeProvider>
            <LoginScreen
              onSuccess={() => {
                try {
                  sessionStorage.removeItem('sarvestan_manual_logout');
                } catch {}
                const target = window.location.origin + window.location.pathname + (isNative ? '' : '?web=1');
                window.location.replace(target);
              }}
            />
          </ThemeProvider>
        </ErrorBoundary>
      );
    }

    // پیش‌نمایش مستقیم گیت اتصال نسخه وب و آیفون با ?webconnect=1
    if (qs.has('webconnect')) {
      return (
        <ErrorBoundary>
          <ThemeProvider>
            <Suspense fallback={null}>
              <WebConnectGate forceShow={true} />
            </Suspense>
          </ThemeProvider>
        </ErrorBoundary>
      );
    }

    // صفحهٔ ویژهٔ شب یلدا: فال حافظ دانشجویی با ?fal=1 یا ?yalda=1
    if (qs.has('fal') || qs.has('yalda')) {
      return (
        <ErrorBoundary>
          <Suspense fallback={null}>
            <YaldaFalPage onBack={() => { window.location.href = window.location.pathname; }} />
          </Suspense>
        </ErrorBoundary>
      );
    }

    // صفحه لندینگ پیج عمومی وب
    const isLocalhost = typeof window !== 'undefined' && (
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1' ||
      window.location.hostname.startsWith('192.168.') ||
      window.location.hostname.startsWith('10.')
    );
    if (qs.has('landing')) {
      return (
        <Suspense fallback={null}>
          <LandingPage />
        </Suspense>
      );
    }

    const forceApp = qs.has('app') || qs.has('android');
    const isAndroidMode = isNative || forceApp;

    // در مرورگر وب لندینگ پیج اختصاصی نمایش داده می‌شود
    if (!isExtension && !isAndroidMode) {
      const isStandalone = typeof window !== 'undefined' && (
        window.matchMedia?.('(display-mode: standalone)')?.matches ||
        window.navigator?.standalone === true
      );
      if (!isStandalone && !qs.has('web')) {
        return (
          <Suspense fallback={null}>
            <LandingPage />
          </Suspense>
        );
      }
    }
  } catch {}

  const isLocalhost = typeof window !== 'undefined' && (
    window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1' ||
    window.location.hostname.startsWith('192.168.') ||
    window.location.hostname.startsWith('10.')
  );
  let qsCheck = null;
  try {
    qsCheck = new URLSearchParams(window.location.search);
  } catch {}
  const isAndroidMode = isNative || isLocalhost || qsCheck?.has('app') || qsCheck?.has('android');

  return (
    <ErrorBoundary>
      <ThemeProvider>
        <div className="relative">
          <BatBackground />
          <AutoUpdateGate />
          {/* افزونه: هیچ فرم لاگینی نیست — فقط گیت اتصال بی‌رمز از طریق سامانه دانشگاه */}
          {isExtensionRuntime() ? (
            <ExtensionConnectGate />
          ) : !isAndroidMode ? (
            <Suspense fallback={null}>
              <WebConnectGate />
            </Suspense>
          ) : (
            <LoginGate />
          )}
          <SsoCallbackBridge />
          <DataBootstrap />
          <PurePersianRuntime />
          <Shell />
          {globalExportOpen && (
            <Suspense fallback={null}>
              <AnimatedQrExportModal
                isOpen={globalExportOpen}
                onClose={() => setGlobalExportOpen(false)}
              />
            </Suspense>
          )}
        </div>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

/**
 * بررسی مخفیانه و خودکار به‌روزرسانی هنگام ورود
 * در صورت وجود نسخه جدید و عدم رد در نشست جاری، مودال به‌روزرسانی نمایش می‌یابد
 */
function AutoUpdateGate() {
  const [updateRelease, setUpdateRelease] = useState(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await checkForUpdate();
        if (!active) return;
        if (res.hasUpdate && res.latestRelease) {
          if (!hasDismissedUpdate(res.latestRelease.tagName)) {
            setUpdateRelease(res.latestRelease);
          }
        }
      } catch {}
    })();
    return () => {
      active = false;
    };
  }, []);

  return (
    <AnimatePresence>
      {updateRelease && (
        <UpdateModal
          key="sarvestan-auto-update-modal"
          release={updateRelease}
          onClose={() => {
            dismissUpdate(updateRelease.tagName);
            setUpdateRelease(null);
          }}
        />
      )}
    </AnimatePresence>
  );
}

/**
 * مودال لاگین
 * - فقط با openLoginModal / closeLoginModal باز و بسته می‌شود
 * - هرگز به live وابسته نیست تا وسط سنک نپرد
 */
function LoginGate() {
  useSyncExternalStore(subscribeLogin, getLoginSnapshot, getLoginSnapshot);

  useEffect(() => {
    try {
      if (isBehestanOverlay()) return;
      if (!isLoginModalOpen() && !isSessionAlive() && !hasLiveData()) {
        openLoginModal();
      }
    } catch {}
  }, []);

  if (isBehestanOverlay() || !isLoginModalOpen()) return null;

  return (
    <LoginScreen
      asModal
      key="sarvestan-login-modal"
      onSuccess={async () => {
        try {
          window.history.replaceState({}, '', window.location.pathname);
        } catch {}
        // بعد از بستن مودال — حتماً یک سنک کامل بزن
        try {
          const { runFullSync, resetSyncState } = await import(
            './services/behestan/sync'
          );
          if (!hasLiveData()) {
            resetSyncState();
            await runFullSync({ force: true });
          }
        } catch {}
      }}
    />
  );
}
