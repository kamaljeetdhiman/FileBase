import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const XLSX = require('xlsx');
const {
  parseSpreadsheetInput,
  buildSheetUrl,
  isAllowedExternalUrl,
  sanitizeSheetText,
  getMonthTabName,
  compareMonthTabNames,
  SHEET_HEADERS,
} = require('../electron/services/constants.cjs');
const { SecureStore } = require('../electron/services/secureStore.cjs');
const { CacheStore } = require('../electron/services/cacheStore.cjs');
const {
  SheetsService,
  parseUpdatedRowRange,
  recordToRow,
  formatShortClinicDate,
  buildClinicMonthRows,
} = require('../electron/services/sheetsService.cjs');
const { SyncEngine, classifyError, threeWayMergeRecords } = require('../electron/services/syncEngine.cjs');
const {
  guessMapping,
  guessMappingSmart,
  parseFlexibleDate,
  parseFlexibleDateStrict,
  parseFlexibleNumber,
  extractSheetTable,
  buildMappedRecords,
} = require('../electron/services/excelImporter.cjs');
const { sanitizeAiMapping } = require('../electron/services/aiImportMapper.cjs');
const {
  detectGroupedBlockFormat,
  parseGroupedLedgerMatrix,
} = require('../electron/services/groupedLedgerParser.cjs');

function makeTempDir(prefix = 'filebase-test-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test('constants: parseSpreadsheetInput handles URLs, gid, raw IDs, and rejects garbage', () => {
  const urlParsed = parseSpreadsheetInput(
    'https://docs.google.com/spreadsheets/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit#gid=42',
  );
  assert.deepEqual(urlParsed, {
    spreadsheetId: '1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms',
    gid: 42,
  });

  const rawParsed = parseSpreadsheetInput('1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms');
  assert.deepEqual(rawParsed, {
    spreadsheetId: '1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms',
    gid: null,
  });

  assert.equal(parseSpreadsheetInput('not a sheet'), null);
  assert.equal(parseSpreadsheetInput(''), null);
  assert.equal(
    buildSheetUrl('1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms', 0),
    'https://docs.google.com/spreadsheets/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit#gid=0',
  );
});

test('constants: sanitizeSheetText neutralizes formula injection and allows safe text', () => {
  assert.equal(sanitizeSheetText('=SUM(A1:A5)'), "'=SUM(A1:A5)");
  assert.equal(sanitizeSheetText('+91 9876543210'), "'+91 9876543210");
  assert.equal(sanitizeSheetText('@cmd'), "'@cmd");
  assert.equal(sanitizeSheetText('Sharma Traders'), 'Sharma Traders');
  assert.equal(isAllowedExternalUrl('https://docs.google.com/spreadsheets/d/abc'), true);
  assert.equal(isAllowedExternalUrl('https://evil.example.com/phish'), false);
  assert.equal(isAllowedExternalUrl('file:///C:/Windows/System32/cmd.exe'), false);
});

test('SecureStore: uses async safeStorage and never leaks secrets in getPublicState()', async () => {
  const dir = makeTempDir();
  const fakeSafeStorage = {
    isAsyncEncryptionAvailable: async () => true,
    encryptStringAsync: async (str) => Buffer.from(str.split('').reverse().join(''), 'utf8'),
    decryptStringAsync: async (buf) => ({
      result: buf.toString('utf8').split('').reverse().join(''),
      shouldReEncrypt: false,
    }),
  };

  const store = new SecureStore({ userDataDir: dir, safeStorage: fakeSafeStorage });
  await store.saveCredentials({
    clientId: 'client-123.apps.googleusercontent.com',
    clientSecret: 'GOCSPX-SUPER-SECRET',
    tokens: {
      access_token: 'ya29.secret-access',
      refresh_token: '1//secret-refresh',
    },
    userEmail: 'owner@example.com',
  });

  // Reload fresh instance to verify disk persistence & decryption
  const reloaded = new SecureStore({ userDataDir: dir, safeStorage: fakeSafeStorage });
  const pub = await reloaded.getPublicState();
  const json = JSON.stringify(pub);

  assert.equal(pub.auth.isAuthenticated, true);
  assert.equal(pub.auth.hasRefreshToken, true);
  assert.equal(pub.auth.hasClientSecret, true);
  assert.equal(pub.auth.userEmail, 'owner@example.com');
  assert.equal(json.includes('SUPER-SECRET'), false);
  assert.equal(json.includes('ya29.secret'), false);
  assert.equal(json.includes('1//secret'), false);

  fs.rmSync(dir, { recursive: true, force: true });
});

test('CacheStore: optimistic CRUD, offline queue coalescing, and reload persistence', () => {
  const dir = makeTempDir();
  const cache = new CacheStore({ userDataDir: dir });

  // Add offline
  const r1 = cache.addRecord({
    date: '2026-12-20',
    customer_name: 'Rao Hardware',
    item_name: 'Cement Bag',
    quantity: 5,
    unit_price: 420,
    notes: 'Cash',
  });
  assert.equal(r1.total_price, 2100);
  assert.equal(cache.getPendingActionCount(), 1);

  // Edit unsynced record -> coalesces into the append op (still 1 op!)
  const r1Edited = cache.updateRecord(r1.id, { quantity: 10 });
  assert.equal(r1Edited.total_price, 4200);
  assert.equal(cache.data.pendingQueue.length, 1);
  assert.equal(cache.data.pendingQueue[0].type, 'append');
  assert.equal(cache.data.pendingQueue[0].payload.record.quantity, 10);

  // Add second record then delete while still unsynced -> cancels append cleanly
  const r2 = cache.addRecord({
    date: '2026-12-21',
    customer_name: 'Patel Stores',
    item_name: 'Paint 1L',
    quantity: 2,
    unit_price: 350,
  });
  assert.equal(cache.getPendingActionCount(), 2);
  cache.deleteRecord(r2.id);
  assert.equal(cache.getPendingActionCount(), 1);

  // Simulate synced record deletion -> enqueues delete op
  cache.replaceRecordsFromRemote([r1Edited], 'sheet-123');
  cache.clearQueue();
  cache.deleteRecord(r1.id);
  assert.equal(cache.data.pendingQueue.length, 1);
  assert.equal(cache.data.pendingQueue[0].type, 'delete');

  // Verify persistence on reload
  const reloaded = new CacheStore({ userDataDir: dir });
  assert.equal(reloaded.getPendingActionCount(), 1);
  assert.equal(reloaded.getSnapshot().records.length, 0);

  fs.rmSync(dir, { recursive: true, force: true });
});

