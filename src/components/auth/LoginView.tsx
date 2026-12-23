import { ShieldCheck } from 'lucide-react';
import { ErrorBanner, GoogleAuthButton } from './FormFields';

interface LoginViewProps {
  busy: boolean;
  serverError: string | null;
  onGoogleLogin: () => void;
  onContinueOffline: () => void;
}

export function LoginView({
  busy,
  serverError,
  onGoogleLogin,
  onContinueOffline,
}: LoginViewProps) {
  return (
    <div className="animate-fb-auth-switch space-y-5">
      <div className="space-y-1">
        <h2 className="text-[20px] font-semibold tracking-tight text-[var(--fb-text)]">
          Sign in to FileBase
        </h2>
        <p className="text-[13px] leading-relaxed text-[var(--fb-text-secondary)]">
          Connect your Google account to open your synced ledger
        </p>
      </div>

      <ErrorBanner message={serverError} />

      <GoogleAuthButton
        label="Continue with Google"
        busyLabel="Opening Google Sign-In…"
        busy={busy}
        onClick={onGoogleLogin}
      />

      <div className="flex items-start gap-2.5 rounded-xl border border-[var(--fb-border)] bg-[var(--fb-surface-muted)]/60 px-3 py-2.5 text-[12px] leading-snug text-[var(--fb-text-secondary)]">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 stroke-[1.5] text-[var(--fb-accent)]" />
        <span>
          FileBase only accesses the spreadsheet you create or link in Google Drive
        </span>
      </div>

      <div className="border-t border-[var(--fb-border-subtle)] pt-4 text-center">
        <button
          type="button"
          onClick={onContinueOffline}
          className="fb-focus text-[12px] font-medium text-[var(--fb-text-muted)] transition-colors hover:text-[var(--fb-text)] hover:underline"
        >
          Continue offline (local only)
        </button>
      </div>
    </div>
  );
}
