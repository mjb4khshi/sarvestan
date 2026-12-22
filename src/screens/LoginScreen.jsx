import { useEffect, useRef, useState, useCallback, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';
import {
  LogIn,
  Loader2,
  X,
  CheckCircle2,
  KeyRound,
  Globe,
  ShieldCheck,
  GraduationCap,
  BookOpen,
  RefreshCw,
  ChevronDown,
  Check,
  Building2,
  ExternalLink,
  Sparkles,
  GitMerge,
} from 'lucide-react';
import { openBehestanPage, checkExtensionSync } from '../services/extensionBridge';
import SarvCheckbox from '../components/SarvCheckbox';
import FreeProfileWizardModal from '../components/FreeProfileWizardModal';
import {
  applyManualSession,
  isSessionAlive,
  beginFreshLoginSession,
  clearSession,
  UNIVERSITIES,
  getSelectedUniversity,
  setSelectedUniversity,
  getAssetUrl,
  isManualProfileSession,
  getSessionSnapshot,
} from '../services/behestan/session';
import { getSnapshot, updatePart } from '../services/behestan/store';
import { hasExistingManualData } from '../services/behestan/manualMerge';
import {
  fetchDirectCaptcha,
  loginViaBehestanDirect,
  fetchSbuCaptcha,
  loginViaSbuDirect,
} from '../services/behestan/sbuLogin';
import { runFullSync, resetSyncState } from '../services/behestan/sync';
import { isNativeCapacitor, loginAndroid, loginViaSsoWebView, loginViaNativeSso, clearSsoCookies } from '../services/behestan/ssoLoginNative';
import {
  subscribeLogin,
  getLoginSnapshot,
  beginLoginFlow,
  closeLoginModal,
  failLoginFlow,
  setLoginStep,
  setLoginDone,
  setLoginUsername,
  setLoginPassword,
  setLoginRemember,
  commitCredsOnSuccess,
  loadSavedCreds,
  loadSavedCredsAsync,
  clearSavedCreds,
} from '../services/loginFlow';

function parseUidFromCookies(cookies) {
  try {
    const m = String(cookies || '').match(/p=([^;]+)/);
    if (!m) return '';
    return String(JSON.parse(decodeURIComponent(m[1])).UId || '');
  } catch {
    return '';
  }
}

const STEPS = [
  'ورود به سامانه دانشگاه…',
  'دریافت برنامه و امتحانات (گزارش ۸۸)…',
  'دریافت کارنامه و وضعیت دروس…',
  'دیتا آماده شد — در حال نمایش…',
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** حداقل زمان نمایش هر تیک */
const MIN_STEP_MS = 700;

function authErrorMessage(j) {
  const raw = String(j?.error || j?.message || '').trim();
  if (!raw) return 'ورود ناموفق — نام کاربری یا رمز عبور را بررسی کنید.';
  if (/vpn|فیلترشکن|curl|command failed|timed\s*out|timeout|failed to connect|could not resolve|econnrefused|etimedout/i.test(raw)) {
    return 'خطا در برقراری ارتباط با سرور دانشگاه — در صورت روشن بودن فیلترشکن (VPN) آن را خاموش کرده و وضعیت اینترنت را بررسی کنید.';
  }
  if (/invalid username or password|bad credentials/i.test(raw)) {
    return 'نام کاربری یا رمز عبور اشتباه است.';
  }
  if (/(?:نام کاربری|کلمه عبور|رمز عبور|رمز|گذرواژه)[\s\S]*(?:نادرست|اشتباه|نامعتبر|incorrect|wrong)/i.test(raw) ||
      /(?:نادرست|اشتباه|نامعتبر)[\s\S]*(?:نام کاربری|کلمه عبور|رمز عبور|رمز|گذرواژه)/i.test(raw)) {
    return 'نام کاربری یا رمز عبور اشتباه است.';
  }
  if ((/کد\s*[\d۰-۹]+/.test(raw) || /http\s*\d+/i.test(raw)) && raw.length < 80 && !/curl/i.test(raw)) {
    return `خطای ورود (${raw})`;
  }
  return raw;
}

function networkErrorMessage(e) {
  const msg = String(e?.message || e);
  if (/CertPathValidatorException|Trust anchor|SSLHandshakeException|certificate|گواهی امنیتی/i.test(msg)) {
    return 'خطای گواهی امنیتی سرور دانشگاه (SSL) — تاریخ و ساعت گوشی را تنظیم کنید، فیلترشکن را خاموش کنید یا از روش وب‌ویو وارد شوید.';
  }
  if (/timeout|timed\s*out|network|failed to fetch|ارتباط|vpn|فیلترشکن|curl|refused/i.test(msg)) {
    return 'خطای ارتباط با سرور دانشگاه — در صورت روشن بودن فیلترشکن (VPN) آن را خاموش کرده و اینترنت خود را بررسی کنید.';
  }
  return 'خطای غیرمنتظره هنگام ورود: ' + msg;
}

/** احراز هویت: بسته به متد انتخابی */
async function doLogin(username, password, method, options = {}) {
  if (method === 'webview') {
    if (isNativeCapacitor()) {
      return loginViaSsoWebView({ username, password, uniId: options?.uniId || 'kntu' });
    }
    throw new Error('ورود وب‌ویو تنها روی اپلیکیشن اندروید در دسترس است. لطفاً از ورود مرکزی استفاده کنید.');
  }

  // ورود روی اندروید (تلاش هوشمند نیتیو با فال‌بک وب‌ویو)
  if (isNativeCapacitor()) {
    return loginAndroid(username, password, { ...options, uniId: options?.uniId || 'kntu' });
  }

  // روی وب
  const r = await fetch('/__sarvestan/sso-login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      username,
      password,
      uniId: options?.uniId || 'kntu',
      selectedUserNo: options?.selectedUserNo,
      selectedUserType: options?.selectedUserType,
    }),
  });
  const text = await r.text();
  if (!text.trim().startsWith('{')) {
    throw new Error('پاسخ نامعتبر از سرور ورود (HTML به‌جای JSON)');
  }
  return JSON.parse(text);
}

