/**
 * سرویس آپدیتر بومی دسکتاپ (Tauri v2 Updater Plugin)
 * بررسی، دانلود امن (دارای امضای Ed25519)، نصب و راه‌اندازی مجدد خودکار
 * روی ویندوز (.exe)، macOS (.dmg/.app.tar.gz) و لینوکس (.AppImage).
 */

import { isTauriDesktop } from './behestan/nativeHttp';

export async function checkDesktopNativeUpdate() {
  if (!isTauriDesktop()) return null;
  try {
    const { check } = await import('@tauri-apps/plugin-updater');
    const update = await check();
    if (!update) return { available: false, update: null };
    return {
      available: true,
      version: update.version,
      body: update.body || '',
      date: update.date || null,
      update,
    };
  } catch (e) {
    console.warn('[desktopUpdater] check failed:', e);
    return { available: false, error: e?.message || String(e), update: null };
  }
}

export async function installDesktopNativeUpdate(update, onProgress) {
  if (!isTauriDesktop() || !update) {
    throw new Error('آپدیت دسکتاپ در دسترس نیست.');
  }
  let downloaded = 0;
  let total = 0;
  await update.downloadAndInstall((event) => {
    if (event.event === 'Started') {
      total = Number(event.data?.contentLength || 0);
      onProgress?.({ stage: 'started', downloaded: 0, total, percent: 0 });
    } else if (event.event === 'Progress') {
      downloaded += Number(event.data?.chunkLength || 0);
      const percent = total > 0 ? Math.min(100, Math.round((downloaded / total) * 100)) : 0;
      onProgress?.({ stage: 'progress', downloaded, total, percent });
    } else if (event.event === 'Finished') {
      onProgress?.({ stage: 'finished', downloaded, total, percent: 100 });
    }
  });

  const { relaunch } = await import('@tauri-apps/plugin-process');
  await relaunch();
}