test('excelImporter: guesses headers, parses Excel serial/DMY/MDY dates, currencies, and real xlsx', () => {
  const dir = makeTempDir();
  const xlsxPath = path.join(dir, 'sample.xlsx');
  const wb = XLSX.utils.book_new();
  const rows = [
    ['Bill Date', 'Party Name', 'Product', 'Qty', 'Rate', 'Amount', 'Remarks'],
    [46022, 'Mehta Sons', 'Steel Rod 10mm', 12, '₹550.50', '', 'Paid UPI'],
    ['21/12/2026', 'Mehta Sons', 'Binding Wire', 3, '120', '', ''],
    ['05/04/2026', 'Gupta Traders', 'PVC Pipe', 4, '', '₹1,000.00', 'Bulk'],
  ];
  const ws = XLSX.utils.aoa_to_sheet(rows);
  XLSX.utils.book_append_sheet(wb, ws, 'Sales');
  XLSX.writeFile(wb, xlsxPath);

  assert.equal(parseFlexibleDate(46022, 'DMY'), '2025-12-31');
  assert.equal(parseFlexibleDate('21/12/2026', 'DMY'), '2026-12-21');
  assert.equal(parseFlexibleDate('05/04/2026', 'DMY'), '2026-04-05');
  assert.equal(parseFlexibleDate('05/04/2026', 'MDY'), '2026-05-04');
  assert.equal(parseFlexibleNumber('₹1,250.75'), 1250.75);
  assert.equal(parseFlexibleNumber('Rs. 900'), 900);

  const preview = extractSheetTable(xlsxPath);
  assert.equal(preview.totalRows, 3);
  assert.deepEqual(guessMapping(preview.headers), {
    date: 'Bill Date',
    customer_name: 'Party Name',
    item_name: 'Product',
    quantity: 'Qty',
    unit_price: 'Rate',
    total_price: 'Amount',
    notes: 'Remarks',
  });

  const mapped = buildMappedRecords(xlsxPath, 'Sales', preview.suggestedMapping, {
    dateOrder: 'DMY',
  });
  assert.equal(mapped.skipped, 0);
  assert.equal(mapped.records.length, 3);
  assert.equal(mapped.records[0].total_price, 6606);
  assert.equal(mapped.records[2].unit_price, 250);
  assert.equal(mapped.records[2].date, '2026-04-05');

  fs.rmSync(dir, { recursive: true, force: true });
});

test('SheetsService: parses updatedRange and writes =E*F formulas, updates, and deletes by UUID', async () => {
  assert.deepEqual(parseUpdatedRowRange("'Ledger'!A2:I5"), { startRow: 2, endRow: 5 });
  assert.deepEqual(parseUpdatedRowRange('Sheet1!A42:I42'), { startRow: 42, endRow: 42 });

  const sheetRows = [SHEET_HEADERS.slice()];
  const calls = [];
  const mockSheets = {
    spreadsheets: {
      values: {
        append: async (params) => {
          calls.push({ op: 'append', params });
          const startRow = sheetRows.length + 1;
          for (const r of params.requestBody.values) sheetRows.push(r.slice());
          const endRow = sheetRows.length;
          return { data: { updates: { updatedRange: `'Ledger'!A${startRow}:I${endRow}` } } };
        },
        update: async (params) => {
          calls.push({ op: 'update', params });
          const m = params.range.match(/!([A-Z]+)(\d+)(?::([A-Z]+)(\d+))?$/);
          const colStart = m[1].charCodeAt(0) - 65;
          const rStart = Number(m[2]) - 1;
          params.requestBody.values.forEach((vals, ri) => {
            vals.forEach((v, ci) => {
              sheetRows[rStart + ri][colStart + ci] = v;
            });
          });
          return { data: {} };
        },
        get: async (params) => {
          calls.push({ op: 'get', params });
          if (params.range.endsWith('!A:A')) {
            return { data: { values: sheetRows.map((r) => [r[0]]) } };
          }
          return { data: { values: sheetRows.slice(1) } };
        },
      },
      batchUpdate: async (params) => {
        calls.push({ op: 'batchUpdate', params });
        const del = params.requestBody.requests[0].deleteDimension.range;
        sheetRows.splice(del.startIndex, del.endIndex - del.startIndex);
        return { data: {} };
      },
    },
  };

  const service = new SheetsService({ authService: null, sheetsClientFactory: async () => mockSheets });
  const cfg = { sheetId: 'sheet-abc', sheetTabName: 'Ledger', numericSheetId: 0 };

  const rec = {
    id: 'uuid-1',
    date: '2026-12-21',
    customer_name: 'Kiran Stores',
    item_name: 'Sugar 1kg',
    quantity: 5,
    unit_price: 44,
    total_price: 220,
    notes: '',
    updated_at: '2026-12-21T10:00:00.000Z',
  };

  await service.appendRecords(cfg, [rec], { writeFormula: true });
  assert.equal(sheetRows[1][6], '=E2*F2');

  const updatedRow = recordToRow({ ...rec, quantity: 8 }, { writeFormula: true, rowNumber: 2 });
  assert.equal(updatedRow[6], '=E2*F2');

  await service.updateRecord(cfg, { ...rec, quantity: 8 }, { writeFormula: true });
  assert.equal(sheetRows[1][4], 8);
  assert.equal(sheetRows[1][6], '=E2*F2');

  const delRes = await service.deleteRecord(cfg, 'uuid-1');
  assert.equal(delRes.deleted, true);
  assert.equal(sheetRows.length, 1); // header only
});

test('SyncEngine: queues offline, auto-flushes on reconnect, and detects auth errors', async () => {
  const dir = makeTempDir();
  const fakeSafeStorage = {
    isAsyncEncryptionAvailable: async () => true,
    encryptStringAsync: async (s) => Buffer.from(s, 'utf8'),
    decryptStringAsync: async (b) => ({ result: b.toString('utf8'), shouldReEncrypt: false }),
  };
  const secureStore = new SecureStore({ userDataDir: dir, safeStorage: fakeSafeStorage });
  await secureStore.saveCredentials({
    clientId: 'cid',
    clientSecret: 'csec',
    tokens: { refresh_token: 'rtok' },
    userEmail: 'u@example.com',
  });
  secureStore.saveSettings({
    sheetId: 'sheet-xyz',
    sheetTitle: 'Business Ledger',
    sheetTabName: 'Ledger',
    numericSheetId: 0,
  });

  const cacheStore = new CacheStore({ userDataDir: dir });
  const remote = [];
  let shouldFailNetwork = true;
  let shouldFailAuth = false;

  const mockSheets = {
    appendRecords: async (_cfg, recs) => {
      if (shouldFailAuth) {
        const e = new Error('invalid_grant');
        e.code = 401;
        throw e;
      }
      if (shouldFailNetwork) {
        const e = new Error('getaddrinfo ENOTFOUND sheets.googleapis.com');
        e.code = 'ENOTFOUND';
        throw e;
      }
      remote.push(...recs);
    },
    updateRecord: async () => {},
    deleteRecord: async () => {},
    fetchAllRecords: async () => remote.slice(),
  };

  const engine = new SyncEngine({
    secureStore,
    cacheStore,
    sheetsService: mockSheets,
    retryIntervalMs: 999999,
  });

  cacheStore.addRecord({
    date: '2026-12-21',
    customer_name: 'Asha Mart',
    item_name: 'Tea Pack',
    quantity: 4,
    unit_price: 150,
  });

  // Attempt sync while network is down -> remains queued, status waiting for connection
  const st1 = await engine.syncNow({ pullAfterFlush: true });
  assert.equal(st1.status, 'waiting');
  assert.equal(st1.pendingCount, 1);

  // Network returns -> auto-sync flushes cleanly!
  shouldFailNetwork = false;
  engine.isOnline = false;
  await engine.setOnline(true);
  const st2 = await engine.getStatus();
  assert.equal(st2.status, 'synced');
  assert.equal(st2.pendingCount, 0);
  assert.equal(remote.length, 1);

  // Auth error classification
  shouldFailAuth = true;
  cacheStore.addRecord({
    date: '2026-12-21',
    customer_name: 'Asha Mart',
    item_name: 'Milk',
    quantity: 2,
    unit_price: 60,
  });
  const st3 = await engine.syncNow({ pullAfterFlush: false });
  assert.equal(st3.status, 'auth_required');
  assert.equal(classifyError({ code: 'ETIMEDOUT', message: 'timeout' }), 'network');

  fs.rmSync(dir, { recursive: true, force: true });
});

