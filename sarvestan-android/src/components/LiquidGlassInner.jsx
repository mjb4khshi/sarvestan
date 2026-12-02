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
  const { currentTheme } = useTheme();
  const isLightTheme = /light|tehran/i.test(currentTheme || '');
  const isSharpTheme = /sharp/i.test(currentTheme || '');

  return (
    <Glass
      variant="clear"
      interactive={interactive}
      {...(tint ? { tint } : {})}
      className={`${isSharpTheme ? '!rounded-none' : ''} ${className}`}
      style={{
        '--lg-blur': '4px',
        '--lg-glass-clear': isLightTheme ? 'rgba(255, 255, 255, 0.28)' : 'rgba(20, 20, 28, 0.16)',
        '--lg-glass-clear-active': isLightTheme ? 'rgba(255, 255, 255, 0.42)' : 'rgba(32, 32, 44, 0.28)',
        '--lg-edge': 'transparent',
        '--lg-rim-shine': '0',
        '--lg-lens-shine': isLightTheme ? '-1.8' : '1.45',
        '--lg-corner-shape': isSharpTheme ? 'square' : 'round',
        ...style,
      }}
    >
      {children}
    </Glass>
  );
}
