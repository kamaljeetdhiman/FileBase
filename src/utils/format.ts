import type {
  CurrencyCode,
  CustomerProfile,
  CustomerSummaryRow,
  DatePreset,
  LedgerRecord,
  MonthlySummaryRow,
} from '../types';

export function getTodayIso(): string {
  const now = new Date();
  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  ].join('-');
}

export function getCurrencySymbol(currency: CurrencyCode): string {
  return currency === 'USD' ? '$' : '₹';
}

export function formatCurrency(value: number, currency: CurrencyCode): string {
  const safe = Number.isFinite(value) ? value : 0;
  const locale = currency === 'USD' ? 'en-US' : 'en-IN';
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe);
}

export function formatQuantity(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat('en-IN', {
    maximumFractionDigits: 4,
  }).format(safe);
}

export function formatDisplayDate(isoDate: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate || '—';
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatRelativeTime(isoTimestamp: string | null, nowMs = Date.now()): string {
  if (!isoTimestamp) return 'Never';
  const ts = Date.parse(isoTimestamp);
  if (Number.isNaN(ts)) return 'Recently';
  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (diffSec < 15) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const dt = new Date(ts);
  return dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
}

export function getPresetDateRange(preset: DatePreset): { start: string; end: string } | null {
  const today = new Date();
  const toIso = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  if (preset === 'today') {
    const s = toIso(today);
    return { start: s, end: s };
  }
  if (preset === 'week') {
    const d = new Date(today);
    const day = d.getDay(); // 0 = Sun, 1 = Mon
    const diffToMonday = day === 0 ? -6 : 1 - day;
    d.setDate(d.getDate() + diffToMonday);
    return { start: toIso(d), end: toIso(today) };
  }
  if (preset === 'month') {
    const first = new Date(today.getFullYear(), today.getMonth(), 1);
    return { start: toIso(first), end: toIso(today) };
  }
  return null;
}

export function roundMoney(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

const PENDING_BEFORE_NUM_RE =
  /\b(?:pending|pendi|pend|pnd|due|bal(?:ance)?|baaki|baki|unpaid)\s*[:=\-]?\s*(?:rs\.?|inr|₹)?\s*(\d+(?:\.\d+)?)/i;
const NUM_BEFORE_PENDING_RE =
  /(?:rs\.?|inr|₹)?\s*(\d+(?:\.\d+)?)\s*(?:\/-)?\s*(?:pending|pendi|pend|pnd|due|bal(?:ance)?|baaki|baki|unpaid)\b/i;
const EXTRA_BEFORE_NUM_RE =
  /\b(?:extra|ext|advance|adv|overpaid|credit)\s*[:=\-]?\s*(?:rs\.?|inr|₹)?\s*(\d+(?:\.\d+)?)/i;
const NUM_BEFORE_EXTRA_RE =
  /(?:rs\.?|inr|₹)?\s*(\d+(?:\.\d+)?)\s*(?:\/-)?\s*(?:extra|ext|advance|adv|overpaid|credit)\b/i;
const PENDING_WORD_RE = /\b(?:pending|pendi|pend|pnd|due|unpaid|baaki|baki)\b/i;

/**
 * Parses pending / extra amounts directly from a single transaction's notes text.
 * Used so pending/extra badges appear ONLY on the exact visit date where written.
 */
export function extractNoteBalances(notes: string | null | undefined): {
  pendingAmount: number;
  extraAmount: number;
  hasPendingWord: boolean;
} {
  const str = String(notes ?? '').trim().replace(/\s+/g, ' ');
  if (!str) return { pendingAmount: 0, extraAmount: 0, hasPendingWord: false };

  let pendingAmount = 0;
  let extraAmount = 0;

  const pm = str.match(PENDING_BEFORE_NUM_RE) || str.match(NUM_BEFORE_PENDING_RE);
  if (pm) {
    const val = Number(pm[1]);
    if (Number.isFinite(val) && val > 0) pendingAmount = roundMoney(val);
  }

  const em = str.match(EXTRA_BEFORE_NUM_RE) || str.match(NUM_BEFORE_EXTRA_RE);
  if (em) {
    const val = Number(em[1]);
    if (Number.isFinite(val) && val > 0) extraAmount = roundMoney(val);
  }

  return {
    pendingAmount,
    extraAmount,
    hasPendingWord: pendingAmount > 0 || PENDING_WORD_RE.test(str),
  };
}

export function makeVisitGroupKey(date: string, customerName: string): string {
  return `${date || 'Unknown'}||${(customerName || 'Walk-in Customer').trim().toLowerCase()}`;
}

export function buildCustomerSummary(
  records: LedgerRecord[],
  customerProfiles: Record<string, CustomerProfile> = {},
): CustomerSummaryRow[] {
  const map = new Map<string, CustomerSummaryRow>();
  for (const r of records) {
    const key = (r.customer_name || 'Walk-in Customer').trim();
    const normKey = key.toLowerCase();
    const existing = map.get(normKey);
    const profile = customerProfiles[normKey];
    const noteBal = extractNoteBalances(r.notes);

    if (!existing) {
      map.set(normKey, {
        customerName: key,
        address: profile?.address || '',
        referencePerson: profile?.referencePerson || '',
        pendingAmount: profile?.pendingAmount || 0,
        extraAmount: profile?.extraAmount || 0,
        pendingDate: noteBal.hasPendingWord ? r.date || null : null,
        extraDate: noteBal.extraAmount > 0 ? r.date || null : null,
        hasPendingNote: noteBal.hasPendingWord,
        totalTransactions: 1,
        totalQuantity: r.quantity || 0,
        totalAmount: r.total_price || 0,
        lastTransactionDate: r.date || '',
      });
    } else {
      existing.totalTransactions += 1;
      existing.totalQuantity += r.quantity || 0;
      existing.totalAmount = roundMoney(existing.totalAmount + (r.total_price || 0));
      if (r.date && r.date > existing.lastTransactionDate) {
        existing.lastTransactionDate = r.date;
      }
      if (noteBal.hasPendingWord) {
        existing.hasPendingNote = true;
        if (r.date && (!existing.pendingDate || r.date > existing.pendingDate)) {
          existing.pendingDate = r.date;
        }
      }
      if (noteBal.extraAmount > 0) {
        if (r.date && (!existing.extraDate || r.date > existing.extraDate)) {
          existing.extraDate = r.date;
        }
      }
    }
  }
  // Also include customers who only have saved profile metadata (address / pending / extra)
  for (const [normKey, profile] of Object.entries(customerProfiles || {})) {
    if (!profile || !profile.name) continue;
    if (!map.has(normKey)) {
      map.set(normKey, {
        customerName: profile.name,
        address: profile.address || '',
        referencePerson: profile.referencePerson || '',
        pendingAmount: profile.pendingAmount || 0,
        extraAmount: profile.extraAmount || 0,
        pendingDate: null,
        extraDate: null,
        hasPendingNote: false,
        totalTransactions: 0,
        totalQuantity: 0,
        totalAmount: 0,
        lastTransactionDate: '',
      });
    }
  }
  return Array.from(map.values()).sort((a, b) => b.totalAmount - a.totalAmount);
}

export function extractUniqueSorted(records: LedgerRecord[], field: 'customer_name' | 'item_name'): string[] {
  const seen = new Map<string, { label: string; count: number; lastDate: string }>();
  for (const r of records) {
    const raw = (r[field] || '').trim();
    if (!raw) continue;
    const key = raw.toLowerCase();
    const prev = seen.get(key);
    if (!prev) {
      seen.set(key, { label: raw, count: 1, lastDate: r.date || '' });
    } else {
      prev.count += 1;
      if (r.date && r.date > prev.lastDate) prev.lastDate = r.date;
    }
  }
  return Array.from(seen.values())
    .sort((a, b) => b.count - a.count || b.lastDate.localeCompare(a.lastDate) || a.label.localeCompare(b.label))
    .map((entry) => entry.label);
}

export function formatCompactCurrency(value: number, currency: CurrencyCode): string {
  const safe = Number.isFinite(value) ? value : 0;
  const sym = getCurrencySymbol(currency);
  const abs = Math.abs(safe);
  const sign = safe < 0 ? '-' : '';
  if (currency === 'INR') {
    if (abs >= 1e7) return `${sign}${sym}${(abs / 1e7).toFixed(abs >= 1e8 ? 1 : 2)}Cr`;
    if (abs >= 1e5) return `${sign}${sym}${(abs / 1e5).toFixed(abs >= 1e6 ? 1 : 2)}L`;
    if (abs >= 1e3) return `${sign}${sym}${(abs / 1e3).toFixed(abs >= 1e4 ? 1 : 1)}k`;
    return `${sign}${sym}${Math.round(abs)}`;
  }
  if (abs >= 1e6) return `${sign}${sym}${(abs / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `${sign}${sym}${(abs / 1e3).toFixed(1)}k`;
  return `${sign}${sym}${Math.round(abs)}`;
}

export function getMonthLabel(monthKey: string, short = false): string {
  if (!/^\d{4}-\d{2}$/.test(monthKey)) return monthKey;
  const [y, m] = monthKey.split('-').map(Number);
  const dt = new Date(y, m - 1, 1);
  if (short) {
    const mon = dt.toLocaleDateString('en-IN', { month: 'short' });
    return `${mon} '${String(y).slice(2)}`;
  }
  return dt.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
}

function getPreviousMonthKey(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  const prev = new Date(y, m - 2, 1);
  return `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, '0')}`;
}

export function buildMonthlySummary(records: LedgerRecord[]): MonthlySummaryRow[] {
  const map = new Map<
    string,
    {
      totalTransactions: number;
      totalQuantity: number;
      totalAmount: number;
      customers: Set<string>;
    }
  >();

  for (const r of records) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(r.date)) continue;
    const monthKey = r.date.slice(0, 7);
    const custKey = (r.customer_name || 'Walk-in Customer').trim().toLowerCase();
    const existing = map.get(monthKey);
    if (!existing) {
      map.set(monthKey, {
        totalTransactions: 1,
        totalQuantity: r.quantity || 0,
        totalAmount: r.total_price || 0,
        customers: new Set([custKey]),
      });
    } else {
      existing.totalTransactions += 1;
      existing.totalQuantity += r.quantity || 0;
      existing.totalAmount = roundMoney(existing.totalAmount + (r.total_price || 0));
      existing.customers.add(custKey);
    }
  }

  const rows: MonthlySummaryRow[] = Array.from(map.entries())
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([monthKey, stats]) => {
      const [y, m] = monthKey.split('-').map(Number);
      const lastDay = new Date(y, m, 0).getDate();
      const prevStats = map.get(getPreviousMonthKey(monthKey));
      const momChangePct =
        prevStats && prevStats.totalAmount > 0
          ? Math.round(((stats.totalAmount - prevStats.totalAmount) / prevStats.totalAmount) * 1000) / 10
          : null;

      return {
        monthKey,
        year: String(y),
        label: getMonthLabel(monthKey, false),
        shortLabel: getMonthLabel(monthKey, true),
        startDate: `${monthKey}-01`,
        endDate: `${monthKey}-${String(lastDay).padStart(2, '0')}`,
        totalTransactions: stats.totalTransactions,
        totalQuantity: stats.totalQuantity,
        totalAmount: roundMoney(stats.totalAmount),
        avgBill:
          stats.totalTransactions > 0 ? roundMoney(stats.totalAmount / stats.totalTransactions) : 0,
        uniqueCustomers: stats.customers.size,
        momChangePct,
      };
    });

  return rows;
}
