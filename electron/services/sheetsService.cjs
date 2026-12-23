'use strict';

const crypto = require('node:crypto');
const { google } = require('googleapis');
const {
  SHEET_HEADERS,
  CUSTOMERS_TAB_NAME,
  CUSTOMER_SHEET_HEADERS,
  DEFAULT_SHEET_TITLE,
  DEFAULT_TAB_NAME,
  getMonthTabName,
  isMonthlyTabName,
  compareMonthTabNames,
  parseSpreadsheetInput,
  sanitizeSheetText,
  unsanitizeSheetText,
  roundMoney,
  roundQty,
} = require('./constants.cjs');
const { parseFlexibleDate } = require('./excelImporter.cjs');
const { parseBlockDate } = require('./groupedLedgerParser.cjs');

/**
 * Formats YYYY-MM-DD as short clinic-notebook date like "2.1.26" or "15.7.26".
 */
function formatShortClinicDate(isoDate) {
  const m = String(isoDate || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return String(isoDate || '');
  return `${Number(m[3])}.${Number(m[2])}.${m[1].slice(2)}`;
}

/**
 * Builds rows matching the user's clinic Excel register layout:
 *   2.1.26 | Reetu Rani
 *   1      | Gallblader   | 2 | 300 |   |     |
 *   2      | Cholestrinum | 1 | 150 |   | 450 | pending
 *   (blank row)
 * Hidden columns H (Updated At) & I (UUID) preserve lossless round-trip sync.
 */
function buildClinicMonthRows(monthRecords, { writeFormula = true, customerProfiles = {} } = {}) {
  const sorted = (monthRecords || [])
    .slice()
    .sort(
      (a, b) =>
        String(a.date || '').localeCompare(String(b.date || '')) ||
        String(a.customer_name || '').localeCompare(String(b.customer_name || '')) ||
        String(a.updated_at || '').localeCompare(String(b.updated_at || '')),
    );

  // Group into chronological (date, customer_name) visits
  const visits = [];
  const visitMap = new Map();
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

  const values = [];
  const headerRowIndices = []; // 0-based row indices for visit headers
  let totalRowIndex = null;
  let monthQty = 0;
  let monthAmount = 0;

  visits.forEach((visit, vIdx) => {
    // Visit Header Row:
    // Col A = short date "2.1.26" | Col B = Customer Name | Col C = optional Address/Location
    // Col D = optional Ref person | Col E = Pending (> 0) | Col F = Extra (> 0)
    const profile = customerProfiles?.[visit.customer_name.toLowerCase()] || null;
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

    const firstItemSheetRow = values.length + 1; // 1-based Google Sheets row
    let visitAmount = 0;

    visit.items.forEach((rec, iIdx) => {
      const qty = roundQty(rec.quantity);
      const lineTotal = roundMoney(rec.total_price);
      visitAmount = roundMoney(visitAmount + lineTotal);
      monthQty += qty;
      monthAmount = roundMoney(monthAmount + lineTotal);

      const isLast = iIdx === visit.items.length - 1;
      const lastItemSheetRow = firstItemSheetRow + visit.items.length - 1;
      const visitTotalCell = isLast
        ? writeFormula
          ? `=SUM(D${firstItemSheetRow}:D${lastItemSheetRow})`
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

    // Blank separator row between visits (like the original Excel sheet)
    if (vIdx < visits.length - 1) {
      values.push(['', '', '', '', '', '', '', '', '']);
    }
  });

  if (visits.length > 0) {
    // Blank line before month total summary
    values.push(['', '', '', '', '', '', '', '', '']);
    totalRowIndex = values.length;
    const lastDataSheetRow = values.length - 1;
    values.push([
      '',
      'MONTH TOTAL',
      writeFormula ? `=SUM(C1:C${lastDataSheetRow})` : roundQty(monthQty),
      writeFormula ? `=SUM(D1:D${lastDataSheetRow})` : roundMoney(monthAmount),
      '',
      writeFormula ? `=SUM(F1:F${lastDataSheetRow})` : roundMoney(monthAmount),
      `${visits.length} ${visits.length === 1 ? 'visit' : 'visits'}`,
      '',
      '',
    ]);
  }

  return { values, headerRowIndices, totalRowIndex, visitsCount: visits.length };
}

/**
 * Quotes a Google Sheets tab name safely for A1 notation.
 */
function quoteTab(tabName) {
  const safe = String(tabName || DEFAULT_TAB_NAME).replace(/'/g, "''");
  return `'${safe}'`;
}

/**
 * Parses Google Sheets `updates.updatedRange` (e.g. `'Ledger'!A2:I11` or `Sheet1!A4:I4`)
 * and returns the 1-based startRow and endRow.
 */
function parseUpdatedRowRange(updatedRange) {
  if (!updatedRange || typeof updatedRange !== 'string') return null;
  const match = updatedRange.match(/![A-Z]+(\d+)(?::[A-Z]+(\d+))?$/);
  if (!match) return null;
  const startRow = Number(match[1]);
  const endRow = match[2] ? Number(match[2]) : startRow;
  if (!Number.isInteger(startRow) || !Number.isInteger(endRow) || startRow < 1) {
    return null;
  }
  return { startRow, endRow };
}

function recordToRow(record, { writeFormula = false, rowNumber = null } = {}) {
  const totalCell =
    writeFormula && Number.isInteger(rowNumber) && rowNumber >= 2
      ? `=E${rowNumber}*F${rowNumber}`
      : roundMoney(record.quantity * record.unit_price);

  return [
    String(record.id),
    String(record.date || ''),
    sanitizeSheetText(record.customer_name),
    sanitizeSheetText(record.item_name),
    roundQty(record.quantity),
    roundMoney(record.unit_price),
    totalCell,
    sanitizeSheetText(record.notes),
    String(record.updated_at || new Date().toISOString()),
  ];
}

function rowToRecord(row) {
  if (!Array.isArray(row)) return null;
  const hasContent = row.some((cell) => String(cell == null ? '' : cell).trim() !== '');
  if (!hasContent) return null;

  const rawId = String(row[0] ?? '').trim();
  const rawDate = row[1];
  const customer_name = unsanitizeSheetText(row[2]).trim();
  const item_name = unsanitizeSheetText(row[3]).trim();
  if (!rawId && !customer_name && !item_name) return null;

  const quantity = roundQty(Number(row[4]));
  const unit_price = roundMoney(Number(row[5]));
  const parsedTotal = Number(row[6]);
  const total_price = Number.isFinite(parsedTotal)
    ? roundMoney(parsedTotal)
    : roundMoney(quantity * unit_price);
  const notes = unsanitizeSheetText(row[7]).trim();
  const updated_at = String(row[8] ?? '').trim() || new Date().toISOString();
  const parsedDate = parseFlexibleDate(rawDate, 'DMY') || parseFlexibleDate(null, 'DMY');

  return {
    id: rawId || crypto.randomUUID(),
    date: parsedDate,
    customer_name,
    item_name,
    quantity: Number.isFinite(quantity) ? quantity : 0,
    unit_price: Number.isFinite(unit_price) ? unit_price : 0,
    total_price,
    notes,
    updated_at,
  };
}

/**
 * Direct Google Sheets API v4 service — zero SQL databases.
 * All operations identify rows strictly by UUID in Column A so manual sorting
 * or edits in Google Sheets never break updates or deletes.
 */
class SheetsService {
  constructor({ authService, sheetsClientFactory = null }) {
    this.authService = authService;
    this.sheetsClientFactory = sheetsClientFactory;
  }

  async _getClient() {
    if (this.sheetsClientFactory) {
      return this.sheetsClientFactory();
    }
    const auth = await this.authService.getAuthorizedClient();
    return google.sheets({ version: 'v4', auth });
  }

  /**
   * Finds an existing "Business Ledger" spreadsheet already created by FileBase
   * in the user's Google Drive so desktop, mobile, and web always share ONE sheet.
   */
  async findExistingLedgerSheet(title = DEFAULT_SHEET_TITLE) {
    try {
      const auth = await this.authService.getAuthorizedClient();
      const drive = google.drive({ version: 'v3', auth });
      const safeTitle = String(title || DEFAULT_SHEET_TITLE).trim().replace(/'/g, "\\'");
      const q = `mimeType = 'application/vnd.google-apps.spreadsheet' and name = '${safeTitle}' and trashed = false`;
      const res = await drive.files.list({
        q,
        fields: 'files(id, name, modifiedTime)',
        orderBy: 'modifiedTime desc',
        pageSize: 10,
      });
      const hit = res.data?.files?.[0];
      if (!hit?.id) return null;
      return await this.connectExistingSheet(hit.id);
    } catch {
      return null;
    }
  }

  /**
   * Creates a brand-new formatted "Business Ledger" Google Sheet with Columns A–I.
   */
  async createLedgerSheet(title = DEFAULT_SHEET_TITLE) {
    const sheets = await this._getClient();
    const safeTitle = String(title || DEFAULT_SHEET_TITLE).trim() || DEFAULT_SHEET_TITLE;

    const createRes = await sheets.spreadsheets.create({
      requestBody: {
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
      },
    });

    const spreadsheetId = createRes.data.spreadsheetId;
    const sheetTab = createRes.data.sheets?.[0]?.properties;
    const tabName = sheetTab?.title || DEFAULT_TAB_NAME;
    const numericSheetId = typeof sheetTab?.sheetId === 'number' ? sheetTab.sheetId : 0;

    // Write header row A1:I1
    await sheets.spreadsheets.values.update({
      spreadsheetId,
      range: `${quoteTab(tabName)}!A1:I1`,
      valueInputOption: 'RAW',
      requestBody: { values: [SHEET_HEADERS] },
    });

    // Apply crisp ledger formatting: emerald header, column widths, number/date formats, basic filter
    const columnWidths = [165, 115, 200, 220, 95, 120, 130, 220, 185];
    const formatRequests = [
      // Header bar styling (#0F6B4E emerald-pine background, white bold text)
      {
        repeatCell: {
          range: {
            sheetId: numericSheetId,
            startRowIndex: 0,
            endRowIndex: 1,
            startColumnIndex: 0,
            endColumnIndex: 9,
          },
          cell: {
            userEnteredFormat: {
              backgroundColor: { red: 0.059, green: 0.42, blue: 0.306 },
              textFormat: {
                foregroundColor: { red: 1, green: 1, blue: 1 },
                bold: true,
                fontSize: 10,
              },
              horizontalAlignment: 'LEFT',
              verticalAlignment: 'MIDDLE',
              padding: { top: 6, bottom: 6, left: 8, right: 8 },
            },
          },
          fields: 'userEnteredFormat(backgroundColor,textFormat,horizontalAlignment,verticalAlignment,padding)',
        },
      },
      // Header row height
      {
        updateDimensionProperties: {
          range: {
            sheetId: numericSheetId,
            dimension: 'ROWS',
            startIndex: 0,
            endIndex: 1,
          },
          properties: { pixelSize: 36 },
          fields: 'pixelSize',
        },
      },
      // Right-align numeric headers (E, F, G)
      {
        repeatCell: {
          range: {
            sheetId: numericSheetId,
            startRowIndex: 0,
            endRowIndex: 1000,
            startColumnIndex: 4,
            endColumnIndex: 7,
          },
          cell: {
            userEnteredFormat: { horizontalAlignment: 'RIGHT' },
          },
          fields: 'userEnteredFormat.horizontalAlignment',
        },
      },
      // Date format on Column B
      {
        repeatCell: {
          range: {
            sheetId: numericSheetId,
            startRowIndex: 1,
            endRowIndex: 1000,
            startColumnIndex: 1,
            endColumnIndex: 2,
          },
          cell: {
            userEnteredFormat: {
              numberFormat: { type: 'DATE', pattern: 'yyyy-mm-dd' },
            },
          },
          fields: 'userEnteredFormat.numberFormat',
        },
      },
      // Quantity format on Column E
      {
        repeatCell: {
          range: {
            sheetId: numericSheetId,
            startRowIndex: 1,
            endRowIndex: 1000,
            startColumnIndex: 4,
            endColumnIndex: 5,
          },
          cell: {
            userEnteredFormat: {
              numberFormat: { type: 'NUMBER', pattern: '#,##0.##' },
            },
          },
          fields: 'userEnteredFormat.numberFormat',
        },
      },
      // Currency-friendly number format on Columns F & G
      {
        repeatCell: {
          range: {
            sheetId: numericSheetId,
            startRowIndex: 1,
            endRowIndex: 1000,
            startColumnIndex: 5,
            endColumnIndex: 7,
          },
          cell: {
            userEnteredFormat: {
              numberFormat: { type: 'NUMBER', pattern: '#,##0.00' },
            },
          },
          fields: 'userEnteredFormat.numberFormat',
        },
      },
      // Basic filter across A:I
      {
        setBasicFilter: {
          filter: {
            range: {
              sheetId: numericSheetId,
              startRowIndex: 0,
              startColumnIndex: 0,
              endColumnIndex: 9,
            },
          },
        },
      },
      // Explicit column widths
      ...columnWidths.map((pixelSize, index) => ({
        updateDimensionProperties: {
          range: {
            sheetId: numericSheetId,
            dimension: 'COLUMNS',
            startIndex: index,
            endIndex: index + 1,
          },
          properties: { pixelSize },
          fields: 'pixelSize',
        },
      })),
    ];

    try {
      await sheets.spreadsheets.batchUpdate({
        spreadsheetId,
        requestBody: { requests: formatRequests },
      });
    } catch {
      // Sheet creation + header already succeeded; non-fatal if styling fails
    }

    return {
      sheetId: spreadsheetId,
      sheetTitle: safeTitle,
      sheetTabName: tabName,
      numericSheetId,
    };
  }

  /**
   * Connects to an existing Google Sheet by URL or ID, verifies access,
   * picks the right tab, and ensures Row 1 headers exist if the sheet is blank.
   */
  async connectExistingSheet(urlOrId) {
    const parsed = parseSpreadsheetInput(urlOrId);
    if (!parsed) {
      throw new Error('Please enter a valid Google Sheet URL or Spreadsheet ID.');
    }
    const sheets = await this._getClient();
    const meta = await sheets.spreadsheets.get({
      spreadsheetId: parsed.spreadsheetId,
      fields: 'properties.title,sheets.properties(sheetId,title,index)',
    });

    const sheetList = meta.data.sheets || [];
    if (sheetList.length === 0) {
      throw new Error('This Google Sheet has no tabs.');
    }

    let chosen = sheetList.find(
      (s) => s.properties?.title?.toLowerCase() === DEFAULT_TAB_NAME.toLowerCase(),
    );
    if (!chosen && parsed.gid !== null) {
      chosen = sheetList.find((s) => s.properties?.sheetId === parsed.gid);
    }
    if (!chosen) {
      chosen = sheetList[0];
    }

    const tabName = chosen.properties.title;
    const numericSheetId = chosen.properties.sheetId;
    const sheetTitle = meta.data.properties?.title || 'Google Sheet';

    // Check row 1; if empty, initialize standard headers automatically
    const headerRes = await sheets.spreadsheets.values.get({
      spreadsheetId: parsed.spreadsheetId,
      range: `${quoteTab(tabName)}!A1:I1`,
    });
    const firstRow = headerRes.data.values?.[0] || [];
    const hasHeaders = firstRow.some((cell) => String(cell ?? '').trim() !== '');
    if (!hasHeaders) {
      await sheets.spreadsheets.values.update({
        spreadsheetId: parsed.spreadsheetId,
        range: `${quoteTab(tabName)}!A1:I1`,
        valueInputOption: 'RAW',
        requestBody: { values: [SHEET_HEADERS] },
      });
    }

    return {
      sheetId: parsed.spreadsheetId,
      sheetTitle,
      sheetTabName: tabName,
      numericSheetId,
    };
  }

  async fetchAllRecords(sheetConfig) {
    const sheets = await this._getClient();
    // Read all monthly tabs (e.g. january2026, february2026, ..., july2026) when present
    let monthlyTabs = [];
    try {
      const meta = await sheets.spreadsheets.get({
        spreadsheetId: sheetConfig.sheetId,
        fields: 'sheets.properties(sheetId,title)',
      });
      monthlyTabs = (meta.data.sheets || [])
        .map((s) => s.properties?.title)
        .filter((t) => t && isMonthlyTabName(t))
        .sort(compareMonthTabNames);
    } catch {
      monthlyTabs = [];
    }

    if (monthlyTabs.length > 0) {
      const ranges = monthlyTabs.map((t) => `${quoteTab(t)}!A1:I`);
      const batchRes = await sheets.spreadsheets.values.batchGet({
        spreadsheetId: sheetConfig.sheetId,
        ranges,
        valueRenderOption: 'UNFORMATTED_VALUE',
        dateTimeRenderOption: 'FORMATTED_STRING',
      });
      const records = [];
      for (const valueRange of batchRes.data.valueRanges || []) {
        const rows = valueRange.values || [];
        if (rows.length === 0) continue;

        // Detect whether this tab uses standard A1:I1 headers or clinic grouped layout
        const firstCell = String(rows[0]?.[0] ?? '').trim().toLowerCase();
        if (firstCell === 'id') {
          for (let i = 1; i < rows.length; i += 1) {
            const record = rowToRecord(rows[i]);
            if (record) records.push(record);
          }
        } else {
          // Clinic grouped layout parser (reads hidden Col H updated_at & Col I id!)
          let curDate = null;
          let curCustomer = 'Walk-in Customer';
          for (const row of rows) {
            if (!Array.isArray(row) || row.every((c) => String(c ?? '').trim() === '')) continue;
            const c0 = row[0];
            const c1 = unsanitizeSheetText(row[1]).trim();
            if (c1.toUpperCase() === 'MONTH TOTAL') continue;

            const d = parseBlockDate(c0);
            if (d && c1) {
              curDate = d;
              curCustomer = c1;
              continue;
            }
            const qty = roundQty(Number(row[2]));
            const lineTotal = roundMoney(Number(row[3]));
            const unitPrice = qty > 0 ? roundMoney(lineTotal / qty) : lineTotal;
            const notes = unsanitizeSheetText(row[6]).trim();
            const updatedAt = String(row[7] ?? '').trim() || new Date().toISOString();
            const rawId = String(row[8] ?? '').trim();
            if (!c1 && !rawId) continue;

            records.push({
              id: rawId || crypto.randomUUID(),
              date: curDate || parseFlexibleDate(null, 'DMY'),
              customer_name: curCustomer,
              item_name: c1,
              quantity: Number.isFinite(qty) && qty > 0 ? qty : 1,
              unit_price: Number.isFinite(unitPrice) ? unitPrice : 0,
              total_price: Number.isFinite(lineTotal) ? lineTotal : 0,
              notes,
              updated_at: updatedAt,
            });
          }
        }
      }
      return records;
    }

    // Fallback for single-tab sheets before first monthly sync
    const res = await sheets.spreadsheets.values.get({
      spreadsheetId: sheetConfig.sheetId,
      range: `${quoteTab(sheetConfig.sheetTabName)}!A2:I`,
      valueRenderOption: 'UNFORMATTED_VALUE',
      dateTimeRenderOption: 'FORMATTED_STRING',
    });

    const rows = res.data.values || [];
    const records = [];
    for (const row of rows) {
      const record = rowToRecord(row);
      if (record) records.push(record);
    }
    return records;
  }

  /**
   * Builds Google Sheets formatting requests for a newly created monthly tab.
   */
  _buildTabFormatRequests(numericSheetId, rowCount = 1000) {
    const columnWidths = [165, 115, 200, 220, 95, 120, 130, 220, 185];
    return [
      {
        repeatCell: {
          range: {
            sheetId: numericSheetId,
            startRowIndex: 0,
            endRowIndex: 1,
            startColumnIndex: 0,
            endColumnIndex: 9,
          },
          cell: {
            userEnteredFormat: {
              backgroundColor: { red: 0.059, green: 0.42, blue: 0.306 },
              textFormat: {
                foregroundColor: { red: 1, green: 1, blue: 1 },
                bold: true,
                fontSize: 10,
              },
              horizontalAlignment: 'LEFT',
              verticalAlignment: 'MIDDLE',
              padding: { top: 6, bottom: 6, left: 8, right: 8 },
            },
          },
          fields:
            'userEnteredFormat(backgroundColor,textFormat,horizontalAlignment,verticalAlignment,padding)',
        },
      },
      {
        updateDimensionProperties: {
          range: {
            sheetId: numericSheetId,
            dimension: 'ROWS',
            startIndex: 0,
            endIndex: 1,
          },
          properties: { pixelSize: 34 },
          fields: 'pixelSize',
        },
      },
      {
        repeatCell: {
          range: {
            sheetId: numericSheetId,
            startRowIndex: 0,
            endRowIndex: rowCount,
            startColumnIndex: 4,
            endColumnIndex: 7,
          },
          cell: { userEnteredFormat: { horizontalAlignment: 'RIGHT' } },
          fields: 'userEnteredFormat.horizontalAlignment',
        },
      },
      {
        repeatCell: {
          range: {
            sheetId: numericSheetId,
            startRowIndex: 1,
            endRowIndex: rowCount,
            startColumnIndex: 1,
            endColumnIndex: 2,
          },
          cell: {
            userEnteredFormat: {
              numberFormat: { type: 'DATE', pattern: 'yyyy-mm-dd' },
            },
          },
          fields: 'userEnteredFormat.numberFormat',
        },
      },
      {
        repeatCell: {
          range: {
            sheetId: numericSheetId,
            startRowIndex: 1,
            endRowIndex: rowCount,
            startColumnIndex: 4,
            endColumnIndex: 5,
          },
          cell: {
            userEnteredFormat: {
              numberFormat: { type: 'NUMBER', pattern: '#,##0.##' },
            },
          },
          fields: 'userEnteredFormat.numberFormat',
        },
      },
      {
        repeatCell: {
          range: {
            sheetId: numericSheetId,
            startRowIndex: 1,
            endRowIndex: rowCount,
            startColumnIndex: 5,
            endColumnIndex: 7,
          },
          cell: {
            userEnteredFormat: {
              numberFormat: { type: 'NUMBER', pattern: '#,##0.00' },
            },
          },
          fields: 'userEnteredFormat.numberFormat',
        },
      },
      ...columnWidths.map((pixelSize, index) => ({
        updateDimensionProperties: {
          range: {
            sheetId: numericSheetId,
            dimension: 'COLUMNS',
            startIndex: index,
            endIndex: index + 1,
          },
          properties: { pixelSize },
          fields: 'pixelSize',
        },
      })),
    ];
  }

  /**
   * Builds Google Sheets formatting requests for a clinic-style monthly tab
   * matching the user's original doctor/patient register layout.
   */
  _buildClinicTabFormatRequests(numericSheetId, { headerRowIndices = [], totalRowIndex = null, rowCount = 1000 }) {
    // Col A=Date/S.No, B=Customer/Item, C=Qty, D=Amount, E=Spacer, F=Visit Total, G=Notes, H=UpdatedAt(hidden), I=ID(hidden)
    const columnWidths = [88, 260, 72, 102, 24, 112, 200, 140, 140];
    const reqs = [
      // Unfreeze row 1 (clinic layout has no global column header row)
      {
        updateSheetProperties: {
          properties: {
            sheetId: numericSheetId,
            gridProperties: { frozenRowCount: 0 },
          },
          fields: 'gridProperties.frozenRowCount',
        },
      },
      // Clear previous row background fills / bolding cleanly
      {
        repeatCell: {
          range: {
            sheetId: numericSheetId,
            startRowIndex: 0,
            endRowIndex: Math.max(rowCount, 1),
            startColumnIndex: 0,
            endColumnIndex: 7,
          },
          cell: {
            userEnteredFormat: {
              backgroundColor: { red: 1, green: 1, blue: 1 },
              textFormat: { bold: false, foregroundColor: { red: 0.08, green: 0.11, blue: 0.1 } },
              verticalAlignment: 'MIDDLE',
            },
          },
          fields: 'userEnteredFormat(backgroundColor,textFormat(bold,foregroundColor),verticalAlignment)',
        },
      },
      // Right-align Qty (C), Amount (D), Visit Total (F)
      {
        repeatCell: {
          range: {
            sheetId: numericSheetId,
            startRowIndex: 0,
            endRowIndex: rowCount,
            startColumnIndex: 2,
            endColumnIndex: 4,
          },
          cell: { userEnteredFormat: { horizontalAlignment: 'RIGHT' } },
          fields: 'userEnteredFormat.horizontalAlignment',
        },
      },
      {
        repeatCell: {
          range: {
            sheetId: numericSheetId,
            startRowIndex: 0,
            endRowIndex: rowCount,
            startColumnIndex: 5,
            endColumnIndex: 6,
          },
          cell: {
            userEnteredFormat: {
              horizontalAlignment: 'RIGHT',
              textFormat: { bold: true },
              numberFormat: { type: 'NUMBER', pattern: '#,##0.00' },
            },
          },
          fields: 'userEnteredFormat(horizontalAlignment,textFormat.bold,numberFormat)',
        },
      },
      {
        repeatCell: {
          range: {
            sheetId: numericSheetId,
            startRowIndex: 0,
            endRowIndex: rowCount,
            startColumnIndex: 3,
            endColumnIndex: 4,
          },
          cell: {
            userEnteredFormat: {
              numberFormat: { type: 'NUMBER', pattern: '#,##0.00' },
            },
          },
          fields: 'userEnteredFormat.numberFormat',
        },
      },
      // Hide technical metadata columns H (Updated At) & I (UUID) so the tab looks like the original Excel
      {
        updateDimensionProperties: {
          range: {
            sheetId: numericSheetId,
            dimension: 'COLUMNS',
            startIndex: 7,
            endIndex: 9,
          },
          properties: { hiddenByUser: true },
          fields: 'hiddenByUser',
        },
      },
      // Clean column widths
      ...columnWidths.map((pixelSize, index) => ({
        updateDimensionProperties: {
          range: {
            sheetId: numericSheetId,
            dimension: 'COLUMNS',
            startIndex: index,
            endIndex: index + 1,
          },
          properties: { pixelSize },
          fields: 'pixelSize',
        },
      })),
    ];

    // Style each visit header row (soft emerald tint + bold)
    for (const rIdx of headerRowIndices) {
      reqs.push({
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
              textFormat: { bold: true, fontSize: 10, foregroundColor: { red: 0.06, green: 0.25, blue: 0.18 } },
              horizontalAlignment: 'LEFT',
            },
          },
          fields: 'userEnteredFormat(backgroundColor,textFormat,horizontalAlignment)',
        },
      });
    }

    // Style bottom MONTH TOTAL row (solid emerald pine + white bold text)
    if (typeof totalRowIndex === 'number') {
      reqs.push({
        repeatCell: {
          range: {
            sheetId: numericSheetId,
            startRowIndex: totalRowIndex,
            endRowIndex: totalRowIndex + 1,
            startColumnIndex: 0,
            endColumnIndex: 7,
          },
          cell: {
            userEnteredFormat: {
              backgroundColor: { red: 0.059, green: 0.42, blue: 0.306 },
              textFormat: { bold: true, fontSize: 10, foregroundColor: { red: 1, green: 1, blue: 1 } },
            },
          },
          fields: 'userEnteredFormat(backgroundColor,textFormat)',
        },
      });
    }

    return reqs;
  }

  /**
   * Idempotently syncs ALL local ledger records into month-wise Google Sheet tabs
   * named like "january2026", "february2026", ..., "july2026".
   *
   * Supports two layouts:
   * - 'clinic' (default): preserves the user's Excel format (Date + Patient header -> 1, Item, Qty, Amount, , Visit Total, Notes)
   * - 'standard': flat 9-column A:I database table
   */
  async syncRecordsByMonth(
    sheetConfig,
    records,
    { writeFormula = true, sheetLayout = 'clinic', customerProfiles = {} } = {},
  ) {
    const sheets = await this._getClient();
    const spreadsheetId = sheetConfig.sheetId;

    // 1. Inspect existing tabs
    const meta = await sheets.spreadsheets.get({
      spreadsheetId,
      fields: 'sheets.properties(sheetId,title,index)',
    });
    const existingTabs = meta.data.sheets || [];
    const existingByLower = new Map();
    for (const s of existingTabs) {
      const title = s.properties?.title;
      if (title) {
        existingByLower.set(title.toLowerCase(), {
          title,
          sheetId: s.properties.sheetId,
        });
      }
    }

    // 2. Group & deduplicate records by ID into chronological monthly buckets
    const deduped = new Map();
    for (const r of records || []) {
      if (!r || !r.id) continue;
      deduped.set(String(r.id), r);
    }

    const grouped = new Map(); // tabName -> LedgerRecord[]
    for (const r of deduped.values()) {
      const tabName = getMonthTabName(r.date);
      const list = grouped.get(tabName);
      if (list) list.push(r);
      else grouped.set(tabName, [r]);
    }

    const targetTabNames = Array.from(grouped.keys()).sort(compareMonthTabNames);

    // 3. Create any missing monthly tabs in a single batchUpdate
    const missingTabs = targetTabNames.filter((t) => !existingByLower.has(t.toLowerCase()));
    const createdSheetIds = [];
    if (missingTabs.length > 0) {
      const addRes = await sheets.spreadsheets.batchUpdate({
        spreadsheetId,
        requestBody: {
          requests: missingTabs.map((title) => ({
            addSheet: {
              properties: {
                title,
                gridProperties: {
                  rowCount: Math.max(200, (grouped.get(title)?.length || 0) + 50),
                  columnCount: 9,
                  frozenRowCount: 1,
                },
              },
            },
          })),
        },
      });
      const replies = addRes.data?.replies || [];
      for (const reply of replies) {
        const props = reply.addSheet?.properties;
        if (props?.title) {
          existingByLower.set(props.title.toLowerCase(), {
            title: props.title,
            sheetId: props.sheetId,
          });
          createdSheetIds.push(props.sheetId);
        }
      }

      // Format newly created tabs in standard mode (clinic mode formats every sync cleanly below)
      if (sheetLayout !== 'clinic' && createdSheetIds.length > 0) {
        try {
          const styleRequests = createdSheetIds.flatMap((sid) =>
            this._buildTabFormatRequests(sid, 1000),
          );
          await sheets.spreadsheets.batchUpdate({
            spreadsheetId,
            requestBody: { requests: styleRequests },
          });
        } catch {
          // Tab creation still succeeded cleanly
        }
      }
    }

    // 4. Clear existing rows on all managed monthly tabs (including tabs whose rows were mass-deleted)
    const managedTabsToClear = new Set();
    for (const info of existingByLower.values()) {
      if (isMonthlyTabName(info.title)) {
        managedTabsToClear.add(info.title);
      }
    }
    for (const tabName of targetTabNames) {
      const existing = existingByLower.get(tabName.toLowerCase());
      managedTabsToClear.add(existing ? existing.title : tabName);
    }

    if (managedTabsToClear.size > 0) {
      await sheets.spreadsheets.values.batchClear({
        spreadsheetId,
        requestBody: {
          ranges: Array.from(managedTabsToClear).map((t) => `${quoteTab(t)}!A:I`),
        },
      });
    }

    // 5. Write ALL monthly tabs in a single values.batchUpdate call!
    const valueData = [];
    const clinicFormatRequests = [];

    for (const tabName of managedTabsToClear) {
      const existing = existingByLower.get(tabName.toLowerCase());
      const actualTitle = existing ? existing.title : tabName;
      const numericId = existing ? existing.sheetId : null;
      const monthRows = grouped.get(tabName.toLowerCase()) || [];

      if (sheetLayout === 'clinic') {
        const built = buildClinicMonthRows(monthRows, { writeFormula, customerProfiles });
        if (built.values.length > 0) {
          valueData.push({
            range: `${quoteTab(actualTitle)}!A1:I${built.values.length}`,
            values: built.values,
          });
        }
        if (typeof numericId === 'number') {
          clinicFormatRequests.push(
            ...this._buildClinicTabFormatRequests(numericId, {
              headerRowIndices: built.headerRowIndices,
              totalRowIndex: built.totalRowIndex,
              rowCount: Math.max(200, built.values.length + 10),
            }),
          );
        }
      } else {
        const sortedRows = monthRows
          .slice()
          .sort(
            (a, b) =>
              String(a.date || '').localeCompare(String(b.date || '')) ||
              String(a.updated_at || '').localeCompare(String(b.updated_at || '')),
          );
        const values = [SHEET_HEADERS.slice()];
        sortedRows.forEach((rec, idx) => {
          values.push(recordToRow(rec, { writeFormula, rowNumber: idx + 2 }));
        });
        valueData.push({
          range: `${quoteTab(actualTitle)}!A1:I${values.length}`,
          values,
        });
      }
    }

    if (valueData.length > 0) {
      await sheets.spreadsheets.values.batchUpdate({
        spreadsheetId,
        requestBody: {
          valueInputOption: 'USER_ENTERED',
          data: valueData,
        },
      });
    }

    if (clinicFormatRequests.length > 0) {
      try {
        // Chunk styling requests to keep payloads comfortable on large multi-year sheets
        const CHUNK = 400;
        for (let offset = 0; offset < clinicFormatRequests.length; offset += CHUNK) {
          await sheets.spreadsheets.batchUpdate({
            spreadsheetId,
            requestBody: { requests: clinicFormatRequests.slice(offset, offset + CHUNK) },
          });
        }
      } catch {
        // Non-fatal: data is already written cleanly
      }
    }

    // 6. Sync Customer Profiles (Address, Reference Person, Pending, Extra) to a dedicated "Customers" tab when present
    const profileList = Object.values(customerProfiles || {})
      .filter(
        (p) =>
          p &&
          p.name &&
          (p.address || p.referencePerson || Number(p.pendingAmount) > 0 || Number(p.extraAmount) > 0),
      )
      .sort((a, b) => String(a.name).localeCompare(String(b.name)));
    const existingCustomersTab = existingByLower.get(CUSTOMERS_TAB_NAME.toLowerCase());

    if (profileList.length > 0 || existingCustomersTab) {
      let custTabTitle = existingCustomersTab ? existingCustomersTab.title : CUSTOMERS_TAB_NAME;
      let custNumericId = existingCustomersTab ? existingCustomersTab.sheetId : null;
      if (!existingCustomersTab && profileList.length > 0) {
        const addCustRes = await sheets.spreadsheets.batchUpdate({
          spreadsheetId,
          requestBody: {
            requests: [
              {
                addSheet: {
                  properties: {
                    title: CUSTOMERS_TAB_NAME,
                    gridProperties: {
                      rowCount: Math.max(200, profileList.length + 50),
                      columnCount: 6,
                      frozenRowCount: 1,
                    },
                  },
                },
              },
            ],
          },
        });
        const addedProps = addCustRes.data?.replies?.[0]?.addSheet?.properties;
        custTabTitle = addedProps?.title || CUSTOMERS_TAB_NAME;
        custNumericId = typeof addedProps?.sheetId === 'number' ? addedProps.sheetId : null;
      }

      await sheets.spreadsheets.values.batchClear({
        spreadsheetId,
        requestBody: { ranges: [`${quoteTab(custTabTitle)}!A:F`] },
      });

      const custValues = [
        CUSTOMER_SHEET_HEADERS.slice(),
        ...profileList.map((p) => [
          sanitizeSheetText(p.name),
          sanitizeSheetText(p.address || ''),
          sanitizeSheetText(p.referencePerson || ''),
          roundMoney(p.pendingAmount || 0),
          roundMoney(p.extraAmount || 0),
          String(p.updated_at || new Date().toISOString()),
        ]),
      ];

      if (profileList.length > 0) {
        const lastDataRow = profileList.length + 1;
        custValues.push([
          'TOTAL',
          `${profileList.length} ${profileList.length === 1 ? 'customer' : 'customers'}`,
          '',
          writeFormula ? `=SUM(D2:D${lastDataRow})` : roundMoney(profileList.reduce((s, p) => s + Number(p.pendingAmount || 0), 0)),
          writeFormula ? `=SUM(E2:E${lastDataRow})` : roundMoney(profileList.reduce((s, p) => s + Number(p.extraAmount || 0), 0)),
          '',
        ]);
      }

      await sheets.spreadsheets.values.batchUpdate({
        spreadsheetId,
        requestBody: {
          valueInputOption: 'USER_ENTERED',
          data: [{ range: `${quoteTab(custTabTitle)}!A1:F${custValues.length}`, values: custValues }],
        },
      });

      // Style Customers tab cleanly (emerald header, widths, right-aligned currency columns, bold TOTAL row)
      if (typeof custNumericId === 'number') {
        try {
          const custWidths = [210, 200, 190, 135, 135, 185];
          const custStyleReqs = [
            {
              repeatCell: {
                range: { sheetId: custNumericId, startRowIndex: 0, endRowIndex: 1, startColumnIndex: 0, endColumnIndex: 6 },
                cell: {
                  userEnteredFormat: {
                    backgroundColor: { red: 0.129, green: 0.451, blue: 0.275 },
                    textFormat: { foregroundColor: { red: 1, green: 1, blue: 1 }, bold: true, fontSize: 10 },
                    verticalAlignment: 'MIDDLE',
                  },
                },
                fields: 'userEnteredFormat(backgroundColor,textFormat,verticalAlignment)',
              },
            },
            {
              repeatCell: {
                range: { sheetId: custNumericId, startRowIndex: 1, endRowIndex: custValues.length, startColumnIndex: 3, endColumnIndex: 5 },
                cell: {
                  userEnteredFormat: {
                    horizontalAlignment: 'RIGHT',
                    numberFormat: { type: 'NUMBER', pattern: '#,##0.00' },
                  },
                },
                fields: 'userEnteredFormat(horizontalAlignment,numberFormat)',
              },
            },
            ...custWidths.map((pixelSize, index) => ({
              updateDimensionProperties: {
                range: { sheetId: custNumericId, dimension: 'COLUMNS', startIndex: index, endIndex: index + 1 },
                properties: { pixelSize },
                fields: 'pixelSize',
              },
            })),
          ];
          if (profileList.length > 0) {
            const totalRowIdx = custValues.length - 1;
            custStyleReqs.push({
              repeatCell: {
                range: { sheetId: custNumericId, startRowIndex: totalRowIdx, endRowIndex: totalRowIdx + 1, startColumnIndex: 0, endColumnIndex: 6 },
                cell: {
                  userEnteredFormat: {
                    backgroundColor: { red: 0.90, green: 0.95, blue: 0.92 },
                    textFormat: { bold: true, fontSize: 10 },
                  },
                },
                fields: 'userEnteredFormat(backgroundColor,textFormat)',
              },
            });
          }
          await sheets.spreadsheets.batchUpdate({
            spreadsheetId,
            requestBody: { requests: custStyleReqs },
          });
        } catch {
          // Non-fatal: data is already written cleanly
        }
      }
    }

    return {
      tabsSynced: targetTabNames,
      tabCount: targetTabNames.length,
      recordCount: deduped.size,
      customerProfileCount: profileList.length,
      sheetLayout,
    };
  }

  async findRowById(sheetConfig, id) {
    const sheets = await this._getClient();
    const res = await sheets.spreadsheets.values.get({
      spreadsheetId: sheetConfig.sheetId,
      range: `${quoteTab(sheetConfig.sheetTabName)}!A:A`,
      valueRenderOption: 'FORMATTED_VALUE',
    });
    const rows = res.data.values || [];
    const target = String(id).trim();
    for (let i = 1; i < rows.length; i += 1) {
      if (String(rows[i]?.[0] ?? '').trim() === target) {
        return i + 1; // 1-based sheet row number
      }
    }
    return null;
  }

  async appendRecords(sheetConfig, records, { writeFormula = true } = {}) {
    if (!Array.isArray(records) || records.length === 0) return { count: 0 };
    const sheets = await this._getClient();
    const tab = quoteTab(sheetConfig.sheetTabName);

    // Chunk very large imports (e.g., 5,000+ Excel rows) into 500-row batches
    const CHUNK_SIZE = 500;
    for (let offset = 0; offset < records.length; offset += CHUNK_SIZE) {
      const chunk = records.slice(offset, offset + CHUNK_SIZE);
      const values = chunk.map((rec) => recordToRow(rec, { writeFormula: false }));

      const appendRes = await sheets.spreadsheets.values.append({
        spreadsheetId: sheetConfig.sheetId,
        range: `${tab}!A1:I1`,
        valueInputOption: 'USER_ENTERED',
        insertDataOption: 'INSERT_ROWS',
        requestBody: { values },
      });

      if (writeFormula) {
        const rangeInfo = parseUpdatedRowRange(appendRes.data?.updates?.updatedRange);
        if (rangeInfo) {
          const formulas = [];
          for (let r = rangeInfo.startRow; r <= rangeInfo.endRow; r += 1) {
            formulas.push([`=E${r}*F${r}`]);
          }
          await sheets.spreadsheets.values.update({
            spreadsheetId: sheetConfig.sheetId,
            range: `${tab}!G${rangeInfo.startRow}:G${rangeInfo.endRow}`,
            valueInputOption: 'USER_ENTERED',
            requestBody: { values: formulas },
          });
        }
      }
    }

    return { count: records.length };
  }

  async updateRecord(sheetConfig, record, { writeFormula = true } = {}) {
    const sheets = await this._getClient();
    const rowNumber = await this.findRowById(sheetConfig, record.id);
    if (!rowNumber) {
      // If missing remotely (e.g. deleted manually or unsynced race), append cleanly
      await this.appendRecords(sheetConfig, [record], { writeFormula });
      return { upserted: true };
    }

    const rowValues = recordToRow(record, { writeFormula, rowNumber });
    await sheets.spreadsheets.values.update({
      spreadsheetId: sheetConfig.sheetId,
      range: `${quoteTab(sheetConfig.sheetTabName)}!A${rowNumber}:I${rowNumber}`,
      valueInputOption: 'USER_ENTERED',
      requestBody: { values: [rowValues] },
    });
    return { updatedRow: rowNumber };
  }

  async deleteRecord(sheetConfig, id) {
    const sheets = await this._getClient();
    const rowNumber = await this.findRowById(sheetConfig, id);
    if (!rowNumber) {
      return { deleted: false };
    }

    await sheets.spreadsheets.batchUpdate({
      spreadsheetId: sheetConfig.sheetId,
      requestBody: {
        requests: [
          {
            deleteDimension: {
              range: {
                sheetId: sheetConfig.numericSheetId,
                dimension: 'ROWS',
                startIndex: rowNumber - 1,
                endIndex: rowNumber,
              },
            },
          },
        ],
      },
    });
    return { deleted: true, deletedRow: rowNumber };
  }

  /**
   * Deletes many rows by UUID in a single Sheets API round-trip:
   * reads Column A once, merges contiguous row numbers, and deletes bottom-to-top
   * so indices never shift during the batchUpdate.
   */
  async batchDeleteRecords(sheetConfig, ids) {
    if (!Array.isArray(ids) || ids.length === 0) return { deletedCount: 0 };
    const idSet = new Set(ids.map((id) => String(id).trim()).filter(Boolean));
    if (idSet.size === 0) return { deletedCount: 0 };

    const sheets = await this._getClient();
    const res = await sheets.spreadsheets.values.get({
      spreadsheetId: sheetConfig.sheetId,
      range: `${quoteTab(sheetConfig.sheetTabName)}!A:A`,
      valueRenderOption: 'FORMATTED_VALUE',
    });

    const rows = res.data.values || [];
    const matchedRows = []; // 1-based sheet row numbers (>= 2, never delete header row 1!)
    for (let i = 1; i < rows.length; i += 1) {
      const cellId = String(rows[i]?.[0] ?? '').trim();
      if (cellId && idSet.has(cellId)) {
        matchedRows.push(i + 1);
      }
    }

    if (matchedRows.length === 0) {
      return { deletedCount: 0 };
    }

    // Group contiguous 1-based row numbers into [startRow, endRow] ranges
    matchedRows.sort((a, b) => a - b);
    const ranges = [];
    let start = matchedRows[0];
    let end = matchedRows[0];
    for (let i = 1; i < matchedRows.length; i += 1) {
      const r = matchedRows[i];
      if (r === end + 1) {
        end = r;
      } else {
        ranges.push({ start, end });
        start = r;
        end = r;
      }
    }
    ranges.push({ start, end });

    // Sort descending so deleting lower rows never shifts indices of upper ranges
    ranges.sort((a, b) => b.start - a.start);

    const requests = ranges.map(({ start: s, end: e }) => ({
      deleteDimension: {
        range: {
          sheetId: sheetConfig.numericSheetId,
          dimension: 'ROWS',
          startIndex: s - 1,
          endIndex: e,
        },
      },
    }));

    // Google Sheets handles hundreds of requests cleanly; chunk safely at 200 requests per call
    const CHUNK = 200;
    for (let offset = 0; offset < requests.length; offset += CHUNK) {
      await sheets.spreadsheets.batchUpdate({
        spreadsheetId: sheetConfig.sheetId,
        requestBody: { requests: requests.slice(offset, offset + CHUNK) },
      });
    }

    return { deletedCount: matchedRows.length, rangeCount: ranges.length };
  }
}

module.exports = {
  SheetsService,
  parseUpdatedRowRange,
  recordToRow,
  rowToRecord,
  quoteTab,
  formatShortClinicDate,
  buildClinicMonthRows,
};
