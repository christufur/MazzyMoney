import { useSyncExternalStore } from 'react';
import { logosAPI, type LogosResponse } from '@/services/api';

export type LogoKind = 'merchant' | 'institution';

const NONE: LogosResponse = { merchants: {}, institutions: {} };
let logos = NONE;
let loadedFor: string | null | undefined;
const listeners = new Set<() => void>();

// One request for all badges, and a new one when another person signs in.
// shortcut: a bank linked in this session shows its logo after a reload; refetch after a sync if that matters.
function subscribe(listener: () => void) {
  listeners.add(listener);
  const token = localStorage.getItem('authToken');
  if (token !== loadedFor) {
    loadedFor = token;
    logos = NONE;
    Promise.resolve()
      .then(() => logosAPI.getAll())
      .then((loaded) => {
        if (loadedFor !== token) return;
        logos = loaded;
        listeners.forEach((notify) => notify());
      })
      .catch(() => {}); // No logos: the category icons stay.
  }
  return () => listeners.delete(listener);
}

export function useLogoUrl(kind: LogoKind, name: string | null | undefined): string | undefined {
  const { merchants, institutions } = useSyncExternalStore(subscribe, () => logos);
  return name ? (kind === 'merchant' ? merchants : institutions)[name.trim()] : undefined;
}
