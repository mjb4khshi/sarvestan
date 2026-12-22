/**
 * سرویس قابلیت‌های بومی ویندوز / دسکتاپ (Tauri v2):
 * - نوتیفیکیشن بومی ویندوز ۱۱ (Action Center / Toast) حتی وقتی پنجره در System Tray مخفی است
 * - زمان‌بند سبک پس‌زمینه برای یادآور کلاس‌ها، امتحانات و مناسبت‌ها
 * - اجرای خودکار همراه با روشن شدن ویندوز (Autostart)
 */

import { isTauriDesktop } from './behestan/nativeHttp';

const DESKTOP_QUEUE_KEY = 'sarvestan_desktop_notif_queue_v1';
let tickerHandle = null;

export async function sendDesktopNotification({ title, body }) {
  if (!isTauriDesktop()) return false;
  try {
    const notif = await import('@tauri-apps/plugin-notification');
    let granted = await notif.isPermissionGranted();
    if (!granted) {
      const perm = await notif.requestPermission();
      granted = perm === 'granted';
    }
    if (!granted) return false;
    notif.sendNotification({ title: String(title || 'سروستان'), body: String(body || '') });
    return true;
  } catch (e) {
    console.warn('[desktopNative] sendNotification error:', e);
    return false;
  }
}

function readQueue() {
  try {
    const raw = localStorage.getItem(DESKTOP_QUEUE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeQueue(list) {
  try {
    localStorage.setItem(DESKTOP_QUEUE_KEY, JSON.stringify(list));
  } catch {}
}

async function flushDueDesktopNotifications() {
  if (!isTauriDesktop()) return;
  const now = Date.now();
  const queue = readQueue();
  if (!queue.length) return;

  const remaining = [];
  let changed = false;

  for (const item of queue) {
    const at = Number(item.triggerAt || item.at || 0);
    if (!at) continue;
    if (at <= now) {
      changed = true;
      const maxStaleMs =
        item.scope === 'celebrations' ? 12 * 60 * 60 * 1000 : 15 * 60 * 1000;
      // اگر از مهلت مجاز یادآور گذشته، نوتیف منقضی را ارسال نکن
      if (now - at <= maxStaleMs) {
        await sendDesktopNotification({
          title: item.title || 'یادآور سروستان',
          body: item.url ? `${item.body || ''}\n${item.url}`.trim() : item.body || '',
        });
      }
    } else {
      remaining.push(item);
    }
  }

  if (changed) writeQueue(remaining);
}

export function startDesktopNotificationTicker() {
  if (!isTauriDesktop() || tickerHandle) return;
  flushDueDesktopNotifications();
  tickerHandle = setInterval(flushDueDesktopNotifications, 30 * 1000);
}

export async function scheduleDesktopReminders(items = [], replaceScope = 'classes') {
  if (!isTauriDesktop()) return { scheduled: 0, ids: [] };
  startDesktopNotificationTicker();

  const now = Date.now();
  const incoming = (items || [])
    .filter((it) => Number(it.triggerAt || it.at || 0) > now)
    .map((it) => ({
      id: it.id,
      scope: replaceScope,
      title: it.title || 'یادآور سروستان',
      body: it.body || '',
      url: it.url || null,
      triggerAt: Number(it.triggerAt || it.at),
    }));

  const existing = readQueue().filter((x) => x.scope !== replaceScope);
  writeQueue([...existing, ...incoming]);

  // درخواست مجوز نوتیفیکیشن همان لحظه تا هنگام رسیدن زمان کلاس آماده باشد
  try {
    const notif = await import('@tauri-apps/plugin-notification');
    if (!(await notif.isPermissionGranted())) {
      await notif.requestPermission();
    }
  } catch {}

  return { scheduled: incoming.length, ids: incoming.map((x) => x.id) };
}

export async function getDesktopAutostart() {
  if (!isTauriDesktop()) return false;
  try {
    const { isEnabled } = await import('@tauri-apps/plugin-autostart');
    return Boolean(await isEnabled());
  } catch {
    return false;
  }
}

export async function setDesktopAutostart(enabled) {
  if (!isTauriDesktop()) return false;
  try {
    const { enable, disable, isEnabled } = await import('@tauri-apps/plugin-autostart');
    if (enabled) await enable();
    else await disable();
    return Boolean(await isEnabled());
  } catch (e) {
    console.warn('[desktopNative] autostart error:', e);
    return false;
  }
}
