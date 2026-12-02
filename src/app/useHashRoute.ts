import { useCallback, useEffect, useState } from 'react';
import { VALID_ROUTES, type RouteId } from '../shared/nav.ts';

export interface ParsedRoute {
  route: RouteId;
  params: URLSearchParams;
  hash: string;
}

export function parseHashString(rawHash: string): ParsedRoute {
  const raw = (rawHash || '#dashboard').replace(/^#/, '');
  const [name, qs = ''] = raw.split('?');
  if (name === 'lote') {
    const nextParams = new URLSearchParams(qs);
    nextParams.set('aba', 'lote');
    return { route: 'lancamentos', params: nextParams, hash: rawHash || '#dashboard' };
  }
  const route: RouteId = VALID_ROUTES.has(name) ? (name as RouteId) : 'dashboard';
  return { route, params: new URLSearchParams(qs), hash: rawHash || '#dashboard' };
}

export function useHashRoute() {
  const [parsed, setParsed] = useState<ParsedRoute>(() =>
    parseHashString(typeof window !== 'undefined' ? window.location.hash : '#dashboard')
  );
  const [navNonce, setNavNonce] = useState(0);

  useEffect(() => {
    const onHashChange = () => {
      setParsed(parseHashString(window.location.hash));
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const navigate = useCallback((route: string, query = '') => {
    const next = `#${route}${query ? `?${query}` : ''}`;
    if (window.location.hash === next) {
      setParsed(parseHashString(next));
      setNavNonce((n) => n + 1);
    } else {
      window.location.hash = next;
    }
  }, []);

  return {
    route: parsed.route,
    params: parsed.params,
    navNonce,
    navigate,
  };
}