test('excelImporter (smart): detects banner-offset header, ignores S.No, forward-fills, skips totals, parses Indian formats', () => {
  const dir = makeTempDir();
  const xlsxPath = path.join(dir, 'messy-register.xlsx');
  const wb = XLSX.utils.book_new();
  const rows = [
    ['SHARMA TRADERS — SALES REGISTER 2026'],
    ['GSTIN: 07AABCS1234A1Z5'],
    [''],
    ['S.No', 'Vch Date', 'Party Name', 'Particulars', 'Qty', 'Rate', 'Net Amount', 'Narration'],
    [1, '21-Dec-26', 'Mehta Sons', 'Cement Bag 50kg', '10 bags', '₹ 420/-', '₹4,200.00', 'UPI'],
    [2, '', '', 'TMT Steel Bar', '5 pcs', 'Rs. 680', '₹3,400/-', 'Same bill'],
    [3, 'Dec 05, 2026', 'Patel Hardware', 'Wall Putty', '', '₹800', '₹2,400.00', ''],
    ['S.No', 'Vch Date', 'Party Name', 'Particulars', 'Qty', 'Rate', 'Net Amount', 'Narration'],
    ['', '', 'Grand Total', '', 15, '', '₹10,000/-', ''],
  ];
  const ws = XLSX.utils.aoa_to_sheet(rows);
  XLSX.utils.book_append_sheet(wb, ws, 'Register');
  XLSX.writeFile(wb, xlsxPath);

  assert.equal(parseFlexibleDateStrict('21-Dec-26'), '2026-12-21');
  assert.equal(parseFlexibleDateStrict('Dec 05, 2026'), '2026-12-05');
  assert.equal(parseFlexibleDateStrict(''), null);
  assert.equal(parseFlexibleNumber('₹ 1,20,000/-'), 120000);
  assert.equal(parseFlexibleNumber('10 bags'), 10);
  assert.equal(parseFlexibleNumber('2.5 kg'), 2.5);
  assert.equal(parseFlexibleNumber('(500.00)'), -500);

  const preview = extractSheetTable(xlsxPath);
  assert.equal(preview.headerRowIndex, 3); // Excel Row 4 (0-based index 3)
  assert.equal(preview.suggestedMapping.date, 'Vch Date');
  assert.equal(preview.suggestedMapping.customer_name, 'Party Name');
  assert.equal(preview.suggestedMapping.item_name, 'Particulars');
  assert.equal(preview.suggestedMapping.quantity, 'Qty'); // NOT S.No!
  assert.equal(preview.suggestedMapping.unit_price, 'Rate');
  assert.equal(preview.suggestedMapping.total_price, 'Net Amount');
  assert.equal(preview.suggestedMapping.notes, 'Narration');

  const mapped = buildMappedRecords(xlsxPath, 'Register', preview.suggestedMapping, {
    headerRowIndex: preview.headerRowIndex,
    dateOrder: preview.detectedDateOrder,
    forwardFill: true,
    skipTotals: true,
  });

  assert.equal(mapped.records.length, 3);
  assert.equal(mapped.skippedBreakdown.total, 1);
  assert.equal(mapped.skippedBreakdown.headerRepeat, 1);
  // Row 2 forward-filled Date & Customer from Row 1!
  assert.equal(mapped.records[1].date, '2026-12-21');
  assert.equal(mapped.records[1].customer_name, 'Mehta Sons');
  assert.equal(mapped.records[1].quantity, 5);
  assert.equal(mapped.records[1].total_price, 3400);
  // Row 3 solved missing Qty = 2400 / 800 = 3!
  assert.equal(mapped.records[2].date, '2026-12-05');
  assert.equal(mapped.records[2].quantity, 3);
  assert.equal(mapped.records[2].unit_price, 800);

  fs.rmSync(dir, { recursive: true, force: true });
});

test('excelImporter (smart): infers Qty/Rate/Total via A*B=C arithmetic on cryptic headers + sanitizes AI mapping', () => {
  const headers = ['Col A', 'Col B', 'Col C', 'Col D', 'Col E', 'Col F'];
  const dataRows = [
    ['01/12/2026', 'Alpha Co', 'Widget X', 4, 250, 1000],
    ['02/12/2026', 'Alpha Co', 'Widget Y', 3, 500, 1500],
    ['03/12/2026', 'Beta Co', 'Widget Z', 10, 120, 1200],
    ['04/12/2026', 'Alpha Co', 'Widget W', 2, 750, 1500],
  ];
  const smart = guessMappingSmart(headers, dataRows);
  assert.equal(smart.mapping.date, 'Col A');
  assert.equal(smart.mapping.quantity, 'Col D');
  assert.equal(smart.mapping.unit_price, 'Col E');
  assert.equal(smart.mapping.total_price, 'Col F');
  assert.equal(smart.reasons.total_price, 'qty × rate ≈ total verified');

  const sanitized = sanitizeAiMapping(
    { date: 'col a', item_name: 'Hallucinated Column', quantity: 'Col D' },
    headers,
  );
  assert.equal(sanitized.date, 'Col A');
  assert.equal(sanitized.item_name, '');
  assert.equal(sanitized.quantity, 'Col D');
});

test('groupedLedgerParser: auto-detects clinic/bill CSV, divides line total by qty, keeps side notes, handles combo bills & family members', () => {
  const dir = makeTempDir();
  const csvPath = path.join(dir, 'clinic-sample.csv');
  const csvText = [
    '2.1.26,Sample Patient A,,,,,,',
    '1,Med Alpha,2,300,,,,',
    '2,Med Beta,1,150,Forw   50,500,pending,',
    ',,,,,,,',
    '3.1.26,Sample Patient B(45),City X,,,,,',
    '1,Combo One,1,,,,,',
    '2,Combo Two,1,,,250,,',
    ',,,,,,,',
    ',Family Member C(10),,,,,,',
    '1,Bottle Syrup,              100ml,600,,,',
    ',,,,,,,',
    '15.10.2026,Sample Patient D,Ref Y,9999900000,,,',
    '1,Med Gamma,2,400,,,50 pendi,',
    '2,Typo Item,150,150,,,,',
  ].join('\n');
  fs.writeFileSync(csvPath, csvText, 'utf8');

  const preview = extractSheetTable(csvPath);
  assert.equal(preview.detectedFormat, 'grouped');

  const mapped = buildMappedRecords(csvPath, preview.activeSheet, preview.suggestedMapping, {
    importMode: 'grouped',
    amountIsLineTotal: true,
  });
  assert.equal(mapped.visitsCount, 4);
  assert.equal(mapped.records.length, 7);

  // Med Alpha: qty=2, lineTotal=300 => unit=150, total=300
  assert.equal(mapped.records[0].date, '2026-01-02');
  assert.equal(mapped.records[0].customer_name, 'Sample Patient A');
  assert.equal(mapped.records[0].quantity, 2);
  assert.equal(mapped.records[0].unit_price, 150);
  assert.equal(mapped.records[0].total_price, 300);

  // Med Beta: side notes preserved ("Fwd 50 • pending")
  assert.match(mapped.records[1].notes, /Fwd 50/);
  assert.match(mapped.records[1].notes, /pending/);

  // Combo One + Two: lump-sum 250 assigned cleanly to item 1 (zero rounding drift)
  assert.equal(mapped.records[2].date, '2026-01-03');
  assert.equal(mapped.records[2].total_price, 250);
  assert.match(mapped.records[2].notes, /City X/);
  assert.match(mapped.records[2].notes, /Combo bill/);
  assert.equal(mapped.records[3].total_price, 0);

  // Family Member C: inherited date 2026-01-03 + 100ml handled as qty=1
  assert.equal(mapped.records[4].date, '2026-01-03');
  assert.equal(mapped.records[4].customer_name, 'Family Member C(10)');
  assert.equal(mapped.records[4].quantity, 1);
  assert.equal(mapped.records[4].unit_price, 600);
  assert.match(mapped.records[4].notes, /100ml/);

  // Patient D: "50 pendi" normalized -> "50 pending" + phone preserved + typo warning emitted
  assert.equal(mapped.records[5].date, '2026-10-15');
  assert.equal(mapped.records[5].unit_price, 200);
  assert.match(mapped.records[5].notes, /9999900000/);
  assert.match(mapped.records[5].notes, /50 pending/);
  assert.equal(mapped.warnings.length, 1);
  assert.match(mapped.warnings[0], /possible typo/i);

  assert.equal(detectGroupedBlockFormat([['Date', 'Customer', 'Item'], ['2026-01-01', 'A', 'X']]), false);
  assert.equal(parseGroupedLedgerMatrix([]).records.length, 0);

  fs.rmSync(dir, { recursive: true, force: true });
});

