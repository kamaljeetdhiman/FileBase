import type { CustomerProfile, LedgerRecord } from '../types';
import {
  CUSTOMERS_TAB_NAME,
  CUSTOMER_SHEET_HEADERS,
  DEFAULT_SHEET_TITLE,
  DEFAULT_TAB_NAME,
  SHEET_HEADERS,
  compareMonthTabNames,
  formatShortClinicDate,
  getMonthTabName,
  isMonthlyTabName,
  parseSpreadsheetInput,
  quoteTab,
  roundMoney,
  roundQty,
  sanitizeSheetText,
  unsanitizeSheetText,
} from './webConstants';
import { parseFlexibleDateWeb } from './webImporter';

const SHEETS_API = 'https://sheets.googleapis.com/v4/spreadsheets';

export interface SheetApiError extends Error {
  status?: number;
  code?: string;
}

async function apiFetch<T = unknown>(
  url: string,
  accessToken: string,
  options: RequestInit = {},
): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 25_000);
  try {
    const res = await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      },
    });
    if (!res.ok) {
      let msg = `Google Sheets request failed (${res.status})`;
      try {
        const body = (await res.json()) as { error?: { message?: string } };
        if (body?.error?.message) msg = body.error.message;
      } catch {
        // Ignore invalid JSON body
      }
      const err: SheetApiError = new Error(msg);
      err.status = res.status;
      if (res.status === 401) err.code = 'NOT_AUTHENTICATED';
      throw err;
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timeout);
  }
}

interface SpreadsheetMetadata {
  spreadsheetId: string;
  properties?: { title?: string };
  sheets?: Array<{ properties?: { sheetId?: number; title?: string } }>;
}

function makeUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `fb-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function buildClinicMonthRows(
  monthRecords: LedgerRecord[],
  writeFormula: boolean,
  customerProfiles: Record<string, CustomerProfile>,
): { values: unknown[][]; headerRowIndices: number[]; totalRowIndex: number | null } {
  const sorted = monthRecords
    .slice()
    .sort(
      (a, b) =>
        String(a.date || '').localeCompare(String(b.date || '')) ||
        String(a.customer_name || '').localeCompare(String(b.customer_name || '')) ||
        String(a.updated_at || '').localeCompare(String(b.updated_at || '')),
    );

  const visits: Array<{ date: string; customer_name: string; items: LedgerRecord[] }> = [];
  const visitMap = new Map<string, { date: string; customer_name: string; items: LedgerRecord[] }>();

  for (const rec of sorted) {
    const cName = String(rec.customer_name || 'Walk-in Customer').trim();
    const key = `${rec.date || ''}||${cName.toLowerCase()}`;
    let visit = visitMap.get(key);
    if (!visit) {
      visit = { date: rec.date || '', customer_name: cName, items: [] };
      visitMap.set(key, visit);
      visits.push(visit);
    }
    visit.items.push(rec);
  }

  const values: unknown[][] = [];
  const headerRowIndices: number[] = [];
  let totalRowIndex: number | null = null;
  let monthQty = 0;
  let monthAmount = 0;

  visits.forEach((visit, vIdx) => {
    const profile = customerProfiles[visit.customer_name.toLowerCase()] || null;
    const addressTag = profile?.address ? sanitizeSheetText(profile.address) : '';
    const refTag = profile?.referencePerson
      ? sanitizeSheetText(`Ref: ${profile.referencePerson}`)
      : '';
    const pendingTag =
      profile && Number(profile.pendingAmount) > 0
        ? `Pending: ${roundMoney(profile.pendingAmount)}`
        : '';
    const extraTag =
      profile && Number(profile.extraAmount) > 0
        ? `Extra: ${roundMoney(profile.extraAmount)}`
        : '';

    headerRowIndices.push(values.length);
    values.push([
      formatShortClinicDate(visit.date),
      sanitizeSheetText(visit.customer_name),
      addressTag,
      refTag,
      pendingTag,
      extraTag,
      '',
      '',
      '',
    ]);

    const firstItemRow = values.length + 1;
    let visitAmount = 0;

    visit.items.forEach((rec, iIdx) => {
      const qty = roundQty(rec.quantity);
      const lineTotal = roundMoney(rec.total_price);
      visitAmount = roundMoney(visitAmount + lineTotal);
      monthQty += qty;
      monthAmount = roundMoney(monthAmount + lineTotal);

      const isLast = iIdx === visit.items.length - 1;
      const lastItemRow = firstItemRow + visit.items.length - 1;
      const visitTotalCell = isLast
        ? writeFormula
          ? `=SUM(D${firstItemRow}:D${lastItemRow})`
          : visitAmount
        : '';

      values.push([
        iIdx + 1,
        sanitizeSheetText(rec.item_name),
        qty,
        lineTotal,
        '',
        visitTotalCell,
        sanitizeSheetText(rec.notes || ''),
        String(rec.updated_at || new Date().toISOString()),
        String(rec.id || ''),
      ]);
    });

    if (vIdx < visits.length - 1) {
      values.push(['', '', '', '', '', '', '', '', '']);
    }
  });

  if (visits.length > 0) {
    values.push(['', '', '', '', '', '', '', '', '']);
    totalRowIndex = values.length;
    const lastDataRow = values.length - 1;
    values.push([
      '',
      'MONTH TOTAL',
      writeFormula ? `=SUM(C1:C${lastDataRow})` : roundQty(monthQty),
      writeFormula ? `=SUM(D1:D${lastDataRow})` : roundMoney(monthAmount),
      '',
      writeFormula ? `=SUM(F1:F${lastDataRow})` : roundMoney(monthAmount),
      `${visits.length} ${visits.length === 1 ? 'visit' : 'visits'}`,
      '',
      '',
    ]);
  }

  return { values, headerRowIndices, totalRowIndex };
}

function buildStandardMonthRows(
  monthRecords: LedgerRecord[],
  writeFormula: boolean,
): unknown[][] {
  const rows: unknown[][] = [SHEET_HEADERS];
  const sorted = monthRecords
    .slice()
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  sorted.forEach((rec, i) => {
    const rowNumber = i + 2;
    rows.push([
      String(rec.id),
      String(rec.date || ''),
      sanitizeSheetText(rec.customer_name),
      sanitizeSheetText(rec.item_name),
      roundQty(rec.quantity),
      roundMoney(rec.unit_price),
      writeFormula ? `=E${rowNumber}*F${rowNumber}` : roundMoney(rec.quantity * rec.unit_price),
      sanitizeSheetText(rec.notes || ''),
      String(rec.updated_at || new Date().toISOString()),
    ]);
  });
  return rows;
}

function parseSheetValuesToRecords(
  rows: unknown[][],
  fallbackProfiles: Record<string, CustomerProfile>,
): { records: LedgerRecord[]; profiles: Record<string, CustomerProfile> } {
  const records: LedgerRecord[] = [];
  const profiles: Record<string, CustomerProfile> = { ...fallbackProfiles };
  if (!Array.isArray(rows) || rows.length === 0) return { records, profiles };

  const firstRow = (rows[0] || []).map((c) => String(c ?? '').trim().toLowerCase());
  const isFlatTable = firstRow[0] === 'id' && firstRow[2] === 'customer name';

  if (isFlatTable) {
    for (let i = 1; i < rows.length; i += 1) {
      const r = rows[i] || [];
      if (!r.some((c) => String(c ?? '').trim() !== '')) continue;
      const id = String(r[0] ?? '').trim() || makeUuid();
      const date = parseFlexibleDateWeb(r[1], 'DMY') || new Date().toISOString().slice(0, 10);
      const customer_name = unsanitizeSheetText(r[2]).trim();
      const item_name = unsanitizeSheetText(r[3]).trim();
      if (!customer_name && !item_name) continue;
      const quantity = roundQty(Number(r[4]));
      const unit_price = roundMoney(Number(r[5]));
      const parsedTotal = Number(r[6]);
      const total_price = Number.isFinite(parsedTotal)
        ? roundMoney(parsedTotal)
        : roundMoney(quantity * unit_price);
      const notes = unsanitizeSheetText(r[7]).trim();
      const updated_at = String(r[8] ?? '').trim() || new Date().toISOString();
      records.push({
        id,
        date,
        customer_name,
        item_name,
        quantity,
        unit_price,
        total_price,
        notes,
        updated_at,
      });
    }
    return { records, profiles };
  }

  // Parse Clinic Register layout
  let currentDate = new Date().toISOString().slice(0, 10);
  let currentCustomer = '';

  for (const r of rows) {
    if (!Array.isArray(r) || !r.some((c) => String(c ?? '').trim() !== '')) continue;
    const colA = String(r[0] ?? '').trim();
    const colB = unsanitizeSheetText(r[1]).trim();
    if (colB.toUpperCase() === 'MONTH TOTAL') continue;

    // Visit header row: colA looks like a date (2.1.26 / 2026-01-02) and colB is customer name
    const maybeDate = parseFlexibleDateWeb(colA, 'DMY');
    if (maybeDate && colB && !/^\d+$/.test(colA)) {
      currentDate = maybeDate;
      currentCustomer = colB;
      const key = currentCustomer.toLowerCase();
      const existing = profiles[key];
      const addr = unsanitizeSheetText(r[2]).trim();
      const refRaw = unsanitizeSheetText(r[3]).trim().replace(/^ref\s*:\s*/i, '');
      const pendingRaw = String(r[4] ?? '').match(/(\d+(?:\.\d+)?)/);
      const extraRaw = String(r[5] ?? '').match(/(\d+(?:\.\d+)?)/);
      if (addr || refRaw || pendingRaw || extraRaw) {
        profiles[key] = {
          name: currentCustomer,
          address: addr || existing?.address || '',
          referencePerson: refRaw || existing?.referencePerson || '',
          pendingAmount: pendingRaw ? roundMoney(Number(pendingRaw[1])) : existing?.pendingAmount || 0,
          extraAmount: extraRaw ? roundMoney(Number(extraRaw[1])) : existing?.extraAmount || 0,
          updated_at: existing?.updated_at || new Date().toISOString(),
        };
      }
      continue;
    }

    // Item row: colA is serial number, colB is item name
    if (currentCustomer && colB) {
      const qty = roundQty(Number(r[2])) || 1;
      const lineTotal = roundMoney(Number(r[3]));
      const unit_price = qty > 0 ? roundMoney(lineTotal / qty) : lineTotal;
      const notes = unsanitizeSheetText(r[6]).trim();
      const updated_at = String(r[7] ?? '').trim() || new Date().toISOString();
      const id = String(r[8] ?? '').trim() || makeUuid();
      records.push({
        id,
        date: currentDate,
        customer_name: currentCustomer,
        item_name: colB,
        quantity: qty,
        unit_price,
        total_price: lineTotal,
        notes,
        updated_at,
      });
    }
  }

  return { records, profiles };
}

export async function fetchUserEmailWeb(accessToken: string): Promise<string | null> {
  try {
    const info = await apiFetch<{ email?: string }>(
      'https://www.googleapis.com/oauth2/v3/userinfo',
      accessToken,
    );
    return info.email || null;
  } catch {
    return null;
  }
}

/**
 * Finds an existing "Business Ledger" spreadsheet already created by FileBase
 * in the user's Google Drive so desktop, mobile, and web always share ONE sheet
 * instead of creating duplicates on every new device.
 */
export async function findExistingLedgerSheetWeb(
  accessToken: string,
  title = DEFAULT_SHEET_TITLE,
): Promise<{ spreadsheetId: string; sheetTitle: string; sheetTabName: string; numericSheetId: number } | null> {
  const safeTitle = String(title || DEFAULT_SHEET_TITLE).trim().replace(/'/g, "\\'");
  const queries = [
    `mimeType = 'application/vnd.google-apps.spreadsheet' and name = '${safeTitle}' and trashed = false`,
    `mimeType = 'application/vnd.google-apps.spreadsheet' and trashed = false`,
  ];

  for (const q of queries) {
    const url = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id,name,modifiedTime)&orderBy=modifiedTime%20desc&pageSize=10`;
    try {
      const list = await apiFetch<{ files?: Array<{ id: string; name: string }> }>(url, accessToken);
      const hit = list.files?.[0];
      if (hit?.id) {
        return await connectExistingSheetWeb(accessToken, hit.id);
      }
    } catch (err) {
      console.warn('[FileBase] Drive lookup failed:', err);
      return null;
    }
  }
  return null;
}

