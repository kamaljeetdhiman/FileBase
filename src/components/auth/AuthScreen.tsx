import { useEffect, useState } from 'react';
import { CheckCircle2, FilePlus2, Link2, Loader2 } from 'lucide-react';
import type { PublicAppState } from '../../types';
import { AuthLayout } from './AuthLayout';
import { ErrorBanner } from './FormFields';
import { LoginView } from './LoginView';
import { SignUpView } from './SignUpView';

export type AuthRoute = '/login' | '/signup';

interface AuthScreenProps {
  route: AuthRoute;
  onNavigate: (route: AuthRoute) => void;
  appState: PublicAppState;
  onGoHome?: () => void;
  onStateChange: (next: PublicAppState) => void;
  onLedgerRefresh: () => Promise<void>;
  onComplete: () => void;
  onContinueOffline: () => void;
  onNotify: (kind: 'success' | 'error' | 'info', message: string) => void;
}

export function AuthScreen({
  route,
  onNavigate,
  appState,
  onGoHome,
  onStateChange,
  onLedgerRefresh,
  onComplete,
  onContinueOffline,
  onNotify,
}: AuthScreenProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [allowDriveEdit, setAllowDriveEdit] = useState(true);
  const [sheetUrl, setSheetUrl] = useState('');
  const [sheetBusy, setSheetBusy] = useState<'create' | 'connect' | null>(null);

  // Reset stuck loading/error state if user navigates back from Google OAuth (bfcache)
  // without choosing an account.
  useEffect(() => {
    const resetStuckAuth = () => {
      setBusy(false);
      setError(null);
      try {
        window.sessionStorage.removeItem('filebase_web_oauth_pending');
      } catch {
        // Ignore storage errors
      }
      // If a valid authenticated session already exists (e.g., bfcache restored a
      // stale pre-login snapshot), leave the auth screen immediately via replace.
      if (appState.auth.isAuthenticated && appState.settings.sheetId) {
        onComplete();
      }
    };
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) {
        resetStuckAuth();
        if (window.filebase) {
          void window.filebase.bootstrap().then((data) => {
            onStateChange({ settings: data.settings, auth: data.auth });
            if (data.auth.isAuthenticated && data.settings.sheetId) {
              onComplete();
            }
          });
        }
      }
    };
    const onPopState = () => {
      resetStuckAuth();
    };
    window.addEventListener('pageshow', onPageShow);
    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('pageshow', onPageShow);
      window.removeEventListener('popstate', onPopState);
    };
  }, [appState.auth.isAuthenticated, appState.settings.sheetId, onComplete, onStateChange]);

  const needsSheetChoice = appState.auth.isAuthenticated && !appState.settings.sheetId;

  const clearAndGo = (next: AuthRoute) => {
    setBusy(false);
    setError(null);
    onNavigate(next);
  };

  const handleGoogleAuth = async (mode: 'signup' | 'signin') => {
    if (!window.filebase) {
      setError('Desktop bridge unavailable. Launch FileBase as the desktop app.');
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const result = await window.filebase.signInWithGoogle({
        mode,
        allowDriveEdit: mode === 'signup' ? allowDriveEdit : true,
        autoCreateSheet: mode === 'signup' && allowDriveEdit,
      });
      onStateChange({ settings: result.settings, auth: result.auth });
      await onLedgerRefresh();
      if (result.autoCreatedSheet) {
        onNotify(
          'success',
          `Welcome! Created "${result.settings.sheetTitle || 'Business Ledger'}" in your Google Drive.`,
        );
        onComplete();
      } else if (result.settings.sheetId) {
        onNotify(
          'success',
          `Welcome back${result.auth.userEmail ? `, ${result.auth.userEmail}` : ''}!`,
        );
        onComplete();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateNewSheet = async () => {
    if (!window.filebase) return;
    setError(null);
    setSheetBusy('create');
    try {
      const res = await window.filebase.createNewSheet('Business Ledger');
      onStateChange({ settings: res.settings, auth: res.auth });
      await onLedgerRefresh();
      onNotify('success', 'Created "Business Ledger" in your Google Drive.');
      onComplete();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create sheet.');
    } finally {
      setSheetBusy(null);
    }
  };

  const handleConnectSheet = async () => {
    if (!window.filebase || !sheetUrl.trim()) return;
    setError(null);
    setSheetBusy('connect');
    try {
      const res = await window.filebase.connectExistingSheet(sheetUrl);
      onStateChange({ settings: res.settings, auth: res.auth });
      await onLedgerRefresh();
      onNotify('success', `Connected to "${res.settings.sheetTitle}".`);
      onComplete();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not connect Google Sheet.');
    } finally {
      setSheetBusy(null);
    }
  };

  return (
    <AuthLayout onGoHome={onGoHome}>
      {needsSheetChoice ? (
        <div className="animate-fb-in space-y-4">
          <div className="flex items-center gap-2 rounded-xl border border-[var(--fb-accent-border)] bg-[var(--fb-accent-soft)] px-3 py-2 text-[12.5px] font-medium text-[var(--fb-accent)]">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span className="truncate">
              Signed in as {appState.auth.userEmail || 'Google User'}
            </span>
          </div>

          <div>
            <h2 className="text-[20px] font-bold tracking-tight text-[var(--fb-text)]">
              Connect your Google Sheet
            </h2>
            <p className="mt-1 text-[13px] text-[var(--fb-text-secondary)]">
              Create a new ledger sheet automatically or link an existing one.
            </p>
          </div>

          <ErrorBanner message={error} />

          <button
            type="button"
            disabled={sheetBusy !== null}
            onClick={() => void handleCreateNewSheet()}
            className="fb-btn-primary fb-focus flex h-11 w-full items-center justify-center gap-2 rounded-xl text-[13.5px] font-semibold text-[var(--fb-text-inverse)] disabled:opacity-60"
          >
            {sheetBusy === 'create' ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <FilePlus2 className="h-4 w-4" />
            )}
            <span>
              {sheetBusy === 'create' ? 'Creating Business Ledger…' : 'Create New Ledger Sheet'}
            </span>
          </button>

          <div className="flex items-center gap-3 text-[11px] font-semibold uppercase tracking-wider text-[var(--fb-text-muted)]">
            <span className="h-px flex-1 bg-[var(--fb-border)]" />
            <span>or</span>
            <span className="h-px flex-1 bg-[var(--fb-border)]" />
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              value={sheetUrl}
              onChange={(e) => setSheetUrl(e.target.value)}
              placeholder="Paste Google Sheet URL or ID"
              className="fb-input h-10 flex-1 rounded-xl border border-[var(--fb-border-strong)] bg-[var(--fb-surface)] px-3 text-[13px] text-[var(--fb-text)] placeholder:text-[var(--fb-text-muted)]"
            />
            <button
              type="button"
              disabled={!sheetUrl.trim() || sheetBusy !== null}
              onClick={() => void handleConnectSheet()}
              className="fb-btn fb-focus flex h-10 shrink-0 items-center gap-1.5 rounded-xl border border-[var(--fb-accent-border)] bg-[var(--fb-accent-soft)] px-4 text-[13px] font-semibold text-[var(--fb-accent)] hover:bg-[var(--fb-surface-active)] disabled:opacity-45"
            >
              {sheetBusy === 'connect' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Link2 className="h-3.5 w-3.5" />
              )}
              <span>Link</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onContinueOffline}
            className="fb-focus block w-full pt-1 text-center text-[12px] font-semibold text-[var(--fb-text-muted)] hover:text-[var(--fb-text)] hover:underline"
          >
            Skip for now
          </button>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Segmented Sign in / Sign up switcher with smooth sliding pill */}
          <div
            role="tablist"
            aria-label="Authentication mode"
            className="relative grid grid-cols-2 rounded-xl border border-[var(--fb-border)] bg-[var(--fb-surface-muted)]/80 p-1"
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute bottom-1 top-1 w-[calc(50%-4px)] rounded-lg bg-[var(--fb-surface)] shadow-[var(--fb-shadow-sm)] transition-transform duration-200 ease-out"
              style={{
                transform: route === '/signup' ? 'translateX(calc(100% + 0px))' : 'translateX(0)',
                left: '4px',
              }}
            />
            <button
              type="button"
              role="tab"
              aria-selected={route === '/login'}
              onClick={() => clearAndGo('/login')}
              className={`fb-focus relative z-10 h-8 rounded-lg text-[12.5px] font-medium transition-colors ${
                route === '/login'
                  ? 'text-[var(--fb-text)]'
                  : 'text-[var(--fb-text-muted)] hover:text-[var(--fb-text)]'
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={route === '/signup'}
              onClick={() => clearAndGo('/signup')}
              className={`fb-focus relative z-10 h-8 rounded-lg text-[12.5px] font-medium transition-colors ${
                route === '/signup'
                  ? 'text-[var(--fb-text)]'
                  : 'text-[var(--fb-text-muted)] hover:text-[var(--fb-text)]'
              }`}
            >
              Sign up
            </button>
          </div>

          {route === '/signup' ? (
            <SignUpView
              busy={busy}
              serverError={error}
              allowDriveEdit={allowDriveEdit}
              onToggleDriveEdit={setAllowDriveEdit}
              onGoogleSignUp={() => void handleGoogleAuth('signup')}
              onContinueOffline={onContinueOffline}
            />
          ) : (
            <LoginView
              busy={busy}
              serverError={error}
              onGoogleLogin={() => void handleGoogleAuth('signin')}
              onContinueOffline={onContinueOffline}
            />
          )}
        </div>
      )}
    </AuthLayout>
  );
}
