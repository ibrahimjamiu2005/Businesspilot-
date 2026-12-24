import { useEffect, useMemo, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import {
  Calculator,
  Camera,
  CameraOff,
  ClipboardList,
  Minus,
  PackagePlus,
  Plus,
  Printer,
  ScanBarcode,
  Search,
  ShoppingCart,
  Trash2,
} from 'lucide-react';
import type {
  BusinessSettings,
  Product,
  SaleLineItem,
  ScanLogEntry,
} from '../types';
import { formatCurrency, generateId } from '../utils/format';
import { findProductByCode } from '../utils/productCsv';

interface BatchScannerViewProps {
  initialMode?: 'record' | 'sell';
  products: Product[];
  scanLogs: ScanLogEntry[];
  settings: BusinessSettings;
  onScanLogged: (entry: Omit<ScanLogEntry, 'id' | 'scannedAt'>) => void;
  onClearLogs: () => void;
  onCreateProductWithCode: (batchCode: string) => void;
  onSellProduct: (product: Product) => void;
  onSellCart: (items: SaleLineItem[]) => void;
  onRecordScannedToStock: (
    entries: { productId: string; quantity: number; unitPrice: number }[]
  ) => void;
  onOpenManualRecord?: () => void;
}

interface ScannedCartEntry {
  productId: string;
  name: string;
  sku: string;
  batchCode: string;
  unitPrice: number;
  unitCost: number;
  stockQty?: number;
  quantity: number;
}

const READER_ELEMENT_ID = 'businesspilot-batch-reader';
const SCANNER_DATALIST_ID = 'businesspilot-scanner-products';

function findProductByCodeOrName(products: Product[], raw: string): Product | null {
  const byCode = findProductByCode(products, raw);
  if (byCode) return byCode;
  const q = raw.trim().toLowerCase();
  if (!q) return null;
  return (
    products.find((p) => p.name.trim().toLowerCase() === q) ??
    products.find((p) => p.name.trim().toLowerCase().includes(q)) ??
    null
  );
}

export function BatchScannerView({
  initialMode = 'sell',
  products,
  scanLogs,
  settings,
  onScanLogged,
  onClearLogs,
  onCreateProductWithCode,
  onSellProduct,
  onSellCart,
  onRecordScannedToStock,
  onOpenManualRecord,
}: BatchScannerViewProps) {
  const [mode, setMode] = useState<'record' | 'sell'>(initialMode);
  const [manualCode, setManualCode] = useState('');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [scanEntries, setScanEntries] = useState<ScannedCartEntry[]>([]);
  const [showCalculatedTable, setShowCalculatedTable] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [feedbackError, setFeedbackError] = useState(false);
  const [lastResult, setLastResult] = useState<{
    code: string;
    product: Product | null;
    source: 'camera' | 'manual';
  } | null>(null);

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const lastScannedRef = useRef<{ code: string; time: number }>({ code: '', time: 0 });
  const breakdownRef = useRef<HTMLDivElement | null>(null);
  const productsRef = useRef(products);
  productsRef.current = products;

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  const stopCamera = async () => {
    const instance = scannerRef.current;
    scannerRef.current = null;
    if (instance) {
      try {
        if (instance.isScanning) {
          await instance.stop();
        }
        instance.clear();
      } catch {
        // Safe cleanup
      }
    }
    setCameraActive(false);
  };

  useEffect(() => {
    return () => {
      void stopCamera();
    };
  }, []);

  const addProductToList = (matched: Product) => {
    if (mode === 'sell' && typeof matched.stockQty === 'number' && matched.stockQty <= 0) {
      setFeedbackError(true);
      setFeedback(`"${matched.name}" is not in stock (0 available). Cannot sell — switch to Record Stock to restock.`);
      return;
    }

    setScanEntries((prev) => {
      const existing = prev.find((e) => e.productId === matched.id);
      if (existing) {
        const nextQty = existing.quantity + 1;
        if (
          mode === 'sell' &&
          typeof matched.stockQty === 'number' &&
          nextQty > matched.stockQty
        ) {
          setFeedbackError(true);
          setFeedback(
            `Not enough stock for "${matched.name}" — only ${matched.stockQty} available.`
          );
          return prev;
        }
        setFeedbackError(false);
        setFeedback(
          `Added ${matched.name} again — qty ${nextQty} · selling price ${formatCurrency(matched.unitPrice, settings.currency)}.`
        );
        return prev.map((e) =>
          e.productId === matched.id ? { ...e, quantity: nextQty } : e
        );
      }
      setFeedbackError(false);
      setFeedback(
        `Added ${matched.name} — recorded selling price: ${formatCurrency(matched.unitPrice, settings.currency)}.`
      );
      return [
        {
          productId: matched.id,
          name: matched.name,
          sku: matched.sku,
          batchCode: matched.batchCode || matched.barcode || matched.sku,
          unitPrice: matched.unitPrice,
          unitCost: matched.unitCost,
          stockQty: matched.stockQty,
          quantity: 1,
        },
        ...prev,
      ];
    });
  };

  const processCode = (rawCode: string, source: 'camera' | 'manual') => {
    const clean = rawCode.trim();
    if (!clean) return;

    const now = Date.now();
    if (
      source === 'camera' &&
      lastScannedRef.current.code === clean &&
      now - lastScannedRef.current.time < 1400
    ) {
      return;
    }
    lastScannedRef.current = { code: clean, time: now };

    const matched = findProductByCodeOrName(productsRef.current, clean);
    setLastResult({ code: clean, product: matched, source });
    onScanLogged({
      code: matched ? matched.batchCode || matched.barcode || matched.sku : clean.toUpperCase(),
      source,
      matchedProductId: matched?.id,
      matchedProductName: matched?.name,
    });

    if (matched) {
      addProductToList(matched);
    } else {
      setFeedbackError(true);
      setFeedback(`"${clean}" is not in stock or catalog yet. Add it below before selling.`);
    }
  };

  const startCamera = async () => {
    setCameraError('');
    try {
      await stopCamera();
      const instance = new Html5Qrcode(READER_ELEMENT_ID);
      scannerRef.current = instance;
      await instance.start(
        { facingMode: 'environment' },
        {
          fps: 10,
          qrbox: { width: 250, height: 150 },
          aspectRatio: 1.5,
        },
        (decodedText) => {
          processCode(decodedText, 'camera');
        },
        () => {
          // Ignore frame-level decode misses
        }
      );
      setCameraActive(true);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Camera permission was denied or no camera was detected.';
      setCameraError(
        `${msg} You can still type the product name, barcode, or use a USB scanner below.`
      );
      setCameraActive(false);
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualCode.trim()) return;
    processCode(manualCode, 'manual');
    setManualCode('');
  };

  const updateEntryQty = (productId: string, nextQty: number) => {
    const safeQty = Math.max(1, Math.floor(nextQty) || 1);
    const target = scanEntries.find((e) => e.productId === productId);
    if (
      mode === 'sell' &&
      target &&
      typeof target.stockQty === 'number' &&
      safeQty > target.stockQty
    ) {
      setFeedbackError(true);
      setFeedback(
        target.stockQty <= 0
          ? `"${target.name}" is not in stock (0 available).`
          : `Not enough stock for "${target.name}" — only ${target.stockQty} available.`
      );
      return;
    }
    setFeedbackError(false);
    setScanEntries((prev) =>
      prev.map((e) => (e.productId === productId ? { ...e, quantity: safeQty } : e))
    );
  };

  const updateEntryPrice = (productId: string, nextPrice: number) => {
    const safePrice = Math.max(0, Number.isFinite(nextPrice) ? nextPrice : 0);
    setScanEntries((prev) =>
      prev.map((e) => (e.productId === productId ? { ...e, unitPrice: safePrice } : e))
    );
  };

  const removeEntry = (productId: string) => {
    setScanEntries((prev) => prev.filter((e) => e.productId !== productId));
  };

  const searchMatches = useMemo(() => {
    const q = manualCode.trim().toLowerCase();
    if (!q) return [];
    return products
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          (p.barcode || '').toLowerCase().includes(q) ||
          (p.batchCode || '').toLowerCase().includes(q)
      )
      .slice(0, 7);
  }, [manualCode, products]);

  const cartSummary = useMemo(() => {
    const totalUnits = scanEntries.reduce((sum, e) => sum + e.quantity, 0);
    const totalAmount = scanEntries.reduce((sum, e) => sum + e.quantity * e.unitPrice, 0);
    return { totalUnits, totalAmount };
  }, [scanEntries]);

  const handleCalculateAll = () => {
    if (scanEntries.length === 0) return;
    setShowCalculatedTable(true);
    window.setTimeout(() => {
      breakdownRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 50);
  };

  const handleProceedToReceipt = () => {
    if (scanEntries.length === 0) return;
    const outItem = scanEntries.find(
      (e) => typeof e.stockQty === 'number' && e.stockQty <= 0
    );
    if (outItem) {
      setFeedbackError(true);
      setFeedback(`"${outItem.name}" is not in stock (0 available). Remove it or restock before selling.`);
      return;
    }
    const overItem = scanEntries.find(
      (e) => typeof e.stockQty === 'number' && e.quantity > e.stockQty
    );
    if (overItem) {
      setFeedbackError(true);
      setFeedback(
        `Not enough stock for "${overItem.name}" — only ${overItem.stockQty} available (requested ${overItem.quantity}).`
      );
      return;
    }
    const lineItems: SaleLineItem[] = scanEntries.map((entry) => ({
      id: generateId('li'),
      productId: entry.productId,
      batchCode: entry.batchCode || undefined,
      name: entry.name,
      quantity: entry.quantity,
      unitPrice: entry.unitPrice,
      unitCost: entry.unitCost,
    }));
    onSellCart(lineItems);
    setScanEntries([]);
    setShowCalculatedTable(false);
    setFeedback('');
    setFeedbackError(false);
  };

  const handleAddAllToStock = () => {
    if (scanEntries.length === 0) return;
    onRecordScannedToStock(
      scanEntries.map((e) => ({
        productId: e.productId,
        quantity: e.quantity,
        unitPrice: e.unitPrice,
      }))
    );
    setScanEntries([]);
    setShowCalculatedTable(false);
    setFeedback('Recorded scanned quantities and updated prices immediately.');
  };

  return (
    <div className="space-y-6">
      <datalist id={SCANNER_DATALIST_ID}>
        {products.map((p) => (
          <option
            key={p.id}
            value={p.name}
            label={`${p.batchCode || p.sku} · ${formatCurrency(p.unitPrice, settings.currency)}`}
          />
        ))}
      </datalist>

      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#14233C] dark:text-[#F2EFE6]">
            {mode === 'sell' ? 'Sell & Scan Goods' : 'Record & Scan Stock'}
          </h1>
          <p className="mt-1 text-sm text-[#4B5E7B] dark:text-[#9FB0CC]">
            {mode === 'sell'
              ? 'Scan a barcode or enter the product name to see its selling price, adjust quantities, tap Calculate All, then print receipt.'
              : 'Record goods with barcode, camera scan, or product name. Scanning the same product twice records it twice.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] p-1 text-xs">
            <button
              type="button"
              onClick={() => setMode('sell')}
              className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 font-medium transition-colors whitespace-nowrap ${
                mode === 'sell'
                  ? 'bg-[#1D3B6E] text-white'
                  : 'text-[#4B5E7B] dark:text-[#9FB0CC] hover:text-[#14233C] dark:hover:text-white'
              }`}
            >
              <ShoppingCart className="w-3.5 h-3.5" />
              Sell
            </button>
            <button
              type="button"
              onClick={() => setMode('record')}
              className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 font-medium transition-colors whitespace-nowrap ${
                mode === 'record'
                  ? 'bg-[#1D3B6E] text-white'
                  : 'text-[#4B5E7B] dark:text-[#9FB0CC] hover:text-[#14233C] dark:hover:text-white'
              }`}
            >
              <ClipboardList className="w-3.5 h-3.5" />
              Record Stock
            </button>
          </div>

          {mode === 'record' && onOpenManualRecord && (
            <button
              type="button"
              onClick={onOpenManualRecord}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#1D3B6E] dark:border-[#F5D77A] bg-[#EBF1FA] dark:bg-[#1E3B6E] px-3.5 py-2 text-sm font-medium text-[#1D3B6E] dark:text-[#F5D77A] hover:opacity-90 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Add Rows (Table)
            </button>
          )}

          <button
            type="button"
            onClick={() => (cameraActive ? void stopCamera() : void startCamera())}
            className={`inline-flex items-center gap-2 rounded-md px-4 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
              cameraActive
                ? 'border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] text-[#14233C] dark:text-[#F2EFE6] hover:bg-[#FBF0C4]/50'
                : 'bg-[#1D3B6E] text-white hover:bg-[#16305B]'
            }`}
          >
            {cameraActive ? (
              <>
                <CameraOff className="w-4 h-4" />
                Stop Camera
              </>
            ) : (
              <>
                <Camera className="w-4 h-4" />
                Start Camera Scan
              </>
            )}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Scanner Panel */}
        <div className="xl:col-span-5 rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] p-5 flex flex-col gap-4">
          <div className="relative overflow-hidden rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-[#14294D] min-h-[220px] flex items-center justify-center">
            <div
              id={READER_ELEMENT_ID}
              className="w-full [&_video]:rounded-md [&_video]:w-full [&_video]:object-cover"
            />
            {!cameraActive && (
              <div className="absolute inset-0 flex flex-col items-center justify-center px-6 text-center text-[#FAF7EE]">
                <ScanBarcode className="w-10 h-10 text-[#F5D77A] mb-3" />
                <p className="text-sm font-medium">Camera scanner is paused</p>
                <p className="text-xs text-[#C7D4EA] mt-1 max-w-xs">
                  Tap Start Camera Scan to read QR, EAN, UPC, or Code 128 barcodes — or type the barcode or product name below.
                </p>
              </div>
            )}
          </div>

          {cameraError && (
            <div className="rounded-md border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300 leading-relaxed">
              {cameraError}
            </div>
          )}

          {feedback && (
            <div
              className={`rounded-md border px-3.5 py-2 text-xs font-semibold ${
                feedbackError
                  ? 'border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300'
                  : 'border-[#F5D77A] bg-[#FBF0C4]/50 dark:bg-[#2A2616] text-[#704E00] dark:text-[#F5D77A]'
              }`}
            >
              {feedback}
            </div>
          )}

          {/* Barcode OR Product Name Input */}
          <form onSubmit={handleManualSubmit} className="space-y-2">
            <label
              htmlFor="batch-manual-input"
              className="block text-xs font-medium text-[#14233C] dark:text-[#F2EFE6]"
            >
              Barcode, Batch Code, or Product Name
            </label>
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="batch-manual-input"
                  type="text"
                  list={SCANNER_DATALIST_ID}
                  value={manualCode}
                  onChange={(e) => setManualCode(e.target.value)}
                  placeholder="Search goods by name, barcode, or scan & press Enter"
                  className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-[#FAF7EE]/60 dark:bg-[#0B1424] pl-9 pr-3 py-2 text-sm text-[#14233C] dark:text-[#F2EFE6] placeholder:text-[#7A8AA3] focus:border-[#1D3B6E] dark:focus:border-[#F5D77A] focus:bg-white dark:focus:bg-[#0B1424] focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="rounded-md bg-[#1D3B6E] px-4 py-2 text-sm font-medium text-white hover:bg-[#16305B] transition-colors whitespace-nowrap"
              >
                Add
              </button>
            </div>
            {searchMatches.length > 0 && (
              <div className="rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] divide-y divide-[#F0EBD8] dark:divide-[#1D2D48] max-h-52 overflow-y-auto shadow-sm">
                {searchMatches.map((prod) => {
                  const isOut = typeof prod.stockQty === 'number' && prod.stockQty <= 0;
                  return (
                    <button
                      key={prod.id}
                      type="button"
                      onClick={() => {
                        addProductToList(prod);
                        onScanLogged({
                          code: prod.batchCode || prod.barcode || prod.sku,
                          source: 'manual',
                          matchedProductId: prod.id,
                          matchedProductName: prod.name,
                        });
                        setLastResult({
                          code: prod.batchCode || prod.barcode || prod.sku,
                          product: prod,
                          source: 'manual',
                        });
                        setManualCode('');
                      }}
                      className={`w-full px-3 py-2.5 text-left flex items-center justify-between gap-2 text-xs transition-colors ${
                        isOut && mode === 'sell'
                          ? 'bg-rose-50/60 dark:bg-rose-950/20 hover:bg-rose-100/70 dark:hover:bg-rose-950/40'
                          : 'hover:bg-[#FAF7EE] dark:hover:bg-[#1E3B6E]'
                      }`}
                    >
                      <div className="min-w-0">
                        <span className="font-medium text-sm text-[#14233C] dark:text-[#F2EFE6] block truncate">
                          {prod.name}
                        </span>
                        <span className="text-[11px] font-mono text-[#4B5E7B] dark:text-[#9FB0CC]">
                          {prod.batchCode || prod.barcode || prod.sku}
                          {isOut ? (
                            <span className="ml-1.5 font-sans font-semibold text-rose-600 dark:text-rose-400">
                              · Not in stock (0)
                            </span>
                          ) : typeof prod.stockQty === 'number' ? (
                            ` · Stock: ${prod.stockQty}`
                          ) : (
                            ''
                          )}
                        </span>
                      </div>
                      <span
                        className={`font-mono font-semibold shrink-0 ${
                          isOut && mode === 'sell'
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-[#1D3B6E] dark:text-[#F5D77A]'
                        }`}
                      >
                        {isOut && mode === 'sell'
                          ? 'Out of stock'
                          : formatCurrency(prod.unitPrice, settings.currency)}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </form>

          {/* Unmatched quick-add prompt */}
          {lastResult && !lastResult.product && (
            <div className="rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-[#FBF0C4]/40 dark:bg-[#2A2616] p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] font-medium text-[#8A6100] dark:text-[#F5D77A]">
                  Not in catalog yet
                </p>
                <p className="font-mono text-sm font-semibold truncate">
                  {lastResult.code}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onCreateProductWithCode(lastResult.code.toUpperCase())}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#1D3B6E] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#16305B]"
              >
                <PackagePlus className="w-3.5 h-3.5" />
                Add Product
              </button>
            </div>
          )}
        </div>

        {/* Goods Table & Calculate All */}
        <div className="xl:col-span-7 rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] overflow-hidden flex flex-col">
          <div className="flex items-center justify-between border-b border-[#E6DFC8] dark:border-[#233554] px-5 py-4">
            <div>
              <h2 className="text-base font-semibold text-[#14233C] dark:text-[#F2EFE6]">
                {mode === 'sell' ? 'Goods to Sell Table' : 'Scanned Stock Table'}
              </h2>
              <p className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC]">
                {scanEntries.length} product(s) · {cartSummary.totalUnits} total unit(s)
              </p>
            </div>
            {scanEntries.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setScanEntries([]);
                  setShowCalculatedTable(false);
                  setFeedback('');
                }}
                className="text-xs font-medium text-rose-600 dark:text-rose-400 hover:underline"
              >
                Clear table
              </button>
            )}
          </div>

          {scanEntries.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-14 px-6 text-center">
              <div className="mx-auto w-12 h-12 rounded-md bg-[#FBF0C4] text-[#8A6100] flex items-center justify-center mb-3">
                <ScanBarcode className="w-6 h-6" />
              </div>
              <p className="text-sm font-medium text-[#14233C] dark:text-[#F2EFE6]">
                No goods added yet
              </p>
              <p className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC] mt-1 max-w-sm">
                Scan a barcode or type the product name to auto-fill its recorded selling price, set quantities, then click Calculate All.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs min-w-[520px]">
                <thead>
                  <tr className="border-b border-[#E6DFC8] dark:border-[#233554] bg-[#FAF7EE] dark:bg-[#0B1424] text-[11px] uppercase tracking-wider font-semibold text-[#4B5E7B] dark:text-[#9FB0CC]">
                    <th className="py-2.5 pl-5 pr-2">Name / Batch Code</th>
                    <th className="py-2.5 px-2 text-center w-[124px]">Quantity</th>
                    <th className="py-2.5 px-2 text-right w-[108px]">Price Each</th>
                    <th className="py-2.5 px-2 text-right w-[108px]">Total Cost</th>
                    <th className="py-2.5 pl-1 pr-4 text-right w-[44px]" aria-label="Remove" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0EBD8] dark:divide-[#1D2D48]">
                  {scanEntries.map((entry) => (
                    <tr key={entry.productId} className="hover:bg-[#FAF7EE]/40 dark:hover:bg-[#192A46]/40">
                      <td className="py-3 pl-5 pr-2">
                        <p className="font-medium text-sm text-[#14233C] dark:text-[#F2EFE6]">
                          {entry.name}
                        </p>
                        <p className="text-[11px] font-mono text-[#4B5E7B] dark:text-[#9FB0CC]">
                          {entry.batchCode}
                          {typeof entry.stockQty === 'number'
                            ? ` · Stock: ${entry.stockQty}`
                            : ''}
                        </p>
                      </td>
                      <td className="py-3 px-2">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            type="button"
                            onClick={() => updateEntryQty(entry.productId, entry.quantity - 1)}
                            aria-label={`Decrease quantity for ${entry.name}`}
                            className="w-6 h-7 rounded border border-[#E6DFC8] dark:border-[#233554] flex items-center justify-center hover:bg-[#FAF7EE] dark:hover:bg-[#1E3B6E]"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <input
                            type="number"
                            min="1"
                            step="1"
                            value={entry.quantity}
                            onChange={(e) =>
                              updateEntryQty(
                                entry.productId,
                                parseInt(e.target.value, 10) || 1
                              )
                            }
                            aria-label={`Quantity for ${entry.name}`}
                            className="w-12 rounded border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-1.5 py-1 text-center text-xs font-mono tabular-nums"
                          />
                          <button
                            type="button"
                            onClick={() => updateEntryQty(entry.productId, entry.quantity + 1)}
                            aria-label={`Increase quantity for ${entry.name}`}
                            className="w-6 h-7 rounded border border-[#E6DFC8] dark:border-[#233554] flex items-center justify-center hover:bg-[#FAF7EE] dark:hover:bg-[#1E3B6E]"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                      </td>
                      <td className="py-3 px-2">
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={entry.unitPrice}
                          onChange={(e) =>
                            updateEntryPrice(
                              entry.productId,
                              parseFloat(e.target.value) || 0
                            )
                          }
                          aria-label={`Price each for ${entry.name}`}
                          className="w-full rounded border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-2 py-1 text-right text-xs font-mono tabular-nums"
                        />
                      </td>
                      <td className="py-3 px-2 text-right font-mono font-semibold tabular-nums text-[#14233C] dark:text-[#F5D77A]">
                        {formatCurrency(entry.unitPrice * entry.quantity, settings.currency)}
                      </td>
                      <td className="py-3 pl-1 pr-4 text-right">
                        <button
                          type="button"
                          onClick={() => removeEntry(entry.productId)}
                          aria-label={`Remove ${entry.name}`}
                          className="rounded p-1 text-[#7A8AA3] hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Calculate All + Actions Footer */}
          <div className="mt-auto border-t border-[#E6DFC8] dark:border-[#233554] bg-[#FAF7EE]/60 dark:bg-[#0B1424]/60 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <span className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC] block">
                  Total ({cartSummary.totalUnits} unit{cartSummary.totalUnits === 1 ? '' : 's'})
                </span>
                <span className="font-mono text-xl font-bold tabular-nums text-[#14233C] dark:text-[#F5D77A]">
                  {formatCurrency(cartSummary.totalAmount, settings.currency)}
                </span>
              </div>
              <button
                type="button"
                disabled={scanEntries.length === 0}
                onClick={handleCalculateAll}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#F5D77A] px-4 py-2 text-xs font-bold text-[#14294D] hover:bg-[#EACA66] disabled:opacity-45 transition-colors whitespace-nowrap"
              >
                <Calculator className="w-4 h-4" />
                Calculate All
              </button>
            </div>

            {mode === 'sell' ? (
              <div className="flex flex-col sm:flex-row gap-2">
                <button
                  type="button"
                  disabled={scanEntries.length === 0}
                  onClick={handleProceedToReceipt}
                  className="flex-1 inline-flex items-center justify-center gap-2 rounded-md bg-[#1D3B6E] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#16305B] disabled:opacity-50 transition-colors"
                >
                  <Printer className="w-4 h-4" />
                  Sell &amp; Print Receipt
                </button>
                {scanEntries.length > 0 && (
                  <button
                    type="button"
                    onClick={handleAddAllToStock}
                    className="rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] px-3.5 py-2.5 text-xs font-medium hover:bg-[#FAF7EE] dark:hover:bg-[#1E3B6E] whitespace-nowrap"
                  >
                    + Add to Stock
                  </button>
                )}
              </div>
            ) : (
              <div className="flex flex-col sm:flex-row gap-2">
                <button
                  type="button"
                  disabled={scanEntries.length === 0}
                  onClick={handleAddAllToStock}
                  className="flex-1 inline-flex items-center justify-center gap-2 rounded-md bg-[#1D3B6E] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#16305B] disabled:opacity-50 transition-colors"
                >
                  <PackagePlus className="w-4 h-4" />
                  Record All Scanned to Stock
                </button>
                {scanEntries.length > 0 && (
                  <button
                    type="button"
                    onClick={handleProceedToReceipt}
                    className="rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] px-3.5 py-2.5 text-xs font-medium hover:bg-[#FAF7EE] dark:hover:bg-[#1E3B6E] whitespace-nowrap"
                  >
                    Sell Instead
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Drawn Calculate All Breakdown Table */}
      {showCalculatedTable && scanEntries.length > 0 && (
        <div
          ref={breakdownRef}
          className="rounded-lg border-2 border-[#1D3B6E] dark:border-[#F5D77A] bg-white dark:bg-[#121F35] overflow-hidden"
        >
          <div className="bg-[#1D3B6E] text-white px-5 py-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold">Calculated Summary Table</h2>
              <p className="text-[11px] text-[#D6E0F0]">
                Review every item below before proceeding to record and print receipt
              </p>
            </div>
            <span className="font-mono text-xs text-[#F5D77A]">
              {scanEntries.length} item{scanEntries.length === 1 ? '' : 's'} ·{' '}
              {cartSummary.totalUnits} unit{cartSummary.totalUnits === 1 ? '' : 's'}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-[#E6DFC8] dark:border-[#233554] bg-[#FAF7EE] dark:bg-[#0B1424] text-xs font-semibold text-[#4B5E7B] dark:text-[#9FB0CC]">
                  <th className="py-2.5 pl-5 pr-3">Name / Batch Code</th>
                  <th className="py-2.5 px-3 text-right">Quantity</th>
                  <th className="py-2.5 px-3 text-right">Unit Cost / Price</th>
                  <th className="py-2.5 pl-3 pr-5 text-right">Total Cost</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0EBD8] dark:divide-[#1D2D48]">
                {scanEntries.map((e) => (
                  <tr key={e.productId}>
                    <td className="py-2.5 pl-5 pr-3">
                      <span className="font-medium text-[#14233C] dark:text-[#F2EFE6]">
                        {e.name}
                      </span>
                      <span className="block text-[11px] font-mono text-[#4B5E7B] dark:text-[#9FB0CC]">
                        {e.batchCode}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      {e.quantity}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      {formatCurrency(e.unitPrice, settings.currency)}
                    </td>
                    <td className="py-2.5 pl-3 pr-5 text-right font-mono font-semibold tabular-nums">
                      {formatCurrency(e.quantity * e.unitPrice, settings.currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-[#E6DFC8] dark:border-[#233554] bg-[#FAF7EE] dark:bg-[#0B1424] font-bold">
                  <td className="py-3 pl-5 pr-3">Total</td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums">
                    {cartSummary.totalUnits}
                  </td>
                  <td className="py-3 px-3" />
                  <td className="py-3 pl-3 pr-5 text-right font-mono text-base tabular-nums text-[#1D3B6E] dark:text-[#F5D77A]">
                    {formatCurrency(cartSummary.totalAmount, settings.currency)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
          <div className="px-5 py-3 bg-[#FAF7EE]/60 dark:bg-[#0B1424]/60 border-t border-[#E6DFC8] dark:border-[#233554] flex justify-end">
            <button
              type="button"
              onClick={mode === 'sell' ? handleProceedToReceipt : handleAddAllToStock}
              className="inline-flex items-center gap-2 rounded-md bg-[#1D3B6E] px-4 py-2 text-sm font-medium text-white hover:bg-[#16305B]"
            >
              {mode === 'sell' ? (
                <>
                  <Printer className="w-4 h-4" />
                  Proceed to Receipt &amp; Deduct Stock
                </>
              ) : (
                <>
                  <PackagePlus className="w-4 h-4" />
                  Confirm &amp; Record to Stock
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* Scan History */}
      <div className="rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#E6DFC8] dark:border-[#233554] px-5 py-4">
          <h2 className="text-base font-semibold text-[#14233C] dark:text-[#F2EFE6]">
            Recent Scan Log ({scanLogs.length})
          </h2>
          {scanLogs.length > 0 && (
            <button
              type="button"
              onClick={onClearLogs}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#4B5E7B] dark:text-[#9FB0CC] hover:text-rose-700 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear log
            </button>
          )}
        </div>

        {scanLogs.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-[#4B5E7B] dark:text-[#9FB0CC]">
            No scans logged yet. Scanned batch codes will appear here — every repeat scan is recorded.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E6DFC8] dark:border-[#233554] bg-[#FAF7EE] dark:bg-[#0B1424] text-xs font-medium text-[#4B5E7B] dark:text-[#9FB0CC]">
                  <th className="py-2.5 pl-5 pr-3 whitespace-nowrap">Batch Code</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Matched Product</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Source</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Time</th>
                  <th className="py-2.5 pl-3 pr-5 text-right whitespace-nowrap">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0EBD8] dark:divide-[#1D2D48] text-sm">
                {scanLogs.slice(0, 30).map((log) => (
                  <tr key={log.id} className="hover:bg-[#FAF7EE]/60 dark:hover:bg-[#192A46]">
                    <td className="py-3 pl-5 pr-3 font-mono text-xs font-medium text-[#14233C] dark:text-[#F2EFE6] whitespace-nowrap">
                      {log.code}
                    </td>
                    <td className="py-3 px-3 text-[#14233C] dark:text-[#F2EFE6] whitespace-nowrap">
                      {log.matchedProductName ? (
                        log.matchedProductName
                      ) : (
                        <span className="text-[#8A6100] text-xs font-medium">Unmatched</span>
                      )}
                    </td>
                    <td className="py-3 px-3 text-xs text-[#4B5E7B] dark:text-[#9FB0CC] capitalize whitespace-nowrap">
                      {log.source}
                    </td>
                    <td className="py-3 px-3 font-mono text-xs text-[#4B5E7B] dark:text-[#9FB0CC] whitespace-nowrap">
                      {new Date(log.scannedAt).toLocaleString('en-US', {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}
                    </td>
                    <td className="py-3 pl-3 pr-5 text-right whitespace-nowrap">
                      {log.matchedProductId ? (
                        <button
                          type="button"
                          onClick={() => {
                            const found = products.find((p) => p.id === log.matchedProductId);
                            if (found) onSellProduct(found);
                          }}
                          className="text-xs font-medium text-[#1D3B6E] dark:text-[#F5D77A] hover:underline"
                        >
                          Sell item
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onCreateProductWithCode(log.code)}
                          className="text-xs font-medium text-[#8A6100] dark:text-[#F5D77A] hover:underline"
                        >
                          Add product
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
