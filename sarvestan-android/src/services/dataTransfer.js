/**
 * Sarvestan Data Transfer Engine
 * Supports:
 * 1. JSON file Export / Import
 * 2. Animated QR Stream Export / Reassembly
 * 100% Client-Side, Zero Server, Zero MITM
 */

import {
  BACKUP_STORAGE_KEYS,
  LIVE_DATA_KEYS,
  CUSTOM_SCHEDULE_KEYS,
  REPORT_107_INDEX_KEY,
  QR_RESOLVED_RULES_KEY,
  CURRICULUM_OVERRIDES_KEY,
} from '../constants/storageKeys.js';
import { applyAnimationLevel, getAnimationLevel } from './animationSettings';
import { requestWidgetSync } from './androidWidget';
import { rearmIfEnabled } from './classAlarms';
import { buildResolvedRulesSnapshot } from './curriculum/index.js';
import { adaptBehestan2ToCanonical } from './adapter/behestan2CurriculumAdapter.js';

const STORAGE_KEYS = BACKUP_STORAGE_KEYS;

const PROTOCOL_HEADER = 'SRV1';
const CHUNK_SIZE = 480; // High-readability density: produces large, sharp QR blocks for instant camera locking

function shrinkCoursesForQr(courses) {
  if (!Array.isArray(courses)) return courses;
  return courses.map((c) => ({
    id: c.id,
    code: c.code,
    name: c.name,
    group: c.group,
    units: c.units,
    grade: c.grade,
    gradeMode: c.gradeMode,
    status: c.status,
    regStatus: c.regStatus,
    type: c.type,
    professor: c.professor,
    instructor: c.instructor,
    includeInGpa: c.includeInGpa,
    color: c.color,
    classType: c.classType,
    category: c.category,
    termId: c.termId,
    isRegistration: c.isRegistration,
    isDropped: c.isDropped,
  }));
}

/**
 * Creates a clean snapshot of all stored student data
 */
export function exportSnapshotBundle({ shrinkPhoto = false } = {}) {
  const bundle = {
    version: '2.2',
    exportedAt: new Date().toISOString(),
    data: {},
  };

  for (const key of STORAGE_KEYS) {
    try {
      const raw = localStorage.getItem(key);
      if (raw !== null && raw !== undefined) {
        try {
          bundle.data[key] = JSON.parse(raw);
        } catch {
          bundle.data[key] = raw;
        }
      }
    } catch {}
  }

  // Lightweight QR stream optimizations:
  // Removes 100KB+ base64 student photo and bulky raw Behestan workflow dumps
  if (shrinkPhoto) {
    if (bundle.data.sarvestan_live_profile) {
      bundle.data.sarvestan_live_profile = { ...bundle.data.sarvestan_live_profile };
      delete bundle.data.sarvestan_live_profile.photo;
      bundle.data.sarvestan_live_profile.photoLight = true;
    }
    // Delete bulky server-side workflows (not needed for schedule/grades/dashboard)
    delete bundle.data.sarvestan_live_workflows;

    // Preserve essential course fields for grades, GPA simulator, colors, and TA/status accuracy
    if (Array.isArray(bundle.data.sarvestan_live_courses)) {
      bundle.data.sarvestan_live_courses = shrinkCoursesForQr(bundle.data.sarvestan_live_courses);
    }

    // استراتژی دولایه QR برای قوانین ۱۰۷:
    // لایه ۱: حذف کش کامل دانشکده‌ها (sarvestan_live_report107_index)
    // لایه ۲: تزریق اسنپ‌شات فوق‌فشرده قوانین حل‌شده (sarvestan_qr_resolved_rules)
    try {
      const rep284 = bundle.data.sarvestan_live_curriculum_report;
      const raw107 = bundle.data[REPORT_107_INDEX_KEY];
      const rawPrereq = bundle.data.sarvestan_live_prereq_graph;
      if (rep284 && (raw107 || rawPrereq)) {
        const uniId =
          raw107?.universityId ||
          bundle.data.sarvestan_selected_university ||
          bundle.data.sarvestan_live_profile?.university ||
          'kntu';
        const canon = adaptBehestan2ToCanonical({
          curriculumReport: rep284,
          report107Index: raw107,
          prereqGraph: rawPrereq,
          profile: bundle.data.sarvestan_live_profile || {},
          universityId: uniId,
        });
        const snap = buildResolvedRulesSnapshot({
          blueprint: canon.blueprint,
          catalog: canon.catalog,
          profile: bundle.data.sarvestan_live_profile || {},
          overrides: bundle.data[CURRICULUM_OVERRIDES_KEY] || null,
        });
        if (snap) {
          bundle.data[QR_RESOLVED_RULES_KEY] = snap;
        }
      } else {
        const existingQrRaw = localStorage.getItem(QR_RESOLVED_RULES_KEY);
        if (existingQrRaw) {
          try {
            bundle.data[QR_RESOLVED_RULES_KEY] = JSON.parse(existingQrRaw);
          } catch {}
        }
      }
    } catch {}
    delete bundle.data[REPORT_107_INDEX_KEY];
    delete bundle.data.sarvestan_live_prereq_graph;
  }

  return bundle;
}

