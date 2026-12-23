import * as XLSX from 'xlsx';
import type {
  ImportColumnMapping,
  ImportMappedPreviewResult,
  ImportSheetBreakdownItem,
  ImportTablePreview,
  LedgerRecord,
} from '../types';
import { roundMoney, roundQty } from './webConstants';
import {
  detectGroupedBlockFormat,
  parseGroupedLedgerMatrix,
  type ExtractedCustomerProfile,
} from './webGroupedParser';

const MAPPING_PATTERNS: Record<keyof ImportColumnMapping, RegExp> = {
  date: /^(date|txn\s*date|bill\s*date|invoice\s*date|entry\s*date|sale\s*date|dt)$/i,
  customer_name: /^(customer(\s*name)?|patient(\s*name)?|name|party|client|buyer)$/i,
  item_name: /^(item(\s*name)?|medicine|product|particulars|description|service|details)$/i,
  quantity: /^(qty|quantity|count|units|pcs|nos|no\.?)$/i,
  unit_price: /^(rate|price|unit\s*price|mrp|cost|per\s*unit)$/i,
  total_price: /^(total(\s*price)?|amount|amt|line\s*total|net\s*amount|bill\s*amount|value)$/i,
  notes: /^(notes?|remarks?|comment|narration|status|payment|memo)$/i,
};

const TOTAL_ROW_RE = /^(grand\s*total|month\s*total|sub\s*total|total|balance|summary)\b/i;

export function parseFlexibleDateWeb(
  raw: unknown,
  dateOrder: 'DMY' | 'MDY' = 'DMY',
): string | null {
  if (raw == null || raw === '') return null;

  if (typeof raw === 'number' && raw > 20000 && raw < 90000) {
    // Excel serial date (epoch 1899-12-30)
    const ms = Math.round((raw - 25569) * 86400 * 1000);
    const d = new Date(ms);
    if (!Number.isNaN(d.getTime())) {
      const y = d.getUTCFullYear();
      const m = String(d.getUTCMonth() + 1).padStart(2, '0');
      const day = String(d.getUTCDate()).padStart(2, '0');
      return `${y}-${m}-${day}`;
    }
  }

  const str = String(raw).trim();
  if (!str) return null;

  // ISO YYYY-MM-DD
  let m = str.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) {
    const y = Number(m[1]);
    const mo = Number(m[2]);
    const da = Number(m[3]);
    if (mo >= 1 && mo <= 12 && da >= 1 && da <= 31) {
      return `${y}-${String(mo).padStart(2, '0')}-${String(da).padStart(2, '0')}`;
    }
  }

  // DD/MM/YYYY or DD.MM.YY or MM/DD/YYYY
  m = str.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/);
  if (m) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    let y = Number(m[3]);
    if (y < 100) y += y >= 70 ? 1900 : 2000;
    const da = dateOrder === 'MDY' ? b : a;
    const mo = dateOrder === 'MDY' ? a : b;
    if (mo >= 1 && mo <= 12 && da >= 1 && da <= 31) {
      return `${y}-${String(mo).padStart(2, '0')}-${String(da).padStart(2, '0')}`;
    }
    if (a >= 1 && a <= 12 && b >= 1 && b <= 31) {
      return `${y}-${String(a).padStart(2, '0')}-${String(b).padStart(2, '0')}`;
    }
  }

  const parsed = new Date(str);
  if (!Number.isNaN(parsed.getTime())) {
    const y = parsed.getFullYear();
    const mo = String(parsed.getMonth() + 1).padStart(2, '0');
    const da = String(parsed.getDate()).padStart(2, '0');
    return `${y}-${mo}-${da}`;
  }
  return null;
}

export function parseCurrencyNumber(raw: unknown): number {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : 0;
  const str = String(raw ?? '')
    .replace(/₹|rs\.?|inr|\$|\/-|,/gi, '')
    .trim();
  if (!str) return 0;
  const m = str.match(/-?\d+(?:\.\d+)?/);
  return m ? Number(m[0]) : 0;
}

export function parseQuantityNumber(raw: unknown): number {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : 0;
  const str = String(raw ?? '').trim();
  if (!str) return 0;
  const m = str.match(/-?\d+(?:\.\d+)?/);
  return m ? Number(m[0]) : 0;
}

