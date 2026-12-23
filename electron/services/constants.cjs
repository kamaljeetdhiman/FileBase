'use strict';

const SHEET_HEADERS = [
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

const CUSTOMERS_TAB_NAME = 'Customers';
const CUSTOMER_SHEET_HEADERS = [
  'Customer Name',
  'Address / Location',
  'Reference Person',
  'Pending Amount',
  'Extra Given',
  'Updated At',
];

const DEFAULT_SHEET_TITLE = 'Business Ledger';
const DEFAULT_TAB_NAME = 'Ledger';

const GOOGLE_SCOPES = [
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/drive.file',
  'openid',
  'email',
];

const DEFAULT_SETTINGS = {
  sheetId: null,
  sheetTitle: null,
  sheetTabName: DEFAULT_TAB_NAME,
  numericSheetId: null,
  currency: 'INR', // 'INR' | 'USD'
  theme: 'light', // 'light' | 'dark'
  writeFormula: true, // true => =E2*F2 (or =SUM visit totals in clinic layout)
  sheetLayout: 'clinic', // 'clinic' | 'standard'
  onboardingDismissed: false,
  importPresets: {}, // headerFingerprint -> { mapping, dateOrder, forwardFill, skipTotals }
};

const ALLOWED_EXTERNAL_PREFIXES = [
  'https://docs.google.com/spreadsheets/',
  'https://accounts.google.com/',
  'https://console.cloud.google.com/',
  'https://aistudio.google.com/',
];

/**
 * Extracts a Google Sheet ID (and optional gid) from either a full Google Sheets URL
 * or a raw spreadsheet ID string.
 */
function parseSpreadsheetInput(input) {
  if (!input || typeof input !== 'string') {
    return null;
  }
  const trimmed = input.trim();
  if (!trimmed) return null;

  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]{15,})/);
  if (urlMatch) {
    const gidMatch = trimmed.match(/[#?&]gid=(\d+)/);
    return {
      spreadsheetId: urlMatch[1],
      gid: gidMatch ? Number(gidMatch[1]) : null,
    };
  }

  // Raw spreadsheet ID (Google IDs are typically 44 chars, allow 15+ safe chars)
  if (/^[a-zA-Z0-9_-]{15,}$/.test(trimmed)) {
    return { spreadsheetId: trimmed, gid: null };
  }

  return null;
}

function buildSheetUrl(spreadsheetId, numericSheetId = null) {
  if (!spreadsheetId) return null;
  const base = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(spreadsheetId)}/edit`;
  return typeof numericSheetId === 'number' ? `${base}#gid=${numericSheetId}` : base;
}

function isAllowedExternalUrl(url) {
  if (typeof url !== 'string') return false;
  return ALLOWED_EXTERNAL_PREFIXES.some((prefix) => url.startsWith(prefix));
}

/**
 * Prevents Google Sheets USER_ENTERED formula injection on free-text columns.
 */
function sanitizeSheetText(value) {
  const str = value == null ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

/**
 * Strips leading defensive apostrophe when reading back if present.
 */
function unsanitizeSheetText(value) {
  if (value == null) return '';
  return String(value);
}

function roundMoney(num) {
  const n = Number(num);
  if (!Number.isFinite(n)) return 0;
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function roundQty(num) {
  const n = Number(num);
  if (!Number.isFinite(n)) return 0;
  return Math.round((n + Number.EPSILON) * 10000) / 10000;
}

const MONTH_TAB_NAMES = [
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
];

const MONTHLY_TAB_RE =
  /^(january|february|march|april|may|june|july|august|september|october|november|december)(\d{4})$/i;

/**
 * Converts YYYY-MM-DD (or YYYY-MM) to a lowercase Google Sheet tab name like "july2026".
 */
function getMonthTabName(isoDate) {
  const str = String(isoDate || '').trim();
  const match = str.match(/^(\d{4})-(\d{2})/);
  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]);
    if (month >= 1 && month <= 12 && year >= 1900 && year <= 2200) {
      return `${MONTH_TAB_NAMES[month - 1]}${year}`;
    }
  }
  const now = new Date();
  return `${MONTH_TAB_NAMES[now.getMonth()]}${now.getFullYear()}`;
}

function isMonthlyTabName(tabName) {
  return MONTHLY_TAB_RE.test(String(tabName || '').trim());
}

/**
 * Sort comparator for tab names like "january2026" -> "february2026" -> ... -> "december2026".
 */
function compareMonthTabNames(a, b) {
  const ma = String(a).toLowerCase().match(MONTHLY_TAB_RE);
  const mb = String(b).toLowerCase().match(MONTHLY_TAB_RE);
  if (!ma || !mb) return String(a).localeCompare(String(b));
  const ya = Number(ma[2]);
  const yb = Number(mb[2]);
  if (ya !== yb) return ya - yb;
  return MONTH_TAB_NAMES.indexOf(ma[1]) - MONTH_TAB_NAMES.indexOf(mb[1]);
}

module.exports = {
  SHEET_HEADERS,
  CUSTOMERS_TAB_NAME,
  CUSTOMER_SHEET_HEADERS,
  DEFAULT_SHEET_TITLE,
  DEFAULT_TAB_NAME,
  GOOGLE_SCOPES,
  DEFAULT_SETTINGS,
  MONTH_TAB_NAMES,
  getMonthTabName,
  isMonthlyTabName,
  compareMonthTabNames,
  parseSpreadsheetInput,
  buildSheetUrl,
  isAllowedExternalUrl,
  sanitizeSheetText,
  unsanitizeSheetText,
  roundMoney,
  roundQty,
};
