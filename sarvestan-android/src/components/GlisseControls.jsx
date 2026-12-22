import 'glisse/styles.css';
import { Switch, TabBar } from 'glisse';
import { useTheme } from '../context/ThemeContext';

const VARIANT_COLORS = {
  primary: 'var(--theme-color-primary, #34c759)',
  secondary: 'var(--theme-color-secondary, #0088ff)',
  accent: 'var(--theme-color-accent, #af52de)',
  warn: 'var(--theme-color-warn, #ff9500)',
  warning: 'var(--theme-color-warn, #ff9500)',
  success: 'var(--theme-color-success, #34c759)',
  info: 'var(--theme-color-info, #32ade6)',
  danger: 'var(--theme-color-danger, #ff3b30)',
};

const TAB_ACTIVE_COLORS = {
  schedule: 'var(--theme-color-secondary, #0088ff)',
  grades: 'var(--theme-color-info, #32ade6)',
  home: 'var(--theme-color-primary, #10b981)',
  study: 'var(--theme-color-warn, #ff9500)',
  more: 'var(--theme-color-accent, #af52de)',
};

/**
 * نوار پایین با ظاهر دقیق سروستان (آیکون + نقطه، بدون متن اضافی)
 * به‌همراه لنز شیشهٔ لغزنده و کشیدنی واقعی Glisse (iOS 26 Liquid Glass)
 * فقط در حالت انیمیشن کامل (animLevel === 2) و مرورگرهای Chromium مدرن بارگذاری می‌شود.
 */
export function GlisseTabBar({ items, value, onValueChange }) {
  const { currentTheme, isDark } = useTheme();
  const isSharpTheme = /sharp/i.test(currentTheme || '');
  const activeColor = TAB_ACTIVE_COLORS[value] || TAB_ACTIVE_COLORS.home;

  // چیدمان داخلی TabBar چپ‌به‌راست است؛ آرایه را معکوس می‌کنیم تا از راست‌به‌چپ دقیقاً ترتیب فارسی باشد
  const rtlVisualItems = [...items].reverse().map((t) => {
    const isActive = value === t.id;
    return {
      value: t.id,
      label: (
        <span
          aria-label={t.label}
          className="flex flex-col items-center justify-center h-8"
        >
          <t.Icon
            className={`w-5 h-5 transition-transform duration-150 ${
              isActive ? 'stroke-[2.4] -translate-y-[1px]' : 'stroke-[1.8]'
            }`}
          />
          <span
            className={`w-1.5 h-1.5 rounded-full bg-current mt-[3px] transition-all duration-150 ${
              isActive ? 'opacity-100 scale-100' : 'opacity-0 scale-50'
            }`}
          />
        </span>
      ),
    };
  });

  return (
    <div
      data-theme={isDark ? 'dark' : 'light'}
      dir="ltr"
      className="flex justify-center w-full"
    >
      <TabBar
        items={rtlVisualItems}
        value={value}
        onValueChange={onValueChange}
        aria-label="ناوبری اصلی برنامه"
        className={`shadow-[0_10px_28px_-6px_rgba(0,0,0,0.42)] ${
          isSharpTheme
            ? '!rounded-none [&_.lg-tab-lens]:!rounded-none [&_.lg-tab-tint]:!rounded-none [&_.lg-tab]:!rounded-none'
            : '!rounded-[22px] [&_.lg-tab-lens]:!rounded-2xl [&_.lg-tab-tint]:!rounded-2xl [&_.lg-tab]:!rounded-2xl'
        }`}
        style={{
          '--lg-fill': activeColor,
          '--lg-tab-selected': activeColor,
          '--lg-muted': 'var(--theme-color-neutral, rgb(142 142 147))',
          '--lg-field-glass': isDark
            ? 'color-mix(in oklab, var(--theme-color-base, #0a0a0c) 78%, transparent)'
            : 'rgba(255, 255, 255, 0.72)',
          '--lg-field-glass-active': isDark
            ? 'color-mix(in oklab, var(--theme-color-base, #0a0a0c) 86%, transparent)'
            : 'rgba(248, 248, 252, 0.84)',
          '--lg-tab-width': 'calc((min(100vw, 420px) - 34px) / 5)',
          '--lg-tab-height': '48px',
          '--lg-tab-inset': '5px',
          '--lg-lens-grow-x': '18px',
          '--lg-lens-grow-y': '10px',
          '--lg-corner-shape': isSharpTheme ? 'square' : 'round',
        }}
      />
    </div>
  );
}

/**
 * سوییچ واقعی iOS 26 Liquid Glass (Glisse Switch)
 * فقط در حالت انیمیشن کامل (animLevel === 2) بارگذاری می‌شود.
 */
export function GlisseSwitch({
  checked,
  onChange,
  disabled = false,
  size = 'md',
  variant = 'primary',
  className = '',
  'aria-label': ariaLabel,
}) {
  const { isDark } = useTheme();
  const isSm = size === 'sm';
  const onColor = VARIANT_COLORS[variant] || VARIANT_COLORS.primary;

  return (
    <span
      data-theme={isDark ? 'dark' : 'light'}
      dir="ltr"
      className={`inline-flex items-center shrink-0 ${disabled ? 'opacity-50 pointer-events-none' : ''} ${className}`}
      onClick={(e) => e.stopPropagation()}
      style={{
        '--lg-on': onColor,
        '--lg-scale': isSm ? 'calc(22 / 67)' : 'calc(26 / 67)',
      }}
    >
      <Switch
        checked={Boolean(checked)}
        disabled={disabled}
        aria-label={ariaLabel}
        onCheckedChange={(next) => {
          if (!disabled && onChange) onChange(Boolean(next));
        }}
      />
    </span>
  );
}
