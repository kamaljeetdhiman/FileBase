import { useEffect, useMemo, useRef, useState } from 'react';
import {
  motion,
  useDragControls,
  useMotionValue,
  useTransform,
  type PanInfo,
} from 'framer-motion';
import {
  CalendarRange,
  ChevronRight,
  Clock,
  FileSpreadsheet,
  Loader2,
  Moon,
  Plus,
  Receipt,
  RefreshCw,
  Search,
  Settings,
  Sun,
  X,
} from 'lucide-react';
import type {
  CurrencyCode,
  CustomerProfile,
  CustomerSummaryRow,
  LedgerRecord,
  MonthlySummaryRow,
  ThemeMode,
} from '../types';
import { formatCurrency, formatDisplayDate } from '../utils/format';
import {
  IOS_SPRING_SHEET,
  IOS_SPRING_SNAPPY,
  SHEET_DISMISS_VELOCITY,
} from '../utils/motion';

export type SpotlightFilter = 'all' | 'customers' | 'transactions' | 'months' | 'actions';

interface SpotlightItem {
  id: string;
  section: 'Customers' | 'Transactions' | 'Months' | 'Actions';
  title: string;
  subtitle: string;
  trailing?: string;
  badge?: { label: string; tone: 'warn' | 'accent' };
  shortcut?: string;
  avatarText?: string;
  icon: 'customer' | 'transaction' | 'month' | 'add' | 'import' | 'sync' | 'theme' | 'settings';
  onSelect: () => void;
}

interface SpotlightSearchModalProps {
  records: LedgerRecord[];
  customers: CustomerSummaryRow[];
  customerProfiles: Record<string, CustomerProfile>;
  months: MonthlySummaryRow[];
  currency: CurrencyCode;
  theme: ThemeMode;
  onClose: () => void;
  onSelectCustomer: (customerName: string) => void;
  onJumpToTransaction: (customerName: string, date: string) => void;
  onSelectMonth: (month: MonthlySummaryRow) => void;
  onOpenAddEntry: () => void;
  onOpenImport: () => void;
  onSyncNow: () => void;
  onToggleTheme: () => void;
  onOpenSettings: () => void;
}

const RECENT_KEY = 'filebase_spotlight_recent_v1';
const MAX_RECENT = 6;
const MAX_PER_SECTION = 6;

const FILTER_CHIPS: Array<{ id: SpotlightFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'customers', label: 'Customers' },
  { id: 'transactions', label: 'Transactions' },
  { id: 'months', label: 'Months' },
  { id: 'actions', label: 'Actions' },
];

function loadRecentSearches(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((v): v is string => typeof v === 'string' && v.trim().length > 0).slice(0, MAX_RECENT)
      : [];
  } catch {
    return [];
  }
}

