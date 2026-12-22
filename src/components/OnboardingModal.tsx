import { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  FilePlus2,
  Link2,
  RefreshCw,
} from 'lucide-react';
import type { PublicAppState } from '../types';
import { BrandMark } from './BrandMark';

interface OnboardingModalProps {
  appState: PublicAppState;
  onStateChange: (next: PublicAppState) => void;
  onLedgerRefresh: () => Promise<void>;
  onSkip: () => void;
  onNotify: (kind: 'success' | 'error' | 'info', message: string) => void;
}

export function OnboardingModal({
  appState,
  onStateChange,
  onLedgerRefresh,
  onSkip,
  onNotify,
}: OnboardingModalProps) {
  const { auth } = appState;
  const [clientId, setClientId] = useState(auth.clientId || '');
  const [clientSecret, setClientSecret] = useState('');
  const [sheetUrl, setSheetUrl] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const hasSavedCreds = auth.hasClientId && auth.hasClientSecret;

  const run = async (label: string, fn: () => Promise<void>) => {
    setError(null);
    setBusy(label);
    try {
      await fn();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Setup step failed.');
    } finally {
      setBusy(null);
    }
  };

  const handleSaveAndSignIn = () =>
    run('signIn', async () => {
      if (!window.filebase) return;
      if (clientId.trim() && (clientSecret.trim() || !hasSavedCreds)) {
        const saved = await window.filebase.saveOAuthCredentials({
          clientId,
          clientSecret,
        });
        onStateChange(saved);
        setClientSecret('');
      }
      const signedIn = await window.filebase.signInWithGoogle();
      onStateChange(signedIn);
      onNotify('success', 'Google account connected! Now create or link your sheet.');
    });

  const handleCreateNew = () =>
    run('create', async () => {
      if (!window.filebase) return;
      const res = await window.filebase.createNewSheet('Business Ledger');
      onStateChange({ settings: res.settings, auth: res.auth });
      await onLedgerRefresh();
      onNotify('success', 'Created "Business Ledger" in your Google Drive.');
    });

  const handleConnectExisting = () =>
    run('connect', async () => {
      if (!window.filebase) return;
      const res = await window.filebase.connectExistingSheet(sheetUrl);
      onStateChange({ settings: res.settings, auth: res.auth });
      await onLedgerRefresh();
      onNotify('success', `Connected to "${res.settings.sheetTitle}".`);
    });

  const inputClass =
    'fb-input h-9 w-full rounded-md border border-[var(--fb-border-strong)] bg-[var(--fb-surface)] px-3 text-[13px] text-[var(--fb-text)] placeholder:text-[var(--fb-text-muted)]';

  return (
    <div
      className="animate-fb-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/34 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-title"
    >
      <div className="animate-fb-modal fb-glass-modal w-full max-w-xl overflow-hidden rounded-2xl">
        {/* Banner */}
        <div className="border-b border-[var(--fb-border)] bg-[var(--fb-quickadd-bg)] px-6 py-5">
          <div className="flex items-center gap-3">
            <BrandMark size={36} />
            <div>
              <h2 id="onboarding-title" className="text-[19px] font-bold tracking-tight text-[var(--fb-text)]">
                Welcome to FileBase
              </h2>
              <p className="text-[13px] text-[var(--fb-text-secondary)]">
                Excel-speed desktop ledger synced directly to your Google Sheet. Zero SQL setup.
              </p>
            </div>
          </div>
        </div>

        <div className="space-y-4 px-6 py-5">
          {error && (
            <div className="flex flex-col gap-2 rounded-md border border-[var(--fb-danger-border)] bg-[var(--fb-danger-soft)] px-3 py-2.5 text-[12.5px] text-[var(--fb-danger)]">
              <div className="flex items-start gap-2">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
              {/403|access_denied|org_internal/i.test(error) && (
                <div className="flex flex-wrap items-center gap-2 pl-6">
                  <button
                    type="button"
                    onClick={() =>
                      void window.filebase?.openExternalUrl(
                        'https://console.cloud.google.com/auth/audience',
                      )
                    }
                    className="fb-focus inline-flex items-center gap-1 rounded border border-[var(--fb-danger-border)] bg-[var(--fb-surface)] px-2.5 py-1 text-[11.5px] font-semibold text-[var(--fb-danger)] hover:bg-[var(--fb-surface-hover)]"
                  >
                    Open Audience / Test Users <ExternalLink className="h-3 w-3" />
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Step 1 */}
          <div
            className={`rounded-lg border p-4 ${
              auth.isAuthenticated
                ? 'border-[var(--fb-accent-border)] bg-[var(--fb-accent-soft)]'
                : 'border-[var(--fb-border)] bg-[var(--fb-surface-muted)]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13.5px] font-bold text-[var(--fb-text)]">
                Step 1 — Sign in with Google
              </span>
              {auth.isAuthenticated ? (
                <span className="flex items-center gap-1 text-[12px] font-semibold text-[var(--fb-accent)]">
                  <CheckCircle2 className="h-4 w-4" />
                  {auth.userEmail || 'Connected'}
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    void window.filebase?.openExternalUrl(
                      'https://console.cloud.google.com/apis/credentials',
                    )
                  }
                  className="fb-focus flex items-center gap-1 text-[11.5px] font-medium text-[var(--fb-accent)] hover:underline"
                >
                  Get Desktop OAuth ID <ExternalLink className="h-3 w-3" />
                </button>
              )}
            </div>

            {!auth.isAuthenticated && (
              <div className="mt-3 space-y-2.5">
                <input
                  type="text"
                  aria-label="Google OAuth Client ID"
                  value={clientId}
                  onChange={(e) => setClientId(e.target.value)}
                  placeholder="Google OAuth Client ID (Desktop App)"
                  className={`${inputClass} font-mono text-[12px]`}
                />
                <input
                  type="password"
                  aria-label="Google OAuth Client Secret"
                  value={clientSecret}
                  onChange={(e) => setClientSecret(e.target.value)}
                  placeholder={hasSavedCreds ? 'Client Secret saved (leave blank to reuse)' : 'Google OAuth Client Secret'}
                  className={`${inputClass} font-mono text-[12px]`}
                />
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11.5px] text-[var(--fb-text-muted)]">
                    Error 403? Add your Gmail to{' '}
                    <button
                      type="button"
                      onClick={() =>
                        void window.filebase?.openExternalUrl(
                          'https://console.cloud.google.com/auth/audience',
                        )
                      }
                      className="font-semibold text-[var(--fb-accent)] hover:underline"
                    >
                      Test users
                    </button>{' '}
                    in Google Cloud first.
                  </span>
                  {busy === 'signIn' ? (
                    <button
                      type="button"
                      onClick={() => void window.filebase?.cancelSignIn()}
                      className="fb-focus flex h-8 items-center gap-1.5 rounded-md border border-[var(--fb-warn-border)] bg-[var(--fb-warn-soft)] px-3 text-[12.5px] font-semibold text-[var(--fb-warn)]"
                    >
                      <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                      Cancel
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busy !== null || (!clientId.trim() && !hasSavedCreds)}
                      onClick={() => void handleSaveAndSignIn()}
                      className="fb-focus h-8 rounded-md bg-[var(--fb-accent)] px-3.5 text-[12.5px] font-semibold text-[var(--fb-text-inverse)] hover:bg-[var(--fb-accent-hover)] disabled:opacity-50"
                    >
                      Sign in with Google
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Step 2 */}
          <div
            className={`rounded-lg border p-4 transition-opacity ${
              auth.isAuthenticated
                ? 'border-[var(--fb-border)] bg-[var(--fb-surface-muted)] opacity-100'
                : 'border-[var(--fb-border-subtle)] bg-[var(--fb-surface-muted)] opacity-55'
            }`}
          >
            <div className="mb-3 text-[13.5px] font-bold text-[var(--fb-text)]">
              Step 2 — Choose Your Ledger Sheet
            </div>

            <button
              type="button"
              disabled={!auth.isAuthenticated || busy !== null}
              onClick={() => void handleCreateNew()}
              className="fb-focus flex h-10 w-full items-center justify-center gap-2 rounded-md bg-[var(--fb-accent)] text-[13.5px] font-semibold text-[var(--fb-text-inverse)] hover:bg-[var(--fb-accent-hover)] disabled:opacity-50"
            >
              <FilePlus2 className="h-4 w-4" />
              <span>
                {busy === 'create' ? 'Creating Business Ledger...' : 'Create New Ledger Sheet'}
              </span>
            </button>

            <div className="my-3 flex items-center gap-2 text-[11px] font-semibold uppercase text-[var(--fb-text-muted)]">
              <span className="h-px flex-1 bg-[var(--fb-border)]" />
              OR
              <span className="h-px flex-1 bg-[var(--fb-border)]" />
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                disabled={!auth.isAuthenticated}
                value={sheetUrl}
                onChange={(e) => setSheetUrl(e.target.value)}
                placeholder="Paste existing Google Sheet URL or ID"
                className={inputClass}
              />
              <button
                type="button"
                disabled={!auth.isAuthenticated || !sheetUrl.trim() || busy !== null}
                onClick={() => void handleConnectExisting()}
                className="fb-focus flex h-9 shrink-0 items-center gap-1.5 rounded-md border border-[var(--fb-accent-border)] bg-[var(--fb-accent-soft)] px-3.5 text-[12.5px] font-semibold text-[var(--fb-accent)] hover:bg-[var(--fb-surface-active)] disabled:opacity-45"
              >
                <Link2 className="h-3.5 w-3.5" />
                <span>{busy === 'connect' ? 'Linking...' : 'Connect'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-[var(--fb-border)] bg-[var(--fb-surface-muted)] px-6 py-3">
          <span className="text-[12px] text-[var(--fb-text-muted)]">
            You can change or connect this later in Settings.
          </span>
          <button
            type="button"
            onClick={onSkip}
            className="fb-focus rounded-md px-3 py-1.5 text-[12.5px] font-semibold text-[var(--fb-text-secondary)] hover:bg-[var(--fb-surface-hover)] hover:text-[var(--fb-text)]"
          >
            Start offline for now
          </button>
        </div>
      </div>
    </div>
  );
}
