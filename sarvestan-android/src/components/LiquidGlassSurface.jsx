import React, { Component, Suspense, useEffect, useState } from 'react';
import { getAnimationLevel } from '../services/animationSettings';

const LazyGlisseInner = React.lazy(() => import('./LiquidGlassInner'));

let cachedSupport = null;

/**
 * تشخیص قابلیت شکست نور شفاف عدسی (فقط Chromium مدرن روی وب/افزونه/Android WebView)
 * روی Safari / Firefox / WebView قدیمی بی‌صدا false برمی‌گرداند.
 */
export function supportsLiquidGlass() {
  if (cachedSupport !== null) return cachedSupport;
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    cachedSupport = false;
    return false;
  }
  try {
    const hasBackdrop =
      typeof window.CSS?.supports === 'function' &&
      (window.CSS.supports('backdrop-filter', 'blur(1px)') ||
        window.CSS.supports('-webkit-backdrop-filter', 'blur(1px)'));
    const ua = navigator.userAgent || '';
    const chromeMatch = ua.match(/(?:Chrome|Chromium|Edg)\/(\d+)/);
    const chromeVer = chromeMatch ? parseInt(chromeMatch[1], 10) : 0;
    const isModernChromium = Boolean(window.chrome) || chromeVer >= 110;
    const isFirefoxOrSafariOnly = /Firefox\//i.test(ua) || (/Safari\//i.test(ua) && !chromeMatch);

    cachedSupport = Boolean(hasBackdrop && isModernChromium && !isFirefoxOrSafariOnly);
  } catch {
    cachedSupport = false;
  }
  return cachedSupport;
}

class GlassErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { failed: false };
  }
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {}
  render() {
    if (this.state.failed) return this.props.fallback;
    return this.props.children;
  }
}

export default function LiquidGlassSurface({
  className = '',
  style,
  fallbackClassName,
  fallbackStyle,
  interactive = false,
  tint,
  children,
  dir,
}) {
  const [animLevel, setAnimLevel] = useState(getAnimationLevel);

  useEffect(() => {
    const onAnim = (e) => {
      setAnimLevel(e?.detail?.level ?? getAnimationLevel());
    };
    window.addEventListener('sarvestanAnimationLevelChanged', onAnim);
    return () => window.removeEventListener('sarvestanAnimationLevelChanged', onAnim);
  }, []);

  const canUseGlass = animLevel === 2 && supportsLiquidGlass();
  const fallbackNode = (
    <div dir={dir} className={fallbackClassName ?? className} style={fallbackStyle ?? style}>
      {children}
    </div>
  );

  if (!canUseGlass) {
    return fallbackNode;
  }

  return (
    <GlassErrorBoundary fallback={fallbackNode}>
      <Suspense fallback={fallbackNode}>
        <div dir={dir} className="contents">
          <LazyGlisseInner
            interactive={interactive}
            tint={tint}
            className={className}
            style={style}
          >
            {children}
          </LazyGlisseInner>
        </div>
      </Suspense>
    </GlassErrorBoundary>
  );
}
