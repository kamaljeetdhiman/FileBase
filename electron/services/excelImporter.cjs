'use strict';

const fs = require('node:fs');
const path = require('node:path');
const XLSX = require('xlsx');
const { roundMoney, roundQty } = require('./constants.cjs');
const {
  detectGroupedBlockFormat,
  parseGroupedLedgerMatrix,
} = require('./groupedLedgerParser.cjs');

const MAPPING_FIELDS = [
  'date',
  'customer_name',
  'item_name',
  'quantity',
  'unit_price',
  'total_price',
  'notes',
];

const HEADER_ALIASES = {
  date: [
    { re: /^(date|txn\s*date|transaction\s*date|bill\s*date|inv(oice)?\s*date|vch\s*date|voucher\s*date|entry\s*date|sale\s*date|order\s*date|dt)$/i, score: 100 },
    { re: /(date|dated|\bdt\b)/i, score: 65 },
  ],
  customer_name: [
    { re: /^(customer|customer\s*name|party|party\s*name|client|client\s*name|buyer|buyer\s*name|account|account\s*name|billing\s*name|billed\s*to|sold\s*to|ledger|name|dr\s*account)$/i, score: 100 },
    { re: /(customer|party|client|buyer|purchaser|bill.*to|sold.*to|ledger|debtor)/i, score: 70 },
    { re: /\bname\b/i, score: 35 },
  ],
  item_name: [
    { re: /^(item|item\s*name|product|product\s*name|stock\s*item|particulars|description|item\s*desc(ription)?|goods|material|service|commodity|sku\s*name)$/i, score: 100 },
    { re: /(item|product|particular|desc|goods|material|service|commodity|stock)/i, score: 70 },
  ],
  quantity: [
    { re: /^(qty|quantity|billed\s*qty|actual\s*qty|count|nos|units?|pcs|pieces|weight|wt|volume|bags|box(es)?|kgs?|ltrs?|mtrs?|packs?)$/i, score: 100 },
    { re: /(qty|quant|\bnos\b|\bpcs\b|pieces|weight|\bwt\b|packs?|boxes?)/i, score: 68 },
    { re: /\bunits?\b/i, score: 50 },
  ],
  unit_price: [
    { re: /^(unit\s*price|unit\s*rate|rate|price|sale\s*rate|selling\s*price|mrp|cost|price\/unit|rate\/unit|per\s*unit|unit\s*cost|basic\s*rate)$/i, score: 100 },
    { re: /(unit.*price|unit.*rate|rate\/|price\/|per\s*unit|\brate\b|\bmrp\b|\bprice\b)/i, score: 70 },
    { re: /cost/i, score: 45 },
  ],
  total_price: [
    { re: /^(total|total\s*price|total\s*amount|grand\s*total|net\s*amount|net\s*amt|net\s*total|amount|amt|line\s*total|value|taxable\s*value|taxable\s*amt|bill\s*amount|gross\s*amount|total\s*\(?(rs|inr|\$)?\)?)$/i, score: 100 },
    { re: /(total|amount|\bamt\b|value|gross|net\s*sale|bill\s*val)/i, score: 68 },
  ],
  notes: [
    { re: /^(notes?|remarks?|narration|comment|comments|memo|reference|ref|ref\s*no|bill\s*no|inv(oice)?\s*no|vch\s*no|voucher\s*no|payment\s*mode|payment|mode|status|details)$/i, score: 95 },
    { re: /(note|remark|narration|comment|memo|\bref\b|bill\s*no|inv.*no|vch.*no|payment|mode|cheque|upi|cash)/i, score: 60 },
  ],
};

