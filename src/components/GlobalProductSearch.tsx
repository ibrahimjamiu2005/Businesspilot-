import { useEffect, useMemo, useRef, useState } from 'react';
import { Package, Search, ShoppingCart, X } from 'lucide-react';
import type { BusinessSettings, Product, Sale } from '../types';
import { formatCurrency } from '../utils/format';

interface GlobalProductSearchProps {
  products: Product[];
  sales: Sale[];
  settings: BusinessSettings;
  onSellProduct: (product: Product) => void;
  onViewStock: () => void;
  placeholder?: string;
}

function getBigrams(str: string): Set<string> {
  const s = str.toLowerCase().replace(/\s+/g, ' ').trim();
  const out = new Set<string>();
  if (s.length < 2) {
    if (s) out.add(s);
    return out;
  }
  for (let i = 0; i < s.length - 1; i++) {
    out.add(s.slice(i, i + 2));
  }
  return out;
}

function diceSimilarity(a: string, b: string): number {
  const ba = getBigrams(a);
  const bb = getBigrams(b);
  if (ba.size === 0 || bb.size === 0) return 0;
  let overlap = 0;
  for (const bg of ba) {
    if (bb.has(bg)) overlap += 1;
  }
  return (2 * overlap) / (ba.size + bb.size);
}

function scoreProductMatch(product: Product, rawQuery: string): number {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return 0;

  const name = product.name.trim().toLowerCase();
  const code = (product.batchCode || '').trim().toLowerCase();
  const barcode = (product.barcode || '').trim().toLowerCase();
  const sku = (product.sku || '').trim().toLowerCase();
  const category = (product.category || '').trim().toLowerCase();
  const haystack = `${name} ${code} ${barcode} ${sku} ${category}`;

  if (name === q || (code && code === q) || (barcode && barcode === q) || (sku && sku === q)) {
    return 100;
  }
  if (name.startsWith(q)) return 90;
  if (name.includes(q)) return 80;
  if ((code && code.includes(q)) || (barcode && barcode.includes(q)) || (sku && sku.includes(q))) {
    return 75;
  }

  const tokens = q.split(/\s+/).filter(Boolean);
  if (tokens.length > 0 && tokens.every((t) => haystack.includes(t))) {
    return 65;
  }

  // Fuzzy similarity for slight typos or similar product names
  const nameSim = diceSimilarity(q, name);
  const words = name.split(/\s+/).filter(Boolean);
  let bestWordSim = nameSim;
  for (const w of words) {
    const ws = diceSimilarity(q, w);
    if (ws > bestWordSim) bestWordSim = ws;
  }
  if (bestWordSim >= 0.35) {
    return Math.round(bestWordSim * 60);
  }
  return 0;
}

