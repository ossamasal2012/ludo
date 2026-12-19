import { Award, Compass, Cpu, Crown, Shield, Star, User } from 'lucide-react';

export function BrandEmblem({ size = 32 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect x="2" y="2" width="36" height="36" rx="9" fill="#181C23" stroke="#D97706" strokeWidth="1.5" />
      <rect x="7" y="7" width="11" height="11" rx="3" fill="#DC2626" />
      <rect x="22" y="7" width="11" height="11" rx="3" fill="#16A34A" />
      <rect x="7" y="22" width="11" height="11" rx="3" fill="#2563EB" />
      <rect x="22" y="22" width="11" height="11" rx="3" fill="#EAB308" />
      <circle cx="20" cy="20" r="5" fill="#F8FAFC" stroke="#181C23" strokeWidth="1.5" />
      <circle cx="20" cy="20" r="1.8" fill="#D97706" />
    </svg>
  );
}

const FRAME_CLASSES: Record<string, string> = {
  classic: 'ring-1 ring-slate-300 dark:ring-slate-600',
  brass: 'ring-2 ring-amber-500',
  emerald_ring: 'ring-2 ring-emerald-500',
};

export function AvatarGlyph({
  avatarId,
  frameId = 'classic',
  color = '#D97706',
  size = 'md',
}: {
  avatarId?: string;
  frameId?: string;
  color?: string;
  size?: 'sm' | 'md' | 'lg';
}) {
  const dim = size === 'sm' ? 'w-8 h-8' : size === 'lg' ? 'w-14 h-14' : 'w-10 h-10';
  const iconSize = size === 'sm' ? 15 : size === 'lg' ? 26 : 19;
  const ring = FRAME_CLASSES[frameId] ?? FRAME_CLASSES.classic;

  const Icon =
    avatarId === 'crown'
      ? Crown
      : avatarId === 'shield'
        ? Shield
        : avatarId === 'star'
          ? Star
          : avatarId === 'compass'
            ? Compass
            : avatarId === 'cpu'
              ? Cpu
              : avatarId === 'award'
                ? Award
                : User;

  return (
    <div
      className={`${dim} ${ring} rounded-full flex items-center justify-center shrink-0 bg-slate-100 dark:bg-slate-800`}
      style={{ color }}
      aria-hidden="true"
    >
      <Icon size={iconSize} strokeWidth={2.1} />
    </div>
  );
}
