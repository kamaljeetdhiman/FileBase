import type React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  CalendarRange,
  ExternalLink,
  FileSpreadsheet,
  Moon,
  Plus,
  Search,
  Settings,
  Sun,
  Table2,
  Trash2,
  Users,
} from 'lucide-react';
import type { ActiveTab, SyncStatus, ThemeMode } from '../types';
import { IOS_SPRING_SNAPPY, IOS_TAP_SCALE } from '../utils/motion';
import { BrandMark } from './BrandMark';
import { SyncButton } from './SyncButton';

interface SidebarProps {
  activeTab: ActiveTab;
  onTabChange: (tab: ActiveTab) => void;
  ledgerCount: number;
  monthCount: number;
  customerCount: number;
  hasSheet: boolean;
  sheetUrl?: string | null;
  hasRecords: boolean;
  syncStatus: SyncStatus;
  theme: ThemeMode;
  onToggleTheme: (e?: React.MouseEvent<HTMLElement>) => void;
  onSyncNow: () => void;
  onOpenSheet: () => void;
  onOpenSettings: () => void;
  onOpenAddEntry: () => void;
  onOpenImport: () => void;
  onOpenBulkDelete: () => void;
  onOpenSpotlight: () => void;
  onGoHome?: () => void;
}

export function Sidebar({
  activeTab,
  onTabChange,
  ledgerCount,
  monthCount,
  customerCount,
  hasSheet,
  sheetUrl,
  hasRecords,
  syncStatus,
  theme,
  onToggleTheme,
  onSyncNow,
  onOpenSheet,
  onOpenSettings,
  onOpenAddEntry,
  onOpenImport,
  onOpenBulkDelete,
  onOpenSpotlight,
  onGoHome,
}: SidebarProps) {
  const navItems: Array<{
    id: ActiveTab;
    label: string;
    count: number;
    shortcut: string;
    icon: typeof Table2;
  }> = [
    { id: 'ledger', label: 'Ledger', count: ledgerCount, shortcut: 'Ctrl+1', icon: Table2 },
    { id: 'monthly', label: 'Monthly', count: monthCount, shortcut: 'Ctrl+2', icon: CalendarRange },
    { id: 'customers', label: 'Customers', count: customerCount, shortcut: 'Ctrl+3', icon: Users },
  ];

  const sectionHeaderClass =
    'px-2.5 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400';

  const insetGroupClass =
    'overflow-hidden rounded-xl border border-black/[0.06] bg-white/65 divide-y divide-black/[0.05] dark:border-white/[0.06] dark:bg-white/[0.04] dark:divide-white/[0.06]';

  return (
    <aside
      aria-label="FileBase navigation"
      className="fb-glass-chrome relative z-20 hidden h-full w-[236px] shrink-0 flex-col justify-between border-r border-[var(--fb-glass-outer-border)] p-3.5 lg:flex"
    >
      {/* Top Stack: Brand + Search + Views + File */}
      <div className="flex min-h-0 flex-col gap-6 overflow-y-auto">
        <div className="flex flex-col gap-4">
          {/* Brand mark */}
          {onGoHome ? (
            <button
              type="button"
              onClick={onGoHome}
              aria-label="Back to FileBase home"
              className="fb-focus flex w-fit items-center gap-2.5 rounded-xl px-2 pt-0.5 transition-opacity hover:opacity-85 active:scale-[0.98]"
            >
              <BrandMark size={26} />
              <span className="text-[17px] font-semibold tracking-[-0.02em] text-[var(--fb-text)]">
                FileBase
              </span>
            </button>
          ) : (
            <div className="flex items-center gap-2.5 px-2 pt-0.5">
              <BrandMark size={26} />
              <span className="text-[17px] font-semibold tracking-[-0.02em] text-[var(--fb-text)]">
                FileBase
              </span>
            </div>
          )}

          {/* Spotlight quick search trigger */}
          <motion.button
            type="button"
            whileTap={IOS_TAP_SCALE}
            onClick={onOpenSpotlight}
            className="fb-ios-search-field fb-focus flex h-9 w-full items-center gap-2 rounded-full px-3 text-[12.5px] font-medium text-zinc-500 hover:text-[var(--fb-text)] dark:text-zinc-400"
          >
            <Search className="h-4 w-4 shrink-0 stroke-[1.75]" />
            <span>Search</span>
          </motion.button>
        </div>

        {/* Primary Views */}
        <nav aria-label="Primary views">
          <div className={sectionHeaderClass}>Views</div>
          <div className="space-y-1">
            {navItems.map(({ id, label, count, shortcut, icon: Icon }) => {
              const active = activeTab === id;
              return (
                <motion.button
                  key={id}
                  type="button"
                  whileTap={IOS_TAP_SCALE}
                  title={`${label} (${shortcut})`}
                  onClick={() => onTabChange(id)}
                  className={`fb-focus relative flex h-9 w-full items-center justify-between gap-2 rounded-full px-3 text-[13px] font-medium transition-colors duration-150 ${
                    active
                      ? 'text-[var(--fb-accent)]'
                      : 'text-[var(--fb-text-secondary)] hover:bg-black/[0.04] hover:text-[var(--fb-text)] dark:hover:bg-white/[0.05]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="sidebar-active-pill"
                      transition={IOS_SPRING_SNAPPY}
                      aria-hidden="true"
                      className="fb-glass-nav-active pointer-events-none absolute inset-0 rounded-full"
                    />
                  )}
                  <span className="relative z-10 flex items-center gap-2.5">
                    <Icon className="h-4 w-4 shrink-0 stroke-[1.75]" />
                    <span>{label}</span>
                  </span>
                  <span
                    className={`relative z-10 tabular-nums rounded-full px-2 py-0.5 text-[11px] font-medium transition-colors duration-150 ${
                      active
                        ? 'bg-[var(--fb-accent-soft)] text-[var(--fb-accent)] ring-1 ring-inset ring-[var(--fb-accent-border)]'
                        : 'text-zinc-500 dark:text-zinc-400'
                    }`}
                  >
                    {count}
                  </span>
                </motion.button>
              );
            })}
          </div>
        </nav>

        {/* File Operations (Primary CTA + Inset Grouped Secondary Actions) */}
        <div className="flex flex-col">
          <div className={sectionHeaderClass}>File</div>

          <button
            type="button"
            onClick={onOpenAddEntry}
            className="fb-ios-cta fb-focus mb-2.5 flex h-10 w-full items-center justify-center gap-2 rounded-xl px-3 text-[13px] font-semibold tracking-[-0.01em] text-white ring-1 ring-inset ring-white/20"
          >
            <Plus className="h-4 w-4 stroke-[2.2]" />
            <span>New Entry</span>
          </button>

          <div className={insetGroupClass}>
            <button
              type="button"
              onClick={onOpenImport}
              title="Import from Excel or CSV"
              className="fb-focus flex h-10 w-full items-center gap-2.5 px-3 text-[12.5px] font-medium text-[var(--fb-text)] transition-colors hover:bg-black/[0.04] active:scale-[0.99] dark:hover:bg-white/[0.06]"
            >
              <FileSpreadsheet className="h-4 w-4 shrink-0 stroke-[1.75] text-[var(--fb-accent)]" />
              <span className="truncate">Import Excel / CSV</span>
            </button>

            <button
              type="button"
              disabled={!hasRecords}
              onClick={onOpenBulkDelete}
              title="Mass delete all data, by month, or by customer"
              className="fb-focus flex h-10 w-full items-center gap-2.5 px-3 text-[12.5px] font-medium text-red-600/90 transition-colors hover:bg-red-500/[0.08] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-40 dark:text-red-400/90 dark:hover:bg-red-500/[0.12]"
            >
              <Trash2 className="h-4 w-4 shrink-0 stroke-[1.75]" />
              <span className="truncate">Mass Delete</span>
            </button>
          </div>
        </div>
      </div>

      {/* Bottom Utility Dock: System */}
      <div className="flex flex-col pt-4">
        <div className={sectionHeaderClass}>System</div>

        <div className="space-y-2">
          {/* Full-width secondary Sync button */}
          <div className="[&>button]:h-10 [&>button]:w-full [&>button]:rounded-xl [&>button]:border-transparent [&>button]:bg-black/[0.05] [&>button]:shadow-none [&>button]:hover:bg-black/[0.09] [&>button]:active:scale-[0.98] dark:[&>button]:bg-white/[0.07] dark:[&>button]:hover:bg-white/[0.11]">
            <SyncButton
              syncStatus={syncStatus}
              onSync={onSyncNow}
              onOpenSettings={onOpenSettings}
            />
          </div>

          {/* Inset Open in Sheets row */}
          <div className={insetGroupClass}>
            {hasSheet && sheetUrl && !window.location.protocol.startsWith('file') ? (
              <a
                href={sheetUrl}
                target="_blank"
                rel="noopener noreferrer"
                title="Open connected Google Sheet in browser"
                className="fb-focus flex h-9.5 w-full items-center gap-2.5 px-3 text-[12.5px] font-medium text-[var(--fb-text)] transition-colors hover:bg-black/[0.04] active:scale-[0.99] dark:hover:bg-white/[0.06]"
              >
                <ExternalLink className="h-4 w-4 shrink-0 stroke-[1.75] text-[var(--fb-accent)]" />
                <span className="truncate">Open in Sheets</span>
              </a>
            ) : (
              <button
                type="button"
                onClick={onOpenSheet}
                disabled={!hasSheet}
                title="Open connected Google Sheet in browser"
                className="fb-focus flex h-9.5 w-full items-center gap-2.5 px-3 text-[12.5px] font-medium text-[var(--fb-text)] transition-colors hover:bg-black/[0.04] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-40 dark:hover:bg-white/[0.06]"
              >
                <ExternalLink className="h-4 w-4 shrink-0 stroke-[1.75] text-[var(--fb-accent)]" />
                <span className="truncate">Open in Sheets</span>
              </button>
            )}
          </div>

          {/* Balanced 2-column segmented utility row */}
          <div className="grid grid-cols-2 gap-2">
            <motion.button
              type="button"
              whileTap={IOS_TAP_SCALE}
              onClick={(e) => onToggleTheme(e)}
              title={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
              aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
              className="fb-focus flex h-9.5 items-center justify-center gap-1.5 rounded-xl bg-black/[0.05] px-2 text-[12px] font-medium text-[var(--fb-text-secondary)] transition-[background-color,color,transform] duration-150 hover:bg-black/[0.09] hover:text-[var(--fb-text)] active:scale-[0.98] dark:bg-white/[0.07] dark:hover:bg-white/[0.11]"
            >
              <span className="relative flex items-center justify-center gap-1.5 overflow-hidden">
                <AnimatePresence mode="wait" initial={false}>
                  <motion.span
                    key={theme}
                    initial={{ opacity: 0, y: 5, scale: 0.94 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -5, scale: 0.94 }}
                    transition={{ duration: 0.16, ease: [0.32, 0.72, 0, 1] }}
                    className="flex items-center gap-1.5"
                  >
                    {theme === 'light' ? (
                      <>
                        <Moon className="h-4 w-4 shrink-0 stroke-[1.75]" />
                        <span>Dark</span>
                      </>
                    ) : (
                      <>
                        <Sun className="h-4 w-4 shrink-0 stroke-[1.75]" />
                        <span>Light</span>
                      </>
                    )}
                  </motion.span>
                </AnimatePresence>
              </span>
            </motion.button>

            <button
              type="button"
              onClick={onOpenSettings}
              title="Settings, Google Account & Sheet Setup"
              aria-label="Open Settings"
              className="fb-focus flex h-9.5 items-center justify-center gap-1.5 rounded-xl bg-black/[0.05] px-2 text-[12px] font-medium text-[var(--fb-text-secondary)] transition-[background-color,color,transform] duration-150 hover:bg-black/[0.09] hover:text-[var(--fb-text)] active:scale-[0.98] dark:bg-white/[0.07] dark:hover:bg-white/[0.11]"
            >
              <Settings className="h-4 w-4 shrink-0 stroke-[1.75]" />
              <span>Settings</span>
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
}
