'use strict';

const { MAPPING_FIELDS } = require('./excelImporter.cjs');

const GEMINI_MODEL = 'gemini-3.5-flash-lite';
const GEMINI_ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;

/**
 * Optional AI-assisted column mapper powered by Gemini.
 * Sends ONLY the top ~15 rows (truncated cells) — never the full spreadsheet —
 * and strictly validates returned header names against the actual sheet headers.
 */
async function suggestMappingWithAI({ apiKey, rawTopRows, headers, sheetName }) {
  const cleanKey = String(apiKey || '').trim();
  if (!cleanKey) {
    throw new Error('Add a free Gemini API key in Settings or the AI Assist box first.');
  }
  if (!Array.isArray(rawTopRows) || rawTopRows.length === 0) {
    throw new Error('No sample rows available for AI mapping.');
  }

  const prompt = [
    'You are an expert accountant assistant mapping a messy business Excel/CSV spreadsheet into a standardized sales ledger.',
    'Ledger fields:',
    '- date (transaction/bill/invoice date)',
    '- customer_name (party/buyer/client/account name)',
    '- item_name (product/particulars/description/goods/service)',
    '- quantity (qty/nos/pcs/weight/count)',
    '- unit_price (rate/price per unit/MRP)',
    '- total_price (line total/amount/net value)',
    '- notes (remarks/narration/bill no/payment mode)',
    '',
    `Worksheet: ${String(sheetName || 'Sheet1')}`,
    `Sample top rows (1-based rowNumber, cells array):`,
    JSON.stringify(rawTopRows.slice(0, 15)),
    '',
    'Rules:',
    '1. Identify headerRowIndex (0-based index into the rows above, or -1 if the file has no header row and row 1 is already data).',
    '2. Return columnMappings using the EXACT header strings from that header row (or "Column 1", "Column 2", etc. if headerRowIndex is -1). Use empty string "" for unmapped fields.',
    '3. Do NOT map serial numbers (S.No / Sr No / #) to quantity or price.',
    '4. Determine dateOrder: "DMY" (DD/MM/YYYY, common in India/UK) or "MDY" (MM/DD/YYYY).',
    '5. Set forwardFill=true if multi-item bills leave Date or Customer blank on follow-up rows.',
    '6. Set skipTotals=true if total/subtotal/balance rows appear.',
  ].join('\n');

  const responseSchema = {
    type: 'OBJECT',
    properties: {
      headerRowIndex: { type: 'INTEGER' },
      dateOrder: { type: 'STRING', enum: ['DMY', 'MDY'] },
      forwardFill: { type: 'BOOLEAN' },
      skipTotals: { type: 'BOOLEAN' },
      explanation: { type: 'STRING' },
      columnMappings: {
        type: 'OBJECT',
        properties: {
          date: { type: 'STRING' },
          customer_name: { type: 'STRING' },
          item_name: { type: 'STRING' },
          quantity: { type: 'STRING' },
          unit_price: { type: 'STRING' },
          total_price: { type: 'STRING' },
          notes: { type: 'STRING' },
        },
        required: MAPPING_FIELDS,
      },
    },
    required: ['headerRowIndex', 'dateOrder', 'forwardFill', 'skipTotals', 'columnMappings'],
  };

  const res = await fetch(GEMINI_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': cleanKey,
    },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0,
        responseMimeType: 'application/json',
        responseSchema,
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Gemini AI request failed (${res.status}): ${errText.slice(0, 180) || res.statusText}`);
  }

  const data = await res.json();
  const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawText) {
    throw new Error('Gemini returned an empty response.');
  }

  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('Gemini returned invalid JSON mapping.');
  }

  const validHeaderRowIndex =
    typeof parsed.headerRowIndex === 'number' &&
    parsed.headerRowIndex >= -1 &&
    parsed.headerRowIndex < rawTopRows.length
      ? parsed.headerRowIndex
      : 0;

  return {
    headerRowIndex: validHeaderRowIndex,
    dateOrder: parsed.dateOrder === 'MDY' ? 'MDY' : 'DMY',
    forwardFill: Boolean(parsed.forwardFill),
    skipTotals: parsed.skipTotals !== false,
    explanation: String(parsed.explanation || 'AI analyzed your top rows and mapped the columns.'),
    rawColumnMappings: parsed.columnMappings || {},
    knownHeaders: headers || [],
    model: GEMINI_MODEL,
  };
}

/**
 * Normalizes AI-returned header strings against the actual deduplicated sheet headers.
 */
function sanitizeAiMapping(rawMappings, actualHeaders) {
  const result = {};
  const byLower = new Map(actualHeaders.map((h) => [String(h).trim().toLowerCase(), h]));
  for (const field of MAPPING_FIELDS) {
    const candidate = String(rawMappings?.[field] ?? '').trim();
    if (!candidate) {
      result[field] = '';
    } else if (actualHeaders.includes(candidate)) {
      result[field] = candidate;
    } else if (byLower.has(candidate.toLowerCase())) {
      result[field] = byLower.get(candidate.toLowerCase());
    } else {
      result[field] = '';
    }
  }
  return result;
}

module.exports = { suggestMappingWithAI, sanitizeAiMapping, GEMINI_MODEL };
