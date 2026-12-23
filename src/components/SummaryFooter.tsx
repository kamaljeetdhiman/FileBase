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
      className="fb-glass-chrome relative z-10 flex min-h-11 shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-[var(--fb-glass-outer-border)] px-3 py-1.5 sm:min-h-12 sm:gap-x-4 sm:px-4"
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
          <span className="text-[12px] font-medium text-[var(--fb-text-muted)]">
            Total items
          </span>
          <span className="tabular-nums text-[14.5px] font-semibold text-[var(--fb-text)]">
            {formatQuantity(totalQuantity)}
          </span>
        </div>

        <div className="h-4 w-px bg-[var(--fb-border)]" aria-hidden="true" />

        <div className="flex items-baseline gap-2">
          <span className="text-[12px] font-medium text-[var(--fb-text-muted)]">
            Grand total
          </span>
          <span className="tabular-nums text-[17px] font-semibold tracking-tight text-[var(--fb-accent)]">
            {formatCurrency(grandTotal, currency)}
          </span>
        </div>
      </div>
    </footer>
  );
}
