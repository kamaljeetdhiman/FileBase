import type {
  AppSettings,
  CustomerProfile,
  LedgerRecord,
  LedgerSnapshot,
  PublicAppState,
} from '../types';
import { DEFAULT_TAB_NAME, buildSheetUrl } from './webConstants';

const STORAGE_KEY = 'filebase_web_state_v1';

export interface WebAuthData {
  clientId: string;
  accessToken: string | null;
  tokenExpiresAt: number;
  userEmail: string | null;
  geminiApiKey: string;
}

export interface WebPendingAction {
  id: string;
  type: 'upsert' | 'delete' | 'bulk_delete' | 'customers_sync';
  recordId?: string;
  ids?: string[];
  attempts: number;
  lastError: string;
  createdAt: string;
}

export interface WebHeaderHints {
  locations: string[];
  references: string[];
}

export interface WebPersistedState {
  settings: Omit<AppSettings, 'sheetUrl'>;
  auth: WebAuthData;
  records: LedgerRecord[];
  baseRecords: LedgerRecord[] | null;
  customerProfiles: Record<string, CustomerProfile>;
  headerHints?: WebHeaderHints;
  pendingQueue: WebPendingAction[];
  lastSyncedAt: string | null;
  lastError: string | null;
}

function getDefaultState(): WebPersistedState {
  return {
    settings: {
      sheetId: null,
      sheetTitle: null,
      sheetTabName: DEFAULT_TAB_NAME,
      numericSheetId: null,
      currency: 'INR',
      theme: 'dark', // Web companion defaults to dark-mode iOS aesthetic
      writeFormula: true,
      sheetLayout: 'clinic',
      onboardingDismissed: false,
    },
    auth: {
      clientId: '',
      accessToken: null,
      tokenExpiresAt: 0,
      userEmail: null,
      geminiApiKey: '',
    },
    records: [],
    baseRecords: null,
    customerProfiles: {},
    pendingQueue: [],
    lastSyncedAt: null,
    lastError: null,
  };
}

export function loadWebState(): WebPersistedState {
  const defaults = getDefaultState();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<WebPersistedState>;
    return {
      settings: {
        ...defaults.settings,
        ...(parsed.settings || {}),
      },
      auth: {
        ...defaults.auth,
        ...(parsed.auth || {}),
      },
      records: Array.isArray(parsed.records) ? parsed.records : [],
      baseRecords: Array.isArray(parsed.baseRecords) ? parsed.baseRecords : null,
      customerProfiles:
        parsed.customerProfiles && typeof parsed.customerProfiles === 'object'
          ? parsed.customerProfiles
          : {},
      headerHints:
        parsed.headerHints && typeof parsed.headerHints === 'object'
          ? {
              locations: Array.isArray(parsed.headerHints.locations)
                ? parsed.headerHints.locations
                : [],
              references: Array.isArray(parsed.headerHints.references)
                ? parsed.headerHints.references
                : [],
            }
          : { locations: [], references: [] },
      pendingQueue: Array.isArray(parsed.pendingQueue) ? parsed.pendingQueue : [],
      lastSyncedAt: parsed.lastSyncedAt || null,
      lastError: parsed.lastError || null,
    };
  } catch {
    return defaults;
  }
}

export function saveWebState(state: WebPersistedState): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function getEnvWebClientId(): string {
  const val = String(import.meta.env.VITE_GOOGLE_WEB_CLIENT_ID || '').trim();
  return val;
}

export function resolveWebClientId(state: WebPersistedState): string {
  return state.auth.clientId.trim() || getEnvWebClientId();
}

export function isWebTokenValid(state: WebPersistedState): boolean {
  return Boolean(
    state.auth.accessToken &&
      state.auth.tokenExpiresAt > Date.now() + 15_000,
  );
}

export function toPublicAppState(state: WebPersistedState): PublicAppState {
  const envClientId = getEnvWebClientId();
  const effectiveClientId = resolveWebClientId(state);
  const authenticated = isWebTokenValid(state);
  return {
    settings: {
      ...state.settings,
      sheetUrl: buildSheetUrl(state.settings.sheetId, state.settings.numericSheetId),
    },
    auth: {
      encryptionAvailable: true,
      hasBundledOAuth: Boolean(envClientId),
      hasOAuthConfig: Boolean(effectiveClientId),
      hasClientId: Boolean(effectiveClientId),
      clientId: '',
      hasClientSecret: false, // Public Web OAuth uses redirect flow (no secret in browser)
      hasGeminiApiKey: Boolean(state.auth.geminiApiKey),
      isAuthenticated: authenticated,
      hasRefreshToken: false,
      userEmail: state.auth.userEmail || null,
    },
  };
}

export function toLedgerSnapshot(state: WebPersistedState): LedgerSnapshot {
  const pendingIds = new Set<string>();
  const failedIds = new Set<string>();
  for (const item of state.pendingQueue) {
    if (item.recordId) {
      pendingIds.add(item.recordId);
      if (item.attempts > 0 && item.lastError) failedIds.add(item.recordId);
    }
    if (Array.isArray(item.ids)) {
      for (const id of item.ids) {
        pendingIds.add(id);
        if (item.attempts > 0 && item.lastError) failedIds.add(id);
      }
    }
  }
  return {
    sheetId: state.settings.sheetId,
    records: state.records,
    customerProfiles: state.customerProfiles,
    pendingCount: state.pendingQueue.length,
    pendingIds: Array.from(pendingIds),
    failedIds: Array.from(failedIds),
    lastSyncedAt: state.lastSyncedAt,
    lastError: state.lastError,
  };
}
