import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  CloudOff,
  ExternalLink,
  Moon,
  RefreshCw,
  Settings,
  Sun,
  AlertTriangle,
  Link2Off,
  Users,
  Table2,
  CalendarRange,
} from 'lucide-react';
import type { ActiveTab, SyncStatus, ThemeMode } from '../types';
import { formatRelativeTime } from '../utils/format';
import { BrandMark } from './BrandMark';

interface HeaderBarProps {
  activeTab: ActiveTab;
  onTabChange: (tab: ActiveTab) => void;
  ledgerCount: number;
  monthCount: number;
  customerCount: number;
  sheetTitle: string | null;
  hasSheet: boolean;
  syncStatus: SyncStatus;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onSyncNow: () => void;
  onOpenSheet: () => void;
  onOpenSettings: () => void;
}

export function HeaderBar({
  activeTab,
  onTabChange,
  ledgerCount,
  monthCount,
  customerCount,
  sheetTitle,
  hasSheet,
  syncStatus,
  theme,
  onToggleTheme,
  onSyncNow,
  onOpenSheet,
  onOpenSettings,
}: HeaderBarProps) {
  const [nowMs, setNowMs] = useState(Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 15000);
    return () => clearInterval(timer);
  }, []);

  const badge = renderSyncBadge(syncStatus, nowMs);
  const isSyncing = syncStatus.status === 'syncing';

  return (
    <header className="fb-glass-chrome relative z-20 flex h-[56px] shrink-0 items-center justify-between gap-3 border-b border-t-[3px] border-b-[var(--fb-glass-outer-border)] border-t-[var(--fb-accent)] px-4">
      {/* Left: Brand + View Tabs */}
      <div className="flex min-w-0 items-center gap-4">
        <div className="flex items-center gap-2.5">
          <BrandMark size={29} />
          <div className="flex flex-col leading-none">
            <span className="text-[15px] font-bold tracking-tight text-[var(--fb-text)]">
              FileBase
            </span>
            <span className="max-w-[140px] truncate text-[11px] font-medium text-[var(--fb-text-muted)]">
              {sheetTitle || 'Local mode'}
            </span>
          </div>
        </div>

        <div className="h-6 w-px bg-[var(--fb-border)]" aria-hidden="true" />

        <nav
          aria-label="Primary views"
          className="fb-glass-pill flex items-center gap-0.5 rounded-lg border border-[var(--fb-glass-outer-border)] p-0.5"
        >
          <button
            type="button"
            title="Ledger view (Ctrl+1)"
            onClick={() => onTabChange('ledger')}
            className={`fb-btn fb-focus flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[13px] font-semibold ${
              activeTab === 'ledger'
                ? 'bg-[var(--fb-surface)] text-[var(--fb-accent)] shadow-[var(--fb-shadow-sm)]'
                : 'text-[var(--fb-text-secondary)] hover:bg-[var(--fb-surface-hover)] hover:text-[var(--fb-text)]'
            }`}
          >
            <Table2 className="h-3.5 w-3.5" />
            <span>Ledger</span>
            <span className="tabular-nums rounded-full bg-[var(--fb-accent-soft)] px-1.5 py-0 text-[11px] font-semibold text-[var(--fb-accent)]">
              {ledgerCount}
            </span>
          </button>

          <button
            type="button"
            title="Month-wise sales (Ctrl+2)"
            onClick={() => onTabChange('monthly')}
            className={`fb-btn fb-focus flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[13px] font-semibold ${
              activeTab === 'monthly'
                ? 'bg-[var(--fb-surface)] text-[var(--fb-accent)] shadow-[var(--fb-shadow-sm)]'
                : 'text-[var(--fb-text-secondary)] hover:bg-[var(--fb-surface-hover)] hover:text-[var(--fb-text)]'
            }`}
          >
            <CalendarRange className="h-3.5 w-3.5" />
            <span>Monthly</span>
            <span className="tabular-nums rounded-full bg-[var(--fb-accent-soft)] px-1.5 py-0 text-[11px] font-semibold text-[var(--fb-accent)]">
              {monthCount}
            </span>
          </button>

          <button
            type="button"
            title="Customer summary (Ctrl+3)"
            onClick={() => onTabChange('customers')}
            className={`fb-btn fb-focus flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[13px] font-semibold ${
              activeTab === 'customers'
                ? 'bg-[var(--fb-surface)] text-[var(--fb-accent)] shadow-[var(--fb-shadow-sm)]'
                : 'text-[var(--fb-text-secondary)] hover:bg-[var(--fb-surface-hover)] hover:text-[var(--fb-text)]'
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            <span>Customers</span>
            <span className="tabular-nums rounded-full bg-[var(--fb-accent-soft)] px-1.5 py-0 text-[11px] font-semibold text-[var(--fb-accent)]">
              {customerCount}
            </span>
          </button>
        </nav>
      </div>

      {/* Right: Sync Badge & Actions */}
      <div className="flex shrink-0 items-center gap-2">
        <button
          type="button"
          onClick={
            syncStatus.status === 'unconfigured' || syncStatus.status === 'auth_required'
              ? onOpenSettings
              : onSyncNow
          }
          title={syncStatus.lastError || badge.title}
          className={`fb-btn fb-focus flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12px] font-medium backdrop-blur-md ${badge.classes}`}
        >
          {badge.icon}
          <span className="max-w-[260px] truncate">{badge.label}</span>
        </button>

        <button
          type="button"
          onClick={onSyncNow}
          disabled={!hasSheet || isSyncing}
          title="Sync Now (Ctrl+S)"
          className="fb-btn fb-glass-pill fb-focus flex h-8 items-center gap-1.5 rounded-lg border border-[var(--fb-glass-outer-border)] px-2.5 text-[12.5px] font-semibold text-[var(--fb-text)] hover:border-[var(--fb-border-strong)] hover:bg-[var(--fb-surface)] disabled:cursor-not-allowed disabled:opacity-45"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin text-[var(--fb-accent)]' : ''}`} />
          <span className="hidden lg:inline">Sync Now</span>
        </button>

        <button
          type="button"
          onClick={onOpenSheet}
          disabled={!hasSheet}
          title="Open connected Google Sheet in browser"
          className="fb-btn fb-glass-pill fb-focus flex h-8 items-center gap-1.5 rounded-lg border border-[var(--fb-glass-outer-border)] px-2.5 text-[12.5px] font-semibold text-[var(--fb-text)] hover:border-[var(--fb-border-strong)] hover:bg-[var(--fb-surface)] disabled:cursor-not-allowed disabled:opacity-45"
        >
          <ExternalLink className="h-3.5 w-3.5 text-[var(--fb-accent)]" />
          <span className="hidden xl:inline">Open in Google Sheets</span>
          <span className="hidden lg:inline xl:hidden">Sheet</span>
        </button>

        <div className="mx-0.5 h-5 w-px bg-[var(--fb-border)]" aria-hidden="true" />

        <button
          type="button"
          onClick={onToggleTheme}
          title={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
          aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
          className="fb-btn fb-glass-pill fb-focus flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--fb-glass-outer-border)] text-[var(--fb-text-secondary)] hover:border-[var(--fb-border-strong)] hover:bg-[var(--fb-surface)] hover:text-[var(--fb-text)]"
        >
          {theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
        </button>

        <button
          type="button"
          onClick={onOpenSettings}
          title="Settings & Google Sheet Setup"
          aria-label="Open Settings"
          className="fb-btn fb-glass-pill fb-focus flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--fb-glass-outer-border)] text-[var(--fb-text-secondary)] hover:border-[var(--fb-border-strong)] hover:bg-[var(--fb-surface)] hover:text-[var(--fb-text)]"
        >
          <Settings className="h-4 w-4" />
        </button>
      </div>
    </header>
  );
}

