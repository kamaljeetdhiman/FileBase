'use strict';

function withTimeout(promise, ms, label) {
  let timer = null;
  return new Promise((resolve, reject) => {
    timer = setTimeout(() => {
      const err = new Error(`${label} timed out after ${Math.round(ms / 1000)}s`);
      err.code = 'ETIMEDOUT';
      reject(err);
    }, ms);
    if (typeof timer.unref === 'function') timer.unref();
    Promise.resolve(promise).then(
      (val) => {
        if (timer) clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        if (timer) clearTimeout(timer);
        reject(err);
      },
    );
  });
}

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

function recordSemanticEqual(a, b) {
  if (!a || !b) return false;
  return (
    String(a.date || '') === String(b.date || '') &&
    String(a.customer_name || '') === String(b.customer_name || '') &&
    String(a.item_name || '') === String(b.item_name || '') &&
    Number(a.quantity || 0) === Number(b.quantity || 0) &&
    Number(a.unit_price || 0) === Number(b.unit_price || 0) &&
    Number(a.total_price || 0) === Number(b.total_price || 0) &&
    String(a.notes || '') === String(b.notes || '')
  );
}

function pickNewerRecord(local, remote) {
  const lt = Date.parse(local.updated_at || '') || 0;
  const rt = Date.parse(remote.updated_at || '') || 0;
  // Local tie-breaker if timestamps are equal or missing
  return rt > lt ? remote : local;
}

/**
 * Performs a deterministic 3-way merge keyed by record `id`:
 *   base   = last successfully synced snapshot (`original`)
 *   local  = current FileBase cache (`original + a [+ c]`)
 *   remote = current Google Sheets state (`original + b`)
 *
 * Guarantees:
 * - Additions on either side (`+a`, `+b`, `+c`) are ALL preserved.
 * - Duplicate retries (e.g. `+a` reached Sheets right before socket dropped) dedupe cleanly.
 * - One-sided edits and deletes apply cleanly without clobbering the other side.
 * - True same-ID conflicts resolve deterministically by latest `updated_at` (local on tie).
 * - If `baseRecords` is null (upgrading older cache with queued ops), runs safe union merge.
 */
function threeWayMergeRecords(baseRecords, localRecords, remoteRecords) {
  const hasBase = Array.isArray(baseRecords);
  const baseMap = new Map();
  if (hasBase) {
    for (const r of baseRecords) {
      if (r && r.id) baseMap.set(r.id, r);
    }
  }
  const localMap = new Map();
  for (const r of localRecords || []) {
    if (r && r.id) localMap.set(r.id, r);
  }
  const remoteMap = new Map();
  for (const r of remoteRecords || []) {
    if (r && r.id) remoteMap.set(r.id, r);
  }

  const allIds = [];
  const seen = new Set();
  for (const r of localRecords || []) {
    if (r && r.id && !seen.has(r.id)) {
      seen.add(r.id);
      allIds.push(r.id);
    }
  }
  for (const r of remoteRecords || []) {
    if (r && r.id && !seen.has(r.id)) {
      seen.add(r.id);
      allIds.push(r.id);
    }
  }

  const merged = [];
  const stats = {
    addedFromRemote: 0,
    updatedFromRemote: 0,
    deletedFromRemote: 0,
    keptLocal: 0,
    conflicts: 0,
  };

  for (const id of allIds) {
    const base = baseMap.get(id);
    const local = localMap.get(id);
    const remote = remoteMap.get(id);

    if (hasBase) {
      if (base && local && remote) {
        const localChanged = !recordSemanticEqual(local, base);
        const remoteChanged = !recordSemanticEqual(remote, base);
        if (!localChanged && !remoteChanged) {
          merged.push(local);
        } else if (localChanged && !remoteChanged) {
          merged.push(local);
          stats.keptLocal += 1;
        } else if (!localChanged && remoteChanged) {
          merged.push(remote);
          stats.updatedFromRemote += 1;
        } else if (recordSemanticEqual(local, remote)) {
          merged.push(local);
        } else {
          merged.push(pickNewerRecord(local, remote));
          stats.conflicts += 1;
        }
        continue;
      }

      if (base && local && !remote) {
        // Deleted in Google Sheets
        if (recordSemanticEqual(local, base)) {
          stats.deletedFromRemote += 1;
        } else {
          // Local edit wins over remote delete rather than silently losing work
          merged.push(local);
          stats.conflicts += 1;
        }
        continue;
      }

      if (base && !local && remote) {
        // Deleted in FileBase
        if (!recordSemanticEqual(remote, base)) {
          // Remote edit wins over local delete rather than silently losing remote work
          merged.push(remote);
          stats.conflicts += 1;
        }
        continue;
      }
    }

    // Not in base (or safe union mode when base is null)
    if (local && !remote) {
      merged.push(local);
      stats.keptLocal += 1;
    } else if (!local && remote) {
      merged.push(remote);
      stats.addedFromRemote += 1;
    } else if (local && remote) {
      if (recordSemanticEqual(local, remote)) {
        merged.push(local);
      } else {
        merged.push(pickNewerRecord(local, remote));
        stats.conflicts += 1;
      }
    }
  }

  return { merged, stats };
}