// Columns that are almost certainly serial numbers / tax IDs / metadata, NOT qty/price/customer
const IGNORE_COL_RE = /^(s\.?\s*no\.?|sr\.?\s*no\.?|sl\.?\s*no\.?|serial|#|id|uuid|gst(in)?|hsn(\/sac)?|sac|pan|phone|mobile|contact|email|state|city|pin|address|tax\s*%|gst\s*%|cgst|sgst|igst|discount\s*%)$/i;

const SUMMARY_ROW_RE =
  /^(grand\s*total|sub[\s-]*total|net\s*total|total(\s*(amount|qty|quantity|sales|value|rs\.?|inr))?|page\s*total|opening\s*(bal|balance)|closing\s*(bal|balance)|carried\s*forward|brought\s*forward|c\/f|b\/f|balance\s*c\/f|balance\s*b\/f|round\s*off|tax\s*summary|summary|continued\.{0,3}|page\s*\d+(\s*of\s*\d+)?)$/i;

const MONTH_NAME_MAP = {
  jan: 1, january: 1,
  feb: 2, february: 2,
  mar: 3, march: 3,
  apr: 4, april: 4,
  may: 5,
  jun: 6, june: 6,
  jul: 7, july: 7,
  aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  oct: 10, october: 10,
  nov: 11, november: 11,
  dec: 12, december: 12,
};

function isValidYmd(y, m, d) {
  if (y < 1900 || y > 2200 || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const check = new Date(Date.UTC(y, m - 1, d));
  return (
    check.getUTCFullYear() === y &&
    check.getUTCMonth() === m - 1 &&
    check.getUTCDate() === d
  );
}

function formatYmd(y, m, d) {
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function getTodayYmd() {
  const now = new Date();
  return formatYmd(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

/**
 * Strict date parser that returns null on empty or invalid values
 * (so forward-fill and header/total row detection never confuse blanks with today).
 */
function parseFlexibleDateStrict(raw, dateOrder = 'DMY') {
  if (raw == null || raw === '') return null;

  if (typeof raw === 'number' && Number.isFinite(raw)) {
    // Realistic Excel serial date range: 1990-01-01 (32874) to 2100-01-01 (73415).
    // Prevents ordinary prices like 1000, 1500, 12000 from being mistaken for 1902-1932 dates!
    if (raw >= 32874 && raw <= 73415) {
      const excelEpochMs = Date.UTC(1899, 11, 30);
      const d = new Date(excelEpochMs + Math.floor(raw) * 86400000);
      if (!Number.isNaN(d.getTime())) {
        return formatYmd(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
      }
    }
    return null;
  }

  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return formatYmd(raw.getFullYear(), raw.getMonth() + 1, raw.getDate());
  }

  const str = String(raw).trim();
  if (!str) return null;

  // YYYY-MM-DD / YYYY/MM/DD / YYYY.MM.DD (with optional trailing time)
  let match = str.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:\b|T|\s)/);
  if (!match) match = str.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (match) {
    const y = Number(match[1]);
    const m = Number(match[2]);
    const d = Number(match[3]);
    if (isValidYmd(y, m, d)) return formatYmd(y, m, d);
  }

  // DD-MMM-YYYY / DD MMM YY / 21st Dec 2026
  match = str.match(/^(\d{1,2})(?:st|nd|rd|th)?[\s\-/.,]+([A-Za-z]{3,9})[\s\-/.,]+(\d{2,4})/);
  if (match) {
    const d = Number(match[1]);
    const m = MONTH_NAME_MAP[match[2].toLowerCase()];
    let y = Number(match[3]);
    if (y < 100) y += y >= 70 ? 1900 : 2000;
    if (m && isValidYmd(y, m, d)) return formatYmd(y, m, d);
  }

  // MMM DD, YYYY / Dec 21 2026
  match = str.match(/^([A-Za-z]{3,9})[\s\-/.,]+(\d{1,2})(?:st|nd|rd|th)?[\s\-/.,]+(\d{2,4})/);
  if (match) {
    const m = MONTH_NAME_MAP[match[1].toLowerCase()];
    const d = Number(match[2]);
    let y = Number(match[3]);
    if (y < 100) y += y >= 70 ? 1900 : 2000;
    if (m && isValidYmd(y, m, d)) return formatYmd(y, m, d);
  }

  // DD/MM/YYYY or MM/DD/YYYY (supports -, /, ., and 2-digit year)
  match = str.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})(?:\b|T|\s|$)/);
  if (match) {
    const a = Number(match[1]);
    const b = Number(match[2]);
    let y = Number(match[3]);
    if (y < 100) y += y >= 70 ? 1900 : 2000;

    let day;
    let month;
    if (a > 12 && b <= 12) {
      day = a;
      month = b;
    } else if (b > 12 && a <= 12) {
      month = a;
      day = b;
    } else if (dateOrder === 'MDY') {
      month = a;
      day = b;
    } else {
      day = a;
      month = b;
    }

    if (isValidYmd(y, month, day)) return formatYmd(y, month, day);
  }

  // Pure numeric string Excel serial (e.g. CSV exported with "46022")
  if (/^\d{5}(?:\.\d+)?$/.test(str)) {
    return parseFlexibleDateStrict(Number(str), dateOrder);
  }

  return null;
}

/**
 * Backwards-compatible date parser (returns today when raw is empty).
 */
function parseFlexibleDate(raw, dateOrder = 'DMY') {
  if (raw == null || String(raw).trim() === '') return getTodayYmd();
  return parseFlexibleDateStrict(raw, dateOrder);
}

/**
 * Parses Indian & international currency/quantity strings:
 * "₹ 1,20,000/-", "Rs. 900", "(500.00)", "1,500.00 Dr", "10 pcs", "2.5 kg", "$49.99"
 */
function parseFlexibleNumber(raw) {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : NaN;
  }
  if (raw == null || raw === '') return NaN;

  let str = String(raw).trim();
  if (!str) return NaN;

  // Accounting parentheses negative: (1,250.00)
  let negative = false;
  if (/^\(.*\)$/.test(str)) {
    negative = true;
    str = str.slice(1, -1).trim();
  }

  // Remove currency symbols, trailing "/-", Dr/Cr, commas
  str = str
    .replace(/[₹$€£,]/g, '')
    .replace(/\/-\s*$/, '')
    .replace(/^(rs\.?|inr|usd|eur|gbp)\s*/i, '')
    .replace(/\s*(dr\.?|cr\.?)\s*$/i, '')
    .trim();

  // Strip common trailing quantity units ("10 pcs", "2.5 kg", "4 bags")
  str = str.replace(
    /\s*(pcs\.?|pieces?|nos\.?|units?|kgs?|kilograms?|gms?|grams?|ltrs?|litres?|liters?|mtrs?|meters?|boxes?|box|bags?|sets?|pairs?|dozen|doz|bundles?|rolls?|btl|bottles?|pkts?|packets?|packs?)$/i,
    '',
  );

  str = str.replace(/\s+/g, '');
  if (!str || !/^[+-]?\d*\.?\d+$/.test(str)) return NaN;
  const n = Number(str);
  if (!Number.isFinite(n)) return NaN;
  return negative ? -n : n;
}

/**
 * Detects whether a slash/dash date column is predominantly DMY or MDY.
 */
function detectDateOrder(rows, colIdx, fallback = 'DMY') {
  if (colIdx < 0) return fallback;
  let dmyVotes = 0;
  let mdyVotes = 0;
  for (const row of rows.slice(0, 60)) {
    const val = row?.[colIdx];
    if (typeof val !== 'string') continue;
    const m = val.trim().match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/);
    if (!m) continue;
    const a = Number(m[1]);
    const b = Number(m[2]);
    if (a > 12 && b <= 12) dmyVotes += 1;
    else if (b > 12 && a <= 12) mdyVotes += 1;
  }
  if (dmyVotes > mdyVotes) return 'DMY';
  if (mdyVotes > dmyVotes) return 'MDY';
  return fallback;
}

/**
 * Expands merged Excel cells so grouped Date/Customer headers fill every spanned row.
 */
