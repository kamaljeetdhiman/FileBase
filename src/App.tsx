import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  ActiveTab,
  DatePreset,
  LedgerSnapshot,
  LedgerViewMode,
  NewRecordInput,
  PublicAppState,
  SyncStatus,
} from './types';
import {
  buildCustomerSummary,
  buildMonthlySummary,
  extractUniqueSorted,
  formatCurrency,
  getPresetDateRange,
  makeVisitGroupKey,
  roundMoney,
} from './utils/format';
import { HeaderBar } from './components/HeaderBar';
import { AddEntryModal } from './components/AddEntryModal';
import { FilterBar } from './components/FilterBar';
import { LedgerTable } from './components/LedgerTable';
import { SummaryFooter } from './components/SummaryFooter';
import { MonthlySummaryView } from './components/MonthlySummaryView';
import { CustomerSummaryView } from './components/CustomerSummaryView';
import { CustomerProfileModal } from './components/CustomerProfileModal';
import { ImportModal } from './components/ImportModal';
import { BulkDeleteModal, type BulkDeleteMode } from './components/BulkDeleteModal';
import { SettingsModal } from './components/SettingsModal';
import { OnboardingModal } from './components/OnboardingModal';
import { ToastHost, type ToastItem } from './components/ToastHost';

const EMPTY_LEDGER: LedgerSnapshot = {
  sheetId: null,
  records: [],
  customerProfiles: {},
  pendingCount: 0,
  pendingIds: [],
  failedIds: [],
  lastSyncedAt: null,
  lastError: null,
};

const INITIAL_SYNC: SyncStatus = {
  status: 'unconfigured',
  isOnline: true,
  pendingCount: 0,
  lastSyncedAt: null,
  lastError: null,
  sheetId: null,
  sheetTitle: null,
  sheetTabName: null,
};

