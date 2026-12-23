import type { LedgerRecord } from '../types';
import { roundMoney, roundQty } from './webConstants';

const STATUS_WORD_RE =
  /\b(pending|pendi|pend|pnd|paid|unpaid|extra|ext|forw(ard)?|fwd|bal(ance)?|due|advance|adv|cash|upi|online|baaki|baki|overpaid|credit)\b/i;

const PENDING_BEFORE_NUM_RE =
  /\b(?:pending|pendi|pend|pnd|due|bal(?:ance)?|baaki|baki|unpaid)\s*[:=\-]?\s*(?:rs\.?|inr|₹)?\s*(\d+(?:\.\d+)?)/i;
const NUM_BEFORE_PENDING_RE =
  /(?:rs\.?|inr|₹)?\s*(\d+(?:\.\d+)?)\s*(?:\/-)?\s*(?:pending|pendi|pend|pnd|due|bal(?:ance)?|baaki|baki|unpaid)\b/i;
const EXTRA_BEFORE_NUM_RE =
  /\b(?:extra|ext|advance|adv|overpaid|credit)\s*[:=\-]?\s*(?:rs\.?|inr|₹)?\s*(\d+(?:\.\d+)?)/i;
const NUM_BEFORE_EXTRA_RE =
  /(?:rs\.?|inr|₹)?\s*(\d+(?:\.\d+)?)\s*(?:\/-)?\s*(?:extra|ext|advance|adv|overpaid|credit)\b/i;
const PHONE_RE = /^(?:\+?\d[\d\s\-]{6,13}\d)$/;

const REF_PREFIX_RE =
  /^(?:ref(?:erred\s+by|\.)?|c\/o|s\/o|w\/o|d\/o|via|through|thru|from)\s*[:\-]?\s*(.+)$/i;
const PERSON_HINT_RE =
  /\b(?:dr\.?|mr\.?|mrs\.?|ms\.?|sh\.?|smt\.?|ji|uncle|aunty|aunt|bhai|bhabhi|brother|sister|friend|frnd|chacha|mama|fufa|masi|massi|wife|husband|son|daughter|mother|father|sharma|verma|singh|kaur|kumar|kumari|gupta|agarwal|aggarwal|jain|bansal|garg|mittal|goyal|sethi|malhotra|kapoor|arora|bhatia|mehta|patel|yadav|chauhan|thakur|joshi|tiwari|mishra|pandey|dubey|gill|sandhu|sidhu|dhillon|brar|mann|grewal|saini|rana|dhiman|bajaj|chopra|tandon|khurana|nair|reddy|rao|das|roy)\b/i;
const LOCATION_HINT_RE =
  /\b(?:sector|sec\.?|phase|nagar|colony|town|enclave|vihar|road|rd\.?|street|st\.?|gali|mohalla|bazar|bazaar|market|mkt\.?|chowk|village|vill\.?|v\.p\.o\.?|pind|ward|h\.?\s*no\.?|house|plot|flat|distt?\.?|tehsil|city|area|near|opp\.?|extension|extn\.?|park|garden|heights|complex|plaza|rajpura|patiala|mohali|chandigarh|chd|panchkula|punchkula|pkl|pinjore|kalka|zirakpur|kharar|kurali|morinda|landran|sohana|nayagaon|dhanas|manimajra|ambala|ludhiana|ldh|jalandhar|jal|amritsar|asr|bathinda|bhatinda|sangrur|dhuri|malerkotla|barnala|mansa|nabha|sirhind|fatehgarh|khanna|bassi|chunni|derabassi|dera\s+bassi|lalru|dappar|banur|banoor|shambu|shambhu|ghanaur|samana|patran|ropar|rupnagar|anandpur|nangal|moga|firozpur|ferozepur|faridkot|muktsar|fazilka|abohar|hoshiarpur|pathankot|gurdaspur|kapurthala|phagwara|nawanshahr|banga|delhi|ncr|noida|ghaziabad|faridabad|gurgaon|gurugram|jaipur|hisar|kaithal|jind|bhiwani|sirsa|fatehabad|rewari|sonipat|sonepat|jhajjar|palwal|karnal|panipat|kurukshetra|yamunanagar|rohtak|bareilly|meerut|agra|jammu|srinagar|shimla|baddi|nalagarh|solan|una|hamirpur|kangra|mandi|kullu|manali|bilaspur|paonta|mumbai|pune|bangalore|bengaluru|hyderabad|kolkata|chennai|ahmedabad|surat|lucknow|kanpur|dehradun|haridwar|indore|bhopal|punjab|haryana|himachal|up|hp|rj|dl|hr|pb)\b/i;