function expandWorksheetMerges(worksheet) {
  const merges = worksheet?.['!merges'];
  if (!Array.isArray(merges) || merges.length === 0) return;

  for (const merge of merges) {
    const topLeftRef = XLSX.utils.encode_cell({ r: merge.s.r, c: merge.s.c });
    const sourceCell = worksheet[topLeftRef];
    if (!sourceCell || sourceCell.v == null || sourceCell.v === '') continue;

    // Skip very wide single-row title banners so we don't duplicate a banner title into every column
    const colSpan = merge.e.c - merge.s.c + 1;
    const rowSpan = merge.e.r - merge.s.r + 1;
    if (rowSpan === 1 && colSpan > 2) continue;

    for (let r = merge.s.r; r <= merge.e.r; r += 1) {
      for (let c = merge.s.c; c <= merge.e.c; c += 1) {
        if (r === merge.s.r && c === merge.s.c) continue;
        const ref = XLSX.utils.encode_cell({ r, c });
        if (!worksheet[ref] || worksheet[ref].v == null || worksheet[ref].v === '') {
          worksheet[ref] = { ...sourceCell };
        }
      }
    }
  }
}

function readSingleWorksheetMatrix(workbook, sheetName) {
  const worksheet = workbook.Sheets[sheetName];
  if (!worksheet) return { matrix: [], maxCols: 0 };
  expandWorksheetMerges(worksheet);

  const rawMatrix = XLSX.utils.sheet_to_json(worksheet, {
    header: 1,
    defval: '',
    raw: true,
    blankrows: false,
  });

  // Determine widest column count across all rows so later rows with extra side-note columns are never truncated
  let maxCols = 0;
  for (const row of rawMatrix) {
    if (Array.isArray(row) && row.length > maxCols) maxCols = row.length;
  }
  const matrix = rawMatrix.map((row) => {
    const arr = Array.isArray(row) ? row.slice(0, maxCols) : [];
    while (arr.length < maxCols) arr.push('');
    return arr;
  });

  return { matrix, maxCols };
}

function readWorkbookAll(filePath) {
  if (!fs.existsSync(filePath)) {
    throw new Error('Selected file could not be found.');
  }
  const workbook = XLSX.readFile(filePath, {
    cellDates: false,
    raw: true,
    dense: false,
  });
  const sheetNames = workbook.SheetNames || [];
  if (sheetNames.length === 0) {
    throw new Error('The selected spreadsheet contains no sheets.');
  }
  return { workbook, fileName: path.basename(filePath), sheetNames };
}

function readWorkbookMatrix(filePath, requestedSheetName = null) {
  const { workbook, fileName, sheetNames } = readWorkbookAll(filePath);
  const activeSheet =
    requestedSheetName && sheetNames.includes(requestedSheetName)
      ? requestedSheetName
      : sheetNames[0];
  const { matrix, maxCols } = readSingleWorksheetMatrix(workbook, activeSheet);
  return { fileName, sheetNames, activeSheet, matrix, maxCols };
}

function headerAliasScore(headerText, field) {
  const clean = String(headerText || '').trim();
  if (!clean) return 0;
  if (IGNORE_COL_RE.test(clean) && field !== 'notes') return -80;
  for (const rule of HEADER_ALIASES[field]) {
    if (rule.re.test(clean)) return rule.score;
  }
  return 0;
}

function isRowTextHeaderLike(row) {
  const nonEmpty = row.filter((c) => String(c ?? '').trim() !== '');
  if (nonEmpty.length < 2) return false;
  let hits = 0;
  for (const cell of nonEmpty) {
    const s = String(cell).trim();
    if (IGNORE_COL_RE.test(s)) {
      hits += 0.6;
      continue;
    }
    for (const field of MAPPING_FIELDS) {
      if (headerAliasScore(s, field) >= 60) {
        hits += 1;
        break;
      }
    }
  }
  return hits >= 2;
}

/**
 * Automatically finds the true header row inside the first 20 non-empty rows,
 * skipping business titles, GSTIN headers, subtitles, and metadata lines.
 */
function detectHeaderRowIndex(matrix) {
  if (matrix.length === 0) return { headerRowIndex: 0, confidence: 'low', noHeaderDetected: true };

  const scanLimit = Math.min(matrix.length, 20);
  let bestIdx = 0;
  let bestScore = -Infinity;

  for (let r = 0; r < scanLimit; r += 1) {
    const row = matrix[r];
    const nonEmpty = row.map((c) => String(c ?? '').trim()).filter(Boolean);
    if (nonEmpty.length === 0) continue;

    let score = 0;
    let aliasHits = 0;
    let textCount = 0;
    let dateCount = 0;
    let numericCount = 0;
    const distinctFields = new Set();

    for (const cell of nonEmpty) {
      const isDate = parseFlexibleDateStrict(cell) !== null;
      const isNum = !isDate && Number.isFinite(parseFlexibleNumber(cell));
      if (isDate) dateCount += 1;
      else if (isNum) numericCount += 1;
      else textCount += 1;

      if (IGNORE_COL_RE.test(cell)) {
        aliasHits += 0.7;
        score += 12;
        continue;
      }

      let bestField = null;
      let bestFieldScore = 0;
      for (const field of MAPPING_FIELDS) {
        const fs = headerAliasScore(cell, field);
        if (fs > bestFieldScore) {
          bestFieldScore = fs;
          bestField = field;
        }
      }
      if (bestField && bestFieldScore >= 60) {
        aliasHits += 1;
        score += bestFieldScore === 100 ? 28 : 18;
        distinctFields.add(bestField);
      }
    }

    // Strongly favor multi-column text rows over single-cell banner titles
    if (nonEmpty.length === 1) score -= 45;
    if (nonEmpty.length >= 3) score += 10;
    score += distinctFields.size * 14;
    score += textCount * 3;
    score -= (dateCount + numericCount) * 14;

    // Bonus if the following row looks like actual transaction data (contains date or numbers)
    const nextRow = matrix[r + 1];
    if (nextRow) {
      let nextDataSignals = 0;
      for (const c of nextRow) {
        if (String(c ?? '').trim() === '') continue;
        if (parseFlexibleDateStrict(c) !== null || Number.isFinite(parseFlexibleNumber(c))) {
          nextDataSignals += 1;
        }
      }
      if (nextDataSignals >= 2) score += 18;
    }

    // Slight preference for earlier rows when scores tie
    score -= r * 0.4;

    if (score > bestScore) {
      bestScore = score;
      bestIdx = r;
    }
  }

  // Check if row 0 itself actually looks like data (headerless CSV!)
  const row0 = matrix[0] || [];
  let row0DataSignals = 0;
  for (const c of row0) {
    if (parseFlexibleDateStrict(c) !== null || Number.isFinite(parseFlexibleNumber(c))) {
      row0DataSignals += 1;
    }
  }
  const looksHeaderless = bestScore < 15 && row0DataSignals >= 2;
  if (looksHeaderless) {
    return { headerRowIndex: -1, confidence: 'medium', noHeaderDetected: true };
  }

  return {
    headerRowIndex: bestIdx,
    confidence: bestScore >= 70 ? 'high' : bestScore >= 30 ? 'medium' : 'low',
    noHeaderDetected: false,
  };
}

