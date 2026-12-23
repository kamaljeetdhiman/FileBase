import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import { MotionConfig, motion } from 'framer-motion';
import { isElectronRuntime, useWebRoute } from '../lib/router';
import { IOS_SPRING_GENTLE } from '../utils/motion';
import { runThemeTransition } from '../utils/themeTransition';
import { BrandMark } from './BrandMark';

const LandingPage = lazy(() =>
  import('../pages/LandingPage').then((m) => ({ default: m.LandingPage })),
);
const PrivacyPolicyPage = lazy(() =>
  import('../pages/PrivacyPolicyPage').then((m) => ({ default: m.PrivacyPolicyPage })),
);
// Lazily load webBridge (and its heavy xlsx dependency) ONLY when entering /app, /login, or /signup
// so the public landing page stays ultra-fast and small.
const AppWorkspace = lazy(async () => {
  if (!isElectronRuntime() && typeof window !== 'undefined' && !window.filebase) {
    const { createWebBridge } = await import('../services/webBridge');
    window.filebase = createWebBridge();
  }
  return import('../App');
});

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
    <div className="fb-ambient-bg flex h-[100dvh] items-center justify-center text-[var(--fb-text-secondary)]">
      <motion.div
        initial={{ opacity: 0, scale: 0.94 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={IOS_SPRING_GENTLE}
        className="flex flex-col items-center gap-3.5"
      >
        <div className="relative flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--fb-glass-outer-border)] bg-[var(--fb-surface)]/80 shadow-[var(--fb-glass-shadow)] backdrop-blur-xl">
          <BrandMark size={32} />
        </div>
        <div className="flex flex-col items-center gap-1.5">
          <span className="text-[13.5px] font-semibold tracking-tight text-[var(--fb-text)]">
            FileBase
          </span>
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-[var(--fb-accent)]/25 border-t-[var(--fb-accent)]" />
        </div>
      </motion.div>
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
            onWebNavigate={(target, opts) => navigate(target, opts)}
          />
        )}
      </Suspense>
    </MotionConfig>
  );
}
