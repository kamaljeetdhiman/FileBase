import { Fragment, useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronRight,
  Clock,
  AlertCircle,
  Pencil,
  Trash2,
  X,
  FileSpreadsheet,
  MapPin,
  Plus,
} from 'lucide-react';
import type {
  CurrencyCode,
  CustomerProfile,
  LedgerRecord,
  LedgerViewMode,
  NewRecordInput,
} from '../types';
import {
  extractNoteBalances,
  formatCurrency,
  formatDisplayDate,
  formatQuantity,
  makeVisitGroupKey,
  roundMoney,
} from '../utils/format';

interface LedgerTableProps {
  records: LedgerRecord[];
  customerProfiles: Record<string, CustomerProfile>;
  totalUnfilteredCount: number;
  pendingIds: Set<string>;
  failedIds: Set<string>;
  currency: CurrencyCode;
  hasActiveFilters: boolean;
  viewMode: LedgerViewMode;
  expandedDates: Set<string>;
  expandedGroups: Set<string>;
  highlightedGroupKey?: string | null;
  onToggleDate: (date: string) => void;
  onToggleGroup: (groupKey: string) => void;
  onUpdate: (id: string, patch: Partial<NewRecordInput>) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onResetFilters: () => void;
  onOpenImport: () => void;
  onFocusQuickAdd: () => void;
}

interface EditDraft {
  date: string;
  customer_name: string;
  item_name: string;
  quantity: string;
  unit_price: string;
  notes: string;
}

interface VisitGroup {
  key: string;
  date: string;
  customerName: string;
  records: LedgerRecord[];
  totalQty: number;
  totalAmount: number;
  pendingAmount: number;
  extraAmount: number;
  hasPendingSync: boolean;
  hasFailedSync: boolean;
  hasPendingPaymentNote: boolean;
}

interface DateBucket {
  date: string;
  weekday: string;
  customers: VisitGroup[];
  allRecords: LedgerRecord[];
  itemCount: number;
  totalQty: number;
  totalAmount: number;
  pendingAmount: number;
  extraAmount: number;
  hasPendingSync: boolean;
  hasFailedSync: boolean;
  hasPendingPaymentNote: boolean;
}

interface CustomerBucket {
  normKey: string;
  customerName: string;
  visitCount: number;
  records: LedgerRecord[];
  totalQty: number;
  totalAmount: number;
  pendingAmount: number;
  extraAmount: number;
  hasPendingSync: boolean;
  hasFailedSync: boolean;
  hasPendingPaymentNote: boolean;
}

function getWeekdayLabel(isoDate: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return '';
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-IN', { weekday: 'short' });
}

