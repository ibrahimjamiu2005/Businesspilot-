import { useEffect, useMemo, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import {
  Camera,
  CameraOff,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ClipboardPaste,
  Clock,
  PenLine,
  Plus,
  ScanBarcode,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { BusinessSettings, CurrencyCode, Product, ScanLogEntry } from '../types';
import { CURRENCY_OPTIONS, formatCurrency } from '../utils/format';
import { findProductByCode } from '../utils/productCsv';
import type { ParsedProductRow } from '../utils/productCsv';

interface MultiStockRecordModalProps {
  open: boolean;
  showGain: boolean;
  settings: BusinessSettings;
  products?: Product[];
  remainingQuota: number | null;
  planName: string;
  onClose: () => void;
  onSaveAll: (rows: ParsedProductRow[]) => { ok: boolean; added: number; error?: string };
  onRestockExisting?: (
    entries: { productId: string; quantity: number; unitPrice: number; unitCost: number }[]
  ) => void;
  onChangeCurrency?: (currency: CurrencyCode) => void;
  onScanLogged?: (entry: Omit<ScanLogEntry, 'id' | 'scannedAt'>) => void;
  onGoToBilling: () => void;
}

interface StockDraftRow {
  id: number;
  name: string;
  batchCode: string;
  stockQty: string;
  unitCost: string;
  unitPrice: string;
  expiryDate: string;
  matchedProductId?: string;
}

const PAGE_SIZE = 50;
const MAX_ROWS = 100000;
const MODAL_READER_ID = 'businesspilot-record-modal-reader';

function createBlankRow(id: number): StockDraftRow {
  return {
    id,
    name: '',
    batchCode: '',
    stockQty: '1',
    unitCost: '',
    unitPrice: '',
    expiryDate: '',
  };
}

function formatDeviceDateTime(date: Date): string {
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function parseLineToDraft(line: string, id: number): StockDraftRow | null {
  const trimmed = line.trim();
  if (!trimmed) return null;
  const parts = trimmed.includes('\t')
    ? trimmed.split('\t')
    : trimmed.split(',').map((s) => s.replace(/^"|"$/g, '').trim());
  const name = (parts[0] || '').trim();
  if (!name || /^(name|product|item|goods)$/i.test(name)) return null;
  return {
    id,
    name,
    unitPrice: (parts[1] || '').replace(/[^0-9.-]/g, ''),
    unitCost: (parts[2] || '').replace(/[^0-9.-]/g, ''),
    stockQty: (parts[3] || '1').replace(/[^0-9]/g, '') || '1',
    expiryDate: (parts[4] || '').trim(),
    batchCode: (parts[5] || '').trim(),
  };
}

export function MultiStockRecordModal({
  open,
  showGain,
  settings,
  products = [],
  remainingQuota,
  planName,
  onClose,
  onSaveAll,
  onRestockExisting,
  onChangeCurrency,
  onScanLogged,
  onGoToBilling,
}: MultiStockRecordModalProps) {
  const nextIdRef = useRef(6);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const lastScannedRef = useRef<{ code: string; time: number }>({ code: '', time: 0 });
  const productsRef = useRef(products);
  productsRef.current = products;

  const [entryMode, setEntryMode] = useState<'manual' | 'barcode'>('manual');
  const [modePanelOpen, setModePanelOpen] = useState(true);
  const [barcodeInput, setBarcodeInput] = useState('');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [scanFeedback, setScanFeedback] = useState('');
  const [deviceNow, setDeviceNow] = useState<Date>(() => new Date());

  const [rows, setRows] = useState<StockDraftRow[]>(() => [
    createBlankRow(1),
    createBlankRow(2),
    createBlankRow(3),
    createBlankRow(4),
    createBlankRow(5),
  ]);
  const [page, setPage] = useState(1);
  const [importOpen, setImportOpen] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  // Live device clock updates every second while modal is open
  useEffect(() => {
    if (!open) return;
    setDeviceNow(new Date());
    const id = window.setInterval(() => setDeviceNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, [open]);

  const stopCamera = async () => {
    const instance = scannerRef.current;
    scannerRef.current = null;
    if (instance) {
      try {
        if (instance.isScanning) await instance.stop();
        instance.clear();
      } catch {
        // Safe cleanup
      }
    }
    setCameraActive(false);
  };

  useEffect(() => {
    if (!open || entryMode !== 'barcode') {
      void stopCamera();
    }
  }, [open, entryMode]);

  useEffect(() => {
    return () => {
      void stopCamera();
    };
  }, []);

  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageStart = (safePage - 1) * PAGE_SIZE;
  const pageRows = useMemo(
    () => rows.slice(pageStart, pageStart + PAGE_SIZE),
    [rows, pageStart]
  );

  const stats = useMemo(() => {
    let validCount = 0;
    let totalUnits = 0;
    let totalRetail = 0;
    let totalCost = 0;
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (!r.name.trim()) continue;
      validCount += 1;
      const qty = Math.max(0, parseInt(r.stockQty || '0', 10) || 0);
      const buy = Math.max(0, parseFloat(r.unitCost || '0') || 0);
      const sell = Math.max(0, parseFloat(r.unitPrice || '0') || 0);
      totalUnits += qty;
      totalCost += qty * buy;
      totalRetail += qty * sell;
    }
    const netGain = totalRetail - totalCost;
    const marginPct = totalRetail > 0 ? (netGain / totalRetail) * 100 : 0;
    return { validCount, totalUnits, totalCost, totalRetail, netGain, marginPct };
  }, [rows]);

  if (!open) return null;

  const currencyOption =
    CURRENCY_OPTIONS.find((c) => c.code === settings.currency) || CURRENCY_OPTIONS[0];

  const handleClose = () => {
    void stopCamera();
    setCameraError('');
    setScanFeedback('');
    setImportOpen(false);
    setEntryMode('manual');
    setModePanelOpen(true);
    onClose();
  };

  const applyScannedBarcode = (rawCode: string, source: 'camera' | 'manual') => {
    const clean = rawCode.trim();
    if (!clean) return;

    const now = Date.now();
    if (
      source === 'camera' &&
      lastScannedRef.current.code === clean &&
      now - lastScannedRef.current.time < 1200
    ) {
      return;
    }
    lastScannedRef.current = { code: clean, time: now };

    const normalized = clean.toUpperCase();
    const matched = findProductByCode(productsRef.current, clean);

    onScanLogged?.({
      code: matched ? matched.batchCode || matched.barcode || matched.sku : normalized,
      source,
      matchedProductId: matched?.id,
      matchedProductName: matched?.name,
    });

    setRows((prev) => {
      const existingIdx = prev.findIndex(
        (r) =>
          (matched && r.matchedProductId === matched.id) ||
          (r.batchCode.trim().toUpperCase() === normalized && normalized !== '')
      );
      if (existingIdx >= 0) {
        const current = prev[existingIdx];
        const nextQty = Math.max(0, parseInt(current.stockQty || '0', 10) || 0) + 1;
        setScanFeedback(
          `Scanned ${current.name || normalized} again — quantity updated to ${nextQty}.`
        );
        const next = prev.map((r, idx) =>
          idx === existingIdx ? { ...r, stockQty: String(nextQty) } : r
        );
        setPage(Math.floor(existingIdx / PAGE_SIZE) + 1);
        return next;
      }

      const newRow: StockDraftRow = matched
        ? {
            id: nextIdRef.current++,
            name: matched.name,
            batchCode: matched.batchCode || matched.barcode || normalized,
            stockQty: '1',
            unitCost: String(matched.unitCost),
            unitPrice: String(matched.unitPrice),
            expiryDate: matched.expiryDate || '',
            matchedProductId: matched.id,
          }
        : {
            id: nextIdRef.current++,
            name: '',
            batchCode: normalized,
            stockQty: '1',
            unitCost: '',
            unitPrice: '',
            expiryDate: '',
          };

      setScanFeedback(
        matched
          ? `Found "${matched.name}" (current stock: ${matched.stockQty ?? 0}) — ready to restock.`
          : `New code "${normalized}" added — type name, buy price, and sale price in the row.`
      );

      const blankIdx = prev.findIndex((r) => !r.name.trim() && !r.batchCode.trim());
      if (blankIdx >= 0) {
        const next = prev.map((r, idx) => (idx === blankIdx ? { ...newRow, id: r.id } : r));
        setPage(Math.floor(blankIdx / PAGE_SIZE) + 1);
        return next;
      }
      const next = [newRow, ...prev].slice(0, MAX_ROWS);
      setPage(1);
      return next;
    });
  };

  const startCamera = async () => {
    setCameraError('');
    try {
      await stopCamera();
      const instance = new Html5Qrcode(MODAL_READER_ID);
      scannerRef.current = instance;
      await instance.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 240, height: 140 }, aspectRatio: 1.5 },
        (decodedText) => applyScannedBarcode(decodedText, 'camera'),
        () => {}
      );
      setCameraActive(true);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Camera permission was denied or no camera was detected.';
      setCameraError(`${msg} You can still scan with a USB scanner or type the code below.`);
      setCameraActive(false);
    }
  };

  const handleBarcodeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!barcodeInput.trim()) return;
    applyScannedBarcode(barcodeInput, 'manual');
    setBarcodeInput('');
  };

  const updateRow = (id: number, field: keyof StockDraftRow, value: string) => {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, [field]: value } : r)));
  };

  const addRows = (count: number) => {
    setError('');
    setRows((prev) => {
      const allowed = Math.min(count, MAX_ROWS - prev.length);
      if (allowed <= 0) {
        setError(`Maximum of ${MAX_ROWS.toLocaleString()} rows in one batch.`);
        return prev;
      }
      const start = nextIdRef.current;
      nextIdRef.current += allowed;
      const additions = Array.from({ length: allowed }, (_, idx) => createBlankRow(start + idx));
      const merged = [...prev, ...additions];
      setPage(Math.ceil(merged.length / PAGE_SIZE));
      return merged;
    });
  };

  const removeRow = (id: number) => {
    setRows((prev) => {
      if (prev.length <= 1) return [createBlankRow(nextIdRef.current++)];
      return prev.filter((r) => r.id !== id);
    });
  };

  const handleApplyPaste = () => {
    const lines = pasteText.split(/\r?\n/);
    const parsed: StockDraftRow[] = [];
    for (let i = 0; i < lines.length && parsed.length < MAX_ROWS; i++) {
      const draft = parseLineToDraft(lines[i], nextIdRef.current++);
      if (draft) parsed.push(draft);
    }
    if (parsed.length === 0) {
      setError('No valid lines found. Format: Name, Selling Price, Buying Price, Qty, Expiry Date, Batch Code');
      return;
    }
    setRows((prev) => {
      const filled = prev.filter((r) => r.name.trim() !== '' || r.batchCode.trim() !== '');
      const combined = [...filled, ...parsed].slice(0, MAX_ROWS);
      setPage(1);
      return combined;
    });
    setPasteText('');
    setImportOpen(false);
    setError('');
  };

  const handleCsvUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const lines = text.split(/\r?\n/);
      const parsed: StockDraftRow[] = [];
      for (let i = 0; i < lines.length && parsed.length < MAX_ROWS; i++) {
        const draft = parseLineToDraft(lines[i], nextIdRef.current++);
        if (draft) parsed.push(draft);
      }
      if (parsed.length === 0) {
        setError('Could not find product rows in that file.');
      } else {
        setRows(parsed);
        setPage(1);
        setImportOpen(false);
        setError('');
      }
    } catch {
      setError('Failed to read the uploaded file.');
    }
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleSave = () => {
    setError('');
    const newRows: ParsedProductRow[] = [];
    const restockEntries: {
      productId: string;
      quantity: number;
      unitPrice: number;
      unitCost: number;
    }[] = [];

    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const name = r.name.trim();
      if (!name) continue;
      const unitCost = Math.max(0, parseFloat(r.unitCost || '0') || 0);
      const unitPrice = Math.max(0, parseFloat(r.unitPrice || '0') || 0);
      const stockQty = Math.max(0, parseInt(r.stockQty || '0', 10) || 0);

      if (r.matchedProductId && onRestockExisting) {
        restockEntries.push({
          productId: r.matchedProductId,
          quantity: Math.max(1, stockQty),
          unitPrice,
          unitCost,
        });
      } else {
        newRows.push({
          name,
          sku: '',
          batchCode: r.batchCode.trim(),
          category: 'General',
          unitPrice,
          unitCost,
          stockQty,
          expiryDate: r.expiryDate.trim() || undefined,
          description: '',
        });
      }
    }

    if (newRows.length === 0 && restockEntries.length === 0) {
      setError('Enter at least one product name with quantity, buy price, and sale price.');
      return;
    }

    setSaving(true);
    try {
      if (newRows.length > 0) {
        const res = onSaveAll(newRows);
        if (!res.ok) {
          setError(res.error || 'Could not save goods.');
          setSaving(false);
          return;
        }
      }
      if (restockEntries.length > 0 && onRestockExisting) {
        onRestockExisting(restockEntries);
      }
      nextIdRef.current = 6;
      setRows([
        createBlankRow(1),
        createBlankRow(2),
        createBlankRow(3),
        createBlankRow(4),
        createBlankRow(5),
      ]);
      setPage(1);
      setSaving(false);
      handleClose();
    } catch {
      setError('Could not save this batch. Try saving fewer rows at once.');
      setSaving(false);
    }
  };

  const cellInput =
    'w-full rounded-md border border-[#D8CEAF] dark:border-[#2C4268] bg-white dark:bg-[#0B1424] px-2.5 py-2 text-xs text-[#14233C] dark:text-[#F2EFE6] placeholder:text-[#8C99AE] focus:border-[#1D3B6E] dark:focus:border-[#F5D77A] focus:outline-none';

  return (
    <div
      className="fixed inset-0 z-50 flex items-stretch sm:items-center justify-center bg-[#14294D]/65 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      {/* Full-viewport height on mobile so rows ALWAYS have ample space; only Header + Save Bar are pinned */}
      <div className="w-full h-[100dvh] sm:h-[92vh] sm:max-w-7xl flex flex-col sm:rounded-xl border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] shadow-2xl overflow-hidden">
        {/* Compact Pinned Header */}
        <div className="flex items-center justify-between gap-2 border-b border-[#223E6F] bg-[#14294D] text-[#FAF7EE] px-3 sm:px-5 py-3 shrink-0">
          <div className="min-w-0">
            <h2 className="font-display text-base sm:text-lg font-bold tracking-tight leading-tight">
              Record Goods
            </h2>
            <p className="flex items-center gap-1.5 text-[11px] font-mono tabular-nums text-[#F5D77A] truncate">
              <Clock className="w-3 h-3 shrink-0" />
              <span>{formatDeviceDateTime(deviceNow)}</span>
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onChangeCurrency && (
              <select
                value={settings.currency}
                onChange={(e) => onChangeCurrency(e.target.value as CurrencyCode)}
                aria-label="Choose currency"
                className="rounded-md border border-[#2A497D] bg-[#0F203D] px-2 py-1.5 text-xs font-medium text-[#F5D77A] focus:border-[#F5D77A] focus:outline-none max-w-[130px] sm:max-w-none"
              >
                {CURRENCY_OPTIONS.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.label}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={handleClose}
              aria-label="Close record goods modal"
              className="rounded-md p-1.5 text-[#C7D4EA] hover:bg-[#223E6F] hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Single Scrollable Workspace (min-h-0 guarantees rows NEVER collapse to 0px) */}
        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden bg-[#FAF7EE]/40 dark:bg-[#0B1424]/40">
          {/* Compact Collapsible Mode Bar */}
          <div className="border-b border-[#E6DFC8] dark:border-[#233554] bg-[#FAF7EE] dark:bg-[#0F1B2E] px-3 sm:px-5">
            {!modePanelOpen ? (
              <button
                type="button"
                onClick={() => setModePanelOpen(true)}
                className="w-full py-2 flex items-center justify-between gap-2 text-xs text-[#14233C] dark:text-[#F2EFE6] hover:text-[#1D3B6E] dark:hover:text-[#F5D77A]"
              >
                <span className="inline-flex items-center gap-2 font-semibold">
                  {entryMode === 'manual' ? (
                    <PenLine className="w-3.5 h-3.5 text-[#1D3B6E] dark:text-[#F5D77A]" />
                  ) : (
                    <ScanBarcode className="w-3.5 h-3.5 text-[#1D3B6E] dark:text-[#F5D77A]" />
                  )}
                  <span>
                    {entryMode === 'manual' ? 'Input Name Manually' : 'Record with Barcode'}
                  </span>
                </span>
                <span className="inline-flex items-center gap-1 text-[11px] text-[#4B5E7B] dark:text-[#9FB0CC]">
                  <span>Switch mode</span>
                  <ChevronDown className="w-4 h-4" />
                </span>
              </button>
            ) : (
              <div className="py-2.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-[#4B5E7B] dark:text-[#9FB0CC]">
                    Mode (click to hide)
                  </span>
                  <button
                    type="button"
                    onClick={() => setModePanelOpen(false)}
                    aria-label="Hide mode options"
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[#4B5E7B] dark:text-[#9FB0CC] hover:text-[#1D3B6E] dark:hover:text-[#F5D77A]"
                  >
                    <span>Hide</span>
                    <ChevronUp className="w-4 h-4" />
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEntryMode('manual');
                      setScanFeedback('');
                      setModePanelOpen(false);
                    }}
                    className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-left transition-colors ${
                      entryMode === 'manual'
                        ? 'border-[#1D3B6E] dark:border-[#F5D77A] bg-[#1D3B6E] text-white'
                        : 'border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] text-[#14233C] dark:text-[#F2EFE6]'
                    }`}
                  >
                    <PenLine
                      className={`w-4 h-4 shrink-0 ${
                        entryMode === 'manual' ? 'text-[#F5D77A]' : 'text-[#1D3B6E] dark:text-[#F5D77A]'
                      }`}
                    />
                    <span className="text-xs sm:text-sm font-semibold truncate">
                      Input Manually
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setEntryMode('barcode');
                      setModePanelOpen(false);
                    }}
                    className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-left transition-colors ${
                      entryMode === 'barcode'
                        ? 'border-[#1D3B6E] dark:border-[#F5D77A] bg-[#1D3B6E] text-white'
                        : 'border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] text-[#14233C] dark:text-[#F2EFE6]'
                    }`}
                  >
                    <ScanBarcode
                      className={`w-4 h-4 shrink-0 ${
                        entryMode === 'barcode' ? 'text-[#F5D77A]' : 'text-[#1D3B6E] dark:text-[#F5D77A]'
                      }`}
                    />
                    <span className="text-xs sm:text-sm font-semibold truncate">
                      Scan Barcode
                    </span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Barcode Panel — shown ONLY when user picks Barcode mode */}
          {entryMode === 'barcode' && (
            <div className="border-b border-[#E6DFC8] dark:border-[#233554] bg-[#FAF7EE] dark:bg-[#0B1424] px-3 sm:px-5 py-3 space-y-2">
              <div className="flex flex-col sm:flex-row gap-2">
                <form onSubmit={handleBarcodeSubmit} className="flex-1 flex gap-2">
                  <input
                    type="text"
                    value={barcodeInput}
                    onChange={(e) => setBarcodeInput(e.target.value)}
                    placeholder="Scan barcode or type code & press Enter..."
                    autoFocus
                    className="flex-1 rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] px-3 py-2 text-xs font-mono uppercase focus:border-[#1D3B6E] dark:focus:border-[#F5D77A] focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="rounded-md bg-[#1D3B6E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#16305B] whitespace-nowrap"
                  >
                    Add Code
                  </button>
                </form>
                <button
                  type="button"
                  onClick={() => (cameraActive ? void stopCamera() : void startCamera())}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-md border px-3.5 py-2 text-xs font-semibold whitespace-nowrap ${
                    cameraActive
                      ? 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300'
                      : 'border-[#1D3B6E]/40 bg-white dark:bg-[#121F35] text-[#1D3B6E] dark:text-[#F5D77A]'
                  }`}
                >
                  {cameraActive ? <CameraOff className="w-3.5 h-3.5" /> : <Camera className="w-3.5 h-3.5" />}
                  {cameraActive ? 'Stop Camera' : 'Use Camera'}
                </button>
              </div>
              {cameraError && (
                <div className="rounded border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 px-3 py-1.5 text-[11px] text-rose-700 dark:text-rose-300">
                  {cameraError}
                </div>
              )}
              {scanFeedback && (
                <div className="rounded border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-1.5 text-[11px] text-emerald-800 dark:text-emerald-300">
                  {scanFeedback}
                </div>
              )}
              <div
                id={MODAL_READER_ID}
                className={cameraActive ? 'w-full max-w-sm mx-auto rounded-md overflow-hidden border border-[#E6DFC8] dark:border-[#233554]' : 'hidden'}
              />
            </div>
          )}

          {/* Always-Visible Add Row Toolbar (sticky at top of scroll area) */}
          <div className="sticky top-0 z-20 border-b border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] px-3 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-2 shadow-sm">
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={() => addRows(1)}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#1D3B6E] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#16305B]"
              >
                <Plus className="w-3.5 h-3.5 text-[#F5D77A]" />
                Add Row
              </button>
              <button
                type="button"
                onClick={() => addRows(5)}
                className="rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-[#FAF7EE] dark:bg-[#0B1424] px-2.5 py-1.5 text-xs font-medium text-[#14233C] dark:text-[#F2EFE6]"
              >
                +5
              </button>
              <button
                type="button"
                onClick={() => addRows(10)}
                className="rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-[#FAF7EE] dark:bg-[#0B1424] px-2.5 py-1.5 text-xs font-medium text-[#14233C] dark:text-[#F2EFE6]"
              >
                +10
              </button>
              <button
                type="button"
                onClick={() => addRows(50)}
                className="rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-[#FAF7EE] dark:bg-[#0B1424] px-2.5 py-1.5 text-xs font-medium text-[#14233C] dark:text-[#F2EFE6]"
              >
                +50
              </button>
              <span className="text-[11px] font-mono tabular-nums text-[#4B5E7B] dark:text-[#9FB0CC] ml-1">
                {rows.length.toLocaleString()} row{rows.length === 1 ? '' : 's'}
                {remainingQuota !== null ? ` · ${remainingQuota} left (${planName})` : ''}
              </span>
            </div>

            <button
              type="button"
              onClick={() => setImportOpen((v) => !v)}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-[#4B5E7B] dark:text-[#9FB0CC] hover:text-[#1D3B6E] dark:hover:text-[#F5D77A] underline"
            >
              <Upload className="w-3 h-3" />
              {importOpen ? 'Hide CSV' : 'CSV (Optional)'}
            </button>
          </div>

          {error && (
            <div className="mx-3 sm:mx-5 mt-3 rounded-md border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between gap-2">
              <span>{error}</span>
              {remainingQuota === 0 && (
                <button
                  type="button"
                  onClick={() => {
                    handleClose();
                    onGoToBilling();
                  }}
                  className="underline font-semibold whitespace-nowrap"
                >
                  Upgrade Plan
                </button>
              )}
            </div>
          )}

          {/* Optional Paste / CSV Drawer */}
          {importOpen && (
            <div className="mx-3 sm:mx-5 mt-3 rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-[#FAF7EE] dark:bg-[#0F1B2E] p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC]">
                  Optional: paste rows (<span className="font-mono">Name, Sale, Buy, Qty, Expiry, Code</span>) or load a CSV file.
                </p>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1 rounded border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] px-2.5 py-1 text-xs font-medium"
                >
                  <Upload className="w-3 h-3" />
                  Choose CSV / TXT
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,.txt,.tsv"
                  onChange={handleCsvUpload}
                  className="hidden"
                />
              </div>
              <textarea
                rows={3}
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                placeholder={'Rice 50kg, 75000, 62000, 20, 2027-06-30, BCH-001'}
                className="w-full rounded border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] px-3 py-2 text-xs font-mono"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setImportOpen(false)}
                  className="rounded border border-[#E6DFC8] dark:border-[#233554] px-3 py-1 text-xs"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={handleApplyPaste}
                  className="inline-flex items-center gap-1 rounded bg-[#1D3B6E] px-3 py-1 text-xs font-medium text-white"
                >
                  <ClipboardPaste className="w-3 h-3" />
                  Add Rows
                </button>
              </div>
            </div>
          )}

          {/* Guaranteed-Visible Goods Entry Table & Mobile Cards */}
          <div className="p-3 sm:p-5 space-y-3 min-h-[300px]">
            {/* Desktop / Tablet Spreadsheet Table */}
            <div className="hidden md:block rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[1020px]">
                <thead className="bg-[#FAF7EE] dark:bg-[#0B1424]">
                  <tr className="border-b border-[#E6DFC8] dark:border-[#233554] text-[11px] font-semibold uppercase tracking-wide text-[#4B5E7B] dark:text-[#9FB0CC]">
                    <th className="py-2.5 pl-3 pr-2 w-9">#</th>
                    <th className="py-2.5 px-2 min-w-[190px]">Goods Name *</th>
                    <th className="py-2.5 px-2 w-28">Code</th>
                    <th className="py-2.5 px-2 w-20 text-right">Qty *</th>
                    <th className="py-2.5 px-2 w-28 text-right">
                      Unit Buy ({currencyOption.symbol})
                    </th>
                    <th className="py-2.5 px-2 w-28 text-right">
                      Unit Sale ({currencyOption.symbol})
                    </th>
                    {showGain && (
                      <th className="py-2.5 px-2 w-28 text-right">Total Buy</th>
                    )}
                    <th className="py-2.5 px-2 w-28 text-right">Total Sale</th>
                    {showGain && (
                      <th className="py-2.5 px-2 w-32 text-right">Gain / Loss</th>
                    )}
                    <th className="py-2.5 px-2 w-32">Expiry</th>
                    <th className="py-2.5 pl-1 pr-2 w-9" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0EBD8] dark:divide-[#1D2D48]">
                  {pageRows.map((row, idx) => {
                    const qty = Math.max(0, parseInt(row.stockQty || '0', 10) || 0);
                    const cost = Math.max(0, parseFloat(row.unitCost || '0') || 0);
                    const sell = Math.max(0, parseFloat(row.unitPrice || '0') || 0);
                    const hasPrices = row.unitCost !== '' || row.unitPrice !== '';
                    const rowTotalBuy = cost * qty;
                    const rowTotalSale = sell * qty;
                    const rowGain = rowTotalSale - rowTotalBuy;
                    const rowIsLoss = rowGain < 0;

                    return (
                      <tr key={row.id} className="hover:bg-[#FAF7EE]/50 dark:hover:bg-[#192A46]/40">
                        <td className="py-2 pl-3 pr-2 text-xs font-mono text-[#7A8AA3]">
                          {pageStart + idx + 1}
                        </td>
                        <td className="py-2 px-2">
                          <input
                            type="text"
                            value={row.name}
                            onChange={(e) => updateRow(row.id, 'name', e.target.value)}
                            placeholder="e.g. Rice 50kg"
                            className={cellInput}
                          />
                          {row.matchedProductId && onRestockExisting && (
                            <span className="mt-0.5 block text-[10px] font-medium text-emerald-700 dark:text-emerald-400">
                              Restocking existing product
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-2">
                          <input
                            type="text"
                            value={row.batchCode}
                            onChange={(e) => updateRow(row.id, 'batchCode', e.target.value)}
                            placeholder="BCH-001"
                            className={`${cellInput} font-mono uppercase`}
                          />
                        </td>
                        <td className="py-2 px-2">
                          <input
                            type="number"
                            min="0"
                            step="1"
                            value={row.stockQty}
                            onChange={(e) => updateRow(row.id, 'stockQty', e.target.value)}
                            placeholder="1"
                            className={`${cellInput} font-mono text-right`}
                          />
                        </td>
                        <td className="py-2 px-2">
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={row.unitCost}
                            onChange={(e) => updateRow(row.id, 'unitCost', e.target.value)}
                            placeholder="0.00"
                            className={`${cellInput} font-mono text-right`}
                          />
                        </td>
                        <td className="py-2 px-2">
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={row.unitPrice}
                            onChange={(e) => updateRow(row.id, 'unitPrice', e.target.value)}
                            placeholder="0.00"
                            className={`${cellInput} font-mono text-right`}
                          />
                        </td>
                        {showGain && (
                          <td className="py-2 px-2 text-right font-mono text-xs text-[#4B5E7B] dark:text-[#9FB0CC] whitespace-nowrap">
                            {row.unitCost !== '' && qty > 0
                              ? formatCurrency(rowTotalBuy, settings.currency)
                              : '—'}
                          </td>
                        )}
                        <td className="py-2 px-2 text-right font-mono text-xs font-semibold text-[#1D3B6E] dark:text-[#F5D77A] whitespace-nowrap">
                          {row.unitPrice !== '' && qty > 0
                            ? formatCurrency(rowTotalSale, settings.currency)
                            : '—'}
                        </td>
                        {showGain && (
                          <td className="py-2 px-2 text-right whitespace-nowrap">
                            {hasPrices && qty > 0 ? (
                              <div>
                                <span
                                  className={`font-mono text-xs font-bold ${
                                    rowIsLoss
                                      ? 'text-rose-600 dark:text-rose-400'
                                      : 'text-emerald-700 dark:text-emerald-400'
                                  }`}
                                >
                                  {rowIsLoss ? '' : '+'}
                                  {formatCurrency(rowGain, settings.currency)}
                                </span>
                                <span
                                  className={`block text-[10px] font-medium ${
                                    rowIsLoss
                                      ? 'text-rose-600 dark:text-rose-400'
                                      : 'text-emerald-700/80 dark:text-emerald-400/80'
                                  }`}
                                >
                                  {rowIsLoss ? 'Loss' : rowGain === 0 ? 'Even' : 'Gain'}
                                </span>
                              </div>
                            ) : (
                              <span className="text-xs text-[#9AA8BE]">—</span>
                            )}
                          </td>
                        )}
                        <td className="py-2 px-2">
                          <input
                            type="date"
                            value={row.expiryDate}
                            onChange={(e) => updateRow(row.id, 'expiryDate', e.target.value)}
                            className={cellInput}
                          />
                        </td>
                        <td className="py-2 pl-1 pr-2 text-right">
                          <button
                            type="button"
                            onClick={() => removeRow(row.id)}
                            aria-label="Remove row"
                            className="rounded p-1.5 text-[#7A8AA3] hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Card-per-Row Editor (all inputs clearly stacked, ZERO horizontal scroll) */}
            <div className="md:hidden space-y-2.5">
              {pageRows.map((row, idx) => {
                const qty = Math.max(0, parseInt(row.stockQty || '0', 10) || 0);
                const cost = Math.max(0, parseFloat(row.unitCost || '0') || 0);
                const sell = Math.max(0, parseFloat(row.unitPrice || '0') || 0);
                const hasPrices = row.unitCost !== '' || row.unitPrice !== '';
                const rowTotalBuy = cost * qty;
                const rowTotalSale = sell * qty;
                const rowGain = rowTotalSale - rowTotalBuy;
                const rowIsLoss = rowGain < 0;

                return (
                  <div
                    key={row.id}
                    className="rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-mono font-bold text-[#1D3B6E] dark:text-[#F5D77A]">
                        Item Row #{pageStart + idx + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() => removeRow(row.id)}
                        aria-label="Remove row"
                        className="rounded p-1 text-[#7A8AA3] hover:text-rose-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div className="col-span-2">
                        <label className="block text-[10px] font-semibold uppercase text-[#4B5E7B] dark:text-[#9FB0CC] mb-0.5">
                          Goods Name *
                        </label>
                        <input
                          type="text"
                          value={row.name}
                          onChange={(e) => updateRow(row.id, 'name', e.target.value)}
                          placeholder="e.g. Rice 50kg"
                          className={cellInput}
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-semibold uppercase text-[#4B5E7B] dark:text-[#9FB0CC] mb-0.5">
                          Quantity *
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="1"
                          value={row.stockQty}
                          onChange={(e) => updateRow(row.id, 'stockQty', e.target.value)}
                          className={`${cellInput} font-mono`}
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-semibold uppercase text-[#4B5E7B] dark:text-[#9FB0CC] mb-0.5">
                          Code / Barcode
                        </label>
                        <input
                          type="text"
                          value={row.batchCode}
                          onChange={(e) => updateRow(row.id, 'batchCode', e.target.value)}
                          placeholder="Optional"
                          className={`${cellInput} font-mono uppercase`}
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-semibold uppercase text-[#4B5E7B] dark:text-[#9FB0CC] mb-0.5">
                          Unit Buy ({currencyOption.symbol})
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={row.unitCost}
                          onChange={(e) => updateRow(row.id, 'unitCost', e.target.value)}
                          placeholder="0.00"
                          className={`${cellInput} font-mono`}
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-semibold uppercase text-[#4B5E7B] dark:text-[#9FB0CC] mb-0.5">
                          Unit Sale ({currencyOption.symbol})
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={row.unitPrice}
                          onChange={(e) => updateRow(row.id, 'unitPrice', e.target.value)}
                          placeholder="0.00"
                          className={`${cellInput} font-mono`}
                        />
                      </div>
                      <div className="col-span-2">
                        <label className="block text-[10px] font-semibold uppercase text-[#4B5E7B] dark:text-[#9FB0CC] mb-0.5">
                          Expiry Date (optional)
                        </label>
                        <input
                          type="date"
                          value={row.expiryDate}
                          onChange={(e) => updateRow(row.id, 'expiryDate', e.target.value)}
                          className={cellInput}
                        />
                      </div>
                    </div>
                    {hasPrices && qty > 0 && (
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E6DFC8] dark:border-[#233554] text-[11px] font-mono">
                        {showGain && (
                          <span className="text-[#4B5E7B] dark:text-[#9FB0CC]">
                            Buy: {formatCurrency(rowTotalBuy, settings.currency)}
                          </span>
                        )}
                        <span className="font-semibold text-[#1D3B6E] dark:text-[#F5D77A]">
                          Sale: {formatCurrency(rowTotalSale, settings.currency)}
                        </span>
                        {showGain && (
                          <span
                            className={`font-bold ${
                              rowIsLoss
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-emerald-700 dark:text-emerald-400'
                            }`}
                          >
                            {rowIsLoss ? 'Loss ' : 'Gain +'}
                            {formatCurrency(
                              rowIsLoss ? Math.abs(rowGain) : rowGain,
                              settings.currency
                            )}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Bottom Add Row Shortcut + Pagination */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => addRows(1)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-dashed border-[#1D3B6E]/60 dark:border-[#F5D77A]/60 bg-[#EBF1FA]/70 dark:bg-[#1E3B6E]/70 px-3.5 py-2 text-xs font-semibold text-[#1D3B6E] dark:text-[#F5D77A]"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Another Row
                </button>
                <button
                  type="button"
                  onClick={() => addRows(10)}
                  className="rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] px-2.5 py-2 text-xs font-medium"
                >
                  +10 Rows
                </button>
              </div>

              {totalPages > 1 && (
                <div className="inline-flex items-center gap-1 text-xs">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="rounded border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] p-1 disabled:opacity-40"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <span className="font-mono px-1.5">
                    Page {safePage} / {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="rounded border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] p-1 disabled:opacity-40"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>

            {/* Real-Time Summary Totals (inside scroll area so they NEVER crush the rows!) */}
            <div className={`grid grid-cols-2 ${showGain ? 'lg:grid-cols-4' : 'lg:grid-cols-2'} gap-2.5 pt-2`}>
              <div className="rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] px-3 py-2">
                <div className="text-[10px] uppercase tracking-wide text-[#4B5E7B] dark:text-[#9FB0CC]">
                  Total Units ({stats.validCount} items)
                </div>
                <div className="font-mono text-sm font-bold text-[#14233C] dark:text-[#F2EFE6]">
                  {stats.totalUnits.toLocaleString()}
                </div>
              </div>
              <div className="rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] px-3 py-2">
                <div className="text-[10px] uppercase tracking-wide text-[#4B5E7B] dark:text-[#9FB0CC]">
                  Total Sale Value ({settings.currency})
                </div>
                <div className="font-mono text-sm font-bold text-[#1D3B6E] dark:text-[#F5D77A]">
                  {formatCurrency(stats.totalRetail, settings.currency)}
                </div>
              </div>
              {showGain && (
                <>
                  <div className="rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] px-3 py-2">
                    <div className="text-[10px] uppercase tracking-wide text-[#4B5E7B] dark:text-[#9FB0CC]">
                      Total Buy Cost ({settings.currency})
                    </div>
                    <div className="font-mono text-sm font-bold text-[#14233C] dark:text-[#F2EFE6]">
                      {formatCurrency(stats.totalCost, settings.currency)}
                    </div>
                  </div>
                  <div
                    className={`rounded-md border px-3 py-2 ${
                      stats.netGain < 0
                        ? 'border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40'
                        : 'border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40'
                    }`}
                  >
                    <div className="text-[10px] uppercase tracking-wide text-[#4B5E7B] dark:text-[#9FB0CC]">
                      Real-Time {stats.netGain < 0 ? 'Loss' : 'Gain'}
                    </div>
                    <div
                      className={`font-mono text-sm font-bold ${
                        stats.netGain < 0
                          ? 'text-rose-700 dark:text-rose-300'
                          : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {stats.netGain > 0 ? '+' : ''}
                      {formatCurrency(stats.netGain, settings.currency)}
                      {stats.totalRetail > 0 ? ` (${stats.marginPct.toFixed(1)}%)` : ''}
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Slim Pinned Bottom Save Bar (~56px total height) */}
        <div className="border-t border-[#E6DFC8] dark:border-[#233554] bg-[#FAF7EE] dark:bg-[#0F1B2E] px-3 sm:px-5 py-2.5 flex items-center justify-between gap-2 shrink-0">
          <div className="text-xs font-mono tabular-nums min-w-0 truncate">
            {showGain ? (
              <span
                className={
                  stats.netGain < 0
                    ? 'font-bold text-rose-700 dark:text-rose-300'
                    : 'font-bold text-emerald-700 dark:text-emerald-400'
                }
              >
                {stats.netGain < 0 ? 'Loss ' : 'Gain +'}
                {formatCurrency(
                  stats.netGain < 0 ? Math.abs(stats.netGain) : stats.netGain,
                  settings.currency
                )}
              </span>
            ) : (
              <span className="font-bold text-[#1D3B6E] dark:text-[#F5D77A]">
                {formatCurrency(stats.totalRetail, settings.currency)}
              </span>
            )}
            <span className="hidden sm:inline text-[#4B5E7B] dark:text-[#9FB0CC] ml-2">
              · {stats.validCount} item{stats.validCount === 1 ? '' : 's'}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleClose}
              className="rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] px-3.5 py-2 text-xs font-semibold text-[#14233C] dark:text-[#F2EFE6]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving || stats.validCount === 0}
              onClick={handleSave}
              className="rounded-md bg-[#1D3B6E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#16305B] disabled:opacity-50 whitespace-nowrap"
            >
              {saving
                ? 'Saving...'
                : `Save ${stats.validCount.toLocaleString()} Item${stats.validCount === 1 ? '' : 's'}`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
