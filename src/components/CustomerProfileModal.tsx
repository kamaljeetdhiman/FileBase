import { useState } from 'react';
import { ArrowUpDown, MapPin, UserCheck, Wallet, X, Check } from 'lucide-react';
import type { CurrencyCode, CustomerProfile } from '../types';
import { formatCurrency, getCurrencySymbol, roundMoney } from '../utils/format';

interface CustomerProfileModalProps {
  customerName: string;
  initialProfile?: CustomerProfile | null;
  currency: CurrencyCode;
  onSave: (payload: {
    name: string;
    address: string;
    referencePerson: string;
    pendingAmount: number;
    extraAmount: number;
    learnTerms?: Array<{ term: string; targetKind: 'address' | 'reference' }>;
  }) => Promise<void>;
  onClose: () => void;
}

export function CustomerProfileModal({
  customerName,
  initialProfile,
  currency,
  onSave,
  onClose,
}: CustomerProfileModalProps) {
  const [address, setAddress] = useState(initialProfile?.address || '');
  const [referencePerson, setReferencePerson] = useState(initialProfile?.referencePerson || '');
  const [wasSwapped, setWasSwapped] = useState(false);
  const [applyToAll, setApplyToAll] = useState(true);
  const [pendingInput, setPendingInput] = useState(
    initialProfile?.pendingAmount ? String(initialProfile.pendingAmount) : '',
  );
  const [extraInput, setExtraInput] = useState(
    initialProfile?.extraAmount ? String(initialProfile.extraAmount) : '',
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sym = getCurrencySymbol(currency);
  const pendingNum = pendingInput.trim() === '' ? 0 : Number(pendingInput);
  const extraNum = extraInput.trim() === '' ? 0 : Number(extraInput);
  const safePending = Number.isFinite(pendingNum) && pendingNum > 0 ? roundMoney(pendingNum) : 0;
  const safeExtra = Number.isFinite(extraNum) && extraNum > 0 ? roundMoney(extraNum) : 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    if (!Number.isFinite(pendingNum) || pendingNum < 0) {
      setError('Pending amount cannot be negative.');
      return;
    }
    if (!Number.isFinite(extraNum) || extraNum < 0) {
      setError('Extra amount cannot be negative.');
      return;
    }
    setError(null);
    setSaving(true);
    try {
      const learnTerms: Array<{ term: string; targetKind: 'address' | 'reference' }> = [];
      if (wasSwapped && applyToAll) {
        if (address.trim()) {
          learnTerms.push({ term: address.trim(), targetKind: 'address' });
        }
        if (referencePerson.trim()) {
          learnTerms.push({ term: referencePerson.trim(), targetKind: 'reference' });
        }
      }
      await onSave({
        name: customerName,
        address: address.trim(),
        referencePerson: referencePerson.trim(),
        pendingAmount: safePending,
        extraAmount: safeExtra,
        learnTerms: learnTerms.length > 0 ? learnTerms : undefined,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save customer details.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="customer-profile-title"
      className="animate-fb-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/32 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="animate-fb-modal fb-glass-modal w-full max-w-md overflow-hidden rounded-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[var(--fb-border)] bg-[var(--fb-header-band)] px-5 py-4">
          <div className="min-w-0">
            <h2
              id="customer-profile-title"
              className="truncate text-[16px] font-bold text-[var(--fb-text)]"
            >
              {customerName}
            </h2>
            <p className="mt-0.5 text-[12.5px] text-[var(--fb-text-secondary)]">
              Optional address tag &amp; pending / extra balance
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close customer details"
            className="fb-focus rounded-md p-1 text-[var(--fb-text-muted)] hover:bg-[var(--fb-surface-hover)] hover:text-[var(--fb-text)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 p-5">
          {/* Address Tag */}
          <div>
            <label
              htmlFor="cp-address"
              className="mb-1.5 flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-wide text-[var(--fb-text-secondary)]"
            >
              <MapPin className="h-3.5 w-3.5 text-[var(--fb-accent)]" />
              <span>Address Tag (Optional)</span>
            </label>
            <input
              id="cp-address"
              type="text"
              autoFocus
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="e.g. Model Town, Sector 14, Near Main Market"
              className="fb-input h-10 w-full rounded-md border border-[var(--fb-border-strong)] bg-[var(--fb-surface)] px-3 text-[14px] text-[var(--fb-text)] placeholder:text-[var(--fb-text-muted)]"
            />
          </div>

          {/* Reference Person */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label
                htmlFor="cp-reference"
                className="flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-wide text-[var(--fb-text-secondary)]"
              >
                <UserCheck className="h-3.5 w-3.5 text-[var(--fb-accent)]" />
                <span>Reference Person (Optional)</span>
              </label>
              <button
                type="button"
                title="Swap Address and Reference Person"
                onClick={() => {
                  const prevAddr = address;
                  setAddress(referencePerson);
                  setReferencePerson(prevAddr);
                  setWasSwapped(true);
                  setApplyToAll(true);
                }}
                className="fb-focus inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-semibold text-[var(--fb-accent)] hover:bg-[var(--fb-accent-soft)]"
              >
                <ArrowUpDown className="h-3 w-3" />
                <span>Swap</span>
              </button>
            </div>
            <input
              id="cp-reference"
              type="text"
              value={referencePerson}
              onChange={(e) => setReferencePerson(e.target.value)}
              placeholder="e.g. Dr. Verma, C/O Suresh, Relative / Friend"
              className="fb-input h-10 w-full rounded-md border border-[var(--fb-border-strong)] bg-[var(--fb-surface)] px-3 text-[14px] text-[var(--fb-text)] placeholder:text-[var(--fb-text-muted)]"
            />
            {wasSwapped && (address.trim() || referencePerson.trim()) && (
              <label className="mt-2 flex cursor-pointer items-center gap-2 rounded-md border border-[var(--fb-accent-border)] bg-[var(--fb-accent-soft)]/60 px-2.5 py-1.5 text-[12px] font-medium text-[var(--fb-accent)]">
                <input
                  type="checkbox"
                  checked={applyToAll}
                  onChange={(e) => setApplyToAll(e.target.checked)}
                  className="h-3.5 w-3.5 accent-[var(--fb-accent)]"
                />
                <span>
                  Apply to all matching customers &amp; remember for future imports
                </span>
              </label>
            )}
          </div>

          {/* Pending & Extra Amounts */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="cp-pending"
                className="mb-1.5 block text-[12px] font-semibold uppercase tracking-wide text-[var(--fb-warn)]"
              >
                Pending ({sym})
              </label>
              <div className="relative">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[13.5px] font-semibold text-[var(--fb-warn)]">
                  {sym}
                </span>
                <input
                  id="cp-pending"
                  type="number"
                  inputMode="decimal"
                  step="any"
                  min="0"
                  value={pendingInput}
                  onChange={(e) => setPendingInput(e.target.value)}
                  onFocus={(e) => e.target.select()}
                  placeholder="0.00"
                  className="fb-input h-10 w-full rounded-md border border-[var(--fb-warn-border)] bg-[var(--fb-warn-soft)]/50 pl-7 pr-3 text-right text-[14.5px] font-semibold tabular-nums text-[var(--fb-text)] placeholder:text-[var(--fb-text-muted)]"
                />
              </div>
              <p className="mt-1 text-[11px] text-[var(--fb-text-muted)]">
                Money customer still owes
              </p>
            </div>

            <div>
              <label
                htmlFor="cp-extra"
                className="mb-1.5 block text-[12px] font-semibold uppercase tracking-wide text-[var(--fb-accent)]"
              >
                Extra Given ({sym})
              </label>
              <div className="relative">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[13.5px] font-semibold text-[var(--fb-accent)]">
                  {sym}
                </span>
                <input
                  id="cp-extra"
                  type="number"
                  inputMode="decimal"
                  step="any"
                  min="0"
                  value={extraInput}
                  onChange={(e) => setExtraInput(e.target.value)}
                  onFocus={(e) => e.target.select()}
                  placeholder="0.00"
                  className="fb-input h-10 w-full rounded-md border border-[var(--fb-accent-border)] bg-[var(--fb-accent-soft)]/50 pl-7 pr-3 text-right text-[14.5px] font-semibold tabular-nums text-[var(--fb-text)] placeholder:text-[var(--fb-text-muted)]"
                />
              </div>
              <p className="mt-1 text-[11px] text-[var(--fb-text-muted)]">
                Advance / extra credit given
              </p>
            </div>
          </div>

          {/* Live balance summary */}
          <div className="flex items-center justify-between rounded-lg border border-[var(--fb-border)] bg-[var(--fb-surface-muted)] px-3.5 py-2.5 text-[13px]">
            <span className="flex items-center gap-1.5 font-medium text-[var(--fb-text-secondary)]">
              <Wallet className="h-4 w-4 text-[var(--fb-text-muted)]" />
              <span>Balance Status</span>
            </span>
            {safePending > 0 && safeExtra > 0 ? (
              <span className="tabular-nums font-semibold text-[var(--fb-text)]">
                <span className="text-[var(--fb-warn)]">
                  {formatCurrency(safePending, currency)} due
                </span>
                {' · '}
                <span className="text-[var(--fb-accent)]">
                  {formatCurrency(safeExtra, currency)} extra
                </span>
              </span>
            ) : safePending > 0 ? (
              <span className="tabular-nums font-bold text-[var(--fb-warn)]">
                Pending {formatCurrency(safePending, currency)}
              </span>
            ) : safeExtra > 0 ? (
              <span className="tabular-nums font-bold text-[var(--fb-accent)]">
                Extra {formatCurrency(safeExtra, currency)}
              </span>
            ) : (
              <span className="font-semibold text-[var(--fb-text-muted)]">Settled</span>
            )}
          </div>

          {error && (
            <p className="text-[12.5px] font-semibold text-[var(--fb-danger)]">{error}</p>
          )}

          {/* Footer Buttons */}
          <div className="flex items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                setAddress('');
                setReferencePerson('');
                setPendingInput('');
                setExtraInput('');
              }}
              className="fb-focus rounded-md px-2.5 py-1.5 text-[12.5px] font-semibold text-[var(--fb-text-muted)] hover:bg-[var(--fb-surface-hover)] hover:text-[var(--fb-text)]"
            >
              Clear all
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="fb-focus h-9 rounded-md border border-[var(--fb-border-strong)] bg-[var(--fb-surface)] px-3.5 text-[13px] font-semibold text-[var(--fb-text-secondary)] hover:bg-[var(--fb-surface-hover)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="fb-btn-primary fb-focus flex h-9 items-center gap-1.5 rounded-lg px-4 text-[13px] font-semibold text-[var(--fb-text-inverse)] disabled:opacity-60"
              >
                <Check className="h-4 w-4" />
                <span>{saving ? 'Saving…' : 'Save Details'}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