test('CacheStore & SheetsService: bulk delete coalesces unsynced appends and merges contiguous Sheet row ranges descending', async () => {
  const dir = makeTempDir();
  const cache = new CacheStore({ userDataDir: dir });

  // Two synced records + two unsynced batchAppend records
  cache.replaceRecordsFromRemote(
    [
      { id: 'sync-1', date: '2026-10-01', customer_name: 'A', item_name: 'X', quantity: 1, unit_price: 100, total_price: 100 },
      { id: 'sync-2', date: '2026-10-02', customer_name: 'A', item_name: 'Y', quantity: 1, unit_price: 200, total_price: 200 },
      { id: 'sync-3', date: '2026-11-01', customer_name: 'B', item_name: 'Z', quantity: 1, unit_price: 300, total_price: 300 },
    ],
    'sheet-bulk',
  );
  const unsynced = cache.addRecordsBatch([
    { id: 'local-1', date: '2026-12-01', customer_name: 'A', item_name: 'M', quantity: 1, unit_price: 50 },
    { id: 'local-2', date: '2026-12-02', customer_name: 'B', item_name: 'N', quantity: 1, unit_price: 60 },
  ]);
  assert.equal(unsynced.length, 2);

  // Delete sync-1, sync-2, and local-1 together -> local-1 cancels out of batchAppend; sync-1 & sync-2 become 1 batchDelete op!
  const removedCount = cache.deleteRecordsByIds(['sync-1', 'sync-2', 'local-1']);
  assert.equal(removedCount, 3);
  assert.deepEqual(
    cache.getSnapshot().records.map((r) => r.id).sort(),
    ['local-2', 'sync-3'],
  );
  assert.equal(cache.data.pendingQueue.length, 2);
  assert.equal(cache.data.pendingQueue[0].type, 'batchAppend');
  assert.equal(cache.data.pendingQueue[0].payload.records.length, 1);
  assert.equal(cache.data.pendingQueue[1].type, 'batchDelete');
  assert.deepEqual(cache.data.pendingQueue[1].payload.ids.sort(), ['sync-1', 'sync-2']);
  assert.equal(cache.getPendingActionCount(), 3); // 1 append + 2 delete

  // Verify SheetsService merges contiguous ranges and deletes bottom-to-top without touching header row 1
  const sheetRows = [
    SHEET_HEADERS.slice(),
    ['id-1', '2026-10-01'],
    ['id-2', '2026-10-02'],
    ['id-keep', '2026-10-03'],
    ['id-3', '2026-10-04'],
    ['id-4', '2026-10-05'],
  ];
  let capturedRequests = null;
  const mockSheets = {
    spreadsheets: {
      values: {
        get: async () => ({ data: { values: sheetRows.map((r) => [r[0]]) } }),
      },
      batchUpdate: async (params) => {
        capturedRequests = params.requestBody.requests;
        for (const req of capturedRequests) {
          const { startIndex, endIndex } = req.deleteDimension.range;
          sheetRows.splice(startIndex, endIndex - startIndex);
        }
        return { data: {} };
      },
    },
  };
  const service = new SheetsService({ authService: null, sheetsClientFactory: async () => mockSheets });
  const res = await service.batchDeleteRecords(
    { sheetId: 'sheet-bulk', sheetTabName: 'Ledger', numericSheetId: 0 },
    ['id-1', 'id-2', 'id-3', 'id-4'],
  );
  assert.equal(res.deletedCount, 4);
  assert.equal(res.rangeCount, 2); // merged [2..3] and [5..6]
  assert.equal(capturedRequests[0].deleteDimension.range.startIndex, 4); // deleted higher range first!
  assert.equal(capturedRequests[1].deleteDimension.range.startIndex, 1);
  assert.deepEqual(sheetRows.map((r) => r[0]), ['ID', 'id-keep']);

  fs.rmSync(dir, { recursive: true, force: true });
});

test('excelImporter (multi-tab): imports ALL monthly tabs from a grouped .xlsx workbook with per-tab breakdown', () => {
  const dir = makeTempDir();
  const xlsxPath = path.join(dir, 'multi-month-clinic.xlsx');
  const wb = XLSX.utils.book_new();

  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.aoa_to_sheet([
      ['2.1.26', 'Patient A', '', '', '', '', '', ''],
      [1, 'Med 1', 2, 300, '', 300, '', ''],
    ]),
    'Jan',
  );
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.aoa_to_sheet([
      ['3.2.26', 'Patient B', 'Ref 1', '', '', '', ''],
      [1, 'Med 2', 1, 200, 'Forw 50', 250, 'pending'],
    ]),
    'Feb',
  );
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.aoa_to_sheet([
      ['10.10.2026', 'Patient C', '', '', '', '', '', '', '', '', ''],
      [1, 'Med 3', 1, 500, '', 500, '50 pendi', '', '', '', ''],
    ]),
    'Oct',
  );
  // Blank trailing tab should be skipped gracefully
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([]), 'Empty');
  XLSX.writeFile(wb, xlsxPath);

  const preview = extractSheetTable(xlsxPath);
  assert.equal(preview.sheetNames.length, 4);
  assert.equal(preview.detectedFormat, 'grouped');
  assert.equal(preview.defaultAllSheets, true);

  const mapped = buildMappedRecords(xlsxPath, preview.activeSheet, preview.suggestedMapping, {
    importMode: 'grouped',
    amountIsLineTotal: true,
    allSheets: true,
  });

  assert.equal(mapped.records.length, 3);
  assert.equal(mapped.visitsCount, 3);
  assert.deepEqual(
    mapped.records.map((r) => r.date),
    ['2026-01-02', '2026-02-03', '2026-10-10'],
  );
  assert.equal(mapped.sheetBreakdown.length, 3);
  assert.deepEqual(
    mapped.sheetBreakdown.map((t) => ({ name: t.sheetName, count: t.recordCount, total: t.totalAmount })),
    [
      { name: 'Jan', count: 1, total: 300 },
      { name: 'Feb', count: 1, total: 200 },
      { name: 'Oct', count: 1, total: 500 },
    ],
  );
  assert.match(mapped.records[2].notes, /50 pending/);

  fs.rmSync(dir, { recursive: true, force: true });
});