export interface ExtractedCustomerProfile {
  name: string;
  address: string;
  referencePerson: string;
  pendingAmount: number;
  extraAmount: number;
}

function extractBalanceAmountsFromText(rawText: unknown): {
  pendingAmount: number;
  extraAmount: number;
} {
  const str = String(rawText ?? '').trim().replace(/\s+/g, ' ');
  let pendingAmount = 0;
  let extraAmount = 0;
  if (!str) return { pendingAmount, extraAmount };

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
  return { pendingAmount, extraAmount };
}

function parsePlainMoney(raw: unknown): number | null {
  if (typeof raw === 'number') return Number.isFinite(raw) && raw >= 0 ? raw : null;
  if (raw == null || raw === '') return null;
  const cleaned = String(raw)
    .trim()
    .replace(/[₹$,]/g, '')
    .replace(/\/-\s*$/, '')
    .replace(/^(rs\.?|inr)\s*/i, '')
    .trim();
  if (!cleaned || !/^\d+(?:\.\d+)?$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function isValidYmd(y: number, m: number, d: number): boolean {
  if (y < 1990 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function formatYmd(y: number, m: number, d: number): string {
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function parseBlockDate(raw: unknown): string | null {
  if (raw == null || raw === '') return null;
  if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 32874 && raw <= 73415) {
    const dt = new Date(Date.UTC(1899, 11, 30) + Math.floor(raw) * 86400000);
    if (!Number.isNaN(dt.getTime())) {
      return formatYmd(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
    }
    return null;
  }

  const str = String(raw).trim();
  if (!str) return null;

  let m = str.match(/^(\d{4})[.\-/](\d{1,2})[.\-/](\d{1,2})$/);
  if (m) {
    const y = Number(m[1]);
    const mo = Number(m[2]);
    const d = Number(m[3]);
    return isValidYmd(y, mo, d) ? formatYmd(y, mo, d) : null;
  }

  m = str.match(/^(\d{1,2})[.\-/](\d{1,2})[.\-/](\d{2,4})$/);
  if (m) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    let y = Number(m[3]);
    if (y < 100) y += y >= 70 ? 1900 : 2000;
    const day = a <= 12 && b > 12 ? b : a;
    const month = a <= 12 && b > 12 ? a : b;
    return isValidYmd(y, month, day) ? formatYmd(y, month, day) : null;
  }
  return null;
}

function parseSerialNo(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isInteger(raw) && raw >= 1 && raw <= 99) {
    return raw;
  }
  const str = String(raw ?? '').trim();
  if (/^\d{1,2}$/.test(str)) {
    const n = Number(str);
    return n >= 1 && n <= 99 ? n : null;
  }
  return null;
}

function isBlankRow(row: unknown[]): boolean {
  if (!Array.isArray(row)) return true;
  return row.every((c) => String(c ?? '').trim() === '');
}

type RowInfo =
  | { kind: 'blank' }
  | { kind: 'header'; date: string | null; name: string }
  | { kind: 'item'; serial: number | null; item: string }
  | { kind: 'note_continuation'; text: string }
  | { kind: 'unknown' };

function classifyRow(row: unknown[]): RowInfo {
  if (isBlankRow(row)) return { kind: 'blank' };
  const c0 = row[0];
  const c0Str = String(c0 ?? '').trim();
  const c1Str = String(row[1] ?? '').trim();
  const c2Str = String(row[2] ?? '').trim();
  const c3Val = parsePlainMoney(row[3]);

  const dateVal = parseBlockDate(c0);
  if (dateVal && c1Str) {
    return { kind: 'header', date: dateVal, name: c1Str };
  }

  const serial = parseSerialNo(c0);
  if (serial !== null && c1Str) {
    return { kind: 'item', serial, item: c1Str };
  }

  if (!c0Str && c1Str) {
    const hasTrailingData =
      c3Val !== null || row.slice(4).some((c) => String(c ?? '').trim() !== '');
    if (/^\d+(?:\.\d+)?$/.test(c2Str) && c3Val !== null) {
      return { kind: 'item', serial: null, item: c1Str };
    }
    if (c1Str.includes('+') && !c2Str && !hasTrailingData) {
      return { kind: 'note_continuation', text: c1Str };
    }
    return { kind: 'header', date: null, name: c1Str };
  }

  return { kind: 'unknown' };
}

function classifyHeaderMetaCell(
  rawCell: unknown,
  opts: { hasAddressAlready: boolean; hasReferenceAlready: boolean },
) {
  const str = String(rawCell ?? '').trim().replace(/\s+/g, ' ');
  if (!str) return null;

  const balances = extractBalanceAmountsFromText(str);
  if (balances.pendingAmount > 0 || balances.extraAmount > 0) {
    return { kind: 'balance' as const, text: str, ...balances };
  }
  if (PHONE_RE.test(str) || parsePlainMoney(str) !== null) {
    return { kind: 'note' as const, text: str };
  }

  const refMatch = str.match(REF_PREFIX_RE);
  if (refMatch && refMatch[1].trim()) {
    return { kind: 'reference' as const, text: refMatch[1].trim() };
  }
  if (STATUS_WORD_RE.test(str)) {
    return { kind: 'note' as const, text: str.replace(/\bpendi\b/gi, 'pending') };
  }

  const looksLikeLocation = LOCATION_HINT_RE.test(str) || /\d/.test(str);
  const looksLikePerson = PERSON_HINT_RE.test(str);

  if (looksLikeLocation && !looksLikePerson) return { kind: 'address' as const, text: str };
  if (looksLikePerson && !looksLikeLocation) return { kind: 'reference' as const, text: str };
  if (looksLikeLocation && looksLikePerson) return { kind: 'address' as const, text: str };
  if (!opts.hasReferenceAlready) return { kind: 'reference' as const, text: str };
  if (!opts.hasAddressAlready) return { kind: 'address' as const, text: str };
  return { kind: 'note' as const, text: str };
}

function extractSideCells(row: unknown[]) {
  const notes: string[] = [];
  let billTotalCandidate: number | null = null;
  const extraStatus: string[] = [];
  let pendingAmount = 0;
  let extraAmount = 0;

  for (let c = 4; c < row.length; c += 1) {
    const raw = row[c];
    const str = String(raw ?? '').trim().replace(/\s+/g, ' ');
    if (!str) continue;

    const num = parsePlainMoney(raw);
    if (num !== null) {
      if (c === 5) {
        billTotalCandidate = num;
      } else if (billTotalCandidate === null && num > 0) {
        billTotalCandidate = num;
      } else if (num > 0) {
        notes.push(`Amt ${num}`);
      }
      continue;
    }

    const balances = extractBalanceAmountsFromText(str);
    if (balances.pendingAmount > 0) pendingAmount = roundMoney(balances.pendingAmount);
    if (balances.extraAmount > 0) extraAmount = roundMoney(balances.extraAmount);

    let cleanNote = str.replace(/\bpendi\b/gi, 'pending');
    cleanNote = cleanNote.replace(/\bforw\s+(\d+)/i, 'Fwd $1');
    if (STATUS_WORD_RE.test(cleanNote)) {
      extraStatus.push(cleanNote);
    } else {
      notes.push(cleanNote);
    }
  }

  return {
    billTotalCandidate,
    pendingAmount,
    extraAmount,
    sideNote: [...extraStatus, ...notes].join(' • '),
  };
}

export function detectGroupedBlockFormat(matrix: unknown[][]): boolean {
  if (!Array.isArray(matrix) || matrix.length < 3) return false;
  let headersWithDate = 0;
  let itemRows = 0;
  let headerThenItemPairs = 0;
  let prevKind: string | null = null;

  const limit = Math.min(matrix.length, 80);
  for (let i = 0; i < limit; i += 1) {
    const info = classifyRow(matrix[i] || []);
    if (info.kind === 'header' && info.date) headersWithDate += 1;
    if (info.kind === 'item') {
      itemRows += 1;
      if (prevKind === 'header') headerThenItemPairs += 1;
    }
    if (info.kind !== 'blank') prevKind = info.kind;
  }

  return headersWithDate >= 2 && itemRows >= 3 && headerThenItemPairs >= 2;
}

export function parseGroupedLedgerMatrix(
  matrix: unknown[][],
  options: { amountIsLineTotal?: boolean } = {},
) {
  const { amountIsLineTotal = true } = options;
  const records: Array<Omit<LedgerRecord, 'id' | 'updated_at'>> = [];
  const warnings: string[] = [];
  const customerProfiles: Record<string, ExtractedCustomerProfile> = {};
  let skipped = 0;
  let visitsCount = 0;

  const ensureProfile = (name: string) => {
    const clean = String(name || '').trim();
    if (!clean || clean.toLowerCase() === 'walk-in customer') return null;
    const key = clean.toLowerCase();
    if (!customerProfiles[key]) {
      customerProfiles[key] = {
        name: clean,
        address: '',
        referencePerson: '',
        pendingAmount: 0,
        extraAmount: 0,
      };
    }
    return customerProfiles[key];
  };

  interface PendingItem {
    excelRow: number;
    date: string;
    customer_name: string;
    item: string;
    qty: number;
    sizeNote: string;
    rawAmount: number | null;
    billTotalCandidate: number | null;
    sideNote: string;
    extraNotes: string;
  }

  let currentDate: string | null = null;
  let currentCustomer = 'Walk-in Customer';
  let currentRefNote = '';
  let pendingBlock: PendingItem[] = [];

  const flushBlock = () => {
    if (pendingBlock.length === 0) return;

    const anyItemPriced = pendingBlock.some((e) => e.rawAmount !== null && e.rawAmount > 0);
    let comboTotal: number | null = null;
    if (!anyItemPriced) {
      for (let i = pendingBlock.length - 1; i >= 0; i -= 1) {
        if (pendingBlock[i].billTotalCandidate !== null && pendingBlock[i].billTotalCandidate! > 0) {
          comboTotal = pendingBlock[i].billTotalCandidate;
          break;
        }
      }
    }

    pendingBlock.forEach((entry, idx) => {
      const qty = entry.qty;
      let unitPrice = 0;
      let totalPrice = 0;
      const noteParts: string[] = [];

      if (currentRefNote) noteParts.push(currentRefNote);
      if (entry.sizeNote) noteParts.push(entry.sizeNote);

      if (entry.rawAmount !== null) {
        if (amountIsLineTotal) {
          totalPrice = roundMoney(entry.rawAmount);
          unitPrice = qty > 0 ? roundMoney(entry.rawAmount / qty) : totalPrice;
          if (qty >= 50 && qty === entry.rawAmount && warnings.length < 12) {
            warnings.push(
              `Row ${entry.excelRow}: "${entry.item}" has Qty ${qty} = Total ₹${entry.rawAmount} (possible typo in source file)`,
            );
          }
        } else {
          unitPrice = roundMoney(entry.rawAmount);
          totalPrice = roundMoney(qty * unitPrice);
        }
      } else if (comboTotal !== null && idx === 0) {
        totalPrice = roundMoney(comboTotal);
        unitPrice = qty > 0 ? roundMoney(comboTotal / qty) : totalPrice;
        if (pendingBlock.length > 1) {
          noteParts.push(`Combo bill ₹${totalPrice} (${pendingBlock.length} items)`);
        }
      } else if (comboTotal !== null && idx > 0) {
        noteParts.push('Included in combo bill');
      }

      if (entry.sideNote) noteParts.push(entry.sideNote);
      if (entry.extraNotes) noteParts.push(entry.extraNotes);

      records.push({
        date: entry.date,
        customer_name: entry.customer_name,
        item_name: entry.item,
        quantity: roundQty(qty),
        unit_price: unitPrice,
        total_price: totalPrice,
        notes: noteParts.join(' • '),
      });
    });

    pendingBlock = [];
  };

  for (let r = 0; r < matrix.length; r += 1) {
    const row = matrix[r] || [];
    const info = classifyRow(row);

    if (info.kind === 'blank') continue;

    if (info.kind === 'header') {
      flushBlock();
      if (info.date) currentDate = info.date;
      currentCustomer = info.name.replace(/\s+/g, ' ').trim();
      visitsCount += 1;

      const refParts: string[] = [];
      const prof = ensureProfile(currentCustomer);
      let seenAddr = false;
      let seenRef = false;
      for (let c = 2; c < row.length; c += 1) {
        const meta = classifyHeaderMetaCell(row[c], {
          hasAddressAlready: seenAddr,
          hasReferenceAlready: seenRef,
        });
        if (!meta) continue;
        if (meta.kind === 'address') {
          seenAddr = true;
          if (prof && !prof.address) prof.address = meta.text;
          refParts.push(meta.text);
        } else if (meta.kind === 'reference') {
          seenRef = true;
          if (prof && !prof.referencePerson) prof.referencePerson = meta.text;
          refParts.push(`Ref: ${meta.text}`);
        } else if (meta.kind === 'balance') {
          if (prof) {
            if (meta.pendingAmount > 0) prof.pendingAmount = meta.pendingAmount;
            if (meta.extraAmount > 0) prof.extraAmount = meta.extraAmount;
          }
          refParts.push(meta.text);
        } else {
          refParts.push(meta.text);
        }
      }
      currentRefNote = refParts.join(' • ');
      continue;
    }

    if (info.kind === 'note_continuation') {
      if (pendingBlock.length > 0) {
        const last = pendingBlock[pendingBlock.length - 1];
        last.extraNotes = last.extraNotes ? `${last.extraNotes} • ${info.text}` : info.text;
      } else {
        skipped += 1;
      }
      continue;
    }

    if (info.kind === 'item') {
      const rawQtyStr = String(row[2] ?? '').trim();
      let qty = 1;
      let sizeNote = '';
      if (rawQtyStr) {
        if (/^\d+(?:\.\d+)?\s*(ml|gm|g|mg|ltr|l|kg)$/i.test(rawQtyStr)) {
          qty = 1;
          sizeNote = rawQtyStr.replace(/\s+/g, '');
        } else {
          const parsedQ = Number(rawQtyStr.replace(/,/g, ''));
          if (Number.isFinite(parsedQ) && parsedQ > 0) qty = parsedQ;
        }
      }

      const rawAmount = parsePlainMoney(row[3]);
      const { billTotalCandidate, pendingAmount, extraAmount, sideNote } = extractSideCells(row);
      if (pendingAmount > 0 || extraAmount > 0) {
        const prof = ensureProfile(currentCustomer);
        if (prof) {
          if (pendingAmount > 0) prof.pendingAmount = pendingAmount;
          if (extraAmount > 0) prof.extraAmount = extraAmount;
        }
      }

      const now = new Date();
      pendingBlock.push({
        excelRow: r + 1,
        date: currentDate || formatYmd(now.getFullYear(), now.getMonth() + 1, now.getDate()),
        customer_name: currentCustomer,
        item: info.item.replace(/\s+/g, ' ').trim(),
        qty,
        sizeNote,
        rawAmount,
        billTotalCandidate,
        sideNote,
        extraNotes: '',
      });
      continue;
    }

    skipped += 1;
  }

  flushBlock();

  const extractedProfiles: Record<string, ExtractedCustomerProfile> = {};
  for (const [k, p] of Object.entries(customerProfiles)) {
    if (p.address || p.referencePerson || p.pendingAmount > 0 || p.extraAmount > 0) {
      extractedProfiles[k] = p;
    }
  }

  return {
    visitsCount,
    records,
    customerProfiles: extractedProfiles,
    skipped,
    warnings,
  };
}
