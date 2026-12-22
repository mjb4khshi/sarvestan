package ir.mjbakhshi.sarvestan;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.util.Log;

import androidx.core.app.NotificationCompat;

import org.json.JSONObject;

/** نمایش نوتیف یادآوری کلاس و سامانه‌ها — ۱۰ دقیقه قبل، لحظه شروع یا یادآور رزرو غذای سماد */
public class ClassReminderReceiver extends BroadcastReceiver {

    public static final String CHANNEL_ID = "sarvestan_class_reminders";
    public static final String EXTRA_TITLE = "title";
    public static final String EXTRA_BODY = "body";
    public static final String EXTRA_NOTIF_ID = "notifId";
    public static final String EXTRA_URL = "url";
    public static final String EXTRA_DND_MODE = "dnd_mode";
    public static final String EXTRA_TRIGGER_AT = "triggerAtMs";
    public static final String EXTRA_KIND = "kind";

    private static final String ALARM_PREFS = "sarvestan_alarms";
    private static final String ALARM_ITEMS_KEY = "items";
    private static final long STALE_CLASS_MS = 20L * 60_000L;
    private static final long STALE_EXAM_SAMAD_MS = 120L * 60_000L;
    private static final long STALE_CELEBRATION_MS = 12L * 60L * 60_000L;

    private static void removeFiredFromPrefs(Context ctx, int notifId) {
        if (ctx == null || notifId == 0) return;
        try {
            SharedPreferences sp = ctx.getSharedPreferences(ALARM_PREFS, Context.MODE_PRIVATE);
            JSONObject map = new JSONObject(sp.getString(ALARM_ITEMS_KEY, "{}"));
            String key = String.valueOf(notifId);
            if (map.has(key)) {
                map.remove(key);
                sp.edit().putString(ALARM_ITEMS_KEY, map.toString()).apply();
            }
        } catch (Exception ignore) {}
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        if (context == null || intent == null) return;

        String title = intent.getStringExtra(EXTRA_TITLE);
        String body = intent.getStringExtra(EXTRA_BODY);
        int notifId = intent.getIntExtra(EXTRA_NOTIF_ID, 0);
        String url = intent.getStringExtra(EXTRA_URL);
        String dndMode = intent.getStringExtra(EXTRA_DND_MODE);
        long triggerAtMs = intent.getLongExtra(EXTRA_TRIGGER_AT, 0L);
        String kind = intent.getStringExtra(EXTRA_KIND);

        // پاک کردن آیتم شلیک‌شده از SharedPreferences
        removeFiredFromPrefs(context, notifId);

        long maxStaleMs = "celebration".equals(kind)
                ? STALE_CELEBRATION_MS
                : ("exam".equals(kind) || "samad".equals(kind))
                        ? STALE_EXAM_SAMAD_MS
                        : STALE_CLASS_MS;
        boolean isStale = triggerAtMs > 0L && (System.currentTimeMillis() - triggerAtMs) > maxStaleMs;

        NotificationManager nm =
                (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        // اعمال حالت مزاحم نشوید:
        // - برای پایان کلاس (end) حتی اگر آلارم منقضی شده باشد حتماً سایلنت را خاموش کن تا گوشی قفل نشود
        // - برای شروع کلاس (start) اگر منقضی شده بود اعمال نکن
        if (dndMode != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            try {
                if (nm.isNotificationPolicyAccessGranted()) {
                    if ("end".equalsIgnoreCase(dndMode)) {
                        nm.setInterruptionFilter(NotificationManager.INTERRUPTION_FILTER_ALL);
                    } else if ("start".equalsIgnoreCase(dndMode) && !isStale) {
                        nm.setInterruptionFilter(NotificationManager.INTERRUPTION_FILTER_PRIORITY);
                    }
                }
            } catch (Exception ignore) {}
        }

        if (isStale) {
            Log.i("SarvestanClassAlarms", "Skipped stale reminder id=" + notifId + " kind=" + kind);
            return;
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel ch = new NotificationChannel(
                    CHANNEL_ID,
                    "یادآوری کلاس‌ها و رزرو غذا",
                    NotificationManager.IMPORTANCE_HIGH);
            ch.setDescription("اعلان‌های هوشمند پیش از شروع کلاس‌ها و یادآوری رزرو غذای سماد");
            ch.enableVibration(true);
            ch.setVibrationPattern(new long[]{0, 250, 200, 250});
            ch.setLockscreenVisibility(android.app.Notification.VISIBILITY_PUBLIC);
            nm.createNotificationChannel(ch);
        }

        Intent open;
        if (url != null && !url.trim().isEmpty()) {
            open = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        } else {
            open = context.getPackageManager()
                    .getLaunchIntentForPackage(context.getPackageName());
            if (open == null) open = new Intent();
        }

        PendingIntent pi = PendingIntent.getActivity(
                context,
                notifId,
                open,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        int iconRes = R.drawable.ic_stat_sarvestan;

        NotificationCompat.Builder b = new NotificationCompat.Builder(context, CHANNEL_ID)
                .setSmallIcon(iconRes)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
                .setAutoCancel(true)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setDefaults(NotificationCompat.DEFAULT_ALL)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setContentIntent(pi);

        if (url != null && url.contains("/fal")) {
            b.addAction(0, "گرفتن فال حافظ", pi);
        }

        try {
            nm.notify(notifId, b.build());
        } catch (SecurityException e) {
            Log.e("SarvestanClassAlarms", "notify failed: POST_NOTIFICATIONS missing", e);
        } catch (Exception e) {
            Log.e("SarvestanClassAlarms", "notify failed", e);
        }
    }
}
