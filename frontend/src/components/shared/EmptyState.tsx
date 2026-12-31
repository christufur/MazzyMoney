import React from 'react';
import { cn } from '@/lib/utils';

interface EmptyStateProps {
  /** An illustration from `@/assets/illustrations`. */
  image: string;
  title: string;
  description: React.ReactNode;
  /** Buttons; the first one is the thing to do now. */
  children?: React.ReactNode;
  className?: string;
}

/** What belongs here, why it helps, and the one thing to do next. */
export const EmptyState: React.FC<EmptyStateProps> = ({ image, title, description, children, className }) => (
  <div className={cn('flex flex-col items-center px-4 py-8 text-center md:py-12', className)}>
    <img src={image} alt="" width={200} height={150} className="h-[150px] w-[200px]" />
    <h2 className="mt-4 text-lg font-semibold text-ink">{title}</h2>
    <p className="mt-1 max-w-[42ch] text-base text-muted-foreground">{description}</p>
    {children && <div className="mt-6 flex flex-wrap justify-center gap-2">{children}</div>}
  </div>
);
