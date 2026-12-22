import React, { Component, Suspense, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { getAnimationLevel } from '../services/animationSettings';
import { supportsLiquidGlass } from './LiquidGlassSurface';

const LazyGlisseSwitch = React.lazy(() =>
  import('./GlisseControls').then((m) => ({ default: m.GlisseSwitch })),
);

class SwitchErrorBoundary extends Component {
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

/**
 * کامپوننت اختصاصی سوییچ سروستان (SarvSwitch)
 * - در حالت‌های انیمیشن خاموش/متعادل: ظاهر کلاسیک و سخت‌افزار-شتاب‌یافتهٔ سروستان حفظ می‌شود
 * - در حالت انیمیشن کامل (animLevel === 2): از Switch واقعی Glisse (iOS 26 Liquid Glass) استفاده می‌کند
 */
export default function SarvSwitch({
  checked,
  onChange,
  disabled = false,
  size = 'md', // 'sm' | 'md'
  variant = 'primary',
  className = '',
  'aria-label': ariaLabel,
}) {
  const [animLevel, setAnimLevel] = useState(getAnimationLevel);

  useEffect(() => {
    const onAnim = (e) => setAnimLevel(e?.detail?.level ?? getAnimationLevel());
    window.addEventListener('sarvestanAnimationLevelChanged', onAnim);
    return () => window.removeEventListener('sarvestanAnimationLevelChanged', onAnim);
  }, []);

  const isSm = size === 'sm';
  // ابعاد پیل بر حسب پیکسل
  // md: عرض 48px, ارتفاع 26px, دایره 20px, پدینگ 3px -> جابجایی دایره: 22px
  // sm: عرض 40px, ارتفاع 22px, دایره 16px, پدینگ 3px -> جابجایی دایره: 18px
  const travelX = isSm ? 18 : 22;

  const bgVariants = {
    primary: checked ? 'bg-primary' : 'bg-base-500/40',
    secondary: checked ? 'bg-secondary' : 'bg-base-500/40',
    accent: checked ? 'bg-accent' : 'bg-base-500/40',
    warn: checked ? 'bg-warn' : 'bg-base-500/40',
    warning: checked ? 'bg-warn' : 'bg-base-500/40',
    success: checked ? 'bg-success' : 'bg-base-500/40',
    info: checked ? 'bg-info' : 'bg-base-500/40',
    danger: checked ? 'bg-danger' : 'bg-base-500/40',
  };

  const bgClass = bgVariants[variant] || bgVariants.primary;

  const classicSwitch = (
    <button
      type="button"
      role="switch"
      dir="ltr"
      aria-checked={Boolean(checked)}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        if (!disabled && onChange) {
          onChange(!checked);
        }
      }}
      className={`relative inline-flex items-center shrink-0 cursor-pointer select-none rounded-full transition-colors duration-200 focus:outline-none ${bgClass} ${
        isSm ? 'w-10 h-[22px] px-[3px]' : 'w-12 h-[26px] px-[3px]'
      } ${disabled ? 'opacity-50 cursor-not-allowed' : 'active:scale-95'} ${className}`}
      style={{
        transform: 'translateZ(0)',
        WebkitBackfaceVisibility: 'hidden',
      }}
    >
      <motion.span
        initial={false}
        animate={{
          x: checked ? travelX : 0,
        }}
        transition={{
          type: 'tween',
          duration: 0.18,
          ease: [0.2, 0.8, 0.2, 1],
        }}
        className={`block rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,0.35)] pointer-events-none will-change-transform ${
          isSm ? 'w-4 h-4' : 'w-5 h-5'
        }`}
        style={{
          transform: 'translateZ(0)',
        }}
      />
    </button>
  );

  if (animLevel !== 2 || !supportsLiquidGlass()) {
    return classicSwitch;
  }

  return (
    <SwitchErrorBoundary fallback={classicSwitch}>
      <Suspense fallback={classicSwitch}>
        <LazyGlisseSwitch
          checked={checked}
          onChange={onChange}
          disabled={disabled}
          size={size}
          variant={variant}
          className={className}
          aria-label={ariaLabel}
        />
      </Suspense>
    </SwitchErrorBoundary>
  );
}
