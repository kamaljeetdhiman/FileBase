import { useEffect, useRef, useState } from 'react';
import { AlertCircle, Clock, CloudOff, Link2Off } from 'lucide-react';
import type { SyncStatus } from '../types';

export type SyncButtonVisualState =
  | 'idle'
  | 'syncing'
  | 'success'
  | 'waiting'
  | 'error'
  | 'offline'
  | 'unconfigured';

interface SyncButtonProps {
  /** Live sync status from FileBase's SyncEngine (optional if used standalone) */
  syncStatus?: SyncStatus;
  /** Async handler triggered on click (falls back to simulated async sync if omitted) */
  onSync?: () => Promise<void> | void;
  /** Optional handler when setup/re-auth is required */
  onOpenSettings?: () => void;
  /** Optional custom title tooltip */
  title?: string;
}

/**
 * Simulated async sync handler for standalone testing of the full
 * Idle -> Syncing -> Success -> Idle lifecycle.
 */
export async function simulateSyncAction(delayMs = 1400, shouldFail = false): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, delayMs));
  if (shouldFail) throw new Error('Simulated sync error');
}

function DualArrowSyncIcon({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`h-3.5 w-3.5 shrink-0 ${className}`}
      style={{ transformOrigin: 'center' }}
    >
      <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
      <path d="M3 3v5h5" />
      <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
      <path d="M16 16h5v5" />
    </svg>
  );
}

function AnimatedCheckIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="h-3.5 w-3.5 shrink-0"
    >
      <path d="M5 13l4.5 4.5L19 7" className="fb-sync-check-path" />
    </svg>
  );
}

const LABELS: Record<SyncButtonVisualState, string> = {
  idle: 'Sync Now',
  syncing: 'Syncing...',
  success: 'Synced',
  waiting: 'Waiting...',
  error: 'Retry Sync',
  offline: 'Offline',
  unconfigured: 'Connect Sheet',
};

