import React from "react"
import ReactDOM from "react-dom/client"
import App from "./App.jsx"
import "./sarv-themes.css"
import "./index.css"

// PWA Service Worker Registration (فقط در نسخه پروداکشن؛ در محیط توسعه هر SW قدیمی پاک می‌شود)
if (typeof window !== 'undefined' && 'serviceWorker' in navigator && !window.Capacitor?.isNativePlatform?.()) {
  window.addEventListener('load', () => {
    if (import.meta.env.DEV) {
      navigator.serviceWorker.getRegistrations().then((regs) => {
        regs.forEach((reg) => reg.unregister().catch(() => {}));
      }).catch(() => {});
      return;
    }
    navigator.serviceWorker
      .register('./sw.js')
      .then((reg) => {
        reg.update().catch(() => {});
      })
      .catch((err) => {
        console.warn('[PWA] Service worker registration error:', err);
      });
  });
}

// Global PWA Install Prompt Listener
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    window.__pwaInstallPrompt = e;
    window.dispatchEvent(new CustomEvent('pwa-installable'));
  });
}

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
