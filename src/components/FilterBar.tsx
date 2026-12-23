import { motion } from 'framer-motion';
import {
  Calendar,
  ChevronsDownUp,
  ChevronsUpDown,
  Layers,
  List,
  MapPin,
  Pencil,
  RotateCcw,
  Search,
  Users,
  X,
} from 'lucide-react';
import type { CurrencyCode, CustomerProfile, DatePreset, LedgerViewMode } from '../types';
import { formatCurrency } from '../utils/format';
import { IOS_SPRING_SNAPPY, IOS_TAP_SCALE } from '../utils/motion';
import { CustomerDropdown } from './CustomerDropdown';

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
}: FilterBarProps) {
  return (
    <div className="fb-glass-toolbar relative z-20 flex shrink-0 flex-col border-b border-[var(--fb-border)]">
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 sm:gap-2.5 sm:px-4 sm:py-2.5">
      <div className="flex flex-wrap items-center gap-2">
        {/* Date Range Pills */}
        <div
          role="group"
          aria-label="Date range filter"
          className="fb-glass-pill flex max-w-full items-center overflow-x-auto rounded-full border border-[var(--fb-glass-outer-border)] p-0.5"
        >
          {DATE_PRESETS.map((preset) => {
            const active = datePreset === preset.id;
            return (
              <motion.button
                key={preset.id}
                type="button"
                whileTap={IOS_TAP_SCALE}
                onClick={() => onDatePresetChange(preset.id)}
                className={`fb-focus relative rounded-full px-2.5 py-1 text-[12px] font-medium transition-colors duration-150 ${
                  active
                    ? 'text-[var(--fb-accent)]'
                    : 'text-[var(--fb-text-secondary)] hover:text-[var(--fb-text)]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="date-preset-pill"
                    transition={IOS_SPRING_SNAPPY}
                    aria-hidden="true"
                    className="fb-glass-nav-active pointer-events-none absolute inset-0 rounded-full"
                  />
                )}
                <span className="relative z-10">{preset.label}</span>
              </motion.button>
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

        {/* iOS-style frosted Customer Filter Dropdown */}
        <CustomerDropdown
          customers={customers}
          value={customerFilter}
          onChange={onCustomerFilterChange}
        />

        {hasActiveFilters && (
          <button
            type="button"
            onClick={onResetFilters}
            className="fb-focus flex h-8 items-center gap-1 rounded-full px-2.5 text-[12px] font-semibold text-[var(--fb-accent)] hover:bg-[var(--fb-accent-soft)]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset</span>
          </button>
        )}
      </div>

      {/* Right: Expand → View toggle megapill → Search (far right) */}
      <div className="ml-auto flex w-full flex-wrap items-center justify-end gap-2 sm:w-auto sm:flex-nowrap">
        {viewMode !== 'flat' && dateGroupCount > 0 && (
          <motion.button
            type="button"
            whileTap={IOS_TAP_SCALE}
            onClick={onToggleExpandAllGroups}
            title={allGroupsExpanded ? 'Collapse all date groups' : 'Expand all date groups'}
            className="fb-glass-pill fb-focus flex h-8.5 items-center gap-1.5 rounded-full border border-[var(--fb-glass-outer-border)] px-3 text-[12px] font-medium text-[var(--fb-text-secondary)] transition-[background-color,border-color,color] duration-150 hover:border-[var(--fb-border-strong)] hover:bg-[var(--fb-surface)] hover:text-[var(--fb-text)]"
          >
            {allGroupsExpanded ? (
              <ChevronsDownUp className="h-3.5 w-3.5 stroke-[1.75]" />
            ) : (
              <ChevronsUpDown className="h-3.5 w-3.5 stroke-[1.75]" />
            )}
            <span className="hidden 2xl:inline">
              {allGroupsExpanded ? 'Collapse' : 'Expand'}
            </span>
          </motion.button>
        )}

        <div
          role="group"
          aria-label="Row grouping"
          className="fb-glass-pill flex items-center rounded-full border border-[var(--fb-glass-outer-border)] p-0.5"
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
              <motion.button
                key={opt.id}
                type="button"
                whileTap={IOS_TAP_SCALE}
                title={opt.title}
                onClick={() => onViewModeChange(opt.id)}
                className={`fb-focus relative flex h-7 items-center gap-1 rounded-full px-2.5 text-[11.5px] font-medium transition-colors duration-150 ${
                  active
                    ? 'text-[var(--fb-accent)]'
                    : 'text-[var(--fb-text-secondary)] hover:text-[var(--fb-text)]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="view-mode-pill"
                    transition={IOS_SPRING_SNAPPY}
                    aria-hidden="true"
                    className="fb-glass-nav-active pointer-events-none absolute inset-0 rounded-full"
                  />
                )}
                <Icon className="relative z-10 h-3.5 w-3.5" />
                <span className="relative z-10 hidden xl:inline">{opt.label}</span>
              </motion.button>
            );
          })}
        </div>

        {/* iOS-style frosted pill Search Input (far right) */}
        <div className="relative w-full sm:w-[196px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--fb-text-muted)]" />
          <input
            ref={searchInputRef}
            type="text"
            aria-label="Search by customer, item, or date"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search"
            className="fb-ios-search-field h-8.5 w-full rounded-full pl-8.5 pr-8 text-[13px] text-[var(--fb-text)] placeholder:text-[var(--fb-text-muted)]"
          />
          {searchQuery && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => {
                onSearchChange('');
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
