import { useMemo, useRef, useState } from 'react';
import {
  ArrowUpDown,
  ArrowUpRight,
  ChevronRight,
  MapPin,
  Pencil,
  Search,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import type { CurrencyCode, CustomerSummaryRow } from '../types';
import { formatCurrency, formatDisplayDate, formatQuantity, roundMoney } from '../utils/format';

type SortKey =
  | 'customerName'
  | 'totalTransactions'
  | 'totalQuantity'
  | 'totalAmount'
  | 'pendingAmount'
  | 'extraAmount'
  | 'lastTransactionDate';

interface CustomerSummaryViewProps {
  customers: CustomerSummaryRow[];
  currency: CurrencyCode;
  onSelectCustomer: (customerName: string) => void;
  onJumpToTransaction: (customerName: string, date: string) => void;
  onEditCustomer: (customerName: string) => void;
  onDeleteCustomer: (customerName: string) => void;
}

export function CustomerSummaryView({
  customers,
  currency,
  onSelectCustomer,
  onJumpToTransaction,
  onEditCustomer,
  onDeleteCustomer,
}: CustomerSummaryViewProps) {
  const [query, setQuery] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('totalAmount');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const searchInputRef = useRef<HTMLInputElement>(null);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'customerName' ? 'asc' : 'desc');
    }
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? customers.filter(
          (c) =>
            c.customerName.toLowerCase().includes(q) ||
            (c.address && c.address.toLowerCase().includes(q)) ||
            (c.referencePerson && c.referencePerson.toLowerCase().includes(q)),
        )
      : customers.slice();
    list.sort((a, b) => {
      const mul = sortDir === 'asc' ? 1 : -1;
      if (sortKey === 'customerName' || sortKey === 'lastTransactionDate') {
        return a[sortKey].localeCompare(b[sortKey]) * mul;
      }
      return (a[sortKey] - b[sortKey]) * mul;
    });
    return list;
  }, [customers, query, sortKey, sortDir]);

  const totals = useMemo(() => {
    let txns = 0;
    let qty = 0;
    let amount = 0;
    let pending = 0;
    let extra = 0;
    for (const c of filtered) {
      txns += c.totalTransactions;
      qty += c.totalQuantity;
      amount += c.totalAmount;
      pending += c.pendingAmount || 0;
      extra += c.extraAmount || 0;
    }
    return {
      txns,
      qty,
      amount: roundMoney(amount),
      pending: roundMoney(pending),
      extra: roundMoney(extra),
    };
  }, [filtered]);

  const sortHeader = (label: string, key: SortKey, alignRight = false) => (
    <button
      type="button"
      onClick={() => toggleSort(key)}
      className={`fb-focus inline-flex items-center gap-1 font-bold uppercase tracking-wider text-[11.5px] ${
        sortKey === key ? 'text-[var(--fb-accent)]' : 'text-[var(--fb-text-secondary)] hover:text-[var(--fb-text)]'
      } ${alignRight ? 'ml-auto' : ''}`}
    >
      <span>{label}</span>
      <ArrowUpDown className="h-3 w-3 opacity-70" />
    </button>
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Toolbar */}
      <div className="fb-glass-toolbar flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-[var(--fb-border)] px-4 py-3">
        <div>
          <h2 className="text-[15.5px] font-bold text-[var(--fb-text)]">
            Customer Summary
          </h2>
          <p className="text-[12.5px] text-[var(--fb-text-muted)]">
            Click any customer row to inspect their complete ledger history.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="fb-glass-pill hidden items-center gap-4 rounded-full border border-[var(--fb-glass-outer-border)] px-3.5 py-1.5 text-[12.5px] md:flex">
            <span>
              <span className="text-[var(--fb-text-muted)]">Customers:</span>{' '}
              <strong className="tabular-nums text-[var(--fb-text)]">{filtered.length}</strong>
            </span>
            <span className="h-3.5 w-px bg-[var(--fb-border)]" />
            <span>
              <span className="text-[var(--fb-text-muted)]">Transactions:</span>{' '}
              <strong className="tabular-nums text-[var(--fb-text)]">{totals.txns}</strong>
            </span>
            <span className="h-3.5 w-px bg-[var(--fb-border)]" />
            <span>
              <span className="text-[var(--fb-text-muted)]">Revenue:</span>{' '}
              <strong className="tabular-nums text-[var(--fb-accent)]">
                {formatCurrency(totals.amount, currency)}
              </strong>
            </span>
          </div>

          <div className="relative w-full sm:w-[210px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--fb-text-muted)]" />
            <input
              ref={searchInputRef}
              type="text"
              aria-label="Filter customers"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search"
              className="fb-ios-search-field h-8.5 w-full rounded-full pl-8.5 pr-8 text-[13px] text-[var(--fb-text)] placeholder:text-[var(--fb-text-muted)]"
            />
            {query && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => {
                  setQuery('');
                  searchInputRef.current?.focus();
                }}
                className="fb-focus absolute right-2 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full bg-[var(--fb-text-muted)]/22 text-[var(--fb-text-secondary)] transition-colors hover:bg-[var(--fb-text-muted)]/35 hover:text-[var(--fb-text)]"
              >
                <X className="h-3 w-3 stroke-[2.2]" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Table (desktop) & Zero-horizontal-scroll cards (mobile) */}
      <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden bg-[var(--fb-surface)]/88 backdrop-blur-sm">
        {filtered.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center px-6 py-16 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl border border-[var(--fb-border)] bg-[var(--fb-surface-muted)] text-[var(--fb-text-muted)]">
              <Users className="h-6 w-6" />
            </div>
            <p className="text-[14.5px] font-semibold text-[var(--fb-text)]">
              No customers yet
            </p>
            <p className="mt-1 text-[13px] text-[var(--fb-text-secondary)]">
              Add entries on the Ledger tab to see per-customer totals here.
            </p>
          </div>
        ) : (
          <>
          {/* Mobile iOS Card List (vertical scroll only) */}
          <div className="space-y-2 p-2.5 md:hidden">
            {filtered.map((customer) => (
              <div
                key={customer.customerName}
                role="button"
                tabIndex={0}
                onClick={() => onSelectCustomer(customer.customerName)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectCustomer(customer.customerName);
                  }
                }}
                className="fb-glass-card rounded-2xl border border-[var(--fb-glass-outer-border)] px-3.5 py-3 transition-transform active:scale-[0.985]"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[14.5px] font-semibold text-[var(--fb-text)]">
                      {customer.customerName}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      {customer.address && (
                        <span className="inline-flex max-w-full items-center gap-1 rounded-full border border-[var(--fb-border)] bg-[var(--fb-surface-muted)]/85 px-2 py-0.5 text-[11px] font-medium text-[var(--fb-text-secondary)]">
                          <MapPin className="h-2.5 w-2.5 shrink-0 text-[var(--fb-accent)]" />
                          <span className="truncate">{customer.address}</span>
                        </span>
                      )}
                      {customer.referencePerson && (
                        <span className="inline-flex max-w-full items-center gap-1 rounded-full border border-[var(--fb-accent-border)] bg-[var(--fb-accent-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--fb-accent)]">
                          <UserCheck className="h-2.5 w-2.5 shrink-0" />
                          <span className="truncate">Ref: {customer.referencePerson}</span>
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="tabular-nums text-[15px] font-bold text-[var(--fb-accent)]">
                      {formatCurrency(customer.totalAmount, currency)}
                    </div>
                    <div className="mt-0.5 tabular-nums text-[11px] text-[var(--fb-text-muted)]">
                      {customer.totalTransactions} txns · {formatQuantity(customer.totalQuantity)} qty
                    </div>
                  </div>
                </div>

                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--fb-border-subtle)] pt-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {customer.pendingAmount > 0 ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onJumpToTransaction(
                            customer.customerName,
                            customer.pendingDate || customer.lastTransactionDate,
                          );
                        }}
                        className="inline-flex items-center gap-0.5 rounded-full border border-[var(--fb-warn-border)] bg-[var(--fb-warn-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--fb-warn)]"
                      >
                        <span>{formatCurrency(customer.pendingAmount, currency)}</span>
                        <ArrowUpRight className="h-2.5 w-2.5" />
                      </button>
                    ) : customer.hasPendingNote && customer.pendingDate ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onJumpToTransaction(customer.customerName, customer.pendingDate!);
                        }}
                        className="inline-flex items-center gap-0.5 rounded-full border border-[var(--fb-warn-border)] bg-[var(--fb-warn-soft)] px-2 py-0.5 text-[10.5px] font-bold uppercase tracking-wide text-[var(--fb-warn)]"
                      >
                        <span>Pending</span>
                        <ArrowUpRight className="h-2.5 w-2.5" />
                      </button>
                    ) : null}
                    {customer.extraAmount > 0 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onJumpToTransaction(
                            customer.customerName,
                            customer.extraDate || customer.lastTransactionDate,
                          );
                        }}
                        className="inline-flex items-center gap-0.5 rounded-full border border-[var(--fb-accent-border)] bg-[var(--fb-accent-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--fb-accent)]"
                      >
                        <span>+{formatCurrency(customer.extraAmount, currency)}</span>
                        <ArrowUpRight className="h-2.5 w-2.5" />
                      </button>
                    )}
                    {customer.lastTransactionDate && (
                      <span className="tabular-nums text-[11px] text-[var(--fb-text-muted)]">
                        {formatDisplayDate(customer.lastTransactionDate)}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      aria-label={`Edit details for ${customer.customerName}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onEditCustomer(customer.customerName);
                      }}
                      className="rounded-full p-1.5 text-[var(--fb-text-muted)] hover:bg-[var(--fb-surface-active)] hover:text-[var(--fb-accent)]"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${customer.customerName}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteCustomer(customer.customerName);
                      }}
                      className="rounded-full p-1.5 text-[var(--fb-text-muted)] hover:bg-[var(--fb-danger-soft)] hover:text-[var(--fb-danger)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                    <ChevronRight className="h-4 w-4 text-[var(--fb-text-muted)]" />
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="hidden overflow-x-auto md:block">
          <table className="w-full min-w-[920px] border-collapse text-left">
            <thead className="sticky top-0 z-10 bg-[var(--fb-surface-muted)]/92 backdrop-blur-md">
              <tr>
                <th className="border-b border-r border-[var(--fb-border)] px-4 py-2.5">
                  {sortHeader('Customer & Address', 'customerName')}
                </th>
                <th className="w-[100px] border-b border-r border-[var(--fb-border)] px-3 py-2.5 text-right">
                  {sortHeader('Txns', 'totalTransactions', true)}
                </th>
                <th className="w-[100px] border-b border-r border-[var(--fb-border)] px-3 py-2.5 text-right">
                  {sortHeader('Qty', 'totalQuantity', true)}
                </th>
                <th className="w-[140px] border-b border-r border-[var(--fb-border)] px-3 py-2.5 text-right">
                  {sortHeader('Total Amount', 'totalAmount', true)}
                </th>
                <th className="w-[130px] border-b border-r border-[var(--fb-border)] px-3 py-2.5 text-right">
                  {sortHeader('Pending', 'pendingAmount', true)}
                </th>
                <th className="w-[130px] border-b border-r border-[var(--fb-border)] px-3 py-2.5 text-right">
                  {sortHeader('Extra', 'extraAmount', true)}
                </th>
                <th className="w-[135px] border-b border-r border-[var(--fb-border)] px-3 py-2.5">
                  {sortHeader('Last Date', 'lastTransactionDate')}
                </th>
                <th className="w-[96px] border-b border-[var(--fb-border)] px-2 py-2.5" />
              </tr>
            </thead>
            <tbody className="text-[14px]">
              {filtered.map((customer, idx) => (
                <tr
                  key={customer.customerName}
                  role="button"
                  tabIndex={0}
                  onClick={() => onSelectCustomer(customer.customerName)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectCustomer(customer.customerName);
                    }
                  }}
                  className={`fb-focus cursor-pointer transition-colors ${
                    idx % 2 === 1
                      ? 'bg-[var(--fb-table-stripe)] hover:bg-[var(--fb-accent-soft)]'
                      : 'bg-[var(--fb-surface)] hover:bg-[var(--fb-accent-soft)]'
                  }`}
                >
                  <td className="border-b border-r border-[var(--fb-border-subtle)] px-4 py-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-[var(--fb-text)]">
                        {customer.customerName}
                      </span>
                      {customer.address && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-[var(--fb-border)] bg-[var(--fb-surface-muted)]/85 px-2.5 py-0.5 text-[11.5px] font-medium text-[var(--fb-text-secondary)] backdrop-blur-sm">
                          <MapPin className="h-3 w-3 shrink-0 text-[var(--fb-accent)]" />
                          <span className="max-w-[180px] truncate">{customer.address}</span>
                        </span>
                      )}
                      {customer.referencePerson && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-[var(--fb-accent-border)] bg-[var(--fb-accent-soft)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--fb-accent)]">
                          <UserCheck className="h-3 w-3 shrink-0" />
                          <span className="max-w-[150px] truncate">Ref: {customer.referencePerson}</span>
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="border-b border-r border-[var(--fb-border-subtle)] px-3 py-2.5 text-right tabular-nums text-[var(--fb-text-secondary)]">
                    {customer.totalTransactions}
                  </td>
                  <td className="border-b border-r border-[var(--fb-border-subtle)] px-3 py-2.5 text-right tabular-nums text-[var(--fb-text-secondary)]">
                    {formatQuantity(customer.totalQuantity)}
                  </td>
                  <td className="border-b border-r border-[var(--fb-border-subtle)] px-3 py-2.5 text-right tabular-nums font-bold text-[var(--fb-accent)]">
                    {formatCurrency(customer.totalAmount, currency)}
                  </td>
                  <td className="border-b border-r border-[var(--fb-border-subtle)] px-3 py-2.5 text-right tabular-nums">
                    {customer.pendingAmount > 0 ? (
                      <button
                        type="button"
                        title={
                          customer.pendingDate
                            ? `Jump to ${customer.customerName} on ${formatDisplayDate(customer.pendingDate)}`
                            : `View ${customer.customerName} entries`
                        }
                        onClick={(e) => {
                          e.stopPropagation();
                          onJumpToTransaction(
                            customer.customerName,
                            customer.pendingDate || customer.lastTransactionDate,
                          );
                        }}
                        className="fb-focus inline-flex items-center gap-1 rounded-full border border-[var(--fb-warn-border)] bg-[var(--fb-warn-soft)] px-2.5 py-0.5 text-[11.5px] font-semibold text-[var(--fb-warn)] backdrop-blur-sm transition-[opacity,transform] duration-150 hover:opacity-90 active:scale-[0.96]"
                      >
                        <span>{formatCurrency(customer.pendingAmount, currency)}</span>
                        <ArrowUpRight className="h-3 w-3 shrink-0" />
                      </button>
                    ) : customer.hasPendingNote && customer.pendingDate ? (
                      <button
                        type="button"
                        title={`Jump to pending entry on ${formatDisplayDate(customer.pendingDate)}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onJumpToTransaction(customer.customerName, customer.pendingDate!);
                        }}
                        className="fb-focus inline-flex items-center gap-1 rounded-full border border-[var(--fb-warn-border)] bg-[var(--fb-warn-soft)] px-2.5 py-0.5 text-[10.5px] font-bold uppercase tracking-wide text-[var(--fb-warn)] backdrop-blur-sm transition-[opacity,transform] duration-150 hover:opacity-90 active:scale-[0.96]"
                      >
                        <span>Pending</span>
                        <ArrowUpRight className="h-3 w-3 shrink-0" />
                      </button>
                    ) : (
                      <span className="text-[12.5px] text-[var(--fb-text-muted)]">—</span>
                    )}
                  </td>
                  <td className="border-b border-r border-[var(--fb-border-subtle)] px-3 py-2.5 text-right tabular-nums">
                    {customer.extraAmount > 0 ? (
                      <button
                        type="button"
                        title={
                          customer.extraDate
                            ? `Jump to ${customer.customerName} on ${formatDisplayDate(customer.extraDate)}`
                            : `View ${customer.customerName} entries`
                        }
                        onClick={(e) => {
                          e.stopPropagation();
                          onJumpToTransaction(
                            customer.customerName,
                            customer.extraDate || customer.lastTransactionDate,
                          );
                        }}
                        className="fb-focus inline-flex items-center gap-1 rounded-full border border-[var(--fb-accent-border)] bg-[var(--fb-accent-soft)] px-2.5 py-0.5 text-[11.5px] font-semibold text-[var(--fb-accent)] backdrop-blur-sm transition-[opacity,transform] duration-150 hover:opacity-90 active:scale-[0.96]"
                      >
                        <span>{formatCurrency(customer.extraAmount, currency)}</span>
                        <ArrowUpRight className="h-3 w-3 shrink-0" />
                      </button>
                    ) : (
                      <span className="text-[12.5px] text-[var(--fb-text-muted)]">—</span>
                    )}
                  </td>
                  <td className="border-b border-r border-[var(--fb-border-subtle)] px-3 py-2.5 tabular-nums text-[13px] text-[var(--fb-text-secondary)]">
                    {customer.lastTransactionDate
                      ? formatDisplayDate(customer.lastTransactionDate)
                      : '—'}
                  </td>
                  <td className="w-[96px] border-b border-[var(--fb-border-subtle)] px-2 py-2 text-center text-[var(--fb-text-muted)]">
                    <div className="flex items-center justify-center gap-0.5">
                      <button
                        type="button"
                        title={`Edit address, pending & extra for ${customer.customerName}`}
                        aria-label={`Edit details for ${customer.customerName}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onEditCustomer(customer.customerName);
                        }}
                        className="fb-focus rounded-full p-1.5 text-[var(--fb-text-muted)] transition-colors hover:bg-[var(--fb-surface-active)] hover:text-[var(--fb-accent)]"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        title={`Delete all entries for ${customer.customerName}`}
                        aria-label={`Delete ${customer.customerName}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteCustomer(customer.customerName);
                        }}
                        className="fb-focus rounded-full p-1.5 text-[var(--fb-text-muted)] transition-colors hover:bg-[var(--fb-danger-soft)] hover:text-[var(--fb-danger)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                      <ChevronRight className="h-4 w-4" />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
          </>
        )}
      </div>

      {/* Bottom Sticky Summary Bar */}
      <footer className="fb-glass-chrome flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-[var(--fb-glass-outer-border)] px-3 py-2 sm:h-12 sm:flex-nowrap sm:px-4 sm:py-0">
        <span className="text-[12.5px] font-medium text-[var(--fb-text-secondary)] tabular-nums sm:text-[13px]">
          <strong className="font-bold text-[var(--fb-text)]">{filtered.length}</strong>{' '}
          {filtered.length === 1 ? 'customer' : 'customers'}
        </span>
        <div className="flex items-center gap-3 sm:gap-5">
          {totals.pending > 0 && (
            <>
              <div className="hidden items-baseline gap-2 sm:flex">
                <span className="text-[11.5px] font-semibold uppercase tracking-wide text-[var(--fb-warn)]">
                  Pending
                </span>
                <span className="tabular-nums text-[15.5px] font-bold text-[var(--fb-warn)]">
                  {formatCurrency(totals.pending, currency)}
                </span>
              </div>
              <div className="hidden h-5 w-px bg-[var(--fb-border)] sm:block" />
            </>
          )}
          {totals.extra > 0 && (
            <>
              <div className="hidden items-baseline gap-2 sm:flex">
                <span className="text-[11.5px] font-semibold uppercase tracking-wide text-[var(--fb-accent)]">
                  Extra
                </span>
                <span className="tabular-nums text-[15.5px] font-bold text-[var(--fb-accent)]">
                  {formatCurrency(totals.extra, currency)}
                </span>
              </div>
              <div className="hidden h-5 w-px bg-[var(--fb-border)] sm:block" />
            </>
          )}
          <div className="flex items-baseline gap-1.5 sm:gap-2">
            <span className="text-[10.5px] font-semibold uppercase tracking-wide text-[var(--fb-text-muted)] sm:text-[11.5px]">
              Qty
            </span>
            <span className="tabular-nums text-[13.5px] font-bold text-[var(--fb-text)] sm:text-[15.5px]">
              {formatQuantity(totals.qty)}
            </span>
          </div>
          <div className="h-4 w-px bg-[var(--fb-border)] sm:h-5" />
          <div className="flex items-baseline gap-1.5 sm:gap-2.5">
            <span className="text-[10.5px] font-semibold uppercase tracking-wide text-[var(--fb-text-muted)] sm:text-[11.5px]">
              Total
            </span>
            <span className="tabular-nums text-[15px] font-bold tracking-tight text-[var(--fb-accent)] sm:text-[19px]">
              {formatCurrency(totals.amount, currency)}
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}
