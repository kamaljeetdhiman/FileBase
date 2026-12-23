import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  FilePlus2,
  KeyRound,
  Link2,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import type { CurrencyCode, DiagnosticsInfo, PublicAppState, ThemeMode } from '../types';
import { IOS_SPRING_SNAPPY, IOS_TAP_SCALE } from '../utils/motion';
import { SheetFrame } from './SheetFrame';

interface SettingsModalProps {
  appState: PublicAppState;
  onStateChange: (next: PublicAppState) => void;
  onLedgerRefresh: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onNotify: (kind: 'success' | 'error' | 'info', message: string) => void;
  onClose: () => void;
}

function SegmentedControl<T extends string>({
  layoutId,
  value,
  options,
  onChange,
}: {
  layoutId: string;
  value: T;
  options: Array<{ id: T; label: string }>;
  onChange: (next: T) => void;
}) {
  return (
    <div className="fb-glass-pill flex items-center rounded-full border border-black/[0.06] p-0.5 dark:border-white/[0.08]">
      {options.map((opt) => {
        const active = value === opt.id;
        return (
          <motion.button
            key={opt.id}
            type="button"
            whileTap={IOS_TAP_SCALE}
            onClick={() => onChange(opt.id)}
            className={`fb-focus relative flex-1 select-none whitespace-nowrap rounded-full px-3 py-1 text-[12px] font-medium transition-colors duration-150 ${
              active
                ? 'text-[var(--fb-accent)]'
                : 'text-[var(--fb-text-secondary)] hover:text-[var(--fb-text)]'
            }`}
          >
            {active && (
              <motion.span
                layoutId={layoutId}
                transition={IOS_SPRING_SNAPPY}
                aria-hidden="true"
                className="fb-glass-nav-active pointer-events-none absolute inset-0 rounded-full"
              />
            )}
            <span className="relative z-10">{opt.label}</span>
          </motion.button>
        );
      })}
    </div>
  );
}

const SECTION_HEADER =
  'mb-1.5 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400';

const INSET_CARD =
  'overflow-hidden rounded-2xl border border-black/[0.06] bg-white/70 dark:border-white/[0.06] dark:bg-white/[0.04]';