export default function App() {
  const [loading, setLoading] = useState(true);
  const [fatalError, setFatalError] = useState<string | null>(null);
  const [appState, setAppState] = useState<PublicAppState | null>(null);
  const [ledger, setLedger] = useState<LedgerSnapshot>(EMPTY_LEDGER);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(INITIAL_SYNC);

  const [activeTab, setActiveTab] = useState<ActiveTab>('ledger');
  const [searchQuery, setSearchQuery] = useState('');
  const [datePreset, setDatePreset] = useState<DatePreset>('all');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [activeMonthLabel, setActiveMonthLabel] = useState<string | null>(null);
  const [customerFilter, setCustomerFilter] = useState('');
  const [viewMode, setViewMode] = useState<LedgerViewMode>('grouped');
  const [expandedDates, setExpandedDates] = useState<Set<string>>(() => new Set());
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(() => new Set());
  const [highlightedGroupKey, setHighlightedGroupKey] = useState<string | null>(null);

  const [showAddEntry, setShowAddEntry] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [bulkDeleteTarget, setBulkDeleteTarget] = useState<{
    mode: BulkDeleteMode;
    monthKey?: string | null;
    customerName?: string | null;
  } | null>(null);
  const [editingCustomerName, setEditingCustomerName] = useState<string | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const searchInputRef = useRef<HTMLInputElement>(null);

  const notify = useCallback((kind: ToastItem['kind'], message: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, kind, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Bootstrap from Electron main process & subscribe to live updates
  useEffect(() => {
    const bridge = window.filebase;
    if (!bridge) {
      setFatalError(
        'FileBase desktop bridge (window.filebase) is unavailable. Launch this app via Electron (`npm run dev`).',
      );
      setLoading(false);
      return;
    }

    let cancelled = false;
    bridge
      .bootstrap()
      .then((data) => {
        if (cancelled) return;
        setAppState({ settings: data.settings, auth: data.auth });
        setLedger(data.ledger);
        setSyncStatus(data.sync);
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setFatalError(err instanceof Error ? err.message : 'Failed to initialize FileBase.');
        setLoading(false);
      });

    const unsubSync = bridge.onSyncStatus((next) => setSyncStatus(next));
    const unsubLedger = bridge.onLedgerUpdated((next) => setLedger(next));
    const unsubAuth = bridge.onAuthStateChanged((next) => setAppState(next));

    // Monitor browser online/offline transitions and trigger auto-sync when internet returns
    const handleOnline = () => {
      void bridge.notifyNetworkStatus(true);
    };
    const handleOffline = () => {
      void bridge.notifyNetworkStatus(false);
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    void bridge.notifyNetworkStatus(navigator.onLine);

    return () => {
      cancelled = true;
      unsubSync();
      unsubLedger();
      unsubAuth();
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Apply light/dark theme class on <html>
  const theme = appState?.settings.theme ?? 'light';
  const currency = appState?.settings.currency ?? 'INR';

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  const handleSyncNow = useCallback(async () => {
    if (!window.filebase) return;
    if (!appState?.settings.sheetId) {
      setShowSettings(true);
      return;
    }
    try {
      const result = await window.filebase.syncNow({ pullAfterFlush: true, forceRetryErrors: true });
      setSyncStatus(result);
      if (result.status === 'synced') {
        notify('success', 'Synced to Google Sheets.');
      } else if (result.status === 'offline') {
        notify('info', `Offline — ${result.pendingCount} pending change${result.pendingCount === 1 ? '' : 's'} queued.`);
      } else if (result.status === 'auth_required') {
        notify('error', 'Google authorization expired. Open Settings to reconnect.');
      } else if (result.status === 'error') {
        notify('error', result.lastError || 'Sync failed.');
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Sync failed.');
    }
  }, [appState?.settings.sheetId, notify]);

  // Global keyboard shortcuts: Ctrl+N (quick-add), Ctrl+F (search), Ctrl+S (manual sync)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;
      const key = e.key.toLowerCase();

      if (key === 'n') {
        e.preventDefault();
        setShowImport(false);
        setShowSettings(false);
        setActiveTab('ledger');
        setShowAddEntry(true);
      } else if (key === 'f') {
        e.preventDefault();
        setShowImport(false);
        setShowSettings(false);
        setActiveTab('ledger');
        requestAnimationFrame(() => {
          searchInputRef.current?.focus();
          searchInputRef.current?.select();
        });
      } else if (key === 's') {
        e.preventDefault();
        void handleSyncNow();
      } else if (key === '1') {
        e.preventDefault();
        setShowImport(false);
        setShowSettings(false);
        setActiveTab('ledger');
      } else if (key === '2') {
        e.preventDefault();
        setShowImport(false);
        setShowSettings(false);
        setActiveTab('monthly');
      } else if (key === '3') {
        e.preventDefault();
        setShowImport(false);
        setShowSettings(false);
        setActiveTab('customers');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleSyncNow]);

  const handleToggleTheme = async () => {
    if (!window.filebase || !appState) return;
    const nextTheme = appState.settings.theme === 'light' ? 'dark' : 'light';
    const next = await window.filebase.updateSettings({ theme: nextTheme });
    setAppState(next);
  };

  const handleOpenSheet = async () => {
    if (!window.filebase) return;
    try {
      await window.filebase.openSheetInBrowser();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not open Google Sheet.');
    }
  };

  const handleAddBatch = async (payload: {
    records: NewRecordInput[];
    customerProfile?: {
      name: string;
      address: string;
      referencePerson: string;
      pendingAmount: number;
      extraAmount: number;
    };
  }) => {
    if (!window.filebase) return;
    const res = await window.filebase.addRecordsBatch(payload);
    setLedger(res.ledger);
    // Immediately expand BOTH the date and customer-visit dropdowns for newly added items
    setExpandedDates((prev) => {
      const next = new Set(prev);
      for (const rec of res.records) next.add(rec.date || 'Unknown');
      return next;
    });
    setExpandedGroups((prev) => {
      const next = new Set(prev);
      for (const rec of res.records) next.add(makeVisitGroupKey(rec.date, rec.customer_name));
      return next;
    });
    const total = roundMoney(res.records.reduce((s, r) => s + (r.total_price || 0), 0));
    notify(
      'success',
      res.records.length === 1
        ? `Added ${res.records[0].quantity} × ${res.records[0].item_name} — ${formatCurrency(total, currency)}`
        : `Added ${res.records.length} items for ${res.records[0].customer_name} — ${formatCurrency(total, currency)}`,
    );
  };

  const handleUpdateRecord = async (id: string, patch: Partial<NewRecordInput>) => {
    if (!window.filebase) return;
    try {
      const res = await window.filebase.updateRecord(id, patch);
      setLedger(res.ledger);
      notify('success', 'Entry updated.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not update entry.');
      throw err;
    }
  };

  const handleDeleteRecord = async (id: string) => {
    if (!window.filebase) return;
    try {
      const res = await window.filebase.deleteRecord(id);
      setLedger(res.ledger);
      notify('info', 'Entry deleted.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not delete entry.');
      throw err;
    }
  };

  const handleSaveCustomerProfile = async (payload: {
    name: string;
    address: string;
    referencePerson: string;
    pendingAmount: number;
    extraAmount: number;
    learnTerms?: Array<{ term: string; targetKind: 'address' | 'reference' }>;
  }) => {
    if (!window.filebase) return;
    const res = await window.filebase.upsertCustomerProfile(payload);
    setLedger(res.ledger);
    const learnedCount = res.reclassifiedCount || 0;
    if (payload.learnTerms && payload.learnTerms.length > 0) {
      notify(
        'success',
        learnedCount > 0
          ? `Updated ${payload.name} + reclassified ${learnedCount} other matching ${learnedCount === 1 ? 'customer' : 'customers'} & remembered.`
          : `Updated ${payload.name} & remembered classification for future imports.`,
      );
    } else {
      notify('success', `Updated details for ${payload.name}.`);
    }
  };

  const handleLedgerRefresh = async () => {
    if (!window.filebase) return;
    const data = await window.filebase.bootstrap();
    setAppState({ settings: data.settings, auth: data.auth });
    setLedger(data.ledger);
    setSyncStatus(data.sync);
  };

  // Derived autocomplete lists & last-used unit prices per item
  const customerSuggestions = useMemo(
    () => extractUniqueSorted(ledger.records, 'customer_name'),
    [ledger.records],
  );
  const itemSuggestions = useMemo(
    () => extractUniqueSorted(ledger.records, 'item_name'),
    [ledger.records],
  );
  const lastPriceByItem = useMemo(() => {
    const map = new Map<string, number>();
    const sorted = [...ledger.records].sort(
      (a, b) => b.date.localeCompare(a.date) || b.updated_at.localeCompare(a.updated_at),
    );
    for (const r of sorted) {
      const key = r.item_name.trim().toLowerCase();
      if (key && !map.has(key) && Number.isFinite(r.unit_price)) {
        map.set(key, r.unit_price);
      }
    }
    return map;
  }, [ledger.records]);

  const customerSummaries = useMemo(
    () => buildCustomerSummary(ledger.records, ledger.customerProfiles || {}),
    [ledger.records, ledger.customerProfiles],
  );
  const selectedCustomerProfile = useMemo(() => {
    const key = customerFilter.trim().toLowerCase();
    if (!key) return null;
    return ledger.customerProfiles?.[key] || null;
  }, [customerFilter, ledger.customerProfiles]);
  const monthlySummaries = useMemo(
    () => buildMonthlySummary(ledger.records),
    [ledger.records],
  );
  const lastCustomer = useMemo(() => {
    const sorted = [...ledger.records].sort(
      (a, b) => b.updated_at.localeCompare(a.updated_at) || b.date.localeCompare(a.date),
    );
    return sorted[0]?.customer_name || null;
  }, [ledger.records]);

  // Filtered & sorted ledger view (newest date first)
  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const presetRange = getPresetDateRange(datePreset);
    const start = datePreset === 'custom' ? customStart : presetRange?.start || '';
    const end = datePreset === 'custom' ? customEnd : presetRange?.end || '';
    const selectedCustomer = customerFilter.trim().toLowerCase();

    return ledger.records
      .filter((r) => {
        if (selectedCustomer && r.customer_name.trim().toLowerCase() !== selectedCustomer) {
          return false;
        }
        if (start && r.date < start) return false;
        if (end && r.date > end) return false;
        if (q) {
          const prof = ledger.customerProfiles?.[(r.customer_name || '').trim().toLowerCase()];
          const addr = prof?.address || '';
          const refP = prof?.referencePerson || '';
          const hay = `${r.customer_name} ${addr} ${refP} ${r.item_name} ${r.notes}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort(
        (a, b) =>
          b.date.localeCompare(a.date) || b.updated_at.localeCompare(a.updated_at),
      );
  }, [ledger.records, ledger.customerProfiles, searchQuery, datePreset, customStart, customEnd, customerFilter]);

  const filteredDateKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const r of filteredRecords) keys.add(r.date || 'Unknown');
    return Array.from(keys);
  }, [filteredRecords]);

  const filteredGroupKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const r of filteredRecords) keys.add(makeVisitGroupKey(r.date, r.customer_name));
    return Array.from(keys);
  }, [filteredRecords]);

  const filteredCustomerKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const r of filteredRecords) {
      keys.add(`cust:${(r.customer_name || 'Walk-in Customer').trim().toLowerCase()}`);
    }
    return Array.from(keys);
  }, [filteredRecords]);

  const allGroupsExpanded =
    viewMode === 'customer'
      ? filteredCustomerKeys.length > 0 && filteredCustomerKeys.every((k) => expandedGroups.has(k))
      : filteredDateKeys.length > 0 && filteredDateKeys.every((d) => expandedDates.has(d));

  const handleToggleDate = (date: string) => {
    setExpandedDates((prev) => {
      const next = new Set(prev);
      if (next.has(date)) next.delete(date);
      else next.add(date);
      return next;
    });
  };

  const handleToggleGroup = (groupKey: string) => {
    setExpandedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(groupKey)) next.delete(groupKey);
      else next.add(groupKey);
      return next;
    });
  };

  const handleToggleExpandAllGroups = () => {
    if (viewMode === 'customer') {
      const allOpen = filteredCustomerKeys.every((k) => expandedGroups.has(k));
      setExpandedGroups(allOpen ? new Set() : new Set(filteredCustomerKeys));
    } else if (viewMode === 'date') {
      const allOpen = filteredDateKeys.every((d) => expandedDates.has(d));
      setExpandedDates(allOpen ? new Set() : new Set(filteredDateKeys));
    } else {
      const allOpen = filteredDateKeys.every((d) => expandedDates.has(d));
      if (allOpen) {
        setExpandedDates(new Set());
        setExpandedGroups(new Set());
      } else {
        setExpandedDates(new Set(filteredDateKeys));
        setExpandedGroups(new Set(filteredGroupKeys));
      }
    }
  };

  const handleJumpToTransaction = useCallback((customerName: string, date: string) => {
    setCustomerFilter(customerName);
    setDatePreset('all');
    setCustomStart('');
    setCustomEnd('');
    setActiveMonthLabel(null);
    setSearchQuery('');
    setViewMode('grouped');
    setActiveTab('ledger');

    if (date) {
      const key = makeVisitGroupKey(date, customerName);
      setExpandedDates((prev) => {
        const next = new Set(prev);
        next.add(date);
        return next;
      });
      setExpandedGroups((prev) => {
        const next = new Set(prev);
        next.add(key);
        return next;
      });
      setHighlightedGroupKey(key);
      setTimeout(() => {
        setHighlightedGroupKey((curr) => (curr === key ? null : curr));
      }, 2800);
    }
  }, []);

  const filteredTotals = useMemo(() => {
    let totalQuantity = 0;
    let grandTotal = 0;
    for (const r of filteredRecords) {
      totalQuantity += r.quantity || 0;
      grandTotal += r.total_price || 0;
    }
    return {
      totalQuantity,
      grandTotal: roundMoney(grandTotal),
    };
  }, [filteredRecords]);

  const pendingIds = useMemo(() => new Set(ledger.pendingIds), [ledger.pendingIds]);
  const failedIds = useMemo(() => new Set(ledger.failedIds), [ledger.failedIds]);

  const hasActiveFilters = Boolean(
    searchQuery.trim() || customerFilter || datePreset !== 'all',
  );

  const resetFilters = () => {
    setSearchQuery('');
    setDatePreset('all');
    setCustomStart('');
    setCustomEnd('');
    setActiveMonthLabel(null);
    setCustomerFilter('');
  };

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center bg-[var(--fb-canvas)] text-[14px] font-medium text-[var(--fb-text-secondary)]">
        Loading FileBase…
      </div>
    );
  }

  if (fatalError || !appState) {
    return (
      <div className="flex h-full items-center justify-center bg-[var(--fb-canvas)] p-6">
        <div className="max-w-md rounded-xl border border-[var(--fb-danger-border)] bg-[var(--fb-surface)] p-6 text-center shadow-[var(--fb-shadow-md)]">
          <h1 className="text-[17px] font-bold text-[var(--fb-danger)]">Unable to start FileBase</h1>
          <p className="mt-2 text-[13.5px] text-[var(--fb-text-secondary)]">{fatalError}</p>
        </div>
      </div>
    );
  }

  const showOnboarding =
    !appState.settings.onboardingDismissed &&
    !appState.settings.sheetId &&
    !showSettings;

  return (
    <div className="fb-ambient-bg flex h-full flex-col text-[var(--fb-text)]">
      <HeaderBar
        activeTab={activeTab}
        onTabChange={setActiveTab}
        ledgerCount={ledger.records.length}
        monthCount={monthlySummaries.length}
        customerCount={customerSummaries.length}
        sheetTitle={appState.settings.sheetTitle}
        hasSheet={Boolean(appState.settings.sheetId)}
        syncStatus={syncStatus}
        theme={theme}
        onToggleTheme={() => void handleToggleTheme()}
        onSyncNow={() => void handleSyncNow()}
        onOpenSheet={() => void handleOpenSheet()}
        onOpenSettings={() => setShowSettings(true)}
      />

      {activeTab === 'ledger' ? (
        <main key="tab-ledger" className="animate-fb-in flex min-h-0 flex-1 flex-col">
          <FilterBar
            currency={currency}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            searchInputRef={searchInputRef}
            datePreset={datePreset}
            onDatePresetChange={(preset) => {
              setDatePreset(preset);
              if (preset !== 'custom') setActiveMonthLabel(null);
            }}
            customStart={customStart}
            customEnd={customEnd}
            onCustomStartChange={(val) => {
              setCustomStart(val);
              setActiveMonthLabel(null);
            }}
            onCustomEndChange={(val) => {
              setCustomEnd(val);
              setActiveMonthLabel(null);
            }}
            activeMonthLabel={activeMonthLabel}
            onClearMonthFilter={() => {
              setDatePreset('all');
              setCustomStart('');
              setCustomEnd('');
              setActiveMonthLabel(null);
            }}
            customerFilter={customerFilter}
            onCustomerFilterChange={setCustomerFilter}
            selectedCustomerProfile={selectedCustomerProfile}
            onEditCustomerProfile={(name) => setEditingCustomerName(name)}
            customers={customerSuggestions}
            hasActiveFilters={hasActiveFilters}
            onResetFilters={resetFilters}
            viewMode={viewMode}
            onViewModeChange={setViewMode}
            allGroupsExpanded={allGroupsExpanded}
            onToggleExpandAllGroups={handleToggleExpandAllGroups}
            dateGroupCount={viewMode === 'customer' ? filteredCustomerKeys.length : filteredDateKeys.length}
            onOpenAddEntry={() => setShowAddEntry(true)}
            onOpenImport={() => setShowImport(true)}
            onOpenBulkDelete={() => setBulkDeleteTarget({ mode: 'month' })}
            hasRecords={ledger.records.length > 0}
          />

          <LedgerTable
            records={filteredRecords}
            customerProfiles={ledger.customerProfiles || {}}
            totalUnfilteredCount={ledger.records.length}
            pendingIds={pendingIds}
            failedIds={failedIds}
            currency={currency}
            hasActiveFilters={hasActiveFilters}
            viewMode={viewMode}
            expandedDates={expandedDates}
            expandedGroups={expandedGroups}
            highlightedGroupKey={highlightedGroupKey}
            onToggleDate={handleToggleDate}
            onToggleGroup={handleToggleGroup}
            onUpdate={handleUpdateRecord}
            onDelete={handleDeleteRecord}
            onResetFilters={resetFilters}
            onOpenImport={() => setShowImport(true)}
            onFocusQuickAdd={() => setShowAddEntry(true)}
          />

          <SummaryFooter
            rowCount={filteredRecords.length}
            totalCount={ledger.records.length}
            totalQuantity={filteredTotals.totalQuantity}
            grandTotal={filteredTotals.grandTotal}
            currency={currency}
            hasActiveFilters={hasActiveFilters}
            onResetFilters={resetFilters}
          />
        </main>
      ) : activeTab === 'monthly' ? (
        <main key="tab-monthly" className="animate-fb-in flex min-h-0 flex-1 flex-col">
          <MonthlySummaryView
            months={monthlySummaries}
            currency={currency}
            onSelectMonth={(month) => {
              setDatePreset('custom');
              setCustomStart(month.startDate);
              setCustomEnd(month.endDate);
              setActiveMonthLabel(month.label);
              setCustomerFilter('');
              setSearchQuery('');
              setActiveTab('ledger');
            }}
            onDeleteMonth={(month) =>
              setBulkDeleteTarget({ mode: 'month', monthKey: month.monthKey })
            }
          />
        </main>
      ) : (
        <main key="tab-customers" className="animate-fb-in flex min-h-0 flex-1 flex-col">
          <CustomerSummaryView
            customers={customerSummaries}
            currency={currency}
            onSelectCustomer={(customerName) => {
              setCustomerFilter(customerName);
              setDatePreset('all');
              setCustomStart('');
              setCustomEnd('');
              setActiveMonthLabel(null);
              setSearchQuery('');
              setActiveTab('ledger');
            }}
            onJumpToTransaction={handleJumpToTransaction}
            onEditCustomer={(customerName) => setEditingCustomerName(customerName)}
            onDeleteCustomer={(customerName) =>
              setBulkDeleteTarget({ mode: 'customer', customerName })
            }
          />
        </main>
      )}

      {showAddEntry && (
        <AddEntryModal
          currency={currency}
          customerSuggestions={customerSuggestions}
          customerProfiles={ledger.customerProfiles || {}}
          itemSuggestions={itemSuggestions}
          lastPriceByItem={lastPriceByItem}
          lastCustomer={lastCustomer}
          onAddBatch={handleAddBatch}
          onClose={() => setShowAddEntry(false)}
        />
      )}

      {showImport && (
        <ImportModal
          currency={currency}
          hasGeminiApiKey={appState.auth.hasGeminiApiKey}
          onClose={() => setShowImport(false)}
          onImported={({ importedCount, skipped }) => {
            notify(
              'success',
              `Imported ${importedCount} row${importedCount === 1 ? '' : 's'}${skipped > 0 ? ` (${skipped} skipped)` : ''} — syncing to Google Sheets.`,
            );
          }}
        />
      )}

      {bulkDeleteTarget && (
        <BulkDeleteModal
          records={ledger.records}
          months={monthlySummaries}
          customers={customerSummaries}
          currency={currency}
          initialMode={bulkDeleteTarget.mode}
          initialMonthKey={bulkDeleteTarget.monthKey}
          initialCustomerName={bulkDeleteTarget.customerName}
          onClose={() => setBulkDeleteTarget(null)}
          onNotify={notify}
          onDeleted={(count, summaryLabel) => {
            if (bulkDeleteTarget.mode === 'all') {
              resetFilters();
            }
            notify(
              'info',
              `Deleted ${count} ${count === 1 ? 'entry' : 'entries'} (${summaryLabel}) — syncing to Google Sheets.`,
            );
          }}
        />
      )}

      {editingCustomerName && (
        <CustomerProfileModal
          customerName={editingCustomerName}
          initialProfile={ledger.customerProfiles?.[editingCustomerName.trim().toLowerCase()] || null}
          currency={currency}
          onSave={handleSaveCustomerProfile}
          onClose={() => setEditingCustomerName(null)}
        />
      )}

      {showSettings && (
        <SettingsModal
          appState={appState}
          onStateChange={setAppState}
          onLedgerRefresh={handleLedgerRefresh}
          onNotify={notify}
          onClose={() => setShowSettings(false)}
        />
      )}

      {showOnboarding && (
        <OnboardingModal
          appState={appState}
          onStateChange={setAppState}
          onLedgerRefresh={handleLedgerRefresh}
          onNotify={notify}
          onSkip={() => {
            if (!window.filebase) return;
            void window.filebase.updateSettings({ onboardingDismissed: true }).then(setAppState);
          }}
        />
      )}

      <ToastHost toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