export function GlobalProductSearch({
  products,
  sales,
  settings,
  onSellProduct,
  onViewStock,
  placeholder = 'Search any product to see sold & remaining stock...',
}: GlobalProductSearchProps) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  // Precompute total quantity sold per product across all non-refunded sales
  const soldByProduct = useMemo(() => {
    const byId = new Map<string, number>();
    const byName = new Map<string, number>();

    for (let i = 0; i < sales.length; i++) {
      const sale = sales[i];
      if (sale.status === 'refunded') continue;
      for (let j = 0; j < sale.items.length; j++) {
        const item = sale.items[j];
        const qty = Math.max(0, Number(item.quantity) || 0);
        if (qty <= 0) continue;
        if (item.productId) {
          byId.set(item.productId, (byId.get(item.productId) || 0) + qty);
        }
        const lowerName = (item.name || '').trim().toLowerCase();
        if (lowerName) {
          byName.set(lowerName, (byName.get(lowerName) || 0) + qty);
        }
      }
    }
    return { byId, byName };
  }, [sales]);

  const matches = useMemo(() => {
    const q = query.trim();
    if (!q) return [];
    const scored: { product: Product; score: number; soldQty: number; remainQty: number }[] = [];
    for (let i = 0; i < products.length; i++) {
      const p = products[i];
      const score = scoreProductMatch(p, q);
      if (score <= 0) continue;
      const byIdQty = soldByProduct.byId.get(p.id);
      const soldQty =
        byIdQty !== undefined
          ? byIdQty
          : soldByProduct.byName.get(p.name.trim().toLowerCase()) || 0;
      const remainQty = typeof p.stockQty === 'number' ? Math.max(0, p.stockQty) : 0;
      scored.push({ product: p, score, soldQty, remainQty });
    }
    scored.sort((a, b) => b.score - a.score || b.soldQty - a.soldQty);
    return scored.slice(0, 12);
  }, [products, query, soldByProduct]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const showDropdown = open && query.trim().length > 0;

  return (
    <div ref={wrapRef} className="relative w-full">
      <div className="relative flex items-center">
        <Search
          className="w-4 h-4 text-[#7A8AA3] dark:text-[#7E92B2] absolute left-3 pointer-events-none"
          aria-hidden="true"
        />
        <input
          type="text"
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          placeholder={placeholder}
          aria-label="Search products for sold and remaining stock"
          className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-[#FAF7EE] dark:bg-[#0B1424] pl-9 pr-8 py-2 text-xs sm:text-sm text-[#14233C] dark:text-[#F2EFE6] placeholder:text-[#7A8AA3] dark:placeholder:text-[#7E92B2] focus:border-[#1D3B6E] dark:focus:border-[#F5D77A] focus:bg-white dark:focus:bg-[#121F35] focus:outline-none transition-colors"
        />
        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setOpen(false);
            }}
            aria-label="Clear search"
            className="absolute right-2 rounded p-1 text-[#7A8AA3] hover:text-[#14233C] dark:hover:text-[#F2EFE6]"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {showDropdown && (
        <div className="absolute left-0 right-0 top-full mt-1.5 z-50 rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] shadow-xl overflow-hidden max-h-[65vh] overflow-y-auto">
          {matches.length === 0 ? (
            <div className="px-4 py-5 text-center space-y-1">
              <p className="text-xs font-medium text-[#14233C] dark:text-[#F2EFE6]">
                No similar product found for &ldquo;{query.trim()}&rdquo;
              </p>
              <p className="text-[11px] text-[#4B5E7B] dark:text-[#9FB0CC]">
                Try a shorter keyword, batch code, or barcode.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#F0EBD8] dark:divide-[#1D2D48]">
              <div className="px-3.5 py-2 bg-[#FAF7EE] dark:bg-[#0B1424] flex items-center justify-between text-[10px] font-semibold uppercase tracking-wide text-[#4B5E7B] dark:text-[#9FB0CC]">
                <span>Matching Products ({matches.length})</span>
                <span>Sold · Remaining</span>
              </div>
              {matches.map(({ product, soldQty, remainQty }) => {
                const threshold =
                  typeof product.lowStockThreshold === 'number' ? product.lowStockThreshold : 5;
                const isSoldOut = remainQty <= 0;
                const isLow = !isSoldOut && remainQty <= threshold;
                return (
                  <div
                    key={product.id}
                    className="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-[#FAF7EE]/60 dark:hover:bg-[#192A46]/60"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-semibold text-[#14233C] dark:text-[#F2EFE6] truncate">
                          {product.name}
                        </span>
                        {isSoldOut ? (
                          <span className="rounded px-1.5 py-0.5 text-[10px] font-semibold bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                            Not in stock
                          </span>
                        ) : isLow ? (
                          <span className="rounded px-1.5 py-0.5 text-[10px] font-semibold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                            Low stock
                          </span>
                        ) : null}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-[#4B5E7B] dark:text-[#9FB0CC]">
                        <span className="font-mono font-medium text-[#1D3B6E] dark:text-[#F5D77A]">
                          {formatCurrency(product.unitPrice, settings.currency)}
                        </span>
                        {(product.batchCode || product.barcode || product.sku) && (
                          <span className="font-mono">
                            {product.batchCode || product.barcode || product.sku}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <div className="grid grid-cols-2 gap-2 text-center">
                        <div className="rounded border border-[#E6DFC8] dark:border-[#233554] bg-[#FAF7EE] dark:bg-[#0B1424] px-2.5 py-1 min-w-[64px]">
                          <div className="text-[9px] uppercase tracking-wide text-[#4B5E7B] dark:text-[#9FB0CC]">
                            Sold
                          </div>
                          <div className="font-mono text-xs font-bold text-[#1D3B6E] dark:text-[#F5D77A]">
                            {soldQty.toLocaleString()}
                          </div>
                        </div>
                        <div
                          className={`rounded border px-2.5 py-1 min-w-[68px] ${
                            isSoldOut
                              ? 'border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40'
                              : isLow
                              ? 'border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40'
                              : 'border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40'
                          }`}
                        >
                          <div className="text-[9px] uppercase tracking-wide text-[#4B5E7B] dark:text-[#9FB0CC]">
                            In Stock
                          </div>
                          <div
                            className={`font-mono text-xs font-bold ${
                              isSoldOut
                                ? 'text-rose-700 dark:text-rose-300'
                                : isLow
                                ? 'text-amber-800 dark:text-amber-300'
                                : 'text-emerald-700 dark:text-emerald-400'
                            }`}
                          >
                            {remainQty.toLocaleString()}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={isSoldOut}
                          onClick={() => {
                            setOpen(false);
                            onSellProduct(product);
                          }}
                          title={isSoldOut ? 'Not in stock' : `Sell ${product.name}`}
                          className="inline-flex items-center gap-1 rounded bg-[#1D3B6E] px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-[#16305B] disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          <ShoppingCart className="w-3 h-3" />
                          Sell
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setOpen(false);
                            onViewStock();
                          }}
                          title="Open Stock / Inventory"
                          className="rounded border border-[#E6DFC8] dark:border-[#233554] p-1.5 text-[#4B5E7B] dark:text-[#9FB0CC] hover:bg-[#FAF7EE] dark:hover:bg-[#1E3B6E]"
                        >
                          <Package className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
