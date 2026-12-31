import React from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

interface ErrorBannerProps {
  message: string;
  action?: string;
  onAction: () => void;
  className?: string;
}

/** A failed load or save, in words, with the way out beside it. */
export const ErrorBanner: React.FC<ErrorBannerProps> = ({ message, action = 'Try again', onAction, className }) => (
  <div
    role="alert"
    className={cn(
      'flex flex-wrap items-center justify-between gap-3 rounded-md bg-negative-tint px-4 py-3 text-sm text-negative',
      className
    )}
  >
    <span>{message}</span>
    <Button variant="outline" size="sm" className="text-ink" onClick={onAction}>
      {action}
    </Button>
  </div>
);