/**
 * Shrinks a base64 student portrait to an ultra-compact thumbnail (~1.5KB)
 * for lightning-fast QR transmission while maintaining crisp profile display.
 */
export async function shrinkBase64Photo(rawBase64, { maxDim = 96, quality = 0.45 } = {}) {
  if (!rawBase64 || typeof rawBase64 !== 'string') return null;
  if (!rawBase64.startsWith('data:image')) return rawBase64;
  if (typeof document === 'undefined') return rawBase64;

  return new Promise((resolve) => {
    let settled = false;
    const finish = (v) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(v);
    };
    const timer = setTimeout(() => finish(null), 1500);
    try {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        try {
          const nw = img.naturalWidth || img.width || maxDim;
          const nh = img.naturalHeight || img.height || maxDim;
          const scale = Math.min(1, maxDim / Math.max(nw, nh));
          const dw = Math.max(1, Math.round(nw * scale));
          const dh = Math.max(1, Math.round(nh * scale));

          const canvas = document.createElement('canvas');
          canvas.width = dw;
          canvas.height = dh;
          const ctx = canvas.getContext('2d');
          if (!ctx) return finish(null);

          ctx.drawImage(img, 0, 0, dw, dh);

          // WebP gives superior compression for portraits
          let out = canvas.toDataURL('image/webp', quality);
          if (!out || !out.startsWith('data:image/webp') || out.length >= rawBase64.length) {
            out = canvas.toDataURL('image/jpeg', quality);
          }
          finish(out && out.length < rawBase64.length ? out : rawBase64);
        } catch {
          finish(null);
        }
      };
      img.onerror = () => finish(null);
      img.src = rawBase64;
    } catch {
      finish(null);
    }
  });
}

/**
 * Creates a clean snapshot bundle asynchronously, with high-efficiency photo thumbnail compression
 */
export async function exportSnapshotBundleAsync({ shrinkPhoto = false } = {}) {
  if (!shrinkPhoto) {
    return exportSnapshotBundle({ shrinkPhoto: false });
  }
  let rawPhoto = null;
  try {
    const rawProf = localStorage.getItem('sarvestan_live_profile');
    rawPhoto = rawProf ? JSON.parse(rawProf)?.photo : null;
  } catch {}
  const bundle = exportSnapshotBundle({ shrinkPhoto: true });
  if (rawPhoto && bundle.data.sarvestan_live_profile) {
    try {
      const shrunk = await shrinkBase64Photo(rawPhoto, { maxDim: 96, quality: 0.45 });
      if (shrunk) {
        bundle.data.sarvestan_live_profile.photo = shrunk;
      }
      bundle.data.sarvestan_live_profile.photoLight = true;
    } catch {}
  }
  return bundle;
}

/**
 * Compresses string using gzip when available, with raw fallback
 */
export async function compressString(str) {
  if (typeof CompressionStream !== 'undefined') {
    try {
      const stream = new Blob([new TextEncoder().encode(str)]).stream().pipeThrough(new CompressionStream('gzip'));
      const buf = await new Response(stream).arrayBuffer();
      let binary = '';
      const bytes = new Uint8Array(buf);
      const len = bytes.byteLength;
      for (let i = 0; i < len; i++) {
        binary += String.fromCharCode(bytes[i]);
      }
      return 'gz:' + btoa(binary);
    } catch (e) {
      console.warn('[dataTransfer] compression fallback:', e);
    }
  }
  return 'raw:' + encodeURIComponent(str);
}

