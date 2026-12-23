import { useEffect, useRef, useState } from 'react';
import {
  Check,
  MapPin,
  Plus,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import type { CurrencyCode, CustomerProfile, NewRecordInput } from '../types';
import { formatCurrency, getCurrencySymbol, getTodayIso, roundMoney } from '../utils/format';
import { AutocompleteInput } from './AutocompleteInput';
import { SheetFrame } from './SheetFrame';

interface DraftItemRow {
  rowId: string;
  itemName: string;
  quantity: string;
  unitPrice: string;
  notes: string;
}

function createEmptyItemRow(): DraftItemRow {
  return {
    rowId: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    itemName: '',
    quantity: '1',
    unitPrice: '',
    notes: '',
  };
}

interface AddEntryModalProps {
  currency: CurrencyCode;
  customerSuggestions: string[];
  customerProfiles: Record<string, CustomerProfile>;
  itemSuggestions: string[];
  lastPriceByItem: Map<string, number>;
  lastCustomer: string | null;
  onAddBatch: (payload: {
    records: NewRecordInput[];
    customerProfile?: {
      name: string;
      address: string;
      referencePerson: string;
      pendingAmount: number;
      extraAmount: number;
    };
  }) => Promise<void>;
  onClose: () => void;
}

export function AddEntryModal({
  currency,
  customerSuggestions,
  customerProfiles,
  itemSuggestions,
  lastPriceByItem,
  lastCustomer,
  onAddBatch,
  onClose,
}: AddEntryModalProps) {
  const [date, setDate] = useState(getTodayIso);
  const [customerName, setCustomerName] = useState('');
  const [address, setAddress] = useState('');
  const [referencePerson, setReferencePerson] = useState('');
  const [pendingInput, setPendingInput] = useState('');
  const [extraInput, setExtraInput] = useState('');
  const [visitNote, setVisitNote] = useState('');
  const [items, setItems] = useState<DraftItemRow[]>(() => [createEmptyItemRow()]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const customerInputRef = useRef<HTMLInputElement>(null);
  const lastLoadedProfileKeyRef = useRef<string>('');
  const itemRefs = useRef<Map<string, HTMLInputElement | null>>(new Map());
  const qtyRefs = useRef<Map<string, HTMLInputElement | null>>(new Map());
  const pendingFocusRowIdRef = useRef<string | null>(null);

  const sym = getCurrencySymbol(currency);

  useEffect(() => {
    requestAnimationFrame(() => customerInputRef.current?.focus());
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    const targetId = pendingFocusRowIdRef.current;
    if (targetId) {
      pendingFocusRowIdRef.current = null;
      itemRefs.current.get(targetId)?.focus();
    }
  }, [items]);

  const applyCustomerProfileIfFound = (rawName: string) => {
    const key = rawName.trim().toLowerCase();
    if (!key) {
      lastLoadedProfileKeyRef.current = '';
      setAddress('');
      setReferencePerson('');
      setPendingInput('');
      setExtraInput('');
      return;
    }
    if (key === lastLoadedProfileKeyRef.current) return;
    const saved = customerProfiles[key];
    if (saved) {
      lastLoadedProfileKeyRef.current = key;
      setAddress(saved.address || '');
      setReferencePerson(saved.referencePerson || '');
      setPendingInput(saved.pendingAmount > 0 ? String(saved.pendingAmount) : '');
      setExtraInput(saved.extraAmount > 0 ? String(saved.extraAmount) : '');
    } else if (lastLoadedProfileKeyRef.current && lastLoadedProfileKeyRef.current !== key) {
      lastLoadedProfileKeyRef.current = '';
      setAddress('');
      setReferencePerson('');
      setPendingInput('');
      setExtraInput('');
    }
  };

  const handleCustomerPick = (selected: string) => {
    setCustomerName(selected);
    const key = selected.trim().toLowerCase();
    const saved = customerProfiles[key];
    lastLoadedProfileKeyRef.current = saved ? key : '';
    setAddress(saved?.address || '');
    setReferencePerson(saved?.referencePerson || '');
    setPendingInput(saved && saved.pendingAmount > 0 ? String(saved.pendingAmount) : '');
    setExtraInput(saved && saved.extraAmount > 0 ? String(saved.extraAmount) : '');
    requestAnimationFrame(() => itemRefs.current.get(items[0]?.rowId || '')?.focus());
  };

  const updateItemRow = (rowId: string, patch: Partial<DraftItemRow>) => {
    setItems((prev) => prev.map((row) => (row.rowId === rowId ? { ...row, ...patch } : row)));
    if (error) setError(null);
  };

  const addAnotherItemRow = () => {
    const nextRow = createEmptyItemRow();
    pendingFocusRowIdRef.current = nextRow.rowId;
    setItems((prev) => [...prev, nextRow]);
  };

  const removeItemRow = (rowId: string) => {
    setItems((prev) => (prev.length <= 1 ? [createEmptyItemRow()] : prev.filter((r) => r.rowId !== rowId)));
  };

  const handleItemSuggestionPick = (rowId: string, currentPrice: string, selectedItem: string) => {
    const rememberedPrice = lastPriceByItem.get(selectedItem.toLowerCase());
    if (rememberedPrice !== undefined && !currentPrice) {
      updateItemRow(rowId, { unitPrice: String(rememberedPrice) });
    }
    requestAnimationFrame(() => qtyRefs.current.get(rowId)?.select());
  };

  const computeRowTotal = (row: DraftItemRow): number => {
    const q = Number(row.quantity);
    const p = Number(row.unitPrice);
    if (!Number.isFinite(q) || !Number.isFinite(p) || q < 0 || p < 0) return 0;
    return roundMoney(q * p);
  };

  const grandTotal = roundMoney(items.reduce((sum, row) => sum + computeRowTotal(row), 0));
  const filledItemCount = items.filter((r) => r.itemName.trim() !== '').length;

  const handleSubmit = async () => {
    if (submitting) return;

    const cleanCustomer = customerName.trim();
    const pendingNum = pendingInput.trim() === '' ? 0 : Number(pendingInput);
    const extraNum = extraInput.trim() === '' ? 0 : Number(extraInput);

    if (!Number.isFinite(pendingNum) || pendingNum < 0) {
      setError('Pending amount cannot be negative.');
      return;
    }
    if (!Number.isFinite(extraNum) || extraNum < 0) {
      setError('Extra amount cannot be negative.');
      return;
    }

    const nonBlankRows = items.filter((r) => r.itemName.trim() !== '');
    if (nonBlankRows.length === 0) {
      setError('Enter at least one item name.');
      itemRefs.current.get(items[0]?.rowId || '')?.focus();
      return;
    }

    const safePending = roundMoney(pendingNum);
    const safeExtra = roundMoney(extraNum);

    const recordsToAdd: NewRecordInput[] = [];
    for (let i = 0; i < nonBlankRows.length; i += 1) {
      const row = nonBlankRows[i];
      const q = row.quantity.trim() === '' ? 1 : Number(row.quantity);
      const p = row.unitPrice.trim() === '' ? 0 : Number(row.unitPrice);
      if (!Number.isFinite(q) || q <= 0) {
        setError(`Quantity for "${row.itemName.trim()}" must be greater than 0.`);
        qtyRefs.current.get(row.rowId)?.focus();
        return;
      }
      if (!Number.isFinite(p) || p < 0) {
        setError(`Unit price for "${row.itemName.trim()}" cannot be negative.`);
        return;
      }
      let finalNote = row.notes.trim();
      // Attach customer/visit note + pending/extra tags to the last item row of this visit
      // so they appear cleanly on THIS exact date & customer visit without repeating on every item
      if (i === nonBlankRows.length - 1) {
        const extraTags: string[] = [];
        const cleanVisitNote = visitNote.trim();
        if (cleanVisitNote) {
          extraTags.push(cleanVisitNote);
        }
        if (safePending > 0 && !/\bpending\b|\bpendi\b/i.test(`${finalNote} ${cleanVisitNote}`)) {
          extraTags.push(`${safePending} pending`);
        }
        if (safeExtra > 0 && !/\bextra\b|\badv(ance)?\b/i.test(`${finalNote} ${cleanVisitNote}`)) {
          extraTags.push(`${safeExtra} extra`);
        }
        if (extraTags.length > 0) {
          finalNote = [finalNote, ...extraTags].filter(Boolean).join(' • ');
        }
      }
      recordsToAdd.push({
        date: date || getTodayIso(),
        customer_name: cleanCustomer || 'Walk-in Customer',
        item_name: row.itemName.trim(),
        quantity: q,
        unit_price: p,
        notes: finalNote,
      });
    }

    const customerKey = (cleanCustomer || 'Walk-in Customer').toLowerCase();
    const existingProfile = customerProfiles[customerKey];
    const cleanAddr = address.trim();
    const cleanRef = referencePerson.trim();
    const profileChanged =
      !existingProfile
        ? cleanAddr !== '' || cleanRef !== '' || safePending > 0 || safeExtra > 0
        : existingProfile.address !== cleanAddr ||
          (existingProfile.referencePerson || '') !== cleanRef ||
          existingProfile.pendingAmount !== safePending ||
          existingProfile.extraAmount !== safeExtra;

    setError(null);
    setSubmitting(true);
    try {
      await onAddBatch({
        records: recordsToAdd,
        customerProfile:
          cleanCustomer && profileChanged
            ? {
                name: cleanCustomer,
                address: cleanAddr,
                referencePerson: cleanRef,
                pendingAmount: safePending,
                extraAmount: safeExtra,
              }
            : undefined,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save entries.');
    } finally {
      setSubmitting(false);
    }
  };

  const inputBase =
    'fb-input h-9 w-full rounded-lg border border-[var(--fb-border)] bg-[var(--fb-surface)] px-2.5 text-[13px] text-[var(--fb-text)] placeholder:text-[var(--fb-text-muted)] transition-colors';

  const cellInput =
    'h-9 w-full rounded-md border border-transparent bg-transparent px-2 text-[13px] text-[var(--fb-text)] placeholder:text-[var(--fb-text-muted)] transition-colors hover:bg-[var(--fb-surface)]/50 focus:border-[var(--fb-accent-border)] focus:bg-[var(--fb-surface)] focus:outline-none';

  return (
    <SheetFrame
      ariaLabelledBy="add-entry-modal-title"
      maxWidthClass="max-w-4xl"
      onClose={onClose}
    >
        {/* Clean header without top accent border */}
        <div className="flex shrink-0 items-center justify-between border-b border-[var(--fb-border-subtle)] px-5 pb-3.5 pt-2">
          <div>
            <h2
              id="add-entry-modal-title"
              className="text-[16px] font-semibold tracking-tight text-[var(--fb-text)]"
            >
              New Customer Entry
            </h2>
            <p className="mt-0.5 text-[12px] text-[var(--fb-text-muted)]">
              Record one or multiple items for a visit — saved details auto-fill
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close new entry popup"
            className="fb-focus rounded-full p-1.5 text-[var(--fb-text-muted)] transition-colors hover:bg-[var(--fb-surface-hover)] hover:text-[var(--fb-text)]"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSubmit();
          }}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
              e.preventDefault();
              void handleSubmit();
            }
          }}
          className="flex min-h-0 flex-1 flex-col"
        >
          <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
            {/* Grouped Section 1: Customer Details */}
            <div className="rounded-xl border border-[var(--fb-border)] bg-[var(--fb-surface-muted)]/50 p-4">
              <div className="mb-3 flex items-center justify-between">
                <span className="text-[11.5px] font-medium text-[var(--fb-text-muted)]">
                  Customer details
                </span>
                {!customerName && lastCustomer && (
                  <button
                    type="button"
                    onClick={() => handleCustomerPick(lastCustomer)}
                    className="fb-focus text-[11.5px] font-medium text-[var(--fb-accent)] hover:underline"
                  >
                    Use last ({lastCustomer})
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12">
                <div className="lg:col-span-3">
                  <label
                    htmlFor="ae-date"
                    className="mb-1 block text-[11.5px] font-medium text-[var(--fb-text-secondary)]"
                  >
                    Date
                  </label>
                  <input
                    id="ae-date"
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className={`${inputBase} tabular-nums`}
                  />
                </div>

                <div className="lg:col-span-5">
                  <label
                    htmlFor="ae-customer"
                    className="mb-1 block text-[11.5px] font-medium text-[var(--fb-text-secondary)]"
                  >
                    Customer name
                  </label>
                  <AutocompleteInput
                    id="ae-customer"
                    ariaLabel="Customer Name"
                    inputRef={customerInputRef}
                    value={customerName}
                    onChange={(val) => {
                      setCustomerName(val);
                      applyCustomerProfileIfFound(val);
                    }}
                    suggestions={customerSuggestions}
                    placeholder="e.g. Sharma Traders"
                    className={inputBase}
                    onSelectSuggestion={handleCustomerPick}
                    onEnterKey={() => itemRefs.current.get(items[0]?.rowId || '')?.focus()}
                  />
                </div>

                <div className="lg:col-span-2">
                  <label
                    htmlFor="ae-pending"
                    className="mb-1 block text-right text-[11.5px] font-medium text-[var(--fb-warn)]"
                  >
                    Pending ({sym})
                  </label>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[12px] font-medium text-[var(--fb-text-muted)]">
                      {sym}
                    </span>
                    <input
                      id="ae-pending"
                      type="number"
                      inputMode="decimal"
                      step="any"
                      min="0"
                      value={pendingInput}
                      onChange={(e) => setPendingInput(e.target.value)}
                      onFocus={(e) => e.target.select()}
                      placeholder="0.00"
                      className={`${inputBase} pl-6 text-right font-medium tabular-nums`}
                    />
                  </div>
                </div>

                <div className="lg:col-span-2">
                  <label
                    htmlFor="ae-extra"
                    className="mb-1 block text-right text-[11.5px] font-medium text-[var(--fb-accent)]"
                  >
                    Extra ({sym})
                  </label>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[12px] font-medium text-[var(--fb-text-muted)]">
                      {sym}
                    </span>
                    <input
                      id="ae-extra"
                      type="number"
                      inputMode="decimal"
                      step="any"
                      min="0"
                      value={extraInput}
                      onChange={(e) => setExtraInput(e.target.value)}
                      onFocus={(e) => e.target.select()}
                      placeholder="0.00"
                      className={`${inputBase} pl-6 text-right font-medium tabular-nums`}
                    />
                  </div>
                </div>

                <div className="lg:col-span-4">
                  <label
                    htmlFor="ae-address"
                    className="mb-1 flex items-center gap-1 text-[11.5px] font-medium text-[var(--fb-text-secondary)]"
                  >
                    <MapPin className="h-3 w-3 text-[var(--fb-text-muted)]" />
                    <span>Address</span>
                  </label>
                  <input
                    id="ae-address"
                    type="text"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Area / City / Market"
                    className={inputBase}
                  />
                </div>

                <div className="lg:col-span-4">
                  <label
                    htmlFor="ae-reference"
                    className="mb-1 flex items-center gap-1 text-[11.5px] font-medium text-[var(--fb-text-secondary)]"
                  >
                    <UserCheck className="h-3 w-3 text-[var(--fb-text-muted)]" />
                    <span>Reference person</span>
                  </label>
                  <input
                    id="ae-reference"
                    type="text"
                    value={referencePerson}
                    onChange={(e) => setReferencePerson(e.target.value)}
                    placeholder="e.g. Dr. Verma"
                    className={inputBase}
                  />
                </div>

                <div className="sm:col-span-2 lg:col-span-4">
                  <label
                    htmlFor="ae-visit-note"
                    className="mb-1 block text-[11.5px] font-medium text-[var(--fb-text-secondary)]"
                  >
                    Visit note
                  </label>
                  <input
                    id="ae-visit-note"
                    type="text"
                    value={visitNote}
                    onChange={(e) => setVisitNote(e.target.value)}
                    placeholder="Phone #, follow-up, UPI ref"
                    className={inputBase}
                  />
                </div>
              </div>
            </div>

            {/* Grouped Section 2: Unified Line-Items Table */}
            <div className="overflow-hidden rounded-xl border border-[var(--fb-border)] bg-[var(--fb-surface)]/70">
              <div className="hidden items-center gap-2 border-b border-[var(--fb-border-subtle)] bg-[var(--fb-surface-muted)]/75 px-3 py-2 text-[11px] font-medium text-[var(--fb-text-muted)] md:flex">
                <span className="w-6 text-center">#</span>
                <span className="flex-[1.7] px-2">Item name</span>
                <span className="w-[74px] px-2 text-right">Qty</span>
                <span className="w-[116px] px-2 text-right">Unit price ({sym})</span>
                <span className="flex-1 px-2">Notes</span>
                <span className="w-[104px] text-right">Line total</span>
                <span className="w-7" />
              </div>

              <div className="divide-y divide-[var(--fb-border-subtle)]">
                {items.map((row, idx) => (
                  <div
                    key={row.rowId}
                    className="animate-fb-row flex flex-wrap items-center gap-2 px-3 py-1.5 transition-colors hover:bg-[var(--fb-surface-hover)]/50 md:flex-nowrap"
                  >
                    <span className="w-6 shrink-0 text-center text-[12px] font-medium tabular-nums text-[var(--fb-text-muted)]">
                      {idx + 1}
                    </span>

                    <div className="min-w-[170px] flex-[1.7]">
                      <AutocompleteInput
                        id={idx === 0 ? 'ae-item-0' : `ae-item-${row.rowId}`}
                        ariaLabel={`Item name ${idx + 1}`}
                        inputRef={{
                          get current() {
                            return itemRefs.current.get(row.rowId) ?? null;
                          },
                          set current(el: HTMLInputElement | null) {
                            itemRefs.current.set(row.rowId, el);
                          },
                        }}
                        value={row.itemName}
                        onChange={(v) => updateItemRow(row.rowId, { itemName: v })}
                        suggestions={itemSuggestions}
                        placeholder={idx === 0 ? 'Medicine or product name' : 'Another item'}
                        className={cellInput}
                        onSelectSuggestion={(picked) =>
                          handleItemSuggestionPick(row.rowId, row.unitPrice, picked)
                        }
                        onEnterKey={() => {
                          if (idx === items.length - 1 && items.length > 1) {
                            addAnotherItemRow();
                          } else {
                            void handleSubmit();
                          }
                        }}
                      />
                    </div>

                    <div className="w-[74px] shrink-0">
                      <input
                        ref={(el) => {
                          qtyRefs.current.set(row.rowId, el);
                        }}
                        aria-label={`Quantity ${idx + 1}`}
                        type="number"
                        inputMode="decimal"
                        step="any"
                        min="0"
                        value={row.quantity}
                        onChange={(e) => updateItemRow(row.rowId, { quantity: e.target.value })}
                        onFocus={(e) => e.target.select()}
                        placeholder="1"
                        className={`${cellInput} text-right tabular-nums`}
                      />
                    </div>

                    <div className="relative w-[116px] shrink-0">
                      <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-[12px] text-[var(--fb-text-muted)]">
                        {sym}
                      </span>
                      <input
                        aria-label={`Unit price ${idx + 1}`}
                        type="number"
                        inputMode="decimal"
                        step="any"
                        min="0"
                        value={row.unitPrice}
                        onChange={(e) => updateItemRow(row.rowId, { unitPrice: e.target.value })}
                        onFocus={(e) => e.target.select()}
                        placeholder="0.00"
                        className={`${cellInput} pl-5 text-right tabular-nums`}
                      />
                    </div>

                    <div className="min-w-[120px] flex-1">
                      <input
                        aria-label={`Notes ${idx + 1}`}
                        type="text"
                        value={row.notes}
                        onChange={(e) => updateItemRow(row.rowId, { notes: e.target.value })}
                        placeholder="Optional"
                        className={cellInput}
                      />
                    </div>

                    <div className="w-[104px] shrink-0 text-right text-[13px] font-semibold tabular-nums text-[var(--fb-text)]">
                      {formatCurrency(computeRowTotal(row), currency)}
                    </div>

                    <div className="flex w-7 shrink-0 justify-center">
                      {items.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeItemRow(row.rowId)}
                          title="Remove item"
                          aria-label={`Remove item ${idx + 1}`}
                          className="fb-focus flex h-7 w-7 items-center justify-center rounded-md text-[var(--fb-text-muted)] transition-colors hover:bg-[var(--fb-danger-soft)] hover:text-[var(--fb-danger)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {/* Subtle full-width dashed Add Another Item button */}
              <div className="border-t border-[var(--fb-border-subtle)] p-2">
                <button
                  type="button"
                  onClick={addAnotherItemRow}
                  className="fb-focus flex h-8.5 w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-[var(--fb-border-strong)] bg-transparent text-[12.5px] font-medium text-[var(--fb-text-secondary)] transition-colors hover:border-[var(--fb-accent-border)] hover:bg-[var(--fb-accent-soft)]/50 hover:text-[var(--fb-accent)]"
                >
                  <Plus className="h-3.5 w-3.5 stroke-[2]" />
                  <span>Add another item</span>
                </button>
              </div>
            </div>

            {error && (
              <p className="text-[13px] font-medium text-[var(--fb-danger)]">{error}</p>
            )}
          </div>

          {/* Modal Footer */}
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-[var(--fb-border-subtle)] bg-[var(--fb-surface-muted)]/60 px-5 py-3">
            <div className="flex items-baseline gap-2.5 rounded-full border border-[var(--fb-border)] bg-[var(--fb-surface)] px-3.5 py-1.5">
              <span className="text-[11.5px] font-medium text-[var(--fb-text-muted)]">
                Bill total
              </span>
              <span className="text-[15px] font-semibold tabular-nums text-[var(--fb-accent)]">
                {formatCurrency(grandTotal, currency)}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="fb-focus h-9 rounded-lg border border-[var(--fb-border)] bg-[var(--fb-surface)] px-4 text-[13px] font-medium text-[var(--fb-text-secondary)] transition-colors hover:bg-[var(--fb-surface-hover)] hover:text-[var(--fb-text)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="fb-btn-primary fb-focus flex h-9 items-center gap-1.5 rounded-lg px-4 text-[13px] font-semibold text-[var(--fb-text-inverse)] disabled:opacity-60"
              >
                <Check className="h-4 w-4 stroke-[2.2]" />
                <span>
                  {submitting
                    ? 'Saving…'
                    : filledItemCount > 1
                      ? `Save All (${filledItemCount} Items)`
                      : 'Save Entry'}
                </span>
              </button>
            </div>
          </div>
        </form>
    </SheetFrame>
  );
}
