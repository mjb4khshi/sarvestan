import { BatteryCharging, Gauge, Sparkles } from 'lucide-react';
import { ANIMATION_LEVELS } from '../services/animationSettings';
import LiquidGlassSurface from './LiquidGlassSurface';

const LEVEL_ICONS = {
  0: BatteryCharging,
  1: Gauge,
  2: Sparkles,
};

const LEVEL_ACCENTS = {
  0: 'text-success',
  1: 'text-primary',
  2: 'text-secondary',
};

export default function AnimationLevelSelector({ value = 1, onChange }) {
  const activeIdx = Math.max(0, ANIMATION_LEVELS.findIndex((a) => a.level === value));
  const activeMeta = ANIMATION_LEVELS[activeIdx] || ANIMATION_LEVELS[1];

  return (
    <div className="space-y-2.5">
      <LiquidGlassSurface
        dir="rtl"
        className="relative rounded-2xl p-1 border border-base-500/40 [[datatheme*='sharp']_&]:rounded-none"
        fallbackClassName="relative rounded-2xl bg-base-500/20 border border-base-500/35 p-1 [[datatheme*='sharp']_&]:rounded-none"
      >
        <div className="relative grid grid-cols-3 items-center">
          {/* پیل لغزنده خالص GPU با translate3d */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 z-0 p-0.5 transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]"
            style={{
              width: '33.3333%',
              transform: `translate3d(-${activeIdx * 100}%, 0, 0)`,
            }}
          >
            <div className="w-full h-full rounded-xl bg-base border border-base-500/45 shadow-sm [[datatheme*='sharp']_&]:rounded-none" />
          </div>

          {ANIMATION_LEVELS.map((item) => {
            const Icon = LEVEL_ICONS[item.level] || Gauge;
            const isSelected = value === item.level;
            return (
              <button
                key={item.level}
                type="button"
                onClick={() => onChange?.(item.level)}
                aria-pressed={isSelected}
                className={`relative z-10 py-2 px-1.5 rounded-xl flex flex-col items-center justify-center gap-1 transition-colors duration-150 cursor-pointer select-none ${
                  isSelected
                    ? `${LEVEL_ACCENTS[item.level] || 'text-primary'} font-black`
                    : 'text-neutral hover:text-base-content font-bold'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="text-[11px] leading-tight text-center">{item.title}</span>
              </button>
            );
          })}
        </div>
      </LiquidGlassSurface>

      <div className="flex items-center justify-between gap-2 px-1">
        <p className="text-[10.5px] text-neutral leading-relaxed">{activeMeta.subtitle}</p>
        <span className={`text-[9.5px] font-bold px-2 py-0.5 rounded-full shrink-0 ${activeMeta.badgeColor}`}>
          {activeMeta.badge}
        </span>
      </div>
    </div>
  );
}
