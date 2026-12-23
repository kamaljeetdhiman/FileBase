import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowUpDown,
  BarChart3,
  Calendar,
  Check,
  ChevronDown,
  ChevronRight,
  Trash2,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import type { CurrencyCode, MonthlySummaryRow } from '../types';
import {
  formatCompactCurrency,
  formatCurrency,
  formatQuantity,
  roundMoney,
} from '../utils/format';
import {
  IOS_DROPDOWN_EXIT,
  IOS_SPRING_DROPDOWN,
  IOS_TAP_SCALE,
} from '../utils/motion';

function YearDropdown({
  years,
  value,
  onChange,
}: {
  years: string[];
  value: string;
  onChange: (year: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const options = useMemo(() => ['all', ...years], [years]);

  useEffect(() => {
    if (!open) return;
    const idx = Math.max(0, options.indexOf(value));
    setActiveIndex(idx);
    const onPointerDown = (e: PointerEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, options, value]);

  const handleSelect = (yr: string) => {
    onChange(yr);
    window.setTimeout(() => setOpen(false), 55);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!open) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % options.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev - 1 + options.length) % options.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = options[activeIndex];
      if (target !== undefined) handleSelect(target);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
    }
  };

  return (
    <div ref={wrapperRef} className="relative" onKeyDown={handleKeyDown}>
      <motion.button
        id="monthly-year-filter"
        type="button"
        whileTap={IOS_TAP_SCALE}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Filter by year"
        onClick={() => setOpen((prev) => !prev)}
        className={`fb-ios-search-field fb-focus flex h-8.5 min-w-[118px] items-center justify-between gap-2 rounded-full pl-3.5 pr-2.5 text-[12.5px] font-medium ${
          value !== 'all' ? 'text-[var(--fb-accent)]' : 'text-[var(--fb-text)]'
        }`}
      >
        <span className="truncate tabular-nums">
          {value === 'all' ? 'All Years' : value}
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-[var(--fb-text-muted)] transition-transform duration-200 ${
            open ? 'rotate-180 text-[var(--fb-accent)]' : ''
          }`}
        />
      </motion.button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, scale: 0.92, y: -4 }}
            animate={{ opacity: 1, scale: 1, y: 0, transition: IOS_SPRING_DROPDOWN }}
            exit={{ opacity: 0, scale: 0.92, y: -4, transition: IOS_DROPDOWN_EXIT }}
            style={{ transformOrigin: 'top right' }}
            role="listbox"
            aria-label="Years"
            className="fb-ios-popover absolute right-0 top-[calc(100%+6px)] z-[60] flex w-[156px] flex-col overflow-hidden p-1.5"
          >
            {options.map((yr, idx) => {
              const isAll = yr === 'all';
              const selected = value === yr;
              const isFocused = idx === activeIndex;
              return (
                <div key={yr}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={selected}
                    onMouseMove={() => {
                      if (activeIndex !== idx) setActiveIndex(idx);
                    }}
                    onClick={() => handleSelect(yr)}
                    className={`fb-focus flex w-full items-center gap-2.5 rounded-[10px] px-2.5 py-1.5 text-left text-[12.5px] font-medium tabular-nums transition-colors duration-100 active:scale-[0.985] ${
                      selected
                        ? 'bg-[var(--fb-accent-soft)] text-[var(--fb-accent)]'
                        : isFocused
                          ? 'bg-black/[0.05] text-[var(--fb-text)] dark:bg-white/[0.08]'
                          : 'text-[var(--fb-text)] hover:bg-black/[0.05] dark:hover:bg-white/[0.08]'
                    }`}
                  >
                    <span className="flex h-4 w-4 shrink-0 items-center justify-center">
                      {selected ? (
                        <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                      ) : isAll ? (
                        <Calendar className="h-3.5 w-3.5 text-[var(--fb-text-muted)]" />
                      ) : null}
                    </span>
                    <span className="truncate">{isAll ? 'All Years' : yr}</span>
                  </button>
                  {isAll && options.length > 1 && (
                    <div
                      className="mx-2 my-1 h-[0.5px] bg-black/[0.08] dark:bg-white/[0.1]"
                      aria-hidden="true"
                    />
                  )}
                </div>
              );
            })}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

type SortKey = 'monthKey' | 'totalTransactions' | 'uniqueCustomers' | 'totalQuantity' | 'avgBill' | 'totalAmount';

interface MonthlySummaryViewProps {
  months: MonthlySummaryRow[];
  currency: CurrencyCode;
  onSelectMonth: (month: MonthlySummaryRow) => void;
  onDeleteMonth: (month: MonthlySummaryRow) => void;
}

export function MonthlySummaryView({
  months,
  currency,
  onSelectMonth,
  onDeleteMonth,
}: MonthlySummaryViewProps) {
  const [selectedYear, setSelectedYear] = useState<string>('all');
  const [sortKey, setSortKey] = useState<SortKey>('monthKey');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const years = useMemo(() => {
    const set = new Set<string>();
    for (const m of months) set.add(m.year);
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [months]);

  const yearFiltered = useMemo(() => {
    if (selectedYear === 'all') return months;
    return months.filter((m) => m.year === selectedYear);
  }, [months, selectedYear]);

  const sortedRows = useMemo(() => {
    const list = yearFiltered.slice();
    list.sort((a, b) => {
      const mul = sortDir === 'asc' ? 1 : -1;
      if (sortKey === 'monthKey') {
        return a.monthKey.localeCompare(b.monthKey) * mul;
      }
      return (a[sortKey] - b[sortKey]) * mul;
    });
    return list;
  }, [yearFiltered, sortKey, sortDir]);

  // Chart displays up to 12 most recent months chronologically (left -> right)
  const chartMonths = useMemo(() => {
    return yearFiltered
      .slice()
      .sort((a, b) => b.monthKey.localeCompare(a.monthKey))
      .slice(0, 12)
      .reverse();
  }, [yearFiltered]);

  const summary = useMemo(() => {
    let totalBills = 0;
    let totalQty = 0;
    let totalAmount = 0;
    let bestMonth: MonthlySummaryRow | null = null;
    for (const m of yearFiltered) {
      totalBills += m.totalTransactions;
      totalQty += m.totalQuantity;
      totalAmount += m.totalAmount;
      if (!bestMonth || m.totalAmount > bestMonth.totalAmount) {
        bestMonth = m;
      }
    }
    const avgMonthly = yearFiltered.length > 0 ? roundMoney(totalAmount / yearFiltered.length) : 0;
    return {
      totalBills,
      totalQty,
      totalAmount: roundMoney(totalAmount),
      avgMonthly,
      bestMonth,
    };
  }, [yearFiltered]);

  const maxChartAmount = useMemo(() => {
    return chartMonths.reduce((max, m) => Math.max(max, m.totalAmount), 0);
  }, [chartMonths]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('desc');
    }
  };

  const sortHeader = (label: string, key: SortKey, alignRight = false) => (
    <button
      type="button"
      onClick={() => toggleSort(key)}
      className={`fb-focus inline-flex items-center gap-1 text-[11.5px] font-bold uppercase tracking-wider ${
        sortKey === key
          ? 'text-[var(--fb-accent)]'
          : 'text-[var(--fb-text-secondary)] hover:text-[var(--fb-text)]'
      } ${alignRight ? 'ml-auto' : ''}`}
    >
      <span>{label}</span>
      <ArrowUpDown className="h-3 w-3 opacity-70" />
    </button>
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Header Toolbar */}
      <div className="fb-glass-toolbar relative z-20 flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-[var(--fb-border)] px-4 py-3">
        <div>
          <h2 className="text-[15.5px] font-bold text-[var(--fb-text)]">
            Month-wise Sales
          </h2>
          <p className="text-[12.5px] text-[var(--fb-text-muted)]">
            Click any bar or month row to inspect every transaction from that month.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <label
            htmlFor="monthly-year-filter"
            className="text-[12px] font-semibold text-[var(--fb-text-secondary)]"
          >
            Year:
          </label>
          <YearDropdown
            years={years}
            value={selectedYear}
            onChange={setSelectedYear}
          />
        </div>
      </div>

      {yearFiltered.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center bg-[var(--fb-surface)] px-6 py-16 text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl border border-[var(--fb-border)] bg-[var(--fb-surface-muted)] text-[var(--fb-text-muted)]">
            <BarChart3 className="h-6 w-6" />
          </div>
          <p className="text-[15px] font-semibold text-[var(--fb-text)]">
            No monthly sales data yet
          </p>
          <p className="mt-1 text-[13px] text-[var(--fb-text-secondary)]">
            Add entries in the Ledger tab to see automatic month-wise totals and trends.
          </p>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overflow-x-hidden bg-transparent">
          {/* KPI Strip */}
          <div className="grid shrink-0 grid-cols-2 gap-2.5 px-3 pt-3 sm:gap-3 sm:px-4 sm:pt-4 lg:grid-cols-4">
            <div className="fb-glass-card min-w-0 rounded-xl border border-[var(--fb-accent-border)] bg-[var(--fb-accent-soft)] px-3 py-3 sm:px-4 sm:py-3.5">
              <div className="truncate text-[10.5px] font-bold uppercase tracking-wider text-[var(--fb-accent)] opacity-85 sm:text-[11px]">
                {selectedYear === 'all' ? 'Total Sales' : `${selectedYear} Total Sales`}
              </div>
              <div className="mt-1 truncate tabular-nums text-[16.5px] font-bold tracking-tight text-[var(--fb-accent)] sm:text-[21px]">
                {formatCurrency(summary.totalAmount, currency)}
              </div>
            </div>

            <div className="fb-glass-card min-w-0 rounded-xl border border-[var(--fb-glass-outer-border)] px-3 py-3 sm:px-4 sm:py-3.5">
              <div className="truncate text-[10.5px] font-bold uppercase tracking-wider text-[var(--fb-text-muted)] sm:text-[11px]">
                Monthly Avg
              </div>
              <div className="mt-1 truncate tabular-nums text-[16.5px] font-bold tracking-tight text-[var(--fb-text)] sm:text-[21px]">
                {formatCurrency(summary.avgMonthly, currency)}
              </div>
            </div>

            <div className="fb-glass-card min-w-0 rounded-xl border border-[var(--fb-glass-outer-border)] px-3 py-3 sm:px-4 sm:py-3.5">
              <div className="truncate text-[10.5px] font-bold uppercase tracking-wider text-[var(--fb-text-muted)] sm:text-[11px]">
                Best Month
              </div>
              <div className="mt-1 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                <span className="truncate text-[13.5px] font-bold text-[var(--fb-text)] sm:text-[15px]">
                  {summary.bestMonth?.label || '—'}
                </span>
                {summary.bestMonth && (
                  <span className="shrink-0 tabular-nums text-[11.5px] font-bold text-[var(--fb-accent)] sm:text-[12.5px]">
                    {formatCompactCurrency(summary.bestMonth.totalAmount, currency)}
                  </span>
                )}
              </div>
            </div>

            <div className="fb-glass-card min-w-0 rounded-xl border border-[var(--fb-glass-outer-border)] px-3 py-3 sm:px-4 sm:py-3.5">
              <div className="truncate text-[10.5px] font-bold uppercase tracking-wider text-[var(--fb-text-muted)] sm:text-[11px]">
                Volume
              </div>
              <div className="mt-1 flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
                <span className="tabular-nums text-[16.5px] font-bold tracking-tight text-[var(--fb-text)] sm:text-[21px]">
                  {summary.totalBills}
                </span>
                <span className="text-[11.5px] text-[var(--fb-text-secondary)] sm:text-[12.5px]">
                  bills · <strong className="tabular-nums text-[var(--fb-text)]">{formatQuantity(summary.totalQty)}</strong> items
                </span>
              </div>
            </div>
          </div>

          {/* Interactive Monthly Bar Chart */}
          <div className="fb-glass-card mx-3 mt-3 shrink-0 overflow-hidden rounded-xl border border-[var(--fb-glass-outer-border)] px-3 py-3 sm:mx-4 sm:mt-3.5 sm:px-4 sm:py-3.5">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <BarChart3 className="h-4 w-4 shrink-0 text-[var(--fb-accent)]" />
                <span className="text-[11.5px] font-bold uppercase tracking-wider text-[var(--fb-text-secondary)] sm:text-[12.5px]">
                  Sales Trend {chartMonths.length === 12 ? '(12 Mo)' : `(${chartMonths.length} Mo)`}
                </span>
              </div>
              <span className="text-[11px] text-[var(--fb-text-muted)] sm:text-[11.5px]">
                Peak: <strong className="tabular-nums text-[var(--fb-text)]">{formatCurrency(maxChartAmount, currency)}</strong>
              </span>
            </div>

            <div className="overflow-x-auto pb-1">
              <div className="min-w-[520px] sm:min-w-0">
                <div className="flex h-[116px] items-end gap-1.5 border-b border-[var(--fb-border)] px-1 pb-2 pt-4 sm:h-[126px] sm:gap-2">
                  {chartMonths.map((month, idx) => {
                    const ratio = maxChartAmount > 0 ? month.totalAmount / maxChartAmount : 0;
                    const heightPct = month.totalAmount > 0 ? Math.max(8, Math.round(ratio * 100)) : 2;
                    const isPeak = summary.bestMonth?.monthKey === month.monthKey;

                    return (
                      <button
                        key={month.monthKey}
                        type="button"
                        onClick={() => onSelectMonth(month)}
                        title={`${month.label}: ${formatCurrency(month.totalAmount, currency)} (${month.totalTransactions} bills) — click to view entries`}
                        className="fb-btn fb-focus group flex h-full flex-1 flex-col items-center justify-end gap-1 rounded-md px-0.5 hover:bg-[var(--fb-surface-hover)]"
                      >
                        <span className="tabular-nums text-[10px] font-semibold text-[var(--fb-text-secondary)] transition-colors group-hover:text-[var(--fb-accent)] sm:text-[10.5px]">
                          {formatCompactCurrency(month.totalAmount, currency)}
                        </span>
                        <div
                          style={{
                            height: `${heightPct}%`,
                            animationDelay: `${idx * 35}ms`,
                          }}
                          className={`animate-fb-bar w-full max-w-[46px] rounded-t-md transition-all duration-200 ${
                            isPeak
                              ? 'bg-[var(--fb-accent)] shadow-[0_0_12px_rgba(30,111,68,0.28)]'
                              : 'bg-[var(--fb-accent)]/55 group-hover:bg-[var(--fb-accent)]'
                          }`}
                        />
                      </button>
                    );
                  })}
                </div>

                <div className="mt-1.5 flex gap-1.5 px-1 sm:gap-2">
                  {chartMonths.map((month) => (
                    <div
                      key={month.monthKey}
                      className="flex-1 truncate text-center text-[10.5px] font-medium text-[var(--fb-text-muted)] sm:text-[11px]"
                    >
                      {month.shortLabel}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Mobile Zero-Scroll Card List */}
          <div className="mx-3 my-3 space-y-2 md:hidden">
            {sortedRows.map((month) => {
              const isBest = summary.bestMonth?.monthKey === month.monthKey && sortedRows.length > 1;
              return (
                <div
                  key={month.monthKey}
                  role="button"
                  tabIndex={0}
                  onClick={() => onSelectMonth(month)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectMonth(month);
                    }
                  }}
                  className="fb-glass-card flex items-center justify-between gap-2 rounded-2xl border border-[var(--fb-glass-outer-border)] px-3.5 py-3 active:scale-[0.99]"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate text-[14px] font-semibold text-[var(--fb-text)]">
                        {month.label}
                      </span>
                      {isBest && (
                        <span className="rounded-full bg-[var(--fb-accent-soft)] px-1.5 py-0.5 text-[9.5px] font-bold uppercase text-[var(--fb-accent)]">
                          Peak
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 text-[11.5px] tabular-nums text-[var(--fb-text-muted)]">
                      {month.totalTransactions} bills · {month.uniqueCustomers} cust · {formatQuantity(month.totalQuantity)} qty
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <div className="text-right">
                      <div className="text-[14px] font-bold tabular-nums text-[var(--fb-accent)]">
                        {formatCurrency(month.totalAmount, currency)}
                      </div>
                      {month.momChangePct !== null && (
                        <span
                          className={`inline-flex items-center gap-0.5 text-[10.5px] font-semibold tabular-nums ${
                            month.momChangePct >= 0
                              ? 'text-[var(--fb-accent)]'
                              : 'text-[var(--fb-danger)]'
                          }`}
                        >
                          {month.momChangePct >= 0 ? '+' : ''}
                          {month.momChangePct}%
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      aria-label={`Delete ${month.label}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteMonth(month);
                      }}
                      className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--fb-text-muted)] active:bg-[var(--fb-danger-soft)] active:text-[var(--fb-danger)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Month-wise Breakdown Table (Desktop / Tablet >= md) */}
          <div className="fb-glass-card mx-4 my-4 hidden shrink-0 overflow-hidden rounded-xl border border-[var(--fb-glass-outer-border)] md:block">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] border-collapse text-left">
                <thead className="bg-[var(--fb-surface-muted)]">
                  <tr>
                    <th className="border-b border-r border-[var(--fb-border)] px-4 py-2.5">
                      {sortHeader('Month', 'monthKey')}
                    </th>
                    <th className="w-[100px] border-b border-r border-[var(--fb-border)] px-3 py-2.5 text-right">
                      {sortHeader('Bills', 'totalTransactions', true)}
                    </th>
                    <th className="w-[115px] border-b border-r border-[var(--fb-border)] px-3 py-2.5 text-right">
                      {sortHeader('Customers', 'uniqueCustomers', true)}
                    </th>
                    <th className="w-[115px] border-b border-r border-[var(--fb-border)] px-3 py-2.5 text-right">
                      {sortHeader('Total Qty', 'totalQuantity', true)}
                    </th>
                    <th className="w-[140px] border-b border-r border-[var(--fb-border)] px-3 py-2.5 text-right">
                      {sortHeader('Avg Bill', 'avgBill', true)}
                    </th>
                    <th className="w-[165px] border-b border-r border-[var(--fb-border)] px-4 py-2.5 text-right">
                      {sortHeader('Total Sales', 'totalAmount', true)}
                    </th>
                    <th className="w-[130px] border-b border-r border-[var(--fb-border)] px-3 py-2.5 text-right text-[11.5px] font-bold uppercase tracking-wider text-[var(--fb-text-secondary)]">
                      vs Prev Mo
                    </th>
                    <th className="w-[44px] border-b border-[var(--fb-border)] px-2 py-2.5" />
                  </tr>
                </thead>
                <tbody className="text-[14px]">
                  {sortedRows.map((month, idx) => {
                    const isBest = summary.bestMonth?.monthKey === month.monthKey && sortedRows.length > 1;
                    return (
                      <tr
                        key={month.monthKey}
                        role="button"
                        tabIndex={0}
                        onClick={() => onSelectMonth(month)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            onSelectMonth(month);
                          }
                        }}
                        className={`fb-focus cursor-pointer transition-colors ${
                          idx % 2 === 1
                            ? 'bg-[var(--fb-table-stripe)] hover:bg-[var(--fb-accent-soft)]'
                            : 'bg-[var(--fb-surface)] hover:bg-[var(--fb-accent-soft)]'
                        }`}
                      >
                        <td className="border-b border-r border-[var(--fb-border-subtle)] px-4 py-2.5 font-semibold text-[var(--fb-text)]">
                          <div className="flex items-center gap-2">
                            <span>{month.label}</span>
                            {isBest && (
                              <span className="rounded bg-[var(--fb-accent-soft)] px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[var(--fb-accent)]">
                                Peak
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="border-b border-r border-[var(--fb-border-subtle)] px-3 py-2.5 text-right tabular-nums text-[var(--fb-text-secondary)]">
                          {month.totalTransactions}
                        </td>
                        <td className="border-b border-r border-[var(--fb-border-subtle)] px-3 py-2.5 text-right tabular-nums text-[var(--fb-text-secondary)]">
                          {month.uniqueCustomers}
                        </td>
                        <td className="border-b border-r border-[var(--fb-border-subtle)] px-3 py-2.5 text-right tabular-nums text-[var(--fb-text-secondary)]">
                          {formatQuantity(month.totalQuantity)}
                        </td>
                        <td className="border-b border-r border-[var(--fb-border-subtle)] px-3 py-2.5 text-right tabular-nums text-[var(--fb-text-secondary)]">
                          {formatCurrency(month.avgBill, currency)}
                        </td>
                        <td className="border-b border-r border-[var(--fb-border-subtle)] px-4 py-2.5 text-right tabular-nums font-bold text-[var(--fb-accent)]">
                          {formatCurrency(month.totalAmount, currency)}
                        </td>
                        <td className="border-b border-r border-[var(--fb-border-subtle)] px-3 py-2.5 text-right">
                          {month.momChangePct === null ? (
                            <span className="text-[12px] text-[var(--fb-text-muted)]">—</span>
                          ) : month.momChangePct >= 0 ? (
                            <span className="inline-flex items-center gap-0.5 rounded bg-[var(--fb-accent-soft)] px-1.5 py-0.5 text-[11.5px] font-semibold tabular-nums text-[var(--fb-accent)]">
                              <TrendingUp className="h-3 w-3" />
                              +{month.momChangePct}%
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-0.5 rounded bg-[var(--fb-danger-soft)] px-1.5 py-0.5 text-[11.5px] font-semibold tabular-nums text-[var(--fb-danger)]">
                              <TrendingDown className="h-3 w-3" />
                              {month.momChangePct}%
                            </span>
                          )}
                        </td>
                        <td className="w-[68px] border-b border-[var(--fb-border-subtle)] px-2 py-2 text-center text-[var(--fb-text-muted)]">
                          <div className="flex items-center justify-center gap-1">
                            <button
                              type="button"
                              title={`Delete all entries in ${month.label}`}
                              aria-label={`Delete ${month.label}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                onDeleteMonth(month);
                              }}
                              className="fb-focus rounded p-1 text-[var(--fb-text-muted)] hover:bg-[var(--fb-danger-soft)] hover:text-[var(--fb-danger)]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                            <ChevronRight className="h-4 w-4" />
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Sticky Bottom Summary Bar */}
      <footer className="fb-glass-chrome relative z-10 flex min-h-11 shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-[var(--fb-glass-outer-border)] px-3 py-1.5 sm:min-h-12 sm:gap-4 sm:px-4">
        <span className="tabular-nums text-[12px] font-medium text-[var(--fb-text-secondary)] sm:text-[13px]">
          <strong className="font-bold text-[var(--fb-text)]">{yearFiltered.length}</strong>{' '}
          {yearFiltered.length === 1 ? 'month' : 'months'}
          {selectedYear !== 'all' ? ` in ${selectedYear}` : ''}
        </span>
        <div className="flex items-center gap-3 sm:gap-6">
          <div className="flex items-baseline gap-1.5 sm:gap-2">
            <span className="hidden text-[11.5px] font-semibold uppercase tracking-wide text-[var(--fb-text-muted)] sm:inline">
              Total Quantity
            </span>
            <span className="text-[11px] font-medium text-[var(--fb-text-muted)] sm:hidden">Qty</span>
            <span className="tabular-nums text-[13px] font-bold text-[var(--fb-text)] sm:text-[15.5px]">
              {formatQuantity(summary.totalQty)}
            </span>
          </div>
          <div className="h-4 w-px bg-[var(--fb-border)] sm:h-5" />
          <div className="flex items-baseline gap-1.5 sm:gap-2.5">
            <span className="hidden text-[11.5px] font-semibold uppercase tracking-wide text-[var(--fb-text-muted)] sm:inline">
              Total Sales
            </span>
            <span className="tabular-nums text-[14.5px] font-bold tracking-tight text-[var(--fb-accent)] sm:text-[19px]">
              {formatCurrency(summary.totalAmount, currency)}
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}
