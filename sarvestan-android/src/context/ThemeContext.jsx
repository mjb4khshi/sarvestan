import { createContext, useContext, useState, useEffect } from 'react';

export const SARV_THEMES = [
  {
    id: 'pomegranate-cheesecake',
    name: 'Pomegranate Cheesecake',
    persianName: 'چیزکیک انار',
    icon: '🍰',
    mode: 'light',
    primary: '#8f1d2c',
    base: '#fcf7f0',
    accent: '#d4a373',
    isLimited: true,
    badge: 'یلدا',
  },
  {
    id: 'gta6-arak',
    name: 'Grand Theft Arak',
    persianName: 'دزدی بزرگ اراک',
    icon: '🌴',
    mode: 'dark',
    primary: '#ff2e97',
    base: '#13081c',
    accent: '#ff9636',
    isLimited: true,
    badge: 'محدود',
  },
  {
    id: 'tehran',
    name: 'Tehran',
    persianName: 'موچی در ملایر',
    icon: '🗼',
    mode: 'light',
    primary: '#c1121f',
    base: '#fdf0d5',
    accent: '#003049',
  },
  {
    id: 'tehran-2',
    name: 'Tehran 2',
    persianName: 'سیاهکل',
    icon: '🌿',
    mode: 'dark',
    primary: '#dda15e',
    base: '#1b2610',
    accent: '#606c38',
  },
  {
    id: 'persian-light',
    name: 'Persian Light',
    persianName: 'ایرانی روشن',
    icon: '☀️',
    mode: 'light',
    primary: '#0066a4',
    base: '#ffffff',
    accent: '#fe28a2',
  },
  {
    id: 'persian-dark',
    name: 'Persian Dark',
    persianName: 'ایرانی تاریک',
    icon: '🌙',
    mode: 'dark',
    primary: '#0077c2',
    base: '#000000',
    accent: '#fe28a2',
  },
  {
    id: 'cyberpunk',
    name: 'Cyberpunk Neon',
    persianName: 'سایبرپانک نئون',
    icon: '⚡',
    mode: 'dark',
    primary: '#00f0ff',
    base: '#08090d',
    accent: '#ff007f',
  },
  {
    id: 'tokyo-midnight',
    name: 'Karaj Midnight',
    persianName: 'کرج نیمه‌شب',
    icon: '🌃',
    mode: 'dark',
    primary: '#8b5cf6',
    base: '#090a16',
    accent: '#06b6d4',
  },
  {
    id: 'ocean-abyss',
    name: 'Persian Gulf',
    persianName: 'خلیج فارس',
    icon: '🌊',
    mode: 'dark',
    primary: '#06b6d4',
    base: '#060d17',
    accent: '#38bdf8',
  },
  {
    id: 'emerald',
    name: 'Emerald Forest',
    persianName: 'زمرد کهنسال',
    icon: '🌲',
    mode: 'dark',
    primary: '#10b981',
    base: '#06130b',
    accent: '#34d399',
  },
  {
    id: 'crimson',
    name: 'Crimson Velvet',
    persianName: 'زرشکی و یاقوت',
    icon: '🔥',
    mode: 'dark',
    primary: '#f43f5e',
    base: '#110507',
    accent: '#fb7185',
  },
  {
    id: 'coffee-roast',
    name: 'Coffee Roast',
    persianName: 'اسپرسو و کهربا',
    icon: '☕',
    mode: 'dark',
    primary: '#d97706',
    base: '#120d09',
    accent: '#f59e0b',
  },
  {
    id: 'sunset',
    name: 'Robat Karim Sunset',
    persianName: 'غروب رباط کریم',
    icon: '🌅',
    mode: 'light',
    primary: '#ff5e36',
    base: '#fffbf7',
    accent: '#e11d48',
  },
  {
    id: 'matcha',
    name: 'Matcha Blossom',
    persianName: 'چای ماچا (روشن)',
    icon: '🍵',
    mode: 'light',
    primary: '#15803d',
    base: '#fbfdfa',
    accent: '#65a30d',
  },
  {
    id: 'nordic',
    name: 'Nordic Glacier',
    persianName: 'یخسار نوردیک (روشن)',
    icon: '❄️',
    mode: 'light',
    primary: '#0284c7',
    base: '#f8fafc',
    accent: '#0ea5e9',
  },
  {
    id: 'batman',
    name: 'The Dark Knight',
    persianName: 'بتمن (شوالیه تاریکی)',
    icon: '🦇',
    mode: 'dark',
    primary: '#ffe600',
    base: '#000000',
    accent: '#ef4444',
  },
  {
    id: 'monochrome',
    name: 'Noir Monochrome',
    persianName: 'سیاه و سفید (تاریک)',
    icon: '🖤',
    mode: 'dark',
    primary: '#ffffff',
    base: '#000000',
    accent: '#71717a',
  },
  {
    id: 'monochrome-light',
    name: 'Paper Monochrome',
    persianName: 'سیاه و سفید (روشن)',
    icon: '🤍',
    mode: 'light',
    primary: '#000000',
    base: '#f8f8f8',
    accent: '#71717a',
  },
];