/**
 * Decompresses string using gzip or raw fallback
 */
export async function decompressString(payload) {
  if (typeof payload !== 'string') return '';
  if (payload.startsWith('gz:') && typeof DecompressionStream !== 'undefined') {
    const binary = atob(payload.slice(3));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    return await new Response(stream).text();
  }
  if (payload.startsWith('raw:')) {
    return decodeURIComponent(payload.slice(4));
  }
  return payload;
}

/**
 * Prepares an array of QR chunks for animated display
 */
export async function generateQrChunks(bundle, { chunkSize = CHUNK_SIZE } = {}) {
  const jsonStr = JSON.stringify(bundle);
  const compressed = await compressString(jsonStr);

  const sessionId = Math.random().toString(36).substring(2, 6).toUpperCase();
  const totalLength = compressed.length;
  const numChunks = Math.ceil(totalLength / chunkSize);

  const chunks = [];
  for (let i = 0; i < numChunks; i++) {
    const start = i * chunkSize;
    const end = Math.min(start + chunkSize, totalLength);
    const slice = compressed.slice(start, end);
    const frameIndex = i + 1;
    // Format: SRV1|SESSION_ID|INDEX|TOTAL|DATA
    const framePayload = `${PROTOCOL_HEADER}|${sessionId}|${frameIndex}|${numChunks}|${slice}`;
    chunks.push({
      frameIndex,
      totalChunks: numChunks,
      sessionId,
      payload: framePayload,
    });
  }

  return {
    sessionId,
    totalChunks: numChunks,
    uncompressedBytes: jsonStr.length,
    compressedBytes: compressed.length,
    chunks,
  };
}

/**
 * State manager for the scanner camera stream to reassemble incoming frames
 */
export class QrStreamReassembler {
  constructor({ onProgress, onComplete, onError } = {}) {
    this.onProgress = onProgress || (() => {});
    this.onComplete = onComplete || (() => {});
    this.onError = onError || (() => {});
    this.currentSessionId = null;
    this.totalChunks = 0;
    this.receivedChunks = new Map();
    this.isDone = false;
  }

  reset() {
    this.currentSessionId = null;
    this.totalChunks = 0;
    this.receivedChunks.clear();
    this.isDone = false;
  }

  feedFrame(rawText) {
    if (this.isDone || !rawText || typeof rawText !== 'string') return;
    if (!rawText.startsWith(PROTOCOL_HEADER + '|')) return;

    const parts = rawText.split('|');
    if (parts.length < 5) return;

    const [, sessionId, strIndex, strTotal, chunkData] = parts;
    const frameIndex = parseInt(strIndex, 10);
    const total = parseInt(strTotal, 10);

    if (!sessionId || isNaN(frameIndex) || isNaN(total) || total <= 0) return;

    // If new session detected, restart collector
    if (this.currentSessionId !== sessionId) {
      this.currentSessionId = sessionId;
      this.totalChunks = total;
      this.receivedChunks.clear();
    }

    if (!this.receivedChunks.has(frameIndex)) {
      this.receivedChunks.set(frameIndex, chunkData);

      const receivedCount = this.receivedChunks.size;
      const progressPercent = Math.min(100, Math.round((receivedCount / this.totalChunks) * 100));

      this.onProgress({
        sessionId,
        receivedCount,
        totalChunks: this.totalChunks,
        progressPercent,
        latestFrame: frameIndex,
      });

      if (receivedCount === this.totalChunks) {
        this.isDone = true;
        this._finalizeAssembly();
      }
    }
  }

  async _finalizeAssembly() {
    try {
      let combined = '';
      for (let i = 1; i <= this.totalChunks; i++) {
        combined += this.receivedChunks.get(i) || '';
      }
      const decompressedJson = await decompressString(combined);
      const bundle = JSON.parse(decompressedJson);
      this.onComplete(bundle);
    } catch (err) {
      console.error('[dataTransfer] reassembly error:', err);
      this.onError(err);
    }
  }
}