export async function createLedgerSheetWeb(
  accessToken: string,
  title = DEFAULT_SHEET_TITLE,
): Promise<{ spreadsheetId: string; sheetTitle: string; sheetTabName: string; numericSheetId: number }> {
  const safeTitle = String(title || DEFAULT_SHEET_TITLE).trim() || DEFAULT_SHEET_TITLE;
  const created = await apiFetch<SpreadsheetMetadata>(SHEETS_API, accessToken, {
    method: 'POST',
    body: JSON.stringify({
      properties: { title: safeTitle },
      sheets: [
        {
          properties: {
            sheetId: 0,
            title: DEFAULT_TAB_NAME,
            gridProperties: {
              rowCount: 1000,
              columnCount: 9,
              frozenRowCount: 1,
            },
          },
        },
      ],
    }),
  });

  const tab = created.sheets?.[0]?.properties;
  const sheetTabName = tab?.title || DEFAULT_TAB_NAME;
  const numericSheetId = typeof tab?.sheetId === 'number' ? tab.sheetId : 0;

  await apiFetch(
    `${SHEETS_API}/${encodeURIComponent(created.spreadsheetId)}/values/${encodeURIComponent(`${quoteTab(sheetTabName)}!A1:I1`)}?valueInputOption=RAW`,
    accessToken,
    {
      method: 'PUT',
      body: JSON.stringify({ values: [SHEET_HEADERS] }),
    },
  );

  return {
    spreadsheetId: created.spreadsheetId,
    sheetTitle: safeTitle,
    sheetTabName,
    numericSheetId,
  };
}

