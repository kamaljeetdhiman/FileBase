'use strict';

const { contextBridge, ipcRenderer, webUtils } = require('electron');

function subscribe(channel, callback) {
  const listener = (_event, payload) => callback(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

/**
 * Secure, minimal IPC bridge exposed to the React renderer.
 * No Node APIs, secrets, or Google OAuth tokens ever cross this boundary.
 */
contextBridge.exposeInMainWorld('filebase', {
  // App bootstrap & preferences
  bootstrap: () => ipcRenderer.invoke('app:bootstrap'),
  updateSettings: (patch) => ipcRenderer.invoke('settings:update', patch),
  openSheetInBrowser: () => ipcRenderer.invoke('app:openSheetInBrowser'),
  openExternalUrl: (url) => ipcRenderer.invoke('app:openExternalUrl', url),
  getDiagnostics: () => ipcRenderer.invoke('app:getDiagnostics'),

  // Google OAuth 2.0 (main-process loopback + safeStorage)
  saveOAuthCredentials: (payload) => ipcRenderer.invoke('auth:saveCredentials', payload),
  signInWithGoogle: (options) => ipcRenderer.invoke('auth:signIn', options),
  cancelSignIn: () => ipcRenderer.invoke('auth:cancelSignIn'),
  signOutGoogle: () => ipcRenderer.invoke('auth:signOut'),
  clearAllCredentials: () => ipcRenderer.invoke('auth:clearAllCredentials'),

  // Google Sheet management
  createNewSheet: (title) => ipcRenderer.invoke('sheet:createNew', title),
  connectExistingSheet: (urlOrId) => ipcRenderer.invoke('sheet:connectExisting', urlOrId),
  disconnectSheet: () => ipcRenderer.invoke('sheet:disconnect'),

  // Ledger CRUD (optimistic local cache + background Sheets API v4 sync)
  addRecord: (record) => ipcRenderer.invoke('ledger:add', record),
  addRecordsBatch: (payload) => ipcRenderer.invoke('ledger:addBatch', payload),
  updateRecord: (id, patch) => ipcRenderer.invoke('ledger:update', { id, patch }),
  deleteRecord: (id) => ipcRenderer.invoke('ledger:delete', id),
  bulkDeleteRecords: (ids) => ipcRenderer.invoke('ledger:bulkDelete', { ids }),
  upsertCustomerProfile: (payload) => ipcRenderer.invoke('customers:upsert', payload),
  exportCsvBackup: () => ipcRenderer.invoke('ledger:exportCsv'),

  // Excel / CSV Smart Import (SheetJS + optional Gemini AI Auto-Map)
  saveGeminiApiKey: (apiKey) => ipcRenderer.invoke('ai:saveGeminiKey', apiKey),
  pickImportFile: () => ipcRenderer.invoke('import:pickFile'),
  getDroppedFilePath: (file) => webUtils.getPathForFile(file),
  loadImportSheet: (payload) => ipcRenderer.invoke('import:loadSheet', payload),
  previewImportMapped: (payload) => ipcRenderer.invoke('import:previewMapped', payload),
  suggestImportWithAI: (payload) => ipcRenderer.invoke('import:aiSuggest', payload),
  commitImport: (payload) => ipcRenderer.invoke('import:commit', payload),

  // Sync control
  syncNow: (options) => ipcRenderer.invoke('sync:now', options),
  notifyNetworkStatus: (isOnline) => ipcRenderer.invoke('sync:networkStatus', isOnline),
  clearPendingQueue: () => ipcRenderer.invoke('sync:clearQueue'),

  // Main -> Renderer push subscriptions
  onSyncStatus: (callback) => subscribe('sync:statusChanged', callback),
  onLedgerUpdated: (callback) => subscribe('ledger:updated', callback),
  onAuthStateChanged: (callback) => subscribe('auth:stateChanged', callback),
});