/**
 * Ingests a bundle into localStorage (and chrome.storage if available)
 */
export async function applyBundleToStorage(bundle) {
  if (!bundle?.data || typeof bundle.data !== 'object') {
    throw new Error('فایل یا داده انتخاب‌شده نامعتبر است.');
  }

  const { data } = bundle;
  let itemsApplied = 0;

  const TRANSIENT_OR_EXCLUDED = new Set([
    'sarvestan_feed_cache',
    'sarvestan_bat_scheduled_ids',
    'sarv_active_study_timer_v2',
    'sarvestan_class_reminders_ids',
    'sarvestan_saved_creds',
  ]);

  // پاک‌سازی کلیدهای تداخلی و قدیمی دستگاه مقصد پیش از نوشتن داده‌های بکاپ
  const keysToClear = new Set(CUSTOM_SCHEDULE_KEYS);
  const bundleHasLiveData = LIVE_DATA_KEYS.some((k) => data[k] !== undefined);
  if (bundleHasLiveData) {
    LIVE_DATA_KEYS.forEach((k) => keysToClear.add(k));
    if (data[QR_RESOLVED_RULES_KEY] === undefined) {
      keysToClear.add(QR_RESOLVED_RULES_KEY);
    }
  }
  const removedKeys = [];
  for (const k of keysToClear) {
    if (data[k] === undefined) {
      try {
        localStorage.removeItem(k);
        removedKeys.push(k);
      } catch {}
    }
  }

  // مهاجرت کلید منسوخ sarvestan_dnd_during_class از بکاپ‌های قدیمی
  if (data.sarvestan_dnd_during_class !== undefined && data.sarvestan_class_reminders_settings && typeof data.sarvestan_class_reminders_settings === 'object') {
    data.sarvestan_class_reminders_settings = {
      ...data.sarvestan_class_reminders_settings,
      dndDuringClass:
        data.sarvestan_class_reminders_settings.dndDuringClass ??
        (data.sarvestan_dnd_during_class === true || data.sarvestan_dnd_during_class === 'true'),
    };
  }

  for (const [key, value] of Object.entries(data)) {
    if (TRANSIENT_OR_EXCLUDED.has(key) || key === 'sarvestan_dnd_during_class') continue;
    if (!STORAGE_KEYS.includes(key) && !key.startsWith('sarvestan_') && !key.startsWith('sarv_')) continue;
    try {
      const valStr = typeof value === 'string' ? value : JSON.stringify(value);
      localStorage.setItem(key, valStr);
      itemsApplied++;
    } catch (e) {
      console.warn('[dataTransfer] write storage error:', key, e);
    }
  }

  // اگر بکاپ بازیابی‌شده متعلق به بهستان/گلستان است (نه پروفایل آزاد)،
  // نشست آفلاین/آزاد قدیمی دستگاه مقصد نباید آن را به‌عنوان پروفایل آزاد بشناسد
  try {
    if (data.sarvestan_live_profile && data.sarvestan_live_profile.isManualProfile !== true) {
      const rawSess = localStorage.getItem('sarvestan_mobile_session');
      if (rawSess) {
        const parsedSess = JSON.parse(rawSess);
        if (parsedSess?.authMode === 'manual' && !(parsedSess?.sid && parsedSess?.ticket)) {
          localStorage.removeItem('sarvestan_mobile_session');
        }
      }
    }
  } catch {}

  // Also sync to chrome.storage if running in extension
  if (typeof chrome !== 'undefined' && chrome.storage?.local) {
    try {
      if (removedKeys.length) {
        await chrome.storage.local.remove(removedKeys);
      }
      const cleanObj = {};
      for (const [key, value] of Object.entries(data)) {
        if (TRANSIENT_OR_EXCLUDED.has(key) || key === 'sarvestan_dnd_during_class') continue;
        cleanObj[key] = value;
      }
      await chrome.storage.local.set(cleanObj);
    } catch {}
  }

  // Notify store and all components of full data update
  try {
    applyAnimationLevel(getAnimationLevel());
    window.dispatchEvent(new CustomEvent('sarvestan_data_restored', { detail: { count: itemsApplied } }));
    window.dispatchEvent(new CustomEvent('sarvStudyUpdated'));
    window.dispatchEvent(new CustomEvent('sarvestan:curriculum-update'));
    window.dispatchEvent(new CustomEvent('sarvestanAnimationLevelChanged', { detail: { level: getAnimationLevel() } }));
    window.dispatchEvent(new CustomEvent('sarvDashboardWidgetsUpdated'));
    window.dispatchEvent(new CustomEvent('sarvThemeChanged'));
    window.dispatchEvent(new StorageEvent('storage', { key: 'sarvestan_live_profile' }));
    requestWidgetSync();
    rearmIfEnabled({ force: true }).catch(() => {});
  } catch {}

  return { ok: true, itemsApplied };
}

