import type React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  CalendarRange,
  ExternalLink,
  FileSpreadsheet,
  Home,
  Menu,
  Moon,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Sun,
  Table2,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type { ActiveTab, SyncStatus, ThemeMode } from '../types';
import { IOS_SPRING_SHEET, IOS_SPRING_SNAPPY, IOS_TAP_SCALE } from '../utils/motion';
import { BrandMark } from './BrandMark';
import { SyncButton } from './SyncButton';

interface MobileNavProps {
  activeTab: ActiveTab;
  onTabChange: (tab: ActiveTab) => void;
  drawerOpen: boolean;
  onDrawerOpenChange: (open: boolean) => void;
  hasSheet: boolean;
  sheetUrl?: string | null;
  hasRecords: boolean;
  syncStatus: SyncStatus;
  theme: ThemeMode;
  isWeb: boolean;
  onToggleTheme: (e?: React.MouseEvent<HTMLElement>) => void;
  onSyncNow: () => void;
  onOpenSheet: () => void;
  onOpenSettings: () => void;
  onOpenAddEntry: () => void;
  onOpenImport: () => void;
  onOpenBulkDelete: () => void;
  onOpenSpotlight: () => void;
  onGoHome?: () => void;
  onWebNavigate?: (to: '/' | '/privacy' | '/app' | '/login' | '/signup') => void;
}

export function MobileTopBar({
  drawerOpen,
  onDrawerOpenChange,
  onOpenSpotlight,
  onOpenAddEntry,
  onGoHome,
}: Pick<
  MobileNavProps,
  'drawerOpen' | 'onDrawerOpenChange' | 'onOpenSpotlight' | 'onOpenAddEntry' | 'onGoHome'
>) {
  return (
    <header className="fb-glass-chrome z-30 flex shrink-0 items-center justify-between border-b border-[var(--fb-glass-outer-border)] px-3 pt-[env(safe-area-inset-top)] lg:hidden">
      {onGoHome ? (
        <button
          type="button"
          onClick={onGoHome}
          aria-label="Back to FileBase home"
          className="fb-focus flex h-14 items-center gap-2.5 rounded-xl pr-2 transition-opacity hover:opacity-85 active:scale-[0.98]"
        >
          <BrandMark size={24} />
          <span className="text-[16px] font-semibold tracking-[-0.02em] text-[var(--fb-text)]">
            FileBase
          </span>
        </button>
      ) : (
        <div className="flex h-14 items-center gap-2.5">
          <BrandMark size={24} />
          <span className="text-[16px] font-semibold tracking-[-0.02em] text-[var(--fb-text)]">
            FileBase
          </span>
        </div>
      )}
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={onOpenSpotlight}
          aria-label="Search ledger"
          className="fb-focus flex h-11 w-11 items-center justify-center rounded-full text-[var(--fb-text-secondary)] transition-colors active:bg-black/[0.06] dark:active:bg-white/[0.08]"
        >
          <Search className="h-[19px] w-[19px]" />
        </button>
        <button
          type="button"
          onClick={onOpenAddEntry}
          aria-label="New entry"
          className="fb-ios-cta fb-focus flex h-9 w-9 items-center justify-center rounded-full text-white"
        >
          <Plus className="h-4.5 w-4.5 stroke-[2.5]" />
        </button>
        <button
          type="button"
          onClick={() => onDrawerOpenChange(!drawerOpen)}
          aria-label="Open menu"
          className="fb-focus flex h-11 w-11 items-center justify-center rounded-full text-[var(--fb-text-secondary)] transition-colors active:bg-black/[0.06] dark:active:bg-white/[0.08]"
        >
          <Menu className="h-5 w-5" />
        </button>
      </div>
    </header>
  );
}

