import type React from 'react';
import type { ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, Moon, Sun } from 'lucide-react';
import type { ThemeMode } from '../../types';
import { IOS_SPRING_SNAPPY, IOS_TAP_SCALE } from '../../utils/motion';
import { BrandMark } from '../BrandMark';

interface AuthLayoutProps {
  theme: ThemeMode;
  onToggleTheme: (e?: React.MouseEvent<HTMLElement>) => void;
  onGoHome?: () => void;
  children: ReactNode;
}

const PREVIEW_ROWS = [
  { item: 'Gallbladder', qty: '2', rate: '₹150.00', total: '₹300.00' },
  { item: 'Cholestrinum 3x', qty: '1', rate: '₹150.00', total: '₹150.00' },
  { item: 'Lyco 200', qty: '1', rate: '₹100.00', total: '₹100.00' },
];

const NOTES = [
  'Monthly tabs formatted straight in your Google Sheet',
  'Offline queue saves every entry while disconnected',
  'Tokens stored with OS-level encryption on this PC',
];

export function AuthLayout({ theme, onToggleTheme, onGoHome, children }: AuthLayoutProps) {
  const logoContent = (
    <>
      <BrandMark size={34} />
      <span className="text-[20px] font-semibold tracking-[-0.02em] text-[var(--fb-text)]">
        FileBase
      </span>
    </>
  );

  return (
    <div className="fb-ambient-bg relative flex min-h-[100dvh] w-full flex-col overflow-y-auto text-[var(--fb-text)] lg:grid lg:grid-cols-12">
      {/* Top-right animated theme switcher */}
      <motion.button
        type="button"
        whileTap={IOS_TAP_SCALE}
        onClick={(e) => onToggleTheme(e)}
        title={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
        aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
        className="fb-glass-pill fb-focus fixed right-4 top-4 z-30 flex h-9 w-9 items-center justify-center rounded-full border border-[var(--fb-glass-outer-border)] text-[var(--fb-text-secondary)] transition-colors hover:bg-[var(--fb-surface)] hover:text-[var(--fb-text)]"
      >
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={theme}
            initial={{ rotate: -65, scale: 0.5, opacity: 0 }}
            animate={{ rotate: 0, scale: 1, opacity: 1 }}
            exit={{ rotate: 65, scale: 0.5, opacity: 0 }}
            transition={IOS_SPRING_SNAPPY}
            className="flex items-center justify-center"
          >
            {theme === 'light' ? (
              <Moon className="h-4 w-4 stroke-[1.75]" />
            ) : (
              <Sun className="h-4 w-4 stroke-[1.75]" />
            )}
          </motion.span>
        </AnimatePresence>
      </motion.button>

      {/* Left calm product panel (Desktop >= lg) */}
      <aside className="relative hidden flex-col justify-between border-r border-[var(--fb-glass-outer-border)] bg-[var(--fb-surface-muted)]/45 p-10 backdrop-blur-xl lg:col-span-6 lg:flex xl:p-14">
        {/* Brand mark */}
        {onGoHome ? (
          <button
            type="button"
            onClick={onGoHome}
            aria-label="Back to FileBase home"
            className="animate-fb-in fb-focus flex w-fit items-center gap-3 rounded-xl pr-2 transition-opacity hover:opacity-85 active:scale-[0.98]"
          >
            {logoContent}
          </button>
        ) : (
          <div className="animate-fb-in flex items-center gap-3">{logoContent}</div>
        )}

        {/* Headline + one quiet, realistic ledger preview moment */}
        <div className="my-auto max-w-[520px] space-y-8 py-8">
          <div className="animate-fb-in space-y-3" style={{ animationDelay: '40ms' }}>
            <h1 className="text-[28px] font-semibold leading-[1.2] tracking-tight text-[var(--fb-text)] xl:text-[32px]">
              Daily visits, balances, and monthly totals in one sheet
            </h1>
            <p className="text-[14px] leading-relaxed text-[var(--fb-text-secondary)]">
              Built for small clinics and shops moving off Excel. Every entry saves locally first and syncs directly to your own Google Drive.
            </p>
          </div>

          {/* Product preview card — mirrors real FileBase register */}
          <div
            className="animate-fb-in fb-glass-card overflow-hidden rounded-2xl border border-[var(--fb-glass-outer-border)]"
            style={{ animationDelay: '100ms' }}
          >
            {/* Preview header bar */}
            <div className="flex items-center justify-between border-b border-[var(--fb-border-subtle)] bg-[var(--fb-surface-muted)]/70 px-4 py-2.5 text-[12px]">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-[var(--fb-text)]">22 Dec 2026</span>
                <span className="text-[var(--fb-text-muted)]">·</span>
                <span className="font-medium text-[var(--fb-text-secondary)]">Parveen Sharma</span>
                <span className="rounded-md border border-[var(--fb-border)] bg-[var(--fb-surface)] px-1.5 py-0.5 text-[11px] text-[var(--fb-text-muted)]">
                  Rajpura
                </span>
              </div>
              <span className="rounded-md border border-[var(--fb-warn-border)] bg-[var(--fb-warn-soft)] px-2 py-0.5 text-[11px] font-medium tabular-nums text-[var(--fb-warn)]">
                Pending ₹50
              </span>
            </div>

            {/* Preview column labels */}
            <div className="grid grid-cols-12 border-b border-[var(--fb-border-subtle)] px-4 py-1.5 text-[11px] font-medium text-[var(--fb-text-muted)]">
              <div className="col-span-6">Item</div>
              <div className="col-span-2 text-right">Qty</div>
              <div className="col-span-2 text-right">Rate</div>
              <div className="col-span-2 text-right">Total</div>
            </div>

            {/* Preview rows */}
            <div className="divide-y divide-[var(--fb-border-subtle)]">
              {PREVIEW_ROWS.map((row, idx) => (
                <div
                  key={row.item}
                  className="animate-fb-row grid grid-cols-12 items-center px-4 py-2.5 text-[12.5px] tabular-nums"
                  style={{ animationDelay: `${160 + idx * 45}ms` }}
                >
                  <div className="col-span-6 font-medium text-[var(--fb-text)]">{row.item}</div>
                  <div className="col-span-2 text-right text-[var(--fb-text-secondary)]">{row.qty}</div>
                  <div className="col-span-2 text-right text-[var(--fb-text-muted)]">{row.rate}</div>
                  <div className="col-span-2 text-right font-medium text-[var(--fb-text)]">
                    {row.total}
                  </div>
                </div>
              ))}
            </div>

            {/* Preview footer */}
            <div className="flex items-center justify-between border-t border-[var(--fb-border-subtle)] bg-[var(--fb-surface-muted)]/60 px-4 py-2.5 text-[12px]">
              <div className="flex items-center gap-1.5 text-[var(--fb-accent)]">
                <span className="h-1.5 w-1.5 rounded-full bg-[var(--fb-accent)]" aria-hidden="true" />
                <span className="font-medium">Synced to december2026</span>
              </div>
              <div className="flex items-baseline gap-2 tabular-nums">
                <span className="text-[11px] text-[var(--fb-text-muted)]">Visit total</span>
                <span className="font-semibold text-[var(--fb-text)]">₹550.00</span>
              </div>
            </div>
          </div>

          {/* Quiet capability notes */}
          <ul
            className="animate-fb-in space-y-2 text-[12.5px] text-[var(--fb-text-secondary)]"
            style={{ animationDelay: '220ms' }}
          >
            {NOTES.map((note) => (
              <li key={note} className="flex items-center gap-2.5">
                <Check className="h-3.5 w-3.5 shrink-0 stroke-[1.75] text-[var(--fb-accent)]" />
                <span>{note}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="text-[12px] text-[var(--fb-text-muted)]">
          <span>FileBase v1.0</span>
        </div>
      </aside>

      {/* Right focused Google Auth panel */}
      <section className="flex flex-1 flex-col items-center justify-center px-4 py-12 sm:px-8 lg:col-span-6">
        {onGoHome ? (
          <button
            type="button"
            onClick={onGoHome}
            aria-label="Back to FileBase home"
            className="fb-focus mb-6 flex items-center gap-2.5 rounded-xl px-2 py-1 transition-opacity hover:opacity-85 active:scale-[0.98] lg:hidden"
          >
            <BrandMark size={30} />
            <span className="text-[16px] font-semibold tracking-tight text-[var(--fb-text)]">
              FileBase
            </span>
          </button>
        ) : (
          <div className="mb-6 flex items-center gap-2.5 lg:hidden">
            <BrandMark size={30} />
            <span className="text-[16px] font-semibold tracking-tight text-[var(--fb-text)]">
              FileBase
            </span>
          </div>
        )}

        <div className="animate-fb-modal fb-glass-modal w-full max-w-[400px] overflow-hidden rounded-2xl p-6 sm:p-8">
          {children}
        </div>
      </section>
    </div>
  );
}