export function LedgerTable({
  records,
  customerProfiles,
  totalUnfilteredCount,
  pendingIds,
  failedIds,
  currency,
  hasActiveFilters,
  viewMode,
  expandedDates,
  expandedGroups,
  highlightedGroupKey,
  onToggleDate,
  onToggleGroup,
  onUpdate,
  onDelete,
  onResetFilters,
  onOpenImport,
  onFocusQuickAdd,
}: LedgerTableProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<EditDraft | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Smoothly scroll a jumped-to customer visit dropdown into view
  useEffect(() => {
    if (!highlightedGroupKey) return;
    const raf = requestAnimationFrame(() => {
      const el = document.querySelector(`[data-visit-key="${CSS.escape(highlightedGroupKey)}"]`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [highlightedGroupKey]);

  const dateBuckets = useMemo<DateBucket[]>(() => {
    if (viewMode !== 'grouped' && viewMode !== 'date') return [];
    const byDate = new Map<
      string,
      Map<string, { date: string; customerName: string; records: LedgerRecord[] }>
    >();

    for (const r of records) {
      const date = r.date || 'Unknown';
      const customerName = (r.customer_name || 'Walk-in Customer').trim();
      const visitKey = makeVisitGroupKey(date, customerName);

      let custMap = byDate.get(date);
      if (!custMap) {
        custMap = new Map();
        byDate.set(date, custMap);
      }
      const existing = custMap.get(visitKey);
      if (existing) existing.records.push(r);
      else custMap.set(visitKey, { date, customerName, records: [r] });
    }

    return Array.from(byDate.entries())
      .sort(([a], [b]) => b.localeCompare(a))
      .map(([date, custMap]) => {
        const customers: VisitGroup[] = Array.from(custMap.entries())
          .sort(([, a], [, b]) => a.customerName.localeCompare(b.customerName))
          .map(([key, bucket]) => {
            let totalQty = 0;
            let totalAmount = 0;
            let pendingAmount = 0;
            let extraAmount = 0;
            let hasPendingSync = false;
            let hasFailedSync = false;
            let hasPendingPaymentNote = false;

            for (const r of bucket.records) {
              totalQty += r.quantity || 0;
              totalAmount += r.total_price || 0;
              if (pendingIds.has(r.id)) hasPendingSync = true;
              if (failedIds.has(r.id)) hasFailedSync = true;
              const nb = extractNoteBalances(r.notes);
              if (nb.pendingAmount > 0) pendingAmount = roundMoney(nb.pendingAmount);
              if (nb.extraAmount > 0) extraAmount = roundMoney(nb.extraAmount);
              if (nb.hasPendingWord) hasPendingPaymentNote = true;
            }

            return {
              key,
              date: bucket.date,
              customerName: bucket.customerName,
              records: bucket.records,
              totalQty,
              totalAmount: roundMoney(totalAmount),
              pendingAmount,
              extraAmount,
              hasPendingSync,
              hasFailedSync,
              hasPendingPaymentNote,
            };
          });

        let itemCount = 0;
        let totalQty = 0;
        let totalAmount = 0;
        let pendingAmount = 0;
        let extraAmount = 0;
        let hasPendingSync = false;
        let hasFailedSync = false;
        let hasPendingPaymentNote = false;

        for (const c of customers) {
          itemCount += c.records.length;
          totalQty += c.totalQty;
          totalAmount += c.totalAmount;
          pendingAmount += c.pendingAmount;
          extraAmount += c.extraAmount;
          if (c.hasPendingSync) hasPendingSync = true;
          if (c.hasFailedSync) hasFailedSync = true;
          if (c.hasPendingPaymentNote) hasPendingPaymentNote = true;
        }

        return {
          date,
          weekday: getWeekdayLabel(date),
          customers,
          allRecords: customers.flatMap((c) => c.records),
          itemCount,
          totalQty,
          totalAmount: roundMoney(totalAmount),
          pendingAmount: roundMoney(pendingAmount),
          extraAmount: roundMoney(extraAmount),
          hasPendingSync,
          hasFailedSync,
          hasPendingPaymentNote,
        };
      });
  }, [viewMode, records, pendingIds, failedIds]);

  const customerBuckets = useMemo<CustomerBucket[]>(() => {
    if (viewMode !== 'customer') return [];
    const map = new Map<
      string,
      { customerName: string; visitDates: Set<string>; records: LedgerRecord[] }
    >();
    for (const r of records) {
      const name = (r.customer_name || 'Walk-in Customer').trim();
      const normKey = name.toLowerCase();
      let entry = map.get(normKey);
      if (!entry) {
        entry = { customerName: name, visitDates: new Set(), records: [] };
        map.set(normKey, entry);
      }
      entry.visitDates.add(r.date || 'Unknown');
      entry.records.push(r);
    }
    return Array.from(map.entries())
      .sort(([, a], [, b]) => a.customerName.localeCompare(b.customerName))
      .map(([normKey, bucket]) => {
        let totalQty = 0;
        let totalAmount = 0;
        let pendingAmount = 0;
        let extraAmount = 0;
        let hasPendingSync = false;
        let hasFailedSync = false;
        let hasPendingPaymentNote = false;

        for (const r of bucket.records) {
          totalQty += r.quantity || 0;
          totalAmount += r.total_price || 0;
          if (pendingIds.has(r.id)) hasPendingSync = true;
          if (failedIds.has(r.id)) hasFailedSync = true;
          const nb = extractNoteBalances(r.notes);
          if (nb.pendingAmount > 0) pendingAmount += nb.pendingAmount;
          if (nb.extraAmount > 0) extraAmount += nb.extraAmount;
          if (nb.hasPendingWord) hasPendingPaymentNote = true;
        }

        const profile = customerProfiles[normKey];
        if (profile?.pendingAmount && pendingAmount === 0) pendingAmount = profile.pendingAmount;
        if (profile?.extraAmount && extraAmount === 0) extraAmount = profile.extraAmount;

        return {
          normKey,
          customerName: bucket.customerName,
          visitCount: bucket.visitDates.size,
          records: bucket.records,
          totalQty,
          totalAmount: roundMoney(totalAmount),
          pendingAmount: roundMoney(pendingAmount),
          extraAmount: roundMoney(extraAmount),
          hasPendingSync,
          hasFailedSync,
          hasPendingPaymentNote,
        };
      });
  }, [viewMode, records, customerProfiles, pendingIds, failedIds]);

  const startEdit = (record: LedgerRecord) => {
    setConfirmDeleteId(null);
    setEditingId(record.id);
    setDraft({
      date: record.date,
      customer_name: record.customer_name,
      item_name: record.item_name,
      quantity: String(record.quantity),
      unit_price: String(record.unit_price),
      notes: record.notes || '',
    });
  };

  const cancelEdit = () => {
    setEditingId(null);
    setDraft(null);
  };

  const saveEdit = async () => {
    if (!editingId || !draft || savingId) return;
    const qty = Number(draft.quantity);
    const price = Number(draft.unit_price);
    if (!draft.item_name.trim() || !Number.isFinite(qty) || qty <= 0 || !Number.isFinite(price) || price < 0) {
      return;
    }
    setSavingId(editingId);
    try {
      await onUpdate(editingId, {
        date: draft.date,
        customer_name: draft.customer_name.trim() || 'Walk-in Customer',
        item_name: draft.item_name.trim(),
        quantity: qty,
        unit_price: price,
        notes: draft.notes.trim(),
      });
      setEditingId(null);
      setDraft(null);
    } finally {
      setSavingId(null);
    }
  };

  const confirmDelete = async (id: string) => {
    if (deletingId) return;
    setDeletingId(id);
    try {
      await onDelete(id);
      setConfirmDeleteId(null);
    } finally {
      setDeletingId(null);
    }
  };

  if (records.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center bg-transparent px-6 py-16 text-center">
        <div className="fb-glass-card animate-fb-in flex max-w-md flex-col items-center rounded-2xl border border-[var(--fb-glass-outer-border)] px-8 py-9">
        <div className="mb-3.5 flex h-12 w-12 items-center justify-center rounded-xl border border-[var(--fb-accent-border)] bg-[var(--fb-accent-soft)] text-[var(--fb-accent)] shadow-[var(--fb-shadow-sm)]">
          <FileSpreadsheet className="h-6 w-6" />
        </div>
        {totalUnfilteredCount === 0 ? (
          <>
            <h2 className="text-[16.5px] font-bold tracking-tight text-[var(--fb-text)]">
              Your ledger is ready
            </h2>
            <p className="mt-1.5 text-[13.5px] leading-relaxed text-[var(--fb-text-secondary)]">
              Click <strong className="font-semibold text-[var(--fb-text)]">New Entry</strong> (or press <kbd className="rounded border border-[var(--fb-border-strong)] bg-[var(--fb-surface)] px-1.5 py-0.5 font-mono text-[11px] font-semibold">Ctrl+N</kbd>) to record a visit, or bring over your existing Excel/CSV spreadsheet.
            </p>
            <div className="mt-5 flex items-center gap-2.5">
              <button
                type="button"
                onClick={onFocusQuickAdd}
                className="fb-btn-primary fb-focus flex items-center gap-1.5 rounded-lg px-4 py-2 text-[13px] font-semibold text-[var(--fb-text-inverse)]"
              >
                <Plus className="h-4 w-4 stroke-[2.5]" />
                Add First Entry
              </button>
              <button
                type="button"
                onClick={onOpenImport}
                className="fb-btn fb-glass-pill fb-focus flex items-center gap-1.5 rounded-lg border border-[var(--fb-border-strong)] px-3.5 py-2 text-[13px] font-semibold text-[var(--fb-text)] hover:bg-[var(--fb-surface)]"
              >
                <FileSpreadsheet className="h-4 w-4 text-[var(--fb-accent)]" />
                Import Excel / CSV
              </button>
            </div>
          </>
        ) : (
          <>
            <h2 className="text-[15.5px] font-bold text-[var(--fb-text)]">
              No matching transactions
            </h2>
            <p className="mt-1 text-[13.5px] text-[var(--fb-text-secondary)]">
              Try widening the date range, clearing search text, or selecting all customers.
            </p>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={onResetFilters}
                className="fb-btn fb-focus mt-4 rounded-lg border border-[var(--fb-accent-border)] bg-[var(--fb-accent-soft)] px-4 py-1.5 text-[13px] font-semibold text-[var(--fb-accent)] hover:bg-[var(--fb-surface-active)]"
              >
                Reset all filters
              </button>
            )}
          </>
        )}
        </div>
      </div>
    );
  }

  const editInput =
    'fb-input h-8 w-full rounded border border-[var(--fb-accent)] bg-[var(--fb-surface)] px-2 text-[13.5px] text-[var(--fb-text)]';

  const renderDataRow = (record: LedgerRecord, idx: number, insideGroup = false) => {
    const isEditing = editingId === record.id && draft !== null;
    const isPending = pendingIds.has(record.id);
    const isFailed = failedIds.has(record.id);
    const isConfirmingDelete = confirmDeleteId === record.id;
    const draftTotal =
      isEditing && draft
        ? roundMoney((Number(draft.quantity) || 0) * (Number(draft.unit_price) || 0))
        : record.total_price;

    return (
      <tr
        key={record.id}
        onKeyDown={(e) => {
          if (!isEditing) return;
          if (e.key === 'Enter') {
            e.preventDefault();
            void saveEdit();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            cancelEdit();
          }
        }}
        onDoubleClick={() => {
          if (!isEditing) startEdit(record);
        }}
        className={`group transition-colors ${
          insideGroup ? 'animate-fb-row ' : ''
        }${
          isEditing
            ? 'bg-[var(--fb-accent-soft)]'
            : idx % 2 === 1
              ? 'bg-[var(--fb-table-stripe)] hover:bg-[var(--fb-surface-hover)]'
              : 'bg-[var(--fb-surface)] hover:bg-[var(--fb-surface-hover)]'
        }`}
      >
        {/* Date */}
        <td className="border-b border-r border-[var(--fb-border-subtle)] px-3 py-2 tabular-nums whitespace-nowrap text-[13.5px] text-[var(--fb-text-secondary)]">
          {isEditing && draft ? (
            <input
              type="date"
              aria-label="Edit date"
              value={draft.date}
              onChange={(e) => setDraft({ ...draft, date: e.target.value })}
              className={`${editInput} tabular-nums`}
            />
          ) : insideGroup ? (
            <span className="pl-5 text-[12px] text-[var(--fb-text-muted)]">↳</span>
          ) : (
            formatDisplayDate(record.date)
          )}
        </td>

        {/* Customer */}
        <td className="border-b border-r border-[var(--fb-border-subtle)] px-3 py-2 font-medium text-[var(--fb-text)]">
          {isEditing && draft ? (
            <input
              type="text"
              aria-label="Edit customer name"
              value={draft.customer_name}
              onChange={(e) => setDraft({ ...draft, customer_name: e.target.value })}
              className={editInput}
            />
          ) : (
            (() => {
              const profile = customerProfiles[(record.customer_name || '').trim().toLowerCase()];
              return (
                <div className="flex flex-col gap-0.5">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate">{record.customer_name}</span>
                    {isFailed ? (
                      <span title="Sync error — will retry when resolved" className="shrink-0 text-[var(--fb-danger)]">
                        <AlertCircle className="h-3.5 w-3.5" />
                      </span>
                    ) : isPending ? (
                      <span title="Queued offline — waiting to sync" className="shrink-0 text-[var(--fb-offline)]">
                        <Clock className="h-3.5 w-3.5" />
                      </span>
                    ) : null}
                  </div>
                  {profile?.address && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-normal text-[var(--fb-text-muted)]">
                      <MapPin className="h-2.5 w-2.5 shrink-0 text-[var(--fb-accent)]" />
                      <span className="truncate">{profile.address}</span>
                    </span>
                  )}
                </div>
              );
            })()
          )}
        </td>

        {/* Item */}
        <td className="border-b border-r border-[var(--fb-border-subtle)] px-3 py-2 text-[var(--fb-text)]">
          {isEditing && draft ? (
            <input
              type="text"
              autoFocus
              aria-label="Edit item name"
              value={draft.item_name}
              onChange={(e) => setDraft({ ...draft, item_name: e.target.value })}
              className={editInput}
            />
          ) : (
            <span className="line-clamp-1">{record.item_name}</span>
          )}
        </td>

        {/* Quantity */}
        <td className="border-b border-r border-[var(--fb-border-subtle)] px-3 py-2 text-right tabular-nums text-[var(--fb-text)]">
          {isEditing && draft ? (
            <input
              type="number"
              step="any"
              min="0"
              aria-label="Edit quantity"
              value={draft.quantity}
              onChange={(e) => setDraft({ ...draft, quantity: e.target.value })}
              className={`${editInput} tabular-nums text-right`}
            />
          ) : (
            formatQuantity(record.quantity)
          )}
        </td>

        {/* Unit Price */}
        <td className="border-b border-r border-[var(--fb-border-subtle)] px-3 py-2 text-right tabular-nums text-[var(--fb-text-secondary)]">
          {isEditing && draft ? (
            <input
              type="number"
              step="any"
              min="0"
              aria-label="Edit unit price"
              value={draft.unit_price}
              onChange={(e) => setDraft({ ...draft, unit_price: e.target.value })}
              className={`${editInput} tabular-nums text-right`}
            />
          ) : (
            formatCurrency(record.unit_price, currency)
          )}
        </td>

        {/* Total Price */}
        <td className="border-b border-r border-[var(--fb-border-subtle)] px-3 py-2 text-right tabular-nums font-semibold text-[var(--fb-text)]">
          {formatCurrency(draftTotal, currency)}
        </td>

        {/* Notes */}
        <td className="border-b border-r border-[var(--fb-border-subtle)] px-3 py-2 text-[13px] text-[var(--fb-text-muted)]">
          {isEditing && draft ? (
            <input
              type="text"
              aria-label="Edit notes"
              value={draft.notes}
              onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
              placeholder="Optional"
              className={editInput}
            />
          ) : (
            <span className="line-clamp-1">{record.notes || ''}</span>
          )}
        </td>

        {/* Actions */}
        <td className="border-b border-[var(--fb-border-subtle)] px-2 py-1.5 text-center">
          {isEditing ? (
            <div className="flex items-center justify-center gap-1">
              <button
                type="button"
                disabled={savingId === record.id}
                onClick={() => void saveEdit()}
                title="Save changes (Enter)"
                aria-label="Save changes"
                className="fb-focus flex h-7 w-7 items-center justify-center rounded bg-[var(--fb-accent)] text-[var(--fb-text-inverse)] hover:bg-[var(--fb-accent-hover)] disabled:opacity-60"
              >
                <Check className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={cancelEdit}
                title="Cancel edit (Escape)"
                aria-label="Cancel edit"
                className="fb-focus flex h-7 w-7 items-center justify-center rounded border border-[var(--fb-border-strong)] bg-[var(--fb-surface)] text-[var(--fb-text-secondary)] hover:bg-[var(--fb-surface-hover)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ) : isConfirmingDelete ? (
            <div className="flex items-center justify-center gap-1">
              <button
                type="button"
                disabled={deletingId === record.id}
                onClick={() => void confirmDelete(record.id)}
                title="Confirm delete"
                className="fb-focus rounded bg-[var(--fb-danger)] px-2 py-1 text-[11.5px] font-semibold text-white hover:bg-[var(--fb-danger-hover)] disabled:opacity-60"
              >
                Del
              </button>
              <button
                type="button"
                onClick={() => setConfirmDeleteId(null)}
                title="Keep row"
                aria-label="Cancel delete"
                className="fb-focus flex h-6 w-6 items-center justify-center rounded border border-[var(--fb-border-strong)] bg-[var(--fb-surface)] text-[var(--fb-text-secondary)] hover:bg-[var(--fb-surface-hover)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <div className="flex items-center justify-center gap-1 opacity-70 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
              <button
                type="button"
                onClick={() => startEdit(record)}
                title="Edit row (or double-click row)"
                aria-label={`Edit ${record.item_name}`}
                className="fb-focus flex h-7 w-7 items-center justify-center rounded text-[var(--fb-text-secondary)] hover:bg-[var(--fb-surface-active)] hover:text-[var(--fb-accent)]"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setConfirmDeleteId(record.id)}
                title="Delete row"
                aria-label={`Delete ${record.item_name}`}
                className="fb-focus flex h-7 w-7 items-center justify-center rounded text-[var(--fb-text-secondary)] hover:bg-[var(--fb-danger-soft)] hover:text-[var(--fb-danger)]"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </td>
      </tr>
    );
  };

  return (
    <div className="min-h-0 flex-1 overflow-auto bg-[var(--fb-surface)]/88 backdrop-blur-sm">
      <table className="w-full min-w-[860px] border-collapse text-left">
        <thead className="sticky top-0 z-10 bg-[var(--fb-surface-muted)]/92 text-[11.5px] font-bold uppercase tracking-wider text-[var(--fb-text-secondary)] backdrop-blur-md">
          <tr>
            <th className="w-[140px] border-b border-r border-[var(--fb-border)] px-3 py-2.5">
              Date
            </th>
            <th className="w-[21%] border-b border-r border-[var(--fb-border)] px-3 py-2.5">
              Customer
            </th>
            <th className="w-[22%] border-b border-r border-[var(--fb-border)] px-3 py-2.5">
              Item
            </th>
            <th className="w-[80px] border-b border-r border-[var(--fb-border)] px-3 py-2.5 text-right">
              Qty
            </th>
            <th className="w-[120px] border-b border-r border-[var(--fb-border)] px-3 py-2.5 text-right">
              Unit Price
            </th>
            <th className="w-[132px] border-b border-r border-[var(--fb-border)] px-3 py-2.5 text-right">
              Total
            </th>
            <th className="min-w-[120px] border-b border-r border-[var(--fb-border)] px-3 py-2.5">
              Notes
            </th>
            <th className="w-[96px] border-b border-[var(--fb-border)] px-2.5 py-2.5 text-center">
              Actions
            </th>
          </tr>
        </thead>

        <tbody className="text-[14px]">
          {viewMode === 'grouped' || viewMode === 'date'
            ? dateBuckets.map((day) => {
                const isDateExpanded = expandedDates.has(day.date);
                return (
                  <Fragment key={day.date}>
                    {/* LEVEL 1: DATE GROUP ROW */}
                    <tr
                      role="button"
                      tabIndex={0}
                      aria-expanded={isDateExpanded}
                      onClick={() => onToggleDate(day.date)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onToggleDate(day.date);
                        }
                      }}
                      className={`fb-focus cursor-pointer select-none transition-colors ${
                        isDateExpanded
                          ? 'bg-[var(--fb-surface-active)]/65 hover:bg-[var(--fb-surface-active)]'
                          : 'bg-[var(--fb-surface-muted)]/75 hover:bg-[var(--fb-surface-hover)]'
                      }`}
                    >
                      <td
                        colSpan={8}
                        className="border-b border-[var(--fb-border)] px-3 py-2.5"
                      >
                        <div className="flex items-center justify-between gap-4">
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-[var(--fb-border-strong)] bg-[var(--fb-surface)] text-[var(--fb-accent)] shadow-[var(--fb-shadow-sm)] transition-colors">
                              <ChevronRight
                                className={`h-3.5 w-3.5 transition-transform duration-200 ease-out ${
                                  isDateExpanded ? 'rotate-90' : ''
                                }`}
                              />
                            </span>

                            <span className="whitespace-nowrap text-[14px] font-bold tabular-nums text-[var(--fb-text)]">
                              {formatDisplayDate(day.date)}
                            </span>

                            {day.weekday && (
                              <span className="text-[12px] font-medium text-[var(--fb-text-muted)]">
                                {day.weekday}
                              </span>
                            )}

                            <span className="rounded-full border border-[var(--fb-border)] bg-[var(--fb-surface)] px-2 py-0.5 text-[11.5px] font-semibold tabular-nums text-[var(--fb-text-secondary)]">
                              {day.customers.length}{' '}
                              {day.customers.length === 1 ? 'customer' : 'customers'}
                            </span>

                            <span className="rounded-full bg-[var(--fb-surface-hover)] px-2 py-0.5 text-[11.5px] font-medium tabular-nums text-[var(--fb-text-muted)]">
                              {day.itemCount} {day.itemCount === 1 ? 'item' : 'items'}
                            </span>

                            {day.pendingAmount > 0 ? (
                              <span className="rounded border border-[var(--fb-warn-border)] bg-[var(--fb-warn-soft)] px-1.5 py-0.5 text-[10.5px] font-bold tabular-nums text-[var(--fb-warn)]">
                                Pending {formatCurrency(day.pendingAmount, currency)}
                              </span>
                            ) : day.hasPendingPaymentNote ? (
                              <span className="rounded border border-[var(--fb-warn-border)] bg-[var(--fb-warn-soft)] px-1.5 py-0.5 text-[10.5px] font-bold uppercase tracking-wide text-[var(--fb-warn)]">
                                Pending
                              </span>
                            ) : null}

                            {day.extraAmount > 0 && (
                              <span className="rounded border border-[var(--fb-accent-border)] bg-[var(--fb-accent-soft)] px-1.5 py-0.5 text-[10.5px] font-bold tabular-nums text-[var(--fb-accent)]">
                                Extra {formatCurrency(day.extraAmount, currency)}
                              </span>
                            )}

                            {day.hasFailedSync ? (
                              <span title="Contains unsynced error rows" className="text-[var(--fb-danger)]">
                                <AlertCircle className="h-3.5 w-3.5" />
                              </span>
                            ) : day.hasPendingSync ? (
                              <span title="Queued offline — waiting to sync" className="text-[var(--fb-offline)]">
                                <Clock className="h-3.5 w-3.5" />
                              </span>
                            ) : null}
                          </div>

                          <div className="flex shrink-0 items-center gap-5 tabular-nums">
                            <span className="text-[12.5px] font-medium text-[var(--fb-text-secondary)]">
                              Qty <strong className="font-bold text-[var(--fb-text)]">{formatQuantity(day.totalQty)}</strong>
                            </span>
                            <span className="min-w-[100px] text-right text-[14.5px] font-bold text-[var(--fb-accent)]">
                              {formatCurrency(day.totalAmount, currency)}
                            </span>
                          </div>
                        </div>
                      </td>
                    </tr>

                    {/* DATEWISE MODE: Show all items directly under Date */}
                    {isDateExpanded &&
                      viewMode === 'date' &&
                      day.allRecords.map((record, idx) => renderDataRow(record, idx, true))}

                    {/* FULLY GROUPED MODE: Date -> Customer -> Items */}
                    {isDateExpanded &&
                      viewMode === 'grouped' &&
                      day.customers.map((group) => {
                        const isCustExpanded = expandedGroups.has(group.key);
                        const isHighlighted = highlightedGroupKey === group.key;
                        const profile = customerProfiles[group.customerName.trim().toLowerCase()];
                        return (
                          <Fragment key={group.key}>
                            <tr
                              data-visit-key={group.key}
                              role="button"
                              tabIndex={0}
                              aria-expanded={isCustExpanded}
                              onClick={() => onToggleGroup(group.key)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  onToggleGroup(group.key);
                                }
                              }}
                              className={`animate-fb-row fb-focus cursor-pointer select-none transition-colors ${
                                isHighlighted
                                  ? 'animate-fb-highlight bg-[var(--fb-accent-soft)]'
                                  : isCustExpanded
                                    ? 'bg-[var(--fb-surface-active)]/35 hover:bg-[var(--fb-surface-hover)]'
                                    : 'bg-[var(--fb-surface)] hover:bg-[var(--fb-surface-hover)]'
                              }`}
                            >
                              <td
                                colSpan={8}
                                className="border-b border-[var(--fb-border-subtle)] py-2 pl-9 pr-3"
                              >
                                <div className="flex items-center justify-between gap-4">
                                  <div className="flex min-w-0 items-center gap-2">
                                    <span className="flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-md border border-[var(--fb-border)] bg-[var(--fb-surface-muted)] text-[var(--fb-accent)] transition-colors">
                                      <ChevronRight
                                        className={`h-3 w-3 transition-transform duration-200 ease-out ${
                                          isCustExpanded ? 'rotate-90' : ''
                                        }`}
                                      />
                                    </span>

                                    <span className="truncate text-[13.5px] font-semibold text-[var(--fb-text)]">
                                      {group.customerName}
                                    </span>

                                    {profile?.address && (
                                      <span className="hidden items-center gap-0.5 rounded-full border border-[var(--fb-border)] bg-[var(--fb-surface-muted)] px-1.5 py-0.5 text-[10.5px] font-medium text-[var(--fb-text-muted)] sm:inline-flex">
                                        <MapPin className="h-2.5 w-2.5 text-[var(--fb-accent)]" />
                                        <span className="max-w-[140px] truncate">{profile.address}</span>
                                      </span>
                                    )}
                                    {profile?.referencePerson && (
                                      <span className="hidden items-center gap-0.5 rounded-full border border-[var(--fb-accent-border)] bg-[var(--fb-accent-soft)]/60 px-1.5 py-0.5 text-[10.5px] font-medium text-[var(--fb-accent)] md:inline-flex">
                                        <span className="max-w-[130px] truncate">Ref: {profile.referencePerson}</span>
                                      </span>
                                    )}

                                    <span className="rounded-full bg-[var(--fb-surface-muted)] px-2 py-0.5 text-[11px] font-medium tabular-nums text-[var(--fb-text-secondary)]">
                                      {group.records.length}{' '}
                                      {group.records.length === 1 ? 'item' : 'items'}
                                    </span>

                                    {group.pendingAmount > 0 ? (
                                      <span className="rounded border border-[var(--fb-warn-border)] bg-[var(--fb-warn-soft)] px-1.5 py-0.5 text-[10.5px] font-bold tabular-nums text-[var(--fb-warn)]">
                                        Pending {formatCurrency(group.pendingAmount, currency)}
                                      </span>
                                    ) : group.hasPendingPaymentNote ? (
                                      <span className="rounded border border-[var(--fb-warn-border)] bg-[var(--fb-warn-soft)] px-1.5 py-0.5 text-[10.5px] font-bold uppercase tracking-wide text-[var(--fb-warn)]">
                                        Pending
                                      </span>
                                    ) : null}

                                    {group.extraAmount > 0 && (
                                      <span className="rounded border border-[var(--fb-accent-border)] bg-[var(--fb-accent-soft)] px-1.5 py-0.5 text-[10.5px] font-bold tabular-nums text-[var(--fb-accent)]">
                                        Extra {formatCurrency(group.extraAmount, currency)}
                                      </span>
                                    )}
                                  </div>

                                  <div className="flex shrink-0 items-center gap-5 tabular-nums">
                                    <span className="text-[12px] text-[var(--fb-text-muted)]">
                                      Qty <strong className="font-semibold text-[var(--fb-text-secondary)]">{formatQuantity(group.totalQty)}</strong>
                                    </span>
                                    <span className="min-w-[100px] text-right text-[13.5px] font-bold text-[var(--fb-accent)]">
                                      {formatCurrency(group.totalAmount, currency)}
                                    </span>
                                  </div>
                                </div>
                              </td>
                            </tr>

                            {/* LEVEL 3: ITEMS INSIDE THIS CUSTOMER */}
                            {isCustExpanded &&
                              group.records.map((record, idx) => renderDataRow(record, idx, true))}
                          </Fragment>
                        );
                      })}
                  </Fragment>
                );
              })
            : viewMode === 'customer'
              ? customerBuckets.map((cust) => {
                  const key = `cust:${cust.normKey}`;
                  const isExpanded = expandedGroups.has(key);
                  const profile = customerProfiles[cust.normKey];
                  return (
                    <Fragment key={key}>
                      <tr
                        role="button"
                        tabIndex={0}
                        aria-expanded={isExpanded}
                        onClick={() => onToggleGroup(key)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            onToggleGroup(key);
                          }
                        }}
                        className={`fb-focus cursor-pointer select-none transition-colors ${
                          isExpanded
                            ? 'bg-[var(--fb-surface-active)]/65 hover:bg-[var(--fb-surface-active)]'
                            : 'bg-[var(--fb-surface-muted)]/75 hover:bg-[var(--fb-surface-hover)]'
                        }`}
                      >
                        <td
                          colSpan={8}
                          className="border-b border-[var(--fb-border)] px-3 py-2.5"
                        >
                          <div className="flex items-center justify-between gap-4">
                            <div className="flex min-w-0 items-center gap-2.5">
                              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-[var(--fb-border-strong)] bg-[var(--fb-surface)] text-[var(--fb-accent)] shadow-[var(--fb-shadow-sm)] transition-colors">
                                <ChevronRight
                                  className={`h-3.5 w-3.5 transition-transform duration-200 ease-out ${
                                    isExpanded ? 'rotate-90' : ''
                                  }`}
                                />
                              </span>

                              <span className="truncate text-[14px] font-bold text-[var(--fb-text)]">
                                {cust.customerName}
                              </span>

                              {profile?.address && (
                                <span className="hidden items-center gap-0.5 rounded-full border border-[var(--fb-border)] bg-[var(--fb-surface)] px-1.5 py-0.5 text-[10.5px] font-medium text-[var(--fb-text-muted)] sm:inline-flex">
                                  <MapPin className="h-2.5 w-2.5 text-[var(--fb-accent)]" />
                                  <span className="max-w-[140px] truncate">{profile.address}</span>
                                </span>
                              )}

                              <span className="rounded-full border border-[var(--fb-border)] bg-[var(--fb-surface)] px-2 py-0.5 text-[11.5px] font-semibold tabular-nums text-[var(--fb-text-secondary)]">
                                {cust.visitCount} {cust.visitCount === 1 ? 'visit' : 'visits'}
                              </span>

                              <span className="rounded-full bg-[var(--fb-surface-hover)] px-2 py-0.5 text-[11.5px] font-medium tabular-nums text-[var(--fb-text-muted)]">
                                {cust.records.length} {cust.records.length === 1 ? 'item' : 'items'}
                              </span>

                              {cust.pendingAmount > 0 ? (
                                <span className="rounded border border-[var(--fb-warn-border)] bg-[var(--fb-warn-soft)] px-1.5 py-0.5 text-[10.5px] font-bold tabular-nums text-[var(--fb-warn)]">
                                  Pending {formatCurrency(cust.pendingAmount, currency)}
                                </span>
                              ) : cust.hasPendingPaymentNote ? (
                                <span className="rounded border border-[var(--fb-warn-border)] bg-[var(--fb-warn-soft)] px-1.5 py-0.5 text-[10.5px] font-bold uppercase tracking-wide text-[var(--fb-warn)]">
                                  Pending
                                </span>
                              ) : null}

                              {cust.extraAmount > 0 && (
                                <span className="rounded border border-[var(--fb-accent-border)] bg-[var(--fb-accent-soft)] px-1.5 py-0.5 text-[10.5px] font-bold tabular-nums text-[var(--fb-accent)]">
                                  Extra {formatCurrency(cust.extraAmount, currency)}
                                </span>
                              )}
                            </div>

                            <div className="flex shrink-0 items-center gap-5 tabular-nums">
                              <span className="text-[12.5px] font-medium text-[var(--fb-text-secondary)]">
                                Qty <strong className="font-bold text-[var(--fb-text)]">{formatQuantity(cust.totalQty)}</strong>
                              </span>
                              <span className="min-w-[100px] text-right text-[14.5px] font-bold text-[var(--fb-accent)]">
                                {formatCurrency(cust.totalAmount, currency)}
                              </span>
                            </div>
                          </div>
                        </td>
                      </tr>

                      {isExpanded &&
                        cust.records.map((record, idx) => renderDataRow(record, idx, false))}
                    </Fragment>
                  );
                })
              : records.map((record, idx) => renderDataRow(record, idx, false))}
        </tbody>
      </table>
    </div>
  );
}
