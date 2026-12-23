import type React from 'react';

type ViewTransitionDoc = Document & {
  startViewTransition?: (cb: () => void | Promise<void>) => {
    ready: Promise<void>;
    finished: Promise<void>;
  };
};

/**
 * Triggers a smooth, iOS-inspired circular iris reveal when switching between
 * dark and light modes, expanding outward from the clicked toggle button.
 * Falls back cleanly to an instant swap when View Transitions are unsupported
 * or when the user prefers reduced motion.
 */
export function runThemeTransition(
  applyTheme: () => void,
  event?: React.MouseEvent<HTMLElement> | { clientX: number; clientY: number } | null,
): void {
  const prefersReduced =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const doc = document as ViewTransitionDoc;
  if (prefersReduced || typeof doc.startViewTransition !== 'function') {
    applyTheme();
    return;
  }

  let x = window.innerWidth - 40;
  let y = 32;
  if (event && 'currentTarget' in event && event.currentTarget instanceof HTMLElement) {
    const rect = event.currentTarget.getBoundingClientRect();
    x = rect.left + rect.width / 2;
    y = rect.top + rect.height / 2;
  } else if (event && typeof event.clientX === 'number' && typeof event.clientY === 'number') {
    x = event.clientX;
    y = event.clientY;
  }

  const endRadius = Math.hypot(
    Math.max(x, window.innerWidth - x),
    Math.max(y, window.innerHeight - y),
  );

  const isMobileViewport =
    typeof window !== 'undefined' &&
    (window.matchMedia('(max-width: 767px)').matches ||
      window.matchMedia('(pointer: coarse)').matches);

  document.documentElement.classList.add('fb-theme-transitioning');

  const transition = doc.startViewTransition(() => {
    applyTheme();
  });

  transition.ready
    .then(() => {
      if (isMobileViewport) {
        // Mobile GPUs stutter on full-screen clip-path: circle() snapshots.
        // A clean, GPU-composited opacity crossfade stays butter-smooth at 60fps.
        document.documentElement.animate(
          { opacity: [0, 1] },
          {
            duration: 240,
            easing: 'cubic-bezier(0.32, 0.72, 0, 1)',
            pseudoElement: '::view-transition-new(root)',
          },
        );
      } else {
        document.documentElement.animate(
          {
            clipPath: [
              `circle(0px at ${x}px ${y}px)`,
              `circle(${endRadius}px at ${x}px ${y}px)`,
            ],
          },
          {
            duration: 420,
            easing: 'cubic-bezier(0.32, 0.72, 0, 1)',
            pseudoElement: '::view-transition-new(root)',
          },
        );
      }
    })
    .catch(() => {
      // Ignore transition interruption errors gracefully
    });

  transition.finished
    .catch(() => {})
    .finally(() => {
      document.documentElement.classList.remove('fb-theme-transitioning');
    });
}