const ThemeContext = createContext();

export function ThemeProvider({ children }) {
  const [currentTheme, setCurrentTheme] = useState(() => {
    try {
      localStorage.removeItem('sarvestan_laboo_default_v1');
      const saved = localStorage.getItem('sarvestan_theme');
      if (saved && saved !== 'laboo' && SARV_THEMES.some((t) => t.id === saved)) {
        return saved;
      }
    } catch {}
    return 'persian-light';
  });

  useEffect(() => {
    document.documentElement.setAttribute('datatheme', currentTheme);
    document.documentElement.setAttribute('data-theme', currentTheme);
    const meta = SARV_THEMES.find((t) => t.id === currentTheme);
    const mode = meta?.mode || 'dark';
    document.documentElement.setAttribute('data-theme-mode', mode);
    try {
      localStorage.setItem('sarvestan_theme', currentTheme);
      window.dispatchEvent(new CustomEvent('sarvThemeChanged', { detail: { theme: currentTheme } }));
      const metaThemeColor = document.querySelector('meta[name="theme-color"]');
      if (metaThemeColor) {
        metaThemeColor.setAttribute('content', mode === 'dark' ? '#000000' : '#ffffff');
      }
    } catch {}
  }, [currentTheme]);

  useEffect(() => {
    const onRestored = () => {
      try {
        const saved = localStorage.getItem('sarvestan_theme');
        if (saved && saved !== 'laboo' && SARV_THEMES.some((t) => t.id === saved)) {
          setCurrentTheme(saved);
        }
      } catch {}
    };
    window.addEventListener('sarvestan_data_restored', onRestored);
    return () => window.removeEventListener('sarvestan_data_restored', onRestored);
  }, []);

  // واکنش خودکار به تغییر تم/حالت شب و روز در تنظیمات گوشی (Mobile Settings)
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const handleSystemChange = (e) => {
      const saved = localStorage.getItem('sarvestan_theme');
      if (!saved || saved === 'persian-light' || saved === 'persian-dark') {
        const next = e.matches ? 'persian-dark' : 'persian-light';
        setCurrentTheme(next);
      }
    };
    try {
      media.addEventListener('change', handleSystemChange);
      return () => media.removeEventListener('change', handleSystemChange);
    } catch {
      media.addListener(handleSystemChange);
      return () => media.removeListener(handleSystemChange);
    }
  }, []);

  const activeThemeMeta =
    SARV_THEMES.find((t) => t.id === currentTheme) || SARV_THEMES[0];

  return (
    <ThemeContext.Provider
      value={{
        currentTheme,
        setTheme: setCurrentTheme,
        themes: SARV_THEMES,
        activeThemeMeta,
        isDark: activeThemeMeta.mode === 'dark',
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
