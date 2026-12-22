import {
  Calendar,
  ChevronsDownUp,
  ChevronsUpDown,
  FileSpreadsheet,
  Layers,
  List,
  MapPin,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type { CurrencyCode, CustomerProfile, DatePreset, LedgerViewMode } from '../types';
import { formatCurrency } from '../utils/format';

interface FilterBarProps {
  currency: CurrencyCode;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  datePreset: DatePreset;
  onDatePresetChange: (preset: DatePreset) => void;
  customStart: string;
  customEnd: string;
  onCustomStartChange: (val: string) => void;
  onCustomEndChange: (val: string) => void;
  activeMonthLabel: string | null;
  onClearMonthFilter: () => void;
  customerFilter: string;
  onCustomerFilterChange: (customer: string) => void;
  selectedCustomerProfile?: CustomerProfile | null;
  onEditCustomerProfile?: (customerName: string) => void;
  customers: string[];
  hasActiveFilters: boolean;
  onResetFilters: () => void;
  viewMode: LedgerViewMode;
  onViewModeChange: (mode: LedgerViewMode) => void;
  allGroupsExpanded: boolean;
  onToggleExpandAllGroups: () => void;
  dateGroupCount: number;
  onOpenAddEntry: () => void;
  onOpenImport: () => void;
  onOpenBulkDelete: () => void;
  hasRecords: boolean;
}

const DATE_PRESETS: Array<{ id: DatePreset; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'today', label: 'Today' },
  { id: 'week', label: 'This Week' },
  { id: 'month', label: 'This Month' },
  { id: 'custom', label: 'Custom' },
];

