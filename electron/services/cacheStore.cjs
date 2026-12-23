'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { roundMoney, roundQty } = require('./constants.cjs');
const { writeFileAtomic } = require('./secureStore.cjs');
const { LOCATION_HINT_RE } = require('./groupedLedgerParser.cjs');

const CACHE_VERSION = 1;

function createEmptyCache(sheetId = null) {
  return {
    version: CACHE_VERSION,
    sheetId,
    records: [],
    baseRecords: [],
    customerProfiles: {},
    headerHints: { locations: [], references: [] },
    pendingQueue: [],
    lastSyncedAt: null,
    lastError: null,
  };
}

function normalizeCustomerKey(name) {
  return String(name || '').trim().toLowerCase();
}

function normalizeCustomerProfile(name, input = {}) {
  const cleanName = String(input.name || name || '').trim();
  let address = String(input.address ?? '').trim();
  let referencePerson = String(input.referencePerson ?? '').trim();

  // Never keep the exact same value duplicated in both Address & Reference Person!
  // If both match (e.g. from migrating an older cache), keep the more accurate bucket.
  if (address && referencePerson && address.toLowerCase() === referencePerson.toLowerCase()) {
    if (LOCATION_HINT_RE.test(address) || /\d/.test(address)) {
      referencePerson = '';
    } else {
      address = '';
    }
  }

  const pendingRaw = Number(input.pendingAmount);
  const extraRaw = Number(input.extraAmount);
  const pendingAmount = Number.isFinite(pendingRaw) && pendingRaw > 0 ? roundMoney(pendingRaw) : 0;
  const extraAmount = Number.isFinite(extraRaw) && extraRaw > 0 ? roundMoney(extraRaw) : 0;
  return {
    name: cleanName,
    address,
    referencePerson,
    pendingAmount,
    extraAmount,
    updated_at: input.updated_at ? String(input.updated_at) : new Date().toISOString(),
  };
}

function normalizeRecord(input, existingId = null) {
  const today = new Date();
  const localIsoDate = [
    today.getFullYear(),
    String(today.getMonth() + 1).padStart(2, '0'),
    String(today.getDate()).padStart(2, '0'),
  ].join('-');

  const rawDate = String(input.date || '').trim();
  const date = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : localIsoDate;
  const quantity = roundQty(input.quantity);
  const unit_price = roundMoney(input.unit_price);
  const computedTotal = roundMoney(quantity * unit_price);
  const total_price =
    input.total_price !== undefined &&
    input.total_price !== null &&
    input.total_price !== '' &&
    Number.isFinite(Number(input.total_price))
      ? roundMoney(input.total_price)
      : computedTotal;

  return {
    id: existingId || (input.id && String(input.id).trim()) || crypto.randomUUID(),
    date,
    customer_name: String(input.customer_name || '').trim(),
    item_name: String(input.item_name || '').trim(),
    quantity,
    unit_price,
    total_price: computedTotal > 0 || (quantity === 0 && unit_price === 0) ? computedTotal : total_price,
    notes: String(input.notes || '').trim(),
    updated_at: input.updated_at ? String(input.updated_at) : new Date().toISOString(),
  };
}

/**
 * Local JSON mirror (`cache.json`) + durable offline sync queue.
 * All mutations apply optimistically to `records`, enqueue a coalesced sync op,
 * and atomically flush to disk so closing the app or losing internet never loses data.
 */
class CacheStore {
  constructor({ userDataDir }) {
    this.cachePath = path.join(userDataDir, 'cache.json');
    this.data = this._load();
  }

