import { useCallback, useEffect, useState } from 'react';

export type WebRoute = '/' | '/privacy' | '/app' | '/login' | '/signup';

const INITIAL_HAS_ELECTRON_BRIDGE =
  typeof window !== 'undefined' && Boolean(window.filebase);

/**
 * Returns true ONLY when running inside the real Electron desktop shell
 * (evaluated once at module load before the browser `webBridge` can attach `window.filebase`).
 */
export function isElectronRuntime(): boolean {
  return INITIAL_HAS_ELECTRON_BRIDGE;
}

export function normalizeWebRoute(pathname: string): WebRoute {
  const clean = (pathname || '/').replace(/\/+$/, '').toLowerCase() || '/';
  if (clean === '/privacy' || clean === '/privacy-policy') return '/privacy';
  if (clean === '/login' || clean === '/signin') return '/login';
  if (clean === '/signup' || clean === '/register') return '/signup';
  if (clean === '/app' || clean === '/dashboard') return '/app';
  return '/';
}

export function navigateWeb(to: WebRoute, options?: { replace?: boolean }): void {
  if (typeof window === 'undefined') return;
  const current = normalizeWebRoute(window.location.pathname);
  if (current === to && !options?.replace) return;
  const nextState = { fbRoute: to };
  if (options?.replace) {
    window.history.replaceState(nextState, '', to);
  } else {
    window.history.pushState(nextState, '', to);
  }
  window.dispatchEvent(new PopStateEvent('popstate', { state: nextState }));
  window.scrollTo({ top: 0, behavior: 'auto' });
}

export function useWebRoute(): [WebRoute, (to: WebRoute, opts?: { replace?: boolean }) => void] {
  const [route, setRoute] = useState<WebRoute>(() =>
    typeof window !== 'undefined' ? normalizeWebRoute(window.location.pathname) : '/',
  );

  useEffect(() => {
    const onPop = () => {
      setRoute(normalizeWebRoute(window.location.pathname));
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const navigate = useCallback((to: WebRoute, opts?: { replace?: boolean }) => {
    navigateWeb(to, opts);
    setRoute(to);
  }, []);

  return [route, navigate];
}