export async function connectExistingSheetWeb(
  accessToken: string,
  urlOrId: string,
): Promise<{ spreadsheetId: string; sheetTitle: string; sheetTabName: string; numericSheetId: number }> {
  const parsed = parseSpreadsheetInput(urlOrId);
  if (!parsed) {
    throw new Error('Paste a valid Google Sheet URL or spreadsheet ID.');
  }

  const meta = await apiFetch<SpreadsheetMetadata>(
    `${SHEETS_API}/${encodeURIComponent(parsed.spreadsheetId)}?fields=spreadsheetId,properties.title,sheets.properties(sheetId,title)`,
    accessToken,
  );
  const sheets = meta.sheets || [];
  let chosen = sheets[0]?.properties;
  if (parsed.gid !== null) {
    const byGid = sheets.find((s) => s.properties?.sheetId === parsed.gid)?.properties;
    if (byGid) chosen = byGid;
  }

  return {
    spreadsheetId: meta.spreadsheetId,
    sheetTitle: meta.properties?.title || DEFAULT_SHEET_TITLE,
    sheetTabName: chosen?.title || DEFAULT_TAB_NAME,
    numericSheetId: typeof chosen?.sheetId === 'number' ? chosen.sheetId : 0,
  };
}

export async function pullAllFromSheetWeb(
  accessToken: string,
  spreadsheetId: string,
  fallbackTabName = DEFAULT_TAB_NAME,
): Promise<{ records: LedgerRecord[]; customerProfiles: Record<string, CustomerProfile> }> {
  const meta = await apiFetch<SpreadsheetMetadata>(
    `${SHEETS_API}/${encodeURIComponent(spreadsheetId)}?fields=sheets.properties.title`,
    accessToken,
  );
  const tabTitles = (meta.sheets || [])
    .map((s) => s.properties?.title || '')
    .filter(Boolean);

  const monthTabs = tabTitles.filter(isMonthlyTabName).sort(compareMonthTabNames);
  const dataTabs =
    monthTabs.length > 0
      ? monthTabs
      : tabTitles.includes(fallbackTabName)
        ? [fallbackTabName]
        : tabTitles.filter((t) => t !== CUSTOMERS_TAB_NAME).slice(0, 1);

  const hasCustomersTab = tabTitles.includes(CUSTOMERS_TAB_NAME);
  const ranges = [
    ...dataTabs.map((t) => `${quoteTab(t)}!A1:I`),
    ...(hasCustomersTab ? [`${quoteTab(CUSTOMERS_TAB_NAME)}!A1:F`] : []),
  ];

  if (ranges.length === 0) return { records: [], customerProfiles: {} };

  const query = ranges.map((r) => `ranges=${encodeURIComponent(r)}`).join('&');
  const batch = await apiFetch<{ valueRanges?: Array<{ range?: string; values?: unknown[][] }> }>(
    `${SHEETS_API}/${encodeURIComponent(spreadsheetId)}/values:batchGet?${query}&valueRenderOption=UNFORMATTED_VALUE`,
    accessToken,
  );

  let customerProfiles: Record<string, CustomerProfile> = {};
  const recordMap = new Map<string, LedgerRecord>();

  const vRanges = batch.valueRanges || [];
  if (hasCustomersTab) {
    const custValues = vRanges[vRanges.length - 1]?.values || [];
    for (let i = 1; i < custValues.length; i += 1) {
      const r = custValues[i] || [];
      const name = unsanitizeSheetText(r[0]).trim();
      if (!name) continue;
      customerProfiles[name.toLowerCase()] = {
        name,
        address: unsanitizeSheetText(r[1]).trim(),
        referencePerson: unsanitizeSheetText(r[2]).trim(),
        pendingAmount: roundMoney(Number(r[3]) || 0),
        extraAmount: roundMoney(Number(r[4]) || 0),
        updated_at: String(r[5] ?? '').trim() || new Date().toISOString(),
      };
    }
  }

  for (let i = 0; i < dataTabs.length; i += 1) {
    const vals = vRanges[i]?.values || [];
    const parsed = parseSheetValuesToRecords(vals, customerProfiles);
    customerProfiles = parsed.profiles;
    for (const rec of parsed.records) {
      recordMap.set(rec.id, rec);
    }
  }

  return {
    records: Array.from(recordMap.values()),
    customerProfiles,
  };
}

