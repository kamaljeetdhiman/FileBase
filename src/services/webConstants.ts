import type { LedgerRecord } from '../types';

export const SHEET_HEADERS = [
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

export const CUSTOMERS_TAB_NAME = 'Customers';
export const CUSTOMER_SHEET_HEADERS = [
  'Customer Name',
  'Address / Location',
  'Reference Person',
  'Pending Amount',
  'Extra Given',
  'Updated At',
];

export const DEFAULT_SHEET_TITLE = 'Business Ledger';
export const DEFAULT_TAB_NAME = 'Ledger';

export const GOOGLE_SCOPES = [
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/drive.file',
  'openid',
  'email',
].join(' ');

export const MONTH_TAB_NAMES = [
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

export function roundMoney(num: number | string | null | undefined): number {
  const n = Number(num);
  if (!Number.isFinite(n)) return 0;
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function roundQty(num: number | string | null | undefined): number {
  const n = Number(num);
  if (!Number.isFinite(n)) return 0;
  return Math.round((n + Number.EPSILON) * 10000) / 10000;
}

export function sanitizeSheetText(value: unknown): string {
  const str = value == null ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

export function unsanitizeSheetText(value: unknown): string {
  if (value == null) return '';
  return String(value);
}

export function parseSpreadsheetInput(
  input: string | null | undefined,
): { spreadsheetId: string; gid: number | null } | null {
  if (!input || typeof input !== 'string') return null;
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
  if (/^[a-zA-Z0-9_-]{15,}$/.test(trimmed)) {
    return { spreadsheetId: trimmed, gid: null };
  }
  return null;
}

export function buildSheetUrl(
  spreadsheetId: string | null | undefined,
  numericSheetId: number | null = null,
): string | null {
  if (!spreadsheetId) return null;
  const base = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(spreadsheetId)}/edit`;
  return typeof numericSheetId === 'number' ? `${base}#gid=${numericSheetId}` : base;
}

export function getMonthTabName(isoDate: string | null | undefined): string {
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

export function isMonthlyTabName(tabName: string | null | undefined): boolean {
  return MONTHLY_TAB_RE.test(String(tabName || '').trim());
}

export function compareMonthTabNames(a: string, b: string): number {
  const ma = String(a).toLowerCase().match(MONTHLY_TAB_RE);
  const mb = String(b).toLowerCase().match(MONTHLY_TAB_RE);
  if (!ma || !mb) return String(a).localeCompare(String(b));
  const ya = Number(ma[2]);
  const yb = Number(mb[2]);
  if (ya !== yb) return ya - yb;
  return MONTH_TAB_NAMES.indexOf(ma[1]) - MONTH_TAB_NAMES.indexOf(mb[1]);
}

export function formatShortClinicDate(isoDate: string | null | undefined): string {
  const m = String(isoDate || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return String(isoDate || '');
  return `${Number(m[3])}.${Number(m[2])}.${m[1].slice(2)}`;
}

export function quoteTab(tabName: string | null | undefined): string {
  const safe = String(tabName || DEFAULT_TAB_NAME).replace(/'/g, "''");
  return `'${safe}'`;
}

export function recordSemanticEqual(a: LedgerRecord | undefined, b: LedgerRecord | undefined): boolean {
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

function pickNewerRecord(local: LedgerRecord, remote: LedgerRecord): LedgerRecord {
  const lt = Date.parse(local.updated_at || '') || 0;
  const rt = Date.parse(remote.updated_at || '') || 0;
  return rt > lt ? remote : local;
}

export interface MergeStats {
  addedFromRemote: number;
  updatedFromRemote: number;
  deletedFromRemote: number;
  keptLocal: number;
  conflicts: number;
}

/**
 * Browser-side port of Electron's deterministic 3-way merge keyed by record `id`.
 * Keeps concurrent additions/edits across desktop, web, and Google Sheets intact.
 */
export function threeWayMergeRecords(
  baseRecords: LedgerRecord[] | null,
  localRecords: LedgerRecord[],
  remoteRecords: LedgerRecord[],
): { merged: LedgerRecord[]; stats: MergeStats } {
  const hasBase = Array.isArray(baseRecords);
  const baseMap = new Map<string, LedgerRecord>();
  if (hasBase) {
    for (const r of baseRecords) {
      if (r && r.id) baseMap.set(r.id, r);
    }
  }
  const localMap = new Map<string, LedgerRecord>();
  for (const r of localRecords) {
    if (r && r.id) localMap.set(r.id, r);
  }
  const remoteMap = new Map<string, LedgerRecord>();
  for (const r of remoteRecords) {
    if (r && r.id) remoteMap.set(r.id, r);
  }

  const allIds: string[] = [];
  const seen = new Set<string>();
  for (const r of localRecords) {
    if (r?.id && !seen.has(r.id)) {
      seen.add(r.id);
      allIds.push(r.id);
    }
  }
  for (const r of remoteRecords) {
    if (r?.id && !seen.has(r.id)) {
      seen.add(r.id);
      allIds.push(r.id);
    }
  }

  const merged: LedgerRecord[] = [];
  const stats: MergeStats = {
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
        if (recordSemanticEqual(local, base)) {
          stats.deletedFromRemote += 1;
        } else {
          merged.push(local);
          stats.conflicts += 1;
        }
        continue;
      }

      if (base && !local && remote) {
        if (!recordSemanticEqual(remote, base)) {
          merged.push(remote);
          stats.conflicts += 1;
        }
        continue;
      }
    }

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