function saveRecentSearches(items: string[]): void {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(items.slice(0, MAX_RECENT)));
  } catch {
    // Ignore storage quota errors
  }
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export function SpotlightSearchModal({
  records,
  customers,
  customerProfiles,
  months,
  currency,
  theme,
  onClose,
  onSelectCustomer,
  onJumpToTransaction,
  onSelectMonth,
  onOpenAddEntry,
  onOpenImport,
  onSyncNow,
  onToggleTheme,
  onOpenSettings,
}: SpotlightSearchModalProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const dragControls = useDragControls();
  const y = useMotionValue(0);
  const backdropOpacity = useTransform(y, [0, 300], [1, 0.15]);

  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [isFiltering, setIsFiltering] = useState(false);
  const [activeFilter, setActiveFilter] = useState<SpotlightFilter>('all');
  const [activeIndex, setActiveIndex] = useState(0);
  const [recents, setRecents] = useState<string[]>(() => loadRecentSearches());

  // Auto-focus search input on open
  useEffect(() => {
    const raf = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(raf);
  }, []);

  // Instant debounced filtering (90ms)
  useEffect(() => {
    if (query === debouncedQuery) {
      setIsFiltering(false);
      return;
    }
    setIsFiltering(true);
    const timer = window.setTimeout(() => {
      setDebouncedQuery(query);
      setIsFiltering(false);
    }, 90);
    return () => window.clearTimeout(timer);
  }, [query, debouncedQuery]);

  const pushRecent = (raw: string) => {
    const clean = raw.trim();
    if (!clean) return;
    setRecents((prev) => {
      const next = [clean, ...prev.filter((item) => item.toLowerCase() !== clean.toLowerCase())].slice(
        0,
        MAX_RECENT,
      );
      saveRecentSearches(next);
      return next;
    });
  };

  const handleClearRecents = () => {
    setRecents([]);
    saveRecentSearches([]);
  };

  // Pre-build grouped results
  const groupedItems = useMemo(() => {
    const q = debouncedQuery.trim().toLowerCase();
    const sections: Array<{ title: SpotlightItem['section']; items: SpotlightItem[] }> = [];

    const commitAndRun = (fn: () => void, saveQuery = true) => {
      if (saveQuery && query.trim()) pushRecent(query);
      onClose();
      fn();
    };

    // Quick Actions
    if (activeFilter === 'all' || activeFilter === 'actions') {
      const allActions: SpotlightItem[] = [
        {
          id: 'act-new-entry',
          section: 'Actions',
          title: 'New Customer Entry',
          subtitle: 'Record one or multiple items for a visit',
          shortcut: 'Ctrl+N',
          icon: 'add',
          onSelect: () => commitAndRun(onOpenAddEntry, false),
        },
        {
          id: 'act-import',
          section: 'Actions',
          title: 'Import Excel / CSV',
          subtitle: 'Bring over existing spreadsheets',
          icon: 'import',
          onSelect: () => commitAndRun(onOpenImport, false),
        },
        {
          id: 'act-sync',
          section: 'Actions',
          title: 'Sync Now',
          subtitle: 'Run 3-way merge with Google Sheets',
          shortcut: 'Ctrl+S',
          icon: 'sync',
          onSelect: () => commitAndRun(onSyncNow, false),
        },
        {
          id: 'act-theme',
          section: 'Actions',
          title: theme === 'light' ? 'Switch to Dark Mode' : 'Switch to Light Mode',
          subtitle: 'Change appearance theme',
          icon: 'theme',
          onSelect: () => commitAndRun(onToggleTheme, false),
        },
        {
          id: 'act-settings',
          section: 'Actions',
          title: 'Open Settings',
          subtitle: 'Google account, sheet link, currency, logout',
          icon: 'settings',
          onSelect: () => commitAndRun(onOpenSettings, false),
        },
      ];
      const matched = q
        ? allActions.filter((a) => `${a.title} ${a.subtitle}`.toLowerCase().includes(q))
        : allActions.slice(0, activeFilter === 'actions' ? 10 : 3);
      if (matched.length > 0) sections.push({ title: 'Actions', items: matched });
    }

    // Customers
    if (activeFilter === 'all' || activeFilter === 'customers') {
      const matched = customers
        .filter((c) => {
          if (!q) return true;
          const prof = customerProfiles[c.customerName.trim().toLowerCase()];
          const hay = `${c.customerName} ${c.address || prof?.address || ''} ${c.referencePerson || prof?.referencePerson || ''}`.toLowerCase();
          return hay.includes(q);
        })
        .slice(0, activeFilter === 'customers' ? 20 : MAX_PER_SECTION)
        .map<SpotlightItem>((c) => {
          const prof = customerProfiles[c.customerName.trim().toLowerCase()];
          const addr = c.address || prof?.address || '';
          const refP = c.referencePerson || prof?.referencePerson || '';
          const parts = [
            addr,
            refP ? `Ref: ${refP}` : '',
            `${c.totalTransactions} ${c.totalTransactions === 1 ? 'bill' : 'bills'}`,
          ].filter(Boolean);
          return {
            id: `cust-${c.customerName}`,
            section: 'Customers',
            title: c.customerName,
            subtitle: parts.join(' • '),
            avatarText: getInitials(c.customerName),
            trailing: formatCurrency(c.totalAmount, currency),
            badge:
              c.pendingAmount > 0
                ? { label: `Pending ${formatCurrency(c.pendingAmount, currency)}`, tone: 'warn' }
                : c.extraAmount > 0
                  ? { label: `Extra ${formatCurrency(c.extraAmount, currency)}`, tone: 'accent' }
                  : undefined,
            icon: 'customer',
            onSelect: () => commitAndRun(() => onSelectCustomer(c.customerName)),
          };
        });
      if (matched.length > 0) sections.push({ title: 'Customers', items: matched });
    }

    // Transactions
    if (activeFilter === 'all' || activeFilter === 'transactions') {
      const matched = records
        .filter((r) => {
          if (!q) return false; // Keep initial Spotlight view calm; show transactions on search or chip click
          const hay = `${r.date} ${formatDisplayDate(r.date)} ${r.customer_name} ${r.item_name} ${r.notes}`.toLowerCase();
          return hay.includes(q);
        })
        .sort((a, b) => b.date.localeCompare(a.date) || b.updated_at.localeCompare(a.updated_at))
        .slice(0, activeFilter === 'transactions' ? 20 : MAX_PER_SECTION)
        .map<SpotlightItem>((r) => ({
          id: `tx-${r.id}`,
          section: 'Transactions',
          title: r.item_name,
          subtitle: `${r.customer_name} • ${formatDisplayDate(r.date)}${r.notes ? ` • ${r.notes}` : ''}`,
          trailing: formatCurrency(r.total_price, currency),
          icon: 'transaction',
          onSelect: () => commitAndRun(() => onJumpToTransaction(r.customer_name, r.date)),
        }));
      if (matched.length > 0) sections.push({ title: 'Transactions', items: matched });
    }

    // Months
    if (activeFilter === 'all' || activeFilter === 'months') {
      const matched = months
        .filter((m) => !q || `${m.label} ${m.shortLabel} ${m.monthKey}`.toLowerCase().includes(q))
        .slice(0, activeFilter === 'months' ? 12 : 4)
        .map<SpotlightItem>((m) => ({
          id: `mo-${m.monthKey}`,
          section: 'Months',
          title: m.label,
          subtitle: `${m.uniqueCustomers} customers • ${m.totalTransactions} bills`,
          trailing: formatCurrency(m.totalAmount, currency),
          icon: 'month',
          onSelect: () => commitAndRun(() => onSelectMonth(m)),
        }));
      if (matched.length > 0) sections.push({ title: 'Months', items: matched });
    }

    return sections;
  }, [
    debouncedQuery,
    activeFilter,
    customers,
    customerProfiles,
    records,
    months,
    currency,
    theme,
    query,
    onClose,
    onSelectCustomer,
    onJumpToTransaction,
    onSelectMonth,
    onOpenAddEntry,
    onOpenImport,
    onSyncNow,
    onToggleTheme,
    onOpenSettings,
  ]);

  const flatItems = useMemo(
    () => groupedItems.flatMap((section) => section.items),
    [groupedItems],
  );

  // Reset active highlight when results change
  useEffect(() => {
    setActiveIndex(0);
  }, [debouncedQuery, activeFilter]);

  // Keep active row scrolled into view
  useEffect(() => {
    const activeItem = flatItems[activeIndex];
    if (!activeItem) return;
    const el = listRef.current?.querySelector(`[data-spot-id="${CSS.escape(activeItem.id)}"]`);
    el?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, flatItems]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (flatItems.length === 0) return;
      setActiveIndex((prev) => (prev + 1) % flatItems.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (flatItems.length === 0) return;
      setActiveIndex((prev) => (prev - 1 + flatItems.length) % flatItems.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = flatItems[activeIndex];
      if (target) target.onSelect();
    }
  };

  const handleDragEnd = (_event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (info.offset.y > 90 || info.velocity.y > SHEET_DISMISS_VELOCITY) {
      onClose();
    }
  };

  const activeItemId = flatItems[activeIndex]?.id;

  const renderLeading = (item: SpotlightItem) => {
    if (item.avatarText) {
      return (
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--fb-accent-border)] bg-[var(--fb-accent-soft)] text-[11.5px] font-semibold text-[var(--fb-accent)]">
          {item.avatarText}
        </span>
      );
    }
    const base =
      'flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[var(--fb-border)] bg-[var(--fb-surface-muted)] text-[var(--fb-text-secondary)]';
    switch (item.icon) {
      case 'transaction':
        return (
          <span className={base}>
            <Receipt className="h-4 w-4 stroke-[1.6]" />
          </span>
        );
      case 'month':
        return (
          <span className={base}>
            <CalendarRange className="h-4 w-4 stroke-[1.6] text-[var(--fb-accent)]" />
          </span>
        );
      case 'add':
        return (
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--fb-accent)] text-white">
            <Plus className="h-4 w-4 stroke-[2.2]" />
          </span>
        );
      case 'import':
        return (
          <span className={base}>
            <FileSpreadsheet className="h-4 w-4 stroke-[1.6] text-[var(--fb-accent)]" />
          </span>
        );
      case 'sync':
        return (
          <span className={base}>
            <RefreshCw className="h-4 w-4 stroke-[1.6]" />
          </span>
        );
      case 'theme':
        return (
          <span className={base}>
            {theme === 'light' ? (
              <Moon className="h-4 w-4 stroke-[1.6]" />
            ) : (
              <Sun className="h-4 w-4 stroke-[1.6]" />
            )}
          </span>
        );
      default:
        return (
          <span className={base}>
            <Settings className="h-4 w-4 stroke-[1.6]" />
          </span>
        );
    }
  };

  let runningIndex = -1;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
      style={{ opacity: backdropOpacity }}
      className="animate-fb-backdrop fixed inset-0 z-50 flex items-start justify-center px-4 pb-[max(env(safe-area-inset-bottom),20px)] pt-[max(env(safe-area-inset-top),68px)]"
      role="dialog"
      aria-modal="true"
      aria-label="Spotlight search"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onKeyDown={handleKeyDown}
    >
      <motion.div
        style={{ y }}
        initial={{ opacity: 0, y: -12, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 18, scale: 0.97 }}
        transition={IOS_SPRING_SHEET}
        drag="y"
        dragControls={dragControls}
        dragListener={false}
        dragConstraints={{ top: 0, bottom: 0 }}
        dragElastic={{ top: 0.06, bottom: 0.65 }}
        onDragEnd={handleDragEnd}
        className="fb-glass-modal flex max-h-[min(78vh,620px)] w-full max-w-[600px] flex-col overflow-hidden rounded-[22px]"
      >
        {/* Drag handle for swipe-down to close */}
        <div
          onPointerDown={(e) => dragControls.start(e)}
          title="Swipe down to close"
          className="flex shrink-0 cursor-grab touch-none items-center justify-center pt-2 active:cursor-grabbing"
        >
          <span
            className="h-1 w-9 rounded-full bg-[var(--fb-border-strong)]/80"
            aria-hidden="true"
          />
        </div>

        {/* Pill-shaped search input + Cancel action */}
        <div className="flex shrink-0 items-center gap-2.5 px-4 pb-2.5 pt-2.5">
          <div className="relative flex min-w-0 flex-1 items-center">
            {isFiltering ? (
              <Loader2 className="pointer-events-none absolute left-3.5 h-4 w-4 animate-spin text-[var(--fb-accent)]" />
            ) : (
              <Search className="pointer-events-none absolute left-3.5 h-4 w-4 text-[var(--fb-text-muted)]" />
            )}
            <input
              ref={inputRef}
              type="text"
              role="combobox"
              aria-expanded="true"
              aria-controls="spotlight-results-listbox"
              aria-activedescendant={activeItemId}
              aria-label="Search customers, transactions, months, or actions"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search customers, items, dates, or actions"
              className="fb-input h-10 w-full rounded-full border border-[var(--fb-border-strong)] bg-[var(--fb-surface)] pl-10 pr-9 text-[14px] text-[var(--fb-text)] placeholder:text-[var(--fb-text-muted)]"
            />
            {query && (
              <button
                type="button"
                aria-label="Clear search query"
                onClick={() => {
                  setQuery('');
                  setDebouncedQuery('');
                  inputRef.current?.focus();
                }}
                className="fb-focus absolute right-2 flex h-6 w-6 items-center justify-center rounded-full bg-[var(--fb-surface-muted)] text-[var(--fb-text-muted)] hover:text-[var(--fb-text)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="fb-focus shrink-0 rounded-full px-2 py-1.5 text-[13.5px] font-medium text-[var(--fb-accent)] hover:bg-[var(--fb-accent-soft)]"
          >
            Cancel
          </button>
        </div>

        {/* Filter chips with shared-element pill morph */}
        <div
          role="tablist"
          aria-label="Search filters"
          className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-[var(--fb-border-subtle)] px-4 pb-2.5"
        >
          {FILTER_CHIPS.map((chip) => {
            const active = activeFilter === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveFilter(chip.id)}
                className={`fb-focus relative shrink-0 rounded-full px-3 py-1 text-[12px] font-medium transition-colors duration-150 ${
                  active
                    ? 'text-[var(--fb-accent)]'
                    : 'text-[var(--fb-text-secondary)] hover:bg-[var(--fb-surface-hover)] hover:text-[var(--fb-text)]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="spotlight-filter-pill"
                    transition={IOS_SPRING_SNAPPY}
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 rounded-full bg-[var(--fb-accent-soft)] ring-1 ring-inset ring-[var(--fb-accent-border)]"
                  />
                )}
                <span className="relative z-10">{chip.label}</span>
              </button>
            );
          })}
        </div>

        {/* Results body */}
        <div
          ref={listRef}
          id="spotlight-results-listbox"
          role="listbox"
          aria-label="Search results"
          className="min-h-0 flex-1 overflow-y-auto px-2 py-2"
        >
          {/* Recent searches when query is empty */}
          {!query.trim() && recents.length > 0 && activeFilter === 'all' && (
            <div className="mb-3 px-2">
              <div className="mb-1.5 flex items-center justify-between px-1">
                <span className="text-[11.5px] font-medium text-[var(--fb-text-muted)]">
                  Recent searches
                </span>
                <button
                  type="button"
                  onClick={handleClearRecents}
                  className="fb-focus rounded text-[11.5px] font-medium text-[var(--fb-accent)] hover:underline"
                >
                  Clear
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {recents.map((term) => (
                  <button
                    key={term}
                    type="button"
                    onClick={() => {
                      setQuery(term);
                      setDebouncedQuery(term);
                      inputRef.current?.focus();
                    }}
                    className="fb-btn fb-focus inline-flex items-center gap-1.5 rounded-full border border-[var(--fb-border)] bg-[var(--fb-surface-muted)] px-2.5 py-1 text-[12px] font-medium text-[var(--fb-text-secondary)] hover:border-[var(--fb-accent-border)] hover:text-[var(--fb-text)]"
                  >
                    <Clock className="h-3 w-3 text-[var(--fb-text-muted)]" />
                    <span>{term}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Empty / loading states */}
          {flatItems.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
              <div className="mb-2.5 flex h-11 w-11 items-center justify-center rounded-2xl border border-[var(--fb-border)] bg-[var(--fb-surface-muted)] text-[var(--fb-text-muted)]">
                {isFiltering ? (
                  <Loader2 className="h-5 w-5 animate-spin text-[var(--fb-accent)]" />
                ) : (
                  <Search className="h-5 w-5" />
                )}
              </div>
              <p className="text-[14px] font-semibold text-[var(--fb-text)]">
                {isFiltering
                  ? 'Searching...'
                  : debouncedQuery.trim()
                    ? `No results for "${debouncedQuery.trim()}"`
                    : 'Type to search transactions'}
              </p>
              <p className="mt-1 text-[12.5px] text-[var(--fb-text-muted)]">
                {debouncedQuery.trim()
                  ? 'Try another customer name, reference person, address, item, or date'
                  : 'Use arrow keys to navigate and Enter to open'}
              </p>
            </div>
          ) : (
            groupedItems.map((section) => (
              <div key={section.title} className="mb-3 last:mb-1">
                <div className="px-3 pb-1 pt-1.5 text-[11.5px] font-medium text-[var(--fb-text-muted)]">
                  {section.title}
                </div>
                <div className="space-y-0.5">
                  {section.items.map((item) => {
                    runningIndex += 1;
                    const idx = runningIndex;
                    const isSelected = idx === activeIndex;
                    return (
                      <button
                        key={item.id}
                        id={item.id}
                        data-spot-id={item.id}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        onMouseMove={() => {
                          if (activeIndex !== idx) setActiveIndex(idx);
                        }}
                        onClick={item.onSelect}
                        className={`fb-focus flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors duration-100 ${
                          isSelected
                            ? 'bg-[var(--fb-accent-soft)] text-[var(--fb-text)]'
                            : 'text-[var(--fb-text)] hover:bg-[var(--fb-surface-hover)]'
                        }`}
                      >
                        {renderLeading(item)}

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="truncate text-[13.5px] font-medium text-[var(--fb-text)]">
                              {item.title}
                            </span>
                            {item.badge && (
                              <span
                                className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10.5px] font-medium tabular-nums ${
                                  item.badge.tone === 'warn'
                                    ? 'bg-[var(--fb-warn-soft)] text-[var(--fb-warn)]'
                                    : 'bg-[var(--fb-accent-soft)] text-[var(--fb-accent)]'
                                }`}
                              >
                                {item.badge.label}
                              </span>
                            )}
                          </div>
                          <div className="truncate text-[12px] text-[var(--fb-text-muted)]">
                            {item.subtitle}
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          {item.trailing && (
                            <span className="tabular-nums text-[12.5px] font-semibold text-[var(--fb-text-secondary)]">
                              {item.trailing}
                            </span>
                          )}
                          <ChevronRight
                            className={`h-4 w-4 transition-transform duration-150 ${
                              isSelected
                                ? 'translate-x-0.5 text-[var(--fb-accent)]'
                                : 'text-[var(--fb-text-muted)] opacity-60'
                            }`}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>
      </motion.div>
    </motion.div>
  );
}