function suggestHeaderRow(matrix: unknown[][]): { rowIndex: number; confidence: 'high' | 'medium' | 'low' } {
  let bestIdx = 0;
  let bestScore = -1;
  const limit = Math.min(matrix.length, 12);

  for (let r = 0; r < limit; r += 1) {
    const row = matrix[r] || [];
    const cells = row.map((c) => String(c ?? '').trim()).filter(Boolean);
    if (cells.length < 2) continue;

    let score = cells.length;
    for (const c of cells) {
      for (const re of Object.values(MAPPING_PATTERNS)) {
        if (re.test(c)) score += 6;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestIdx = r;
    }
  }
  return {
    rowIndex: bestIdx,
    confidence: bestScore >= 18 ? 'high' : bestScore >= 10 ? 'medium' : 'low',
  };
}

function suggestMapping(headers: string[]): {
  mapping: ImportColumnMapping;
  confidence: Partial<Record<keyof ImportColumnMapping, 'high' | 'medium' | 'low'>>;
  reasons: Partial<Record<keyof ImportColumnMapping, string>>;
} {
  const mapping: ImportColumnMapping = {
    date: '',
    customer_name: '',
    item_name: '',
    quantity: '',
    unit_price: '',
    total_price: '',
    notes: '',
  };
  const confidence: Partial<Record<keyof ImportColumnMapping, 'high' | 'medium' | 'low'>> = {};
  const reasons: Partial<Record<keyof ImportColumnMapping, string>> = {};
  const used = new Set<string>();

  for (const field of Object.keys(MAPPING_PATTERNS) as Array<keyof ImportColumnMapping>) {
    const re = MAPPING_PATTERNS[field];
    const hit = headers.find((h) => !used.has(h) && re.test(h.trim()));
    if (hit) {
      mapping[field] = hit;
      confidence[field] = 'high';
      reasons[field] = `Matched column header "${hit}"`;
      used.add(hit);
    }
  }
  return { mapping, confidence, reasons };
}

function getSheetMatrix(workbook: XLSX.WorkBook, sheetName: string): unknown[][] {
  const sheet = workbook.Sheets[sheetName];
  if (!sheet) return [];
  return XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '', blankrows: false }) as unknown[][];
}

export function buildImportPreviewFromWorkbook(
  workbook: XLSX.WorkBook,
  filePath: string,
  fileName: string,
  sheetName?: string,
  headerRowIndexOverride?: number,
): ImportTablePreview {
  const sheetNames = workbook.SheetNames.length ? workbook.SheetNames : ['Sheet1'];
  const activeSheet = sheetName && sheetNames.includes(sheetName) ? sheetName : sheetNames[0];
  const matrix = getSheetMatrix(workbook, activeSheet);

  const detected = suggestHeaderRow(matrix);
  const headerRowIndex =
    typeof headerRowIndexOverride === 'number' && headerRowIndexOverride >= 0
      ? Math.min(headerRowIndexOverride, Math.max(0, matrix.length - 1))
      : detected.rowIndex;

  const rawHeaderRow = matrix[headerRowIndex] || [];
  const headers = rawHeaderRow
    .map((cell, i) => String(cell ?? '').trim() || `Column ${i + 1}`)
    .filter((h, i, arr) => h !== '' && arr.indexOf(h) === i);

  const dataRows = matrix.slice(headerRowIndex + 1);
  const sampleRows = dataRows.slice(0, 8).map((row) => {
    const obj: Record<string, unknown> = {};
    headers.forEach((h, i) => {
      obj[h] = row[i] ?? '';
    });
    return obj;
  });

  const rawTopRows = matrix.slice(0, 8).map((row, i) => ({
    rowNumber: i + 1,
    cells: row.slice(0, 8).map((c) => String(c ?? '')),
  }));

  const suggested = suggestMapping(headers);

  // Auto-detect grouped clinic / bill register format across active sheet or other tabs
  let isGrouped = detectGroupedBlockFormat(matrix);
  if (!isGrouped && sheetNames.length > 1) {
    for (const sName of sheetNames) {
      if (sName === activeSheet) continue;
      if (detectGroupedBlockFormat(getSheetMatrix(workbook, sName))) {
        isGrouped = true;
        break;
      }
    }
  }

  return {
    filePath,
    fileName,
    sheetNames,
    activeSheet,
    headerRowIndex,
    headerConfidence: isGrouped ? 'high' : detected.confidence,
    maxHeaderRowOptions: Math.min(12, Math.max(1, matrix.length)),
    headers,
    sampleRows,
    rawTopRows,
    totalRows: isGrouped ? matrix.length : dataRows.length,
    suggestedMapping: suggested.mapping,
    mappingConfidence: suggested.confidence,
    mappingReasons: suggested.reasons,
    detectedDateOrder: 'DMY',
    usedPreset: false,
    headerFingerprint: headers.join('|').toLowerCase(),
    defaultForwardFill: true,
    defaultSkipTotals: true,
    detectedFormat: isGrouped ? 'grouped' : 'tabular',
    defaultAllSheets: isGrouped && sheetNames.length > 1,
  };
}

