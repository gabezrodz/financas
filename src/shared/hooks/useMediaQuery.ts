import { useEffect, useState } from 'react';

export function useMediaQuery(query: string, fallbackWidthPx?: number): boolean {
  const [matches, setMatches] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    if (typeof window.matchMedia === 'function') {
      return window.matchMedia(query).matches;
    }
    return fallbackWidthPx !== undefined ? window.innerWidth < fallbackWidthPx : false;
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (typeof window.matchMedia === 'function') {
      const mql = window.matchMedia(query);
      setMatches(mql.matches);
      const onChange = (e: MediaQueryListEvent) => setMatches(e.matches);
      if (typeof mql.addEventListener === 'function') {
        mql.addEventListener('change', onChange);
        return () => mql.removeEventListener('change', onChange);
      }
      mql.addListener(onChange);
      return () => mql.removeListener(onChange);
    }
    if (fallbackWidthPx !== undefined) {
      const onResize = () => setMatches(window.innerWidth < fallbackWidthPx);
      window.addEventListener('resize', onResize);
      return () => window.removeEventListener('resize', onResize);
    }
    return undefined;
  }, [fallbackWidthPx, query]);

  return matches;
}
