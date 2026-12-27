import { ChevronDown, LoaderCircle } from 'lucide-react';
import type { ComponentProps, ReactNode } from 'react';

export function cx(...classes: (string | false | null | undefined)[]): string {
  return classes.filter(Boolean).join(' ');
}

const BUTTON = {
  primary: 'bg-haldi text-on-haldi hover:brightness-95',
  leaf: 'bg-leaf text-on-leaf hover:bg-leaf-deep',
  quiet: 'border border-line bg-raised text-ink hover:border-muted',
  plain: 'text-link underline-offset-4 hover:underline',
  danger: 'border border-mirchi/40 text-mirchi hover:bg-mirchi-soft',
} as const;

export type ButtonKind = keyof typeof BUTTON;

export function buttonClass(kind: ButtonKind = 'primary', className?: string): string {
  return cx(
    'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 py-2 font-semibold transition disabled:cursor-not-allowed disabled:opacity-50',
    BUTTON[kind],
    className,
  );
}

export function Button({
  kind = 'primary',
  busy = false,
  className,
  children,
  disabled,
  type = 'button',
  ...props
}: ComponentProps<'button'> & { kind?: ButtonKind; busy?: boolean }) {
  return (
    <button
      type={type}
      className={buttonClass(kind, className)}
      disabled={disabled || busy}
      aria-busy={busy}
      {...props}
    >
      {busy && <LoaderCircle aria-hidden className="size-4 animate-spin" />}
      {children}
    </button>
  );
}

const CONTROL =
  'min-h-11 w-full rounded-lg border border-line bg-raised px-3 py-2 text-ink placeholder:text-muted/80 focus-visible:outline-offset-0';

export function Input({ className, ...props }: ComponentProps<'input'>) {
  return <input className={cx(CONTROL, className)} {...props} />;
}

export function Select({ className, ...props }: ComponentProps<'select'>) {
  return (
    <span className={cx('relative block', className)}>
      <select className={cx(CONTROL, 'appearance-none pr-9')} {...props} />
      <ChevronDown aria-hidden className="pointer-events-none absolute top-3.5 right-3 size-4 text-muted" />
    </span>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: the control is passed as children
    <label className="block">
      <span className="mb-1.5 block font-semibold">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[0.9375rem] text-muted">{hint}</span>}
    </label>
  );
}

export function Notice({ tone = 'error', children }: { tone?: 'error' | 'info'; children: ReactNode }) {
  return (
    <p
      role={tone === 'error' ? 'alert' : 'status'}
      className={cx(
        'rounded-lg px-3 py-2',
        tone === 'error' ? 'bg-mirchi-soft text-mirchi' : 'bg-haldi-soft text-ink',
      )}
    >
      {children}
    </p>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cx('display inline-flex items-center gap-1.5 text-2xl', className)}>
      <svg aria-hidden viewBox="0 0 24 24" className="size-6">
        <path d="M3 21C2 10 9 3 21 3c0 12-7 19-18 18Z" className="fill-haldi" />
        <path d="M3 21 14.5 9.5" className="stroke-leaf" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
      Twiggy
    </span>
  );
}