  _load() {
    try {
      if (fs.existsSync(this.cachePath)) {
        const raw = fs.readFileSync(this.cachePath, 'utf8');
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          const rawProfiles =
            parsed.customerProfiles && typeof parsed.customerProfiles === 'object' && !Array.isArray(parsed.customerProfiles)
              ? parsed.customerProfiles
              : {};
          const cleanedProfiles = {};
          for (const [k, p] of Object.entries(rawProfiles)) {
            if (p && typeof p === 'object') {
              const norm = normalizeCustomerProfile(p.name || k, p);
              if (norm.address || norm.referencePerson || norm.pendingAmount > 0 || norm.extraAmount > 0) {
                cleanedProfiles[k] = norm;
              }
            }
          }
          const rawHints =
            parsed.headerHints && typeof parsed.headerHints === 'object' ? parsed.headerHints : {};
          const headerHints = {
            locations: Array.isArray(rawHints.locations)
              ? Array.from(new Set(rawHints.locations.map((s) => String(s || '').trim().toLowerCase()).filter(Boolean)))
              : [],
            references: Array.isArray(rawHints.references)
              ? Array.from(new Set(rawHints.references.map((s) => String(s || '').trim().toLowerCase()).filter(Boolean)))
              : [],
          };
          const loadedRecords = Array.isArray(parsed.records) ? parsed.records : [];
          const loadedQueue = Array.isArray(parsed.pendingQueue) ? parsed.pendingQueue : [];
          // If upgrading from an older cache.json without baseRecords:
          // - if queue is empty, current records match last synced state safely
          // - if queue has pending ops, keep null so next sync runs safe union merge
          const loadedBase = Array.isArray(parsed.baseRecords)
            ? parsed.baseRecords
            : loadedQueue.length === 0
              ? loadedRecords.slice()
              : null;
          return {
            version: CACHE_VERSION,
            sheetId: parsed.sheetId || null,
            records: loadedRecords,
            baseRecords: loadedBase,
            customerProfiles: cleanedProfiles,
            headerHints,
            pendingQueue: loadedQueue,
            lastSyncedAt: parsed.lastSyncedAt || null,
            lastError: parsed.lastError || null,
          };
        }
      }
    } catch {
      // Keep app usable even if cache.json was manually corrupted
    }
    return createEmptyCache();
  }

  _persist() {
    writeFileAtomic(this.cachePath, JSON.stringify(this.data, null, 2));
  }

  getCachePath() {
    return this.cachePath;
  }

  getSnapshot() {
    return {
      sheetId: this.data.sheetId,
      records: this.data.records.slice(),
      customerProfiles: { ...(this.data.customerProfiles || {}) },
      pendingQueue: this.data.pendingQueue.slice(),
      pendingCount: this.getPendingActionCount(),
      pendingIds: this.getPendingRecordIds(),
      failedIds: this.getFailedRecordIds(),
      lastSyncedAt: this.data.lastSyncedAt,
      lastError: this.data.lastError,
    };
  }

  getCustomerProfiles() {
    return { ...(this.data.customerProfiles || {}) };
  }

  getHeaderHints() {
    const h = this.data.headerHints || { locations: [], references: [] };
    return {
      locations: Array.isArray(h.locations) ? h.locations.slice() : [],
      references: Array.isArray(h.references) ? h.references.slice() : [],
    };
  }

  /**
   * Learns that `term` is either a Location ('address') or a Reference Person ('reference'),
   * and retroactively moves all matching customer profiles to the right bucket.
   */
  learnAndReclassifyTerm(term, targetKind) {
    const clean = String(term || '').trim();
    const norm = clean.toLowerCase();
    if (!norm || (targetKind !== 'address' && targetKind !== 'reference')) {
      return { updatedCount: 0, headerHints: this.getHeaderHints() };
    }

    if (!this.data.headerHints || typeof this.data.headerHints !== 'object') {
      this.data.headerHints = { locations: [], references: [] };
    }
    const locs = new Set((this.data.headerHints.locations || []).map((s) => String(s).toLowerCase()));
    const refs = new Set((this.data.headerHints.references || []).map((s) => String(s).toLowerCase()));

    if (targetKind === 'address') {
      locs.add(norm);
      refs.delete(norm);
    } else {
      refs.add(norm);
      locs.delete(norm);
    }
    this.data.headerHints = {
      locations: Array.from(locs),
      references: Array.from(refs),
    };

    let updatedCount = 0;
    const nowIso = new Date().toISOString();
    const profiles = this.data.customerProfiles || {};
    for (const key of Object.keys(profiles)) {
      const p = profiles[key];
      if (!p) continue;
      if (targetKind === 'address' && String(p.referencePerson || '').trim().toLowerCase() === norm) {
        const val = String(p.referencePerson).trim();
        const prevAddr = String(p.address || '').trim();
        p.referencePerson = prevAddr && prevAddr.toLowerCase() !== norm ? prevAddr : '';
        p.address = val;
        p.updated_at = nowIso;
        updatedCount += 1;
      } else if (targetKind === 'reference' && String(p.address || '').trim().toLowerCase() === norm) {
        const val = String(p.address).trim();
        const prevRef = String(p.referencePerson || '').trim();
        p.address = prevRef && prevRef.toLowerCase() !== norm ? prevRef : '';
        p.referencePerson = val;
        p.updated_at = nowIso;
        updatedCount += 1;
      }
    }

    if (updatedCount > 0) {
      const alreadyQueued = this.data.pendingQueue.some((op) => op.type === 'syncProfiles');
      if (!alreadyQueued) {
        this.data.pendingQueue.push({
          opId: crypto.randomUUID(),
          type: 'syncProfiles',
          payload: { key: norm },
          createdAt: nowIso,
          attempts: 0,
          lastError: null,
        });
      }
    }

    this._persist();
    return { updatedCount, headerHints: this.getHeaderHints() };
  }

  /**
   * Saves optional address, pending amount, and extra/advance given for a customer.
   * Removes empty profile entries cleanly when all three fields are cleared.
   */
  upsertCustomerProfile(name, patch = {}) {
    const cleanName = String(name || patch.name || '').trim();
    if (!cleanName) {
      throw new Error('Customer name is required.');
    }
    const key = normalizeCustomerKey(cleanName);
    if (!this.data.customerProfiles || typeof this.data.customerProfiles !== 'object') {
      this.data.customerProfiles = {};
    }
    const existing = this.data.customerProfiles[key] || {
      name: cleanName,
      address: '',
      referencePerson: '',
      pendingAmount: 0,
      extraAmount: 0,
    };
    const merged = normalizeCustomerProfile(cleanName, {
      ...existing,
      ...patch,
      name: cleanName,
      updated_at: new Date().toISOString(),
    });

    if (
      !merged.address &&
      !merged.referencePerson &&
      merged.pendingAmount === 0 &&
      merged.extraAmount === 0
    ) {
      delete this.data.customerProfiles[key];
    } else {
      this.data.customerProfiles[key] = merged;
    }

    // Queue a lightweight profile sync marker so Sheets updates even if no ledger rows changed
    const alreadyQueued = this.data.pendingQueue.some((op) => op.type === 'syncProfiles');
    if (!alreadyQueued) {
      this.data.pendingQueue.push({
        opId: crypto.randomUUID(),
        type: 'syncProfiles',
        payload: { key },
        createdAt: new Date().toISOString(),
        attempts: 0,
        lastError: null,
      });
    }

    this._persist();
    return merged;
  }

  /**
   * Returns count of pending operations (counts rows inside batchAppend for clarity or ops).
   */
  getPendingActionCount() {
    return this.data.pendingQueue.reduce((sum, op) => {
      if (op.type === 'batchAppend' && Array.isArray(op.payload?.records)) {
        return sum + op.payload.records.length;
      }
      if (op.type === 'batchDelete' && Array.isArray(op.payload?.ids)) {
        return sum + op.payload.ids.length;
      }
      return sum + 1;
    }, 0);
  }

  getPendingRecordIds() {
    const ids = new Set();
    for (const op of this.data.pendingQueue) {
      if (op.type === 'append' || op.type === 'update') {
        if (op.payload?.record?.id) ids.add(op.payload.record.id);
      } else if (op.type === 'batchAppend') {
        for (const rec of op.payload?.records || []) {
          if (rec?.id) ids.add(rec.id);
        }
      } else if (op.type === 'delete' && op.payload?.id) {
        ids.add(op.payload.id);
      } else if (op.type === 'batchDelete' && Array.isArray(op.payload?.ids)) {
        for (const id of op.payload.ids) ids.add(id);
      }
    }
    return Array.from(ids);
  }

  getFailedRecordIds() {
    const ids = new Set();
    for (const op of this.data.pendingQueue) {
      if (!op.lastError) continue;
      if (op.type === 'append' || op.type === 'update') {
        if (op.payload?.record?.id) ids.add(op.payload.record.id);
      } else if (op.type === 'batchAppend') {
        for (const rec of op.payload?.records || []) {
          if (rec?.id) ids.add(rec.id);
        }
      } else if (op.type === 'delete' && op.payload?.id) {
        ids.add(op.payload.id);
      } else if (op.type === 'batchDelete' && Array.isArray(op.payload?.ids)) {
        for (const id of op.payload.ids) ids.add(id);
      }
    }
    return Array.from(ids);
  }

  setSheetId(sheetId, { clearRecords = false } = {}) {
    if (this.data.sheetId !== sheetId) {
      this.data.sheetId = sheetId;
      if (clearRecords) {
        this.data.records = [];
        this.data.baseRecords = [];
        this.data.pendingQueue = [];
        this.data.lastSyncedAt = null;
        this.data.lastError = null;
      }
      this._persist();
    }
  }

  addRecord(input) {
    const record = normalizeRecord({
      ...input,
      updated_at: new Date().toISOString(),
    });
    // Keep internal array ordered newest-updated-first (UI also sorts by date desc)
    this.data.records.unshift(record);
    this.data.pendingQueue.push({
      opId: crypto.randomUUID(),
      type: 'append',
      payload: { record },
      createdAt: new Date().toISOString(),
      attempts: 0,
      lastError: null,
    });
    this._persist();
    return record;
  }

  addRecordsBatch(inputs) {
    if (!Array.isArray(inputs) || inputs.length === 0) return [];
    const nowIso = new Date().toISOString();
    const records = inputs.map((item, idx) =>
      normalizeRecord({
        ...item,
        updated_at: item.updated_at || nowIso,
        id: item.id || crypto.randomUUID(),
        _order: idx,
      }),
    );
    // Prepend preserving spreadsheet order on display tie-breaks
    this.data.records = [...records, ...this.data.records];
    this.data.pendingQueue.push({
      opId: crypto.randomUUID(),
      type: 'batchAppend',
      payload: { records },
      createdAt: nowIso,
      attempts: 0,
      lastError: null,
    });
    this._persist();
    return records;
  }

  updateRecord(id, patch) {
    const idx = this.data.records.findIndex((r) => r.id === id);
    if (idx === -1) {
      throw new Error(`Transaction with ID ${id} not found.`);
    }
    const existing = this.data.records[idx];
    const updated = normalizeRecord(
      {
        ...existing,
        ...patch,
        updated_at: new Date().toISOString(),
      },
      existing.id,
    );
    this.data.records[idx] = updated;

    // Coalesce with any unsynced append / batchAppend / update for the same record ID
    let coalesced = false;
    for (const op of this.data.pendingQueue) {
      if (op.type === 'append' && op.payload?.record?.id === id) {
        op.payload.record = updated;
        coalesced = true;
        break;
      }
      if (op.type === 'batchAppend' && Array.isArray(op.payload?.records)) {
        const bIdx = op.payload.records.findIndex((r) => r.id === id);
        if (bIdx !== -1) {
          op.payload.records[bIdx] = updated;
          coalesced = true;
          break;
        }
      }
      if (op.type === 'update' && op.payload?.record?.id === id) {
        op.payload.record = updated;
        coalesced = true;
        break;
      }
    }

    if (!coalesced) {
      this.data.pendingQueue.push({
        opId: crypto.randomUUID(),
        type: 'update',
        payload: { record: updated },
        createdAt: new Date().toISOString(),
        attempts: 0,
        lastError: null,
      });
    }

    this._persist();
    return updated;
  }

  deleteRecord(id) {
    const idx = this.data.records.findIndex((r) => r.id === id);
    if (idx === -1) {
      return false;
    }
    this.data.records.splice(idx, 1);

    let cancelledUnsyncedCreate = false;
    const nextQueue = [];
    for (const op of this.data.pendingQueue) {
      if (op.type === 'append' && op.payload?.record?.id === id) {
        cancelledUnsyncedCreate = true;
        continue;
      }
      if (op.type === 'batchAppend' && Array.isArray(op.payload?.records)) {
        const filtered = op.payload.records.filter((r) => r.id !== id);
        if (filtered.length !== op.payload.records.length) {
          cancelledUnsyncedCreate = true;
        }
        if (filtered.length > 0) {
          op.payload.records = filtered;
          nextQueue.push(op);
        }
        continue;
      }
      if (op.type === 'update' && op.payload?.record?.id === id) {
        continue;
      }
      nextQueue.push(op);
    }

    if (!cancelledUnsyncedCreate) {
      nextQueue.push({
        opId: crypto.randomUUID(),
        type: 'delete',
        payload: { id },
        createdAt: new Date().toISOString(),
        attempts: 0,
        lastError: null,
      });
    }

    this.data.pendingQueue = nextQueue;
    this._persist();
    return true;
  }

  /**
   * Optimistically deletes many records at once (e.g., all data, month-wise, or patient-wise).
   * Cancels any unsynced creates/updates for those IDs and queues a single `batchDelete` op
   * for IDs that need removal from Google Sheets.
   */
  deleteRecordsByIds(ids) {
    if (!Array.isArray(ids) || ids.length === 0) return 0;
    const idSet = new Set(ids.map((id) => String(id).trim()).filter(Boolean));
    if (idSet.size === 0) return 0;

    const existingMatching = new Set();
    this.data.records = this.data.records.filter((r) => {
      if (idSet.has(r.id)) {
        existingMatching.add(r.id);
        return false;
      }
      return true;
    });
    if (existingMatching.size === 0) return 0;

    const cancelledUnsynced = new Set();
    const nextQueue = [];
    for (const op of this.data.pendingQueue) {
      if (op.type === 'append' && op.payload?.record?.id && existingMatching.has(op.payload.record.id)) {
        cancelledUnsynced.add(op.payload.record.id);
        continue;
      }
      if (op.type === 'batchAppend' && Array.isArray(op.payload?.records)) {
        const remaining = [];
        for (const rec of op.payload.records) {
          if (existingMatching.has(rec.id)) {
            cancelledUnsynced.add(rec.id);
          } else {
            remaining.push(rec);
          }
        }
        if (remaining.length > 0) {
          op.payload.records = remaining;
          nextQueue.push(op);
        }
        continue;
      }
      if (op.type === 'update' && op.payload?.record?.id && existingMatching.has(op.payload.record.id)) {
        continue;
      }
      if (op.type === 'delete' && existingMatching.has(op.payload?.id)) {
        continue;
      }
      if (op.type === 'batchDelete' && Array.isArray(op.payload?.ids)) {
        const filtered = op.payload.ids.filter((id) => !existingMatching.has(id));
        if (filtered.length > 0) {
          op.payload.ids = filtered;
          nextQueue.push(op);
        }
        continue;
      }
      nextQueue.push(op);
    }

    const remoteIdsToDelete = Array.from(existingMatching).filter((id) => !cancelledUnsynced.has(id));
    if (remoteIdsToDelete.length > 0) {
      nextQueue.push({
        opId: crypto.randomUUID(),
        type: 'batchDelete',
        payload: { ids: remoteIdsToDelete },
        createdAt: new Date().toISOString(),
        attempts: 0,
        lastError: null,
      });
    }

    this.data.pendingQueue = nextQueue;
    this._persist();
    return existingMatching.size;
  }

  peekNextOp() {
    return this.data.pendingQueue.length > 0 ? this.data.pendingQueue[0] : null;
  }

  shiftCompletedOp(opId) {
    const idx = this.data.pendingQueue.findIndex((op) => op.opId === opId);
    if (idx !== -1) {
      this.data.pendingQueue.splice(idx, 1);
      this._persist();
    }
  }

  markOpFailed(opId, errorMessage) {
    const op = this.data.pendingQueue.find((o) => o.opId === opId);
    if (op) {
      op.attempts = (op.attempts || 0) + 1;
      op.lastError = String(errorMessage || 'Unknown sync error');
      this.data.lastError = op.lastError;
      this._persist();
    }
  }

  resetOpErrors() {
    for (const op of this.data.pendingQueue) {
      op.lastError = null;
    }
    this.data.lastError = null;
    this._persist();
  }

  clearQueue() {
    this.data.pendingQueue = [];
    this.data.lastError = null;
    this._persist();
  }

  getBaseRecords() {
    return Array.isArray(this.data.baseRecords) ? this.data.baseRecords.slice() : null;
  }

  commitSyncComplete({ mergedRecords, baseRecords, processedOpIds = [], sheetId = null }) {
    if (sheetId) this.data.sheetId = sheetId;
    this.data.records = Array.isArray(mergedRecords)
      ? mergedRecords.map((r) => normalizeRecord(r, r.id))
      : this.data.records;
    const baseSource = Array.isArray(baseRecords) ? baseRecords : this.data.records;
    this.data.baseRecords = baseSource.map((r) => normalizeRecord(r, r.id));

    if (processedOpIds.length > 0) {
      const done = new Set(processedOpIds);
      this.data.pendingQueue = this.data.pendingQueue.filter((op) => !done.has(op.opId));
    } else {
      this.data.pendingQueue = [];
    }

    this.data.lastSyncedAt = new Date().toISOString();
    this.data.lastError = null;
    this._persist();
  }

  replaceRecordsFromRemote(remoteRecords, sheetId) {
    this.data.sheetId = sheetId || this.data.sheetId;
    const normalized = remoteRecords.map((r) => normalizeRecord(r, r.id));
    this.data.records = normalized;
    this.data.baseRecords = normalized.slice();
    this.data.lastSyncedAt = new Date().toISOString();
    this.data.lastError = null;
    this._persist();
  }

  markSynced() {
    this.data.baseRecords = this.data.records.map((r) => normalizeRecord(r, r.id));
    this.data.lastSyncedAt = new Date().toISOString();
    this.data.lastError = null;
    this._persist();
  }

  setLastError(errorMessage) {
    this.data.lastError = errorMessage ? String(errorMessage) : null;
    this._persist();
  }
}

module.exports = { CacheStore, normalizeRecord };