function buildUniqueHeaders(rawHeaders, colCount) {
  const headers = [];
  for (let i = 0; i < colCount; i += 1) {
    const label = String(rawHeaders?.[i] ?? '').trim();
    headers.push(label || `Column ${i + 1}`);
  }
  const seen = new Map();
  return headers.map((h) => {
    const count = seen.get(h) || 0;
    seen.set(h, count + 1);
    return count === 0 ? h : `${h} (${count + 1})`;
  });
}

function makeHeaderFingerprint(headers) {
  return headers
    .map((h) => String(h || '').trim().toLowerCase().replace(/\s+/g, ' '))
    .filter(Boolean)
    .sort()
    .join('|');
}

function profileColumns(dataRows, headers) {
  const sample = dataRows.slice(0, 45);
  return headers.map((header, colIdx) => {
    let nonEmpty = 0;
    let dateCount = 0;
    let numCount = 0;
    let currencyCount = 0;
    let intCount = 0;
    let textCount = 0;
    let totalLen = 0;
    const nums = [];
    const textVals = [];
    const uniqueText = new Set();

    for (const row of sample) {
      const raw = row?.[colIdx];
      const str = String(raw ?? '').trim();
      if (!str) continue;
      nonEmpty += 1;

      // When auto-profiling an unknown column, only treat integer Excel serials in 2010–2040
      // (40179..51137) as dates — ordinary totals like 42000 or 45000 with decimals stay numeric!
      const isLikelyDate =
        typeof raw === 'number'
          ? Number.isInteger(raw) && raw >= 40179 && raw <= 51137
          : parseFlexibleDateStrict(raw) !== null;
      if (isLikelyDate) {
        dateCount += 1;
        continue;
      }

      const n = parseFlexibleNumber(raw);
      if (Number.isFinite(n)) {
        numCount += 1;
        nums.push(n);
        if (Math.abs(n - Math.round(n)) < 1e-9) intCount += 1;
        if (/[₹$€£]|rs\.?|inr|usd|\/-/i.test(str)) currencyCount += 1;
        continue;
      }

      textCount += 1;
      totalLen += str.length;
      textVals.push(str);
      uniqueText.add(str.toLowerCase());
    }

    // Check if column is a sequential serial number (1, 2, 3, 4...)
    let isSequential = false;
    if (nums.length >= 3 && intCount === nums.length) {
      let stepOne = 0;
      for (let i = 1; i < nums.length; i += 1) {
        if (nums[i] - nums[i - 1] === 1) stepOne += 1;
      }
      isSequential = stepOne / (nums.length - 1) >= 0.75 && nums[0] >= 0 && nums[0] <= 10;
    }

    const sortedNums = nums.slice().sort((a, b) => Math.abs(a) - Math.abs(b));
    const medianAbs = sortedNums.length > 0 ? Math.abs(sortedNums[Math.floor(sortedNums.length / 2)]) : 0;

    return {
      colIdx,
      header,
      nonEmpty,
      dateRatio: nonEmpty ? dateCount / nonEmpty : 0,
      numRatio: nonEmpty ? numCount / nonEmpty : 0,
      currencyRatio: numCount ? currencyCount / numCount : 0,
      intRatio: numCount ? intCount / numCount : 0,
      textRatio: nonEmpty ? textCount / nonEmpty : 0,
      uniqueRatio: textCount ? uniqueText.size / textCount : 0,
      avgTextLen: textCount ? totalLen / textCount : 0,
      medianAbs,
      isSequential,
      nums,
    };
  });
}

/**
 * Checks whether colA * colB ≈ colC holds mathematically across sample rows!
 * Catches Qty × Unit Price = Total even when headers are completely cryptic.
 */
function findMultiplicativeTriple(dataRows, numericColIndices) {
  if (numericColIndices.length < 3) return null;
  const sample = dataRows.slice(0, 30);
  let best = null;
  let bestMatches = 0;

  for (let i = 0; i < numericColIndices.length; i += 1) {
    for (let j = i + 1; j < numericColIndices.length; j += 1) {
      for (let k = 0; k < numericColIndices.length; k += 1) {
        if (k === i || k === j) continue;
        const aIdx = numericColIndices[i];
        const bIdx = numericColIndices[j];
        const cIdx = numericColIndices[k];
        let checked = 0;
        let matches = 0;
        for (const row of sample) {
          const a = parseFlexibleNumber(row?.[aIdx]);
          const b = parseFlexibleNumber(row?.[bIdx]);
          const c = parseFlexibleNumber(row?.[cIdx]);
          if (!Number.isFinite(a) || !Number.isFinite(b) || !Number.isFinite(c)) continue;
          if (a === 0 || b === 0 || c === 0) continue;
          checked += 1;
          const tol = Math.max(1, Math.abs(c) * 0.02);
          if (Math.abs(a * b - c) <= tol) matches += 1;
        }
        if (checked >= 2 && matches / checked >= 0.7 && matches > bestMatches) {
          bestMatches = matches;
          best = { aIdx, bIdx, cIdx, matches, checked };
        }
      }
    }
  }
  return best;
}