export async function pushAllToSheetWeb(
  accessToken: string,
  spreadsheetId: string,
  records: LedgerRecord[],
  customerProfiles: Record<string, CustomerProfile>,
  options: { writeFormula: boolean; sheetLayout: 'clinic' | 'standard' },
): Promise<void> {
  const meta = await apiFetch<SpreadsheetMetadata>(
    `${SHEETS_API}/${encodeURIComponent(spreadsheetId)}?fields=sheets.properties(sheetId,title)`,
    accessToken,
  );
  const existingTitles = new Set(
    (meta.sheets || []).map((s) => s.properties?.title || '').filter(Boolean),
  );

  // Group records by monthly tab name
  const grouped = new Map<string, LedgerRecord[]>();
  for (const rec of records) {
    const tab = getMonthTabName(rec.date);
    const list = grouped.get(tab) || [];
    list.push(rec);
    grouped.set(tab, list);
  }

  const tabsNeeded = Array.from(grouped.keys()).sort(compareMonthTabNames);
  if (!tabsNeeded.includes(CUSTOMERS_TAB_NAME)) {
    tabsNeeded.push(CUSTOMERS_TAB_NAME);
  }

  // Create any missing tabs in one batchUpdate
  const addSheetRequests = tabsNeeded
    .filter((t) => !existingTitles.has(t))
    .map((title) => ({
      addSheet: {
        properties: {
          title,
          gridProperties: { rowCount: 1000, columnCount: 9 },
        },
      },
    }));

  if (addSheetRequests.length > 0) {
    await apiFetch(`${SHEETS_API}/${encodeURIComponent(spreadsheetId)}:batchUpdate`, accessToken, {
      method: 'POST',
      body: JSON.stringify({ requests: addSheetRequests }),
    });
  }

  // Re-fetch sheet IDs so we can apply exact emerald green visit-header formatting & hide H:I
  const updatedMeta = await apiFetch<SpreadsheetMetadata>(
    `${SHEETS_API}/${encodeURIComponent(spreadsheetId)}?fields=sheets.properties(sheetId,title)`,
    accessToken,
  );
  const sheetIdByTitle = new Map<string, number>();
  for (const s of updatedMeta.sheets || []) {
    if (s.properties?.title && typeof s.properties.sheetId === 'number') {
      sheetIdByTitle.set(s.properties.title, s.properties.sheetId);
    }
  }

  // Clear existing data in target tabs & rewrite cleanly
  const clearRanges = tabsNeeded.map((t) => `${quoteTab(t)}!A1:I`);
  await apiFetch(`${SHEETS_API}/${encodeURIComponent(spreadsheetId)}/values:batchClear`, accessToken, {
    method: 'POST',
    body: JSON.stringify({ ranges: clearRanges }),
  });

  const valueData: Array<{ range: string; values: unknown[][] }> = [];
  const formatRequests: unknown[] = [];

  for (const [tabName, tabRecords] of grouped.entries()) {
    if (options.sheetLayout === 'clinic') {
      const built = buildClinicMonthRows(tabRecords, options.writeFormula, customerProfiles);
      if (built.values.length > 0) {
        valueData.push({ range: `${quoteTab(tabName)}!A1`, values: built.values });
      }
      const numericSheetId = sheetIdByTitle.get(tabName);
      if (typeof numericSheetId === 'number') {
        // Hide metadata columns H & I (Updated At, UUID)
        formatRequests.push({
          updateDimensionProperties: {
            range: { sheetId: numericSheetId, dimension: 'COLUMNS', startIndex: 7, endIndex: 9 },
            properties: { hiddenByUser: true },
            fields: 'hiddenByUser',
          },
        });
        // Soft emerald tint + bold dark green text on every visit header row (A:G)
        for (const rIdx of built.headerRowIndices) {
          formatRequests.push({
            repeatCell: {
              range: {
                sheetId: numericSheetId,
                startRowIndex: rIdx,
                endRowIndex: rIdx + 1,
                startColumnIndex: 0,
                endColumnIndex: 7,
              },
              cell: {
                userEnteredFormat: {
                  backgroundColor: { red: 0.90, green: 0.95, blue: 0.93 },
                  textFormat: {
                    bold: true,
                    fontSize: 10,
                    foregroundColor: { red: 0.06, green: 0.25, blue: 0.18 },
                  },
                  horizontalAlignment: 'LEFT',
                },
              },
              fields: 'userEnteredFormat(backgroundColor,textFormat,horizontalAlignment)',
            },
          });
        }
        // Solid emerald pine MONTH TOTAL row
        if (typeof built.totalRowIndex === 'number') {
          formatRequests.push({
            repeatCell: {
              range: {
                sheetId: numericSheetId,
                startRowIndex: built.totalRowIndex,
                endRowIndex: built.totalRowIndex + 1,
                startColumnIndex: 0,
                endColumnIndex: 7,
              },
              cell: {
                userEnteredFormat: {
                  backgroundColor: { red: 0.059, green: 0.42, blue: 0.306 },
                  textFormat: {
                    bold: true,
                    fontSize: 10,
                    foregroundColor: { red: 1, green: 1, blue: 1 },
                  },
                },
              },
              fields: 'userEnteredFormat(backgroundColor,textFormat)',
            },
          });
        }
      }
    } else {
      const values = buildStandardMonthRows(tabRecords, options.writeFormula);
      if (values.length > 0) {
        valueData.push({ range: `${quoteTab(tabName)}!A1`, values });
      }
    }
  }

  const profileRows: unknown[][] = [CUSTOMER_SHEET_HEADERS];
  Object.values(customerProfiles)
    .sort((a, b) => a.name.localeCompare(b.name))
    .forEach((p) => {
      profileRows.push([
        sanitizeSheetText(p.name),
        sanitizeSheetText(p.address || ''),
        sanitizeSheetText(p.referencePerson || ''),
        roundMoney(p.pendingAmount || 0),
        roundMoney(p.extraAmount || 0),
        p.updated_at || new Date().toISOString(),
      ]);
    });
  valueData.push({
    range: `${quoteTab(CUSTOMERS_TAB_NAME)}!A1`,
    values: profileRows,
  });

  if (valueData.length > 0) {
    await apiFetch(
      `${SHEETS_API}/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({
          valueInputOption: 'USER_ENTERED',
          data: valueData,
        }),
      },
    );
  }

  if (formatRequests.length > 0) {
    // Apply cosmetic cell formatting asynchronously so Sync finishes immediately
    // once values are safely saved in Google Sheets (avoids long spinner on large sheets).
    void apiFetch(`${SHEETS_API}/${encodeURIComponent(spreadsheetId)}:batchUpdate`, accessToken, {
      method: 'POST',
      body: JSON.stringify({ requests: formatRequests }),
    }).catch(() => {});
  }
}