test('SheetsService (monthly tabs): groups & deduplicates records into tabs like january2026 and july2026', async () => {
  assert.equal(getMonthTabName('2026-07-15'), 'july2026');
  assert.equal(getMonthTabName('2026-01-02'), 'january2026');
  assert.equal(getMonthTabName('2026-12-31'), 'december2026');
  assert.deepEqual(
    ['july2026', 'january2026', 'december2025', 'february2026'].sort(compareMonthTabNames),
    ['december2025', 'january2026', 'february2026', 'july2026'],
  );

  const tabs = new Map([['Sheet1', { sheetId: 0, title: 'Sheet1', values: [] }]]);
  let nextSheetId = 1;
  let capturedValueData = null;

  const mockSheets = {
    spreadsheets: {
      get: async () => ({
        data: {
          sheets: Array.from(tabs.values()).map((t) => ({
            properties: { sheetId: t.sheetId, title: t.title },
          })),
        },
      }),
      batchUpdate: async (params) => {
        const replies = [];
        for (const req of params.requestBody.requests || []) {
          if (req.addSheet) {
            const title = req.addSheet.properties.title;
            const sheetId = nextSheetId++;
            tabs.set(title, { sheetId, title, values: [] });
            replies.push({ addSheet: { properties: { sheetId, title } } });
          } else {
            replies.push({});
          }
        }
        return { data: { replies } };
      },
      values: {
        batchClear: async () => ({ data: {} }),
        batchUpdate: async (params) => {
          capturedValueData = params.requestBody.data;
          return { data: {} };
        },
      },
    },
  };

  const service = new SheetsService({ authService: null, sheetsClientFactory: async () => mockSheets });
  const result = await service.syncRecordsByMonth(
    { sheetId: 'sheet-monthly', sheetTabName: 'Sheet1', numericSheetId: 0 },
    [
      { id: 'u1', date: '2026-07-15', customer_name: 'A', item_name: 'Med 1', quantity: 2, unit_price: 150, total_price: 300, notes: '' },
      // Duplicate ID should be deduplicated automatically!
      { id: 'u1', date: '2026-07-15', customer_name: 'A', item_name: 'Med 1', quantity: 2, unit_price: 150, total_price: 300, notes: 'updated' },
      { id: 'u2', date: '2026-01-05', customer_name: 'B', item_name: 'Med 2', quantity: 1, unit_price: 200, total_price: 200, notes: '' },
      { id: 'u3', date: '2026-07-02', customer_name: 'C', item_name: 'Med 3', quantity: 1, unit_price: 500, total_price: 500, notes: '' },
    ],
    { writeFormula: true, sheetLayout: 'standard' },
  );

  assert.deepEqual(result.tabsSynced, ['january2026', 'july2026']);
  assert.equal(result.recordCount, 3);
  assert.equal(tabs.has('january2026'), true);
  assert.equal(tabs.has('july2026'), true);

  const julyPayload = capturedValueData.find((d) => d.range.startsWith("'july2026'"));
  assert.ok(julyPayload);
  assert.equal(julyPayload.values.length, 3); // header + 2 july rows
  assert.equal(julyPayload.values[1][0], 'u3'); // sorted ascending by date: July 2 before July 15
  assert.equal(julyPayload.values[1][6], '=E2*F2');
  assert.equal(julyPayload.values[2][0], 'u1');
  assert.equal(julyPayload.values[2][6], '=E3*F3');
  assert.equal(julyPayload.values[2][7], 'updated');
});

test('SheetsService (clinic layout): formats monthly tabs like the original Excel with live =SUM visit totals & round-trips hidden IDs', async () => {
  assert.equal(formatShortClinicDate('2026-01-02'), '2.1.26');
  assert.equal(formatShortClinicDate('2026-07-15'), '15.7.26');

  const records = [
    { id: 'c1', date: '2026-01-02', customer_name: 'Patient A', item_name: 'Med One', quantity: 2, unit_price: 150, total_price: 300, notes: '', updated_at: '2026-01-02T09:00:00Z' },
    { id: 'c2', date: '2026-01-02', customer_name: 'Patient A', item_name: 'Med Two', quantity: 1, unit_price: 150, total_price: 150, notes: 'pending', updated_at: '2026-01-02T09:01:00Z' },
    { id: 'c3', date: '2026-01-03', customer_name: 'Patient B', item_name: 'Med Three', quantity: 1, unit_price: 250, total_price: 250, notes: '', updated_at: '2026-01-03T10:00:00Z' },
  ];

  const built = buildClinicMonthRows(records, { writeFormula: true });
  assert.equal(built.visitsCount, 2);
  // Row 1: Visit header "2.1.26 | Patient A"
  assert.equal(built.values[0][0], '2.1.26');
  assert.equal(built.values[0][1], 'Patient A');
  // Row 2: item 1
  assert.equal(built.values[1][0], 1);
  assert.equal(built.values[1][1], 'Med One');
  assert.equal(built.values[1][2], 2);
  assert.equal(built.values[1][3], 300);
  assert.equal(built.values[1][8], 'c1'); // hidden ID column I
  // Row 3: item 2 with Visit Total =SUM(D2:D3) in Col F and note in Col G
  assert.equal(built.values[2][0], 2);
  assert.equal(built.values[2][5], '=SUM(D2:D3)');
  assert.equal(built.values[2][6], 'pending');
  // Row 4: blank separator
  assert.equal(built.values[3][1], '');
  // Row 5: Visit header "3.1.26 | Patient B"
  assert.equal(built.values[4][0], '3.1.26');
  assert.equal(built.values[4][1], 'Patient B');
  // Last row: MONTH TOTAL
  const lastRow = built.values[built.values.length - 1];
  assert.equal(lastRow[1], 'MONTH TOTAL');
  assert.match(lastRow[3], /^=SUM\(D1:D\d+\)$/);

  // Verify lossless round-trip read via fetchAllRecords()
  const mockSheets = {
    spreadsheets: {
      get: async () => ({
        data: { sheets: [{ properties: { sheetId: 1, title: 'january2026' } }] },
      }),
      values: {
        batchGet: async () => ({
          data: { valueRanges: [{ range: "'january2026'!A1:I", values: built.values }] },
        }),
      },
    },
  };
  const service = new SheetsService({ authService: null, sheetsClientFactory: async () => mockSheets });
  const readBack = await service.fetchAllRecords({ sheetId: 's1', sheetTabName: 'Sheet1', numericSheetId: 0 });
  assert.equal(readBack.length, 3);
  assert.equal(readBack[0].id, 'c1');
  assert.equal(readBack[0].date, '2026-01-02');
  assert.equal(readBack[0].unit_price, 150);
  assert.equal(readBack[1].id, 'c2');
  assert.equal(readBack[1].notes, 'pending');
  assert.equal(readBack[2].id, 'c3');
  assert.equal(readBack[2].customer_name, 'Patient B');
  assert.equal(readBack[2].total_price, 250);
});

