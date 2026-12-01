import 'glisse/styles.css';
import { Glass } from 'glisse';

export default function LiquidGlassInner({
  interactive = false,
  tint,
  className = '',
  style,
  children,
}) {
  const isLightTheme =
    typeof document !== 'undefined' &&
    /light|tehran/i.test(
      `${document.documentElement.getAttribute('datatheme') || ''} ${document.documentElement.getAttribute('data-theme') || ''}`,
    );

  const isSharpTheme =
    typeof document !== 'undefined' &&
    /sharp/i.test(
      `${document.documentElement.getAttribute('datatheme') || ''} ${document.documentElement.getAttribute('data-theme') || ''}`,
    );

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
