package ir.mjbakhshi.sarvestan;

import android.content.Intent;
import android.content.res.Configuration;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import java.io.IOException;
import java.net.CookieHandler;
import java.net.URI;
import java.util.Collections;
import java.util.List;
import java.util.Map;

import androidx.annotation.NonNull;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private static String sPendingShortcut = null;

    public static synchronized String consumePendingShortcut() {
        String target = sPendingShortcut;
        sPendingShortcut = null;
        return target;
    }

    static {
        SsoLoginPlugin.installGlobalTrustAllSsl();
    }

    @Override
    public void onCreate(Bundle savedInstanceState) {
        SsoLoginPlugin.installGlobalTrustAllSsl();
        registerPlugin(SsoLoginPlugin.class);
        registerPlugin(SsoWebViewPlugin.class);
        registerPlugin(SarvestanClassAlarmPlugin.class);
        registerPlugin(SarvestanWidgetPlugin.class);
        registerPlugin(SarvestanSharePlugin.class);
        registerPlugin(SarvestanIconPlugin.class);
        registerPlugin(SarvestanInstallerPlugin.class);
        registerPlugin(SarvestanSecureStoragePlugin.class);
        super.onCreate(savedInstanceState);
        installIustCookieBypass();
        if (getBridge() != null && getBridge().getWebView() != null) {
            WebView webView = getBridge().getWebView();
            webView.addJavascriptInterface(new Object() {
                @JavascriptInterface
                public boolean openMehestan(String deepLinkUrl) {
                    try {
                        Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(deepLinkUrl));
                        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        startActivity(intent);
                        return true;
                    } catch (Exception e) {
                        try {
                            Intent webIntent = new Intent(Intent.ACTION_VIEW, Uri.parse("https://mjb4khshi.github.io/sarvestan"));
                            webIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                            startActivity(webIntent);
                        } catch (Exception ignored) {}
                        return false;
                    }
                }
            }, "MehestanLauncher");
        }
        SarvestanIconPlugin.syncShortcuts(this, null);
        handleShortcutIntent(getIntent());
    }

    /**
     * گلستان علم و صنعت کوکی‌ها را خودش در جاوااسکریپت مدیریت می‌کند (SavAut → ft/f/seq/ctck).
     * CookieHandler کپکیتور هدر Cookie دستی را با کوکی‌های WebView جایگزین می‌کرد و نشست خراب می‌شد؛
     * برای این دامنه فقط هدر دستی ارسال شود.
     */
    private void installIustCookieBypass() {
        try {
            final CookieHandler original = CookieHandler.getDefault();
            CookieHandler.setDefault(new CookieHandler() {
                private boolean isIust(URI uri) {
                    String host = uri == null ? null : uri.getHost();
                    return host != null && host.endsWith("iust.ac.ir");
                }

                @Override
                public Map<String, List<String>> get(URI uri, Map<String, List<String>> requestHeaders) throws IOException {
                    if (isIust(uri) || original == null) return Collections.emptyMap();
                    return original.get(uri, requestHeaders);
                }

                @Override
                public void put(URI uri, Map<String, List<String>> responseHeaders) throws IOException {
                    if (isIust(uri) || original == null) return;
                    original.put(uri, responseHeaders);
                }
            });
        } catch (Exception ignored) {}
    }

    @Override
    public void onResume() {
        super.onResume();
        SarvestanIconPlugin.syncShortcuts(this, null);
    }

    @Override
    public void onBackPressed() {
        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().evaluateJavascript(
                "(function() { " +
                "  var ev = new CustomEvent('sarvBackButton', { cancelable: true }); " +
                "  var handled = !window.dispatchEvent(ev); " +
                "  return handled; " +
                "})()",
                value -> {
                    if (!"true".equals(value)) {
                        runOnUiThread(() -> super.onBackPressed());
                    }
                }
            );
        } else {
            super.onBackPressed();
        }
    }

    @Override
    public void onConfigurationChanged(@NonNull Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        SarvestanIconPlugin.syncShortcuts(this, null);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleShortcutIntent(intent);
    }

    private void handleShortcutIntent(Intent intent) {
        if (intent == null) return;
        Uri data = intent.getData();
        if (data != null && "sarvestan".equalsIgnoreCase(data.getScheme())) {
            final String fullUri = data.toString();
            String path = data.getPath();
            String host = data.getHost();
            String target = "";
            if (path != null && !path.isEmpty() && !"/".equals(path)) {
                target = path.replace("/", "").trim();
            } else if (host != null) {
                target = host.trim();
            }
            if (!target.isEmpty()) {
                String normalizedTarget = target;
                if (target.contains("task") || target.contains("import") || target.contains("study")) {
                    normalizedTarget = "study";
                }
                final String finalTarget = normalizedTarget;
                sPendingShortcut = finalTarget;
                triggerShortcutInWebView(finalTarget, 400);
                triggerShortcutInWebView(finalTarget, 1000);
                triggerShortcutInWebView(finalTarget, 2000);
            }
            // ارسال کامل URI حاوی دیتای همگام‌سازی مهستان به وب‌ویو
            triggerDeepLinkInWebView(fullUri, 500);
            triggerDeepLinkInWebView(fullUri, 1200);
            triggerDeepLinkInWebView(fullUri, 2500);
        }
    }

    private void triggerDeepLinkInWebView(String fullUri, int delayMs) {
        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().postDelayed(() -> {
                try {
                    String base64Uri = android.util.Base64.encodeToString(fullUri.getBytes("UTF-8"), android.util.Base64.NO_WRAP);
                    getBridge().getWebView().evaluateJavascript(
                        "(function(){ try { var u = decodeURIComponent(escape(window.atob('" + base64Uri + "'))); window.dispatchEvent(new CustomEvent('sarvDeepLink', { detail: u })); } catch(e){} })();",
                        null
                    );
                } catch (Exception ignored) {}
            }, delayMs);
        }
    }

    private void triggerShortcutInWebView(String target, int delayMs) {
        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().postDelayed(() -> {
                getBridge().getWebView().evaluateJavascript(
                    "window.dispatchEvent(new CustomEvent('sarvShortcut', { detail: '" + target + "' }));",
                    null
                );
            }, delayMs);
        }
    }
}