export default function LoginScreen({ onSuccess, asModal = false }) {
  const flow = useSyncExternalStore(subscribeLogin, getLoginSnapshot, getLoginSnapshot);
  const busyRef = useRef(false);
  const [selectedUni, setSelectedUni] = useState(() => {
    const u = getSelectedUniversity();
    return u && u !== 'custom' ? u : 'kntu';
  });
  // روش ورود از خود registry خوانده می‌شود؛ تنها خواجه‌نصیر چند متد دارد و تاگل می‌گیرد
  const methodForUni = (uniId) =>
    UNIVERSITIES.find((u) => u.id === uniId)?.authMethod || 'direct_captcha';
  const [authMethod, setAuthMethod] = useState(() => methodForUni(selectedUni));
  const [uniDropdownOpen, setUniDropdownOpen] = useState(false);
  const uniDropdownRef = useRef(null);
  const [syncingTab, setSyncingTab] = useState(false);
  const [tabSyncMsg, setTabSyncMsg] = useState('');

  // بستن لیست کشویی با کلیک خارج از آن
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (uniDropdownRef.current && !uniDropdownRef.current.contains(e.target)) {
        setUniDropdownOpen(false);
      }
    };
    if (uniDropdownOpen) {
      document.addEventListener('pointerdown', handleClickOutside);
    }
    return () => document.removeEventListener('pointerdown', handleClickOutside);
  }, [uniDropdownOpen]);

  // ساختار تک‌وضعیتی و اتمیک برای کپچا تا مسابقهٔ کوکی/تصویر هرگز رخ ندهد
  const [captchaData, setCaptchaData] = useState({ img: '', cookie: '', timestamp: 0 });
  const captchaDataRef = useRef({ img: '', cookie: '' });
  const inFlightCaptchaRef = useRef(false);
  const [captchaInput, setCaptchaInput] = useState('');
  const [loadingCaptcha, setLoadingCaptcha] = useState(false);
  const [kahadAccounts, setKahadAccounts] = useState(null);
  const [showFreeWizard, setShowFreeWizard] = useState(false);
  const [pendingConnectMerge, setPendingConnectMerge] = useState(null);
  const wasManualRef = useRef(false);
  const prevManualSessionRef = useRef(null);
  const manualSnapshotRef = useRef(null);
  const lastTriedRef = useRef({ method: '', username: '', password: '', failed: false });

  const loadDirectCaptcha = useCallback(async (uniId = selectedUni, force = false) => {
    if (inFlightCaptchaRef.current && !force) return;
    inFlightCaptchaRef.current = true;
    setLoadingCaptcha(true);
    try {
      const res = await fetchDirectCaptcha(uniId);
      if (res?.ok && res?.captcha) {
        const c = res.cookie || '';
        const payload = {
          img: res.captcha,
          cookie: c,
          vs: res.vs,
          ev: res.ev,
          vsg: res.vsg,
          timestamp: Date.now(),
        };
        captchaDataRef.current = payload;
        setCaptchaData(payload);
        setCaptchaInput('');
      } else {
        console.warn(`[loadDirectCaptcha ${uniId}] warning:`, res?.error);
      }
    } catch (err) {
      console.error(`[loadDirectCaptcha ${uniId} error]`, err);
    } finally {
      inFlightCaptchaRef.current = false;
      setLoadingCaptcha(false);
    }
  }, [selectedUni]);

  // تنها مکان فراخوانی خودکار کپچا: زمانی که نیاز باشد و تصویر موجود نباشد
  useEffect(() => {
    if (authMethod === 'direct_captcha' && !captchaData.img && !inFlightCaptchaRef.current) {
      loadDirectCaptcha(selectedUni);
    }
  }, [selectedUni, authMethod, captchaData.img, loadDirectCaptcha]);

  // هنگام باز شدن مجدد مدال، دانشگاه انتخاب‌شده را مجدد چک کن
  useEffect(() => {
    const u = getSelectedUniversity();
    if (u && u !== 'custom' && u !== selectedUni) {
      setSelectedUni(u);
    }
  }, [asModal]);

  const handleSelectUni = (uniId) => {
    if (busyRef.current) return;
    setSelectedUni(uniId);
    if (uniId !== 'custom') setSelectedUniversity(uniId);
    // پاک کردن امن کپچا برای درخواست تمیز و منفرد دانشگاه جدید
    captchaDataRef.current = { img: '', cookie: '' };
    setCaptchaData({ img: '', cookie: '', timestamp: 0 });
    setCaptchaInput('');
    setAuthMethod(methodForUni(uniId));
  };

  // پر کردن نام کاربری/رمز ذخیره‌شده — ورود دوم بدون تایپ
  useEffect(() => {
    let active = true;
    loadSavedCredsAsync().then((saved) => {
      if (!active || !saved) return;
      if (!getLoginSnapshot().username) setLoginUsername(saved.username);
      if (!getLoginSnapshot().password) setLoginPassword(saved.password);
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const busy = flow.busy || busyRef.current;
  const done = flow.done;
  const stepIdx = flow.stepIdx;
  const username = flow.username;
  const password = flow.password;
  const error = flow.error;
  const remember = flow.remember !== false;

  const handleDismiss = () => {
    if (busy || showFreeWizard || pendingConnectMerge) return;
    closeLoginModal();
    onSuccess?.();
  };

  const handleLogin = async (loginOptions = {}) => {
    if (busyRef.current) return;
    const domUser = document.getElementById(authMethod === 'sso' ? 'sarv-sso-user' : 'sarv-direct-user')?.value;
    const domPass = document.getElementById(authMethod === 'sso' ? 'sarv-sso-pass' : 'sarv-direct-pass')?.value;
    const u = String(username || domUser || '').trim();
    const p = password || domPass || '';

    if (!username && u) setLoginUsername(u);
    if (!password && p) setLoginPassword(p);

    // ثبت وضعیت پروفایل آزاد فعلی قبل از ورود تا در صورت اتصال موفق، روش ادغام پرسیده شود
    if (!loginOptions?.selectedUserNo && isManualProfileSession()) {
      wasManualRef.current = true;
      const curSess = getSessionSnapshot();
      const curSnap = getSnapshot() || {};
      prevManualSessionRef.current = {
        authMode: 'manual',
        isLoggedIn: true,
        university: 'custom',
        universityName: curSnap?.profile?.universityName || '',
        studentId: curSess?.studentId || curSnap?.profile?.studentId || '',
      };
      try {
        manualSnapshotRef.current = JSON.parse(
          JSON.stringify({
            profile: curSnap.profile || null,
            schedule: curSnap.schedule || {},
            exams: curSnap.exams || {},
            courses: curSnap.courses || [],
            transcripts: curSnap.transcripts || [],
            curriculumStats: curSnap.curriculumStats || null,
            curriculumReport: curSnap.curriculumReport || null,
          }),
        );
      } catch {
        manualSnapshotRef.current = null;
      }
    } else if (!loginOptions?.selectedUserNo) {
      wasManualRef.current = false;
      prevManualSessionRef.current = null;
      manualSnapshotRef.current = null;
    }

    // مسیر ۱: ورود مستقیم بهستان (کپچا) برای همه دانشگاه‌ها (KNTU, SBU, UT)
    if (authMethod === 'direct_captcha') {
      const domCaptcha = document.getElementById('sarv-direct-captcha')?.value;
      const c = String(captchaInput || domCaptcha || '').trim();
      if (!captchaInput && c) setCaptchaInput(c);

      if (!u || !p || !c) {
        failLoginFlow(-1, 'شماره دانشجویی، رمز عبور و کد امنیتی الزامی است.');
        return;
      }

      busyRef.current = true;
      beginLoginFlow();

      try {
        setLoginStep(0);
        const t0 = Date.now();
        const activeCookie = captchaDataRef.current?.cookie || captchaData.cookie;
        const j = await loginViaBehestanDirect(u, p, c, activeCookie, selectedUni, {
          vs: captchaDataRef.current?.vs,
          ev: captchaDataRef.current?.ev,
          vsg: captchaDataRef.current?.vsg,
        });

        if (!j?.ok || !j?.sid || !j?.ticket) {
          busyRef.current = false;
          try { clearSession(); } catch {}
          restoreManualIfNeeded();
          if (j?.newCaptcha) {
            const updated = {
              img: j.newCaptcha,
              cookie: j.cookie || j.cookies || activeCookie,
              vs: j.vs,
              ev: j.ev,
              vsg: j.vsg,
              timestamp: Date.now(),
            };
            captchaDataRef.current = updated;
            setCaptchaData(updated);
            setCaptchaInput('');
          } else {
            loadDirectCaptcha(selectedUni, true);
          }
          failLoginFlow(-1, j?.error || 'ورود ناموفق — اطلاعات را بررسی کنید.');
          return;
        }

        if (remember) {
          commitCredsOnSuccess(u, p);
        }
        const sessionData = {
          sid: j.sid,
          ticket: j.ticket,
          studentId: j.studentId || u,
          cookies: j.cookies || undefined,
          university: selectedUni,
        };
        if (wasManualRef.current && hasExistingManualData(manualSnapshotRef.current)) {
          busyRef.current = false;
          failLoginFlow(-1, '');
          setPendingConnectMerge({
            sessionData,
            uniId: selectedUni,
            checkBlocked: false,
            t0,
            beforeManualSnap: manualSnapshotRef.current,
          });
          return;
        }
        await completeLiveConnect({ sessionData, uniId: selectedUni, checkBlocked: false, t0, mergeMode: 'replace' });
      } catch (err) {
        busyRef.current = false;
        restoreManualIfNeeded();
        loadDirectCaptcha(selectedUni, true);
        failLoginFlow(-1, networkErrorMessage(err));
      }
      return;
    }

    // مسیر ۲: احراز هویت مرکزی (SSO)
    if (authMethod === 'sso') {
      if (!u || !p) {
        failLoginFlow(-1, 'نام کاربری و رمز عبور الزامی است.');
        return;
      }

      setSelectedUniversity(selectedUni);
      busyRef.current = true;
      lastTriedRef.current = { method: 'sso', username: u, password: p, failed: false };
      beginLoginFlow();

      try {
        if (!loginOptions?.selectedUserNo) {
          try {
            beginFreshLoginSession();
            await clearSsoCookies();
          } catch {}
        }

        setLoginStep(0);
        const t0 = Date.now();

        let j = await doLogin(u, p, 'sso', {
          ...loginOptions,
          uniId: selectedUni,
        });

        if (!j?.ok && j?.code === 'needs-kahad-selection' && j?.accounts?.length > 0) {
          busyRef.current = false;
          failLoginFlow(-1, '');
          setKahadAccounts(j.accounts);
          return;
        }

        if (!j?.ok && j?.code === 'needs-account-selection' && isNativeCapacitor()) {
          try {
            j = await loginViaSsoWebView({ username: u, password: p, uniId: selectedUni });
          } catch (err) {
            j = { ok: false, error: 'انصراف یا خطا در انتخاب رشته کهاد' };
          }
        }

        if (!j?.ok || !j?.sid || !j?.ticket) {
          lastTriedRef.current.failed = true;
          busyRef.current = false;
          try { clearSession(); } catch {}
          const failMsg = authErrorMessage(j);
          if (j?.code === 'bad-credentials' && !/کپچا|کد امنیتی/.test(failMsg)) {
            try {
              const saved = await loadSavedCredsAsync();
              if (saved && saved.username === u) await clearSavedCreds();
            } catch {}
          }
          failLoginFlow(-1, failMsg);
          return;
        }

        commitCredsOnSuccess(u, p);

        const sessionData = {
          sid: j.sid,
          ticket: j.ticket,
          studentId: j.studentId || undefined,
          userId: j.userId || parseUidFromCookies(j.cookies) || undefined,
          cookies: j.cookies || undefined,
          university: selectedUni,
        };
        if (wasManualRef.current && hasExistingManualData(manualSnapshotRef.current)) {
          busyRef.current = false;
          failLoginFlow(-1, '');
          setPendingConnectMerge({
            sessionData,
            uniId: selectedUni,
            checkBlocked: true,
            t0,
            beforeManualSnap: manualSnapshotRef.current,
          });
          return;
        }
        await completeLiveConnect({ sessionData, uniId: selectedUni, checkBlocked: true, t0, mergeMode: 'replace' });
      } catch (err) {
        lastTriedRef.current.failed = true;
        busyRef.current = false;
        try { clearSession(); } catch {}
        restoreManualIfNeeded();
        failLoginFlow(-1, networkErrorMessage(err));
      }
    }
  };

  const native = isNativeCapacitor();

  const card = (
    <div
      className={`w-full ${asModal ? 'max-w-full max-h-[90dvh] overflow-y-auto' : 'max-w-[400px]'} sarv-card p-6 space-y-4 border border-primary/25 relative`}
    >
      {asModal && !busy && !done && (
        <button
          type="button"
          onClick={handleDismiss}
          aria-label="بستن"
          className="absolute top-4 left-4 z-20 w-8 h-8 rounded-full bg-base-500/15 hover:bg-base-500/30 text-neutral hover:text-base-content flex items-center justify-center transition-all cursor-pointer shadow-xs active:scale-95"
        >
          <X className="w-4 h-4" />
        </button>
      )}
      <div className="flex flex-col items-center gap-2">
        <img
          src={getAssetUrl('sarv-icon.svg')}
          alt="سروستان"
          className="w-16 h-16 rounded-3xl object-contain shadow-lg ring-2 ring-primary/30 bg-base"
        />
        <h1 className="text-[20px] font-black text-base-content">سروستان</h1>
        <p className="text-[11.5px] text-neutral text-center">
          ورود زنده به بهستان — داده‌ها محلی پردازش می‌شوند
        </p>
      </div>

      {/* بخش اتصال اختصاصی افزونه کروم (روش بدون رمز عبور) */}
      {!native && selectedUni !== 'custom' && (
        <div className="p-3.5 rounded-2xl bg-primary/10 border border-primary/25 space-y-2.5">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-primary/20 text-primary grid place-items-center shrink-0">
              <Sparkles className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <p className="text-[12.5px] font-bold text-base-content">اتصال هوشمند افزونه به بهستان</p>
              <p className="text-[10px] text-neutral mt-0.5 truncate">کافیست در یک تب وارد سامانه بهستان شوید</p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-0.5">
            <button
              type="button"
              onClick={() => openBehestanPage(selectedUni)}
              className="w-full py-2 px-2.5 rounded-xl bg-primary text-primary-content text-[11px] font-bold flex items-center justify-center gap-1.5 hover:opacity-90 active:scale-95 transition-all shadow-xs cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
              <span>ورود به سامانه دانشگاه</span>
            </button>
            <button
              type="button"
              disabled={syncingTab}
              onClick={async () => {
                setSyncingTab(true);
                setTabSyncMsg('در حال جستجوی تب بهستان…');
                const res = await checkExtensionSync();
                setSyncingTab(false);
                if (res?.ok) {
                  setTabSyncMsg('اتصال با موفقیت برقرار شد!');
                  setTimeout(() => {
                    handleDismiss();
                  }, 700);
                } else {
                  setTabSyncMsg('تب باز بهستان پیدا نشد. ابتدا وارد شوید.');
                  setTimeout(() => setTabSyncMsg(''), 3500);
                }
              }}
              className="w-full py-2 px-2.5 rounded-xl bg-base-500/30 hover:bg-base-500/50 text-base-content text-[11px] font-bold flex items-center justify-center gap-1.5 active:scale-95 transition-all cursor-pointer border border-base-500/40"
            >
              <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${syncingTab ? 'animate-spin text-primary' : ''}`} />
              <span>بررسی اتصال</span>
            </button>
          </div>

          {tabSyncMsg && (
            <p className="text-[10.5px] text-primary font-medium text-center animate-fade-in">{tabSyncMsg}</p>
          )}

          <div className="flex items-center gap-2 pt-1">
            <div className="flex-1 h-px bg-base-500/30" />
            <span className="text-[9.5px] text-neutral">یا ورود مستقیم با نام کاربری</span>
            <div className="flex-1 h-px bg-base-500/30" />
          </div>
        </div>
      )}

      {/* لیست کشویی انتخاب دانشگاه با لوگوی رسمی هر دانشگاه */}
      <div className="relative w-full" ref={uniDropdownRef}>
        <label className="block text-[11px] font-bold text-neutral mb-1.5 px-1">
          انتخاب دانشگاه و سامانه آموزشی
        </label>

        {/* دکمه انتخابگر اصلی */}
        <button
          type="button"
          onClick={() => !busy && setUniDropdownOpen((prev) => !prev)}
          disabled={busy}
          className={`w-full p-2.5 rounded-2xl bg-base-500/15 hover:bg-base-500/25 border border-base-500/30 flex items-center justify-between gap-2.5 transition-all outline-none select-none active:scale-[0.99] ${
            uniDropdownOpen ? 'ring-2 ring-primary/40 border-primary/50' : ''
          }`}
        >
          {(() => {
            const current = UNIVERSITIES.find((u) => u.id === selectedUni) || UNIVERSITIES[0];
            return (
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-white p-1 shadow-xs border border-black/5 flex items-center justify-center shrink-0 overflow-hidden">
                  <img
                    src={current.logo}
                    alt={current.name}
                    className="w-full h-full object-contain"
                  />
                </div>
                <div className="text-right min-w-0">
                  <p className="text-[13px] font-bold text-base-content truncate">
                    {current.name}
                  </p>
                  <p className="text-[10px] text-neutral mt-0.5 truncate">
                    {current.systemName || 'سامانه آموزشی بهستان'}
                  </p>
                </div>
              </div>
            );
          })()}

          <div className="flex items-center gap-1.5 shrink-0 pl-1 text-neutral">
            <ChevronDown
              className={`w-4 h-4 transition-transform duration-200 ${
                uniDropdownOpen ? 'rotate-180 text-primary' : ''
              }`}
            />
          </div>
        </button>

        {/* منوی کشویی بازشونده */}
        <AnimatePresence>
          {uniDropdownOpen && (
            <motion.div
              initial={{ opacity: 0, y: -6, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -6, scale: 0.98 }}
              transition={{ duration: 0.16, ease: 'easeOut' }}
              className="absolute top-full inset-x-0 mt-2 z-30 p-1.5 rounded-2xl bg-base/95 backdrop-blur-xl border border-base-500/50 shadow-2xl space-y-1 max-h-[300px] overflow-y-auto"
            >
              {UNIVERSITIES.map((uni) => {
                const isSelected = selectedUni === uni.id;
                const isDisabled = Boolean(uni.disabled);
                return (
                  <button
                    key={uni.id}
                    type="button"
                    disabled={isDisabled || busy}
                    onClick={() => {
                      if (isDisabled) return;
                      handleSelectUni(uni.id);
                      setUniDropdownOpen(false);
                    }}
                    className={`w-full p-2.5 rounded-xl flex items-center justify-between gap-3 text-right transition-all ${
                      isDisabled
                        ? 'opacity-40 cursor-not-allowed bg-base-500/5 text-neutral'
                        : isSelected
                        ? 'bg-primary-soft text-primary font-bold cursor-pointer'
                        : 'hover:bg-base-500/15 text-base-content cursor-pointer'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-xl bg-white p-1 shadow-xs border border-black/5 flex items-center justify-center shrink-0 overflow-hidden">
                        <img
                          src={uni.logo}
                          alt={uni.name}
                          className="w-full h-full object-contain"
                        />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <p className={`text-[12.5px] truncate ${isSelected ? 'font-black text-primary' : 'font-bold'}`}>
                            {uni.name}
                          </p>
                          {isDisabled && (
                            <span className="text-[9.5px] font-bold px-1.5 py-0.5 rounded-md bg-amber-500/15 text-amber-600 dark:text-amber-400">
                              به‌زودی
                            </span>
                          )}
                        </div>
                        <p className="text-[10px] text-neutral mt-0.5 truncate">
                          {uni.systemName || 'سامانه آموزشی بهستان'}
                          {uni.origin ? (
                            <>
                              {' · '}
                              <span dir="ltr" className="inline-block font-mono">
                                {uni.origin.replace(/^https?:\/\//i, '').replace(/\/$/, '')}
                              </span>
                            </>
                          ) : null}
                        </p>
                      </div>
                    </div>

                    {isSelected && (
                      <span className="w-6 h-6 rounded-lg bg-primary text-primary-content grid place-items-center shrink-0 shadow-xs">
                        <Check className="w-3.5 h-3.5 stroke-[3]" />
                      </span>
                    )}
                  </button>
                );
              })}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* انتخاب روش ورود: تنها برای خواجه‌نصیر هر دو روش (ورود مرکزی SSO و ورود بهستان با کپچا) در دسترس است */}
      {selectedUni === 'kntu' && (
        <div className="grid grid-cols-2 p-1 bg-base-500/20 rounded-2xl border border-white/5 text-[12px] font-medium">
          <button
            type="button"
            onClick={() => setAuthMethod('sso')}
            disabled={busy}
            className={`py-2 px-3 rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              authMethod === 'sso'
                ? 'bg-primary text-white shadow-md font-bold'
                : 'text-neutral hover:text-base-content'
            }`}
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>ورود مرکزی (SSO)</span>
          </button>
          <button
            type="button"
            onClick={() => setAuthMethod('direct_captcha')}
            disabled={busy}
            className={`py-2 px-3 rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              authMethod === 'direct_captcha'
                ? 'bg-primary text-white shadow-md font-bold'
                : 'text-neutral hover:text-base-content'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>ورود بهستان (کپچا)</span>
          </button>
        </div>
      )}

      {/* ۱. فرم ورود مستقیم بهستان (کپچا) — برای دانشگاه‌های دارای ورود کپچا */}
      {authMethod === 'direct_captcha' && (
        <div className="space-y-2.5 pt-1">
          <div className="flex items-center gap-1.5 px-1 text-[11px] text-primary/90 font-medium">
            <ShieldCheck className="w-3.5 h-3.5 text-primary shrink-0" />
            <span>
              {selectedUni === 'kntu'
                ? 'سامانه بهستان دانشگاه صنعتی خواجه نصیر (behestan.kntu.ac.ir)'
                : selectedUni === 'sbu'
                ? 'سامانه بهستان دانشگاه شهید بهشتی (ems.sbu.ac.ir)'
                : selectedUni === 'iust'
                ? 'سامانه گلستان دانشگاه علم و صنعت ایران (golestan.iust.ac.ir)'
                : selectedUni === 'shahed'
                ? 'سامانه بهستان دانشگاه شاهد (eduportal.shahed.ac.ir)'
                : 'سامانه بهستان دانشگاه تهران (ems2.ut.ac.ir)'}
            </span>
          </div>

          <div className="input-wrap input-primary w-full">
            <div className="input-box">
              <span className="input-icon-left">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                  <circle cx="12" cy="7" r="4" />
                </svg>
              </span>
              <input
                type="text"
                value={username}
                onChange={(e) => setLoginUsername(e.target.value)}
                placeholder=" "
                autoComplete="username"
                dir="ltr"
                id="sarv-direct-user"
                disabled={busy}
                className="input"
              />
              <label htmlFor="sarv-direct-user" className="input-label-placeholder">
                شماره دانشجویی / نام کاربری
              </label>
            </div>
          </div>

          <div className="input-wrap input-primary w-full">
            <div className="input-box">
              <span className="input-icon-left">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                </svg>
              </span>
              <input
                type="password"
                value={password}
                onChange={(e) => setLoginPassword(e.target.value)}
                placeholder=" "
                autoComplete="current-password"
                dir="ltr"
                id="sarv-direct-pass"
                disabled={busy}
                className="input"
              />
              <label htmlFor="sarv-direct-pass" className="input-label-placeholder">
                رمز عبور بهستان
              </label>
            </div>
          </div>

          {/* کادر کد امنیتی (کپچا) */}
          <div className="flex items-center gap-2">
            <div className="input-wrap input-primary flex-1">
              <div className="input-box">
                <input
                  type="text"
                  value={captchaInput}
                  onChange={(e) => {
                    const raw = e.target.value || '';
                    const en = raw.replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))
                                  .replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
                    setCaptchaInput(en);
                  }}
                  placeholder=" "
                  autoComplete="off"
                  dir="ltr"
                  id="sarv-direct-captcha"
                  disabled={busy}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleLogin();
                  }}
                  className="input font-mono text-[16px] tracking-widest font-bold"
                />
                <label htmlFor="sarv-direct-captcha" className="input-label-placeholder">
                  کد تصویر امنیتی
                </label>
              </div>
            </div>

            {/* تصویر کپچا + دکمه نوسازی */}
            <div className="flex items-center gap-1.5 bg-base-500/15 p-1 rounded-2xl border border-white/5 h-[46px] shrink-0">
              {loadingCaptcha ? (
                <div className="w-24 h-full flex items-center justify-center">
                  <Loader2 className="w-4 h-4 animate-spin text-primary" />
                </div>
              ) : captchaData.img ? (
                <img
                  src={`data:image/jpeg;base64,${captchaData.img}`}
                  alt="کد امنیتی"
                  className="h-full rounded-xl object-contain bg-white px-1 select-none cursor-pointer"
                  onClick={() => loadDirectCaptcha(selectedUni, true)}
                  title="کلیک برای نوسازی کد"
                />
              ) : (
                <button
                  type="button"
                  onClick={() => loadDirectCaptcha(selectedUni, true)}
                  className="text-[11px] text-primary px-2 font-medium cursor-pointer"
                >
                  دریافت کد
                </button>
              )}
              <button
                type="button"
                onClick={() => loadDirectCaptcha(selectedUni, true)}
                disabled={loadingCaptcha || busy}
                className="w-8 h-8 rounded-xl bg-base-500/25 hover:bg-base-500/40 text-neutral hover:text-base-content flex items-center justify-center transition active:scale-95 cursor-pointer"
                title="تغییر کد امنیتی"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingCaptcha ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          <div className="pt-1 px-1">
            <SarvCheckbox
              checked={remember}
              disabled={busy}
              onChange={(checked) => setLoginRemember(checked)}
              label="مرا به خاطر بسپار"
              description="ذخیره امن اطلاعات ورود روی این دستگاه"
              variant="primary"
            />
          </div>
        </div>
      )}

      {/* ۲. فرم ورود مرکزی (SSO) */}
      {authMethod === 'sso' && (
        <div className="space-y-2.5 pt-1">
          <div className="flex items-center gap-1.5 px-1 text-[11px] text-primary/90 font-medium">
            <ShieldCheck className="w-3.5 h-3.5 text-primary shrink-0" />
            <span>
              {selectedUni === 'kntu'
                ? 'احراز هویت مرکزی دانشگاه خواجه نصیر (sso.kntu.ac.ir — بدون کپچا)'
                : selectedUni === 'aut'
                ? 'سامانه یکپارچه احراز هویت دانشگاه امیرکبیر (accounts.aut.ac.ir — بدون کپچا)'
                : selectedUni === 'iut'
                ? 'سامانه احراز هویت مرکزی دانشگاه صنعتی اصفهان (webauth.iut.ac.ir — بدون کپچا)'
                : 'سامانه احراز هویت مرکزی دانشگاه تهران (sso1.ut.ac.ir)'}
            </span>
          </div>

          <div className="input-wrap input-primary w-full">
            <div className="input-box">
              <span className="input-icon-left">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                  <circle cx="12" cy="7" r="4" />
                </svg>
              </span>
              <input
                type="text"
                value={username}
                onChange={(e) => setLoginUsername(e.target.value)}
                placeholder=" "
                autoComplete="username"
                dir="ltr"
                id="sarv-sso-user"
                disabled={busy}
                className="input"
              />
              <label htmlFor="sarv-sso-user" className="input-label-placeholder">
                نام کاربری
              </label>
            </div>
          </div>

          <div className="input-wrap input-primary w-full">
            <div className="input-box">
              <span className="input-icon-left">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                </svg>
              </span>
              <input
                type="password"
                value={password}
                onChange={(e) => setLoginPassword(e.target.value)}
                placeholder=" "
                autoComplete="current-password"
                dir="ltr"
                id="sarv-sso-pass"
                disabled={busy}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleLogin();
                }}
                className="input"
              />
              <label htmlFor="sarv-sso-pass" className="input-label-placeholder">
                رمز عبور
              </label>
            </div>
          </div>

          {selectedUni === 'ut' && (
            <div className="rounded-2xl bg-primary-soft/40 border border-primary/20 p-2.5 text-[11px] text-neutral leading-relaxed">
              احراز هویت از طریق درگاه مرکزی دانشگاه تهران (<span className="text-primary font-bold">sso1.ut.ac.ir</span> — بدون نیاز به کپچا)
            </div>
          )}

          {selectedUni === 'aut' && (
            <div className="rounded-2xl bg-primary-soft/40 border border-primary/20 p-2.5 text-[11px] text-neutral leading-relaxed">
              احراز هویت از درگاه یکپارچه دانشگاه صنعتی امیرکبیر (<span className="text-primary font-bold">accounts.aut.ac.ir</span> — بدون نیاز به کپچا)
            </div>
          )}

          {selectedUni === 'iut' && (
            <div className="rounded-2xl bg-primary-soft/40 border border-primary/20 p-2.5 text-[11px] text-neutral leading-relaxed">
              احراز هویت از درگاه مرکزی دانشگاه صنعتی اصفهان (<span className="text-primary font-bold">webauth.iut.ac.ir</span> — بدون نیاز به کپچا)
            </div>
          )}

          <div className="pt-1 px-1">
            <SarvCheckbox
              checked={remember}
              disabled={busy}
              onChange={(checked) => setLoginRemember(checked)}
              label="مرا به خاطر بسپار"
              description="ورود سریع بدون تایپ مجدد رمز"
              variant="primary"
            />
          </div>
        </div>
      )}

      {/* ۳. حالت پروفایل آزاد (سایر دانشگاه‌ها — ورود دستی آفلاین) */}
      {authMethod === 'manual' && (
        <div className="rounded-2xl bg-primary-soft/45 border border-primary/25 p-3.5 space-y-2 text-right">
          <div className="flex items-center gap-2 text-primary">
            <Sparkles className="w-4 h-4 shrink-0" />
            <p className="text-[12.5px] font-black">پروفایل آزاد · ورود دستی (آفلاین)</p>
          </div>
          <p className="text-[11.5px] text-neutral leading-relaxed">
            در دانشگاه‌های متصل، اطلاعات (برنامه هفتگی، امتحانات، معدل، چارت و عکس) به‌صورت خودکار از سامانه دانشگاه دریافت می‌شد. در این حالت برای سایر دانشگاه‌ها یا استفادهٔ بدون رمز، خودت اطلاعاتت رو مرحله‌به‌مرحله دستی وارد می‌کنی و همه‌ی امکانات آفلاین (برنامه، آلارم و سایلنت سر کلاس، ویجت‌ها، امتحانات، مطالعه و استوری‌ها) برات فعاله.
          </p>
          <p className="text-[10.5px] text-primary/90 leading-relaxed">
            هر زمان به سامانه دانشگاه وصل شی، خودِ اپ می‌پرسه اطلاعات فعلی جایگزین شن یا فقط بخش‌های خالی پر شن.
          </p>
        </div>
      )}

      <motion.button
        type="button"
        whileTap={busy || done ? {} : { scale: 0.97 }}
        onClick={() => (authMethod === 'manual' ? setShowFreeWizard(true) : handleLogin())}
        disabled={busy || done}
        className={`btn btn-primary w-full !py-3 text-[14px] font-bold ${
          busy || done ? 'opacity-60 cursor-not-allowed' : ''
        }`}
      >
        {authMethod === 'manual' ? (
          <>
            <Sparkles className="w-4 h-4" />
            شروع راه‌اندازی مرحله‌به‌مرحله
          </>
        ) : done ? (
          <>
            <CheckCircle2 className="w-4 h-4" />
            ورود موفق…
          </>
        ) : busy ? (
          <>
            <Loader2 className="w-4 h-4 animate-spin" />
            در حال ورود و همگام‌سازی…
          </>
        ) : authMethod === 'direct_captcha' ? (
          <>
            <LogIn className="w-4 h-4" />
            ورود مستقیم به بهستان ({UNIVERSITIES.find((u) => u.id === selectedUni)?.shortName || 'دانشگاه'})
          </>
        ) : (
          <>
            <LogIn className="w-4 h-4" />
            ورود از طریق احراز هویت مرکزی
          </>
        )}
      </motion.button>


      {stepIdx >= 0 && !error && (
        <div className="space-y-1.5">
          {STEPS.map((s, i) => {
            const finished = i < stepIdx || (done && i <= stepIdx);
            const current = i === stepIdx && !done;
            return (
              <div
                key={i}
                className={`flex items-center gap-2 text-[11px] leading-relaxed transition-colors ${
                  finished
                    ? 'text-success'
                    : current
                      ? 'text-primary font-medium'
                      : 'text-neutral/60'
                }`}
              >
                {finished ? (
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                ) : current ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                ) : (
                  <span className="w-1.5 h-1.5 rounded-full bg-base-500/60 shrink-0" />
                )}
                {s}
              </div>
            );
          })}
        </div>
      )}

      {error && (
        <div className="space-y-2">
          <p className="text-[11.5px] text-danger bg-danger-soft border border-danger-soft rounded-xl px-3 py-2 leading-relaxed">
            {error}
          </p>
          {authMethod === 'sso' && selectedUni === 'kntu' && (
            <button
              type="button"
              onClick={() => {
                setAuthMethod('direct_captcha');
              }}
              className="w-full py-2 px-3 text-[12px] font-bold text-primary bg-primary-soft hover:bg-primary/20 border border-primary/25 rounded-xl transition flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>تغییر روش ورود: ورود مستقیم بهستان (کد امنیتی)</span>
            </button>
          )}
        </div>
      )}

      {busy && !done && (
        <p className="text-[10.5px] text-neutral text-center">
          دیتاها در حال دریافت است — تا پایان صبر کن
        </p>
      )}
    </div>
  );

  useBodyScrollLock(Boolean(asModal || kahadAccounts));

  const kahadModal = kahadAccounts && typeof document !== 'undefined' && createPortal(
    <div className="fixed inset-0 z-[1120] flex items-center justify-center p-4 bg-black/75">
      <motion.div
        initial={{ scale: 0.95, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        exit={{ scale: 0.95, opacity: 0 }}
        style={{ backgroundColor: 'var(--theme-color-base, #161618)' }}
        className="w-full max-w-[380px] max-h-[92dvh] overflow-y-auto rounded-3xl border border-base-500 p-6 shadow-2xl flex flex-col gap-4 text-right relative z-10"
        dir="rtl"
      >
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-primary-soft text-primary flex items-center justify-center shrink-0">
            <GraduationCap className="w-5 h-5 text-primary" />
          </div>
          <div className="flex-1 min-w-0">
            <h3 className="text-[15px] font-black text-base-content">انتخاب پرونده تحصیلی</h3>
            <p className="text-[11px] text-neutral mt-0.5 font-medium">طرح کهاد / چند رشته‌ای</p>
          </div>
        </div>

        <p className="text-[11.5px] leading-relaxed text-neutral">
          {selectedUni === 'ut'
            ? 'این حساب چند پروندهٔ تحصیلی دارد. پرونده‌ای را انتخاب کنید که در آن مشغول به تحصیل هستید.'
            : 'برای این کدملی دو پرونده تحصیلی در سیستم دانشگاه ثبت شده است. با توجه به اینکه پشتیبانی از طرح کهاد و رشته دوم در دست توسعه است، در حال حاضر ورود به پرونده رشته اصلی فعال می‌باشد:'}
        </p>

        <div className="flex flex-col gap-2.5 my-1">
          {(() => {
            const getAccText = (a) => Object.values(a || {}).map((v) => String(v || '')).join(' ');
            const isKahadDegree = (t) => {
              const clean = String(t || '').replace(/نوبت\s*دوم|نیمسال\s*دوم|ترم\s*دوم|ورودی\s*دوم|مرحله\s*دوم/gi, '');
              if (/کهاد/i.test(clean)) return true;
              if (/فرعی/i.test(clean)) return true;
              if (/(?:رشته|مدرک|طرح|دوره)\s*دوم/i.test(clean)) return true;
              return false;
            };
            const kahadIdx = kahadAccounts.findIndex((a) => isKahadDegree(getAccText(a)));

            return kahadAccounts.map((acc, idx) => {
              const accText = getAccText(acc);
              const isKahad = kahadIdx !== -1 ? idx === kahadIdx : isKahadDegree(accText);
              // فقط اگر یکی از دوره‌ها صراحتاً کهاد باشد، دیگری رشته اصلی علامت می‌خورد
              const isPrimary = kahadIdx !== -1 ? idx !== kahadIdx : false;
              const isLocked = selectedUni === 'kntu' && (idx > 0 || isKahad);

              const parts = [
                acc.DegreeName || acc.DegreeDes || '',
                acc.FieldDes || acc.FldDes || acc.UserLabel || '',
                acc.FacultyName || '',
              ]
                .map((s) => String(s || '').trim())
                .filter(Boolean)
                .filter((val, i, arr) => arr.indexOf(val) === i);

              const displayTitle =
                parts.length > 0
                  ? parts.join(' - ')
                  : acc.UserLabel || acc.FacultyName || `دانشجو: ${acc.UserNo}`;

              if (isLocked) {
                return (
                  <div
                    key={acc.UserNo || idx}
                    className="w-full text-right p-3 rounded-2xl border transition-all flex items-center justify-between bg-base-500/10 border-base-500/25 opacity-55 cursor-not-allowed select-none"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0 bg-base-500/20 text-neutral">
                        <BookOpen className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="text-xs font-bold text-neutral">
                          {displayTitle}
                        </div>
                        <div className="text-[10px] text-neutral mt-0.5">
                          شماره دانشجویی: {acc.UserNo}
                        </div>
                      </div>
                    </div>
                    <span className="text-[9.5px] px-2 py-0.5 rounded-lg font-bold shrink-0 mr-2 bg-base-500/30 text-neutral">
                      طرح کهاد (در دست توسعه)
                    </span>
                  </div>
                );
              }

              return (
                <button
                  key={acc.UserNo || idx}
                  type="button"
                  onClick={() => {
                    const pickedNo = acc.UserNo;
                    const pickedType = acc.UserType || '1';
                    setKahadAccounts(null);
                    handleLogin({ selectedUserNo: pickedNo, selectedUserType: pickedType });
                  }}
                  className={`w-full text-right p-3.5 rounded-2xl border transition-all flex items-center justify-between shadow-sm active:scale-[0.98] cursor-pointer ${
                    isPrimary
                      ? 'bg-primary-soft/30 hover:bg-primary-soft/50 border-primary shadow-primary/10'
                      : 'bg-base-500/15 hover:bg-base-500/25 border-base-500/30 hover:border-primary/50'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                        isPrimary ? 'bg-primary text-white shadow-xs' : 'bg-base-500/25 text-neutral'
                      }`}
                    >
                      <BookOpen className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs font-bold text-base-content">
                          {displayTitle}
                        </span>
                        {isPrimary && (
                          <span className="text-[9.5px] px-2 py-0.5 rounded-full font-black bg-primary text-white">
                            پیشنهادی (رشته اصلی)
                          </span>
                        )}
                        {isKahad && (
                          <span className="text-[9.5px] px-2 py-0.5 rounded-full font-bold bg-base-500/30 text-neutral">
                            دوره کهاد
                          </span>
                        )}
                      </div>
                      <div className="text-[10.5px] text-neutral mt-0.5">
                        شماره دانشجویی: {acc.UserNo}
                      </div>
                    </div>
                  </div>
                  <span
                    className={`text-[10.5px] px-2.5 py-1 rounded-xl font-bold shrink-0 mr-2 transition-all ${
                      isPrimary
                        ? 'bg-primary text-white shadow-sm'
                        : 'bg-base-500/30 text-base-content hover:bg-primary hover:text-white'
                    }`}
                  >
                    انتخاب
                  </span>
                </button>
              );
            });
          })()}
        </div>

        <button
          type="button"
          onClick={() => setKahadAccounts(null)}
          className="w-full py-2.5 text-center text-xs font-bold text-neutral hover:text-base-content transition-colors"
        >
          انصراف
        </button>
      </motion.div>
    </div>,
    document.body
  );

  const restoreManualIfNeeded = () => {
    if (wasManualRef.current && prevManualSessionRef.current) {
      try {
        applyManualSession(prevManualSessionRef.current, { replace: true });
      } catch {}
    }
  };

  const completeLiveConnect = async ({
    sessionData,
    uniId,
    checkBlocked = false,
    t0 = Date.now(),
    mergeMode = 'replace',
    beforeManualSnap = null,
  }) => {
    try {
      busyRef.current = true;
      setPendingConnectMerge(null);
      if (mergeMode === 'replace' && beforeManualSnap) {
        updatePart({
          profile: { isLoggedIn: true, isManualProfile: false, university: uniId },
          schedule: {},
          exams: {},
          courses: [],
          transcripts: [],
          curriculumStats: null,
          curriculumReport: null,
        });
      }
      setSelectedUniversity(uniId);
      applyManualSession(sessionData, { replace: true });
      if (!isSessionAlive()) {
        lastTriedRef.current.failed = true;
        busyRef.current = false;
        try { clearSession(); } catch {}
        restoreManualIfNeeded();
        failLoginFlow(-1, 'نشست معتبر نشد. دوباره تلاش کنید.');
        return;
      }
      const wait0 = MIN_STEP_MS - (Date.now() - t0);
      if (wait0 > 0) await sleep(wait0);
      setLoginStep(1);
      resetSyncState();
      await sleep(350);
      setLoginStep(2);
      let syncBlocked = false;
      try {
        const syncRes = await Promise.race([
          runFullSync({
            force: true,
            mergeMode,
            beforeManualSnap: mergeMode === 'fill_empty' ? beforeManualSnap : null,
            connectedUniId: uniId,
          }),
          sleep(14000).then(() => ({ ok: false, reason: 'timeout' })),
        ]);
        if (checkBlocked && (syncRes?.reason === 'session-expired' || syncRes?.reason === 'no-session')) {
          syncBlocked = true;
        }
      } catch (e) {
        if (checkBlocked && /نشست|session|50216|403/i.test(String(e?.message || e))) syncBlocked = true;
      }
      if (syncBlocked) {
        lastTriedRef.current.failed = true;
        busyRef.current = false;
        try { clearSession(); } catch {}
        restoreManualIfNeeded();
        failLoginFlow(-1, 'نشست معتبر نشد. رمز یا وضعیت حساب را بررسی کنید.');
        return;
      }
      wasManualRef.current = false;
      prevManualSessionRef.current = null;
      manualSnapshotRef.current = null;
      setLoginStep(3);
      setLoginDone(true);
      busyRef.current = false;
      try { sessionStorage.removeItem('sarvestan_manual_logout'); } catch {}
      try {
        const url = new URL(window.location.href);
        if (url.searchParams.has('login')) {
          url.searchParams.delete('login');
          window.history.replaceState({}, '', url.pathname + (url.search ? url.search : ''));
        }
      } catch {}
      await sleep(400);
      closeLoginModal();
      if (typeof onSuccess === 'function') onSuccess();
      else if (!asModal) window.location.replace(window.location.origin + window.location.pathname);
    } catch (err) {
      lastTriedRef.current.failed = true;
      busyRef.current = false;
      try { clearSession(); } catch {}
      restoreManualIfNeeded();
      failLoginFlow(-1, networkErrorMessage(err));
    }
  };

  const mergeChoiceModal =
    pendingConnectMerge &&
    typeof document !== 'undefined' &&
    createPortal(
      <div className="fixed inset-0 z-[1300] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm" dir="rtl">
        <motion.div
          initial={{ scale: 0.95, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          style={{ backgroundColor: 'var(--theme-color-base, #161618)' }}
          className="w-full max-w-[390px] rounded-3xl border border-base-500/60 p-5 shadow-2xl space-y-4 text-right"
        >
          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-2xl bg-primary-soft text-primary grid place-items-center shrink-0">
              <GitMerge className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <h3 className="text-[15px] font-black text-base-content">اتصال به سامانه دانشگاه موفق شد</h3>
              <p className="text-[11px] text-neutral mt-0.5">با اطلاعات پروفایل آزاد قبلی‌ت چه کنیم؟</p>
            </div>
          </div>
          <div className="space-y-2.5">
            <button
              type="button"
              onClick={() => completeLiveConnect({ ...pendingConnectMerge, mergeMode: 'fill_empty' })}
              className="w-full p-3.5 rounded-2xl bg-primary-soft border border-primary/40 hover:bg-primary/20 text-right transition cursor-pointer"
            >
              <p className="text-[13px] font-black text-primary">فقط بخش‌های خالی پر شوند (پیشنهادی)</p>
              <p className="text-[11px] text-neutral mt-1 leading-relaxed">
                نام، برنامه، امتحانات و چارت دستی تو حفظ می‌شن و فقط عکس، امور مالی، کارپوشه و موارد خالی اضافه می‌شن.
              </p>
            </button>
            <button
              type="button"
              onClick={() => completeLiveConnect({ ...pendingConnectMerge, mergeMode: 'replace' })}
              className="w-full p-3.5 rounded-2xl bg-base-500/15 border border-base-500/35 hover:bg-base-500/25 text-right transition cursor-pointer"
            >
              <p className="text-[13px] font-black text-base-content">جایگزینی کامل با اطلاعات دانشگاه</p>
              <p className="text-[11px] text-neutral mt-1 leading-relaxed">
                پروفایل، برنامه هفتگی، امتحانات و دروس با دیتای رسمی سامانه جایگزین می‌شن (تسک‌ها و تایمر مطالعه حفظ می‌شن).
              </p>
            </button>
          </div>
          <button
            type="button"
            onClick={() => {
              setPendingConnectMerge(null);
              restoreManualIfNeeded();
            }}
            className="w-full py-2 text-center text-[12px] font-bold text-neutral hover:text-base-content cursor-pointer"
          >
            انصراف و ماندن در پروفایل آزاد
          </button>
        </motion.div>
      </div>,
      document.body,
    );

  const freeWizardPortal =
    showFreeWizard &&
    typeof document !== 'undefined' &&
    createPortal(
      <FreeProfileWizardModal
        mode="create"
        onClose={() => setShowFreeWizard(false)}
        onComplete={() => {
          setShowFreeWizard(false);
          closeLoginModal();
          if (typeof onSuccess === 'function') onSuccess();
          else if (!asModal) window.location.replace(window.location.origin + window.location.pathname);
        }}
      />,
      document.body,
    );

  if (asModal) {
    if (typeof document === 'undefined') return null;
    return createPortal(
      <div className="fixed inset-0 z-[1100] flex items-end sm:items-center justify-center">
        {kahadModal}
        {mergeChoiceModal}
        {freeWizardPortal}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={handleDismiss}
          className="absolute inset-0 bg-black/70"
        />
        <motion.div
          initial={{ y: '40%', opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: '30%', opacity: 0 }}
          transition={{ type: 'spring', damping: 28, stiffness: 320 }}
          className="relative z-10 w-full max-w-[430px] px-4 py-4 pb-[max(16px,env(safe-area-inset-bottom,16px))]"
        >
          {card}
        </motion.div>
      </div>,
      document.body
    );
  }

  return (
    <div className="min-h-full bg-base text-base-content mobile-shell">
      {kahadModal}
      {mergeChoiceModal}
      {freeWizardPortal}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className="min-h-screen flex flex-col items-center justify-center px-4 py-10"
      >
        {card}
      </motion.div>
    </div>
  );
}