export function MobileBottomTabs({
  activeTab,
  onTabChange,
  onOpenAddEntry,
  onOpenMenu,
}: {
  activeTab: ActiveTab;
  onTabChange: (tab: ActiveTab) => void;
  onOpenAddEntry: () => void;
  onOpenMenu: () => void;
}) {
  const tabClass = (active: boolean) =>
    `relative flex min-h-[48px] flex-1 flex-col items-center justify-center gap-0.5 rounded-xl text-[10.5px] font-medium transition-colors ${
      active
        ? 'text-[var(--fb-accent)]'
        : 'text-[var(--fb-text-muted)] active:text-[var(--fb-text)]'
    }`;

  return (
    <nav
      aria-label="Mobile navigation"
      className="fb-glass-chrome z-30 shrink-0 border-t border-[var(--fb-glass-outer-border)] px-2 pb-[max(0.35rem,env(safe-area-inset-bottom))] pt-1 lg:hidden"
    >
      <div className="mx-auto flex max-w-lg items-center justify-around gap-1">
        <button type="button" onClick={() => onTabChange('ledger')} className={tabClass(activeTab === 'ledger')}>
          {activeTab === 'ledger' && (
            <motion.span
              layoutId="mobile-active-tab"
              transition={IOS_SPRING_SNAPPY}
              className="pointer-events-none absolute inset-x-1.5 inset-y-0.5 rounded-xl bg-[var(--fb-accent-soft)]"
            />
          )}
          <Table2 className="relative z-10 h-5 w-5" />
          <span className="relative z-10">Ledger</span>
        </button>

        <button type="button" onClick={() => onTabChange('monthly')} className={tabClass(activeTab === 'monthly')}>
          {activeTab === 'monthly' && (
            <motion.span
              layoutId="mobile-active-tab"
              transition={IOS_SPRING_SNAPPY}
              className="pointer-events-none absolute inset-x-1.5 inset-y-0.5 rounded-xl bg-[var(--fb-accent-soft)]"
            />
          )}
          <CalendarRange className="relative z-10 h-5 w-5" />
          <span className="relative z-10">Monthly</span>
        </button>

        <motion.button
          type="button"
          whileTap={IOS_TAP_SCALE}
          onClick={onOpenAddEntry}
          aria-label="Add new entry"
          className="fb-ios-cta mx-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-white"
        >
          <Plus className="h-5 w-5 stroke-[2.5]" />
        </motion.button>

        <button type="button" onClick={() => onTabChange('customers')} className={tabClass(activeTab === 'customers')}>
          {activeTab === 'customers' && (
            <motion.span
              layoutId="mobile-active-tab"
              transition={IOS_SPRING_SNAPPY}
              className="pointer-events-none absolute inset-x-1.5 inset-y-0.5 rounded-xl bg-[var(--fb-accent-soft)]"
            />
          )}
          <Users className="relative z-10 h-5 w-5" />
          <span className="relative z-10">Customers</span>
        </button>

        <button type="button" onClick={onOpenMenu} className={tabClass(false)}>
          <Menu className="relative z-10 h-5 w-5" />
          <span className="relative z-10">More</span>
        </button>
      </div>
    </nav>
  );
}

