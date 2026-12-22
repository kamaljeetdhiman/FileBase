import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarRange,
  Download,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type {
  CurrencyCode,
  CustomerSummaryRow,
  LedgerRecord,
  MonthlySummaryRow,
} from '../types';
import { formatCurrency, roundMoney } from '../utils/format';

export type BulkDeleteMode = 'month' | 'customer' | 'all';

interface BulkDeleteModalProps {
  records: LedgerRecord[];
  months: MonthlySummaryRow[];
  customers: CustomerSummaryRow[];
  currency: CurrencyCode;
  initialMode?: BulkDeleteMode;
  initialMonthKey?: string | null;
  initialCustomerName?: string | null;
  onClose: () => void;
  onDeleted: (count: number, summaryLabel: string) => void;
  onNotify: (kind: 'success' | 'error' | 'info', message: string) => void;
}

export function BulkDeleteModal({
  records,
  months,
  customers,
  currency,
  initialMode = 'month',
  initialMonthKey = null,
  initialCustomerName = null,
  onClose,
  onDeleted,
  onNotify,
}: BulkDeleteModalProps) {
  const [mode, setMode] = useState<BulkDeleteMode>(initialMode);
  const [selectedMonths, setSelectedMonths] = useState<Set<string>>(
    () => new Set(initialMonthKey ? [initialMonthKey] : []),
  );
  const [selectedCustomers, setSelectedCustomers] = useState<Set<string>>(
    () => new Set(initialCustomerName ? [initialCustomerName.trim().toLowerCase()] : []),
  );
  const [customerSearch, setCustomerSearch] = useState('');
  const [confirmText, setConfirmText] = useState('');
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const visibleCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    return q
      ? customers.filter((c) => c.customerName.toLowerCase().includes(q))
      : customers;
  }, [customers, customerSearch]);

  const targetRecords = useMemo(() => {
    if (mode === 'all') return records;
    if (mode === 'month') {
      if (selectedMonths.size === 0) return [];
      return records.filter((r) => selectedMonths.has(r.date.slice(0, 7)));
    }
    if (selectedCustomers.size === 0) return [];
    return records.filter((r) =>
      selectedCustomers.has((r.customer_name || 'Walk-in Customer').trim().toLowerCase()),
    );
  }, [mode, records, selectedMonths, selectedCustomers]);

  const targetTotal = useMemo(
    () => roundMoney(targetRecords.reduce((sum, r) => sum + (r.total_price || 0), 0)),
    [targetRecords],
  );

  const toggleMonth = (key: string) => {
    setSelectedMonths((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleCustomer = (normKey: string) => {
    setSelectedCustomers((prev) => {
      const next = new Set(prev);
      if (next.has(normKey)) next.delete(normKey);
      else next.add(normKey);
      return next;
    });
  };

  const canConfirm =
    targetRecords.length > 0 && (mode !== 'all' || confirmText.trim().toUpperCase() === 'DELETE');

  const handleBackup = async () => {
    if (!window.filebase) return;
    setExporting(true);
    try {
      const res = await window.filebase.exportCsvBackup();
      if (!res.canceled) {
        onNotify('success', `Saved CSV backup (${res.count} rows).`);
      }
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Backup failed.');
    } finally {
      setExporting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!window.filebase || !canConfirm || busy) return;
    setError(null);
    setBusy(true);
    try {
      const ids = targetRecords.map((r) => r.id);
      const res = await window.filebase.bulkDeleteRecords(ids);
      const label =
        mode === 'all'
          ? 'all ledger data'
          : mode === 'month'
            ? `${selectedMonths.size} selected ${selectedMonths.size === 1 ? 'month' : 'months'}`
            : `${selectedCustomers.size} selected ${selectedCustomers.size === 1 ? 'patient/customer' : 'patients/customers'}`;
      onDeleted(res.deletedCount, label);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Mass delete failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="animate-fb-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/34 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bulk-delete-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div className="animate-fb-modal fb-glass-modal flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--fb-border)] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--fb-danger-soft)] text-[var(--fb-danger)]">
              <Trash2 className="h-4 w-4" />
            </div>
            <div>
              <h2 id="bulk-delete-title" className="text-[15.5px] font-bold text-[var(--fb-text)]">
                Mass Delete Entries
              </h2>
              <p className="text-[12px] text-[var(--fb-text-muted)]">
                Removes selected rows locally and syncs the deletion to Google Sheets in one batch.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="Close mass delete modal"
            className="fb-focus rounded-md p-1.5 text-[var(--fb-text-muted)] hover:bg-[var(--fb-surface-hover)] hover:text-[var(--fb-text)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="border-b border-[var(--fb-border)] bg-[var(--fb-surface-muted)] px-5 py-2.5">
          <div
            role="tablist"
            aria-label="Delete scope"
            className="grid grid-cols-3 gap-1 rounded-md border border-[var(--fb-border)] bg-[var(--fb-surface)] p-0.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'month'}
              onClick={() => setMode('month')}
              className={`fb-focus flex items-center justify-center gap-1.5 rounded px-2 py-1.5 text-[12.5px] font-semibold transition-colors ${
                mode === 'month'
                  ? 'bg-[var(--fb-danger-soft)] text-[var(--fb-danger)]'
                  : 'text-[var(--fb-text-secondary)] hover:text-[var(--fb-text)]'
              }`}
            >
              <CalendarRange className="h-3.5 w-3.5" />
              By Month
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={mode === 'customer'}
              onClick={() => setMode('customer')}
              className={`fb-focus flex items-center justify-center gap-1.5 rounded px-2 py-1.5 text-[12.5px] font-semibold transition-colors ${
                mode === 'customer'
                  ? 'bg-[var(--fb-danger-soft)] text-[var(--fb-danger)]'
                  : 'text-[var(--fb-text-secondary)] hover:text-[var(--fb-text)]'
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              By Patient
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={mode === 'all'}
              onClick={() => setMode('all')}
              className={`fb-focus flex items-center justify-center gap-1.5 rounded px-2 py-1.5 text-[12.5px] font-semibold transition-colors ${
                mode === 'all'
                  ? 'bg-[var(--fb-danger-soft)] text-[var(--fb-danger)]'
                  : 'text-[var(--fb-text-secondary)] hover:text-[var(--fb-text)]'
              }`}
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              All Data
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {error && (
            <div className="mb-3 rounded-md border border-[var(--fb-danger-border)] bg-[var(--fb-danger-soft)] px-3 py-2 text-[12.5px] text-[var(--fb-danger)]">
              {error}
            </div>
          )}

          {mode === 'month' && (
            <div>
              <div className="mb-2 flex items-center justify-between text-[12px]">
                <span className="font-semibold text-[var(--fb-text-secondary)]">
                  Select one or more months to delete
                </span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setSelectedMonths(new Set(months.map((m) => m.monthKey)))}
                    className="fb-focus font-semibold text-[var(--fb-accent)] hover:underline"
                  >
                    Select all
                  </button>
                  {selectedMonths.size > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedMonths(new Set())}
                      className="fb-focus font-semibold text-[var(--fb-text-muted)] hover:underline"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>

              {months.length === 0 ? (
                <div className="rounded-md border border-[var(--fb-border)] bg-[var(--fb-surface-muted)] p-6 text-center text-[13px] text-[var(--fb-text-muted)]">
                  No months available to delete.
                </div>
              ) : (
                <ul className="max-h-60 divide-y divide-[var(--fb-border-subtle)] overflow-y-auto rounded-md border border-[var(--fb-border)]">
                  {months.map((m) => {
                    const checked = selectedMonths.has(m.monthKey);
                    return (
                      <li key={m.monthKey}>
                        <label
                          className={`flex cursor-pointer items-center justify-between gap-3 px-3 py-2 text-[13px] transition-colors ${
                            checked
                              ? 'bg-[var(--fb-danger-soft)]'
                              : 'hover:bg-[var(--fb-surface-hover)]'
                          }`}
                        >
                          <div className="flex items-center gap-2.5">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleMonth(m.monthKey)}
                              className="h-4 w-4 accent-[var(--fb-danger)]"
                            />
                            <span className="font-semibold text-[var(--fb-text)]">{m.label}</span>
                          </div>
                          <div className="flex items-center gap-3 tabular-nums text-[12.5px]">
                            <span className="text-[var(--fb-text-muted)]">
                              {m.totalTransactions} {m.totalTransactions === 1 ? 'entry' : 'entries'}
                            </span>
                            <span className="font-semibold text-[var(--fb-text)]">
                              {formatCurrency(m.totalAmount, currency)}
                            </span>
                          </div>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}

          {mode === 'customer' && (
            <div>
              <div className="mb-2 flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--fb-text-muted)]" />
                  <input
                    type="text"
                    value={customerSearch}
                    onChange={(e) => setCustomerSearch(e.target.value)}
                    placeholder="Search patient or customer..."
                    className="fb-input h-8 w-full rounded-md border border-[var(--fb-border-strong)] bg-[var(--fb-surface-muted)] pl-8 pr-2.5 text-[13px] text-[var(--fb-text)] focus:bg-[var(--fb-surface)]"
                  />
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setSelectedCustomers(
                      new Set(visibleCustomers.map((c) => c.customerName.trim().toLowerCase())),
                    )
                  }
                  className="fb-focus shrink-0 text-[12px] font-semibold text-[var(--fb-accent)] hover:underline"
                >
                  Select shown
                </button>
                {selectedCustomers.size > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedCustomers(new Set())}
                    className="fb-focus shrink-0 text-[12px] font-semibold text-[var(--fb-text-muted)] hover:underline"
                  >
                    Clear
                  </button>
                )}
              </div>

              {visibleCustomers.length === 0 ? (
                <div className="rounded-md border border-[var(--fb-border)] bg-[var(--fb-surface-muted)] p-6 text-center text-[13px] text-[var(--fb-text-muted)]">
                  No matching patients or customers.
                </div>
              ) : (
                <ul className="max-h-56 divide-y divide-[var(--fb-border-subtle)] overflow-y-auto rounded-md border border-[var(--fb-border)]">
                  {visibleCustomers.map((c) => {
                    const normKey = c.customerName.trim().toLowerCase();
                    const checked = selectedCustomers.has(normKey);
                    return (
                      <li key={c.customerName}>
                        <label
                          className={`flex cursor-pointer items-center justify-between gap-3 px-3 py-2 text-[13px] transition-colors ${
                            checked
                              ? 'bg-[var(--fb-danger-soft)]'
                              : 'hover:bg-[var(--fb-surface-hover)]'
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleCustomer(normKey)}
                              className="h-4 w-4 shrink-0 accent-[var(--fb-danger)]"
                            />
                            <span className="truncate font-semibold text-[var(--fb-text)]">
                              {c.customerName}
                            </span>
                          </div>
                          <div className="flex shrink-0 items-center gap-3 tabular-nums text-[12.5px]">
                            <span className="text-[var(--fb-text-muted)]">
                              {c.totalTransactions}
                            </span>
                            <span className="font-semibold text-[var(--fb-text)]">
                              {formatCurrency(c.totalAmount, currency)}
                            </span>
                          </div>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}

          {mode === 'all' && (
            <div className="rounded-lg border border-[var(--fb-danger-border)] bg-[var(--fb-danger-soft)] p-4">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[var(--fb-danger)]" />
                <div className="space-y-2 text-[13px] text-[var(--fb-text)]">
                  <p className="font-bold text-[var(--fb-danger)]">
                    This will erase all {records.length} ledger entries.
                  </p>
                  <p className="text-[var(--fb-text-secondary)]">
                    Your Google Sheet tab and header row (A1:I1) stay intact, and you can export a CSV backup below first.
                  </p>
                  <div className="pt-1">
                    <label
                      htmlFor="confirm-delete-all"
                      className="mb-1 block text-[12px] font-semibold text-[var(--fb-text)]"
                    >
                      Type <code className="rounded bg-[var(--fb-surface)] px-1 font-mono font-bold text-[var(--fb-danger)]">DELETE</code> to confirm
                    </label>
                    <input
                      id="confirm-delete-all"
                      type="text"
                      value={confirmText}
                      onChange={(e) => setConfirmText(e.target.value)}
                      placeholder="DELETE"
                      autoComplete="off"
                      className="fb-input h-9 w-48 rounded-md border border-[var(--fb-danger-border)] bg-[var(--fb-surface)] px-3 font-mono text-[13px] font-semibold text-[var(--fb-text)]"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Impact Summary */}
          <div className="mt-4 flex items-center justify-between gap-3 rounded-md border border-[var(--fb-border)] bg-[var(--fb-surface-muted)] px-3.5 py-2.5 text-[13px]">
            <span className="text-[var(--fb-text-secondary)]">
              Selected for deletion:{' '}
              <strong className="tabular-nums text-[var(--fb-danger)]">
                {targetRecords.length} {targetRecords.length === 1 ? 'entry' : 'entries'}
              </strong>
            </span>
            <span className="tabular-nums font-bold text-[var(--fb-text)]">
              {formatCurrency(targetTotal, currency)}
            </span>
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-[var(--fb-border)] bg-[var(--fb-surface-muted)] px-5 py-3">
          <button
            type="button"
            disabled={exporting || records.length === 0 || busy}
            onClick={() => void handleBackup()}
            className="fb-focus flex h-9 items-center gap-1.5 rounded-md border border-[var(--fb-border-strong)] bg-[var(--fb-surface)] px-3 text-[12.5px] font-semibold text-[var(--fb-text)] hover:bg-[var(--fb-surface-hover)] disabled:opacity-45"
          >
            <Download className="h-3.5 w-3.5 text-[var(--fb-accent)]" />
            <span>{exporting ? 'Saving...' : 'Export CSV Backup First'}</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className="fb-focus h-9 rounded-md border border-[var(--fb-border-strong)] bg-[var(--fb-surface)] px-3.5 text-[13px] font-semibold text-[var(--fb-text)] hover:bg-[var(--fb-surface-hover)]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!canConfirm || busy}
              onClick={() => void handleConfirmDelete()}
              className="fb-focus flex h-9 items-center gap-1.5 rounded-md bg-[var(--fb-danger)] px-4 text-[13px] font-semibold text-white hover:bg-[var(--fb-danger-hover)] disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>
                {busy
                  ? 'Deleting...'
                  : targetRecords.length > 0
                    ? `Delete ${targetRecords.length} ${targetRecords.length === 1 ? 'Entry' : 'Entries'}`
                    : 'Delete Selected'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