/**
 * Header-only compatibility wrapper used by existing callers/tests.
 */
function guessMapping(headers) {
  return guessMappingSmart(headers, []).mapping;
}

/**
 * Content-aware smart mapper combining:
 * 1. Expanded English + Indian accounting header aliases
 * 2. Column data-type profiling (dates, numbers, currency, sequential S.No detection)
 * 3. Mathematical verification of Qty × Unit Price ≈ Total Price!
 */
function guessMappingSmart(headers, dataRows = []) {
  const mapping = {
    date: '',
    customer_name: '',
    item_name: '',
    quantity: '',
    unit_price: '',
    total_price: '',
    notes: '',
  };
  const confidence = {};
  const reasons = {};

  if (!headers || headers.length === 0) {
    return { mapping, confidence, reasons };
  }

  const profiles = profileColumns(dataRows, headers);
  const candidates = [];

  for (const field of MAPPING_FIELDS) {
    for (const prof of profiles) {
      let score = headerAliasScore(prof.header, field);
      let reason = score >= 60 ? 'header match' : '';

      if (dataRows.length > 0 && prof.nonEmpty > 0) {
        if (field === 'date') {
          if (prof.dateRatio >= 0.6) {
            score += 55;
            reason = reason ? `${reason} + dates` : 'date values';
          } else if (prof.textRatio > 0.7 && prof.dateRatio < 0.1) {
            score -= 45;
          }
        } else if (field === 'quantity') {
          if (prof.isSequential) {
            score -= 90;
          } else if (prof.numRatio >= 0.6 && prof.currencyRatio < 0.2) {
            score += 22;
            if (prof.intRatio >= 0.8) score += 12;
            if (prof.medianAbs > 0 && prof.medianAbs <= 200) score += 10;
            if (!reason) reason = 'small numeric values';
          } else if (prof.dateRatio >= 0.5 || prof.textRatio >= 0.75) {
            score -= 55;
          }
        } else if (field === 'unit_price' || field === 'total_price') {
          if (prof.isSequential) {
            score -= 90;
          } else if (prof.numRatio >= 0.6) {
            score += 22;
            if (prof.currencyRatio >= 0.25) score += 18;
            if (!reason) reason = prof.currencyRatio >= 0.25 ? 'currency values' : 'numeric values';
          } else if (prof.dateRatio >= 0.5 || prof.textRatio >= 0.75) {
            score -= 55;
          }
        } else if (field === 'customer_name') {
          if (prof.dateRatio >= 0.5 || prof.numRatio >= 0.65) {
            score -= 60;
          } else if (prof.textRatio >= 0.6) {
            score += 18;
            if (prof.uniqueRatio < 0.85 && prof.nonEmpty >= 4) score += 12;
            if (!reason) reason = 'repeating text values';
          }
        } else if (field === 'item_name') {
          if (prof.dateRatio >= 0.5 || prof.numRatio >= 0.65) {
            score -= 60;
          } else if (prof.textRatio >= 0.6) {
            score += 18;
            if (prof.avgTextLen >= 6) score += 8;
            if (!reason) reason = 'text descriptions';
          }
        } else if (field === 'notes') {
          if (prof.dateRatio >= 0.6) score -= 50;
        }
      }

      if (score >= 25) {
        candidates.push({ field, header: prof.header, colIdx: prof.colIdx, score, reason });
      }
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  const usedFields = new Set();
  const usedCols = new Set();

  for (const cand of candidates) {
    if (usedFields.has(cand.field) || usedCols.has(cand.colIdx)) continue;
    // Don't map weak guesses when data rows are absent
    if (dataRows.length === 0 && cand.score < 35) continue;
    mapping[cand.field] = cand.header;
    confidence[cand.field] = cand.score >= 95 ? 'high' : cand.score >= 55 ? 'medium' : 'low';
    reasons[cand.field] = cand.reason || 'detected';
    usedFields.add(cand.field);
    usedCols.add(cand.colIdx);
  }

  // Mathematical verification: if 3+ non-sequential numeric columns exist, check A * B ≈ C!
  const numericCols = profiles
    .filter((p) => p.numRatio >= 0.6 && !p.isSequential && !IGNORE_COL_RE.test(p.header))
    .map((p) => p.colIdx);
  const triple = dataRows.length >= 2 ? findMultiplicativeTriple(dataRows, numericCols) : null;
  if (triple) {
    const aHeader = headers[triple.aIdx];
    const bHeader = headers[triple.bIdx];
    const cHeader = headers[triple.cIdx];

    // If total_price wasn't confidently mapped to cHeader, promote cHeader when header doesn't disagree
    if (!mapping.total_price || headerAliasScore(mapping.total_price, 'total_price') < 60) {
      mapping.total_price = cHeader;
      confidence.total_price = 'high';
      reasons.total_price = 'qty × rate ≈ total verified';
    }

    // Decide which of (a, b) is qty vs unit_price if either is unmapped or weak
    const aProf = profiles[triple.aIdx];
    const bProf = profiles[triple.bIdx];
    const aLooksQty =
      headerAliasScore(aHeader, 'quantity') > headerAliasScore(aHeader, 'unit_price') ||
      (headerAliasScore(aHeader, 'quantity') === 0 &&
        headerAliasScore(bHeader, 'quantity') === 0 &&
        aProf.medianAbs <= bProf.medianAbs);
    const qtyH = aLooksQty ? aHeader : bHeader;
    const priceH = aLooksQty ? bHeader : aHeader;

    if (!mapping.quantity || (mapping.quantity === cHeader)) {
      mapping.quantity = qtyH;
      confidence.quantity = 'high';
      reasons.quantity = 'qty × rate ≈ total verified';
    }
    if (!mapping.unit_price || (mapping.unit_price === cHeader)) {
      mapping.unit_price = priceH;
      confidence.unit_price = 'high';
      reasons.unit_price = 'qty × rate ≈ total verified';
    }
  }

  return { mapping, confidence, reasons };
}

function isSummaryRow(row, idx) {
  const checks = [];
  if (idx.customer_name >= 0) checks.push(String(row[idx.customer_name] ?? '').trim());
  if (idx.item_name >= 0) checks.push(String(row[idx.item_name] ?? '').trim());
  if (checks.length === 0) {
    checks.push(...row.map((c) => String(c ?? '').trim()).filter(Boolean).slice(0, 2));
  }
  // Check primary text cells directly
  for (const val of checks) {
    if (val && SUMMARY_ROW_RE.test(val)) return val;
  }
  // Also catch rows where ONLY first cell says "Total" and item is blank
  const firstNonEmpty = row.map((c) => String(c ?? '').trim()).find(Boolean) || '';
  if (
    SUMMARY_ROW_RE.test(firstNonEmpty) &&
    (idx.item_name < 0 || !String(row[idx.item_name] ?? '').trim())
  ) {
    return firstNonEmpty;
  }
  return null;
}

function extractSheetTable(filePath, requestedSheetName = null, options = {}) {
  const { savedPresets = {} } = options;
  const { fileName, sheetNames, activeSheet, matrix, maxCols } = readWorkbookMatrix(
    filePath,
    requestedSheetName,
  );

  if (matrix.length === 0 || maxCols === 0) {
    return {
      filePath,
      fileName,
      sheetNames,
      activeSheet,
      headerRowIndex: 0,
      headerConfidence: 'low',
      maxHeaderRowOptions: 1,
      headers: [],
      sampleRows: [],
      rawTopRows: [],
      totalRows: 0,
      suggestedMapping: guessMapping([]),
      mappingConfidence: {},
      mappingReasons: {},
      detectedDateOrder: 'DMY',
      usedPreset: false,
      headerFingerprint: '',
      detectedFormat: 'tabular',
    };
  }

  const auto = detectHeaderRowIndex(matrix);
  let looksGrouped =
    typeof options.headerRowIndex !== 'number' && detectGroupedBlockFormat(matrix);
  // Check across other tabs too (in case Tab 1 is a summary/blank sheet or each tab has just a few visits!)
  let groupedTabCount = looksGrouped ? 1 : 0;
  if (typeof options.headerRowIndex !== 'number' && sheetNames.length > 1) {
    const { workbook } = readWorkbookAll(filePath);
    const combinedSample = matrix.slice(0, 20);
    for (const sName of sheetNames) {
      if (sName === activeSheet) continue;
      const other = readSingleWorksheetMatrix(workbook, sName);
      if (detectGroupedBlockFormat(other.matrix)) groupedTabCount += 1;
      combinedSample.push(...other.matrix.slice(0, 20));
    }
    if (!looksGrouped && (groupedTabCount >= 1 || detectGroupedBlockFormat(combinedSample))) {
      looksGrouped = true;
    }
  }
  const headerRowIndex =
    typeof options.headerRowIndex === 'number' &&
    options.headerRowIndex >= -1 &&
    options.headerRowIndex < matrix.length
      ? options.headerRowIndex
      : auto.headerRowIndex;

  const uniqueHeaders =
    headerRowIndex === -1
      ? buildUniqueHeaders([], maxCols)
      : buildUniqueHeaders(matrix[headerRowIndex], maxCols);

  const dataRows = headerRowIndex === -1 ? matrix : matrix.slice(headerRowIndex + 1);
  const fingerprint = makeHeaderFingerprint(uniqueHeaders);
  const saved = fingerprint && savedPresets ? savedPresets[fingerprint] : null;

  const smart = guessMappingSmart(uniqueHeaders, dataRows);
  let suggestedMapping = smart.mapping;
  let mappingConfidence = smart.confidence;
  let mappingReasons = smart.reasons;
  let usedPreset = false;

  if (saved && saved.mapping) {
    const validPresetMapping = { ...smart.mapping };
    let presetHits = 0;
    for (const field of MAPPING_FIELDS) {
      const col = saved.mapping[field];
      if (col === '' || (typeof col === 'string' && uniqueHeaders.includes(col))) {
        validPresetMapping[field] = col;
        if (col) {
          mappingConfidence[field] = 'high';
          mappingReasons[field] = 'remembered preset';
          presetHits += 1;
        }
      }
    }
    if (presetHits > 0) {
      suggestedMapping = validPresetMapping;
      usedPreset = true;
    }
  }

  const dateColIdx = suggestedMapping.date ? uniqueHeaders.indexOf(suggestedMapping.date) : -1;
  const detectedDateOrder = detectDateOrder(
    dataRows,
    dateColIdx,
    saved?.dateOrder || options.defaultDateOrder || 'DMY',
  );

  const sampleRows = dataRows.slice(0, 8).map((row) => {
    const obj = {};
    uniqueHeaders.forEach((h, i) => {
      obj[h] = row[i] == null ? '' : row[i];
    });
    return obj;
  });

  // Compact top 15 raw rows for optional AI Auto-Map & row-picker labels
  const rawTopRows = matrix.slice(0, 15).map((row, idx) => ({
    rowNumber: idx + 1,
    cells: row.map((c) => String(c ?? '').trim().slice(0, 60)),
  }));

  return {
    filePath,
    fileName,
    sheetNames,
    activeSheet,
    headerRowIndex,
    headerConfidence: typeof options.headerRowIndex === 'number' ? 'high' : auto.confidence,
    maxHeaderRowOptions: Math.min(matrix.length, 15),
    headers: uniqueHeaders,
    sampleRows,
    rawTopRows,
    totalRows: dataRows.length,
    suggestedMapping,
    mappingConfidence,
    mappingReasons,
    detectedDateOrder,
    usedPreset,
    headerFingerprint: fingerprint,
    defaultForwardFill: saved?.forwardFill !== undefined ? Boolean(saved.forwardFill) : true,
    defaultSkipTotals: saved?.skipTotals !== undefined ? Boolean(saved.skipTotals) : true,
    detectedFormat: looksGrouped ? 'grouped' : 'tabular',
    defaultAllSheets: sheetNames.length > 1 && looksGrouped,
  };
}

function mapSingleTabularMatrix(matrix, maxCols, mapping, options = {}) {
  const {
    dateOrder = 'DMY',
    headerRowIndex = 0,
    forwardFill = true,
    skipTotals = true,
  } = options;

  if (matrix.length === 0 || maxCols === 0) {
    return {
      headerFingerprint: '',
      records: [],
      skipped: 0,
      skippedBreakdown: { total: 0, headerRepeat: 0, blank: 0, invalidDate: 0 },
      warnings: [],
    };
  }

  const effectiveHeaderIdx =
    typeof headerRowIndex === 'number' && headerRowIndex >= -1 && headerRowIndex < matrix.length
      ? headerRowIndex
      : 0;

  const uniqueHeaders =
    effectiveHeaderIdx === -1
      ? buildUniqueHeaders([], maxCols)
      : buildUniqueHeaders(matrix[effectiveHeaderIdx], maxCols);

  const indexOf = (colName) => (colName ? uniqueHeaders.indexOf(colName) : -1);
  const idx = {
    date: indexOf(mapping.date),
    customer_name: indexOf(mapping.customer_name),
    item_name: indexOf(mapping.item_name),
    quantity: indexOf(mapping.quantity),
    unit_price: indexOf(mapping.unit_price),
    total_price: indexOf(mapping.total_price),
    notes: indexOf(mapping.notes),
  };

  const records = [];
  const skippedBreakdown = { total: 0, headerRepeat: 0, blank: 0, invalidDate: 0 };
  let skipped = 0;
  const warnings = [];

  let lastDate = null;
  let lastCustomer = null;
  const startRow = effectiveHeaderIdx === -1 ? 0 : effectiveHeaderIdx + 1;
  const todayFallback = getTodayYmd();

  for (let r = startRow; r < matrix.length; r += 1) {
    const row = matrix[r];
    if (!Array.isArray(row) || row.every((c) => String(c ?? '').trim() === '')) {
      continue;
    }

    if (effectiveHeaderIdx !== -1 && isRowTextHeaderLike(row)) {
      skipped += 1;
      skippedBreakdown.headerRepeat += 1;
      continue;
    }

    if (skipTotals) {
      const summaryHit = isSummaryRow(row, idx);
      if (summaryHit) {
        skipped += 1;
        skippedBreakdown.total += 1;
        if (warnings.length < 8) {
          warnings.push(`Row ${r + 1}: skipped summary row ("${summaryHit}")`);
        }
        continue;
      }
    }

    let rawCustomer = idx.customer_name >= 0 ? String(row[idx.customer_name] ?? '').trim() : '';
    const rawItem = idx.item_name >= 0 ? String(row[idx.item_name] ?? '').trim() : '';
    const rawDateCell = idx.date >= 0 ? row[idx.date] : '';
    const rawNotes = idx.notes >= 0 ? String(row[idx.notes] ?? '').trim() : '';

    let qty = idx.quantity >= 0 ? parseFlexibleNumber(row[idx.quantity]) : NaN;
    let unitPrice = idx.unit_price >= 0 ? parseFlexibleNumber(row[idx.unit_price]) : NaN;
    const totalRaw = idx.total_price >= 0 ? parseFlexibleNumber(row[idx.total_price]) : NaN;

    const hasNumericAmount =
      (Number.isFinite(totalRaw) && totalRaw !== 0) ||
      (Number.isFinite(unitPrice) && unitPrice !== 0);
    if (!rawItem && !rawCustomer && !hasNumericAmount) {
      skipped += 1;
      skippedBreakdown.blank += 1;
      continue;
    }

    let parsedDate = null;
    const dateIsBlank = rawDateCell == null || String(rawDateCell).trim() === '';
    if (idx.date >= 0 && !dateIsBlank) {
      parsedDate = parseFlexibleDateStrict(rawDateCell, dateOrder);
      if (!parsedDate) {
        if (!rawItem && !hasNumericAmount) {
          skipped += 1;
          skippedBreakdown.blank += 1;
          continue;
        }
        skipped += 1;
        skippedBreakdown.invalidDate += 1;
        if (warnings.length < 8) {
          warnings.push(`Row ${r + 1}: invalid date "${String(rawDateCell)}" — skipped`);
        }
        continue;
      }
      lastDate = parsedDate;
    } else if (forwardFill && lastDate) {
      parsedDate = lastDate;
    } else {
      parsedDate = todayFallback;
    }

    if (!rawCustomer && forwardFill && lastCustomer) {
      rawCustomer = lastCustomer;
    } else if (rawCustomer) {
      lastCustomer = rawCustomer;
    }

    const hasQty = Number.isFinite(qty) && qty > 0;
    const hasPrice = Number.isFinite(unitPrice) && unitPrice >= 0;
    const hasTotal = Number.isFinite(totalRaw) && totalRaw >= 0;

    if (!hasQty && hasPrice && unitPrice > 0 && hasTotal && totalRaw > 0) {
      qty = totalRaw / unitPrice;
    } else if (!hasQty) {
      qty = 1;
    }

    if (!hasPrice && hasTotal && qty > 0) {
      unitPrice = totalRaw / qty;
    } else if (!hasPrice) {
      unitPrice = 0;
    }

    const quantity = roundQty(qty);
    const unit_price = roundMoney(unitPrice);
    const total_price = roundMoney(quantity * unit_price);

    records.push({
      date: parsedDate,
      customer_name: rawCustomer || 'Walk-in Customer',
      item_name: rawItem || 'Imported Item',
      quantity,
      unit_price,
      total_price,
      notes: rawNotes,
    });
  }

  return {
    headerFingerprint: makeHeaderFingerprint(uniqueHeaders),
    records,
    skipped,
    skippedBreakdown,
    warnings,
  };
}

function buildMappedRecords(filePath, sheetName, mapping, options = {}) {
  const {
    dateOrder = 'DMY',
    headerRowIndex = 0,
    forwardFill = true,
    skipTotals = true,
    maxPreview = null,
    importMode = 'tabular',
    amountIsLineTotal = true,
    allSheets = false,
  } = options;

  const { workbook, sheetNames } = readWorkbookAll(filePath);
  const targetSheets = allSheets
    ? sheetNames
    : [sheetName && sheetNames.includes(sheetName) ? sheetName : sheetNames[0]];

  const allRecords = [];
  const allWarnings = [];
  const sheetBreakdown = [];
  const extractedCustomerProfiles = {};
  const skippedBreakdown = { total: 0, headerRepeat: 0, blank: 0, invalidDate: 0 };
  let totalSkipped = 0;
  let totalVisits = 0;
  let lastFingerprint = '';

  for (const sName of targetSheets) {
    const { matrix, maxCols } = readSingleWorksheetMatrix(workbook, sName);
    if (matrix.length === 0 || maxCols === 0) continue;

    let res;
    if (importMode === 'grouped') {
      res = parseGroupedLedgerMatrix(matrix, {
        amountIsLineTotal,
        maxPreview,
        learnedHints: options.learnedHints || null,
      });
      totalVisits += res.visitsCount || 0;
      if (res.customerProfiles && typeof res.customerProfiles === 'object') {
        for (const [k, p] of Object.entries(res.customerProfiles)) {
          const prev = extractedCustomerProfiles[k];
          if (!prev) {
            extractedCustomerProfiles[k] = { ...p };
          } else {
            if (!prev.address && p.address) prev.address = p.address;
            if (!prev.referencePerson && p.referencePerson) prev.referencePerson = p.referencePerson;
            if (p.pendingAmount > 0) prev.pendingAmount = p.pendingAmount;
            if (p.extraAmount > 0) prev.extraAmount = p.extraAmount;
          }
        }
      }
    } else {
      // When importing all tabs in Standard Table mode, auto-detect header/mapping if this tab's headers differ
      let sheetHeaderIdx = headerRowIndex;
      let sheetMapping = mapping;
      if (allSheets && targetSheets.length > 1) {
        const chosenIdx =
          typeof headerRowIndex === 'number' && headerRowIndex >= 0 && headerRowIndex < matrix.length
            ? headerRowIndex
            : 0;
        const candidateHeaders = buildUniqueHeaders(matrix[chosenIdx], maxCols);
        const mappedCount = Object.values(mapping || {}).filter(
          (v) => v && candidateHeaders.includes(v),
        ).length;
        if (mappedCount < 2) {
          const autoHdr = detectHeaderRowIndex(matrix);
          sheetHeaderIdx = autoHdr.headerRowIndex;
          const hdrs =
            sheetHeaderIdx === -1
              ? buildUniqueHeaders([], maxCols)
              : buildUniqueHeaders(matrix[sheetHeaderIdx], maxCols);
          const dataRows = sheetHeaderIdx === -1 ? matrix : matrix.slice(sheetHeaderIdx + 1);
          sheetMapping = guessMappingSmart(hdrs, dataRows).mapping;
        }
      }
      res = mapSingleTabularMatrix(matrix, maxCols, sheetMapping, {
        dateOrder,
        headerRowIndex: sheetHeaderIdx,
        forwardFill,
        skipTotals,
      });
      if (res.headerFingerprint) lastFingerprint = res.headerFingerprint;
    }

    if (res.records.length > 0) {
      const sheetSum = roundMoney(res.records.reduce((s, r) => s + (r.total_price || 0), 0));
      sheetBreakdown.push({
        sheetName: sName,
        visitsCount: res.visitsCount || 0,
        recordCount: res.records.length,
        totalAmount: sheetSum,
      });
    }

    for (const r of res.records) allRecords.push(r);
    totalSkipped += res.skipped || 0;
    skippedBreakdown.total += res.skippedBreakdown?.total || 0;
    skippedBreakdown.headerRepeat += res.skippedBreakdown?.headerRepeat || 0;
    skippedBreakdown.blank += res.skippedBreakdown?.blank || 0;
    skippedBreakdown.invalidDate += res.skippedBreakdown?.invalidDate || 0;

    for (const w of res.warnings || []) {
      if (allWarnings.length < 15) {
        allWarnings.push(targetSheets.length > 1 ? `[${sName}] ${w}` : w);
      }
    }
  }

  return {
    activeSheet: allSheets ? `ALL (${targetSheets.length} tabs)` : targetSheets[0],
    headerFingerprint: lastFingerprint,
    visitsCount: totalVisits,
    sheetBreakdown,
    customerProfiles: extractedCustomerProfiles,
    records: allRecords,
    previewRows:
      typeof maxPreview === 'number' ? allRecords.slice(0, maxPreview) : allRecords.slice(0, 12),
    skipped: totalSkipped,
    skippedBreakdown,
    warnings: allWarnings,
  };
}

module.exports = {
  MAPPING_FIELDS,
  guessMapping,
  guessMappingSmart,
  detectHeaderRowIndex,
  detectDateOrder,
  parseFlexibleDateStrict,
  parseFlexibleDate,
  parseFlexibleNumber,
  makeHeaderFingerprint,
  extractSheetTable,
  buildMappedRecords,
};
