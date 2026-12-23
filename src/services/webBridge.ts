import * as XLSX from 'xlsx';
import type {
  CustomerProfile,
  FileBaseBridge,
  LedgerRecord,
  LedgerSnapshot,
  NewRecordInput,
  PublicAppState,
  SyncStatus,
} from '../types';
import {
  DEFAULT_SHEET_TITLE,
  DEFAULT_TAB_NAME,
  GOOGLE_SCOPES,
  buildSheetUrl,
  roundMoney,
  roundQty,
  threeWayMergeRecords,
} from './webConstants';
import {
  buildImportPreviewFromWorkbook,
  extractMappedRowsFromWorkbook,
} from './webImporter';
import {
  connectExistingSheetWeb,
  createLedgerSheetWeb,
  fetchUserEmailWeb,
  findExistingLedgerSheetWeb,
  pullAllFromSheetWeb,
  pushAllToSheetWeb,
  type SheetApiError,
} from './webSheetsClient';
import {
  isWebTokenValid,
  loadWebState,
  resolveWebClientId,
  saveWebState,
  toLedgerSnapshot,
  toPublicAppState,
  type WebPersistedState,
} from './webStore';

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: {
          revoke?: (token: string, done?: () => void) => void;
          initTokenClient?: (config: {
            client_id: string;
            scope: string;
            prompt?: string;
            callback: (resp: {
              access_token?: string;
              expires_in?: number | string;
              error?: string;
              error_description?: string;
            }) => void;
            error_callback?: (err: { type?: string; message?: string }) => void;
          }) => {
            requestAccessToken: (override?: { prompt?: string }) => void;
          };
        };
      };
    };
  }
}

