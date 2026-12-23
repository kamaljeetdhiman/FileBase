import { Check } from 'lucide-react';
import { ErrorBanner, GoogleAuthButton } from './FormFields';

interface SignUpViewProps {
  busy: boolean;
  serverError: string | null;
  allowDriveEdit: boolean;
  onToggleDriveEdit: (val: boolean) => void;
  onGoogleSignUp: () => void;
  onContinueOffline: () => void;
}

export function SignUpView({
  busy,
  serverError,
  allowDriveEdit,
  onToggleDriveEdit,
  onGoogleSignUp,
  onContinueOffline,
}: SignUpViewProps) {
  return (
    <div className="animate-fb-auth-switch space-y-5">
      <div className="space-y-1">
        <h2 className="text-[20px] font-semibold tracking-tight text-[var(--fb-text)]">
          Set up your ledger
        </h2>
        <p className="text-[13px] leading-relaxed text-[var(--fb-text-secondary)]">
          Sign up with Google to create your Business Ledger sheet
        </p>
      </div>

      <ErrorBanner message={serverError} />

      <button
        type="button"
        role="checkbox"
        aria-checked={allowDriveEdit}
        disabled={busy}
        onClick={() => onToggleDriveEdit(!allowDriveEdit)}
        className="flex w-full cursor-pointer items-start gap-3 rounded-2xl border border-[var(--fb-accent-border)] bg-[var(--fb-accent-soft)]/50 px-3.5 py-3 text-left text-[12.5px] leading-snug text-[var(--fb-text)] transition-colors hover:bg-[var(--fb-accent-soft)]/70 disabled:opacity-60"
      >
        <span
          aria-hidden="true"
          className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors ${
            allowDriveEdit
              ? 'border-[var(--fb-accent)] bg-[var(--fb-accent)] text-white'
              : 'border-black/20 bg-transparent dark:border-white/25'
          }`}
        >
          {allowDriveEdit && <Check className="h-3 w-3 stroke-[3]" />}
        </span>
        <span>
          <span className="font-medium">
            Allow FileBase to create &amp; edit my ledger in Google Drive
          </span>
          <span className="mt-0.5 block text-[11.5px] text-[var(--fb-text-secondary)]">
            {allowDriveEdit
              ? 'Creates a formatted Business Ledger sheet automatically'
              : 'You can link an existing Google Sheet after signing in'}
          </span>
        </span>
      </button>

      <GoogleAuthButton
        label="Sign up with Google"
        busyLabel="Connecting to Google…"
        busy={busy}
        onClick={onGoogleSignUp}
      />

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
