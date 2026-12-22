import 'glisse/styles.css';
import { Glass } from 'glisse';
import { useTheme } from '../context/ThemeContext';

export default function LiquidGlassInner({
  interactive = false,
  tint,
  className = '',
  style,
  children,
}) {
  const { currentTheme, isDark } = useTheme();
  const isLightTheme = !isDark;
  const isSharpTheme = /sharp/i.test(currentTheme || '');

  return (
    <div data-theme={isDark ? 'dark' : 'light'} className="contents">
      <Glass
        variant="clear"
        interactive={interactive}
        {...(tint ? { tint } : {})}
        className={`${isSharpTheme ? '!rounded-none' : ''} ${className}`}
        style={{
          '--lg-blur': isLightTheme ? '3px' : '2.5px',
          '--lg-glass-clear': isLightTheme
            ? 'rgba(255, 255, 255, 0.34)'
            : 'rgba(24, 24, 34, 0.28)',
          '--lg-glass-clear-active': isLightTheme
            ? 'rgba(255, 255, 255, 0.48)'
            : 'rgba(40, 40, 56, 0.42)',
          '--lg-edge': isLightTheme
            ? 'rgba(255, 255, 255, 0.58)'
            : 'rgba(255, 255, 255, 0.18)',
          '--lg-rim-shine': isLightTheme ? '0.42' : '0.28',
          '--lg-lens-shine': isLightTheme ? '-1.65' : '1.35',
          '--lg-corner-shape': isSharpTheme ? 'square' : 'round',
          ...style,
        }}
      >
        {children}
      </Glass>
    </div>
  );
}
