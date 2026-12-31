import React from 'react';
import { cn } from '@/lib/utils';

interface RowToggleProps {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  variant?: 'pill' | 'row';
  className?: string;
}

/**
 * Switch for a transaction flag ("Transfer", "Hide from totals").
 * Renders as a compact pill inside desktop review rows, or a full-width row with a
 * thumb switch inside the detail sheet and phone review cards.
 */
export const RowToggle: React.FC<RowToggleProps> = ({
  label,
  checked,
  onChange,
  disabled,
  variant = 'pill',
  className,
}) => {
  if (variant === 'row') {
    return (
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          'flex min-h-11 w-full items-center justify-between gap-3 px-3.5 py-2 text-left text-base text-ink transition-colors hover:bg-canvas disabled:opacity-50',
          className
        )}
      >
        <span className="font-normal">{label}</span>
        <span
          aria-hidden
          className={cn(
            'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors',
            checked ? 'bg-primary' : 'bg-input'
          )}
        >
          <span
            className={cn(
              'inline-block size-5 rounded-full bg-card shadow-xs transition-transform',
              checked ? 'translate-x-5' : 'translate-x-0.5'
            )}
          />
        </span>
      </button>
    );
  }

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border border-rule bg-card px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:text-ink disabled:opacity-50',
        checked && 'border-primary bg-primary-tint text-primary hover:text-primary',
        className
      )}
    >
      <span aria-hidden className={cn('size-1.5 rounded-full bg-input', checked && 'bg-primary')} />
      {label}
    </button>
  );
};