export function SettingsModal({
  appState,
  onStateChange,
  onLedgerRefresh,
  onSignOut,
  onNotify,
  onClose,
}: SettingsModalProps) {
  const { auth, settings } = appState;

  const [clientId, setClientId] = useState(auth.clientId || '');
  const [clientSecret, setClientSecret] = useState('');
  const [showCustomOAuth, setShowCustomOAuth] = useState(false);
  const [newSheetName, setNewSheetName] = useState('Business Ledger');
  const [existingSheetInput, setExistingSheetInput] = useState('');
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [diagnostics, setDiagnostics] = useState<DiagnosticsInfo | null>(null);
  const [confirmClearQueue, setConfirmClearQueue] = useState(false);

  useEffect(() => {
    setClientId(auth.clientId || '');
  }, [auth.clientId]);

  useEffect(() => {
    if (!window.filebase) return;
    window.filebase
      .getDiagnostics()
      .then(setDiagnostics)
      .catch(() => {});
  }, [settings.sheetId]);

  const runAction = async (name: string, fn: () => Promise<void>) => {
    setLocalError(null);
    setBusyAction(name);
    try {
      await fn();
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveCreds = () =>
    runAction('saveCreds', async () => {
      if (!window.filebase) return;
      const next = await window.filebase.saveOAuthCredentials({
        clientId,
        clientSecret,
      });
      onStateChange(next);
      setClientSecret('');
      onNotify('success', 'OAuth credentials encrypted and saved via safeStorage.');
    });

  const handleSignIn = () =>
    runAction('signIn', async () => {
      if (!window.filebase) return;
      if (clientId.trim() && (clientSecret.trim() || !auth.hasClientId)) {
        const saved = await window.filebase.saveOAuthCredentials({
          clientId,
          clientSecret,
        });
        onStateChange(saved);
        setClientSecret('');
      }
      const next = await window.filebase.signInWithGoogle();
      onStateChange(next);
      onNotify('success', `Signed in${next.auth.userEmail ? ` as ${next.auth.userEmail}` : ''}.`);
    });

  const handleSignOut = () =>
    runAction('signOut', async () => {
      await onSignOut();
    });

  const handleCreateSheet = () =>
    runAction('createSheet', async () => {
      if (!window.filebase) return;
      const res = await window.filebase.createNewSheet(newSheetName.trim() || 'Business Ledger');
      onStateChange({ settings: res.settings, auth: res.auth });
      await onLedgerRefresh();
      onNotify('success', `Created Google Sheet "${res.settings.sheetTitle}".`);
    });

  const handleConnectSheet = () =>
    runAction('connectSheet', async () => {
      if (!window.filebase) return;
      const res = await window.filebase.connectExistingSheet(existingSheetInput);
      onStateChange({ settings: res.settings, auth: res.auth });
      setExistingSheetInput('');
      await onLedgerRefresh();
      onNotify('success', `Connected to "${res.settings.sheetTitle}".`);
    });

  const handleUpdatePref = async (patch: {
    currency?: CurrencyCode;
    theme?: ThemeMode;
    writeFormula?: boolean;
    sheetLayout?: 'clinic' | 'standard';
  }) => {
    if (!window.filebase) return;
    setLocalError(null);
    try {
      const next = await window.filebase.updateSettings(patch);
      onStateChange(next);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Action failed.');
    }
  };

  const handleExportCsv = () =>
    runAction('export', async () => {
      if (!window.filebase) return;
      const res = await window.filebase.exportCsvBackup();
      if (!res.canceled) {
        onNotify('success', `Exported ${res.count} rows to CSV backup.`);
      }
    });

  const handleClearQueue = () =>
    runAction('clearQueue', async () => {
      if (!window.filebase) return;
      await window.filebase.clearPendingQueue();
      setConfirmClearQueue(false);
      const info = await window.filebase.getDiagnostics();
      setDiagnostics(info);
      onNotify('info', 'Cleared local sync queue.');
    });

  const inputClass =
    'fb-ios-search-field h-9 w-full rounded-xl px-3 text-[13px] text-[var(--fb-text)] placeholder:text-[var(--fb-text-muted)]';

  return (
    <SheetFrame
      ariaLabelledBy="settings-modal-title"
      maxWidthClass="max-w-2xl"
      canDismiss={!busyAction}
      onClose={onClose}
    >
      {/* Header */}
      <div className="flex shrink-0 items-center justify-between border-b border-black/[0.06] px-5 pb-3.5 pt-2 dark:border-white/[0.06]">
        <div>
          <h2
            id="settings-modal-title"
            className="text-[17px] font-semibold tracking-tight text-[var(--fb-text)]"
          >
            Settings
          </h2>
          <p className="mt-0.5 text-[12px] text-[var(--fb-text-muted)]">
            Account, spreadsheet, display, and shortcuts
          </p>
        </div>
        <button
          type="button"
          disabled={busyAction === 'createSheet' || busyAction === 'connectSheet'}
          onClick={() => {
            if (busyAction === 'signIn') void window.filebase?.cancelSignIn();
            onClose();
          }}
          aria-label="Close settings"
          className="fb-focus flex h-8 w-8 items-center justify-center rounded-full bg-black/[0.05] text-[var(--fb-text-secondary)] transition-colors hover:bg-black/[0.09] hover:text-[var(--fb-text)] dark:bg-white/[0.08] dark:hover:bg-white/[0.14]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Body */}
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
        {localError && (
          <div className="flex flex-col gap-2 rounded-2xl border border-[var(--fb-danger-border)] bg-[var(--fb-danger-soft)] px-3.5 py-2.5 text-[12.5px] text-[var(--fb-danger)]">
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{localError}</span>
            </div>
            {/403|access_denied|org_internal/i.test(localError) && (
              <div className="flex flex-wrap items-center gap-2 pl-6">
                <button
                  type="button"
                  onClick={() =>
                    void window.filebase?.openExternalUrl(
                      'https://console.cloud.google.com/auth/audience',
                    )
                  }
                  className="fb-focus inline-flex items-center gap-1 rounded-full bg-white/80 px-2.5 py-1 text-[11.5px] font-medium text-[var(--fb-danger)] dark:bg-white/[0.1]"
                >
                  Open Audience / Test Users <ExternalLink className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void window.filebase?.openExternalUrl(
                      'https://console.cloud.google.com/apis/library/sheets.googleapis.com',
                    )
                  }
                  className="fb-focus inline-flex items-center gap-1 rounded-full bg-white/80 px-2.5 py-1 text-[11.5px] font-medium text-[var(--fb-text)] dark:bg-white/[0.1]"
                >
                  Enable Sheets API <ExternalLink className="h-3 w-3" />
                </button>
              </div>
            )}
          </div>
        )}

        {/* Group 1: Google Account */}
        <section>
          <div className="flex items-center justify-between">
            <h3 className={SECTION_HEADER}>Google Account</h3>
            {auth.encryptionAvailable && (
              <span className="mb-1.5 inline-flex items-center gap-1 rounded-full bg-[var(--fb-accent-soft)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--fb-accent)]">
                <ShieldCheck className="h-3 w-3" />
                OS-Encrypted
              </span>
            )}
          </div>

          <div className={`${INSET_CARD} p-3.5`}>
            {!auth.encryptionAvailable && (
              <div className="mb-3 rounded-xl border border-[var(--fb-warn-border)] bg-[var(--fb-warn-soft)] px-3 py-2 text-[12px] text-[var(--fb-warn)]">
                OS credential encryption (safeStorage) is unavailable on this machine.
              </div>
            )}

            {!showCustomOAuth ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--fb-accent-soft)] text-[var(--fb-accent)]">
                    <KeyRound className="h-4 w-4 stroke-[1.75]" />
                  </span>
                  <div className="min-w-0">
                    {auth.isAuthenticated ? (
                      <div className="flex items-center gap-1.5 text-[13px] font-medium text-[var(--fb-text)]">
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[var(--fb-accent)]" />
                        <span className="truncate">{auth.userEmail || 'Connected'}</span>
                      </div>
                    ) : (
                      <div className="text-[13px] font-medium text-[var(--fb-text-secondary)]">
                        Not signed in
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => setShowCustomOAuth(true)}
                      className="fb-focus text-[11.5px] text-[var(--fb-text-muted)] hover:text-[var(--fb-accent)] hover:underline"
                    >
                      Advanced OAuth settings
                    </button>
                  </div>
                </div>

                {!auth.isAuthenticated &&
                  (busyAction === 'signIn' ? (
                    <button
                      type="button"
                      onClick={() => void window.filebase?.cancelSignIn()}
                      className="fb-focus flex h-8 items-center gap-1.5 rounded-full bg-[var(--fb-warn-soft)] px-3 text-[12px] font-medium text-[var(--fb-warn)]"
                    >
                      <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                      Cancel
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => void handleSignIn()}
                      className="fb-ios-cta fb-focus h-8 rounded-full px-3.5 text-[12.5px] font-semibold text-white disabled:opacity-50"
                    >
                      Sign in with Google
                    </button>
                  ))}
              </div>
            ) : (
              <div className="space-y-3">
                {!auth.isAuthenticated && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-black/[0.04] px-3 py-2 text-[12px] text-[var(--fb-text-secondary)] dark:bg-white/[0.05]">
                    <span>
                      Getting <strong>Error 403</strong>? Add your Gmail under{' '}
                      <strong>Audience → Test users</strong>.
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        void window.filebase?.openExternalUrl(
                          'https://console.cloud.google.com/auth/audience',
                        )
                      }
                      className="fb-focus inline-flex shrink-0 items-center gap-1 font-medium text-[var(--fb-accent)] hover:underline"
                    >
                      Test Users <ExternalLink className="h-3 w-3" />
                    </button>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="oauth-client-id"
                      className="mb-1 block text-[11.5px] font-medium text-[var(--fb-text-secondary)]"
                    >
                      Client ID
                    </label>
                    <input
                      id="oauth-client-id"
                      type="text"
                      value={clientId}
                      onChange={(e) => setClientId(e.target.value)}
                      placeholder="12345-abc.apps.googleusercontent.com"
                      className={`${inputClass} font-mono text-[12px]`}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="oauth-client-secret"
                      className="mb-1 block text-[11.5px] font-medium text-[var(--fb-text-secondary)]"
                    >
                      Client Secret{' '}
                      {auth.hasClientSecret && (
                        <span className="text-[var(--fb-accent)]">(saved)</span>
                      )}
                    </label>
                    <input
                      id="oauth-client-secret"
                      type="password"
                      value={clientSecret}
                      onChange={(e) => setClientSecret(e.target.value)}
                      placeholder={
                        auth.hasClientSecret ? 'Leave blank to keep saved' : 'GOCSPX-...'
                      }
                      className={`${inputClass} font-mono text-[12px]`}
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={busyAction !== null || !clientId.trim()}
                      onClick={() => void handleSaveCreds()}
                      className="fb-focus h-8 rounded-full bg-black/[0.06] px-3 text-[12px] font-medium text-[var(--fb-text)] hover:bg-black/[0.1] disabled:opacity-45 dark:bg-white/[0.08] dark:hover:bg-white/[0.14]"
                    >
                      Save Credentials
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void window.filebase?.openExternalUrl(
                          'https://console.cloud.google.com/apis/credentials',
                        )
                      }
                      className="fb-focus inline-flex items-center gap-1 text-[12px] font-medium text-[var(--fb-accent)] hover:underline"
                    >
                      Console <ExternalLink className="h-3 w-3" />
                    </button>
                    {auth.hasBundledOAuth && (
                      <button
                        type="button"
                        onClick={() => setShowCustomOAuth(false)}
                        className="fb-focus text-[12px] text-[var(--fb-text-muted)] hover:underline"
                      >
                        Hide
                      </button>
                    )}
                  </div>

                  {!auth.isAuthenticated &&
                    (busyAction === 'signIn' ? (
                      <button
                        type="button"
                        onClick={() => void window.filebase?.cancelSignIn()}
                        className="fb-focus flex h-8 items-center gap-1.5 rounded-full bg-[var(--fb-warn-soft)] px-3 text-[12px] font-medium text-[var(--fb-warn)]"
                      >
                        <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                        Cancel
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={
                          busyAction !== null ||
                          (!clientId.trim() && !auth.hasClientId && !auth.hasBundledOAuth)
                        }
                        onClick={() => void handleSignIn()}
                        className="fb-ios-cta fb-focus h-8 rounded-full px-3.5 text-[12px] font-semibold text-white disabled:opacity-45"
                      >
                        Sign in
                      </button>
                    ))}
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Group 2: Connected Google Sheet */}
        <section>
          <div className="flex items-center justify-between">
            <h3 className={SECTION_HEADER}>Google Sheet</h3>
            {settings.sheetId && (
              <button
                type="button"
                onClick={() => void window.filebase?.openSheetInBrowser()}
                className="fb-focus mb-1.5 inline-flex items-center gap-1 px-2 text-[11.5px] font-medium text-[var(--fb-accent)] hover:underline"
              >
                Open sheet <ExternalLink className="h-3 w-3" />
              </button>
            )}
          </div>

          <div className={`${INSET_CARD} divide-y divide-black/[0.05] dark:divide-white/[0.06]`}>
            {settings.sheetId && (
              <div className="flex items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <div className="truncate text-[13.5px] font-medium text-[var(--fb-text)]">
                    {settings.sheetTitle || 'Connected Sheet'}{' '}
                    <span className="text-[12px] font-normal text-[var(--fb-text-muted)]">
                      ({settings.sheetTabName})
                    </span>
                  </div>
                  <div className="truncate font-mono text-[11px] text-[var(--fb-text-muted)]">
                    {settings.sheetId}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() =>
                    void runAction('disconnect', async () => {
                      if (!window.filebase) return;
                      const next = await window.filebase.disconnectSheet();
                      onStateChange(next);
                      onNotify('info', 'Disconnected Google Sheet. Local cache preserved.');
                    })
                  }
                  className="fb-focus shrink-0 rounded-full bg-black/[0.06] px-3 py-1 text-[12px] font-medium text-[var(--fb-text-secondary)] transition-colors hover:bg-red-500/[0.1] hover:text-red-500 dark:bg-white/[0.08] dark:hover:bg-red-500/[0.14] dark:hover:text-red-400"
                >
                  Disconnect
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 p-3.5 sm:grid-cols-2">
              <div className="flex flex-col gap-2">
                <div>
                  <div className="text-[12.5px] font-medium text-[var(--fb-text)]">
                    Create new sheet
                  </div>
                  <div className="text-[11.5px] text-[var(--fb-text-muted)]">
                    Formatted automatically in Drive
                  </div>
                </div>
                <input
                  type="text"
                  aria-label="New Google Sheet title"
                  value={newSheetName}
                  onChange={(e) => setNewSheetName(e.target.value)}
                  placeholder="Business Ledger"
                  className={inputClass}
                />
                <button
                  type="button"
                  disabled={!auth.isAuthenticated || busyAction !== null}
                  onClick={() => void handleCreateSheet()}
                  className="fb-ios-cta fb-focus mt-auto flex h-9 w-full items-center justify-center gap-1.5 rounded-xl text-[12.5px] font-semibold text-white ring-1 ring-inset ring-white/20 disabled:opacity-45"
                >
                  <FilePlus2 className="h-3.5 w-3.5" />
                  <span>{busyAction === 'createSheet' ? 'Creating…' : 'Create Sheet'}</span>
                </button>
              </div>

              <div className="flex flex-col gap-2">
                <div>
                  <div className="text-[12.5px] font-medium text-[var(--fb-text)]">
                    Link existing sheet
                  </div>
                  <div className="text-[11.5px] text-[var(--fb-text-muted)]">
                    Paste a Sheet URL or ID
                  </div>
                </div>
                <input
                  type="text"
                  aria-label="Existing Google Sheet URL or ID"
                  value={existingSheetInput}
                  onChange={(e) => setExistingSheetInput(e.target.value)}
                  placeholder="https://docs.google.com/…"
                  className={inputClass}
                />
                <button
                  type="button"
                  disabled={
                    !auth.isAuthenticated || !existingSheetInput.trim() || busyAction !== null
                  }
                  onClick={() => void handleConnectSheet()}
                  className="fb-focus mt-auto flex h-9 w-full items-center justify-center gap-1.5 rounded-xl bg-[var(--fb-accent-soft)] text-[12.5px] font-semibold text-[var(--fb-accent)] transition-colors hover:bg-[var(--fb-surface-active)] disabled:opacity-40"
                >
                  <Link2 className="h-3.5 w-3.5" />
                  <span>{busyAction === 'connectSheet' ? 'Connecting…' : 'Connect Sheet'}</span>
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Group 3: Preferences (iOS Inset Rows + Sliding Segmented Controls) */}
        <section>
          <h3 className={SECTION_HEADER}>Display &amp; Format</h3>
          <div className={`${INSET_CARD} divide-y divide-black/[0.05] dark:divide-white/[0.06]`}>
            <div className="flex items-center justify-between gap-4 px-4 py-2.5">
              <span className="text-[13px] font-medium text-[var(--fb-text)]">Currency</span>
              <div className="w-[156px]">
                <SegmentedControl<CurrencyCode>
                  layoutId="settings-currency-pill"
                  value={settings.currency}
                  options={[
                    { id: 'INR', label: '₹ INR' },
                    { id: 'USD', label: '$ USD' },
                  ]}
                  onChange={(currency) => void handleUpdatePref({ currency })}
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-4 px-4 py-2.5">
              <span className="text-[13px] font-medium text-[var(--fb-text)]">Appearance</span>
              <div className="w-[156px]">
                <SegmentedControl<ThemeMode>
                  layoutId="settings-theme-pill"
                  value={settings.theme}
                  options={[
                    { id: 'light', label: 'Light' },
                    { id: 'dark', label: 'Dark' },
                  ]}
                  onChange={(theme) => void handleUpdatePref({ theme })}
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-4 px-4 py-2.5">
              <span className="text-[13px] font-medium text-[var(--fb-text)]">
                Sheet total column
              </span>
              <div className="w-[196px]">
                <SegmentedControl<'formula' | 'numeric'>
                  layoutId="settings-formula-pill"
                  value={settings.writeFormula ? 'formula' : 'numeric'}
                  options={[
                    { id: 'formula', label: '=E×F' },
                    { id: 'numeric', label: 'Numeric' },
                  ]}
                  onChange={(v) => void handleUpdatePref({ writeFormula: v === 'formula' })}
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-4 px-4 py-2.5">
              <div>
                <div className="text-[13px] font-medium text-[var(--fb-text)]">
                  Monthly tab layout
                </div>
                <div className="text-[11.5px] text-[var(--fb-text-muted)]">
                  Clinic Register mirrors your Excel visit format
                </div>
              </div>
              <div className="w-[210px] shrink-0">
                <SegmentedControl<'clinic' | 'standard'>
                  layoutId="settings-layout-pill"
                  value={settings.sheetLayout || 'clinic'}
                  options={[
                    { id: 'clinic', label: 'Clinic Register' },
                    { id: 'standard', label: 'Flat Table' },
                  ]}
                  onChange={(sheetLayout) => void handleUpdatePref({ sheetLayout })}
                />
              </div>
            </div>
          </div>
        </section>

        {/* Group 4: Local Cache & Backup */}
        <section>
          <h3 className={SECTION_HEADER}>Cache &amp; Backup</h3>
          <div className={`${INSET_CARD} divide-y divide-black/[0.05] dark:divide-white/[0.06]`}>
            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <div className="text-[12.5px] text-[var(--fb-text-secondary)]">
                {diagnostics ? (
                  <div className="flex flex-wrap gap-x-4 gap-y-0.5 tabular-nums">
                    <span>
                      Cached rows:{' '}
                      <strong className="font-semibold text-[var(--fb-text)]">
                        {diagnostics.recordCount}
                      </strong>
                    </span>
                    <span>
                      Queued:{' '}
                      <strong className="font-semibold text-[var(--fb-text)]">
                        {diagnostics.pendingActionCount}
                      </strong>
                    </span>
                  </div>
                ) : (
                  'Offline cache'
                )}
                {diagnostics?.cachePath && (
                  <div
                    className="mt-0.5 max-w-[340px] truncate font-mono text-[10.5px] text-[var(--fb-text-muted)]"
                    title={diagnostics.cachePath}
                  >
                    {diagnostics.cachePath}
                  </div>
                )}
              </div>

              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => void handleExportCsv()}
                className="fb-focus inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-black/[0.05] px-3 text-[12px] font-medium text-[var(--fb-text)] transition-colors hover:bg-black/[0.09] dark:bg-white/[0.08] dark:hover:bg-white/[0.14]"
              >
                <Download className="h-3.5 w-3.5 text-[var(--fb-accent)]" />
                Export CSV
              </button>
            </div>

            {diagnostics && diagnostics.pendingQueueLength > 0 && (
              <div className="px-4 py-2.5">
                {!confirmClearQueue ? (
                  <button
                    type="button"
                    onClick={() => setConfirmClearQueue(true)}
                    className="fb-focus inline-flex items-center gap-1.5 text-[12px] font-medium text-red-500/90 hover:underline dark:text-red-400/90"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Discard stuck offline queue ({diagnostics.pendingQueueLength})
                  </button>
                ) : (
                  <div className="inline-flex items-center gap-2.5 rounded-full bg-[var(--fb-danger-soft)] px-3 py-1 text-[12px] text-[var(--fb-danger)]">
                    <span>Discard unsynced ops?</span>
                    <button
                      type="button"
                      onClick={() => void handleClearQueue()}
                      className="font-semibold underline"
                    >
                      Discard
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClearQueue(false)}
                      className="text-[var(--fb-text-secondary)] hover:underline"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </section>

        {/* Group 5: Keyboard Shortcuts Reference */}
        <section>
          <h3 className={SECTION_HEADER}>Keyboard Shortcuts</h3>
          <div className={`${INSET_CARD} divide-y divide-black/[0.05] dark:divide-white/[0.06]`}>
            {[
              { keys: 'Ctrl + K', desc: 'Open Spotlight quick search' },
              { keys: 'Ctrl + F', desc: 'Focus inline ledger filter search' },
              { keys: 'Ctrl + N', desc: 'Open New Customer Entry modal' },
              { keys: 'Ctrl + Enter', desc: 'Save all items in entry modal' },
              { keys: 'Ctrl + S', desc: 'Sync now with Google Sheets' },
              { keys: 'Ctrl + 1 / 2 / 3', desc: 'Switch between Ledger, Monthly, and Customers' },
              { keys: 'Esc', desc: 'Close popup or cancel inline edit' },
            ].map((s) => (
              <div
                key={s.keys}
                className="flex items-center justify-between gap-4 px-4 py-2 text-[12.5px]"
              >
                <span className="text-[var(--fb-text-secondary)]">{s.desc}</span>
                <kbd className="fb-kbd shrink-0 font-semibold text-[var(--fb-text)]">
                  {s.keys}
                </kbd>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Footer */}
      <div className="flex shrink-0 items-center justify-between gap-3 border-t border-black/[0.06] bg-black/[0.02] px-5 py-3 dark:border-white/[0.06] dark:bg-white/[0.02]">
        {auth.isAuthenticated ? (
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void handleSignOut()}
            className="fb-focus flex h-9 items-center gap-1.5 rounded-full bg-red-500/[0.1] px-4 text-[12.5px] font-medium text-red-600 transition-colors hover:bg-red-500/[0.16] active:scale-[0.98] disabled:opacity-50 dark:text-red-400 dark:hover:bg-red-500/[0.2]"
          >
            <LogOut className="h-3.5 w-3.5 stroke-[1.75]" />
            <span>Log out</span>
          </button>
        ) : (
          <span />
        )}
        <button
          type="button"
          onClick={onClose}
          className="fb-ios-cta fb-focus h-9 rounded-full px-5 text-[13px] font-semibold text-white ring-1 ring-inset ring-white/20"
        >
          Done
        </button>
      </div>
    </SheetFrame>
  );
}
