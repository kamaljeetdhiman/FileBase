import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  FileSpreadsheet,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import type {
  CurrencyCode,
  ImportColumnMapping,
  ImportMappedPreviewResult,
  ImportTablePreview,
} from '../types';
import { formatCurrency, formatDisplayDate, formatQuantity } from '../utils/format';
import { IOS_SPRING_SNAPPY } from '../utils/motion';
import { SheetFrame } from './SheetFrame';

interface ImportModalProps {
  currency: CurrencyCode;
  hasGeminiApiKey: boolean;
  onClose: () => void;
  onImported: (result: { importedCount: number; skipped: number; warnings: string[] }) => void;
}

const MAPPING_FIELDS: Array<{
  key: keyof ImportColumnMapping;
  label: string;
  required?: boolean;
  hint: string;
}> = [
  { key: 'date', label: 'Date', hint: 'Supports Excel dates, DD/MM/YYYY, 21-Dec-26' },
  { key: 'customer_name', label: 'Customer Name', hint: 'Defaults to Walk-in Customer' },
  { key: 'item_name', label: 'Item Name', required: true, hint: 'Product, particulars, or service' },
  { key: 'quantity', label: 'Quantity', hint: 'Parses "10 pcs", "2.5 kg", or solves Total ÷ Price' },
  { key: 'unit_price', label: 'Unit Price', hint: 'Parses ₹ / Rs. / "/-" or solves Total ÷ Qty' },
  { key: 'total_price', label: 'Total Price (optional)', hint: 'Used to verify & calculate missing Qty/Price' },
  { key: 'notes', label: 'Notes (optional)', hint: 'Remarks, narration, bill #, or payment mode' },
];

const EMPTY_MAPPING: ImportColumnMapping = {
  date: '',
  customer_name: '',
  item_name: '',
  quantity: '',
  unit_price: '',
  total_price: '',
  notes: '',
};

