'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { app, BrowserWindow, ipcMain, safeStorage, shell, dialog, net } = require('electron');
const { SecureStore } = require('./services/secureStore.cjs');
const { CacheStore } = require('./services/cacheStore.cjs');
const { GoogleAuthService, loadBundledOAuthDefaults } = require('./services/googleAuth.cjs');
const { SheetsService } = require('./services/sheetsService.cjs');
const { SyncEngine } = require('./services/syncEngine.cjs');
const { extractSheetTable, buildMappedRecords } = require('./services/excelImporter.cjs');
const { suggestMappingWithAI, sanitizeAiMapping } = require('./services/aiImportMapper.cjs');
const { isAllowedExternalUrl, buildSheetUrl } = require('./services/constants.cjs');

let mainWindow = null;
let secureStore = null;
let cacheStore = null;
let authService = null;
let sheetsService = null;
let syncEngine = null;

// Production crash guards: log unexpected main-process errors without losing local cache
process.on('uncaughtException', (err) => {
  console.error('[FileBase] Uncaught exception:', err);
});
process.on('unhandledRejection', (reason) => {
  console.error('[FileBase] Unhandled rejection:', reason);
});

function sendToRenderer(channel, payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
}

function createWindow() {
  const iconPath = path.join(__dirname, '..', 'build', 'icon.png');
  mainWindow = new BrowserWindow({
    width: 1320,
    height: 820,
    minWidth: 960,
    minHeight: 620,
    center: true,
    title: 'FileBase — Business Ledger',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    backgroundColor: '#F4F6F5',
    autoHideMenuBar: true,
    show: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      spellcheck: false,
    },
  });

  const revealWindow = () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      if (!mainWindow.isVisible()) mainWindow.show();
      mainWindow.focus();
    }
  };
  mainWindow.once('ready-to-show', revealWindow);
  const showFallbackTimer = setTimeout(revealWindow, 1500);
  mainWindow.once('show', () => clearTimeout(showFallbackTimer));

  mainWindow.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL) => {
    console.error(`[FileBase] Failed to load ${validatedURL} (${errorCode}): ${errorDescription}`);
    revealWindow();
  });

  mainWindow.webContents.on('console-message', ({ level, message }) => {
    if (level === 'warning' || level === 'error') {
      console.error(`[FileBase Renderer] ${message}`);
    }
  });

  // Never allow navigation outside our local app inside the BrowserWindow
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isAllowedExternalUrl(url)) {
      shell.openExternal(url).catch(() => {});
    }
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
    const isDevServer =
      process.env.NODE_ENV === 'development' &&
      (targetUrl.startsWith('http://127.0.0.1:5173') || targetUrl.startsWith('http://localhost:5173'));
    const isLocalFile = targetUrl.startsWith('file://');
    if (!isDevServer && !isLocalFile) {
      event.preventDefault();
      if (isAllowedExternalUrl(targetUrl)) {
        shell.openExternal(targetUrl).catch(() => {});
      }
    }
  });

  if (process.env.NODE_ENV === 'development') {
    console.log('[FileBase] Loading dev UI from http://127.0.0.1:5173 ...');
    mainWindow.loadURL('http://127.0.0.1:5173');
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  mainWindow.on('closed', () => {
    clearTimeout(showFallbackTimer);
    mainWindow = null;
  });
}

