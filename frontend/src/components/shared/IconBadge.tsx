import React from 'react';
import { cn } from '@/lib/utils';
import type { IconStyle } from '@/lib/category';

/** A category or account icon in its soft circle. Decorative: the name is always beside it. */
export const IconBadge: React.FC<IconStyle & { size?: 'sm' | 'default'; className?: string }> = ({
  icon: Icon,
  hue,
  size = 'default',
  className,
}) => (
  <span
    aria-hidden
    style={{ '--cat': `var(--cat-${hue})` } as React.CSSProperties}
    className={cn(
      'cat-icon flex shrink-0 items-center justify-center rounded-full',
      size === 'sm' ? 'size-7 [&_svg]:size-3.5' : 'size-10 [&_svg]:size-5 md:size-9 md:[&_svg]:size-4',
      className
    )}
  >
    <Icon strokeWidth={2} />
  </span>
);
