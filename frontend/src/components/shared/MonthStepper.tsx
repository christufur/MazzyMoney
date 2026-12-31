import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Hint } from '@/components/shared/Hint';
import { Button } from '@/components/ui/button';

interface MonthStepperProps {
  label: string;
  /** "Day 18 of 30", "Closed month": where this month stands. */
  hint: React.ReactNode;
  onPrevious: () => void;
  onNext: () => void;
  nextDisabled: boolean;
}

/** Arrow, month, arrow. The month keeps a fixed width so the arrows stay under the thumb. */
export const MonthStepper: React.FC<MonthStepperProps> = ({ label, hint, onPrevious, onNext, nextDisabled }) => (
  <div className="flex items-center gap-1 max-md:w-full max-md:justify-between">
    <Hint label="Previous month">
      <Button variant="outline" size="icon" className="rounded-full" aria-label="Previous month" onClick={onPrevious}>
        <ChevronLeft />
      </Button>
    </Hint>
    <div className="min-w-44 text-center" aria-live="polite">
      <h2 className="text-lg font-semibold leading-tight text-ink" data-testid="budget-month">{label}</h2>
      <p className="text-sm text-muted-foreground" data-testid="budget-month-position">{hint}</p>
    </div>
    <Hint label="Next month">
      <Button
        variant="outline"
        size="icon"
        className="rounded-full"
        aria-label="Next month"
        disabled={nextDisabled}
        onClick={onNext}
      >
        <ChevronRight />
      </Button>
    </Hint>
  </div>
);
