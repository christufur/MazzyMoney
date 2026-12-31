import React, { useState } from 'react';
import { IconBadge } from '@/components/shared/IconBadge';
import { useLogoUrl, type LogoKind } from '@/lib/logos';
import type { IconStyle } from '@/lib/category';
import { cn } from '@/lib/utils';

export interface LogoBadgeProps extends IconStyle {
  name: string | null | undefined;
  kind: LogoKind;
  size?: 'sm' | 'default';
  className?: string;
}

/**
 * Merchant or bank logo in the same round badge as IconBadge.
 * Shows the category/account IconBadge while logos load, when none exists, or if the image fails.
 */
export const LogoBadge: React.FC<LogoBadgeProps> = ({
  name,
  kind,
  icon,
  hue,
  size = 'default',
  className,
}) => {
  const url = useLogoUrl(kind, name);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  if (!url || failedUrl === url) {
    return <IconBadge icon={icon} hue={hue} size={size} className={className} />;
  }

  return (
    <span
      aria-hidden
      className={cn(
        'flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-rule bg-white',
        size === 'sm' ? 'size-7 p-0.5' : 'size-10 p-1 md:size-9',
        className
      )}
    >
      <img
        src={url}
        alt=""
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        className="size-full object-contain"
        onError={() => setFailedUrl(url)}
      />
    </span>
  );
};
