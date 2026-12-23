import { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  CalendarRange,
  Check,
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
import { IOS_SPRING_SNAPPY, IOS_TAP_SCALE } from '../utils/motion';
import { SheetFrame } from './SheetFrame';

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
    <SheetFrame
      ariaLabelledBy="bulk-delete-title"
      maxWidthClass="max-w-xl"
      canDismiss={!busy}
      onClose={onClose}
    >
      {/* Header */}
      <div className="flex shrink-0 items-center justify-between border-b border-black/[0.06] px-5 pb-3.5 pt-2 dark:border-white/[0.06]">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-red-500/[0.12] text-red-500 dark:text-red-400">
            <Trash2 className="h-4 w-4 stroke-[1.75]" />
          </div>
          <div>
            <h2
              id="bulk-delete-title"
              className="text-[16px] font-semibold tracking-tight text-[var(--fb-text)]"
            >
              Mass Delete
            </h2>
            <p className="text-[12px] text-[var(--fb-text-muted)]">
              Removes selected rows locally and from Google Sheets
            </p>
          </div>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={onClose}
          aria-label="Close mass delete modal"
          className="fb-focus flex h-8 w-8 items-center justify-center rounded-full bg-black/[0.05] text-[var(--fb-text-secondary)] transition-colors hover:bg-black/[0.09] hover:text-[var(--fb-text)] dark:bg-white/[0.08] dark:hover:bg-white/[0.14]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Gliding iOS Segmented Mode Control */}
      <div className="shrink-0 px-5 pb-2 pt-3.5">
        <div
          role="tablist"
          aria-label="Delete scope"
          className="fb-glass-pill grid grid-cols-3 rounded-full border border-black/[0.06] p-0.5 dark:border-white/[0.08]"
        >
          {(
            [
              { id: 'month', label: 'By Month', icon: CalendarRange },
              { id: 'customer', label: 'By Patient', icon: Users },
              { id: 'all', label: 'All Data', icon: AlertTriangle },
            ] as const
          ).map(({ id, label, icon: Icon }) => {
            const active = mode === id;
            return (
              <motion.button
                key={id}
                type="button"
                role="tab"
                whileTap={IOS_TAP_SCALE}
                aria-selected={active}
                onClick={() => setMode(id)}
                className={`fb-focus relative flex h-8 select-none items-center justify-center gap-1.5 rounded-full px-2 text-[12.5px] font-medium transition-colors duration-150 ${
                  active
                    ? 'text-red-600 dark:text-red-400'
                    : 'text-[var(--fb-text-secondary)] hover:text-[var(--fb-text)]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="bulk-delete-mode-pill"
                    transition={IOS_SPRING_SNAPPY}
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 rounded-full bg-red-500/[0.12] ring-1 ring-inset ring-red-500/[0.22] dark:bg-red-500/[0.16]"
                  />
                )}
                <Icon className="relative z-10 h-3.5 w-3.5 stroke-[1.75]" />
                <span className="relative z-10">{label}</span>
              </motion.button>
            );
          })}
        </div>
      </div>

      {/* Body */}
      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-3">
        {error && (
          <div className="mb-3 rounded-2xl border border-[var(--fb-danger-border)] bg-[var(--fb-danger-soft)] px-3.5 py-2.5 text-[12.5px] text-[var(--fb-danger)]">
            {error}
          </div>
        )}

        {mode === 'month' && (
          <div>
            <div className="mb-2 flex items-center justify-between px-1 text-[11.5px]">
              <span className="font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                Select months
              </span>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setSelectedMonths(new Set(months.map((m) => m.monthKey)))}
                  className="fb-focus font-medium text-[var(--fb-accent)] hover:underline"
                >
                  Select all
                </button>
                {selectedMonths.size > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedMonths(new Set())}
                    className="fb-focus font-medium text-[var(--fb-text-muted)] hover:underline"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            {months.length === 0 ? (
              <div className="rounded-2xl border border-black/[0.06] bg-white/70 p-6 text-center text-[13px] text-[var(--fb-text-muted)] dark:border-white/[0.06] dark:bg-white/[0.04]">
                No months available to delete
              </div>
            ) : (
              <ul className="max-h-60 divide-y divide-black/[0.05] overflow-y-auto rounded-2xl border border-black/[0.06] bg-white/70 dark:divide-white/[0.06] dark:border-white/[0.06] dark:bg-white/[0.04]">
                {months.map((m) => {
                  const checked = selectedMonths.has(m.monthKey);
                  return (
                    <li key={m.monthKey}>
                      <button
                        type="button"
                        onClick={() => toggleMonth(m.monthKey)}
                        className={`fb-focus flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left text-[13px] transition-colors ${
                          checked
                            ? 'bg-red-500/[0.08] dark:bg-red-500/[0.12]'
                            : 'hover:bg-black/[0.03] dark:hover:bg-white/[0.05]'
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <span
                            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors ${
                              checked
                                ? 'border-red-500 bg-red-500 text-white'
                                : 'border-zinc-400/50 bg-transparent dark:border-white/25'
                            }`}
                          >
                            {checked && <Check className="h-3 w-3 stroke-[3]" />}
                          </span>
                          <span className="font-medium text-[var(--fb-text)]">{m.label}</span>
                        </div>
                        <div className="flex items-center gap-3 tabular-nums text-[12.5px]">
                          <span className="text-[var(--fb-text-muted)]">
                            {m.totalTransactions} {m.totalTransactions === 1 ? 'entry' : 'entries'}
                          </span>
                          <span className="font-semibold text-[var(--fb-text)]">
                            {formatCurrency(m.totalAmount, currency)}
                          </span>
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}

        {mode === 'customer' && (
          <div>
            <div className="mb-2.5 flex items-center gap-2.5">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--fb-text-muted)]" />
                <input
                  type="text"
                  value={customerSearch}
                  onChange={(e) => setCustomerSearch(e.target.value)}
                  placeholder="Find patient or customer"
                  className="fb-ios-search-field h-8.5 w-full rounded-full pl-8.5 pr-3 text-[12.5px] text-[var(--fb-text)] placeholder:text-[var(--fb-text-muted)]"
                />
              </div>
              <button
                type="button"
                onClick={() =>
                  setSelectedCustomers(
                    new Set(visibleCustomers.map((c) => c.customerName.trim().toLowerCase())),
                  )
                }
                className="fb-focus shrink-0 rounded-full px-2 py-1 text-[12px] font-medium text-[var(--fb-accent)] hover:bg-[var(--fb-accent-soft)]"
              >
                Select shown
              </button>
              {selectedCustomers.size > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedCustomers(new Set())}
                  className="fb-focus shrink-0 text-[12px] font-medium text-[var(--fb-text-muted)] hover:underline"
                >
                  Clear
                </button>
              )}
            </div>

            {visibleCustomers.length === 0 ? (
              <div className="rounded-2xl border border-black/[0.06] bg-white/70 p-6 text-center text-[13px] text-[var(--fb-text-muted)] dark:border-white/[0.06] dark:bg-white/[0.04]">
                No matching patients or customers
              </div>
            ) : (
              <ul className="max-h-56 divide-y divide-black/[0.05] overflow-y-auto rounded-2xl border border-black/[0.06] bg-white/70 dark:divide-white/[0.06] dark:border-white/[0.06] dark:bg-white/[0.04]">
                {visibleCustomers.map((c) => {
                  const normKey = c.customerName.trim().toLowerCase();
                  const checked = selectedCustomers.has(normKey);
                  return (
                    <li key={c.customerName}>
                      <button
                        type="button"
                        onClick={() => toggleCustomer(normKey)}
                        className={`fb-focus flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left text-[13px] transition-colors ${
                          checked
                            ? 'bg-red-500/[0.08] dark:bg-red-500/[0.12]'
                            : 'hover:bg-black/[0.03] dark:hover:bg-white/[0.05]'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <span
                            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors ${
                              checked
                                ? 'border-red-500 bg-red-500 text-white'
                                : 'border-zinc-400/50 bg-transparent dark:border-white/25'
                            }`}
                          >
                            {checked && <Check className="h-3 w-3 stroke-[3]" />}
                          </span>
                          <span className="truncate font-medium text-[var(--fb-text)]">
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
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}

        {mode === 'all' && (
          <div className="rounded-2xl border border-red-500/[0.2] bg-red-500/[0.08] p-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-500 dark:text-red-400" />
              <div className="space-y-2 text-[13px] text-[var(--fb-text)]">
                <p className="font-semibold text-red-600 dark:text-red-400">
                  Erase all {records.length} ledger entries
                </p>
                <p className="text-[var(--fb-text-secondary)]">
                  Your Google Sheet tab headers stay intact. You can export a CSV backup first below.
                </p>
                <div className="pt-1">
                  <label
                    htmlFor="confirm-delete-all"
                    className="mb-1.5 block text-[12px] font-medium text-[var(--fb-text-secondary)]"
                  >
                    Type{' '}
                    <code className="rounded-md bg-white/80 px-1.5 py-0.5 font-mono font-semibold text-red-500 dark:bg-white/[0.1] dark:text-red-400">
                      DELETE
                    </code>{' '}
                    to confirm
                  </label>
                  <input
                    id="confirm-delete-all"
                    type="text"
                    value={confirmText}
                    onChange={(e) => setConfirmText(e.target.value)}
                    placeholder="DELETE"
                    autoComplete="off"
                    className="fb-ios-search-field h-9 w-48 rounded-xl px-3 font-mono text-[13px] font-semibold text-[var(--fb-text)]"
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Impact Summary */}
        <div className="mt-3.5 flex items-center justify-between gap-3 rounded-2xl border border-black/[0.06] bg-white/70 px-4 py-2.5 text-[12.5px] dark:border-white/[0.06] dark:bg-white/[0.04]">
          <span className="text-[var(--fb-text-secondary)]">
            Selected for deletion:{' '}
            <strong className="tabular-nums font-semibold text-red-500 dark:text-red-400">
              {targetRecords.length} {targetRecords.length === 1 ? 'entry' : 'entries'}
            </strong>
          </span>
          <span className="tabular-nums font-semibold text-[var(--fb-text)]">
            {formatCurrency(targetTotal, currency)}
          </span>
        </div>
      </div>

      {/* Footer */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2.5 border-t border-black/[0.06] bg-black/[0.02] px-5 py-3 dark:border-white/[0.06] dark:bg-white/[0.02]">
        <button
          type="button"
          disabled={exporting || records.length === 0 || busy}
          onClick={() => void handleBackup()}
          className="fb-focus flex h-9 items-center gap-1.5 rounded-full bg-black/[0.05] px-3.5 text-[12.5px] font-medium text-[var(--fb-text)] transition-colors hover:bg-black/[0.09] disabled:opacity-45 dark:bg-white/[0.08] dark:hover:bg-white/[0.14]"
        >
          <Download className="h-3.5 w-3.5 text-[var(--fb-accent)]" />
          <span>{exporting ? 'Saving…' : 'Export CSV Backup'}</span>
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="fb-focus h-9 rounded-full bg-black/[0.05] px-4 text-[13px] font-medium text-[var(--fb-text-secondary)] transition-colors hover:bg-black/[0.09] hover:text-[var(--fb-text)] dark:bg-white/[0.08] dark:hover:bg-white/[0.14]"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!canConfirm || busy}
            onClick={() => void handleConfirmDelete()}
            className="fb-focus flex h-9 items-center gap-1.5 rounded-full bg-red-500 px-4 text-[13px] font-semibold text-white transition-colors hover:bg-red-600 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>
              {busy
                ? 'Deleting…'
                : targetRecords.length > 0
                  ? `Delete ${targetRecords.length} ${targetRecords.length === 1 ? 'Entry' : 'Entries'}`
                  : 'Delete Selected'}
            </span>
          </button>
        </div>
      </div>
    </SheetFrame>
  );
}
