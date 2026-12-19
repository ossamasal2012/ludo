import { useEffect, useState } from 'react';

const PIP_MAP: Record<number, Array<[number, number]>> = {
  1: [[50, 50]],
  2: [[28, 28], [72, 72]],
  3: [[28, 28], [50, 50], [72, 72]],
  4: [[28, 28], [72, 28], [28, 72], [72, 72]],
  5: [[28, 28], [72, 28], [50, 50], [28, 72], [72, 72]],
  6: [[28, 24], [72, 24], [28, 50], [72, 50], [28, 76], [72, 76]],
};

const SKINS: Record<string, { face: string; rim: string; pip: string; accent: string }> = {
  ivory: { face: '#FAF8F3', rim: '#CFC8B8', pip: '#181A20', accent: '#B91C1C' },
  obsidian: { face: '#1C2029', rim: '#3F4655', pip: '#F4F5F7', accent: '#F59E0B' },
  amber_gold: { face: '#F59E0B', rim: '#92400E', pip: '#1C1406', accent: '#7C2D12' },
};

export function Dice3D({
  value,
  rolling,
  disabled,
  skin = 'ivory',
  accentColor,
  label,
  onClick,
  size = 76,
}: {
  value: number | null;
  rolling: boolean;
  disabled: boolean;
  skin?: string;
  accentColor: string;
  label: string;
  onClick: () => void;
  size?: number;
}) {
  const [displayFace, setDisplayFace] = useState<number>(value ?? 6);
  const style = SKINS[skin] ?? SKINS.ivory;

  useEffect(() => {
    if (!rolling) {
      if (value && value >= 1 && value <= 6) {
        setDisplayFace(value);
      }
      return;
    }
    let ticks = 0;
    const id = window.setInterval(() => {
      ticks += 1;
      setDisplayFace(((ticks * 5 + Math.floor(Math.random() * 6)) % 6) + 1);
    }, 65);
    return () => window.clearInterval(id);
  }, [rolling, value]);

  const pips = PIP_MAP[displayFace] ?? PIP_MAP[6];
  const canClick = !disabled && !rolling;

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!canClick}
      aria-label={label}
      data-testid="dice-button"
      className={`group relative inline-flex items-center justify-center rounded-2xl transition-transform duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 ${
        canClick
          ? 'hover:scale-105 active:scale-95 shadow-lg'
          : 'opacity-70 cursor-not-allowed'
      }`}
      style={{
        width: size,
        height: size,
        boxShadow: canClick ? `0 0 0 3px ${accentColor}55, 0 10px 22px -6px rgba(0,0,0,0.38)` : '0 4px 12px -4px rgba(0,0,0,0.28)',
      }}
    >
      <svg
        viewBox="0 0 100 100"
        width={size}
        height={size}
        className={rolling ? 'animate-dice-tumble' : ''}
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={`dieGrad-${skin}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity={skin === 'obsidian' ? '0.16' : '0.42'} />
            <stop offset="100%" stopColor="#000000" stopOpacity="0.18" />
          </linearGradient>
        </defs>
        <rect x="4" y="4" width="92" height="92" rx="19" fill={style.face} stroke={style.rim} strokeWidth="4" />
        <rect x="4" y="4" width="92" height="92" rx="19" fill={`url(#dieGrad-${skin})`} />
        {pips.map(([cx, cy], i) => (
          <g key={i}>
            <circle cx={cx} cy={cy + 1.5} r="8.2" fill="rgba(0,0,0,0.16)" />
            <circle
              cx={cx}
              cy={cy}
              r="7.8"
              fill={displayFace === 1 ? style.accent : style.pip}
            />
          </g>
        ))}
      </svg>
    </button>
  );
}