test('CacheStore & SheetsService: persists customer address, pending & extra amounts and syncs to Customers tab', async () => {
  const dir = makeTempDir();
  const cache = new CacheStore({ userDataDir: dir });

  cache.upsertCustomerProfile('Sharma Traders', {
    address: 'Model Town, Ludhiana',
    pendingAmount: 450,
    extraAmount: 0,
  });
  cache.upsertCustomerProfile('Patel Stores', {
    address: 'Sector 14',
    pendingAmount: 0,
    extraAmount: 200.5,
  });

  // Reload from disk to verify persistence
  const reloaded = new CacheStore({ userDataDir: dir });
  const snap = reloaded.getSnapshot();
  assert.equal(snap.customerProfiles['sharma traders'].address, 'Model Town, Ludhiana');
  assert.equal(snap.customerProfiles['sharma traders'].pendingAmount, 450);
  assert.equal(snap.customerProfiles['patel stores'].extraAmount, 200.5);
  assert.equal(snap.pendingQueue.some((op) => op.type === 'syncProfiles'), true);

  // Clearing all three fields removes the profile cleanly
  reloaded.upsertCustomerProfile('Patel Stores', {
    address: '',
    pendingAmount: 0,
    extraAmount: 0,
  });
  assert.equal(reloaded.getCustomerProfiles()['patel stores'], undefined);

  // Clinic layout visit header puts customer address tag in Column C
  const built = buildClinicMonthRows(
    [
      {
        id: 'p1',
        date: '2026-07-10',
        customer_name: 'Sharma Traders',
        item_name: 'Item X',
        quantity: 1,
        unit_price: 500,
        total_price: 500,
        notes: '',
        updated_at: '2026-07-10T10:00:00Z',
      },
    ],
    { writeFormula: true, customerProfiles: reloaded.getCustomerProfiles() },
  );
  assert.equal(built.values[0][1], 'Sharma Traders');
  assert.equal(built.values[0][2], 'Model Town, Ludhiana');
  assert.equal(built.values[0][4], 'Pending: 450');
  assert.equal(built.values[0][5], '');

  // Verify syncRecordsByMonth writes the dedicated Customers tab
  const createdTabs = [];
  const writtenData = [];
  const mockSheets = {
    spreadsheets: {
      get: async () => ({
        data: { sheets: [{ properties: { sheetId: 0, title: 'Sheet1' } }] },
      }),
      batchUpdate: async (params) => {
        const replies = [];
        for (const req of params.requestBody.requests || []) {
          if (req.addSheet) {
            const title = req.addSheet.properties.title;
            createdTabs.push(title);
            replies.push({ addSheet: { properties: { sheetId: createdTabs.length, title } } });
          } else {
            replies.push({});
          }
        }
        return { data: { replies } };
      },
      values: {
        batchClear: async () => ({ data: {} }),
        batchUpdate: async (params) => {
          writtenData.push(...(params.requestBody.data || []));
          return { data: {} };
        },
      },
    },
  };
  const service = new SheetsService({ authService: null, sheetsClientFactory: async () => mockSheets });
  const syncRes = await service.syncRecordsByMonth(
    { sheetId: 's-prof', sheetTabName: 'Sheet1', numericSheetId: 0 },
    [],
    { writeFormula: true, sheetLayout: 'clinic', customerProfiles: reloaded.getCustomerProfiles() },
  );
  assert.equal(syncRes.customerProfileCount, 1);
  assert.equal(createdTabs.includes('Customers'), true);
  const custRange = writtenData.find((d) => d.range.startsWith("'Customers'"));
  assert.ok(custRange);
  assert.deepEqual(custRange.values[1].slice(0, 5), [
    'Sharma Traders',
    'Model Town, Ludhiana',
    '',
    450,
    0,
  ]);
  assert.equal(custRange.values[2][0], 'TOTAL');
  assert.equal(custRange.values[2][3], '=SUM(D2:D2)');
  assert.equal(custRange.values[2][4], '=SUM(E2:E2)');

  fs.rmSync(dir, { recursive: true, force: true });
});

