import { useMemo, useState } from 'react';
import {
  ArrowUpDown,
  BarChart3,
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
      <div className="fb-glass-toolbar flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-[var(--fb-border)] px-4 py-3">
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
          <select
            id="monthly-year-filter"
            value={selectedYear}
            onChange={(e) => setSelectedYear(e.target.value)}
            className="fb-input h-8 rounded-md border border-[var(--fb-border-strong)] bg-[var(--fb-surface-muted)] px-2.5 text-[12.5px] font-semibold text-[var(--fb-text)] focus:bg-[var(--fb-surface)]"
          >
            <option value="all">All Years</option>
            {years.map((year) => (
              <option key={year} value={year}>
                {year}
              </option>
            ))}
          </select>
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
          <div className="grid shrink-0 grid-cols-2 gap-3 px-4 pt-4 lg:grid-cols-4">
            <div className="fb-glass-card rounded-xl border border-[var(--fb-accent-border)] bg-[var(--fb-accent-soft)] px-4 py-3.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--fb-accent)] opacity-85">
                {selectedYear === 'all' ? 'Total Sales' : `${selectedYear} Total Sales`}
              </div>
              <div className="mt-1 tabular-nums text-[21px] font-bold tracking-tight text-[var(--fb-accent)]">
                {formatCurrency(summary.totalAmount, currency)}
              </div>
            </div>

            <div className="fb-glass-card rounded-xl border border-[var(--fb-glass-outer-border)] px-4 py-3.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--fb-text-muted)]">
                Monthly Average
              </div>
              <div className="mt-1 tabular-nums text-[21px] font-bold tracking-tight text-[var(--fb-text)]">
                {formatCurrency(summary.avgMonthly, currency)}
              </div>
            </div>

            <div className="fb-glass-card rounded-xl border border-[var(--fb-glass-outer-border)] px-4 py-3.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--fb-text-muted)]">
                Best Month
              </div>
              <div className="mt-1 flex items-baseline justify-between gap-2">
                <span className="truncate text-[15px] font-bold text-[var(--fb-text)]">
                  {summary.bestMonth?.label || '—'}
                </span>
                {summary.bestMonth && (
                  <span className="shrink-0 tabular-nums text-[12.5px] font-bold text-[var(--fb-accent)]">
                    {formatCompactCurrency(summary.bestMonth.totalAmount, currency)}
                  </span>
                )}
              </div>
            </div>

            <div className="fb-glass-card rounded-xl border border-[var(--fb-glass-outer-border)] px-4 py-3.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--fb-text-muted)]">
                Volume
              </div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="tabular-nums text-[21px] font-bold tracking-tight text-[var(--fb-text)]">
                  {summary.totalBills}
                </span>
                <span className="text-[12.5px] text-[var(--fb-text-secondary)]">
                  bills · <strong className="tabular-nums text-[var(--fb-text)]">{formatQuantity(summary.totalQty)}</strong> items
                </span>
              </div>
            </div>
          </div>

          {/* Interactive Monthly Bar Chart */}
          <div className="fb-glass-card mx-4 mt-3.5 shrink-0 rounded-xl border border-[var(--fb-glass-outer-border)] px-4 py-3.5">
            <div className="mb-2 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <BarChart3 className="h-4 w-4 text-[var(--fb-accent)]" />
                <span className="text-[12.5px] font-bold uppercase tracking-wider text-[var(--fb-text-secondary)]">
                  Sales Trend {chartMonths.length === 12 ? '(Last 12 Active Months)' : `(${chartMonths.length} ${chartMonths.length === 1 ? 'Month' : 'Months'})`}
                </span>
              </div>
              <span className="text-[11.5px] text-[var(--fb-text-muted)]">
                Peak: <strong className="tabular-nums text-[var(--fb-text)]">{formatCurrency(maxChartAmount, currency)}</strong>
              </span>
            </div>

            <div className="flex h-[126px] items-end gap-2 border-b border-[var(--fb-border)] px-1 pb-2 pt-4">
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
                    <span className="tabular-nums text-[10.5px] font-semibold text-[var(--fb-text-secondary)] transition-colors group-hover:text-[var(--fb-accent)]">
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

            <div className="mt-1.5 flex gap-2 px-1">
              {chartMonths.map((month) => (
                <div
                  key={month.monthKey}
                  className="flex-1 truncate text-center text-[11px] font-medium text-[var(--fb-text-muted)]"
                >
                  {month.shortLabel}
                </div>
              ))}
            </div>
          </div>

          {/* Month-wise Breakdown Table */}
          <div className="fb-glass-card mx-4 my-4 shrink-0 overflow-hidden rounded-xl border border-[var(--fb-glass-outer-border)]">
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
      <footer className="fb-glass-chrome flex h-12 shrink-0 items-center justify-between gap-4 border-t border-[var(--fb-glass-outer-border)] px-4">
        <span className="tabular-nums text-[13px] font-medium text-[var(--fb-text-secondary)]">
          <strong className="font-bold text-[var(--fb-text)]">{yearFiltered.length}</strong>{' '}
          {yearFiltered.length === 1 ? 'month' : 'months'}
          {selectedYear !== 'all' ? ` in ${selectedYear}` : ''}
        </span>
        <div className="flex items-center gap-6">
          <div className="flex items-baseline gap-2">
            <span className="text-[11.5px] font-semibold uppercase tracking-wide text-[var(--fb-text-muted)]">
              Total Quantity
            </span>
            <span className="tabular-nums text-[15.5px] font-bold text-[var(--fb-text)]">
              {formatQuantity(summary.totalQty)}
            </span>
          </div>
          <div className="h-5 w-px bg-[var(--fb-border)]" />
          <div className="flex items-baseline gap-2.5">
            <span className="text-[11.5px] font-semibold uppercase tracking-wide text-[var(--fb-text-muted)]">
              Total Sales
            </span>
            <span className="tabular-nums text-[19px] font-bold tracking-tight text-[var(--fb-accent)]">
              {formatCurrency(summary.totalAmount, currency)}
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}
