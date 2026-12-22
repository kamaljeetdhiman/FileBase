import { useEffect, useState } from 'react';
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

interface SettingsModalProps {
  appState: PublicAppState;
  onStateChange: (next: PublicAppState) => void;
  onLedgerRefresh: () => Promise<void>;
  onNotify: (kind: 'success' | 'error' | 'info', message: string) => void;
  onClose: () => void;
}

export function SettingsModal({
  appState,
  onStateChange,
  onLedgerRefresh,
  onNotify,
  onClose,
}: SettingsModalProps) {
  const { auth, settings } = appState;

  const [clientId, setClientId] = useState(auth.clientId || '');
  const [clientSecret, setClientSecret] = useState('');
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
      // Save typed credentials automatically before opening browser if user forgot to hit Save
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
      if (!window.filebase) return;
      const next = await window.filebase.signOutGoogle();
      onStateChange(next);
      onNotify('info', 'Signed out from Google account.');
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

  const handleUpdatePref = (patch: {
    currency?: CurrencyCode;
    theme?: ThemeMode;
    writeFormula?: boolean;
    sheetLayout?: 'clinic' | 'standard';
  }) =>
    runAction('pref', async () => {
      if (!window.filebase) return;
      const next = await window.filebase.updateSettings(patch);
      onStateChange(next);
    });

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
    'fb-input h-9 w-full rounded-md border border-[var(--fb-border-strong)] bg-[var(--fb-surface)] px-3 text-[13.5px] text-[var(--fb-text)] placeholder:text-[var(--fb-text-muted)]';

  return (
    <div
      className="animate-fb-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/32 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busyAction) onClose();
      }}
    >
      <div className="animate-fb-modal fb-glass-modal flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--fb-border)] px-5 py-3.5">
          <div>
            <h2 id="settings-modal-title" className="text-[16px] font-bold text-[var(--fb-text)]">
              Settings &amp; Google Sheet Setup
            </h2>
            <p className="text-[12px] text-[var(--fb-text-muted)]">
              Manage Google OAuth 2.0 connection, target spreadsheet, currency, and offline cache.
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
            className="fb-focus rounded-md p-1.5 text-[var(--fb-text-muted)] hover:bg-[var(--fb-surface-hover)] hover:text-[var(--fb-text)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
          {localError && (
            <div className="flex flex-col gap-2 rounded-md border border-[var(--fb-danger-border)] bg-[var(--fb-danger-soft)] px-3 py-2.5 text-[13px] text-[var(--fb-danger)]">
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
                    className="fb-focus inline-flex items-center gap-1 rounded border border-[var(--fb-danger-border)] bg-[var(--fb-surface)] px-2.5 py-1 text-[12px] font-semibold text-[var(--fb-danger)] hover:bg-[var(--fb-surface-hover)]"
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
                    className="fb-focus inline-flex items-center gap-1 rounded border border-[var(--fb-border-strong)] bg-[var(--fb-surface)] px-2.5 py-1 text-[12px] font-semibold text-[var(--fb-text)] hover:bg-[var(--fb-surface-hover)]"
                  >
                    Enable Sheets API <ExternalLink className="h-3 w-3" />
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Section 1: Google Account & OAuth 2.0 */}
          <section className="rounded-lg border border-[var(--fb-border)] bg-[var(--fb-surface-muted)] p-4">
            <div className="mb-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-[var(--fb-accent)]" />
                <h3 className="text-[13.5px] font-bold text-[var(--fb-text)]">
                  1. Google Account (OAuth 2.0 Desktop App)
                </h3>
              </div>
              {auth.encryptionAvailable && (
                <span className="flex items-center gap-1 rounded-full border border-[var(--fb-accent-border)] bg-[var(--fb-accent-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--fb-accent)]">
                  <ShieldCheck className="h-3 w-3" />
                  OS-Encrypted
                </span>
              )}
            </div>

            {!auth.encryptionAvailable && (
              <div className="mb-3 rounded-md border border-[var(--fb-warn-border)] bg-[var(--fb-warn-soft)] px-3 py-2 text-[12px] text-[var(--fb-warn)]">
                OS credential encryption (safeStorage) is unavailable on this machine. Tokens cannot be saved securely.
              </div>
            )}

            {!auth.isAuthenticated && (
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-[var(--fb-border)] bg-[var(--fb-surface)] px-3 py-2 text-[12px] text-[var(--fb-text-secondary)]">
                <span>
                  Getting <strong>Error 403</strong> on sign-in? Add your Gmail under{' '}
                  <strong>Audience → Test users</strong> in Google Cloud Console first.
                </span>
                <button
                  type="button"
                  onClick={() =>
                    void window.filebase?.openExternalUrl(
                      'https://console.cloud.google.com/auth/audience',
                    )
                  }
                  className="fb-focus inline-flex shrink-0 items-center gap-1 font-semibold text-[var(--fb-accent)] hover:underline"
                >
                  Test Users <ExternalLink className="h-3 w-3" />
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="oauth-client-id"
                  className="mb-1 block text-[11.5px] font-semibold text-[var(--fb-text-secondary)]"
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
                  className="mb-1 block text-[11.5px] font-semibold text-[var(--fb-text-secondary)]"
                >
                  Client Secret {auth.hasClientSecret && <span className="text-[var(--fb-accent)]">(saved)</span>}
                </label>
                <input
                  id="oauth-client-secret"
                  type="password"
                  value={clientSecret}
                  onChange={(e) => setClientSecret(e.target.value)}
                  placeholder={auth.hasClientSecret ? 'Leave blank to keep saved secret' : 'GOCSPX-...'}
                  className={`${inputClass} font-mono text-[12px]`}
                />
              </div>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={busyAction !== null || !clientId.trim()}
                  onClick={() => void handleSaveCreds()}
                  className="fb-focus h-8 rounded-md border border-[var(--fb-border-strong)] bg-[var(--fb-surface)] px-3 text-[12.5px] font-semibold text-[var(--fb-text)] hover:bg-[var(--fb-surface-hover)] disabled:opacity-50"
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
                  className="fb-focus flex items-center gap-1 text-[12px] font-medium text-[var(--fb-accent)] hover:underline"
                >
                  <span>Google Cloud Console</span>
                  <ExternalLink className="h-3 w-3" />
                </button>
              </div>

              {auth.isAuthenticated ? (
                <div className="flex items-center gap-2.5">
                  <span className="flex items-center gap-1.5 text-[12.5px] font-medium text-[var(--fb-accent)]">
                    <CheckCircle2 className="h-4 w-4" />
                    <span className="max-w-[180px] truncate">{auth.userEmail || 'Connected'}</span>
                  </span>
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => void handleSignOut()}
                    className="fb-focus flex h-8 items-center gap-1 rounded-md border border-[var(--fb-border-strong)] bg-[var(--fb-surface)] px-2.5 text-[12px] font-semibold text-[var(--fb-text-secondary)] hover:border-[var(--fb-danger-border)] hover:text-[var(--fb-danger)]"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Sign out
                  </button>
                </div>
              ) : busyAction === 'signIn' ? (
                <button
                  type="button"
                  onClick={() => void window.filebase?.cancelSignIn()}
                  className="fb-focus flex h-8 items-center gap-1.5 rounded-md border border-[var(--fb-warn-border)] bg-[var(--fb-warn-soft)] px-3 text-[12.5px] font-semibold text-[var(--fb-warn)]"
                >
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                  Waiting in browser… (Cancel)
                </button>
              ) : (
                <button
                  type="button"
                  disabled={busyAction !== null || (!clientId.trim() && !auth.hasClientId)}
                  onClick={() => void handleSignIn()}
                  className="fb-focus h-8 rounded-md bg-[var(--fb-accent)] px-3.5 text-[12.5px] font-semibold text-[var(--fb-text-inverse)] hover:bg-[var(--fb-accent-hover)] disabled:opacity-50"
                >
                  Sign in with Google
                </button>
              )}
            </div>
          </section>

          {/* Section 2: Google Sheet Setup */}
          <section className="rounded-lg border border-[var(--fb-border)] bg-[var(--fb-surface-muted)] p-4">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Link2 className="h-4 w-4 text-[var(--fb-accent)]" />
                <h3 className="text-[13.5px] font-bold text-[var(--fb-text)]">
                  2. Connected Google Sheet
                </h3>
              </div>
              {settings.sheetId && (
                <button
                  type="button"
                  onClick={() => void window.filebase?.openSheetInBrowser()}
                  className="fb-focus flex items-center gap-1 text-[12px] font-semibold text-[var(--fb-accent)] hover:underline"
                >
                  Open sheet <ExternalLink className="h-3 w-3" />
                </button>
              )}
            </div>

            {settings.sheetId && (
              <div className="mb-3 flex items-center justify-between gap-3 rounded-md border border-[var(--fb-accent-border)] bg-[var(--fb-accent-soft)] px-3 py-2">
                <div className="min-w-0">
                  <div className="truncate text-[13px] font-semibold text-[var(--fb-text)]">
                    {settings.sheetTitle || 'Connected Sheet'}{' '}
                    <span className="font-normal text-[var(--fb-text-secondary)]">
                      (tab: {settings.sheetTabName})
                    </span>
                  </div>
                  <div className="truncate font-mono text-[11px] text-[var(--fb-text-muted)]">
                    ID: {settings.sheetId}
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
                  className="fb-focus shrink-0 rounded border border-[var(--fb-border-strong)] bg-[var(--fb-surface)] px-2.5 py-1 text-[12px] font-semibold text-[var(--fb-text-secondary)] hover:text-[var(--fb-danger)]"
                >
                  Disconnect
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {/* Option A: Create New Ledger Sheet */}
              <div className="flex flex-col justify-between rounded-md border border-[var(--fb-border)] bg-[var(--fb-surface)] p-3">
                <div>
                  <div className="text-[12.5px] font-bold text-[var(--fb-text)]">
                    Create New Ledger Sheet
                  </div>
                  <p className="mt-0.5 text-[11.5px] text-[var(--fb-text-muted)]">
                    Creates a formatted sheet with columns A–I and frozen header row.
                  </p>
                  <input
                    type="text"
                    aria-label="New Google Sheet title"
                    value={newSheetName}
                    onChange={(e) => setNewSheetName(e.target.value)}
                    placeholder="Business Ledger"
                    className={`${inputClass} mt-2`}
                  />
                </div>
                <button
                  type="button"
                  disabled={!auth.isAuthenticated || busyAction !== null}
                  onClick={() => void handleCreateSheet()}
                  className="fb-focus mt-2.5 flex h-8 w-full items-center justify-center gap-1.5 rounded-md bg-[var(--fb-accent)] text-[12.5px] font-semibold text-[var(--fb-text-inverse)] hover:bg-[var(--fb-accent-hover)] disabled:opacity-45"
                >
                  <FilePlus2 className="h-3.5 w-3.5" />
                  <span>
                    {busyAction === 'createSheet' ? 'Creating...' : 'Create New Ledger Sheet'}
                  </span>
                </button>
              </div>

              {/* Option B: Paste Existing Sheet URL / ID */}
              <div className="flex flex-col justify-between rounded-md border border-[var(--fb-border)] bg-[var(--fb-surface)] p-3">
                <div>
                  <div className="text-[12.5px] font-bold text-[var(--fb-text)]">
                    Connect Existing Sheet
                  </div>
                  <p className="mt-0.5 text-[11.5px] text-[var(--fb-text-muted)]">
                    Paste a Google Sheet URL or ID to load and sync with it directly.
                  </p>
                  <input
                    type="text"
                    aria-label="Existing Google Sheet URL or ID"
                    value={existingSheetInput}
                    onChange={(e) => setExistingSheetInput(e.target.value)}
                    placeholder="https://docs.google.com/spreadsheets/d/..."
                    className={`${inputClass} mt-2`}
                  />
                </div>
                <button
                  type="button"
                  disabled={!auth.isAuthenticated || !existingSheetInput.trim() || busyAction !== null}
                  onClick={() => void handleConnectSheet()}
                  className="fb-focus mt-2.5 flex h-8 w-full items-center justify-center gap-1.5 rounded-md border border-[var(--fb-accent-border)] bg-[var(--fb-accent-soft)] text-[12.5px] font-semibold text-[var(--fb-accent)] hover:bg-[var(--fb-surface-active)] disabled:opacity-45"
                >
                  <Link2 className="h-3.5 w-3.5" />
                  <span>
                    {busyAction === 'connectSheet' ? 'Connecting...' : 'Connect Sheet'}
                  </span>
                </button>
              </div>
            </div>
          </section>

          {/* Section 3: Preferences */}
          <section className="rounded-lg border border-[var(--fb-border)] bg-[var(--fb-surface-muted)] p-4">
            <h3 className="mb-3 text-[13.5px] font-bold text-[var(--fb-text)]">
              3. Display &amp; Sheet Formatting Preferences
            </h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {/* Currency */}
              <div>
                <span className="mb-1.5 block text-[11.5px] font-semibold text-[var(--fb-text-secondary)]">
                  Currency Format
                </span>
                <div className="flex rounded-md border border-[var(--fb-border-strong)] bg-[var(--fb-surface)] p-0.5">
                  {(['INR', 'USD'] as CurrencyCode[]).map((code) => (
                    <button
                      key={code}
                      type="button"
                      onClick={() => void handleUpdatePref({ currency: code })}
                      className={`fb-focus flex-1 rounded py-1 text-[12.5px] font-semibold transition-colors ${
                        settings.currency === code
                          ? 'bg-[var(--fb-accent)] text-[var(--fb-text-inverse)]'
                          : 'text-[var(--fb-text-secondary)] hover:text-[var(--fb-text)]'
                      }`}
                    >
                      {code === 'INR' ? '₹ INR' : '$ USD'}
                    </button>
                  ))}
                </div>
              </div>

              {/* Theme */}
              <div>
                <span className="mb-1.5 block text-[11.5px] font-semibold text-[var(--fb-text-secondary)]">
                  Appearance
                </span>
                <div className="flex rounded-md border border-[var(--fb-border-strong)] bg-[var(--fb-surface)] p-0.5">
                  {(['light', 'dark'] as ThemeMode[]).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => void handleUpdatePref({ theme: mode })}
                      className={`fb-focus flex-1 rounded py-1 text-[12.5px] font-semibold capitalize transition-colors ${
                        settings.theme === mode
                          ? 'bg-[var(--fb-accent)] text-[var(--fb-text-inverse)]'
                          : 'text-[var(--fb-text-secondary)] hover:text-[var(--fb-text)]'
                      }`}
                    >
                      {mode}
                    </button>
                  ))}
                </div>
              </div>

              {/* Total Formula Toggle */}
              <div>
                <span className="mb-1.5 block text-[11.5px] font-semibold text-[var(--fb-text-secondary)]">
                  Sheet Total Column (G)
                </span>
                <div className="flex rounded-md border border-[var(--fb-border-strong)] bg-[var(--fb-surface)] p-0.5">
                  <button
                    type="button"
                    onClick={() => void handleUpdatePref({ writeFormula: true })}
                    className={`fb-focus flex-1 rounded py-1 text-[12px] font-semibold transition-colors ${
                      settings.writeFormula
                        ? 'bg-[var(--fb-accent)] text-[var(--fb-text-inverse)]'
                        : 'text-[var(--fb-text-secondary)] hover:text-[var(--fb-text)]'
                    }`}
                  >
                    =E×F Formula
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleUpdatePref({ writeFormula: false })}
                    className={`fb-focus flex-1 rounded py-1 text-[12px] font-semibold transition-colors ${
                      !settings.writeFormula
                        ? 'bg-[var(--fb-accent)] text-[var(--fb-text-inverse)]'
                        : 'text-[var(--fb-text-secondary)] hover:text-[var(--fb-text)]'
                    }`}
                  >
                    Numeric
                  </button>
                </div>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--fb-border-subtle)] pt-3">
              <div>
                <div className="text-[12px] font-semibold text-[var(--fb-text)]">
                  Google Sheet Monthly Tab Format
                </div>
                <div className="text-[11px] text-[var(--fb-text-muted)]">
                  <strong>Clinic Register</strong> mirrors your original Excel (Date + Patient header → numbered items, Visit Total, Notes).
                </div>
              </div>
              <div className="flex shrink-0 rounded-md border border-[var(--fb-border-strong)] bg-[var(--fb-surface)] p-0.5">
                <button
                  type="button"
                  onClick={() => void handleUpdatePref({ sheetLayout: 'clinic' })}
                  className={`fb-focus rounded px-2.5 py-1 text-[12px] font-semibold transition-colors ${
                    (settings.sheetLayout || 'clinic') === 'clinic'
                      ? 'bg-[var(--fb-accent)] text-[var(--fb-text-inverse)]'
                      : 'text-[var(--fb-text-secondary)] hover:text-[var(--fb-text)]'
                  }`}
                >
                  Clinic Register
                </button>
                <button
                  type="button"
                  onClick={() => void handleUpdatePref({ sheetLayout: 'standard' })}
                  className={`fb-focus rounded px-2.5 py-1 text-[12px] font-semibold transition-colors ${
                    settings.sheetLayout === 'standard'
                      ? 'bg-[var(--fb-accent)] text-[var(--fb-text-inverse)]'
                      : 'text-[var(--fb-text-secondary)] hover:text-[var(--fb-text)]'
                  }`}
                >
                  Flat Table
                </button>
              </div>
            </div>
          </section>

          {/* Section 4: Offline Cache & Backups */}
          <section className="rounded-lg border border-[var(--fb-border)] bg-[var(--fb-surface-muted)] p-4">
            <div className="mb-2 flex items-center justify-between gap-2">
              <h3 className="text-[13.5px] font-bold text-[var(--fb-text)]">
                4. Local Cache &amp; Backup
              </h3>
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => void handleExportCsv()}
                className="fb-focus flex h-8 items-center gap-1.5 rounded-md border border-[var(--fb-border-strong)] bg-[var(--fb-surface)] px-3 text-[12px] font-semibold text-[var(--fb-text)] hover:bg-[var(--fb-surface-hover)]"
              >
                <Download className="h-3.5 w-3.5 text-[var(--fb-accent)]" />
                Export CSV Backup
              </button>
            </div>

            {diagnostics && (
              <div className="space-y-2 text-[12px] text-[var(--fb-text-secondary)]">
                <div className="flex flex-wrap gap-x-5 gap-y-1">
                  <span>
                    Cached rows:{' '}
                    <strong className="tabular-nums text-[var(--fb-text)]">
                      {diagnostics.recordCount}
                    </strong>
                  </span>
                  <span>
                    Queued offline actions:{' '}
                    <strong className="tabular-nums text-[var(--fb-text)]">
                      {diagnostics.pendingActionCount}
                    </strong>
                  </span>
                </div>
                <div className="truncate font-mono text-[11px] text-[var(--fb-text-muted)]" title={diagnostics.cachePath}>
                  {diagnostics.cachePath}
                </div>
                {diagnostics.pendingQueueLength > 0 && (
                  <div className="pt-1">
                    {!confirmClearQueue ? (
                      <button
                        type="button"
                        onClick={() => setConfirmClearQueue(true)}
                        className="fb-focus inline-flex items-center gap-1 text-[11.5px] font-semibold text-[var(--fb-danger)] hover:underline"
                      >
                        <Trash2 className="h-3 w-3" />
                        Discard stuck offline queue ({diagnostics.pendingQueueLength})
                      </button>
                    ) : (
                      <div className="inline-flex items-center gap-2 rounded border border-[var(--fb-danger-border)] bg-[var(--fb-danger-soft)] px-2.5 py-1 text-[11.5px] text-[var(--fb-danger)]">
                        <span>Discard unsynced ops?</span>
                        <button
                          type="button"
                          onClick={() => void handleClearQueue()}
                          className="font-bold underline"
                        >
                          Yes, discard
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
            )}
          </section>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end border-t border-[var(--fb-border)] bg-[var(--fb-surface-muted)] px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="fb-focus h-9 rounded-md bg-[var(--fb-accent)] px-4 text-[13px] font-semibold text-[var(--fb-text-inverse)] hover:bg-[var(--fb-accent-hover)]"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
