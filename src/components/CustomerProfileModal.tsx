import { useState } from 'react';
import { ArrowUpDown, MapPin, UserCheck, Wallet, X, Check } from 'lucide-react';
import type { CurrencyCode, CustomerProfile } from '../types';
import { formatCurrency, getCurrencySymbol, roundMoney } from '../utils/format';
import { SheetFrame } from './SheetFrame';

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
    <SheetFrame
      ariaLabelledBy="customer-profile-title"
      maxWidthClass="max-w-md"
      canDismiss={!saving}
      onClose={onClose}
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-3 border-b border-black/[0.06] px-5 pb-3.5 pt-2 dark:border-white/[0.06]">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--fb-accent-soft)] text-[14px] font-bold text-[var(--fb-accent)]">
            {customerName.trim().charAt(0).toUpperCase() || '?'}
          </div>
          <div className="min-w-0">
            <h2
              id="customer-profile-title"
              className="truncate text-[16px] font-semibold tracking-tight text-[var(--fb-text)]"
            >
              {customerName}
            </h2>
            <p className="mt-0.5 text-[12px] text-[var(--fb-text-secondary)]">
              Address tag, reference &amp; balance
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          disabled={saving}
          aria-label="Close customer details"
          className="fb-focus flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-black/[0.05] text-[var(--fb-text-muted)] transition-colors hover:bg-black/[0.09] hover:text-[var(--fb-text)] disabled:opacity-40 dark:bg-white/[0.08] dark:hover:bg-white/[0.14]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Form */}
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 p-5">
        {/* Address & Reference Inset Group */}
        <div className="overflow-hidden rounded-2xl border border-black/[0.06] bg-black/[0.025] dark:border-white/[0.07] dark:bg-white/[0.035]">
          <div className="px-4 py-3">
            <label
              htmlFor="cp-address"
              className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--fb-text-muted)]"
            >
              <MapPin className="h-3 w-3 text-[var(--fb-accent)]" />
              <span>Address Tag</span>
            </label>
            <input
              id="cp-address"
              type="text"
              autoFocus
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="e.g. Model Town, Sector 14"
              className="w-full bg-transparent text-[14px] text-[var(--fb-text)] placeholder:text-[var(--fb-text-muted)] focus:outline-none"
            />
          </div>

          <div className="mx-4 h-px bg-black/[0.06] dark:bg-white/[0.06]" />

          <div className="px-4 py-3">
            <div className="mb-1 flex items-center justify-between">
              <label
                htmlFor="cp-reference"
                className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--fb-text-muted)]"
              >
                <UserCheck className="h-3 w-3 text-[var(--fb-accent)]" />
                <span>Reference Person</span>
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
                className="fb-focus inline-flex items-center gap-1 rounded-full bg-[var(--fb-accent-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--fb-accent)] transition-opacity hover:opacity-85 active:scale-[0.96]"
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
              placeholder="e.g. Dr. Verma, C/O Suresh"
              className="w-full bg-transparent text-[14px] text-[var(--fb-text)] placeholder:text-[var(--fb-text-muted)] focus:outline-none"
            />
          </div>
        </div>

        {wasSwapped && (address.trim() || referencePerson.trim()) && (
          <button
            type="button"
            onClick={() => setApplyToAll((v) => !v)}
            className="flex w-full cursor-pointer items-center gap-2.5 rounded-2xl border border-[var(--fb-accent-border)] bg-[var(--fb-accent-soft)]/50 px-3.5 py-2.5 text-left text-[12px] font-medium text-[var(--fb-accent)] transition-colors"
          >
            <span
              className={`flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full border transition-colors ${
                applyToAll
                  ? 'border-[var(--fb-accent)] bg-[var(--fb-accent)] text-white'
                  : 'border-black/20 bg-transparent dark:border-white/25'
              }`}
            >
              {applyToAll && <Check className="h-2.5 w-2.5 stroke-[3]" />}
            </span>
            <span>Apply to all matching customers &amp; remember for future imports</span>
          </button>
        )}

        {/* Pending & Extra Amounts */}
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-2xl border border-black/[0.06] bg-black/[0.025] px-3.5 py-2.5 dark:border-white/[0.07] dark:bg-white/[0.035]">
            <label
              htmlFor="cp-pending"
              className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[var(--fb-warn)]"
            >
              Pending ({sym})
            </label>
            <div className="relative">
              <span className="pointer-events-none absolute left-0 top-1/2 -translate-y-1/2 text-[13.5px] font-medium text-[var(--fb-text-muted)]">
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
                className="w-full bg-transparent pl-4 text-right text-[15px] font-semibold tabular-nums text-[var(--fb-text)] placeholder:text-[var(--fb-text-muted)] focus:outline-none"
              />
            </div>
            <p className="mt-1 text-[10.5px] text-[var(--fb-text-muted)]">Still owed</p>
          </div>

          <div className="rounded-2xl border border-black/[0.06] bg-black/[0.025] px-3.5 py-2.5 dark:border-white/[0.07] dark:bg-white/[0.035]">
            <label
              htmlFor="cp-extra"
              className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-[var(--fb-accent)]"
            >
              Extra ({sym})
            </label>
            <div className="relative">
              <span className="pointer-events-none absolute left-0 top-1/2 -translate-y-1/2 text-[13.5px] font-medium text-[var(--fb-text-muted)]">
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
                className="w-full bg-transparent pl-4 text-right text-[15px] font-semibold tabular-nums text-[var(--fb-text)] placeholder:text-[var(--fb-text-muted)] focus:outline-none"
              />
            </div>
            <p className="mt-1 text-[10.5px] text-[var(--fb-text-muted)]">Advance credit</p>
          </div>
        </div>

        {/* Live balance summary */}
        <div className="flex items-center justify-between rounded-2xl border border-black/[0.06] bg-black/[0.025] px-4 py-2.5 text-[13px] dark:border-white/[0.07] dark:bg-white/[0.035]">
          <span className="flex items-center gap-1.5 font-medium text-[var(--fb-text-secondary)]">
            <Wallet className="h-3.5 w-3.5 text-[var(--fb-text-muted)]" />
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
            <span className="tabular-nums font-semibold text-[var(--fb-warn)]">
              Pending {formatCurrency(safePending, currency)}
            </span>
          ) : safeExtra > 0 ? (
            <span className="tabular-nums font-semibold text-[var(--fb-accent)]">
              Extra {formatCurrency(safeExtra, currency)}
            </span>
          ) : (
            <span className="font-medium text-[var(--fb-text-muted)]">Settled</span>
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
            className="fb-focus rounded-full px-3 py-1.5 text-[12.5px] font-medium text-[var(--fb-text-muted)] transition-colors hover:bg-black/[0.05] hover:text-[var(--fb-text)] dark:hover:bg-white/[0.08]"
          >
            Clear all
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="fb-focus h-9 rounded-full bg-black/[0.05] px-4 text-[13px] font-medium text-[var(--fb-text)] transition-colors hover:bg-black/[0.09] active:scale-[0.97] dark:bg-white/[0.08] dark:hover:bg-white/[0.14]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="fb-ios-cta fb-focus flex h-9 items-center gap-1.5 rounded-full px-4 text-[13px] font-semibold text-white transition-transform active:scale-[0.97] disabled:opacity-60"
            >
              <Check className="h-3.5 w-3.5 stroke-[2.5]" />
              <span>{saving ? 'Saving…' : 'Save Details'}</span>
            </button>
          </div>
        </div>
      </form>
    </SheetFrame>
  );
}
