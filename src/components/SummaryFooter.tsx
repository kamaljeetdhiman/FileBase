import type { CurrencyCode } from '../types';
import { formatCurrency, formatQuantity } from '../utils/format';

interface SummaryFooterProps {
  rowCount: number;
  totalCount: number;
  totalQuantity: number;
  grandTotal: number;
  currency: CurrencyCode;
  hasActiveFilters: boolean;
  onResetFilters: () => void;
}

export function SummaryFooter({
  rowCount,
  totalCount,
  totalQuantity,
  grandTotal,
  currency,
  hasActiveFilters,
  onResetFilters,
}: SummaryFooterProps) {
  return (
    <footer
      aria-label="Filtered ledger totals"
      className="fb-glass-chrome flex h-12 shrink-0 items-center justify-between gap-4 border-t border-[var(--fb-glass-outer-border)] px-4"
    >
      <div className="flex items-center gap-3 text-[13px] text-[var(--fb-text-secondary)]">
        <span className="tabular-nums font-medium">
          Showing <strong className="font-bold text-[var(--fb-text)]">{rowCount}</strong>
          {hasActiveFilters ? ` of ${totalCount}` : ''}{' '}
          {rowCount === 1 ? 'entry' : 'entries'}
        </span>
        {hasActiveFilters && (
          <>
            <span className="rounded bg-[var(--fb-accent-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--fb-accent)]">
              Filtered
            </span>
            <button
              type="button"
              onClick={onResetFilters}
              className="fb-focus text-[12px] font-semibold text-[var(--fb-accent)] underline-offset-2 hover:underline"
            >
              Show all
            </button>
          </>
        )}
      </div>

      <div className="flex items-center gap-6">
        <div className="flex items-baseline gap-2">
          <span className="text-[11.5px] font-semibold uppercase tracking-wide text-[var(--fb-text-muted)]">
            Total Items Count
          </span>
          <span className="tabular-nums text-[15.5px] font-bold text-[var(--fb-text)]">
            {formatQuantity(totalQuantity)}
          </span>
        </div>

        <div className="h-5 w-px bg-[var(--fb-border)]" aria-hidden="true" />

        <div className="flex items-baseline gap-2.5">
          <span className="text-[11.5px] font-semibold uppercase tracking-wide text-[var(--fb-text-muted)]">
            Grand Total Amount
          </span>
          <span className="tabular-nums text-[19px] font-bold tracking-tight text-[var(--fb-accent)]">
            {formatCurrency(grandTotal, currency)}
          </span>
        </div>
      </div>
    </footer>
  );
}
