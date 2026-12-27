import { Star } from 'lucide-react';
import type { VegType } from '@/lib/domain';
import { cx } from './ui';

const VEG = {
  veg: { label: 'Vegetarian', color: '#1f8a3b' },
  egg: { label: 'Contains egg', color: '#c98a00' },
  nonveg: { label: 'Non-vegetarian', color: '#a3341f' },
} as const;

/** The mark every packaged food in India carries: green dot for veg, brown triangle for non-veg. */
export function VegMark({ type, className }: { type: VegType; className?: string }) {
  const { label, color } = VEG[type];
  return (
    <svg role="img" aria-label={label} viewBox="0 0 16 16" className={cx('size-4 shrink-0', className)}>
      <title>{label}</title>
      <rect x="1" y="1" width="14" height="14" rx="1.5" fill="#fff" stroke={color} strokeWidth="1.6" />
      {type === 'nonveg' ? (
        <path d="M8 4 12 11.5H4Z" fill={color} />
      ) : (
        <circle cx="8" cy="8" r="3.4" fill={color} />
      )}
    </svg>
  );
}

const HEAT = ['No heat', 'Very mild', 'Mild', 'Medium', 'Spicy', 'Very spicy'];

export function Spice({ level, className }: { level: number; className?: string }) {
  const label = HEAT[level] ?? `Spice ${level} of 5`;
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className={cx('inline-flex items-end gap-px', className)}
    >
      {[1, 2, 3, 4, 5].map((step) => (
        <span
          key={step}
          style={{ height: `${4 + step * 1.6}px` }}
          className={cx('w-[3px] rounded-full', step <= level ? 'bg-[#d8432b]' : 'bg-current opacity-20')}
        />
      ))}
    </span>
  );
}

export function Rating({ value }: { value: number }) {
  return (
    <span className="inline-flex items-center gap-0.5 tabular-nums">
      <Star aria-hidden className="size-3.5 fill-haldi text-haldi" />
      <span className="sr-only">Rated </span>
      {value.toFixed(1)}
    </span>
  );
}