export function ImportModal({
  currency,
  hasGeminiApiKey,
  onClose,
  onImported,
}: ImportModalProps) {
  const [preview, setPreview] = useState<ImportTablePreview | null>(null);
  const [mapping, setMapping] = useState<ImportColumnMapping>(EMPTY_MAPPING);
  const [reasons, setReasons] = useState<Partial<Record<keyof ImportColumnMapping, string>>>({});
  const [confidence, setConfidence] = useState<
    Partial<Record<keyof ImportColumnMapping, 'high' | 'medium' | 'low'>>
  >({});
  const [headerRowIndex, setHeaderRowIndex] = useState<number>(0);
  const [dateOrder, setDateOrder] = useState<'DMY' | 'MDY'>(currency === 'USD' ? 'MDY' : 'DMY');
  const [forwardFill, setForwardFill] = useState(true);
  const [skipTotals, setSkipTotals] = useState(true);
  const [importMode, setImportMode] = useState<'tabular' | 'grouped'>('tabular');
  const [amountIsLineTotal, setAmountIsLineTotal] = useState(true);
  const [allSheets, setAllSheets] = useState(false);
  const [previewMode, setPreviewMode] = useState<'mapped' | 'raw'>('mapped');
  const [mappedResult, setMappedResult] = useState<ImportMappedPreviewResult | null>(null);

  const [showAiKeyBox, setShowAiKeyBox] = useState(false);
  const [geminiKeyInput, setGeminiKeyInput] = useState('');
  const [keySaved, setKeySaved] = useState(hasGeminiApiKey);
  const [aiNote, setAiNote] = useState<string | null>(null);

  const [loading, setLoading] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const dragDepthRef = useRef(0);

  useEffect(() => {
    setKeySaved(hasGeminiApiKey);
  }, [hasGeminiApiKey]);

  const applyTable = (table: ImportTablePreview) => {
    setPreview(table);
    setMapping(table.suggestedMapping);
    setReasons(table.mappingReasons || {});
    setConfidence(table.mappingConfidence || {});
    setHeaderRowIndex(table.headerRowIndex);
    setDateOrder(table.detectedDateOrder || (currency === 'USD' ? 'MDY' : 'DMY'));
    setForwardFill(table.defaultForwardFill !== false);
    setSkipTotals(table.defaultSkipTotals !== false);
    setImportMode(table.detectedFormat === 'grouped' ? 'grouped' : 'tabular');
    setAllSheets(
      Boolean(table.sheetNames && table.sheetNames.length > 1 && (table.defaultAllSheets || table.detectedFormat === 'grouped')),
    );
  };

  // Recompute live mapped preview whenever mapping, mode, tab selection, header row, or cleanup rules change
  useEffect(() => {
    if (!window.filebase || !preview || (importMode !== 'grouped' && preview.headers.length === 0)) {
      setMappedResult(null);
      return;
    }
    let cancelled = false;
    window.filebase
      .previewImportMapped({
        filePath: preview.filePath,
        sheetName: preview.activeSheet,
        mapping,
        dateOrder,
        headerRowIndex,
        forwardFill,
        skipTotals,
        importMode,
        amountIsLineTotal,
        allSheets: preview.sheetNames.length > 1 && allSheets,
      })
      .then((res) => {
        if (!cancelled) setMappedResult(res);
      })
      .catch(() => {
        if (!cancelled) setMappedResult(null);
      });
    return () => {
      cancelled = true;
    };
  }, [
    preview,
    mapping,
    dateOrder,
    headerRowIndex,
    forwardFill,
    skipTotals,
    importMode,
    amountIsLineTotal,
    allSheets,
  ]);

  const pickFile = async () => {
    if (!window.filebase) return;
    setError(null);
    setAiNote(null);
    setLoading(true);
    try {
      const res = await window.filebase.pickImportFile();
      if (!res.canceled && 'filePath' in res) {
        applyTable(res);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to open spreadsheet.');
    } finally {
      setLoading(false);
    }
  };

  const handleDroppedFile = async (file: File) => {
    const bridge = window.filebase;
    if (!bridge) return;
    const ext = file.name.toLowerCase().split('.').pop() || '';
    if (!['xlsx', 'xls', 'csv'].includes(ext)) {
      setError('Unsupported file type. Please drop an Excel (.xlsx / .xls) or CSV (.csv) file.');
      return;
    }
    setError(null);
    setAiNote(null);
    setLoading(true);
    try {
      if (bridge.importDroppedFile) {
        const res = await bridge.importDroppedFile(file);
        applyTable(res);
      } else if (bridge.getDroppedFilePath) {
        const droppedPath = bridge.getDroppedFilePath(file);
        if (!droppedPath) {
          throw new Error('Could not read the dropped file path. Use Browse Spreadsheet instead.');
        }
        const res = await bridge.loadImportSheet({ filePath: droppedPath, sheetName: '' });
        applyTable(res);
      } else {
        throw new Error('Drag and drop is unavailable. Click Browse Spreadsheet instead.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to read dropped spreadsheet.');
    } finally {
      setLoading(false);
    }
  };

  const hasDraggedFiles = (e: React.DragEvent) =>
    Array.from(e.dataTransfer?.types || []).includes('Files');

  const onDragEnter = (e: React.DragEvent) => {
    if (!hasDraggedFiles(e)) return;
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current += 1;
    setIsDragging(true);
  };

  const onDragOver = (e: React.DragEvent) => {
    if (!hasDraggedFiles(e)) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = 'copy';
    if (!isDragging) setIsDragging(true);
  };

  const onDragLeave = (e: React.DragEvent) => {
    if (!hasDraggedFiles(e)) return;
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setIsDragging(false);
  };

  const onDrop = (e: React.DragEvent) => {
    if (!hasDraggedFiles(e)) return;
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = 0;
    setIsDragging(false);
    const file = e.dataTransfer?.files?.[0];
    if (file && !loading && !aiBusy) {
      void handleDroppedFile(file);
    }
  };

  const reloadSheet = async (sheetName: string, nextHeaderRow?: number) => {
    if (!window.filebase || !preview) return;
    setError(null);
    setAiNote(null);
    setLoading(true);
    try {
      const res = await window.filebase.loadImportSheet({
        filePath: preview.filePath,
        sheetName,
        headerRowIndex: nextHeaderRow,
      });
      applyTable(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read selected worksheet.');
    } finally {
      setLoading(false);
    }
  };

  const runAiSuggest = async (withTempKey?: string) => {
    if (!window.filebase || !preview) return;
    if (!keySaved && !withTempKey) {
      setShowAiKeyBox(true);
      return;
    }
    setError(null);
    setAiNote(null);
    setAiBusy(true);
    try {
      const res = await window.filebase.suggestImportWithAI({
        filePath: preview.filePath,
        sheetName: preview.activeSheet,
        tempApiKey: withTempKey,
      });
      if (withTempKey) {
        setKeySaved(true);
        setGeminiKeyInput('');
        setShowAiKeyBox(false);
      }
      applyTable(res.table);
      setAiNote(`AI mapped (${res.model}): ${res.explanation}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI Auto-Map failed.');
    } finally {
      setAiBusy(false);
    }
  };

  const commit = async () => {
    if (!window.filebase || !preview) return;
    if (importMode !== 'grouped' && !mapping.item_name && !mapping.customer_name && !mapping.total_price) {
      setError('Map at least Item Name, Customer Name, or Total Price before importing.');
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const res = await window.filebase.commitImport({
        filePath: preview.filePath,
        sheetName: preview.activeSheet,
        mapping,
        dateOrder,
        headerRowIndex,
        forwardFill,
        skipTotals,
        rememberPreset: importMode !== 'grouped',
        importMode,
        amountIsLineTotal,
        allSheets: preview.sheetNames.length > 1 && allSheets,
      });
      onImported({
        importedCount: res.importedCount,
        skipped: res.skipped,
        warnings: res.warnings,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Import failed.');
    } finally {
      setLoading(false);
    }
  };

  const skippedSummary = (() => {
    if (!mappedResult || mappedResult.skipped === 0) return null;
    const parts: string[] = [];
    const b = mappedResult.skippedBreakdown || {};
    if (b.total) parts.push(`${b.total} summary/total`);
    if (b.headerRepeat) parts.push(`${b.headerRepeat} repeated header`);
    if (b.blank) parts.push(`${b.blank} blank`);
    if (b.invalidDate) parts.push(`${b.invalidDate} invalid date`);
    return parts.length > 0 ? parts.join(', ') : 'non-data rows';
  })();

  const validCount = mappedResult ? mappedResult.validCount : preview?.totalRows || 0;

  return (
    <SheetFrame
      ariaLabelledBy="import-modal-title"
      maxWidthClass="max-w-4xl"
      canDismiss={!loading && !aiBusy}
      onClose={onClose}
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-3 border-b border-black/[0.06] px-5 pb-3.5 pt-2 dark:border-white/[0.06]">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--fb-accent-soft)] text-[var(--fb-accent)]">
            <FileSpreadsheet className="h-4 w-4" />
          </div>
          <div>
            <h2
              id="import-modal-title"
              className="text-[16px] font-semibold tracking-tight text-[var(--fb-text)]"
            >
              Smart Excel / CSV Import
            </h2>
            <p className="text-[12px] text-[var(--fb-text-muted)]">
              Auto-detects header rows, merged bills, totals, ₹/unit strings &amp; remembers your formats.
            </p>
          </div>
        </div>
        <button
          type="button"
          disabled={loading || aiBusy}
          onClick={onClose}
          aria-label="Close import modal"
          className="fb-focus flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-black/[0.05] text-[var(--fb-text-muted)] transition-colors hover:bg-black/[0.09] hover:text-[var(--fb-text)] disabled:opacity-40 dark:bg-white/[0.08] dark:hover:bg-white/[0.14]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Body */}
      <div
        className="relative min-h-0 flex-1 overflow-y-auto px-5 py-4"
        onDragEnter={onDragEnter}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
      >
        {/* Full-body frosted drop overlay when replacing an already-loaded file */}
        <AnimatePresence>
          {isDragging && preview && (
            <motion.div
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.98 }}
              transition={IOS_SPRING_SNAPPY}
              className="pointer-events-none absolute inset-3 z-20 flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[var(--fb-accent)] bg-[var(--fb-glass-bg-strong)]/92 text-center backdrop-blur-md"
            >
              <motion.div
                animate={{ y: [0, -6, 0] }}
                transition={{ duration: 1.1, repeat: Infinity, ease: 'easeInOut' }}
                className="mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-[var(--fb-accent-soft)] text-[var(--fb-accent)]"
              >
                <Upload className="h-6 w-6" />
              </motion.div>
              <div className="text-[16px] font-semibold text-[var(--fb-text)]">
                Drop to load new spreadsheet
              </div>
              <div className="mt-1 text-[12.5px] text-[var(--fb-text-muted)]">
                Supports .xlsx, .xls, and .csv files
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {error && (
          <div className="mb-3 flex items-start gap-2 rounded-2xl border border-[var(--fb-danger-border)] bg-[var(--fb-danger-soft)] px-3.5 py-2.5 text-[13px] text-[var(--fb-danger)]">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {aiNote && (
          <div className="mb-3 flex items-start gap-2 rounded-2xl border border-[var(--fb-accent-border)] bg-[var(--fb-accent-soft)] px-3.5 py-2.5 text-[12.5px] text-[var(--fb-accent)]">
            <Sparkles className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{aiNote}</span>
          </div>
        )}

        {!preview ? (
          <motion.div
            animate={{
              scale: isDragging ? 1.015 : 1,
            }}
            transition={IOS_SPRING_SNAPPY}
            className={`relative flex flex-col items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed px-6 py-12 text-center transition-colors duration-200 ${
              isDragging
                ? 'border-[var(--fb-accent)] bg-[var(--fb-accent-soft)]/70 shadow-[0_0_0_6px_var(--fb-accent-soft)]'
                : 'border-black/[0.14] bg-black/[0.025] hover:border-[var(--fb-accent-border)] hover:bg-[var(--fb-accent-soft)]/25 dark:border-white/[0.14] dark:bg-white/[0.03]'
            }`}
          >
            <motion.div
              animate={isDragging ? { y: -6, scale: 1.1 } : { y: 0, scale: 1 }}
              transition={IOS_SPRING_SNAPPY}
              className="mb-3.5 flex h-14 w-14 items-center justify-center rounded-full bg-[var(--fb-accent-soft)] text-[var(--fb-accent)]"
            >
              <Upload className="h-6 w-6" />
            </motion.div>
            <h3 className="text-[15.5px] font-semibold text-[var(--fb-text)]">
              {isDragging
                ? 'Release to analyze spreadsheet'
                : 'Drag & drop your Excel or CSV file here'}
            </h3>
            <p className="mt-1.5 max-w-lg text-[13px] text-[var(--fb-text-secondary)]">
              {isDragging
                ? 'Auto-detecting monthly tabs, visits, balances, and notes…'
                : 'Handles multi-tab clinic registers, grouped bills, ₹/unit strings, Excel dates, and skips Total rows automatically.'}
            </p>
            <button
              type="button"
              disabled={loading}
              onClick={() => void pickFile()}
              className="fb-ios-cta fb-focus mt-5 flex items-center gap-2 rounded-full px-5 py-2.5 text-[13.5px] font-semibold text-white transition-transform active:scale-[0.97] disabled:opacity-60"
            >
              <FileSpreadsheet className="h-4 w-4" />
              <span>{loading ? 'Analyzing file...' : 'Browse Spreadsheet'}</span>
            </button>
          </motion.div>
        ) : (
            <div className="flex flex-col gap-4">
              {/* File controls & Smart options */}
              <div className="rounded-lg border border-[var(--fb-border)] bg-[var(--fb-surface-muted)] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-[13.5px] font-bold text-[var(--fb-text)]">
                        {preview.fileName}
                      </span>
                      {preview.usedPreset && (
                        <span className="rounded-full border border-[var(--fb-accent-border)] bg-[var(--fb-accent-soft)] px-2 py-0.5 text-[10.5px] font-semibold text-[var(--fb-accent)]">
                          Remembered format
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 text-[12px] text-[var(--fb-text-muted)]">
                      {importMode === 'grouped'
                        ? preview.sheetNames.length > 1
                          ? allSheets
                            ? `Importing ALL ${preview.sheetNames.length} sheet tabs`
                            : `Single tab: ${preview.activeSheet} (${preview.sheetNames.length} tabs in file)`
                          : 'Grouped clinic / bill format'
                        : `${
                            headerRowIndex === -1
                              ? 'No header row (data starts on row 1)'
                              : `Header row: Row ${headerRowIndex + 1}`
                          } · ${preview.headers.length} columns`}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex rounded-md border border-[var(--fb-border-strong)] bg-[var(--fb-surface)] p-0.5 text-[11.5px] font-semibold">
                      <button
                        type="button"
                        onClick={() => setImportMode('tabular')}
                        className={`rounded px-2 py-1 ${
                          importMode === 'tabular'
                            ? 'bg-[var(--fb-accent)] text-[var(--fb-text-inverse)]'
                            : 'text-[var(--fb-text-secondary)] hover:text-[var(--fb-text)]'
                        }`}
                      >
                        Standard Table
                      </button>
                      <button
                        type="button"
                        onClick={() => setImportMode('grouped')}
                        className={`rounded px-2 py-1 ${
                          importMode === 'grouped'
                            ? 'bg-[var(--fb-accent)] text-[var(--fb-text-inverse)]'
                            : 'text-[var(--fb-text-secondary)] hover:text-[var(--fb-text)]'
                        }`}
                      >
                        Grouped / Clinic Bills
                      </button>
                    </div>

                    {importMode === 'tabular' && (
                      <button
                        type="button"
                        disabled={aiBusy || loading}
                        onClick={() => void runAiSuggest()}
                        title="Use optional Gemini AI to analyze messy/unusual spreadsheets"
                        className="fb-focus flex h-8 items-center gap-1.5 rounded-md border border-[var(--fb-accent-border)] bg-[var(--fb-accent-soft)] px-2.5 text-[12px] font-semibold text-[var(--fb-accent)] hover:bg-[var(--fb-surface-active)] disabled:opacity-50"
                      >
                        <Sparkles className={`h-3.5 w-3.5 ${aiBusy ? 'animate-pulse' : ''}`} />
                        <span>{aiBusy ? 'AI Mapping...' : 'AI Auto-Map'}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={loading || aiBusy}
                      onClick={() => void pickFile()}
                      className="fb-focus h-8 rounded-md border border-[var(--fb-border-strong)] bg-[var(--fb-surface)] px-2.5 text-[12px] font-medium text-[var(--fb-text)] hover:bg-[var(--fb-surface-hover)]"
                    >
                      Change file
                    </button>
                  </div>
                </div>

                {importMode === 'grouped' ? (
                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--fb-border-subtle)] pt-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      {preview.sheetNames.length > 1 && (
                        <select
                          aria-label="Select worksheets to import"
                          value={allSheets ? '__ALL__' : preview.activeSheet}
                          onChange={(e) => {
                            if (e.target.value === '__ALL__') {
                              setAllSheets(true);
                            } else {
                              setAllSheets(false);
                              void reloadSheet(e.target.value);
                            }
                          }}
                          className="fb-input h-8 rounded-md border border-[var(--fb-accent-border)] bg-[var(--fb-surface)] px-2.5 text-[12px] font-semibold text-[var(--fb-text)]"
                        >
                          <option value="__ALL__">
                            All Tabs ({preview.sheetNames.length} months/sheets)
                          </option>
                          {preview.sheetNames.map((name) => (
                            <option key={name} value={name}>
                              Only tab: {name}
                            </option>
                          ))}
                        </select>
                      )}
                      <span className="text-[12px] text-[var(--fb-text-secondary)]">
                        Reads <strong>Date + Patient/Customer</strong> → numbered{' '}
                        <strong>1, Item, Qty, Amount, Notes</strong> &amp; keeps side notes (<code className="rounded bg-[var(--fb-surface)] px-1 text-[11px]">pending</code>, <code className="rounded bg-[var(--fb-surface)] px-1 text-[11px]">Forw</code>) + combo bills.
                      </span>
                    </div>
                    <label className="flex shrink-0 cursor-pointer items-center gap-1.5 rounded border border-[var(--fb-accent-border)] bg-[var(--fb-accent-soft)] px-2.5 py-1 text-[11.5px] font-semibold text-[var(--fb-accent)]">
                      <input
                        type="checkbox"
                        checked={amountIsLineTotal}
                        onChange={(e) => setAmountIsLineTotal(e.target.checked)}
                        className="h-3.5 w-3.5 accent-[var(--fb-accent)]"
                      />
                      Col 4 is Line Total (÷ Qty)
                    </label>
                  </div>
                ) : (
                  <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-[var(--fb-border-subtle)] pt-2.5">
                    {preview.sheetNames.length > 1 && (
                      <select
                        aria-label="Select worksheet"
                        value={allSheets ? '__ALL__' : preview.activeSheet}
                        onChange={(e) => {
                          if (e.target.value === '__ALL__') {
                            setAllSheets(true);
                          } else {
                            setAllSheets(false);
                            void reloadSheet(e.target.value);
                          }
                        }}
                        className="fb-input h-8 rounded-md border border-[var(--fb-border-strong)] bg-[var(--fb-surface)] px-2 text-[12px] font-semibold text-[var(--fb-text)]"
                      >
                        <option value="__ALL__">
                          All Tabs ({preview.sheetNames.length} sheets)
                        </option>
                        {preview.sheetNames.map((name) => (
                          <option key={name} value={name}>
                            Only: {name}
                          </option>
                        ))}
                      </select>
                    )}

                    <select
                      aria-label="Header row"
                      value={headerRowIndex}
                      onChange={(e) => void reloadSheet(preview.activeSheet, Number(e.target.value))}
                      className="fb-input h-8 rounded-md border border-[var(--fb-border-strong)] bg-[var(--fb-surface)] px-2 text-[12px] text-[var(--fb-text)]"
                    >
                      <option value={-1}>No header row</option>
                      {Array.from({ length: Math.max(1, preview.maxHeaderRowOptions) }, (_, i) => (
                        <option key={i} value={i}>
                          Header: Row {i + 1}
                        </option>
                      ))}
                    </select>

                    <select
                      aria-label="Date format in file"
                      value={dateOrder}
                      onChange={(e) => setDateOrder(e.target.value as 'DMY' | 'MDY')}
                      className="fb-input h-8 rounded-md border border-[var(--fb-border-strong)] bg-[var(--fb-surface)] px-2 text-[12px] text-[var(--fb-text)]"
                    >
                      <option value="DMY">Dates: DD/MM/YYYY</option>
                      <option value="MDY">Dates: MM/DD/YYYY</option>
                    </select>

                    <label className="ml-auto flex cursor-pointer items-center gap-1.5 text-[12px] font-medium text-[var(--fb-text-secondary)]">
                      <input
                        type="checkbox"
                        checked={skipTotals}
                        onChange={(e) => setSkipTotals(e.target.checked)}
                        className="h-3.5 w-3.5 accent-[var(--fb-accent)]"
                      />
                      Skip totals
                    </label>

                    <label className="flex cursor-pointer items-center gap-1.5 text-[12px] font-medium text-[var(--fb-text-secondary)]">
                      <input
                        type="checkbox"
                        checked={forwardFill}
                        onChange={(e) => setForwardFill(e.target.checked)}
                        className="h-3.5 w-3.5 accent-[var(--fb-accent)]"
                      />
                      Forward-fill Date/Customer
                    </label>
                  </div>
                )}

                {/* Optional Gemini API Key Box */}
                {showAiKeyBox && (
                  <div className="mt-2.5 flex flex-wrap items-center gap-2 rounded-md border border-[var(--fb-accent-border)] bg-[var(--fb-surface)] p-2.5">
                    <input
                      type="password"
                      value={geminiKeyInput}
                      onChange={(e) => setGeminiKeyInput(e.target.value)}
                      placeholder="Paste free Gemini API key (encrypted locally)"
                      className="fb-input h-8 min-w-[240px] flex-1 rounded border border-[var(--fb-border-strong)] bg-[var(--fb-surface-muted)] px-2.5 font-mono text-[12px] text-[var(--fb-text)]"
                    />
                    <button
                      type="button"
                      disabled={aiBusy || !geminiKeyInput.trim()}
                      onClick={() => void runAiSuggest(geminiKeyInput.trim())}
                      className="fb-focus h-8 rounded bg-[var(--fb-accent)] px-3 text-[12px] font-semibold text-[var(--fb-text-inverse)] hover:bg-[var(--fb-accent-hover)] disabled:opacity-50"
                    >
                      Save &amp; Run AI
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void window.filebase?.openExternalUrl('https://aistudio.google.com/apikey')
                      }
                      className="fb-focus inline-flex items-center gap-1 text-[11.5px] font-semibold text-[var(--fb-accent)] hover:underline"
                    >
                      Get free key <ExternalLink className="h-3 w-3" />
                    </button>
                    <span className="w-full text-[11px] text-[var(--fb-text-muted)]">
                      Only sends the top 15 sample rows to detect headers &amp; column mapping — never uploads your full file.
                    </span>
                  </div>
                )}
              </div>

              {/* Column Mapping Grid (Standard Table mode only) */}
              {importMode === 'tabular' && (
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="text-[12px] font-bold uppercase tracking-wider text-[var(--fb-text-secondary)]">
                    Column Mapping
                  </h3>
                  <span className="text-[11.5px] text-[var(--fb-text-muted)]">
                    Changes are remembered for future imports with the same headers.
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {MAPPING_FIELDS.map((field) => {
                    const conf = confidence[field.key];
                    const reason = reasons[field.key];
                    return (
                      <div
                        key={field.key}
                        className="flex flex-col gap-1 rounded-md border border-[var(--fb-border)] bg-[var(--fb-surface-muted)] p-2.5"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <label
                            htmlFor={`map-${field.key}`}
                            className="text-[12px] font-semibold text-[var(--fb-text)]"
                          >
                            {field.label}
                            {field.required && <span className="ml-0.5 text-[var(--fb-accent)]">*</span>}
                          </label>
                          {mapping[field.key] && (
                            <span
                              title={reason || 'Mapped'}
                              className={`inline-flex items-center gap-1 text-[10.5px] font-semibold ${
                                conf === 'low'
                                  ? 'text-[var(--fb-warn)]'
                                  : 'text-[var(--fb-accent)]'
                              }`}
                            >
                              <CheckCircle2 className="h-3 w-3" />
                              {reason ? (
                                <span className="max-w-[115px] truncate">{reason}</span>
                              ) : null}
                            </span>
                          )}
                        </div>
                        <select
                          id={`map-${field.key}`}
                          value={mapping[field.key]}
                          onChange={(e) => {
                            const val = e.target.value;
                            setMapping((prev) => ({ ...prev, [field.key]: val }));
                            setReasons((prev) => ({
                              ...prev,
                              [field.key]: val ? 'manual' : undefined,
                            }));
                            setConfidence((prev) => ({
                              ...prev,
                              [field.key]: val ? 'high' : undefined,
                            }));
                          }}
                          className="fb-input h-8 rounded border border-[var(--fb-border-strong)] bg-[var(--fb-surface)] px-2 text-[12.5px] text-[var(--fb-text)]"
                        >
                          <option value="">— Skip / Auto —</option>
                          {preview.headers.map((header) => (
                            <option key={header} value={header}>
                              {header}
                            </option>
                          ))}
                        </select>
                        <span className="text-[10.5px] leading-tight text-[var(--fb-text-muted)]">
                          {field.hint}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
              )}

              {/* Live Mapped Output Preview vs Raw File Preview */}
              <div>
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div className="flex rounded-md border border-[var(--fb-border)] bg-[var(--fb-surface-muted)] p-0.5 text-[11.5px] font-semibold">
                      <button
                        type="button"
                        onClick={() => setPreviewMode('mapped')}
                        className={`rounded px-2.5 py-0.5 ${
                          previewMode === 'mapped'
                            ? 'bg-[var(--fb-surface)] text-[var(--fb-accent)] shadow-[var(--fb-shadow-sm)]'
                            : 'text-[var(--fb-text-secondary)]'
                        }`}
                      >
                        Mapped Result (what will import)
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreviewMode('raw')}
                        className={`rounded px-2.5 py-0.5 ${
                          previewMode === 'raw'
                            ? 'bg-[var(--fb-surface)] text-[var(--fb-accent)] shadow-[var(--fb-shadow-sm)]'
                            : 'text-[var(--fb-text-secondary)]'
                        }`}
                      >
                        Raw File Rows
                      </button>
                    </div>
                  </div>

                  {mappedResult && (
                    <div className="flex flex-wrap items-center gap-2 text-[12px]">
                      {importMode === 'grouped' && (mappedResult.visitsCount || 0) > 0 && (
                        <span className="rounded-full border border-[var(--fb-border-strong)] bg-[var(--fb-surface-muted)] px-2.5 py-0.5 font-semibold text-[var(--fb-text-secondary)] tabular-nums">
                          {mappedResult.visitsCount} visits
                        </span>
                      )}
                      <span className="rounded-full border border-[var(--fb-accent-border)] bg-[var(--fb-accent-soft)] px-2.5 py-0.5 font-semibold text-[var(--fb-accent)] tabular-nums">
                        Ready: {mappedResult.validCount} rows
                      </span>
                      {mappedResult.skipped > 0 && (
                        <span
                          title={mappedResult.warnings.join('\n')}
                          className="rounded-full border border-[var(--fb-warn-border)] bg-[var(--fb-warn-soft)] px-2.5 py-0.5 font-semibold text-[var(--fb-warn)] tabular-nums"
                        >
                          Skipped: {mappedResult.skipped} ({skippedSummary})
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {mappedResult &&
                  mappedResult.sheetBreakdown &&
                  mappedResult.sheetBreakdown.length > 1 && (
                    <div className="mb-2 flex flex-wrap items-center gap-1.5 rounded-md border border-[var(--fb-accent-border)] bg-[var(--fb-accent-soft)]/55 px-2.5 py-2 text-[11.5px]">
                      <span className="mr-1 font-bold text-[var(--fb-accent)]">
                        Tabs included ({mappedResult.sheetBreakdown.length}):
                      </span>
                      {mappedResult.sheetBreakdown.map((tab) => (
                        <span
                          key={tab.sheetName}
                          className="rounded border border-[var(--fb-accent-border)] bg-[var(--fb-surface)] px-2 py-0.5 font-medium tabular-nums text-[var(--fb-text)]"
                        >
                          <strong>{tab.sheetName}</strong>: {tab.recordCount} rows ·{' '}
                          {formatCurrency(tab.totalAmount, currency)}
                        </span>
                      ))}
                    </div>
                  )}

                {previewMode === 'mapped' ? (
                  <div className="overflow-x-auto rounded-md border border-[var(--fb-border)]">
                    <table className="w-full min-w-[680px] border-collapse text-left text-[12.5px]">
                      <thead className="bg-[var(--fb-surface-muted)] text-[11px] font-bold uppercase text-[var(--fb-text-secondary)]">
                        <tr>
                          <th className="border-b border-r border-[var(--fb-border)] px-2.5 py-1.5">Date</th>
                          <th className="border-b border-r border-[var(--fb-border)] px-2.5 py-1.5">Customer</th>
                          <th className="border-b border-r border-[var(--fb-border)] px-2.5 py-1.5">Item</th>
                          <th className="border-b border-r border-[var(--fb-border)] px-2.5 py-1.5 text-right">Qty</th>
                          <th className="border-b border-r border-[var(--fb-border)] px-2.5 py-1.5 text-right">Unit Price</th>
                          <th className="border-b border-r border-[var(--fb-border)] px-2.5 py-1.5 text-right">Total</th>
                          <th className="border-b border-[var(--fb-border)] px-2.5 py-1.5">Notes</th>
                        </tr>
                      </thead>
                      <tbody>
                        {!mappedResult || mappedResult.previewRows.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="px-3 py-5 text-center text-[var(--fb-text-muted)]">
                              No valid rows detected with the current Header Row &amp; Mapping. Try selecting another Header Row or clicking <strong>AI Auto-Map</strong>.
                            </td>
                          </tr>
                        ) : (
                          mappedResult.previewRows.slice(0, 8).map((row, idx) => (
                            <tr
                              key={idx}
                              className={idx % 2 === 1 ? 'bg-[var(--fb-table-stripe)]' : ''}
                            >
                              <td className="whitespace-nowrap border-b border-r border-[var(--fb-border-subtle)] px-2.5 py-1.5 tabular-nums text-[var(--fb-text-secondary)]">
                                {formatDisplayDate(row.date)}
                              </td>
                              <td className="max-w-[160px] truncate border-b border-r border-[var(--fb-border-subtle)] px-2.5 py-1.5 font-medium text-[var(--fb-text)]">
                                {row.customer_name}
                              </td>
                              <td className="max-w-[180px] truncate border-b border-r border-[var(--fb-border-subtle)] px-2.5 py-1.5 text-[var(--fb-text)]">
                                {row.item_name}
                              </td>
                              <td className="border-b border-r border-[var(--fb-border-subtle)] px-2.5 py-1.5 text-right tabular-nums">
                                {formatQuantity(row.quantity)}
                              </td>
                              <td className="border-b border-r border-[var(--fb-border-subtle)] px-2.5 py-1.5 text-right tabular-nums text-[var(--fb-text-secondary)]">
                                {formatCurrency(row.unit_price, currency)}
                              </td>
                              <td className="border-b border-r border-[var(--fb-border-subtle)] px-2.5 py-1.5 text-right tabular-nums font-semibold text-[var(--fb-accent)]">
                                {formatCurrency(row.total_price, currency)}
                              </td>
                              <td className="max-w-[140px] truncate border-b border-[var(--fb-border-subtle)] px-2.5 py-1.5 text-[var(--fb-text-muted)]">
                                {row.notes}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-md border border-[var(--fb-border)]">
                    <table className="w-full border-collapse text-left text-[12px]">
                      <thead className="bg-[var(--fb-surface-muted)] text-[11px] font-semibold uppercase text-[var(--fb-text-secondary)]">
                        <tr>
                          {preview.headers.map((h) => (
                            <th
                              key={h}
                              className="whitespace-nowrap border-b border-r border-[var(--fb-border)] px-2.5 py-1.5 last:border-r-0"
                            >
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {preview.sampleRows.slice(0, 6).map((row, idx) => (
                          <tr
                            key={idx}
                            className={idx % 2 === 1 ? 'bg-[var(--fb-table-stripe)]' : ''}
                          >
                            {preview.headers.map((h) => (
                              <td
                                key={h}
                                className="max-w-[180px] truncate border-b border-r border-[var(--fb-border-subtle)] px-2.5 py-1.5 text-[var(--fb-text)] last:border-r-0"
                              >
                                {String(row[h] ?? '')}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {mappedResult && mappedResult.warnings.length > 0 && (
                  <div className="mt-2 rounded-md border border-[var(--fb-warn-border)] bg-[var(--fb-warn-soft)] px-3 py-2 text-[11.5px] text-[var(--fb-warn)]">
                    <div className="font-semibold">Cleanup notes:</div>
                    <ul className="mt-0.5 list-disc pl-4">
                      {mappedResult.warnings.slice(0, 4).map((w, i) => (
                        <li key={i}>{w}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

      {/* Footer */}
      <div className="flex items-center justify-end gap-2.5 border-t border-black/[0.06] bg-black/[0.02] px-5 py-3 dark:border-white/[0.06] dark:bg-white/[0.02]">
        <button
          type="button"
          disabled={loading || aiBusy}
          onClick={onClose}
          className="fb-focus h-9 rounded-full bg-black/[0.05] px-4 text-[13px] font-medium text-[var(--fb-text)] transition-colors hover:bg-black/[0.09] active:scale-[0.97] disabled:opacity-40 dark:bg-white/[0.08] dark:hover:bg-white/[0.14]"
        >
          Cancel
        </button>
        <button
          type="button"
          disabled={!preview || loading || aiBusy || validCount === 0}
          onClick={() => void commit()}
          className="fb-ios-cta fb-focus flex h-9 items-center gap-1.5 rounded-full px-4 text-[13px] font-semibold text-white transition-transform active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-45"
        >
          <span>
            {loading
              ? 'Importing...'
              : preview
                ? `Import ${validCount} Valid Rows${
                    allSheets && preview.sheetNames.length > 1
                      ? ` (${preview.sheetNames.length} tabs)`
                      : ''
                  }`
                : 'Import Rows'}
          </span>
        </button>
      </div>
    </SheetFrame>
  );
}
