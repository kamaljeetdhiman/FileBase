import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import { MotionConfig } from 'framer-motion';
import { isElectronRuntime, useWebRoute } from '../lib/router';
import { createWebBridge } from '../services/webBridge';
import { runThemeTransition } from '../utils/themeTransition';
import { BrandMark } from './BrandMark';

const LandingPage = lazy(() =>
  import('../pages/LandingPage').then((m) => ({ default: m.LandingPage })),
);
const PrivacyPolicyPage = lazy(() =>
  import('../pages/PrivacyPolicyPage').then((m) => ({ default: m.PrivacyPolicyPage })),
);
const AppWorkspace = lazy(() => import('../App'));

const WEB_THEME_KEY = 'filebase_public_theme';

function loadInitialPublicTheme(): 'light' | 'dark' {
  try {
    const saved = window.localStorage.getItem(WEB_THEME_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // Ignore storage errors
  }
  return 'dark'; // Default dark mode for web companion as requested
}

function RouteFallback() {
  return (
    <div className="fb-ambient-bg flex min-h-screen items-center justify-center text-[var(--fb-text-secondary)]">
      <div className="flex flex-col items-center gap-3">
        <BrandMark size={38} />
        <span className="text-[13px] font-medium">Loading FileBase…</span>
      </div>
    </div>
  );
}

/**
 * Root switcher separating Electron desktop runtime from public web routes:
 * - Inside Electron (`window.filebase` injected by preload), mounts `<AppWorkspace />` immediately.
 * - On the web, serves `/`, `/privacy`, and lazily initializes `webBridge` for `/app`, `/login`, `/signup`.
 */
export function WebRoot() {
  const isElectron = isElectronRuntime();
  const [route, navigate] = useWebRoute();
  const [publicTheme, setPublicTheme] = useState<'light' | 'dark'>(loadInitialPublicTheme);

  // Ensure browser bridge exists synchronously BEFORE <AppWorkspace /> mounts its effects
  const isAppRoute = route === '/app' || route === '/login' || route === '/signup';
  if (!isElectron && isAppRoute && typeof window !== 'undefined' && !window.filebase) {
    window.filebase = createWebBridge();
  }

  useEffect(() => {
    if (isElectron) return;
    if (route === '/' || route === '/privacy') {
      document.documentElement.classList.toggle('dark', publicTheme === 'dark');
    }
  }, [isElectron, route, publicTheme]);

  const togglePublicTheme = useCallback(
    (e?: React.MouseEvent<HTMLElement>) => {
      const next = publicTheme === 'dark' ? 'light' : 'dark';
      runThemeTransition(() => {
        flushSync(() => {
          document.documentElement.classList.toggle('dark', next === 'dark');
          setPublicTheme(next);
        });
      }, e);
      try {
        window.localStorage.setItem(WEB_THEME_KEY, next);
      } catch {
        // Ignore storage errors
      }
    },
    [publicTheme],
  );

  if (isElectron) {
    return (
      <Suspense fallback={<RouteFallback />}>
        <AppWorkspace />
      </Suspense>
    );
  }

  return (
    <MotionConfig reducedMotion="user">
      <Suspense fallback={<RouteFallback />}>
        {route === '/' ? (
          <LandingPage
            onNavigate={navigate}
            theme={publicTheme}
            onToggleTheme={togglePublicTheme}
          />
        ) : route === '/privacy' ? (
          <PrivacyPolicyPage
            onNavigate={navigate}
            theme={publicTheme}
            onToggleTheme={togglePublicTheme}
          />
        ) : (
          <AppWorkspace
            webRoute={route === '/signup' ? '/signup' : route === '/login' ? '/login' : '/app'}
            onWebNavigate={(target) => navigate(target)}
          />
        )}
      </Suspense>
    </MotionConfig>
  );
}