export function FilterBar({
  currency,
  searchQuery,
  onSearchChange,
  searchInputRef,
  datePreset,
  onDatePresetChange,
  customStart,
  customEnd,
  onCustomStartChange,
  onCustomEndChange,
  activeMonthLabel,
  onClearMonthFilter,
  customerFilter,
  onCustomerFilterChange,
  selectedCustomerProfile,
  onEditCustomerProfile,
  customers,
  hasActiveFilters,
  onResetFilters,
  viewMode,
  onViewModeChange,
  allGroupsExpanded,
  onToggleExpandAllGroups,
  dateGroupCount,
  onOpenAddEntry,
  onOpenImport,
  onOpenBulkDelete,
  hasRecords,
}: FilterBarProps) {
  return (
    <div className="fb-glass-toolbar flex shrink-0 flex-col border-b border-[var(--fb-border)]">
      <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 py-2.5">
      <div className="flex flex-wrap items-center gap-2">
        {/* Search Input */}
        <div className="relative w-[240px]">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--fb-text-muted)]" />
          <input
            ref={searchInputRef}
            type="text"
            aria-label="Search by customer or item"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search customer or item..."
            className="fb-input h-8 w-full rounded-md border border-[var(--fb-border)] bg-[var(--fb-surface-muted)] pl-8 pr-7 text-[13px] text-[var(--fb-text)] placeholder:text-[var(--fb-text-muted)] focus:bg-[var(--fb-surface)]"
          />
          {searchQuery && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => onSearchChange('')}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-[var(--fb-text-muted)] hover:bg-[var(--fb-surface-hover)] hover:text-[var(--fb-text)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Date Range Pills */}
        <div
          role="group"
          aria-label="Date range filter"
          className="flex items-center rounded-md border border-[var(--fb-border)] bg-[var(--fb-surface-muted)] p-0.5"
        >
          {DATE_PRESETS.map((preset) => {
            const active = datePreset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onDatePresetChange(preset.id)}
                className={`fb-focus rounded px-2 py-1 text-[12px] font-semibold transition-colors ${
                  active
                    ? 'bg-[var(--fb-surface)] text-[var(--fb-accent)] shadow-[var(--fb-shadow-sm)]'
                    : 'text-[var(--fb-text-secondary)] hover:text-[var(--fb-text)]'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        {datePreset === 'custom' && (
          <div className="flex items-center gap-1.5">
            <input
              type="date"
              aria-label="Start date"
              value={customStart}
              onChange={(e) => onCustomStartChange(e.target.value)}
              className="fb-input h-8 rounded-md border border-[var(--fb-border)] bg-[var(--fb-surface)] px-2 text-[12.5px] text-[var(--fb-text)] tabular-nums"
            />
            <span className="text-[12px] text-[var(--fb-text-muted)]">to</span>
            <input
              type="date"
              aria-label="End date"
              value={customEnd}
              onChange={(e) => onCustomEndChange(e.target.value)}
              className="fb-input h-8 rounded-md border border-[var(--fb-border)] bg-[var(--fb-surface)] px-2 text-[12.5px] text-[var(--fb-text)] tabular-nums"
            />
          </div>
        )}

        {/* Customer Filter Dropdown */}
        <select
          aria-label="Filter by customer"
          value={customerFilter}
          onChange={(e) => onCustomerFilterChange(e.target.value)}
          className="fb-input h-8 max-w-[200px] rounded-md border border-[var(--fb-border)] bg-[var(--fb-surface-muted)] px-2.5 text-[12.5px] font-medium text-[var(--fb-text)] focus:bg-[var(--fb-surface)]"
        >
          <option value="">All Customers</option>
          {customers.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>

        {hasActiveFilters && (
          <button
            type="button"
            onClick={onResetFilters}
            className="fb-focus flex h-8 items-center gap-1 rounded-md px-2 text-[12px] font-semibold text-[var(--fb-accent)] hover:bg-[var(--fb-accent-soft)]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset</span>
          </button>
        )}
      </div>

      {/* Right: View toggle + Actions */}
      <div className="flex shrink-0 items-center gap-2">
        <div
          role="group"
          aria-label="Row grouping"
          className="flex items-center rounded-md border border-[var(--fb-border)] bg-[var(--fb-surface-muted)] p-0.5"
        >
          {(
            [
              { id: 'grouped', label: 'Grouped', title: 'Fully grouped: Date → Customer → Items', icon: Layers },
              { id: 'date', label: 'Date', title: 'Date-wise: Date → Items', icon: Calendar },
              { id: 'customer', label: 'Customer', title: 'Customer-wise: Customer → Items', icon: Users },
              { id: 'flat', label: 'Flat', title: 'Flat table rows', icon: List },
            ] as Array<{ id: LedgerViewMode; label: string; title: string; icon: typeof Layers }>
          ).map((opt) => {
            const Icon = opt.icon;
            const active = viewMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                title={opt.title}
                onClick={() => onViewModeChange(opt.id)}
                className={`fb-focus flex h-7 items-center gap-1 rounded px-2 text-[11.5px] font-semibold transition-colors ${
                  active
                    ? 'bg-[var(--fb-surface)] text-[var(--fb-accent)] shadow-[var(--fb-shadow-sm)]'
                    : 'text-[var(--fb-text-secondary)] hover:text-[var(--fb-text)]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span className="hidden xl:inline">{opt.label}</span>
              </button>
            );
          })}
        </div>

        {viewMode !== 'flat' && dateGroupCount > 0 && (
          <button
            type="button"
            onClick={onToggleExpandAllGroups}
            title={allGroupsExpanded ? 'Collapse all date groups' : 'Expand all date groups'}
            className="fb-focus flex h-8 items-center gap-1 rounded-md border border-[var(--fb-border)] bg-[var(--fb-surface)] px-2 text-[12px] font-semibold text-[var(--fb-text-secondary)] hover:border-[var(--fb-border-strong)] hover:bg-[var(--fb-surface-hover)] hover:text-[var(--fb-text)]"
          >
            {allGroupsExpanded ? (
              <ChevronsDownUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronsUpDown className="h-3.5 w-3.5" />
            )}
            <span className="hidden 2xl:inline">
              {allGroupsExpanded ? 'Collapse' : 'Expand'}
            </span>
          </button>
        )}

        <button
          type="button"
          onClick={onOpenAddEntry}
          title="Add a new customer entry (Ctrl+N)"
          className="fb-btn-primary fb-focus flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-3.5 text-[12.5px] font-semibold text-[var(--fb-text-inverse)]"
        >
          <Plus className="h-4 w-4 stroke-[2.5]" />
          <span>New Entry</span>
        </button>

        <button
          type="button"
          onClick={onOpenImport}
          className="fb-btn fb-glass-pill fb-focus flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-[var(--fb-accent-border)] px-3 text-[12.5px] font-semibold text-[var(--fb-accent)] hover:bg-[var(--fb-accent-soft)]"
        >
          <FileSpreadsheet className="h-3.5 w-3.5" />
          <span>Import</span>
        </button>

        <button
          type="button"
          disabled={!hasRecords}
          onClick={onOpenBulkDelete}
          title="Mass delete all data, by month, or by patient"
          className="fb-btn fb-glass-pill fb-focus flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-[var(--fb-danger-border)] px-2.5 text-[12.5px] font-semibold text-[var(--fb-danger)] hover:bg-[var(--fb-danger-soft)] disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Trash2 className="h-3.5 w-3.5" />
          <span>Mass Delete</span>
        </button>
      </div>
      </div>

      {/* Active drill-down chips */}
      {(activeMonthLabel || customerFilter) && (
        <div className="flex flex-wrap items-center gap-2 border-t border-[var(--fb-border-subtle)] bg-[var(--fb-surface-muted)] px-4 py-1.5 text-[12px]">
          <span className="font-medium text-[var(--fb-text-muted)]">Active filter:</span>
          {activeMonthLabel && (
            <button
              type="button"
              onClick={onClearMonthFilter}
              className="fb-focus inline-flex items-center gap-1 rounded-full border border-[var(--fb-accent-border)] bg-[var(--fb-accent-soft)] px-2.5 py-0.5 font-semibold text-[var(--fb-accent)] hover:bg-[var(--fb-surface-active)]"
            >
              <span>Month: {activeMonthLabel}</span>
              <X className="h-3 w-3" />
            </button>
          )}
          {customerFilter && (
            <button
              type="button"
              onClick={() => onCustomerFilterChange('')}
              className="fb-focus inline-flex items-center gap-1 rounded-full border border-[var(--fb-accent-border)] bg-[var(--fb-accent-soft)] px-2.5 py-0.5 font-semibold text-[var(--fb-accent)] hover:bg-[var(--fb-surface-active)]"
            >
              <span>Customer: {customerFilter}</span>
              <X className="h-3 w-3" />
            </button>
          )}
          {customerFilter && selectedCustomerProfile?.address && (
            <span className="inline-flex items-center gap-1 rounded-full border border-[var(--fb-border)] bg-[var(--fb-surface)] px-2.5 py-0.5 font-medium text-[var(--fb-text-secondary)]">
              <MapPin className="h-3 w-3 text-[var(--fb-accent)]" />
              <span>{selectedCustomerProfile.address}</span>
            </span>
          )}
          {customerFilter && selectedCustomerProfile?.referencePerson && (
            <span className="inline-flex items-center gap-1 rounded-full border border-[var(--fb-accent-border)] bg-[var(--fb-accent-soft)]/70 px-2.5 py-0.5 font-medium text-[var(--fb-accent)]">
              <span>Ref: {selectedCustomerProfile.referencePerson}</span>
            </span>
          )}
          {customerFilter && (selectedCustomerProfile?.pendingAmount || 0) > 0 && (
            <span className="inline-flex items-center rounded-full border border-[var(--fb-warn-border)] bg-[var(--fb-warn-soft)] px-2.5 py-0.5 font-bold tabular-nums text-[var(--fb-warn)]">
              Pending: {formatCurrency(selectedCustomerProfile?.pendingAmount || 0, currency)}
            </span>
          )}
          {customerFilter && (selectedCustomerProfile?.extraAmount || 0) > 0 && (
            <span className="inline-flex items-center rounded-full border border-[var(--fb-accent-border)] bg-[var(--fb-accent-soft)] px-2.5 py-0.5 font-bold tabular-nums text-[var(--fb-accent)]">
              Extra: {formatCurrency(selectedCustomerProfile?.extraAmount || 0, currency)}
            </span>
          )}
          {customerFilter && onEditCustomerProfile && (
            <button
              type="button"
              onClick={() => onEditCustomerProfile(customerFilter)}
              className="fb-focus ml-auto inline-flex items-center gap-1 rounded-md border border-[var(--fb-border-strong)] bg-[var(--fb-surface)] px-2 py-0.5 text-[11.5px] font-semibold text-[var(--fb-text-secondary)] hover:bg-[var(--fb-surface-hover)] hover:text-[var(--fb-accent)]"
            >
              <Pencil className="h-3 w-3" />
              <span>
                {selectedCustomerProfile ? 'Edit Address / Balance' : '+ Address / Balance'}
              </span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