/**
 * Coordinates optimistic local mutations, durable offline queueing,
 * 3-way merge against Google Sheets API v4, interrupt-safe retries
 * with exponential backoff (`waiting` state), and live status updates.
 */
class SyncEngine {
  constructor({
    secureStore,
    cacheStore,
    sheetsService,
    onStatusChange = () => {},
    onLedgerChange = () => {},
    retryIntervalMs = 30000,
    baseBackoffMs = 3000,
  }) {
    this.secureStore = secureStore;
    this.cacheStore = cacheStore;
    this.sheetsService = sheetsService;
    this.onStatusChange = onStatusChange;
    this.onLedgerChange = onLedgerChange;
    this.retryIntervalMs = retryIntervalMs;
    this.baseBackoffMs = baseBackoffMs;

    this.isOnline = true;
    // 'idle' | 'syncing' | 'synced' | 'waiting' | 'offline' | 'error' | 'unconfigured' | 'auth_required'
    this.state = 'idle';
    this.lastError = null;
    this.lastMergeStats = null;
    this._inFlight = null;
    this._retryTimer = null;
    this._backoffTimer = null;
    this._backoffAttempt = 0;
    this._nextRetryAt = null;
    this._debounceTimer = null;
    this._syncEpoch = 0;
  }

  start() {
    this._stopRetryTimer();
    this._retryTimer = setInterval(() => {
      if (this.cacheStore.getPendingActionCount() > 0 && this.state !== 'auth_required') {
        this.syncNow({ pullAfterFlush: true }).catch(() => {});
      }
    }, this.retryIntervalMs);
    if (typeof this._retryTimer.unref === 'function') {
      this._retryTimer.unref();
    }
  }