test('groupedLedgerParser: smartly extracts address, pending amount, extra amount, and alternative notes', () => {
  const {
    extractBalanceAmountsFromText,
    classifyHeaderMetaCell,
  } = require('../electron/services/groupedLedgerParser.cjs');

  assert.deepEqual(extractBalanceAmountsFromText('50 pendi'), { pendingAmount: 50, extraAmount: 0 });
  assert.deepEqual(extractBalanceAmountsFromText('pending ₹300'), { pendingAmount: 300, extraAmount: 0 });
  assert.deepEqual(extractBalanceAmountsFromText('100 extra'), { pendingAmount: 0, extraAmount: 100 });
  assert.deepEqual(extractBalanceAmountsFromText('adv 250'), { pendingAmount: 0, extraAmount: 250 });

  assert.equal(classifyHeaderMetaCell('Rajpura').kind, 'address');
  assert.equal(classifyHeaderMetaCell('9876543210').kind, 'note');
  assert.equal(classifyHeaderMetaCell('200 pending').kind, 'balance');

  const matrix = [
    ['15.10.2026', 'Customer Alpha', 'Rajpura', '9876543210', '', '', ''],
    [1, 'Med One', 2, 400, 'Forw 50', 400, '150 pendi'],
    ['', '', '', '', '', '', ''],
    ['16.10.2026', 'Customer Beta', 'Patiala', '', '', '', ''],
    [1, 'Med Two', 1, 200, '', 200, '100 extra'],
  ];
  const parsed = parseGroupedLedgerMatrix(matrix, { amountIsLineTotal: true });
  assert.equal(parsed.customerProfiles['customer alpha'].address, 'Rajpura');
  assert.equal(parsed.customerProfiles['customer alpha'].pendingAmount, 150);
  assert.equal(parsed.customerProfiles['customer alpha'].extraAmount, 0);
  assert.match(parsed.records[0].notes, /9876543210/);
  assert.match(parsed.records[0].notes, /Fwd 50/);
  assert.match(parsed.records[0].notes, /150 pending/);

  assert.equal(parsed.customerProfiles['customer beta'].address, 'Patiala');
  assert.equal(parsed.customerProfiles['customer beta'].extraAmount, 100);

  // Reference person vs location separation (explicit prefixes, person cues & multi-cell fallback)
  assert.deepEqual(classifyHeaderMetaCell('Ref: Dr. Verma'), {
    kind: 'reference',
    text: 'Dr. Verma',
    raw: 'Ref: Dr. Verma',
  });
  assert.deepEqual(classifyHeaderMetaCell('C/O Suresh'), {
    kind: 'reference',
    text: 'Suresh',
    raw: 'C/O Suresh',
  });
  assert.equal(classifyHeaderMetaCell('Mohali').kind, 'address');
  assert.equal(classifyHeaderMetaCell('Punchkula').kind, 'address');
  assert.equal(classifyHeaderMetaCell('Harpreet Singh').kind, 'reference');
  assert.equal(classifyHeaderMetaCell('Joney').kind, 'reference');
  assert.equal(classifyHeaderMetaCell('Jagjit').kind, 'reference');
  assert.equal(classifyHeaderMetaCell('Rajesh', { hasAddressAlready: true }).kind, 'reference');

  // Verify CacheStore automatically deduplicates identical Address & Reference Person values
  const dedupeDir = makeTempDir();
  const dedupeCache = new CacheStore({ userDataDir: dedupeDir });
  dedupeCache.upsertCustomerProfile('Customer X', { address: 'Jagjit', referencePerson: 'Jagjit' });
  dedupeCache.upsertCustomerProfile('Customer Y', { address: 'Punchkula', referencePerson: 'Punchkula' });
  assert.equal(dedupeCache.getCustomerProfiles()['customer x'].address, '');
  assert.equal(dedupeCache.getCustomerProfiles()['customer x'].referencePerson, 'Jagjit');
  assert.equal(dedupeCache.getCustomerProfiles()['customer y'].address, 'Punchkula');
  assert.equal(dedupeCache.getCustomerProfiles()['customer y'].referencePerson, '');
  fs.rmSync(dedupeDir, { recursive: true, force: true });

  const refMatrix = [
    ['18.10.2026', 'Customer Gamma', 'Mohali', 'Ref: Dr. Verma', '', '', ''],
    [1, 'Med Three', 1, 300, '', 300, ''],
    ['', '', '', '', '', '', ''],
    ['19.10.2026', 'Customer Delta', 'Patiala', 'Harpreet Singh', '', '', ''],
    [1, 'Med Four', 1, 250, '', 250, ''],
  ];
  const refParsed = parseGroupedLedgerMatrix(refMatrix, { amountIsLineTotal: true });
  assert.equal(refParsed.customerProfiles['customer gamma'].address, 'Mohali');
  assert.equal(refParsed.customerProfiles['customer gamma'].referencePerson, 'Dr. Verma');
  assert.equal(refParsed.customerProfiles['customer delta'].address, 'Patiala');
  assert.equal(refParsed.customerProfiles['customer delta'].referencePerson, 'Harpreet Singh');

  // Verify learnAndReclassifyTerm moves all matching profiles & persists hints for future imports
  const learnDir = makeTempDir();
  const learnCache = new CacheStore({ userDataDir: learnDir });
  learnCache.upsertCustomerProfile('Alpha', { address: 'Banga Town', referencePerson: '' });
  learnCache.upsertCustomerProfile('Beta', { address: 'Banga Town', referencePerson: '' });
  learnCache.upsertCustomerProfile('Gamma', { address: '', referencePerson: 'CustomTown' });

  const r1 = learnCache.learnAndReclassifyTerm('Banga Town', 'reference');
  assert.equal(r1.updatedCount, 2);
  assert.equal(learnCache.getCustomerProfiles()['alpha'].address, '');
  assert.equal(learnCache.getCustomerProfiles()['alpha'].referencePerson, 'Banga Town');
  assert.equal(learnCache.getCustomerProfiles()['beta'].referencePerson, 'Banga Town');

  const r2 = learnCache.learnAndReclassifyTerm('CustomTown', 'address');
  assert.equal(r2.updatedCount, 1);
  assert.equal(learnCache.getCustomerProfiles()['gamma'].address, 'CustomTown');
  assert.equal(learnCache.getCustomerProfiles()['gamma'].referencePerson, '');

  // Reload from disk and verify learned hints override defaults during import
  const reloadedLearn = new CacheStore({ userDataDir: learnDir });
  const hints = reloadedLearn.getHeaderHints();
  assert.equal(classifyHeaderMetaCell('CustomTown', { learnedHints: hints }).kind, 'address');
  assert.equal(classifyHeaderMetaCell('Banga Town', { learnedHints: hints }).kind, 'reference');
  fs.rmSync(learnDir, { recursive: true, force: true });
});