/**
 * Downloads bundle as a .json file (with native share on Android / Mobile)
 */
export async function downloadJsonBundle(bundle) {
  const std = bundle.data?.sarvestan_live_profile?.studentId || 'student';
  const date = new Date().toISOString().slice(0, 10);
  const fileName = `sarvestan-backup-${std}-${date}.json`;
  const jsonStr = JSON.stringify(bundle, null, 2);

  // If Capacitor native share plugin is present (Android)
  if (typeof window !== 'undefined' && window.Capacitor?.Plugins?.SarvestanShare?.shareFile) {
    try {
      await window.Capacitor.Plugins.SarvestanShare.shareFile({
        content: jsonStr,
        filename: fileName,
        mimeType: 'application/json',
        title: 'فایل پشتیبان سروستان',
      });
      return;
    } catch (e) {
      console.warn('[downloadJsonBundle native err]', e);
    }
  }

  // If Web Share API is available (iOS Safari / Mobile Chrome)
  if (typeof navigator !== 'undefined' && navigator.share) {
    try {
      const file = new File([jsonStr], fileName, { type: 'application/json' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: 'پشتیبان سروستان',
          text: `فایل پشتیبان سروستان (${fileName})`,
        });
        return;
      }
    } catch (e) {
      if (e.name === 'AbortError') return;
      console.warn('[share api err]', e);
    }
  }

  // Standard Web Download fallback (Desktop browsers)
  const blob = new Blob([jsonStr], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 1000);
}

/**
 * بی‌نام‌سازی کامل گزارش ۲۸۴ برای تولید قالب قابل اشتراک‌گذاری رشته (بدون نام، شماره دانشجویی، معدل یا نمره)
 */
export function sanitizeCurriculumReportAnonymous(report284) {
  if (!report284 || !Array.isArray(report284.categories) || report284.categories.length === 0) {
    return null;
  }
  return {
    schemaVersion: 2,
    studentId: '',
    fullName: '',
    advisor: '',
    gpa: null,
    passedUnits: 0,
    totalUnitsRequired: Number(report284.totalUnitsRequired) || 0,
    programSignature: report284.programSignature || null,
    officialEquivalences: Array.isArray(report284.officialEquivalences)
      ? report284.officialEquivalences.map((eq) => ({
          courseCode: eq.courseCode,
          courseName: eq.courseName,
          equivCode: eq.equivCode,
          equivName: eq.equivName,
          categoryTitle: eq.categoryTitle,
        }))
      : [],
    categories: report284.categories.map((cat) => ({
      title: cat.title,
      minCourses: Number(cat.minCourses) || 0,
      maxCourses: Number(cat.maxCourses) || Number(cat.minCourses) || 0,
      passedCourses: 0,
      minUnits: Number(cat.minUnits) || 0,
      maxUnits: Number(cat.maxUnits) || Number(cat.minUnits) || 0,
      passedUnits: 0,
      isOutside: Boolean(cat.isOutside),
      isElectivePoolOnly: Boolean(cat.isElectivePoolOnly),
      courses: (cat.courses || []).map((c) => ({
        code: c.code,
        name: c.name,
        units: Number(c.units) || 0,
        kind: c.equivCode ? 'معادل' : '',
        isEquivalent: Boolean(c.equivCode),
        equivCode: c.equivCode || null,
        equivName: c.equivName || '',
        takenUnits: null,
        termId: null,
        status: '',
        isPassed: false,
        type: c.type || cat.title,
      })),
    })),
    isAnonymousTemplate: true,
    fetchedAt: Date.now(),
  };
}