export function SyncButton({
  syncStatus,
  onSync,
  onOpenSettings,
  title,
}: SyncButtonProps) {
  const [localState, setLocalState] = useState<'idle' | 'syncing' | 'success' | 'error'>('idle');
  const [shakeKey, setShakeKey] = useState(0);
  const revertTimerRef = useRef<number | null>(null);
  const prevEngineStatusRef = useRef<SyncStatus['status'] | undefined>(syncStatus?.status);

  useEffect(() => {
    return () => {
      if (revertTimerRef.current !== null) window.clearTimeout(revertTimerRef.current);
    };
  }, []);

  // Mirror FileBase SyncEngine transitions smoothly into Success (hold 1.5s) -> Idle
  useEffect(() => {
    if (!syncStatus) return;
    const prev = prevEngineStatusRef.current;
    prevEngineStatusRef.current = syncStatus.status;

    if (syncStatus.status === 'syncing') {
      if (revertTimerRef.current !== null) window.clearTimeout(revertTimerRef.current);
      setLocalState('syncing');
      return;
    }

    if (prev === 'syncing' && syncStatus.status === 'synced') {
      setLocalState('success');
      if (revertTimerRef.current !== null) window.clearTimeout(revertTimerRef.current);
      revertTimerRef.current = window.setTimeout(() => {
        setLocalState('idle');
      }, 1500);
      return;
    }

    if (syncStatus.status === 'error') {
      setLocalState('error');
      if (prev === 'syncing') setShakeKey((k) => k + 1);
      return;
    }

    if (syncStatus.status === 'synced' && localState !== 'success') {
      setLocalState('idle');
      return;
    }

    if (localState === 'syncing') {
      setLocalState('idle');
    }
  }, [syncStatus?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  // Determine effective visual state
  const visualState: SyncButtonVisualState = (() => {
    if (syncStatus?.status === 'unconfigured' || syncStatus?.status === 'auth_required') {
      return 'unconfigured';
    }
    if (syncStatus?.status === 'offline') return 'offline';
    if (syncStatus?.status === 'syncing') return 'syncing';
    if (syncStatus?.status === 'waiting') return 'waiting';
    if (localState === 'success') return 'success';
    if (syncStatus?.status === 'error' || localState === 'error') return 'error';
    return 'idle';
  })();

  const isBusy = visualState === 'syncing';
  const needsSetup = visualState === 'unconfigured';

  const handleClick = async () => {
    if (isBusy) return;
    if (needsSetup) {
      onOpenSettings?.();
      return;
    }

    if (revertTimerRef.current !== null) window.clearTimeout(revertTimerRef.current);
    setLocalState('syncing');

    try {
      if (onSync) {
        await onSync();
      } else {
        await simulateSyncAction();
      }
      // If standalone (no live syncStatus), drive success -> idle timer directly
      if (!syncStatus) {
        setLocalState('success');
        revertTimerRef.current = window.setTimeout(() => setLocalState('idle'), 1500);
      }
    } catch {
      setLocalState('error');
      setShakeKey((k) => k + 1);
    }
  };

  const stateClasses: Record<SyncButtonVisualState, string> = {
    idle: 'border-[var(--fb-glass-outer-border)] bg-[var(--fb-glass-pill)] text-[var(--fb-text)] hover:border-[var(--fb-accent-border)] hover:bg-[var(--fb-surface)]',
    syncing:
      'border-[var(--fb-accent-border)] bg-[var(--fb-accent-soft)] text-[var(--fb-accent)] pointer-events-none cursor-not-allowed',
    success:
      'border-[var(--fb-accent-border)] bg-[var(--fb-accent-soft)] text-[var(--fb-accent)]',
    waiting:
      'border-[var(--fb-warn-border)] bg-[var(--fb-warn-soft)] text-[var(--fb-warn)] hover:opacity-90',
    error:
      'border-[var(--fb-danger-border)] bg-[var(--fb-danger-soft)] text-[var(--fb-danger)] hover:bg-[var(--fb-danger-soft)]',
    offline:
      'border-[var(--fb-offline-border)] bg-[var(--fb-offline-soft)] text-[var(--fb-offline)] hover:opacity-90',
    unconfigured:
      'border-[var(--fb-border-strong)] bg-[var(--fb-surface-muted)] text-[var(--fb-text-secondary)] hover:text-[var(--fb-text)] hover:bg-[var(--fb-surface)]',
  };

  const pendingSuffix =
    (visualState === 'offline' || visualState === 'waiting') && (syncStatus?.pendingCount || 0) > 0
      ? ` (${syncStatus?.pendingCount})`
      : '';

  const label = `${LABELS[visualState]}${pendingSuffix}`;

  const computedTitle =
    title ||
    syncStatus?.lastError ||
    (visualState === 'waiting'
      ? `Waiting for connection${syncStatus?.pendingCount ? ` — ${syncStatus.pendingCount} pending` : ''}${syncStatus?.retryInSeconds ? `, retrying in ${syncStatus.retryInSeconds}s` : ''}. Click to retry now.`
      : syncStatus?.status === 'auth_required'
        ? 'Google authorization expired — click to reconnect'
        : syncStatus?.status === 'unconfigured'
          ? 'Connect your Google Sheet in Settings'
          : syncStatus?.lastSyncedAt
            ? `Last synced ${new Date(syncStatus.lastSyncedAt).toLocaleString()} — click to sync (Ctrl+S)`
            : 'Sync with Google Sheets (Ctrl+S)');

  return (
    <button
      key={visualState === 'error' ? `err-${shakeKey}` : 'sync-btn'}
      type="button"
      onClick={() => void handleClick()}
      aria-busy={isBusy}
      aria-label={label}
      title={computedTitle}
      className={`group fb-focus relative inline-flex h-8 min-w-[116px] shrink-0 items-center justify-center gap-2 overflow-hidden rounded-lg border px-3 text-[12.5px] font-semibold select-none backdrop-blur-md shadow-[var(--fb-glass-highlight)] transition-[background-color,border-color,color,transform] duration-150 ease-out active:scale-[0.97] ${
        stateClasses[visualState]
      } ${visualState === 'error' && shakeKey > 0 ? 'fb-sync-shake' : ''}`}
    >
      {/* Screen reader live announcer */}
      <span className="sr-only" aria-live="polite">
        {label}
      </span>

      {/* Fixed centered icon slot — dead-center rotation, zero wobble */}
      <span className="flex h-3.5 w-3.5 shrink-0 items-center justify-center">
        {visualState === 'success' ? (
          <AnimatedCheckIcon />
        ) : visualState === 'waiting' ? (
          <Clock className="h-3.5 w-3.5 animate-pulse" aria-hidden="true" />
        ) : visualState === 'error' ? (
          <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
        ) : visualState === 'offline' ? (
          <CloudOff className="h-3.5 w-3.5" aria-hidden="true" />
        ) : visualState === 'unconfigured' ? (
          <Link2Off className="h-3.5 w-3.5" aria-hidden="true" />
        ) : (
          <DualArrowSyncIcon
            className={
              isBusy
                ? 'fb-sync-spin'
                : 'transition-transform duration-150 ease-out group-hover:rotate-[15deg]'
            }
          />
        )}
      </span>

      {/* Vertical mask text slot — smooth translateY + opacity transition */}
      <span className="relative inline-flex h-5 items-center overflow-hidden">
        <span
          key={label}
          className="animate-fb-row whitespace-nowrap leading-5"
        >
          {label}
        </span>
      </span>
    </button>
  );
}