function makeId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `fb-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function pickLocalFile(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.xlsx,.xls,.csv';
    input.style.display = 'none';
    document.body.appendChild(input);

    let settled = false;
    const finish = (file: File | null) => {
      if (settled) return;
      settled = true;
      window.removeEventListener('focus', onFocus);
      input.remove();
      resolve(file);
    };
    const onFocus = () => {
      setTimeout(() => finish(input.files?.[0] || null), 300);
    };
    input.addEventListener('change', () => finish(input.files?.[0] || null), { once: true });
    window.addEventListener('focus', onFocus, { once: true });
    input.click();
  });
}

function downloadCsvFile(filename: string, records: LedgerRecord[]): void {
  const esc = (v: unknown) => {
    const s = String(v ?? '');
    if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  };
  const header = ['ID', 'Date', 'Customer Name', 'Item Name', 'Quantity', 'Unit Price', 'Total Price', 'Notes', 'Updated At'];
  const lines = [
    header.map(esc).join(','),
    ...records.map((r) =>
      [r.id, r.date, r.customer_name, r.item_name, r.quantity, r.unit_price, r.total_price, r.notes, r.updated_at]
        .map(esc)
        .join(','),
    ),
  ];
  const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Creates a browser-native implementation of `FileBaseBridge` so the exact same
 * React UI components run seamlessly on the web, mobile, and tablet while syncing
 * 1:1 with the user's Google Sheet (monthly tabs, Clinic Register / Flat layouts).
 */
export function createWebBridge(): FileBaseBridge {
  let state: WebPersistedState = loadWebState();
  let isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
  let syncStateKind: SyncStatus['status'] = 'idle';
  let inFlightSync: Promise<SyncStatus> | null = null;
  let backoffTimer: ReturnType<typeof setTimeout> | null = null;
  let backoffAttempt = 0;
  let nextRetryAt: number | null = null;
  let pendingTokenReject: ((err: Error) => void) | null = null;

  const workbookCache = new Map<string, { name: string; wb: XLSX.WorkBook }>();

  const syncListeners = new Set<(s: SyncStatus) => void>();
  const ledgerListeners = new Set<(s: LedgerSnapshot) => void>();
  const authListeners = new Set<(s: PublicAppState) => void>();

  const persist = () => saveWebState(state);

  const buildStatus = (): SyncStatus => {
    const authValid = isWebTokenValid(state);
    let status = syncStateKind;
    if (inFlightSync) {
      status = 'syncing';
    } else if (!authValid || !state.settings.sheetId) {
      status = syncStateKind === 'auth_required' ? 'auth_required' : 'unconfigured';
    } else if (!isOnline) {
      status = 'offline';
    }
    return {
      status,
      isOnline,
      pendingCount: state.pendingQueue.length,
      retryInSeconds: nextRetryAt ? Math.max(1, Math.ceil((nextRetryAt - Date.now()) / 1000)) : null,
      lastSyncedAt: state.lastSyncedAt,
      lastError: state.lastError,
      sheetId: state.settings.sheetId,
      sheetTitle: state.settings.sheetTitle,
      sheetTabName: state.settings.sheetTabName,
    };
  };

  const emitStatus = () => {
    const st = buildStatus();
    syncListeners.forEach((cb) => cb(st));
  };
  const emitLedger = () => {
    const snap = toLedgerSnapshot(state);
    ledgerListeners.forEach((cb) => cb(snap));
  };
  const emitAuth = () => {
    const pub = toPublicAppState(state);
    authListeners.forEach((cb) => cb(pub));
  };

  const clearBackoff = () => {
    if (backoffTimer) {
      clearTimeout(backoffTimer);
      backoffTimer = null;
    }
    nextRetryAt = null;
  };

  const scheduleBackoff = () => {
    clearBackoff();
    const delay = Math.min(30_000, 3000 * Math.pow(2, backoffAttempt));
    backoffAttempt = Math.min(backoffAttempt + 1, 6);
    nextRetryAt = Date.now() + delay;
    backoffTimer = setTimeout(() => {
      backoffTimer = null;
      nextRetryAt = null;
      if (syncStateKind !== 'auth_required') {
        void syncNow({ pullAfterFlush: true });
      }
    }, delay);
  };

  const enqueueSync = () => {
    persist();
    emitLedger();
    emitStatus();
    if (isOnline && isWebTokenValid(state) && state.settings.sheetId) {
      setTimeout(() => {
        void syncNow({ pullAfterFlush: true });
      }, 350);
    }
  };

  const syncNow = async (_options?: {
    pullAfterFlush?: boolean;
    forceRetryErrors?: boolean;
  }): Promise<SyncStatus> => {
    if (inFlightSync) return inFlightSync;
    if (!state.settings.sheetId) {
      syncStateKind = 'unconfigured';
      emitStatus();
      return buildStatus();
    }
    if (!isWebTokenValid(state)) {
      syncStateKind = 'auth_required';
      state.lastError = 'Google session expired. Sign in again to resume syncing.';
      persist();
      emitStatus();
      return buildStatus();
    }
    if (!isOnline) {
      syncStateKind = 'offline';
      emitStatus();
      return buildStatus();
    }

    const token = state.auth.accessToken!;
    const sheetId = state.settings.sheetId;

    inFlightSync = (async () => {
      clearBackoff();
      syncStateKind = 'syncing';
      state.lastError = null;
      emitStatus();

      try {
        // 1. Pull remote state from Google Sheets
        const remote = await pullAllFromSheetWeb(
          token,
          sheetId,
          state.settings.sheetTabName || DEFAULT_TAB_NAME,
        );

        // 2. 3-way merge against baseRecords (preserves desktop, web & sheet edits)
        const { merged } = threeWayMergeRecords(
          state.baseRecords,
          state.records,
          remote.records,
        );

        const mergedProfiles: Record<string, CustomerProfile> = {
          ...remote.customerProfiles,
        };
        for (const [key, localProf] of Object.entries(state.customerProfiles)) {
          const remoteProf = mergedProfiles[key];
          if (!remoteProf) {
            mergedProfiles[key] = localProf;
          } else {
            const lt = Date.parse(localProf.updated_at || '') || 0;
            const rt = Date.parse(remoteProf.updated_at || '') || 0;
            if (lt >= rt) mergedProfiles[key] = localProf;
          }
        }

        // 3. Push merged state back if local queue had pending changes or remote missed records
        const needsPush =
          state.pendingQueue.length > 0 ||
          merged.length !== remote.records.length ||
          merged.some((rec) => !remote.records.some((r) => r.id === rec.id));

        if (needsPush) {
          await pushAllToSheetWeb(token, sheetId, merged, mergedProfiles, {
            writeFormula: state.settings.writeFormula,
            sheetLayout: state.settings.sheetLayout,
          });
        }

        const now = new Date().toISOString();
        state.records = merged;
        state.baseRecords = merged.map((r) => ({ ...r }));
        state.customerProfiles = mergedProfiles;
        state.pendingQueue = [];
        state.lastSyncedAt = now;
        state.lastError = null;
        backoffAttempt = 0;
        syncStateKind = 'synced';
        inFlightSync = null;
        persist();
        emitLedger();
        emitStatus();
      } catch (err) {
        const apiErr = err as SheetApiError;
        const msg = apiErr?.message || 'Sync interrupted.';
        state.lastError = msg;
        inFlightSync = null;
        if (apiErr?.status === 401 || apiErr?.code === 'NOT_AUTHENTICATED') {
          syncStateKind = 'auth_required';
          state.auth.accessToken = null;
          state.auth.tokenExpiresAt = 0;
          emitAuth();
        } else {
          syncStateKind = isOnline ? 'waiting' : 'offline';
          if (isOnline) scheduleBackoff();
        }
        persist();
        emitStatus();
      } finally {
        inFlightSync = null;
      }

      return buildStatus();
    })();

    return inFlightSync;
  };

  const upsertProfileLocal = (payload: {
    name: string;
    address?: string;
    referencePerson?: string;
    pendingAmount?: number;
    extraAmount?: number;
  }): CustomerProfile => {
    const cleanName = String(payload.name || '').trim();
    const key = cleanName.toLowerCase();
    const existing = state.customerProfiles[key];
    const profile: CustomerProfile = {
      name: cleanName,
      address:
        payload.address !== undefined ? String(payload.address).trim() : existing?.address || '',
      referencePerson:
        payload.referencePerson !== undefined
          ? String(payload.referencePerson).trim()
          : existing?.referencePerson || '',
      pendingAmount:
        payload.pendingAmount !== undefined
          ? Math.max(0, roundMoney(payload.pendingAmount))
          : existing?.pendingAmount || 0,
      extraAmount:
        payload.extraAmount !== undefined
          ? Math.max(0, roundMoney(payload.extraAmount))
          : existing?.extraAmount || 0,
      updated_at: new Date().toISOString(),
    };
    state.customerProfiles[key] = profile;
    return profile;
  };

  const OAUTH_PENDING_KEY = 'filebase_web_oauth_pending';

  const completeRedirectIfPresent = async () => {
    const rawHash = window.location.hash || '';
    if (!rawHash.includes('access_token=') && !rawHash.includes('error=')) return;

    const params = new URLSearchParams(rawHash.startsWith('#') ? rawHash.slice(1) : rawHash);
    // Strip token/error from address bar immediately and mark session so /app traps Back button
    window.history.replaceState({ fbGuard: true }, '', window.location.pathname + window.location.search);
    try {
      window.sessionStorage.setItem('filebase_oauth_back_guard', '1');
    } catch {
      // Ignore sessionStorage errors
    }

    const savedRaw = window.sessionStorage.getItem(OAUTH_PENDING_KEY);
    window.sessionStorage.removeItem(OAUTH_PENDING_KEY);
    let pending: {
      state?: string;
      mode?: 'signup' | 'signin';
      autoCreateSheet?: boolean;
      sheetTitle?: string;
    } | null = null;
    try {
      pending = savedRaw ? JSON.parse(savedRaw) : null;
    } catch {
      pending = null;
    }

    const oauthErr = params.get('error');
    if (oauthErr) {
      state.lastError = params.get('error_description') || oauthErr;
      syncStateKind = 'auth_required';
      persist();
      emitStatus();
      return;
    }

    const returnedState = params.get('state') || '';
    if (pending?.state && returnedState && pending.state !== returnedState) {
      state.lastError = 'Google sign-in state mismatch. Please try again.';
      syncStateKind = 'auth_required';
      persist();
      emitStatus();
      return;
    }

    const accessToken = params.get('access_token');
    if (!accessToken) return;

    const expiresIn = Number(params.get('expires_in')) || 3500;
    state.auth.accessToken = accessToken;
    state.auth.tokenExpiresAt = Date.now() + expiresIn * 1000;
    // Persist token immediately so Back/refresh during sheet lookup never loses the session
    persist();
    state.auth.userEmail = await fetchUserEmailWeb(accessToken);
    persist();

    if (!state.settings.sheetId) {
      try {
        const targetTitle = pending?.sheetTitle || DEFAULT_SHEET_TITLE;
        // Always reuse an existing "Business Ledger" sheet in Drive first
        // so PC, mobile, and tablet share the EXACT same sheet instead of creating duplicates!
        const existing = await findExistingLedgerSheetWeb(accessToken, targetTitle);
        if (existing) {
          state.settings.sheetId = existing.spreadsheetId;
          state.settings.sheetTitle = existing.sheetTitle;
          state.settings.sheetTabName = existing.sheetTabName;
          state.settings.numericSheetId = existing.numericSheetId;
        } else if (pending?.autoCreateSheet) {
          const created = await createLedgerSheetWeb(accessToken, targetTitle);
          state.settings.sheetId = created.spreadsheetId;
          state.settings.sheetTitle = created.sheetTitle;
          state.settings.sheetTabName = created.sheetTabName;
          state.settings.numericSheetId = created.numericSheetId;
        }
      } catch (err) {
        state.lastError =
          err instanceof Error ? err.message : 'Could not connect or create Business Ledger sheet.';
      }
    }

    syncStateKind = state.settings.sheetId ? 'idle' : 'unconfigured';
    persist();
    emitAuth();
    emitStatus();

    // Always run an initial pull/sync if returning from OAuth redirect with a connected sheet
    if (state.settings.sheetId) {
      await syncNow({ pullAfterFlush: true });
    }
  };

  const bridge: FileBaseBridge = {
    async bootstrap() {
      await completeRedirectIfPresent();
      emitAuth();
      return {
        ...toPublicAppState(state),
        ledger: toLedgerSnapshot(state),
        sync: buildStatus(),
        appVersion: '1.0.0-web',
      };
    },

    async updateSettings(patch) {
      state.settings = {
        ...state.settings,
        ...patch,
      };
      persist();
      emitAuth();
      return toPublicAppState(state);
    },

    async openSheetInBrowser() {
      const url = buildSheetUrl(state.settings.sheetId, state.settings.numericSheetId);
      if (!url) throw new Error('No Google Sheet is connected yet. Connect or create one in Settings.');
      const win = window.open(url, '_blank', 'noopener,noreferrer');
      if (!win) {
        throw new Error('Browser blocked opening Google Sheets. Allow popups for this site or open it from Settings.');
      }
      return { opened: true, url };
    },

    async openExternalUrl(url) {
      window.open(url, '_blank', 'noopener,noreferrer');
      return { opened: true };
    },

    async getDiagnostics() {
      return {
        userDataDir: 'Browser Storage (localStorage)',
        cachePath: 'localStorage/filebase_web_state_v1',
        pendingQueueLength: state.pendingQueue.length,
        pendingActionCount: state.pendingQueue.length,
        recordCount: state.records.length,
        lastSyncedAt: state.lastSyncedAt,
        lastError: state.lastError,
        recentQueueErrors: state.pendingQueue
          .filter((q) => q.lastError)
          .slice(-5)
          .map((q) => ({ type: q.type, attempts: q.attempts, lastError: q.lastError })),
      };
    },

    async saveOAuthCredentials({ clientId }) {
      state.auth.clientId = String(clientId || '').trim();
      persist();
      emitAuth();
      return toPublicAppState(state);
    },

    signInWithGoogle(options) {
      const clientId = resolveWebClientId(state);
      if (!clientId) {
        return Promise.reject(
          new Error(
            'Web Google OAuth Client ID is not configured yet. Set VITE_GOOGLE_WEB_CLIENT_ID in your deployment environment, or continue offline to try the app.',
          ),
        );
      }

      const startRedirectFallback = (): Promise<never> => {
        const csrfState = makeId();
        try {
          window.sessionStorage.setItem(
            OAUTH_PENDING_KEY,
            JSON.stringify({
              state: csrfState,
              mode: options?.mode || 'signin',
              autoCreateSheet: Boolean(options?.autoCreateSheet),
              sheetTitle: options?.sheetTitle || DEFAULT_SHEET_TITLE,
            }),
          );
        } catch {
          // Ignore sessionStorage errors
        }

        const redirectUri = `${window.location.origin}/app`;
        const authParams = new URLSearchParams({
          client_id: clientId,
          redirect_uri: redirectUri,
          response_type: 'token',
          scope: GOOGLE_SCOPES,
          include_granted_scopes: 'true',
          prompt: options?.mode === 'signup' ? 'consent' : 'select_account',
          state: csrfState,
        });

        window.location.replace(`https://accounts.google.com/o/oauth2/v2/auth?${authParams.toString()}`);
        return new Promise(() => {});
      };

      const initTokenClient = window.google?.accounts?.oauth2?.initTokenClient;
      if (typeof initTokenClient !== 'function') {
        // GIS script hasn't loaded (offline/adblocker) — fall back cleanly to redirect flow
        return startRedirectFallback();
      }

      // Option A (Preferred): Google Identity Services Popup Auth.
      // Main browser tab NEVER navigates to accounts.google.com, so pressing Back
      // cannot ever return to Google's account picker.
      return new Promise((resolve, reject) => {
        pendingTokenReject = reject;
        const tokenClient = initTokenClient({
          client_id: clientId,
          scope: GOOGLE_SCOPES,
          prompt: options?.mode === 'signup' ? 'consent' : 'select_account',
          callback: (resp) => {
            pendingTokenReject = null;
            if (resp.error || !resp.access_token) {
              if (resp.error === 'access_denied' || resp.error === 'popup_closed') {
                reject(new Error('Sign-in cancelled.'));
              } else {
                reject(new Error(resp.error_description || resp.error || 'Google sign-in failed.'));
              }
              return;
            }
            const accessToken = resp.access_token;
            const expiresIn = Number(resp.expires_in) || 3500;
            void (async () => {
              let autoCreatedSheet = false;
              state.auth.accessToken = accessToken;
              state.auth.tokenExpiresAt = Date.now() + expiresIn * 1000;
              persist();
              try {
                state.auth.userEmail = await fetchUserEmailWeb(accessToken);
                persist();
              } catch {
                // Non-fatal if userinfo fails
              }

              if (!state.settings.sheetId) {
                try {
                  const targetTitle = options?.sheetTitle || DEFAULT_SHEET_TITLE;
                  const existing = await findExistingLedgerSheetWeb(accessToken, targetTitle);
                  if (existing) {
                    state.settings.sheetId = existing.spreadsheetId;
                    state.settings.sheetTitle = existing.sheetTitle;
                    state.settings.sheetTabName = existing.sheetTabName;
                    state.settings.numericSheetId = existing.numericSheetId;
                  } else if (options?.autoCreateSheet) {
                    const created = await createLedgerSheetWeb(accessToken, targetTitle);
                    state.settings.sheetId = created.spreadsheetId;
                    state.settings.sheetTitle = created.sheetTitle;
                    state.settings.sheetTabName = created.sheetTabName;
                    state.settings.numericSheetId = created.numericSheetId;
                    autoCreatedSheet = true;
                  }
                } catch (err) {
                  state.lastError =
                    err instanceof Error
                      ? err.message
                      : 'Could not connect or create Business Ledger sheet.';
                }
              }

              syncStateKind = state.settings.sheetId ? 'idle' : 'unconfigured';
              persist();
              emitAuth();
              emitStatus();

              if (state.settings.sheetId) {
                void syncNow({ pullAfterFlush: true });
              }

              resolve({
                ...toPublicAppState(state),
                autoCreatedSheet,
              });
            })();
          },
          error_callback: (err) => {
            pendingTokenReject = null;
            if (err?.type === 'popup_failed_to_open') {
              // Browser blocked popup (strict mobile setting) — fall back to redirect
              void startRedirectFallback();
              return;
            }
            if (err?.type === 'popup_closed') {
              reject(new Error('Sign-in cancelled.'));
              return;
            }
            reject(new Error(err?.message || 'Google sign-in popup was closed.'));
          },
        });

        try {
          tokenClient.requestAccessToken({
            prompt: options?.mode === 'signup' ? 'consent' : 'select_account',
          });
        } catch {
          pendingTokenReject = null;
          void startRedirectFallback();
        }
      });
    },

    async cancelSignIn() {
      if (pendingTokenReject) {
        pendingTokenReject(new Error('Sign-in cancelled.'));
        pendingTokenReject = null;
      }
      return { cancelled: true };
    },

    async signOutGoogle() {
      const tok = state.auth.accessToken;
      if (tok && window.google?.accounts?.oauth2?.revoke) {
        try {
          window.google.accounts.oauth2.revoke(tok);
        } catch {
          // Ignore revoke failures
        }
      }
      clearBackoff();
      state.auth.accessToken = null;
      state.auth.tokenExpiresAt = 0;
      state.auth.userEmail = null;
      syncStateKind = 'unconfigured';
      persist();
      emitAuth();
      emitStatus();
      return toPublicAppState(state);
    },

    async clearAllCredentials() {
      state.auth = {
        clientId: '',
        accessToken: null,
        tokenExpiresAt: 0,
        userEmail: null,
        geminiApiKey: '',
      };
      persist();
      emitAuth();
      return toPublicAppState(state);
    },

    async createNewSheet(title) {
      if (!isWebTokenValid(state)) {
        throw new Error('Please sign in with Google first.');
      }
      const created = await createLedgerSheetWeb(state.auth.accessToken!, title || DEFAULT_SHEET_TITLE);
      state.settings.sheetId = created.spreadsheetId;
      state.settings.sheetTitle = created.sheetTitle;
      state.settings.sheetTabName = created.sheetTabName;
      state.settings.numericSheetId = created.numericSheetId;
      state.baseRecords = [];
      state.pendingQueue = [];
      syncStateKind = 'synced';
      state.lastSyncedAt = new Date().toISOString();
      persist();
      emitAuth();
      emitLedger();
      emitStatus();
      return { ...toPublicAppState(state), ledger: toLedgerSnapshot(state) };
    },

    async connectExistingSheet(urlOrId) {
      if (!isWebTokenValid(state)) {
        throw new Error('Please sign in with Google first.');
      }
      const connected = await connectExistingSheetWeb(state.auth.accessToken!, urlOrId);
      state.settings.sheetId = connected.spreadsheetId;
      state.settings.sheetTitle = connected.sheetTitle;
      state.settings.sheetTabName = connected.sheetTabName;
      state.settings.numericSheetId = connected.numericSheetId;

      const remote = await pullAllFromSheetWeb(
        state.auth.accessToken!,
        connected.spreadsheetId,
        connected.sheetTabName,
      );
      state.records = remote.records;
      state.baseRecords = remote.records.map((r) => ({ ...r }));
      state.customerProfiles = remote.customerProfiles;
      state.pendingQueue = [];
      state.lastSyncedAt = new Date().toISOString();
      syncStateKind = 'synced';
      persist();
      emitAuth();
      emitLedger();
      emitStatus();
      return { ...toPublicAppState(state), ledger: toLedgerSnapshot(state) };
    },

    async disconnectSheet() {
      state.settings.sheetId = null;
      state.settings.sheetTitle = null;
      state.settings.numericSheetId = null;
      state.settings.sheetTabName = DEFAULT_TAB_NAME;
      state.pendingQueue = [];
      syncStateKind = 'unconfigured';
      persist();
      emitAuth();
      emitStatus();
      return toPublicAppState(state);
    },

    async addRecord(input: NewRecordInput) {
      const now = new Date().toISOString();
      const qty = roundQty(input.quantity);
      const price = roundMoney(input.unit_price);
      const record: LedgerRecord = {
        id: makeId(),
        date: input.date || now.slice(0, 10),
        customer_name: String(input.customer_name || '').trim(),
        item_name: String(input.item_name || '').trim(),
        quantity: qty,
        unit_price: price,
        total_price: roundMoney(qty * price),
        notes: String(input.notes || '').trim(),
        updated_at: now,
      };
      state.records = [record, ...state.records];
      state.pendingQueue.push({
        id: makeId(),
        type: 'upsert',
        recordId: record.id,
        attempts: 0,
        lastError: '',
        createdAt: now,
      });
      enqueueSync();
      return { record, ledger: toLedgerSnapshot(state) };
    },

    async addRecordsBatch(payload) {
      const now = new Date().toISOString();
      const created: LedgerRecord[] = [];
      for (const input of payload.records) {
        const qty = roundQty(input.quantity);
        const price = roundMoney(input.unit_price);
        const rec: LedgerRecord = {
          id: makeId(),
          date: input.date || now.slice(0, 10),
          customer_name: String(input.customer_name || '').trim(),
          item_name: String(input.item_name || '').trim(),
          quantity: qty,
          unit_price: price,
          total_price: roundMoney(qty * price),
          notes: String(input.notes || '').trim(),
          updated_at: now,
        };
        created.push(rec);
        state.pendingQueue.push({
          id: makeId(),
          type: 'upsert',
          recordId: rec.id,
          attempts: 0,
          lastError: '',
          createdAt: now,
        });
      }
      state.records = [...created, ...state.records];
      if (payload.customerProfile?.name) {
        upsertProfileLocal(payload.customerProfile);
      }
      enqueueSync();
      return { records: created, ledger: toLedgerSnapshot(state) };
    },

    async updateRecord(id, patch) {
      const idx = state.records.findIndex((r) => r.id === id);
      if (idx < 0) throw new Error('Transaction record not found.');
      const prev = state.records[idx];
      const quantity = patch.quantity !== undefined ? roundQty(patch.quantity) : prev.quantity;
      const unit_price = patch.unit_price !== undefined ? roundMoney(patch.unit_price) : prev.unit_price;
      const now = new Date().toISOString();
      const updated: LedgerRecord = {
        ...prev,
        ...patch,
        quantity,
        unit_price,
        total_price: roundMoney(quantity * unit_price),
        notes: patch.notes !== undefined ? String(patch.notes).trim() : prev.notes,
        updated_at: now,
      };
      state.records[idx] = updated;
      state.pendingQueue.push({
        id: makeId(),
        type: 'upsert',
        recordId: id,
        attempts: 0,
        lastError: '',
        createdAt: now,
      });
      enqueueSync();
      return { record: updated, ledger: toLedgerSnapshot(state) };
    },

    async deleteRecord(id) {
      const before = state.records.length;
      state.records = state.records.filter((r) => r.id !== id);
      if (state.records.length !== before) {
        state.pendingQueue.push({
          id: makeId(),
          type: 'delete',
          recordId: id,
          attempts: 0,
          lastError: '',
          createdAt: new Date().toISOString(),
        });
        enqueueSync();
      }
      return { deleted: state.records.length !== before, ledger: toLedgerSnapshot(state) };
    },

    async bulkDeleteRecords(ids) {
      const idSet = new Set(ids);
      const before = state.records.length;
      state.records = state.records.filter((r) => !idSet.has(r.id));
      const deletedCount = before - state.records.length;
      if (deletedCount > 0) {
        state.pendingQueue.push({
          id: makeId(),
          type: 'bulk_delete',
          ids,
          attempts: 0,
          lastError: '',
          createdAt: new Date().toISOString(),
        });
        enqueueSync();
      }
      return { deletedCount, ledger: toLedgerSnapshot(state) };
    },

    async upsertCustomerProfile(payload) {
      const profile = upsertProfileLocal(payload);

      // Mirror desktop cacheStore.learnAndReclassifyTerm:
      // when user swaps Address <-> Reference Person and keeps "Apply to all" checked,
      // retroactively reclassify every matching customer profile and remember the hint.
      let reclassifiedCount = 0;
      if (Array.isArray(payload.learnTerms) && payload.learnTerms.length > 0) {
        if (!state.headerHints || typeof state.headerHints !== 'object') {
          state.headerHints = { locations: [], references: [] };
        }
        const locs = new Set((state.headerHints.locations || []).map((s) => String(s).toLowerCase()));
        const refs = new Set((state.headerHints.references || []).map((s) => String(s).toLowerCase()));
        const nowIso = new Date().toISOString();

        for (const item of payload.learnTerms) {
          const clean = String(item?.term || '').trim();
          const norm = clean.toLowerCase();
          if (!norm || (item.targetKind !== 'address' && item.targetKind !== 'reference')) {
            continue;
          }
          if (item.targetKind === 'address') {
            locs.add(norm);
            refs.delete(norm);
          } else {
            refs.add(norm);
            locs.delete(norm);
          }

          for (const key of Object.keys(state.customerProfiles)) {
            const p = state.customerProfiles[key];
            if (!p) continue;
            if (
              item.targetKind === 'address' &&
              String(p.referencePerson || '').trim().toLowerCase() === norm
            ) {
              const val = String(p.referencePerson).trim();
              const prevAddr = String(p.address || '').trim();
              p.referencePerson = prevAddr && prevAddr.toLowerCase() !== norm ? prevAddr : '';
              p.address = val;
              p.updated_at = nowIso;
              reclassifiedCount += 1;
            } else if (
              item.targetKind === 'reference' &&
              String(p.address || '').trim().toLowerCase() === norm
            ) {
              const val = String(p.address).trim();
              const prevRef = String(p.referencePerson || '').trim();
              p.address = prevRef && prevRef.toLowerCase() !== norm ? prevRef : '';
              p.referencePerson = val;
              p.updated_at = nowIso;
              reclassifiedCount += 1;
            }
          }
        }

        state.headerHints = {
          locations: Array.from(locs),
          references: Array.from(refs),
        };
      }

      persist();
      const snapshot = toLedgerSnapshot(state);
      emitLedger();
      state.pendingQueue.push({
        id: makeId(),
        type: 'customers_sync',
        attempts: 0,
        lastError: '',
        createdAt: new Date().toISOString(),
      });
      enqueueSync();
      return { profile, reclassifiedCount, ledger: snapshot };
    },

    async exportCsvBackup() {
      const dateStamp = new Date().toISOString().slice(0, 10);
      const filename = `FileBase-Backup-${dateStamp}.csv`;
      downloadCsvFile(filename, state.records);
      return { canceled: false, filePath: filename, count: state.records.length };
    },

    async saveGeminiApiKey(apiKey) {
      state.auth.geminiApiKey = String(apiKey || '').trim();
      persist();
      emitAuth();
      return toPublicAppState(state);
    },

    async pickImportFile() {
      const file = await pickLocalFile();
      if (!file) return { canceled: true as const };
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      const filePath = `web:${makeId()}/${file.name}`;
      workbookCache.set(filePath, { name: file.name, wb });
      return buildImportPreviewFromWorkbook(wb, filePath, file.name);
    },

    async importDroppedFile(file: File) {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      const filePath = `web:${makeId()}/${file.name}`;
      workbookCache.set(filePath, { name: file.name, wb });
      return buildImportPreviewFromWorkbook(wb, filePath, file.name);
    },

    async loadImportSheet({ filePath, sheetName, headerRowIndex }) {
      const cached = workbookCache.get(filePath);
      if (!cached) throw new Error('Selected file expired. Please choose the file again.');
      return buildImportPreviewFromWorkbook(cached.wb, filePath, cached.name, sheetName, headerRowIndex);
    },

    async previewImportMapped(payload) {
      const cached = workbookCache.get(payload.filePath);
      if (!cached) throw new Error('Selected file expired. Please choose the file again.');
      const res = extractMappedRowsFromWorkbook(cached.wb, payload);
      return {
        validCount: res.validCount,
        visitsCount: res.visitsCount,
        sheetBreakdown: res.sheetBreakdown,
        previewRows: res.previewRows,
        skipped: res.skipped,
        skippedBreakdown: res.skippedBreakdown,
        warnings: res.warnings,
      };
    },

    async suggestImportWithAI() {
      throw new Error(
        'AI Auto-Map runs automatically inside the FileBase Desktop app. On the web, grouped clinic sheets are auto-detected automatically, or select columns directly using the dropdowns below.',
      );
    },

    async commitImport(payload) {
      const cached = workbookCache.get(payload.filePath);
      if (!cached) throw new Error('Selected file expired. Please choose the file again.');
      const res = extractMappedRowsFromWorkbook(cached.wb, payload);
      const now = new Date().toISOString();
      const imported: LedgerRecord[] = res.rows.map((r) => ({
        ...r,
        id: makeId(),
        updated_at: now,
      }));
      state.records = [...imported, ...state.records];

      if (res.customerProfiles && Object.keys(res.customerProfiles).length > 0) {
        for (const [key, extracted] of Object.entries(res.customerProfiles)) {
          const prev = state.customerProfiles[key];
          state.customerProfiles[key] = {
            name: extracted.name || prev?.name || key,
            address: extracted.address || prev?.address || '',
            referencePerson: extracted.referencePerson || prev?.referencePerson || '',
            pendingAmount:
              extracted.pendingAmount > 0 ? extracted.pendingAmount : prev?.pendingAmount || 0,
            extraAmount:
              extracted.extraAmount > 0 ? extracted.extraAmount : prev?.extraAmount || 0,
            updated_at: now,
          };
        }
      }
      state.pendingQueue.push({
        id: makeId(),
        type: 'upsert',
        ids: imported.map((r) => r.id),
        attempts: 0,
        lastError: '',
        createdAt: now,
      });
      workbookCache.delete(payload.filePath);
      enqueueSync();
      return {
        importedCount: imported.length,
        skipped: res.skipped,
        warnings: res.warnings,
        ledger: toLedgerSnapshot(state),
      };
    },

    syncNow,

    async notifyNetworkStatus(online) {
      isOnline = online;
      if (online && state.pendingQueue.length > 0 && state.settings.sheetId) {
        return syncNow({ pullAfterFlush: true });
      }
      if (!online) syncStateKind = 'offline';
      emitStatus();
      return buildStatus();
    },

    async clearPendingQueue() {
      state.pendingQueue = [];
      state.lastError = null;
      syncStateKind = state.settings.sheetId ? 'idle' : 'unconfigured';
      persist();
      emitLedger();
      emitStatus();
      return buildStatus();
    },

    onSyncStatus(cb) {
      syncListeners.add(cb);
      return () => syncListeners.delete(cb);
    },
    onLedgerUpdated(cb) {
      ledgerListeners.add(cb);
      return () => ledgerListeners.delete(cb);
    },
    onAuthStateChanged(cb) {
      authListeners.add(cb);
      return () => authListeners.delete(cb);
    },
  };

  return bridge;
}
