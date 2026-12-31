import { cn } from '@/lib/utils';

interface RangePickerProps<T extends string> {
  /** What the range is for, for screen readers. */
  label: string;
  options: { id: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}

/** One time range out of a few (1M, 3M, …). Full width on a phone, a small pill on desktop. */
export const RangePicker = <T extends string>({ label, options, value, onChange }: RangePickerProps<T>) => (
  <div
    role="group"
    aria-label={label}
    className="grid w-full auto-cols-fr grid-flow-col rounded-full bg-muted p-0.5 md:inline-flex md:w-auto"
  >
    {options.map((option) => (
      <button
        key={option.id}
        type="button"
        aria-pressed={value === option.id}
        onClick={() => onChange(option.id)}
        className={cn(
          'h-10 rounded-full px-3 text-sm font-medium transition-colors md:h-8 md:px-4',
          value === option.id ? 'bg-card text-ink shadow-xs' : 'text-muted-foreground hover:text-ink'
        )}
      >
        {option.label}
      </button>
    ))}
  </div>
);
