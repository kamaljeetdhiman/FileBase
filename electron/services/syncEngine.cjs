'use strict';

function classifyError(err) {
  const status = err?.code || err?.status || err?.response?.status;
  const msg = String(err?.message || err || '').toLowerCase();
  const apiError = String(err?.response?.data?.error || '').toLowerCase();

  if (
    status === 401 ||
    apiError === 'invalid_grant' ||
    err?.code === 'NOT_AUTHENTICATED' ||
    err?.code === 'MISSING_CREDENTIALS' ||
    msg.includes('invalid_grant') ||
    msg.includes('invalid credentials') ||
    msg.includes('no refresh token') ||
    msg.includes('unauthorized')
  ) {
    return 'auth';
  }

  if (
    err?.code === 'ENOTFOUND' ||
    err?.code === 'ECONNREFUSED' ||
    err?.code === 'ECONNRESET' ||
    err?.code === 'ETIMEDOUT' ||
    err?.code === 'EAI_AGAIN' ||
    err?.code === 'ENETUNREACH' ||
    err?.code === 'EHOSTUNREACH' ||
    msg.includes('network') ||
    msg.includes('socket hang up') ||
    msg.includes('fetch failed') ||
    msg.includes('getaddrinfo') ||
    msg.includes('timeout') ||
    msg.includes('offline')
  ) {
    return 'network';
  }

  if (status === 429 || status === 500 || status === 502 || status === 503 || status === 504) {
    return 'transient';
  }

  return 'permanent';
}

/**
 * Coordinates optimistic local mutations, durable offline queueing,
 * background flushing to Google Sheets API v4, and live status notifications.
 */
class SyncEngine {
  constructor({
    secureStore,
    cacheStore,
    sheetsService,
    onStatusChange = () => {},
    onLedgerChange = () => {},
    retryIntervalMs = 30000,
  }) {
    this.secureStore = secureStore;
    this.cacheStore = cacheStore;
    this.sheetsService = sheetsService;
    this.onStatusChange = onStatusChange;
    this.onLedgerChange = onLedgerChange;
    this.retryIntervalMs = retryIntervalMs;

    this.isOnline = true;
    this.state = 'idle'; // 'idle' | 'syncing' | 'synced' | 'offline' | 'error' | 'unconfigured' | 'auth_required'
    this.lastError = null;
    this._inFlight = null;
    this._retryTimer = null;
    this._debounceTimer = null;
  }

  start() {
    this._stopRetryTimer();
    this._retryTimer = setInterval(() => {
      if (this.cacheStore.getPendingActionCount() > 0 && this.state !== 'auth_required') {
        this.syncNow({ pullAfterFlush: false }).catch(() => {});
      }
    }, this.retryIntervalMs);
    if (typeof this._retryTimer.unref === 'function') {
      this._retryTimer.unref();
    }
  }

  stop() {
    this._stopRetryTimer();
    if (this._debounceTimer) {
      clearTimeout(this._debounceTimer);
      this._debounceTimer = null;
    }
  }

  _stopRetryTimer() {
    if (this._retryTimer) {
      clearInterval(this._retryTimer);
      this._retryTimer = null;
    }
  }

  async getStatus() {
    const pub = await this.secureStore.getPublicState();
    const pendingCount = this.cacheStore.getPendingActionCount();
    const snapshot = this.cacheStore.getSnapshot();

    let effectiveState = this.state;
    if (this._inFlight) {
      effectiveState = 'syncing';
    } else if (!pub.auth.isAuthenticated || !pub.settings.sheetId) {
      effectiveState = this.state === 'auth_required' ? 'auth_required' : 'unconfigured';
    } else if (!this.isOnline) {
      effectiveState = 'offline';
    } else if (this.state === 'auth_required') {
      effectiveState = 'auth_required';
    } else if (this.state === 'offline' && pendingCount > 0) {
      effectiveState = 'offline';
    } else if (this.state === 'error' && pendingCount > 0) {
      effectiveState = 'error';
    } else if (pendingCount > 0) {
      effectiveState = 'offline';
    } else {
      effectiveState = 'synced';
    }

    return {
      status: effectiveState,
      isOnline: this.isOnline,
      pendingCount,
      lastSyncedAt: snapshot.lastSyncedAt,
      lastError: this.lastError || snapshot.lastError,
      sheetId: pub.settings.sheetId,
      sheetTitle: pub.settings.sheetTitle,
      sheetTabName: pub.settings.sheetTabName,
    };
  }

  async _emitStatus() {
    const status = await this.getStatus();
    this.onStatusChange(status);
    return status;
  }

  _emitLedger() {
    this.onLedgerChange(this.cacheStore.getSnapshot());
  }

  async setOnline(online) {
    const becameOnline = !this.isOnline && Boolean(online);
    this.isOnline = Boolean(online);
    if (!this.isOnline) {
      this.state = 'offline';
      await this._emitStatus();
      return;
    }
    if (becameOnline) {
      this.lastError = null;
      await this._emitStatus();
      // Auto-sync queued changes immediately when internet returns
      await this.syncNow({ pullAfterFlush: false });
    } else {
      await this._emitStatus();
    }
  }

