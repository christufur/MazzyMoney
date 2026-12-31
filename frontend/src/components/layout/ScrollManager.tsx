import { useLayoutEffect, useRef } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';

const positions = new Map<string, number>();

/**
 * A new page opens at the top; Back returns to where the reader was.
 * React Router's own ScrollRestoration needs a data router, and the browser's gives up
 * when the page is still loading its rows.
 */
export const ScrollManager: React.FC = () => {
  const { key, pathname } = useLocation();
  const navigation = useNavigationType();
  const lastPath = useRef<string | null>(null);

  useLayoutEffect(() => {
    window.history.scrollRestoration = 'manual';
    const firstLoad = lastPath.current === null;
    const filterChange = navigation === 'REPLACE' && lastPath.current === pathname;
    lastPath.current = pathname;

    const save = () => positions.set(key, window.scrollY);
    window.addEventListener('scroll', save, { passive: true });

    const target = navigation === 'POP' ? positions.get(key) ?? 0 : 0;
    let observer: ResizeObserver | undefined;
    const stop = () => observer?.disconnect();

    if (!firstLoad && !filterChange) {
      window.scrollTo(0, target);
      if (target > 0) {
        // The rows arrive after the page does: try again each time it grows, until the reader takes over.
        observer = new ResizeObserver(() => {
          window.scrollTo(0, target);
          if (window.scrollY >= target - 1) stop();
        });
        observer.observe(document.body);
        window.addEventListener('touchstart', stop, { passive: true });
        window.addEventListener('wheel', stop, { passive: true });
      }
    }

    return () => {
      stop();
      window.removeEventListener('scroll', save);
      window.removeEventListener('touchstart', stop);
      window.removeEventListener('wheel', stop);
    };
  }, [key, pathname, navigation]);

  return null;
};