test('GoogleAuthService & SecureStore: resolves bundled OAuth defaults safely without exposing clientSecret', async () => {
  const { GoogleAuthService } = require('../electron/services/googleAuth.cjs');
  const dir = makeTempDir();
  const fakeSafeStorage = {
    isAsyncEncryptionAvailable: async () => true,
    encryptStringAsync: async (s) => Buffer.from(s, 'utf8'),
    decryptStringAsync: async (b) => ({ result: b.toString('utf8'), shouldReEncrypt: false }),
  };

  const prevId = process.env.FILEBASE_GOOGLE_CLIENT_ID;
  const prevSec = process.env.FILEBASE_GOOGLE_CLIENT_SECRET;
  process.env.FILEBASE_GOOGLE_CLIENT_ID = 'bundled-client.apps.googleusercontent.com';
  process.env.FILEBASE_GOOGLE_CLIENT_SECRET = 'GOCSPX-BUNDLED-SECRET';

  try {
    const store = new SecureStore({ userDataDir: dir, safeStorage: fakeSafeStorage, hasBundledOAuth: true });
    const pub = await store.getPublicState();
    assert.equal(pub.auth.hasBundledOAuth, true);
    assert.equal(pub.auth.hasOAuthConfig, true);
    assert.equal(JSON.stringify(pub).includes('BUNDLED-SECRET'), false);

    const authSvc = new GoogleAuthService({ secureStore: store, openExternal: () => {} });
    const resolved = await authSvc._resolveClientCredentials();
    assert.equal(resolved.clientId, 'bundled-client.apps.googleusercontent.com');
    assert.equal(resolved.clientSecret, 'GOCSPX-BUNDLED-SECRET');
  } finally {
    if (prevId === undefined) delete process.env.FILEBASE_GOOGLE_CLIENT_ID;
    else process.env.FILEBASE_GOOGLE_CLIENT_ID = prevId;
    if (prevSec === undefined) delete process.env.FILEBASE_GOOGLE_CLIENT_SECRET;
    else process.env.FILEBASE_GOOGLE_CLIENT_SECRET = prevSec;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('SyncEngine (3-way merge): preserves local +a and remote +b against base original', async () => {
  const dir = makeTempDir();
  const fakeSafeStorage = {
    isAsyncEncryptionAvailable: async () => true,
    encryptStringAsync: async (s) => Buffer.from(s, 'utf8'),
    decryptStringAsync: async (b) => ({ result: b.toString('utf8'), shouldReEncrypt: false }),
  };
  const store = new SecureStore({ userDataDir: dir, safeStorage: fakeSafeStorage });
  await store.saveCredentials({
    clientId: 'c',
    clientSecret: 's',
    tokens: { refresh_token: 'r' },
    userEmail: 'u@example.com',
  });
  store.saveSettings({ sheetId: 'sheet-3way', sheetTitle: 'Test', sheetTabName: 'Ledger' });

  const cache = new CacheStore({ userDataDir: dir });
  const original = {
    id: 'orig-1',
    date: '2026-10-01',
    customer_name: 'Alice',
    item_name: 'Item O',
    quantity: 1,
    unit_price: 100,
    total_price: 100,
    notes: '',
    updated_at: '2026-10-01T10:00:00.000Z',
  };
  let remoteRows = [{ ...original }];

  const fakeSheets = {
    fetchAllRecords: async () => remoteRows.map((r) => ({ ...r })),
    syncRecordsByMonth: async (_cfg, records) => {
      remoteRows = records.map((r) => ({ ...r }));
    },
  };

  const engine = new SyncEngine({
    secureStore: store,
    cacheStore: cache,
    sheetsService: fakeSheets,
    retryIntervalMs: 60000,
  });

  try {
    // Initial sync establishes base = original
    const s0 = await engine.syncNow();
    assert.equal(s0.status, 'synced');
    assert.equal(cache.getBaseRecords().length, 1);

    // Local adds +a
    const recA = cache.addRecord({
      id: 'local-a',
      date: '2026-10-02',
      customer_name: 'Bob',
      item_name: 'Item A',
      quantity: 1,
      unit_price: 50,
    });

    // Remote (Sheets) adds +b independently
    remoteRows.push({
      id: 'remote-b',
      date: '2026-10-03',
      customer_name: 'Cara',
      item_name: 'Item B',
      quantity: 2,
      unit_price: 75,
      total_price: 150,
      notes: 'added in sheets',
      updated_at: '2026-10-03T11:00:00.000Z',
    });

    // Sync merges to original + a + b
    const s1 = await engine.syncNow();
    assert.equal(s1.status, 'synced');
    assert.equal(s1.pendingCount, 0);

    const localIds = new Set(cache.getSnapshot().records.map((r) => r.id));
    const remoteIds = new Set(remoteRows.map((r) => r.id));
    assert.deepEqual(localIds, new Set(['orig-1', recA.id, 'remote-b']));
    assert.deepEqual(remoteIds, new Set(['orig-1', recA.id, 'remote-b']));
    assert.equal(cache.getBaseRecords().length, 3);
  } finally {
    engine.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('SyncEngine (interrupt recovery): dropped sync -> waiting -> remote +b & local +c -> resync = orig + a + b + c', async () => {
  const dir = makeTempDir();
  const fakeSafeStorage = {
    isAsyncEncryptionAvailable: async () => true,
    encryptStringAsync: async (s) => Buffer.from(s, 'utf8'),
    decryptStringAsync: async (b) => ({ result: b.toString('utf8'), shouldReEncrypt: false }),
  };
  const store = new SecureStore({ userDataDir: dir, safeStorage: fakeSafeStorage });
  await store.saveCredentials({
    clientId: 'c',
    clientSecret: 's',
    tokens: { refresh_token: 'r' },
    userEmail: 'u@example.com',
  });
  store.saveSettings({ sheetId: 'sheet-int', sheetTitle: 'Test', sheetTabName: 'Ledger' });

  const cache = new CacheStore({ userDataDir: dir });
  const original = {
    id: 'orig-1',
    date: '2026-10-01',
    customer_name: 'Alice',
    item_name: 'Item O',
    quantity: 1,
    unit_price: 100,
    total_price: 100,
    notes: '',
    updated_at: '2026-10-01T10:00:00.000Z',
  };
  let remoteRows = [{ ...original }];
  let dropNextPush = false;

  const fakeSheets = {
    fetchAllRecords: async () => remoteRows.map((r) => ({ ...r })),
    syncRecordsByMonth: async (_cfg, records) => {
      if (dropNextPush) {
        dropNextPush = false;
        // Simulate worst case: +a partially landed on Sheets right before socket dropped!
        remoteRows = records.map((r) => ({ ...r }));
        const err = new Error('read ECONNRESET');
        err.code = 'ECONNRESET';
        throw err;
      }
      remoteRows = records.map((r) => ({ ...r }));
    },
  };

  const engine = new SyncEngine({
    secureStore: store,
    cacheStore: cache,
    sheetsService: fakeSheets,
    retryIntervalMs: 60000,
    baseBackoffMs: 60000,
  });

  try {
    // Establish original
    await engine.syncNow();
    assert.equal(cache.getBaseRecords().length, 1);

    // Local adds +a
    const recA = cache.addRecord({
      id: 'local-a',
      date: '2026-10-02',
      customer_name: 'Bob',
      item_name: 'Item A',
      quantity: 1,
      unit_price: 50,
    });

    // Sync attempt drops mid-flight (ECONNRESET) even after +a reached Sheets!
    dropNextPush = true;
    const droppedStatus = await engine.syncNow();
    assert.equal(droppedStatus.status, 'waiting');
    assert.equal(droppedStatus.pendingCount, 1);
    assert.ok(droppedStatus.retryInSeconds > 0);
    // baseRecords MUST stay at original (length 1) until sync succeeds cleanly!
    assert.equal(cache.getBaseRecords().length, 1);

    // Meanwhile Sheets adds +b
    remoteRows.push({
      id: 'remote-b',
      date: '2026-10-03',
      customer_name: 'Cara',
      item_name: 'Item B',
      quantity: 1,
      unit_price: 80,
      total_price: 80,
      notes: '',
      updated_at: '2026-10-03T12:00:00.000Z',
    });

    // FileBase adds +c locally before resync
    const recC = cache.addRecord({
      id: 'local-c',
      date: '2026-10-04',
      customer_name: 'Dan',
      item_name: 'Item C',
      quantity: 1,
      unit_price: 120,
    });

    // Retry sync -> MUST merge cleanly to original + a + b + c with ZERO duplicates!
    const recovered = await engine.syncNow({ forceRetryErrors: true });
    assert.equal(recovered.status, 'synced');
    assert.equal(recovered.pendingCount, 0);

    const localIds = cache.getSnapshot().records.map((r) => r.id);
    const remoteIds = remoteRows.map((r) => r.id);
    assert.equal(localIds.length, 4);
    assert.equal(remoteIds.length, 4);
    assert.deepEqual(new Set(localIds), new Set(['orig-1', recA.id, 'remote-b', recC.id]));
    assert.deepEqual(new Set(remoteIds), new Set(['orig-1', recA.id, 'remote-b', recC.id]));
  } finally {
    engine.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('threeWayMergeRecords: handles remote edit, remote delete, and timestamp conflict', () => {
  const base = [
    { id: '1', date: '2026-10-01', customer_name: 'A', item_name: 'X', quantity: 1, unit_price: 10, total_price: 10, notes: '', updated_at: '2026-10-01T00:00:00Z' },
    { id: '2', date: '2026-10-01', customer_name: 'B', item_name: 'Y', quantity: 1, unit_price: 20, total_price: 20, notes: '', updated_at: '2026-10-01T00:00:00Z' },
    { id: '3', date: '2026-10-01', customer_name: 'C', item_name: 'Z', quantity: 1, unit_price: 30, total_price: 30, notes: '', updated_at: '2026-10-01T00:00:00Z' },
  ];
  const local = [
    base[0], // unchanged locally; edited remotely -> take remote
    base[1], // unchanged locally; deleted remotely -> drop
    { ...base[2], unit_price: 35, total_price: 35, updated_at: '2026-10-02T09:00:00Z' }, // conflict, older
  ];
  const remote = [
    { ...base[0], unit_price: 15, total_price: 15, updated_at: '2026-10-02T08:00:00Z' },
    // id '2' deleted remotely
    { ...base[2], unit_price: 40, total_price: 40, updated_at: '2026-10-02T10:00:00Z' }, // conflict, newer wins
  ];

  const { merged, stats } = threeWayMergeRecords(base, local, remote);
  assert.equal(merged.length, 2);
  assert.equal(merged.find((r) => r.id === '1').unit_price, 15);
  assert.equal(merged.find((r) => r.id === '2'), undefined);
  assert.equal(merged.find((r) => r.id === '3').unit_price, 40);
  assert.equal(stats.updatedFromRemote, 1);
  assert.equal(stats.deletedFromRemote, 1);
  assert.equal(stats.conflicts, 1);
});
