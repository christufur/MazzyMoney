import React from 'react';
import { cn } from '@/lib/utils';

interface FigureProps {
  label: string;
  value: string;
  tone?: 'positive' | 'negative';
  testId?: string;
}

/** One labelled amount. Three of them share a phone row, so the type steps down there. */
export const Figure: React.FC<FigureProps> = ({ label, value, tone, testId }) => (
  <div className="min-w-0">
    <div className="truncate text-sm text-muted-foreground">{label}</div>
    <div
      data-testid={testId}
      className={cn(
        'mt-0.5 whitespace-nowrap text-lg font-semibold tabular-nums text-ink md:text-figure',
        tone === 'positive' && 'text-positive-ink',
        tone === 'negative' && 'text-negative'
      )}
    >
      {value}
    </div>
  </div>
);