function csvEscape(val) {
  const str = String(val ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function registerIpcHandlers() {
  ipcMain.handle('app:bootstrap', async () => {
    const pub = await secureStore.getPublicState();
    const snapshot = cacheStore.getSnapshot();
    const syncStatus = await syncEngine.getStatus();
    return {
      ...pub,
      ledger: snapshot,
      sync: syncStatus,
      appVersion: app.getVersion(),
    };
  });

  ipcMain.handle('settings:update', async (_event, patch) => {
    const allowed = {};
    if (patch && typeof patch === 'object') {
      if (patch.currency === 'INR' || patch.currency === 'USD') {
        allowed.currency = patch.currency;
      }
      if (patch.theme === 'light' || patch.theme === 'dark') {
        allowed.theme = patch.theme;
      }
      if (typeof patch.writeFormula === 'boolean') {
        allowed.writeFormula = patch.writeFormula;
      }
      if (patch.sheetLayout === 'clinic' || patch.sheetLayout === 'standard') {
        allowed.sheetLayout = patch.sheetLayout;
      }
      if (typeof patch.onboardingDismissed === 'boolean') {
        allowed.onboardingDismissed = patch.onboardingDismissed;
      }
    }
    secureStore.saveSettings(allowed);
    const pub = await secureStore.getPublicState();
    sendToRenderer('auth:stateChanged', pub);
    return pub;
  });

  ipcMain.handle('app:openSheetInBrowser', async () => {
    const settings = secureStore.getSettings();
    const url = buildSheetUrl(settings.sheetId, settings.numericSheetId);
    if (!url) throw new Error('No Google Sheet is currently connected.');
    await shell.openExternal(url);
    return { opened: true, url };
  });

  ipcMain.handle('app:openExternalUrl', async (_event, url) => {
    if (!isAllowedExternalUrl(url)) {
      throw new Error('Blocked opening disallowed external URL.');
    }
    await shell.openExternal(url);
    return { opened: true };
  });

  ipcMain.handle('app:getDiagnostics', async () => {
    const snapshot = cacheStore.getSnapshot();
    return {
      userDataDir: app.getPath('userData'),
      cachePath: cacheStore.getCachePath(),
      pendingQueueLength: snapshot.pendingQueue.length,
      pendingActionCount: snapshot.pendingCount,
      recordCount: snapshot.records.length,
      lastSyncedAt: snapshot.lastSyncedAt,
      lastError: snapshot.lastError,
      recentQueueErrors: snapshot.pendingQueue
        .filter((op) => op.lastError)
        .slice(0, 5)
        .map((op) => ({ type: op.type, attempts: op.attempts, lastError: op.lastError })),
    };
  });

  // ---- OAuth 2.0 ----
  ipcMain.handle('auth:saveCredentials', async (_event, payload) => {
    const pub = await authService.saveClientCredentials(payload || {});
    sendToRenderer('auth:stateChanged', pub);
    await syncEngine._emitStatus();
    return pub;
  });

  ipcMain.handle('auth:signIn', async (_event, options) => {
    const opts = options && typeof options === 'object' ? options : {};
    const mode = opts.mode === 'signup' ? 'signup' : 'signin';
    const allowDriveEdit = opts.allowDriveEdit !== false;
    const autoCreateSheet = Boolean(opts.autoCreateSheet);

    let pub = await authService.signIn({ mode, allowDriveEdit });
    let createdSheet = null;

    // Always look for an existing "Business Ledger" sheet in Drive first so every
    // device (PC, mobile, web) automatically shares ONE sheet instead of duplicating!
    if (!pub.settings.sheetId) {
      try {
        const targetTitle = opts.sheetTitle || 'Business Ledger';
        const existing = await sheetsService.findExistingLedgerSheet(targetTitle);
        if (existing) {
          secureStore.saveSettings({
            sheetId: existing.sheetId,
            sheetTitle: existing.sheetTitle,
            sheetTabName: existing.sheetTabName,
            numericSheetId: existing.numericSheetId,
            onboardingDismissed: true,
          });
          cacheStore.setSheetId(existing.sheetId, { clearRecords: false });
          pub = await secureStore.getPublicState();
        } else if (autoCreateSheet && allowDriveEdit) {
          const created = await sheetsService.createLedgerSheet(targetTitle);
          secureStore.saveSettings({
            sheetId: created.sheetId,
            sheetTitle: created.sheetTitle,
            sheetTabName: created.sheetTabName,
            numericSheetId: created.numericSheetId,
            onboardingDismissed: true,
          });
          cacheStore.setSheetId(created.sheetId, { clearRecords: false });
          cacheStore.markSynced();
          createdSheet = created;
          pub = await secureStore.getPublicState();
        }
      } catch (err) {
        console.error('[FileBase] Auto-connect/create sheet during sign-in failed:', err);
      }
    }

    sendToRenderer('auth:stateChanged', pub);
    if (createdSheet) {
      sendToRenderer('ledger:updated', cacheStore.getSnapshot());
    }
    // Reset any prior auth_required error & trigger sync if a sheet is already connected
    syncEngine.lastError = null;
    syncEngine.state = 'idle';
    await syncEngine._emitStatus();
    if (pub.settings.sheetId && !createdSheet) {
      syncEngine.syncNow({ pullAfterFlush: cacheStore.getPendingActionCount() === 0, forceRetryErrors: true }).catch(() => {});
    }
    return { ...pub, autoCreatedSheet: Boolean(createdSheet) };
  });

  ipcMain.handle('auth:cancelSignIn', async () => {
    authService.cancelActiveSignIn();
    return { cancelled: true };
  });

  ipcMain.handle('auth:signOut', async () => {
    const pub = await authService.signOut();
    sendToRenderer('auth:stateChanged', pub);
    await syncEngine._emitStatus();
    return pub;
  });

  ipcMain.handle('auth:clearAllCredentials', async () => {
    authService.cancelActiveSignIn();
    await secureStore.clearAllCredentials();
    const pub = await secureStore.getPublicState();
    sendToRenderer('auth:stateChanged', pub);
    await syncEngine._emitStatus();
    return pub;
  });

  // ---- Sheet Setup ----
  ipcMain.handle('sheet:createNew', async (_event, title) => {
    const created = await sheetsService.createLedgerSheet(title || 'Business Ledger');
    secureStore.saveSettings({
      sheetId: created.sheetId,
      sheetTitle: created.sheetTitle,
      sheetTabName: created.sheetTabName,
      numericSheetId: created.numericSheetId,
      onboardingDismissed: true,
    });

    // Preserve any records entered locally before connecting if user chose offline mode first
    const hadLocalRecords = cacheStore.getSnapshot().records.length > 0;
    const prevPending = cacheStore.getPendingActionCount();
    cacheStore.setSheetId(created.sheetId, { clearRecords: false });
    if (hadLocalRecords && prevPending === 0) {
      const existingLocal = cacheStore.getSnapshot().records;
      await sheetsService.appendRecords(created, existingLocal, {
        writeFormula: secureStore.getSettings().writeFormula,
      });
    } else if (prevPending > 0) {
      syncEngine.triggerBackgroundSync();
    } else {
      cacheStore.markSynced();
    }

    const pub = await secureStore.getPublicState();
    sendToRenderer('auth:stateChanged', pub);
    sendToRenderer('ledger:updated', cacheStore.getSnapshot());
    await syncEngine._emitStatus();
    return { ...pub, ledger: cacheStore.getSnapshot() };
  });

  ipcMain.handle('sheet:connectExisting', async (_event, urlOrId) => {
    const connected = await sheetsService.connectExistingSheet(urlOrId);
    secureStore.saveSettings({
      sheetId: connected.sheetId,
      sheetTitle: connected.sheetTitle,
      sheetTabName: connected.sheetTabName,
      numericSheetId: connected.numericSheetId,
      onboardingDismissed: true,
    });

    cacheStore.setSheetId(connected.sheetId, { clearRecords: true });
    await syncEngine.pullOnlyFromSheet();

    const pub = await secureStore.getPublicState();
    sendToRenderer('auth:stateChanged', pub);
    return { ...pub, ledger: cacheStore.getSnapshot() };
  });

  ipcMain.handle('sheet:disconnect', async () => {
    secureStore.saveSettings({
      sheetId: null,
      sheetTitle: null,
      sheetTabName: 'Ledger',
      numericSheetId: null,
    });
    const pub = await secureStore.getPublicState();
    sendToRenderer('auth:stateChanged', pub);
    await syncEngine._emitStatus();
    return pub;
  });

  // ---- Ledger CRUD (Instant optimistic update + background sync) ----
  ipcMain.handle('ledger:add', async (_event, recordInput) => {
    if (!recordInput || !String(recordInput.item_name || '').trim()) {
      throw new Error('Item name is required.');
    }
    const record = cacheStore.addRecord(recordInput);
    const snapshot = cacheStore.getSnapshot();
    sendToRenderer('ledger:updated', snapshot);
    syncEngine._emitStatus().catch(() => {});
    syncEngine.triggerBackgroundSync();
    return { record, ledger: snapshot };
  });

  ipcMain.handle('ledger:addBatch', async (_event, payload) => {
    const items = Array.isArray(payload?.records) ? payload.records : [];
    const validItems = items.filter((r) => r && String(r.item_name || '').trim());
    if (validItems.length === 0) {
      throw new Error('Add at least one item name.');
    }
    const added = cacheStore.addRecordsBatch(validItems);

    if (payload?.customerProfile && String(payload.customerProfile.name || '').trim()) {
      cacheStore.upsertCustomerProfile(payload.customerProfile.name, {
        address: payload.customerProfile.address,
        referencePerson: payload.customerProfile.referencePerson,
        pendingAmount: payload.customerProfile.pendingAmount,
        extraAmount: payload.customerProfile.extraAmount,
      });
    }

    const snapshot = cacheStore.getSnapshot();
    sendToRenderer('ledger:updated', snapshot);
    syncEngine._emitStatus().catch(() => {});
    syncEngine.triggerBackgroundSync();
    return { records: added, ledger: snapshot };
  });

  ipcMain.handle('ledger:update', async (_event, { id, patch }) => {
    if (!id) throw new Error('Record ID is required.');
    const record = cacheStore.updateRecord(id, patch || {});
    const snapshot = cacheStore.getSnapshot();
    sendToRenderer('ledger:updated', snapshot);
    syncEngine._emitStatus().catch(() => {});
    syncEngine.triggerBackgroundSync();
    return { record, ledger: snapshot };
  });

  ipcMain.handle('ledger:delete', async (_event, id) => {
    if (!id) throw new Error('Record ID is required.');
    const deleted = cacheStore.deleteRecord(id);
    const snapshot = cacheStore.getSnapshot();
    sendToRenderer('ledger:updated', snapshot);
    syncEngine._emitStatus().catch(() => {});
    if (deleted) {
      syncEngine.triggerBackgroundSync();
    }
    return { deleted, ledger: snapshot };
  });

  ipcMain.handle('ledger:bulkDelete', async (_event, { ids }) => {
    if (!Array.isArray(ids) || ids.length === 0) {
      throw new Error('No entries selected for deletion.');
    }
    const deletedCount = cacheStore.deleteRecordsByIds(ids);
    const snapshot = cacheStore.getSnapshot();
    sendToRenderer('ledger:updated', snapshot);
    syncEngine._emitStatus().catch(() => {});
    if (deletedCount > 0) {
      syncEngine.triggerBackgroundSync();
    }
    return { deletedCount, ledger: snapshot };
  });

  ipcMain.handle('customers:upsert', async (_event, payload) => {
    const name = String(payload?.name || '').trim();
    if (!name) {
      throw new Error('Customer name is required.');
    }
    const profile = cacheStore.upsertCustomerProfile(name, {
      address: payload?.address,
      referencePerson: payload?.referencePerson,
      pendingAmount: payload?.pendingAmount,
      extraAmount: payload?.extraAmount,
    });

    // If user swapped Address <-> Reference Person and chose to apply globally & remember:
    let reclassifiedCount = 0;
    if (Array.isArray(payload?.learnTerms)) {
      for (const item of payload.learnTerms) {
        if (item?.term && (item.targetKind === 'address' || item.targetKind === 'reference')) {
          const r = cacheStore.learnAndReclassifyTerm(item.term, item.targetKind);
          reclassifiedCount += r.updatedCount;
        }
      }
    }

    const snapshot = cacheStore.getSnapshot();
    sendToRenderer('ledger:updated', snapshot);
    syncEngine._emitStatus().catch(() => {});
    syncEngine.triggerBackgroundSync();
    return { profile, reclassifiedCount, ledger: snapshot };
  });

  ipcMain.handle('ledger:exportCsv', async () => {
    const result = await dialog.showSaveDialog(mainWindow, {
      title: 'Export Ledger Backup (CSV)',
      defaultPath: `FileBase-Ledger-${new Date().toISOString().slice(0, 10)}.csv`,
      filters: [{ name: 'CSV Spreadsheet', extensions: ['csv'] }],
    });
    if (result.canceled || !result.filePath) {
      return { canceled: true };
    }
    const records = cacheStore.getSnapshot().records;
    const header = [
      'ID',
      'Date',
      'Customer Name',
      'Item Name',
      'Quantity',
      'Unit Price',
      'Total Price',
      'Notes',
      'Updated At',
    ];
    const lines = [
      header.map(csvEscape).join(','),
      ...records.map((r) =>
        [
          r.id,
          r.date,
          r.customer_name,
          r.item_name,
          r.quantity,
          r.unit_price,
          r.total_price,
          r.notes,
          r.updated_at,
        ]
          .map(csvEscape)
          .join(','),
      ),
    ];
    fs.writeFileSync(result.filePath, `\uFEFF${lines.join('\r\n')}`, 'utf8');
    return { canceled: false, filePath: result.filePath, count: records.length };
  });

  // ---- Excel / CSV Smart Import + Optional AI Auto-Map ----
  ipcMain.handle('ai:saveGeminiKey', async (_event, apiKey) => {
    const clean = String(apiKey || '').trim();
    await secureStore.saveCredentials({ geminiApiKey: clean || null });
    const pub = await secureStore.getPublicState();
    sendToRenderer('auth:stateChanged', pub);
    return pub;
  });

  ipcMain.handle('import:pickFile', async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Select Excel or CSV File to Import',
      properties: ['openFile'],
      filters: [
        { name: 'Spreadsheets', extensions: ['xlsx', 'xls', 'csv'] },
        { name: 'All Files', extensions: ['*'] },
      ],
    });
    if (result.canceled || !result.filePaths || result.filePaths.length === 0) {
      return { canceled: true };
    }
    const settings = secureStore.getSettings();
    const table = extractSheetTable(result.filePaths[0], null, {
      savedPresets: settings.importPresets || {},
      defaultDateOrder: settings.currency === 'USD' ? 'MDY' : 'DMY',
    });
    return { canceled: false, ...table };
  });

  ipcMain.handle('import:loadSheet', async (_event, { filePath, sheetName, headerRowIndex }) => {
    if (!filePath) throw new Error('Missing file path.');
    const settings = secureStore.getSettings();
    const opts = {
      savedPresets: settings.importPresets || {},
      defaultDateOrder: settings.currency === 'USD' ? 'MDY' : 'DMY',
    };
    if (typeof headerRowIndex === 'number') {
      opts.headerRowIndex = headerRowIndex;
    }
    return extractSheetTable(filePath, sheetName, opts);
  });

  ipcMain.handle('import:previewMapped', async (_event, payload) => {
    const {
      filePath,
      sheetName,
      mapping,
      dateOrder,
      headerRowIndex,
      forwardFill,
      skipTotals,
      importMode,
      amountIsLineTotal,
      allSheets,
    } = payload || {};
    if (!filePath || !mapping) {
      throw new Error('Import file and column mapping are required.');
    }
    const res = buildMappedRecords(filePath, sheetName, mapping, {
      dateOrder: dateOrder === 'MDY' ? 'MDY' : 'DMY',
      headerRowIndex: typeof headerRowIndex === 'number' ? headerRowIndex : 0,
      forwardFill: forwardFill !== false,
      skipTotals: skipTotals !== false,
      maxPreview: 12,
      importMode: importMode === 'grouped' ? 'grouped' : 'tabular',
      amountIsLineTotal: amountIsLineTotal !== false,
      allSheets: Boolean(allSheets),
      learnedHints: cacheStore.getHeaderHints(),
    });
    return {
      validCount: res.records.length,
      visitsCount: res.visitsCount || 0,
      sheetBreakdown: res.sheetBreakdown || [],
      previewRows: res.previewRows,
      skipped: res.skipped,
      skippedBreakdown: res.skippedBreakdown,
      warnings: res.warnings,
    };
  });

  ipcMain.handle('import:aiSuggest', async (_event, { filePath, sheetName, tempApiKey }) => {
    if (!filePath) throw new Error('Missing file path.');
    const creds = await secureStore.loadCredentials();
    const apiKey = String(tempApiKey || creds.geminiApiKey || '').trim();
    if (!apiKey) {
      throw new Error('Enter a free Gemini API key to use AI Auto-Map.');
    }
    // Persist key securely if newly provided
    if (tempApiKey && String(tempApiKey).trim()) {
      await secureStore.saveCredentials({ geminiApiKey: String(tempApiKey).trim() });
      const pub = await secureStore.getPublicState();
      sendToRenderer('auth:stateChanged', pub);
    }

    const baseTable = extractSheetTable(filePath, sheetName, {
      defaultDateOrder: secureStore.getSettings().currency === 'USD' ? 'MDY' : 'DMY',
    });
    const aiRes = await suggestMappingWithAI({
      apiKey,
      rawTopRows: baseTable.rawTopRows,
      headers: baseTable.headers,
      sheetName: baseTable.activeSheet,
    });

    // Reload table using the AI-detected headerRowIndex so headers & sampleRows match exactly
    const alignedTable = extractSheetTable(filePath, sheetName, {
      headerRowIndex: aiRes.headerRowIndex,
      defaultDateOrder: aiRes.dateOrder,
    });
    const sanitizedMapping = sanitizeAiMapping(aiRes.rawColumnMappings, alignedTable.headers);
    const reasons = {};
    const confidence = {};
    for (const [k, v] of Object.entries(sanitizedMapping)) {
      if (v) {
        reasons[k] = 'AI mapped';
        confidence[k] = 'high';
      }
    }

    return {
      table: {
        ...alignedTable,
        suggestedMapping: sanitizedMapping,
        mappingConfidence: confidence,
        mappingReasons: reasons,
        detectedDateOrder: aiRes.dateOrder,
        defaultForwardFill: aiRes.forwardFill,
        defaultSkipTotals: aiRes.skipTotals,
      },
      explanation: aiRes.explanation,
      model: aiRes.model,
    };
  });

  ipcMain.handle('import:commit', async (_event, payload) => {
    const {
      filePath,
      sheetName,
      mapping,
      dateOrder,
      headerRowIndex,
      forwardFill,
      skipTotals,
      rememberPreset = true,
      importMode,
      amountIsLineTotal,
      allSheets,
    } = payload || {};
    if (!filePath || !mapping) {
      throw new Error('Import file and column mapping are required.');
    }
    const res = buildMappedRecords(filePath, sheetName, mapping, {
      dateOrder: dateOrder === 'MDY' ? 'MDY' : 'DMY',
      headerRowIndex: typeof headerRowIndex === 'number' ? headerRowIndex : 0,
      forwardFill: forwardFill !== false,
      skipTotals: skipTotals !== false,
      importMode: importMode === 'grouped' ? 'grouped' : 'tabular',
      amountIsLineTotal: amountIsLineTotal !== false,
      allSheets: Boolean(allSheets),
      learnedHints: cacheStore.getHeaderHints(),
    });
    if (res.records.length === 0) {
      throw new Error('No valid rows found to import. Check your import mode, header row, and mapping.');
    }

    // Remember this mapping for identical spreadsheet headers in future tabular imports
    if (importMode !== 'grouped' && rememberPreset && res.headerFingerprint) {
      const currentPresets = { ...(secureStore.getSettings().importPresets || {}) };
      currentPresets[res.headerFingerprint] = {
        mapping,
        dateOrder: dateOrder === 'MDY' ? 'MDY' : 'DMY',
        forwardFill: forwardFill !== false,
        skipTotals: skipTotals !== false,
        updatedAt: new Date().toISOString(),
      };
      // Cap stored presets to last 25 formats
      const keys = Object.keys(currentPresets);
      if (keys.length > 25) {
        keys
          .sort((a, b) =>
            String(currentPresets[a].updatedAt || '').localeCompare(
              String(currentPresets[b].updatedAt || ''),
            ),
          )
          .slice(0, keys.length - 25)
          .forEach((k) => delete currentPresets[k]);
      }
      secureStore.saveSettings({ importPresets: currentPresets });
    }

    const added = cacheStore.addRecordsBatch(res.records);

    // Automatically persist smartly extracted customer Address, Pending & Extra balances
    let extractedProfilesCount = 0;
    if (res.customerProfiles && typeof res.customerProfiles === 'object') {
      const existingProfiles = cacheStore.getCustomerProfiles();
      for (const [k, prof] of Object.entries(res.customerProfiles)) {
        if (!prof || !prof.name) continue;
        const prev = existingProfiles[k];
        const nextAddr = prof.address || (prev?.address && prev.address.toLowerCase() !== (prof.referencePerson || '').toLowerCase() ? prev.address : '');
        const nextRef = prof.referencePerson || (prev?.referencePerson && prev.referencePerson.toLowerCase() !== nextAddr.toLowerCase() ? prev.referencePerson : '');
        cacheStore.upsertCustomerProfile(prof.name, {
          address: nextAddr,
          referencePerson: nextRef,
          pendingAmount: prof.pendingAmount > 0 ? prof.pendingAmount : prev?.pendingAmount || 0,
          extraAmount: prof.extraAmount > 0 ? prof.extraAmount : prev?.extraAmount || 0,
        });
        extractedProfilesCount += 1;
      }
    }

    const snapshot = cacheStore.getSnapshot();
    sendToRenderer('ledger:updated', snapshot);
    syncEngine._emitStatus().catch(() => {});
    syncEngine.triggerBackgroundSync();
    return {
      importedCount: added.length,
      extractedProfilesCount,
      skipped: res.skipped,
      warnings: res.warnings,
      ledger: snapshot,
    };
  });

  // ---- Sync ----
  ipcMain.handle('sync:now', async (_event, options) => {
    const opts = options && typeof options === 'object' ? options : {};
    return syncEngine.syncNow({
      pullAfterFlush: opts.pullAfterFlush !== false,
      forceRetryErrors: Boolean(opts.forceRetryErrors),
    });
  });

  ipcMain.handle('sync:networkStatus', async (_event, isOnline) => {
    await syncEngine.setOnline(Boolean(isOnline));
    return syncEngine.getStatus();
  });

  ipcMain.handle('sync:clearQueue', async () => {
    cacheStore.clearQueue();
    syncEngine.lastError = null;
    syncEngine.state = 'idle';
    sendToRenderer('ledger:updated', cacheStore.getSnapshot());
    return syncEngine._emitStatus();
  });
}

