import { startTransition, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type React from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { IOS_SPRING_GENTLE } from './utils/motion';
import { runThemeTransition } from './utils/themeTransition';
import { BrandMark } from './components/BrandMark';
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
  formatDisplayDate,
  getPresetDateRange,
  makeVisitGroupKey,
  roundMoney,
} from './utils/format';
import { Sidebar } from './components/Sidebar';
import { MobileBottomTabs, MobileDrawer, MobileTopBar } from './components/MobileNav';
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
import { SpotlightSearchModal } from './components/SpotlightSearchModal';
import { AuthScreen, type AuthRoute } from './components/auth/AuthScreen';
import { ToastHost, type ToastItem } from './components/ToastHost';

function parseAuthHash(): AuthRoute {
  const hash = (window.location.hash || '').toLowerCase();
  if (hash === '#/signup') return '/signup';
  return '/login';
}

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

export interface AppProps {
  webRoute?: '/app' | '/login' | '/signup';
  onWebNavigate?: (
    to: '/' | '/privacy' | '/app' | '/login' | '/signup',
    opts?: { replace?: boolean },
  ) => void;
}

export default function App({ webRoute, onWebNavigate }: AppProps = {}) {
  const isWeb = Boolean(onWebNavigate);
  const [loading, setLoading] = useState(true);
  const [fatalError, setFatalError] = useState<string | null>(null);
  const [appState, setAppState] = useState<PublicAppState | null>(null);
  const [ledger, setLedger] = useState<LedgerSnapshot>(EMPTY_LEDGER);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(INITIAL_SYNC);

  const [activeTab, setActiveTab] = useState<ActiveTab>('ledger');
  const [searchQuery, setSearchQuery] = useState('');
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const [searchCollapsedDates, setSearchCollapsedDates] = useState<Set<string>>(() => new Set());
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
  const [offlineMode, setOfflineMode] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authRoute, setAuthRoute] = useState<AuthRoute>(() =>
    webRoute === '/signup' ? '/signup' : webRoute === '/login' ? '/login' : parseAuthHash(),
  );
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showSpotlight, setShowSpotlight] = useState(false);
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

  // Apply light/dark theme class on <html> only once settings are loaded
  // to prevent flashing light mode before bootstrap() resolves.
  const theme = appState?.settings.theme ?? 'dark';
  const currency = appState?.settings.currency ?? 'INR';

  useEffect(() => {
    if (!appState) return;
    document.documentElement.classList.toggle('dark', appState.settings.theme === 'dark');
  }, [appState]);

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

      if (key === 'k') {
        e.preventDefault();
        setShowSpotlight((prev) => !prev);
      } else if (key === 'n') {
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

  const handleToggleTheme = async (e?: React.MouseEvent<HTMLElement>) => {
    if (!window.filebase || !appState) return;
    const nextTheme = appState.settings.theme === 'light' ? 'dark' : 'light';
    runThemeTransition(() => {
      flushSync(() => {
        document.documentElement.classList.toggle('dark', nextTheme === 'dark');
        setAppState((prev) =>
          prev ? { ...prev, settings: { ...prev.settings, theme: nextTheme } } : prev,
        );
      });
    }, e);
    const next = await window.filebase.updateSettings({ theme: nextTheme });
    setAppState(next);
  };

  const navigateAuthRoute = useCallback(
    (next: AuthRoute) => {
      setAuthRoute(next);
      if (onWebNavigate) {
        onWebNavigate(next, { replace: true });
        return;
      }
      const targetHash = `#${next}`;
      if (window.location.hash !== targetHash) {
        window.history.replaceState(null, '', targetHash);
      }
    },
    [onWebNavigate],
  );

  // Sync authRoute with web History API prop when running as web companion
  useEffect(() => {
    if (webRoute === '/signup' || webRoute === '/login') {
      setAuthRoute(webRoute);
    }
  }, [webRoute]);

  // Keep authRoute synchronized with Electron hash navigation
  useEffect(() => {
    if (isWeb) return;
    const onHashChange = () => {
      const hash = (window.location.hash || '').toLowerCase();
      if (hash === '#/signup' || hash === '#/login') {
        setAuthRoute(hash.slice(1) as AuthRoute);
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [isWeb]);

  const isAuthenticated = Boolean(appState?.auth.isAuthenticated);

  // Route protection middleware (History API on web, hash routing in Electron)
  useEffect(() => {
    if (loading || fatalError || !appState) return;
    const needsSheetChoice = appState.auth.isAuthenticated && !appState.settings.sheetId;

    if (isWeb && onWebNavigate) {
      const isAuthPath = webRoute === '/login' || webRoute === '/signup';
      if (!isAuthenticated && !offlineMode) {
        if (!isAuthPath) {
          onWebNavigate('/login', { replace: true });
          setAuthRoute('/login');
        }
        return;
      }
      if ((isAuthenticated || offlineMode) && !showAuthModal && !needsSheetChoice) {
        if (webRoute !== '/app') {
          onWebNavigate('/app', { replace: true });
        }
      }
      return;
    }

    const hash = (window.location.hash || '').toLowerCase();
    const isAuthHash = hash === '#/login' || hash === '#/signup';

    if (!isAuthenticated && !offlineMode) {
      if (!isAuthHash) {
        window.history.replaceState(null, '', '#/login');
        setAuthRoute('/login');
      }
      return;
    }

    if ((isAuthenticated || offlineMode) && !showAuthModal && !needsSheetChoice) {
      if (hash !== '#/dashboard') {
        window.history.replaceState(null, '', '#/dashboard');
      }
    }
  }, [loading, fatalError, appState, isAuthenticated, offlineMode, showAuthModal, isWeb, webRoute, onWebNavigate]);

  // Prevent browser/phone Back button from bouncing an authenticated web user
  // back into `accounts.google.com` or stale `/login` / `/signup` entries.
  // NOTE: Chrome's History Manipulation Intervention skips `pushState` entries
  // created WITHOUT a user gesture, so we also arm the guard on the user's
  // first pointerdown/keydown inside `/app` so it becomes non-skippable.
  useEffect(() => {
    if (!isWeb || loading || fatalError || !isAuthenticated || showAuthModal) return;
    if (webRoute !== '/app') return;

    const armGuard = () => {
      const currentState = window.history.state as {
        fbGuard?: boolean;
        fbApp?: boolean;
        fbGestureArmed?: boolean;
      } | null;
      if (!currentState?.fbGestureArmed) {
        try {
          window.sessionStorage.removeItem('filebase_oauth_back_guard');
        } catch {
          // Ignore storage errors
        }
        window.history.replaceState({ fbGuard: true }, '', '/app');
        window.history.pushState({ fbApp: true, fbGestureArmed: true }, '', '/app');
      }
    };

    // Wait for a real user gesture so Chrome does NOT mark this entry skippable
    const onFirstGesture = () => {
      armGuard();
    };
    window.addEventListener('pointerdown', onFirstGesture, { once: true, capture: true });
    window.addEventListener('keydown', onFirstGesture, { once: true, capture: true });

    const onPopState = (e: PopStateEvent) => {
      const nextPath = (window.location.pathname || '').replace(/\/+$/, '').toLowerCase();
      const nextState = e.state as { fbGuard?: boolean; fbApp?: boolean } | null;
      if (
        nextState?.fbGuard ||
        nextPath === '/login' ||
        nextPath === '/signin' ||
        nextPath === '/signup' ||
        nextPath === '/register'
      ) {
        window.history.pushState({ fbApp: true, fbGestureArmed: true }, '', '/app');
      }
    };

    const onPageShow = (e: PageTransitionEvent) => {
      if (!e.persisted) return;
      const nextPath = (window.location.pathname || '').replace(/\/+$/, '').toLowerCase();
      if (
        nextPath === '/login' ||
        nextPath === '/signin' ||
        nextPath === '/signup' ||
        nextPath === '/register'
      ) {
        window.history.replaceState({ fbGuard: true }, '', '/app');
        window.history.pushState({ fbApp: true, fbGestureArmed: true }, '', '/app');
      }
    };

    window.addEventListener('popstate', onPopState);
    window.addEventListener('pageshow', onPageShow);
    return () => {
      window.removeEventListener('pointerdown', onFirstGesture, true);
      window.removeEventListener('keydown', onFirstGesture, true);
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('pageshow', onPageShow);
    };
  }, [isWeb, loading, fatalError, isAuthenticated, showAuthModal, webRoute]);

  const handleSignOut = async () => {
    if (window.filebase && appState?.auth.isAuthenticated) {
      try {
        const next = await window.filebase.signOutGoogle();
        setAppState(next);
      } catch (err) {
        notify('error', err instanceof Error ? err.message : 'Could not log out.');
      }
    }
    setOfflineMode(false);
    setShowSettings(false);
    setShowAuthModal(true);
    navigateAuthRoute('/login');
    notify('info', 'Logged out of Google account. Your local cache is still safe.');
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

  // Pre-sort & pre-index records once when data/profiles change so typing in search is instantaneous (zero Date/Intl work per keystroke).
  const searchIndex = useMemo(() => {
    const sorted = [...ledger.records].sort(
      (a, b) => b.date.localeCompare(a.date) || b.updated_at.localeCompare(a.updated_at),
    );
    const weekdayCache = new Map<string, string>();
    const displayDateCache = new Map<string, string>();

    return sorted.map((r) => {
      const date = r.date || 'Unknown';
      let displayDate = displayDateCache.get(date);
      if (displayDate === undefined) {
        displayDate = formatDisplayDate(date).toLowerCase();
        displayDateCache.set(date, displayDate);
      }
      let weekday = weekdayCache.get(date);
      if (weekday === undefined) {
        if (/^\d{4}-\d{2}-\d{2}$/.test(date)) {
          const [y, m, d] = date.split('-').map(Number);
          weekday = new Date(y, m - 1, d).toLocaleDateString('en-IN', { weekday: 'short' }).toLowerCase();
        } else {
          weekday = '';
        }
        weekdayCache.set(date, weekday);
      }
      const custLower = (r.customer_name || '').trim().toLowerCase();
      const prof = ledger.customerProfiles?.[custLower];
      const addrLower = (prof?.address || '').toLowerCase();
      const refLower = (prof?.referencePerson || '').toLowerCase();
      const itemLower = (r.item_name || '').toLowerCase();
      const notesLower = (r.notes || '').toLowerCase();
      return {
        record: r,
        custLower,
        personHay: `${custLower} ${addrLower} ${refLower}`,
        hay: `${date} ${displayDate} ${weekday} ${custLower} ${addrLower} ${refLower} ${itemLower} ${notesLower}`,
      };
    });
  }, [ledger.records, ledger.customerProfiles]);

  // Reset per-search manual date collapse overrides whenever the query changes or clears
  useEffect(() => {
    setSearchCollapsedDates((prev) => (prev.size > 0 ? new Set() : prev));
  }, [deferredSearchQuery]);

  // Filtered ledger view (uses pre-sorted searchIndex + deferred query for 0ms input latency)
  const { filteredRecords, autoExpandedSearchDates } = useMemo(() => {
    const q = deferredSearchQuery.trim().toLowerCase();
    const presetRange = getPresetDateRange(datePreset);
    const start = datePreset === 'custom' ? customStart : presetRange?.start || '';
    const end = datePreset === 'custom' ? customEnd : presetRange?.end || '';
    const selectedCustomer = customerFilter.trim().toLowerCase();
    const shouldAutoExpandDates = q.length >= 2 && viewMode === 'grouped';

    const records: typeof ledger.records = [];
    const autoDates = new Set<string>();

    for (let i = 0; i < searchIndex.length; i += 1) {
      const entry = searchIndex[i];
      const r = entry.record;
      if (selectedCustomer && entry.custLower !== selectedCustomer) continue;
      if (start && r.date < start) continue;
      if (end && r.date > end) continue;
      if (q && !entry.hay.includes(q)) continue;
      records.push(r);
      if (shouldAutoExpandDates && entry.personHay.includes(q)) {
        autoDates.add(r.date || 'Unknown');
      }
    }

    return { filteredRecords: records, autoExpandedSearchDates: autoDates };
  }, [searchIndex, deferredSearchQuery, datePreset, customStart, customEnd, customerFilter, viewMode]);

  const filteredDateKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const r of filteredRecords) keys.add(r.date || 'Unknown');
    return Array.from(keys);
  }, [filteredRecords]);

  // Derived expanded dates: NEVER mutates user's expandedDates during search,
  // so clearing the search bar instantly collapses search-opened dropdowns back to normal.
  const effectiveExpandedDates = useMemo(() => {
    if (autoExpandedSearchDates.size === 0) return expandedDates;
    const next = new Set(expandedDates);
    for (const d of autoExpandedSearchDates) {
      if (!searchCollapsedDates.has(d)) next.add(d);
    }
    return next;
  }, [expandedDates, autoExpandedSearchDates, searchCollapsedDates]);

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
      : filteredDateKeys.length > 0 && filteredDateKeys.every((d) => effectiveExpandedDates.has(d));

  const handleToggleDate = (date: string) => {
    if (autoExpandedSearchDates.has(date)) {
      const isCurrentlyOpen = effectiveExpandedDates.has(date);
      setSearchCollapsedDates((prev) => {
        const next = new Set(prev);
        if (isCurrentlyOpen) next.add(date);
        else next.delete(date);
        return next;
      });
      if (!isCurrentlyOpen) return;
      setExpandedDates((prev) => {
        if (!prev.has(date)) return prev;
        const next = new Set(prev);
        next.delete(date);
        return next;
      });
      return;
    }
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
    startTransition(() => {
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
    });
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
      <div className="fb-ambient-bg flex h-[100dvh] items-center justify-center text-[var(--fb-text-secondary)]">
        <motion.div
          initial={{ opacity: 0, scale: 0.94 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={IOS_SPRING_GENTLE}
          className="flex flex-col items-center gap-3.5"
        >
          <div className="relative flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--fb-glass-outer-border)] bg-[var(--fb-surface)]/80 shadow-[var(--fb-glass-shadow)] backdrop-blur-xl">
            <BrandMark size={32} />
          </div>
          <div className="flex flex-col items-center gap-1.5">
            <span className="text-[13.5px] font-semibold tracking-tight text-[var(--fb-text)]">
              FileBase
            </span>
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-[var(--fb-accent)]/25 border-t-[var(--fb-accent)]" />
          </div>
        </motion.div>
      </div>
    );
  }

  if (fatalError || !appState) {
    return (
      <div className="flex h-[100dvh] items-center justify-center bg-[var(--fb-canvas)] p-6">
        <div className="max-w-md rounded-xl border border-[var(--fb-danger-border)] bg-[var(--fb-surface)] p-6 text-center shadow-[var(--fb-shadow-md)]">
          <h1 className="text-[17px] font-bold text-[var(--fb-danger)]">Unable to start FileBase</h1>
          <p className="mt-2 text-[13.5px] text-[var(--fb-text-secondary)]">{fatalError}</p>
        </div>
      </div>
    );
  }

  // Consumer-ready Google-only auth gate: signed-out users see Sign In / Sign Up with Google,
  // and logging out drops cleanly back to /login (unless they explicitly chose offline mode).
  const showAuthScreen = showAuthModal || (!isAuthenticated && !offlineMode);

  if (showAuthScreen) {
    return (
      <>
        <AuthScreen
          route={authRoute}
          onNavigate={navigateAuthRoute}
          appState={appState}
          onGoHome={isWeb && onWebNavigate ? () => onWebNavigate('/') : undefined}
          onStateChange={setAppState}
          onLedgerRefresh={handleLedgerRefresh}
          onNotify={notify}
          onComplete={() => {
            setShowAuthModal(false);
            setOfflineMode(false);
            if (onWebNavigate) {
              onWebNavigate('/app', { replace: true });
            } else {
              window.history.replaceState(null, '', '#/dashboard');
            }
          }}
          onContinueOffline={() => {
            setShowAuthModal(false);
            setOfflineMode(true);
            if (onWebNavigate) {
              onWebNavigate('/app', { replace: true });
            } else {
              window.history.replaceState(null, '', '#/dashboard');
            }
            if (!window.filebase) return;
            void window.filebase.updateSettings({ onboardingDismissed: true }).then(setAppState);
          }}
        />
        <ToastHost toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  return (
    <MotionConfig reducedMotion="user">
    <motion.div
      initial={{ opacity: 0, scale: 0.988, y: 8 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      transition={IOS_SPRING_GENTLE}
      className="fb-ambient-bg flex h-[100dvh] flex-col overflow-hidden text-[var(--fb-text)] lg:flex-row"
    >
      <MobileTopBar
        drawerOpen={mobileDrawerOpen}
        onDrawerOpenChange={setMobileDrawerOpen}
        onOpenSpotlight={() => setShowSpotlight(true)}
        onOpenAddEntry={() => setShowAddEntry(true)}
        onGoHome={isWeb && onWebNavigate ? () => onWebNavigate('/') : undefined}
      />

      <Sidebar
        activeTab={activeTab}
        onTabChange={setActiveTab}
        ledgerCount={ledger.records.length}
        monthCount={monthlySummaries.length}
        customerCount={customerSummaries.length}
        hasSheet={Boolean(appState.settings.sheetId)}
        sheetUrl={appState.settings.sheetUrl}
        hasRecords={ledger.records.length > 0}
        syncStatus={syncStatus}
        theme={theme}
        onToggleTheme={(e) => void handleToggleTheme(e)}
        onSyncNow={() => void handleSyncNow()}
        onOpenSheet={() => void handleOpenSheet()}
        onOpenSettings={() => setShowSettings(true)}
        onOpenAddEntry={() => setShowAddEntry(true)}
        onOpenImport={() => setShowImport(true)}
        onOpenBulkDelete={() => setBulkDeleteTarget({ mode: 'month' })}
        onOpenSpotlight={() => setShowSpotlight(true)}
        onGoHome={isWeb && onWebNavigate ? () => onWebNavigate('/') : undefined}
      />

      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">

      {activeTab === 'ledger' ? (
        <main key="tab-ledger" className="animate-fb-in flex min-h-0 flex-1 flex-col overflow-hidden">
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
          />

          <LedgerTable
            records={filteredRecords}
            customerProfiles={ledger.customerProfiles || {}}
            totalUnfilteredCount={ledger.records.length}
            pendingIds={pendingIds}
            failedIds={failedIds}
            currency={currency}
            searchQuery={deferredSearchQuery}
            hasActiveFilters={hasActiveFilters}
            viewMode={viewMode}
            expandedDates={effectiveExpandedDates}
            expandedGroups={expandedGroups}
            highlightedGroupKey={highlightedGroupKey}
            onToggleDate={handleToggleDate}
            onToggleGroup={handleToggleGroup}
            onUpdate={handleUpdateRecord}
            onDelete={handleDeleteRecord}
            onBulkDeleteIds={async (ids, label) => {
              if (!window.filebase || ids.length === 0) return;
              const res = await window.filebase.bulkDeleteRecords(ids);
              setLedger(res.ledger);
              notify(
                'success',
                `Deleted ${res.deletedCount} ${res.deletedCount === 1 ? 'entry' : 'entries'} (${label}).`,
              );
            }}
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
      </div>

      <AnimatePresence>
      {showSpotlight && (
        <SpotlightSearchModal
          key="modal-spotlight"
          records={ledger.records}
          customers={customerSummaries}
          customerProfiles={ledger.customerProfiles || {}}
          months={monthlySummaries}
          currency={currency}
          theme={theme}
          onClose={() => setShowSpotlight(false)}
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
          onSelectMonth={(month) => {
            setDatePreset('custom');
            setCustomStart(month.startDate);
            setCustomEnd(month.endDate);
            setActiveMonthLabel(month.label);
            setCustomerFilter('');
            setSearchQuery('');
            setActiveTab('ledger');
          }}
          onOpenAddEntry={() => setShowAddEntry(true)}
          onOpenImport={() => setShowImport(true)}
          onSyncNow={() => void handleSyncNow()}
          onToggleTheme={() => void handleToggleTheme()}
          onOpenSettings={() => setShowSettings(true)}
        />
      )}

      {showAddEntry && (
        <AddEntryModal
          key="modal-add-entry"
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
          key="modal-import"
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
          key="modal-bulk-delete"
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
          key="modal-customer-profile"
          customerName={editingCustomerName}
          initialProfile={ledger.customerProfiles?.[editingCustomerName.trim().toLowerCase()] || null}
          currency={currency}
          onSave={handleSaveCustomerProfile}
          onClose={() => setEditingCustomerName(null)}
        />
      )}

      {showSettings && (
        <SettingsModal
          key="modal-settings"
          appState={appState}
          onStateChange={setAppState}
          onLedgerRefresh={handleLedgerRefresh}
          onSignOut={handleSignOut}
          onNotify={notify}
          onClose={() => setShowSettings(false)}
        />
      )}
      </AnimatePresence>

      <MobileBottomTabs
        activeTab={activeTab}
        onTabChange={setActiveTab}
        onOpenAddEntry={() => setShowAddEntry(true)}
        onOpenMenu={() => setMobileDrawerOpen(true)}
      />

      <MobileDrawer
        drawerOpen={mobileDrawerOpen}
        onDrawerOpenChange={setMobileDrawerOpen}
        hasSheet={Boolean(appState.settings.sheetId)}
        sheetUrl={appState.settings.sheetUrl}
        hasRecords={ledger.records.length > 0}
        syncStatus={syncStatus}
        theme={theme}
        isWeb={isWeb}
        onToggleTheme={(e) => void handleToggleTheme(e)}
        onSyncNow={() => void handleSyncNow()}
        onOpenSheet={() => void handleOpenSheet()}
        onOpenSettings={() => setShowSettings(true)}
        onOpenImport={() => setShowImport(true)}
        onOpenBulkDelete={() => setBulkDeleteTarget({ mode: 'month' })}
        onWebNavigate={onWebNavigate}
      />

      <ToastHost toasts={toasts} onDismiss={dismissToast} />
    </motion.div>
    </MotionConfig>
  );
}