export function MobileDrawer({
  drawerOpen,
  onDrawerOpenChange,
  hasSheet,
  sheetUrl,
  hasRecords,
  syncStatus,
  theme,
  isWeb,
  onToggleTheme,
  onSyncNow,
  onOpenSheet,
  onOpenSettings,
  onOpenImport,
  onOpenBulkDelete,
  onWebNavigate,
}: Omit<
  MobileNavProps,
  'activeTab' | 'onTabChange' | 'onOpenAddEntry' | 'onOpenSpotlight'
>) {
  const closeAnd = (fn: () => void) => {
    onDrawerOpenChange(false);
    fn();
  };

  const sectionHeader =
    'mb-1.5 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400';
  const insetGroup =
    'overflow-hidden rounded-2xl border border-black/[0.06] bg-white/70 divide-y divide-black/[0.05] dark:border-white/[0.07] dark:bg-white/[0.04] dark:divide-white/[0.06]';

  return (
    <AnimatePresence>
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end lg:hidden">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={() => onDrawerOpenChange(false)}
            className="absolute inset-0 bg-black/50 backdrop-blur-sm"
          />
          <motion.aside
            role="dialog"
            aria-modal="true"
            aria-label="FileBase menu"
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={IOS_SPRING_SHEET}
            drag="x"
            dragDirectionLock
            dragConstraints={{ left: 0, right: 320 }}
            dragElastic={{ left: 0, right: 0.25 }}
            onDragEnd={(_e, info) => {
              if (info.offset.x > 75 || info.velocity.x > 350) {
                onDrawerOpenChange(false);
              }
            }}
            style={{ touchAction: 'pan-y' }}
            className="fb-glass-modal relative flex h-full w-[min(86vw,310px)] flex-col justify-between overflow-y-auto p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))]"
          >
            <div className="space-y-6">
              <div className="flex items-center justify-between px-1">
                <div className="flex items-center gap-2.5">
                  <BrandMark size={24} />
                  <span className="text-[16px] font-semibold text-[var(--fb-text)]">FileBase</span>
                </div>
                <button
                  type="button"
                  onClick={() => onDrawerOpenChange(false)}
                  aria-label="Close menu"
                  className="flex h-10 w-10 items-center justify-center rounded-full bg-black/[0.05] text-[var(--fb-text-muted)] dark:bg-white/[0.08]"
                >
                  <X className="h-4.5 w-4.5" />
                </button>
              </div>

              <div>
                <div className={sectionHeader}>File</div>
                <div className={insetGroup}>
                  <button
                    type="button"
                    onClick={() => closeAnd(onOpenImport)}
                    className="flex min-h-[46px] w-full items-center gap-3 px-3.5 text-[14px] font-medium text-[var(--fb-text)]"
                  >
                    <FileSpreadsheet className="h-4.5 w-4.5 text-[var(--fb-accent)]" />
                    Import Excel / CSV
                  </button>
                  <button
                    type="button"
                    disabled={!hasRecords}
                    onClick={() => closeAnd(onOpenBulkDelete)}
                    className="flex min-h-[46px] w-full items-center gap-3 px-3.5 text-[14px] font-medium text-red-600 disabled:opacity-40 dark:text-red-400"
                  >
                    <Trash2 className="h-4.5 w-4.5" />
                    Mass Delete
                  </button>
                </div>
              </div>

              <div>
                <div className={sectionHeader}>System</div>
                <div className="space-y-2.5">
                  <div className="[&>button]:h-11 [&>button]:w-full [&>button]:rounded-xl [&>button]:border-transparent [&>button]:bg-black/[0.05] [&>button]:shadow-none [&>button]:hover:bg-black/[0.09] [&>button]:active:scale-[0.98] dark:[&>button]:bg-white/[0.07] dark:[&>button]:hover:bg-white/[0.11]">
                    <SyncButton
                      syncStatus={syncStatus}
                      onSync={onSyncNow}
                      onOpenSettings={() => closeAnd(onOpenSettings)}
                    />
                  </div>
                  <div className={insetGroup}>
                    {hasSheet && sheetUrl && !window.location.protocol.startsWith('file') ? (
                      <a
                        href={sheetUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => onDrawerOpenChange(false)}
                        className="flex min-h-[46px] w-full items-center gap-3 px-3.5 text-[14px] font-medium text-[var(--fb-text)]"
                      >
                        <ExternalLink className="h-4.5 w-4.5 text-[var(--fb-accent)]" />
                        Open in Sheets
                      </a>
                    ) : (
                      <button
                        type="button"
                        disabled={!hasSheet}
                        onClick={() => closeAnd(onOpenSheet)}
                        className="flex min-h-[46px] w-full items-center gap-3 px-3.5 text-[14px] font-medium text-[var(--fb-text)] disabled:opacity-40"
                      >
                        <ExternalLink className="h-4.5 w-4.5 text-[var(--fb-accent)]" />
                        Open in Sheets
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={(e) => onToggleTheme(e)}
                      className="flex min-h-[46px] w-full items-center gap-3 px-3.5 text-[14px] font-medium text-[var(--fb-text)] active:scale-[0.99]"
                    >
                      <AnimatePresence mode="wait" initial={false}>
                        <motion.span
                          key={theme}
                          initial={{ opacity: 0, y: 4, scale: 0.94 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          exit={{ opacity: 0, y: -4, scale: 0.94 }}
                          transition={{ duration: 0.16, ease: [0.32, 0.72, 0, 1] }}
                          className="flex items-center gap-3"
                        >
                          {theme === 'dark' ? (
                            <Sun className="h-4.5 w-4.5 text-[var(--fb-text-secondary)]" />
                          ) : (
                            <Moon className="h-4.5 w-4.5 text-[var(--fb-text-secondary)]" />
                          )}
                          <span>{theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}</span>
                        </motion.span>
                      </AnimatePresence>
                    </button>
                    <button
                      type="button"
                      onClick={() => closeAnd(onOpenSettings)}
                      className="flex min-h-[46px] w-full items-center gap-3 px-3.5 text-[14px] font-medium text-[var(--fb-text)]"
                    >
                      <Settings className="h-4.5 w-4.5 text-[var(--fb-text-secondary)]" />
                      Settings
                    </button>
                  </div>
                </div>
              </div>

              {isWeb && onWebNavigate && (
                <div>
                  <div className={sectionHeader}>Pages</div>
                  <div className={insetGroup}>
                    <button
                      type="button"
                      onClick={() => closeAnd(() => onWebNavigate('/'))}
                      className="flex min-h-[46px] w-full items-center gap-3 px-3.5 text-[14px] font-medium text-[var(--fb-text)]"
                    >
                      <Home className="h-4.5 w-4.5 text-[var(--fb-text-secondary)]" />
                      Homepage
                    </button>
                    <button
                      type="button"
                      onClick={() => closeAnd(() => onWebNavigate('/privacy'))}
                      className="flex min-h-[46px] w-full items-center gap-3 px-3.5 text-[14px] font-medium text-[var(--fb-text)]"
                    >
                      <ShieldCheck className="h-4.5 w-4.5 text-[var(--fb-text-secondary)]" />
                      Privacy Policy
                    </button>
                  </div>
                </div>
              )}
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