  stop() {
    this._stopRetryTimer();
    this._clearBackoffTimer();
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

  _clearBackoffTimer() {
    if (this._backoffTimer) {
      clearTimeout(this._backoffTimer);
      this._backoffTimer = null;
    }
    this._nextRetryAt = null;
  }

  _scheduleBackoffRetry() {
    this._clearBackoffTimer();
    const delayMs = Math.min(
      this.retryIntervalMs,
      this.baseBackoffMs * Math.pow(2, this._backoffAttempt),
    );
    this._backoffAttempt = Math.min(this._backoffAttempt + 1, 6);
    this._nextRetryAt = Date.now() + delayMs;
    this._backoffTimer = setTimeout(() => {
      this._backoffTimer = null;
      this._nextRetryAt = null;
      if (this.state !== 'auth_required') {
        this.syncNow({ pullAfterFlush: true }).catch(() => {});
      }
    }, delayMs);
    if (typeof this._backoffTimer.unref === 'function') {
      this._backoffTimer.unref();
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
    } else if (this.state === 'waiting') {
      effectiveState = 'waiting';
    } else if (this.state === 'offline' && pendingCount > 0) {
      effectiveState = 'waiting';
    } else if (this.state === 'error' && pendingCount > 0) {
      effectiveState = 'error';
    } else if (pendingCount > 0) {
      effectiveState = 'waiting';
    } else {
      effectiveState = 'synced';
    }

    const retryInSeconds =
      this._nextRetryAt && effectiveState === 'waiting'
        ? Math.max(1, Math.ceil((this._nextRetryAt - Date.now()) / 1000))
        : null;

    return {
      status: effectiveState,
      isOnline: this.isOnline,
      pendingCount,
      retryInSeconds,
      lastMergeStats: this.lastMergeStats,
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
      // Advance epoch so a hung socket from before disconnect cannot lock future reconnects
      this._syncEpoch += 1;
      this._inFlight = null;
      this._clearBackoffTimer();
      this.state = 'offline';
      await this._emitStatus();
      return;
    }
    if (becameOnline) {
      this._clearBackoffTimer();
      this._backoffAttempt = 0;
      this.lastError = null;
      await this._emitStatus();
      // Auto-sync queued changes & pull remote changes immediately when internet returns
      await this.syncNow({ pullAfterFlush: true });
    } else {
      await this._emitStatus();
    }
  }

  /**
   * Interrupt-safe 3-way merge sync:
   *  1. Snapshot local records (`original + a [+ c]`), base (`original`), and queued op IDs.
   *  2. Pull remote Google Sheet records (`original + b`).
   *  3. Run `threeWayMergeRecords(base, local, remote)` -> `merged`.
   *  4. Push `merged` to Google Sheets.
   *  5. Only after push succeeds, commit `merged` as the new `base` and clear ONLY
   *     the ops that existed at the start of this sync (preserving any `+ d` added mid-flight).
   *  6. On network interruption, enter `waiting` state with exponential backoff auto-retry.
   */
  async syncNow({ pullAfterFlush = true, forceRetryErrors = false } = {}) {
    if (this._inFlight) {
      await this._inFlight;
      return this.getStatus();
    }

    this._clearBackoffTimer();
    const myEpoch = ++this._syncEpoch;

    const runPromise = (async () => {
      const pub = await this.secureStore.getPublicState();
      if (!pub.auth.isAuthenticated || !pub.settings.sheetId) {
        if (myEpoch === this._syncEpoch) this.state = 'unconfigured';
        return;
      }

      if (!this.isOnline) {
        if (myEpoch === this._syncEpoch) this.state = 'offline';
        return;
      }

      if (forceRetryErrors) {
        this.cacheStore.resetOpErrors();
        this._backoffAttempt = 0;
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

      let shouldFollowUpSync = false;

      try {
        const hasPending = this.cacheStore.getPendingActionCount() > 0;
        const supportsMonthlySync =
          typeof this.sheetsService.syncRecordsByMonth === 'function';

        if (supportsMonthlySync) {
          const startSnap = this.cacheStore.getSnapshot();
          const startLocal = startSnap.records;
          const startBase =
            typeof this.cacheStore.getBaseRecords === 'function'
              ? this.cacheStore.getBaseRecords()
              : null;
          const processedOpIds = (startSnap.pendingQueue || []).map((op) => op.opId);

          let targetRecords = startLocal;
          let mergeStats = null;

          // Pull remote state first with a hard timeout so dead sockets never freeze Syncing...
          if (typeof this.sheetsService.fetchAllRecords === 'function') {
            const remoteRecords = await withTimeout(
              this.sheetsService.fetchAllRecords(sheetConfig),
              20000,
              'Reading Google Sheet',
            );
            if (myEpoch !== this._syncEpoch) return;
            const result = threeWayMergeRecords(startBase, startLocal, remoteRecords);
            targetRecords = result.merged;
            mergeStats = result.stats;
          }

          // Push merged state idempotently with a hard timeout
          await withTimeout(
            this.sheetsService.syncRecordsByMonth(sheetConfig, targetRecords, {
              writeFormula,
              sheetLayout,
              customerProfiles: startSnap.customerProfiles || {},
            }),
            35000,
            'Uploading to Google Sheet',
          );
          if (myEpoch !== this._syncEpoch) return;

          // Preserve any new local edits (`+ d`) added while network calls were in flight!
          const currentLocal = this.cacheStore.getSnapshot().records;
          const startLocalById = new Map(startLocal.map((r) => [r.id, r]));
          const currentLocalById = new Map(currentLocal.map((r) => [r.id, r]));
          const mergedWithInFlight = [];
          const processedSet = new Set();

          for (const rec of targetRecords) {
            const nowRec = currentLocalById.get(rec.id);
            const startRec = startLocalById.get(rec.id);
            if (startRec && !nowRec) {
              // Deleted locally while sync was in flight
              continue;
            }
            if (nowRec && startRec && !recordSemanticEqual(nowRec, startRec)) {
              // Edited locally while sync was in flight
              mergedWithInFlight.push(nowRec);
            } else {
              mergedWithInFlight.push(rec);
            }
            processedSet.add(rec.id);
          }

          // Prepend brand-new local records created while sync was in flight
          for (const rec of currentLocal) {
            if (!processedSet.has(rec.id) && !startLocalById.has(rec.id)) {
              mergedWithInFlight.unshift(rec);
            }
          }

          if (typeof this.cacheStore.commitSyncComplete === 'function') {
            this.cacheStore.commitSyncComplete({
              mergedRecords: mergedWithInFlight,
              baseRecords: targetRecords,
              processedOpIds,
              sheetId: sheetConfig.sheetId,
            });
          } else {
            this.cacheStore.clearQueue();
            this.cacheStore.markSynced();
          }

          this.lastMergeStats = mergeStats;
          shouldFollowUpSync = this.cacheStore.getPendingActionCount() > 0;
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

        this._backoffAttempt = 0;
        this.lastError = null;
        this.state = 'synced';
      } catch (err) {
        if (myEpoch !== this._syncEpoch) return;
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
          this._clearBackoffTimer();
          this.state = 'auth_required';
        } else if (kind === 'network' || kind === 'transient') {
          // Connection dropped mid-sync: preserve baseSnapshot & queue, enter waiting + auto-retry
          this.state = this.isOnline ? 'waiting' : 'offline';
          if (this.isOnline) {
            this._scheduleBackoffRetry();
          }
        } else {
          this._clearBackoffTimer();
          this.state = 'error';
        }
      } finally {
        if (myEpoch === this._syncEpoch) {
          this._inFlight = null;
        }
      }

      if (shouldFollowUpSync && this.state === 'synced' && myEpoch === this._syncEpoch) {
        this.triggerBackgroundSync();
      }
    })();

    this._inFlight = runPromise;
    await runPromise;
    return this._emitStatus();
  }

  triggerBackgroundSync() {
    if (this._debounceTimer) {
      clearTimeout(this._debounceTimer);
    }
    this._debounceTimer = setTimeout(() => {
      this._debounceTimer = null;
      this.syncNow({ pullAfterFlush: true }).catch(() => {});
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
      this._backoffAttempt = 0;
      this.lastError = null;
      this.state = 'synced';
      this._emitLedger();
    } catch (err) {
      const kind = classifyError(err);
      this.lastError = err && err.message ? err.message : 'Failed to read Google Sheet.';
      this.state = kind === 'auth' ? 'auth_required' : kind === 'network' ? 'waiting' : 'error';
      if (this.state === 'waiting' && this.isOnline) {
        this._scheduleBackoffRetry();
      }
      throw err;
    } finally {
      await this._emitStatus();
    }
    return this.cacheStore.getSnapshot();
  }
}

module.exports = { SyncEngine, classifyError, threeWayMergeRecords };