/**
 * خروجی قالب بی‌نام چارت رشته (ساختار ۲۸۴ بدون نمره/سوابق + قوانین حل‌شده ۱۰۷)
 */
export function exportAnonymousCurriculumTemplate(sourceData = null) {
  const readLocalJson = (key) => {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  };

  const rep284 = sourceData?.curriculumReport ?? readLocalJson('sarvestan_live_curriculum_report');
  const anon284 = sanitizeCurriculumReportAnonymous(rep284);
  if (!anon284) {
    throw new Error('ساختار چارت (گزارش ۲۸۴) برای ساخت قالب موجود نیست.');
  }

  const raw107 = sourceData?.report107Index ?? readLocalJson(REPORT_107_INDEX_KEY);
  const existingQr = sourceData?.qrResolvedRules ?? readLocalJson(QR_RESOLVED_RULES_KEY);
  const uniId =
    sourceData?.universityId ||
    raw107?.universityId ||
    readLocalJson('sarvestan_selected_university') ||
    'kntu';

  let resolvedSnapshot = null;
  if (raw107?.faculties) {
    const canon = adaptBehestan2ToCanonical({
      curriculumReport: anon284,
      report107Index: raw107,
      universityId: uniId,
    });
    resolvedSnapshot = buildResolvedRulesSnapshot({
      blueprint: canon.blueprint,
      catalog: canon.catalog,
    });
  } else if (existingQr && existingQr.v === 1) {
    resolvedSnapshot = { ...existingQr };
  }

  return {
    type: 'sarvestan_curriculum_template',
    version: 1,
    exportedAt: new Date().toISOString(),
    universityId: uniId,
    programSignature: anon284.programSignature || null,
    totalUnitsRequired: anon284.totalUnitsRequired,
    blueprint284: anon284,
    resolvedRulesSnapshot: resolvedSnapshot,
  };
}

/**
 * ایمپورت قالب بی‌نام چارت رشته برای کاربران وب بدون نیاز به اکستنشن (بدون دستکاری کارنامه یا تیک‌های دستی قبلی)
 */
export async function importAnonymousCurriculumTemplate(
  template,
  { preserveManualOverrides = true } = {},
) {
  if (!template || template.type !== 'sarvestan_curriculum_template') {
    throw new Error('فایل قالب چارت معتبر نیست.');
  }
  const cleanBlueprint = sanitizeCurriculumReportAnonymous(template.blueprint284);
  if (!cleanBlueprint) {
    throw new Error('ساختار سرفصل‌های قالب چارت خالی یا نامعتبر است.');
  }

  try {
    localStorage.setItem('sarvestan_live_curriculum_report', JSON.stringify(cleanBlueprint));
    if (template.resolvedRulesSnapshot && template.resolvedRulesSnapshot.v === 1) {
      localStorage.setItem(QR_RESOLVED_RULES_KEY, JSON.stringify(template.resolvedRulesSnapshot));
    }
    if (!preserveManualOverrides) {
      localStorage.removeItem(CURRICULUM_OVERRIDES_KEY);
    }
  } catch (e) {
    throw new Error(`خطا در ذخیره قالب چارت: ${e?.message || e}`);
  }

  if (typeof chrome !== 'undefined' && chrome.storage?.local) {
    try {
      const toSet = { sarvestan_live_curriculum_report: cleanBlueprint };
      if (template.resolvedRulesSnapshot && template.resolvedRulesSnapshot.v === 1) {
        toSet[QR_RESOLVED_RULES_KEY] = template.resolvedRulesSnapshot;
      }
      await chrome.storage.local.set(toSet);
      if (!preserveManualOverrides) {
        await chrome.storage.local.remove([CURRICULUM_OVERRIDES_KEY]);
      }
    } catch {}
  }

  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('sarvestan:curriculum-update'));
      window.dispatchEvent(new CustomEvent('sarvestan_data_restored', { detail: { templateImported: true } }));
    }
  } catch {}

  return {
    ok: true,
    categoriesCount: cleanBlueprint.categories.length,
    hasRulesSnapshot: Boolean(template.resolvedRulesSnapshot?.rbc),
  };
}