// Single-instance lock so two copies of FileBase don't fight over cache.json
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      if (!mainWindow.isVisible()) mainWindow.show();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    const userDataDir = app.getPath('userData');
    const hasBundledOAuth = Boolean(loadBundledOAuthDefaults());
    secureStore = new SecureStore({ userDataDir, safeStorage, hasBundledOAuth });
    cacheStore = new CacheStore({ userDataDir });
    authService = new GoogleAuthService({
      secureStore,
      openExternal: (url) => shell.openExternal(url),
    });
    sheetsService = new SheetsService({ authService });
    syncEngine = new SyncEngine({
      secureStore,
      cacheStore,
      sheetsService,
      onStatusChange: (status) => sendToRenderer('sync:statusChanged', status),
      onLedgerChange: (snapshot) => sendToRenderer('ledger:updated', snapshot),
    });

    // Respect initial Chromium/OS online state
    if (typeof net.isOnline === 'function') {
      syncEngine.isOnline = net.isOnline();
    }

    registerIpcHandlers();
    createWindow();
    syncEngine.start();

    // Perform an automatic background sync on launch if authenticated & connected
    const pub = await secureStore.getPublicState();
    if (pub.auth.isAuthenticated && pub.settings.sheetId && syncEngine.isOnline) {
      syncEngine.syncNow({ pullAfterFlush: true }).catch(() => {});
    }

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  }).catch((err) => {
    console.error('[FileBase] Startup error:', err);
  });

  app.on('before-quit', () => {
    if (authService) authService.cancelActiveSignIn();
    if (syncEngine) syncEngine.stop();
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