function renderSyncBadge(syncStatus: SyncStatus, nowMs: number) {
  const { status, pendingCount, lastSyncedAt } = syncStatus;

  if (status === 'syncing') {
    return {
      label: 'Syncing...',
      title: 'Synchronizing ledger with Google Sheets',
      icon: <RefreshCw className="h-3.5 w-3.5 shrink-0 animate-spin" />,
      classes:
        'border-[var(--fb-warn-border)] bg-[var(--fb-warn-soft)] text-[var(--fb-warn)]',
    };
  }

  if (status === 'offline') {
    const label =
      pendingCount > 0
        ? `Offline — ${pendingCount} pending`
        : 'Offline — saved locally';
    return {
      label,
      title: 'Changes are queued safely in cache.json and will auto-sync when online.',
      icon: <CloudOff className="h-3.5 w-3.5 shrink-0" />,
      classes:
        'border-[var(--fb-offline-border)] bg-[var(--fb-offline-soft)] text-[var(--fb-offline)]',
    };
  }

  if (status === 'auth_required') {
    return {
      label: 'Reconnect Google',
      title: 'Google authorization expired. Click to open Settings and sign in again.',
      icon: <AlertTriangle className="h-3.5 w-3.5 shrink-0" />,
      classes:
        'border-[var(--fb-danger-border)] bg-[var(--fb-danger-soft)] text-[var(--fb-danger)]',
    };
  }

  if (status === 'error') {
    return {
      label: pendingCount > 0 ? `Sync error — ${pendingCount} pending` : 'Sync error',
      title: 'Click to retry synchronization.',
      icon: <AlertTriangle className="h-3.5 w-3.5 shrink-0" />,
      classes:
        'border-[var(--fb-danger-border)] bg-[var(--fb-danger-soft)] text-[var(--fb-danger)]',
    };
  }

  if (status === 'unconfigured') {
    return {
      label: pendingCount > 0 ? `Not connected — ${pendingCount} local` : 'Connect Google Sheet',
      title: 'Click to connect your Google account and spreadsheet.',
      icon: <Link2Off className="h-3.5 w-3.5 shrink-0" />,
      classes:
        'border-[var(--fb-border-strong)] bg-[var(--fb-surface-muted)] text-[var(--fb-text-secondary)] hover:text-[var(--fb-text)]',
    };
  }

  const relative = formatRelativeTime(lastSyncedAt, nowMs);
  return {
    label: `Synced to Google Sheets • ${relative}`,
    title: lastSyncedAt
      ? `Last synced at ${new Date(lastSyncedAt).toLocaleString()}`
      : 'Synced to Google Sheets',
    icon: <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />,
    classes:
      'border-[var(--fb-accent-border)] bg-[var(--fb-accent-soft)] text-[var(--fb-accent)]',
  };
}