  /**
   * Triggers a background flush of the offline queue, and optionally pulls
   * fresh records from Google Sheets afterwards (safe because local ops flush first!).
   */
  async syncNow({ pullAfterFlush = true, forceRetryErrors = false } = {}) {
    if (this._inFlight) {
      await this._inFlight;
      return this.getStatus();
    }

    this._inFlight = (async () => {
      const pub = await this.secureStore.getPublicState();
      if (!pub.auth.isAuthenticated || !pub.settings.sheetId) {
        this.state = 'unconfigured';
        return;
      }

      if (!this.isOnline) {
        this.state = 'offline';
        return;
      }

      if (forceRetryErrors) {
        this.cacheStore.resetOpErrors();
        this.lastError = null;
      }

      this.state = 'syncing';
      await this._emitStatus();

      const sheetConfig = {
        sheetId: pub.settings.sheetId,
        sheetTabName: pub.settings.sheetTabName,
        numericSheetId: pub.settings.numericSheetId,
      };
      const writeFormula = Boolean(pub.settings.writeFormula);
      const sheetLayout = pub.settings.sheetLayout === 'standard' ? 'standard' : 'clinic';

      try {
        const hasPending = this.cacheStore.getPendingActionCount() > 0;
        const supportsMonthlySync =
          typeof this.sheetsService.syncRecordsByMonth === 'function';

        if (supportsMonthlySync) {
          // Always perform an idempotent, duplicate-free month-wise tab sync
          // (creates/updates tabs like "january2026", "july2026", etc.)
          const snap = this.cacheStore.getSnapshot();
          await this.sheetsService.syncRecordsByMonth(sheetConfig, snap.records, {
            writeFormula,
            sheetLayout,
            customerProfiles: snap.customerProfiles || {},
          });
          this.cacheStore.clearQueue();
          this.cacheStore.markSynced();
          this._emitLedger();
        } else {
          // Fallback FIFO mode (used by legacy mocks)
          while (true) {
            const op = this.cacheStore.peekNextOp();
            if (!op) break;

            if (op.type === 'append') {
              await this.sheetsService.appendRecords(sheetConfig, [op.payload.record], {
                writeFormula,
              });
            } else if (op.type === 'batchAppend') {
              await this.sheetsService.appendRecords(sheetConfig, op.payload.records, {
                writeFormula,
              });
            } else if (op.type === 'update') {
              await this.sheetsService.updateRecord(sheetConfig, op.payload.record, {
                writeFormula,
              });
            } else if (op.type === 'delete') {
              await this.sheetsService.deleteRecord(sheetConfig, op.payload.id);
            } else if (op.type === 'batchDelete') {
              await this.sheetsService.batchDeleteRecords(sheetConfig, op.payload.ids);
            }

            this.cacheStore.shiftCompletedOp(op.opId);
            this._emitLedger();
          }

          if (pullAfterFlush && !hasPending && this.cacheStore.getPendingActionCount() === 0) {
            const remoteRecords = await this.sheetsService.fetchAllRecords(sheetConfig);
            this.cacheStore.replaceRecordsFromRemote(remoteRecords, sheetConfig.sheetId);
            this._emitLedger();
          } else {
            this.cacheStore.markSynced();
          }
        }

        this.lastError = null;
        this.state = 'synced';
      } catch (err) {
        const kind = classifyError(err);
        const message = err && err.message ? err.message : 'Sync failed.';
        const currentOp = this.cacheStore.peekNextOp();
        if (currentOp) {
          this.cacheStore.markOpFailed(currentOp.opId, message);
          this._emitLedger();
        } else {
          this.cacheStore.setLastError(message);
        }

        this.lastError = message;
        if (kind === 'auth') {
          this.state = 'auth_required';
        } else if (kind === 'network' || kind === 'transient') {
          this.state = 'offline';
        } else {
          this.state = 'error';
        }
      } finally {
        this._inFlight = null;
      }
    })();

    await this._inFlight;
    return this._emitStatus();
  }

  triggerBackgroundSync() {
    if (this._debounceTimer) {
      clearTimeout(this._debounceTimer);
    }
    this._debounceTimer = setTimeout(() => {
      this._debounceTimer = null;
      this.syncNow({ pullAfterFlush: false }).catch(() => {});
    }, 800);
    if (typeof this._debounceTimer.unref === 'function') {
      this._debounceTimer.unref();
    }
  }

  async pullOnlyFromSheet() {
    if (this._inFlight) {
      await this._inFlight;
    }
    const pub = await this.secureStore.getPublicState();
    if (!pub.auth.isAuthenticated || !pub.settings.sheetId) {
      throw new Error('Connect a Google account and ledger sheet first.');
    }
    const sheetConfig = {
      sheetId: pub.settings.sheetId,
      sheetTabName: pub.settings.sheetTabName,
      numericSheetId: pub.settings.numericSheetId,
    };
    this.state = 'syncing';
    await this._emitStatus();
    try {
      const remoteRecords = await this.sheetsService.fetchAllRecords(sheetConfig);
      this.cacheStore.replaceRecordsFromRemote(remoteRecords, sheetConfig.sheetId);
      this.lastError = null;
      this.state = 'synced';
      this._emitLedger();
    } catch (err) {
      const kind = classifyError(err);
      this.lastError = err && err.message ? err.message : 'Failed to read Google Sheet.';
      this.state = kind === 'auth' ? 'auth_required' : kind === 'network' ? 'offline' : 'error';
      throw err;
    } finally {
      await this._emitStatus();
    }
    return this.cacheStore.getSnapshot();
  }
}

module.exports = { SyncEngine, classifyError };