export function extractMappedRowsFromWorkbook(
  workbook: XLSX.WorkBook,
  options: {
    sheetName: string;
    mapping: ImportColumnMapping;
    dateOrder: 'DMY' | 'MDY';
    headerRowIndex: number;
    forwardFill: boolean;
    skipTotals: boolean;
    importMode?: 'tabular' | 'grouped';
    amountIsLineTotal?: boolean;
    allSheets?: boolean;
  },
): ImportMappedPreviewResult & {
  rows: Array<Omit<LedgerRecord, 'id' | 'updated_at'>>;
  customerProfiles?: Record<string, ExtractedCustomerProfile>;
} {
  const targetSheets =
    options.allSheets && workbook.SheetNames.length > 1
      ? workbook.SheetNames
      : [options.sheetName];

  if (options.importMode === 'grouped') {
    const allRows: Array<Omit<LedgerRecord, 'id' | 'updated_at'>> = [];
    const sheetBreakdown: ImportSheetBreakdownItem[] = [];
    const allWarnings: string[] = [];
    const mergedProfiles: Record<string, ExtractedCustomerProfile> = {};
    let totalVisits = 0;
    let totalSkipped = 0;

    for (const sName of targetSheets) {
      const matrix = getSheetMatrix(workbook, sName);
      if (matrix.length === 0) continue;
      if (targetSheets.length > 1 && !detectGroupedBlockFormat(matrix)) continue;

      const parsed = parseGroupedLedgerMatrix(matrix, {
        amountIsLineTotal: options.amountIsLineTotal !== false,
      });

      allRows.push(...parsed.records);
      totalVisits += parsed.visitsCount;
      totalSkipped += parsed.skipped;
      for (const w of parsed.warnings) {
        if (allWarnings.length < 16) allWarnings.push(`[${sName}] ${w}`);
      }
      for (const [k, p] of Object.entries(parsed.customerProfiles)) {
        const prev = mergedProfiles[k];
        mergedProfiles[k] = {
          name: p.name || prev?.name || k,
          address: p.address || prev?.address || '',
          referencePerson: p.referencePerson || prev?.referencePerson || '',
          pendingAmount: p.pendingAmount > 0 ? p.pendingAmount : prev?.pendingAmount || 0,
          extraAmount: p.extraAmount > 0 ? p.extraAmount : prev?.extraAmount || 0,
        };
      }

      const sheetTotal = roundMoney(
        parsed.records.reduce((sum, r) => sum + (Number(r.total_price) || 0), 0),
      );
      sheetBreakdown.push({
        sheetName: sName,
        visitsCount: parsed.visitsCount,
        recordCount: parsed.records.length,
        totalAmount: sheetTotal,
      });
    }

    if (allRows.length === 0) {
      allWarnings.push('No grouped customer visits were detected in the selected tab(s).');
    }

    return {
      rows: allRows,
      customerProfiles: mergedProfiles,
      validCount: allRows.length,
      visitsCount: totalVisits,
      sheetBreakdown,
      previewRows: allRows.slice(0, 12),
      skipped: totalSkipped,
      skippedBreakdown: { total: 0, headerRepeat: 0, blank: 0, invalidDate: 0 },
      warnings: allWarnings,
    };
  }

  const rows: Array<Omit<LedgerRecord, 'id' | 'updated_at'>> = [];
  const skippedBreakdown = { total: 0, headerRepeat: 0, blank: 0, invalidDate: 0 };
  const warnings: string[] = [];
  const today = new Date().toISOString().slice(0, 10);

  for (const sName of targetSheets) {
    const matrix = getSheetMatrix(workbook, sName);
    const headerRow = (matrix[options.headerRowIndex] || []).map((c, i) =>
      String(c ?? '').trim() || `Column ${i + 1}`,
    );
    const colIndex = (colName: string) =>
      colName ? headerRow.findIndex((h) => h === colName) : -1;

    const iDate = colIndex(options.mapping.date);
    const iCust = colIndex(options.mapping.customer_name);
    const iItem = colIndex(options.mapping.item_name);
    const iQty = colIndex(options.mapping.quantity);
    const iPrice = colIndex(options.mapping.unit_price);
    const iTotal = colIndex(options.mapping.total_price);
    const iNotes = colIndex(options.mapping.notes);

    let lastDate = today;
    let lastCustomer = 'Walk-in Customer';

    for (let r = options.headerRowIndex + 1; r < matrix.length; r += 1) {
      const cells = matrix[r] || [];
      const nonEmpty = cells.some((c) => String(c ?? '').trim() !== '');
      if (!nonEmpty) {
        skippedBreakdown.blank += 1;
        continue;
      }

      const rawCustomer = iCust >= 0 ? String(cells[iCust] ?? '').trim() : '';
      const rawItem = iItem >= 0 ? String(cells[iItem] ?? '').trim() : '';
      const rawDate = iDate >= 0 ? cells[iDate] : '';

      if (
        options.skipTotals &&
        (TOTAL_ROW_RE.test(rawCustomer) || TOTAL_ROW_RE.test(rawItem))
      ) {
        skippedBreakdown.total += 1;
        continue;
      }

      if (
        iItem >= 0 &&
        rawItem.toLowerCase() === options.mapping.item_name.toLowerCase()
      ) {
        skippedBreakdown.headerRepeat += 1;
        continue;
      }

      let date = parseFlexibleDateWeb(rawDate, options.dateOrder);
      if (!date) {
        if (options.forwardFill && lastDate) {
          date = lastDate;
        } else {
          skippedBreakdown.invalidDate += 1;
          continue;
        }
      } else {
        lastDate = date;
      }

      let customer_name = rawCustomer;
      if (!customer_name) {
        customer_name = options.forwardFill ? lastCustomer : 'Walk-in Customer';
      } else {
        lastCustomer = customer_name;
      }

      let quantity = iQty >= 0 ? roundQty(parseQuantityNumber(cells[iQty])) : 0;
      let unit_price = iPrice >= 0 ? roundMoney(parseCurrencyNumber(cells[iPrice])) : 0;
      let total_price = iTotal >= 0 ? roundMoney(parseCurrencyNumber(cells[iTotal])) : 0;

      if (total_price === 0 && quantity > 0 && unit_price > 0) {
        total_price = roundMoney(quantity * unit_price);
      } else if (unit_price === 0 && total_price > 0 && quantity > 0) {
        unit_price = roundMoney(total_price / quantity);
      } else if (quantity === 0 && total_price > 0 && unit_price > 0) {
        quantity = roundQty(total_price / unit_price);
      } else if (quantity === 0 && total_price > 0 && unit_price === 0) {
        quantity = 1;
        unit_price = total_price;
      } else if (quantity === 0) {
        quantity = 1;
      }

      const item_name = rawItem || (customer_name !== 'Walk-in Customer' ? 'Ledger Entry' : '');
      if (!item_name && total_price === 0) {
        skippedBreakdown.blank += 1;
        continue;
      }

      const notes = iNotes >= 0 ? String(cells[iNotes] ?? '').trim() : '';

      rows.push({
        date,
        customer_name,
        item_name: item_name || 'Item',
        quantity,
        unit_price,
        total_price: total_price || roundMoney(quantity * unit_price),
        notes,
      });
    }
  }

  const skipped =
    skippedBreakdown.total +
    skippedBreakdown.headerRepeat +
    skippedBreakdown.blank +
    skippedBreakdown.invalidDate;

  if (rows.length === 0) {
    warnings.push('No valid rows matched the selected column mapping.');
  }

  return {
    rows,
    validCount: rows.length,
    previewRows: rows.slice(0, 12),
    skipped,
    skippedBreakdown,
    warnings,
  };
}
