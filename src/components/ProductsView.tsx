import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Barcode,
  Download,
  ImagePlus,
  Lock,
  Pencil,
  Plus,
  Printer,
  Search,
  TableProperties,
  Trash2,
  Truck,
  Upload,
  X,
} from 'lucide-react';
import type {
  BusinessSettings,
  Product,
  Sale,
  StockMovement,
  StockMovementType,
  Supplier,
} from '../types';
import type { StockAdjustInput } from '../hooks/useBusinessData';
import {
  daysFromNowISO,
  exportInventoryToCsv,
  formatCurrency,
  todayISO,
} from '../utils/format';
import {
  compressImageToDataUrl,
  type ParsedProductRow,
} from '../utils/productCsv';
import { BarcodeSvg } from './BarcodeSvg';
import { BulkProductUploadModal } from './BulkProductUploadModal';
import { MultiStockRecordModal } from './MultiStockRecordModal';

interface ProductsViewProps {
  isOwner?: boolean;
  showGain?: boolean;
  canDelete?: boolean;
  products: Product[];
  suppliers: Supplier[];
  stockMovements: StockMovement[];
  sales: Sale[];
  settings: BusinessSettings;
  activeActorName: string;
  remainingQuota: number | null;
  planName: string;
  initialBatchCode: string | null;
  onClearInitialBatchCode: () => void;
  onSaveProduct: (
    input: Omit<Product, 'id' | 'createdAt'> & { id?: string }
  ) => { ok: boolean; error?: string };
  onAdjustStock: (input: StockAdjustInput) => void;
  onBulkUpload: (
    rows: ParsedProductRow[]
  ) => { ok: boolean; added: number; error?: string };
  onDeleteProduct: (product: Product) => void;
  onToggleActive: (productId: string) => void;
  onSaveSupplier: (input: Omit<Supplier, 'id' | 'createdAt'> & { id?: string }) => void;
  onDeleteSupplier: (supplierId: string) => void;
  onGoToBilling: () => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

type InventoryTab = 'products' | 'suppliers' | 'movements';

export function ProductsView({
  isOwner = false,
  showGain,
  canDelete = true,
  products,
  suppliers,
  stockMovements,
  sales,
  settings,
  activeActorName,
  remainingQuota,
  planName,
  initialBatchCode,
  onClearInitialBatchCode,
  onSaveProduct,
  onAdjustStock,
  onBulkUpload,
  onDeleteProduct,
  onToggleActive,
  onSaveSupplier,
  onDeleteSupplier,
  onGoToBilling,
  onNotify,
}: ProductsViewProps) {
  const [tab, setTab] = useState<InventoryTab>('products');
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [locationFilter, setLocationFilter] = useState('all');
  const [stockFilter, setStockFilter] = useState<'all' | 'low' | 'expiring'>('all');

  const canSeeGain = showGain ?? isOwner;
  const [formOpen, setFormOpen] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [multiOpen, setMultiOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [barcodeProduct, setBarcodeProduct] = useState<Product | null>(null);

  // Stock adjustment / transfer modal
  const [adjustProduct, setAdjustProduct] = useState<Product | null>(null);
  const [adjustType, setAdjustType] = useState<StockMovementType>('restock');
  const [adjustQty, setAdjustQty] = useState('1');
  const [adjustUnitPrice, setAdjustUnitPrice] = useState('');
  const [adjustUnitCost, setAdjustUnitCost] = useState('');
  const [adjustToLocation, setAdjustToLocation] = useState('');
  const [adjustNote, setAdjustNote] = useState('');

  // Product form fields
  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [barcode, setBarcode] = useState('');
  const [batchCode, setBatchCode] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [stockQty, setStockQty] = useState('');
  const [lowStockThreshold, setLowStockThreshold] = useState('5');
  const [location, setLocation] = useState(settings.defaultLocation || 'Main Branch');
  const [supplierId, setSupplierId] = useState('');
  const [imageDataUrl, setImageDataUrl] = useState<string | undefined>(undefined);
  const [category, setCategory] = useState('');
  const [subcategory, setSubcategory] = useState('');
  const [unitPrice, setUnitPrice] = useState('');
  const [unitCost, setUnitCost] = useState('');
  const [description, setDescription] = useState('');
  const [active, setActive] = useState(true);
  const [error, setError] = useState('');
  const imageInputRef = useRef<HTMLInputElement | null>(null);

  // Supplier form modal
  const [supplierModalOpen, setSupplierModalOpen] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<Supplier | null>(null);
  const [supName, setSupName] = useState('');
  const [supContact, setSupContact] = useState('');
  const [supPhone, setSupPhone] = useState('');
  const [supEmail, setSupEmail] = useState('');
  const [supAddress, setSupAddress] = useState('');
  const [supNotes, setSupNotes] = useState('');

  const locations =
    settings.locations && settings.locations.length > 0
      ? settings.locations
      : ['Main Branch'];

  useEffect(() => {
    if (!initialBatchCode) return;
    setTab('products');
    setEditingProduct(null);
    setName('');
    setSku('');
    setBarcode(initialBatchCode);
    setBatchCode(initialBatchCode);
    setExpiryDate('');
    setStockQty('');
    setLowStockThreshold('5');
    setLocation(settings.defaultLocation || locations[0]);
    setSupplierId('');
    setImageDataUrl(undefined);
    setCategory('');
    setSubcategory('');
    setUnitPrice('');
    setUnitCost('');
    setDescription('');
    setActive(true);
    setError('');
    setFormOpen(true);
    onClearInitialBatchCode();
  }, [initialBatchCode, onClearInitialBatchCode, settings.defaultLocation]);

  const categories = useMemo(
    () => Array.from(new Set(products.map((p) => p.category))).sort(),
    [products]
  );

  const today = todayISO();
  const soon = daysFromNowISO(30);

  const summary = useMemo(() => {
    const totalUnits = products.reduce(
      (sum, p) => sum + (typeof p.stockQty === 'number' ? p.stockQty : 0),
      0
    );
    const valuationCost = products.reduce(
      (sum, p) => sum + (typeof p.stockQty === 'number' ? p.stockQty * p.unitCost : 0),
      0
    );
    const valuationRetail = products.reduce(
      (sum, p) => sum + (typeof p.stockQty === 'number' ? p.stockQty * p.unitPrice : 0),
      0
    );
    const lowStockCount = products.filter(
      (p) => typeof p.stockQty === 'number' && p.stockQty <= (p.lowStockThreshold ?? 5)
    ).length;
    const expiringCount = products.filter(
      (p) => p.expiryDate && p.expiryDate <= soon
    ).length;
    return { totalUnits, valuationCost, valuationRetail, lowStockCount, expiringCount };
  }, [products, soon]);

  const rows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const statsByProduct = new Map<string, { units: number; revenue: number }>();

    for (const s of sales) {
      if (s.status === 'refunded') continue;
      for (const item of s.items) {
        if (!item.productId) continue;
        const curr = statsByProduct.get(item.productId) ?? { units: 0, revenue: 0 };
        curr.units += item.quantity;
        curr.revenue += item.quantity * item.unitPrice;
        statsByProduct.set(item.productId, curr);
      }
    }

    return products
      .map((p) => {
        const stats = statsByProduct.get(p.id) ?? { units: 0, revenue: 0 };
        const margin =
          p.unitPrice > 0 ? ((p.unitPrice - p.unitCost) / p.unitPrice) * 100 : 0;
        const isLow =
          typeof p.stockQty === 'number' && p.stockQty <= (p.lowStockThreshold ?? 5);
        const isExpiring = Boolean(p.expiryDate && p.expiryDate <= soon);
        const isExpired = Boolean(p.expiryDate && p.expiryDate < today);
        return {
          product: p,
          unitsSold: stats.units,
          revenue: stats.revenue,
          margin,
          isLow,
          isExpiring,
          isExpired,
        };
      })
      .filter((r) => {
        if (categoryFilter !== 'all' && r.product.category !== categoryFilter) {
          return false;
        }
        if (
          locationFilter !== 'all' &&
          (r.product.location || settings.defaultLocation) !== locationFilter
        ) {
          return false;
        }
        if (stockFilter === 'low' && !r.isLow) return false;
        if (stockFilter === 'expiring' && !r.isExpiring) return false;
        if (!q) return true;
        return (
          r.product.name.toLowerCase().includes(q) ||
          r.product.sku.toLowerCase().includes(q) ||
          (r.product.barcode || '').toLowerCase().includes(q) ||
          (r.product.batchCode || '').toLowerCase().includes(q) ||
          r.product.category.toLowerCase().includes(q) ||
          (r.product.supplierName || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.revenue - a.revenue);
  }, [
    products,
    sales,
    searchQuery,
    categoryFilter,
    locationFilter,
    stockFilter,
    settings.defaultLocation,
    soon,
    today,
  ]);

  const openAddForm = () => {
    setEditingProduct(null);
    setName('');
    setSku('');
    setBarcode('');
    setBatchCode('');
    setExpiryDate('');
    setStockQty('');
    setLowStockThreshold('5');
    setLocation(settings.defaultLocation || locations[0]);
    setSupplierId('');
    setImageDataUrl(undefined);
    setCategory('');
    setSubcategory('');
    setUnitPrice('');
    setUnitCost('');
    setDescription('');
    setActive(true);
    setError('');
    setFormOpen(true);
  };

  const openEditForm = (p: Product) => {
    setEditingProduct(p);
    setName(p.name);
    setSku(p.sku);
    setBarcode(p.barcode || '');
    setBatchCode(p.batchCode || '');
    setExpiryDate(p.expiryDate || '');
    setStockQty(p.stockQty !== undefined ? String(p.stockQty) : '');
    setLowStockThreshold(String(p.lowStockThreshold ?? 5));
    setLocation(p.location || settings.defaultLocation || locations[0]);
    setSupplierId(p.supplierId || '');
    setImageDataUrl(p.imageDataUrl);
    setCategory(p.category);
    setSubcategory(p.subcategory || '');
    setUnitPrice(String(p.unitPrice));
    setUnitCost(String(p.unitCost));
    setDescription(p.description);
    setActive(p.active);
    setError('');
    setFormOpen(true);
  };

  const openAdjustModal = (p: Product) => {
    setAdjustProduct(p);
    setAdjustType('restock');
    setAdjustQty('1');
    setAdjustUnitPrice(String(p.unitPrice));
    setAdjustUnitCost(String(p.unitCost));
    setAdjustToLocation(locations.find((l) => l !== p.location) || locations[0]);
    setAdjustNote('');
  };

  const handleAdjustSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustProduct) return;
    const rawQty = parseInt(adjustQty, 10) || 0;
    const signedChange =
      adjustType === 'adjustment' ? rawQty : Math.abs(rawQty);
    const parsedPrice = parseFloat(adjustUnitPrice);
    const parsedCost = parseFloat(adjustUnitCost);
    onAdjustStock({
      productId: adjustProduct.id,
      type: adjustType,
      quantityChange: signedChange,
      fromLocation: adjustProduct.location || settings.defaultLocation,
      toLocation: adjustType === 'transfer' ? adjustToLocation : undefined,
      note: adjustNote.trim() || undefined,
      actorName: activeActorName,
      newUnitPrice:
        adjustType !== 'transfer' && Number.isFinite(parsedPrice) && parsedPrice >= 0
          ? parsedPrice
          : undefined,
      newUnitCost:
        adjustType !== 'transfer' && Number.isFinite(parsedCost) && parsedCost >= 0
          ? parsedCost
          : undefined,
    });
    onNotify(
      'success',
      adjustType === 'transfer'
        ? `Transferred ${adjustProduct.name} to ${adjustToLocation}.`
        : `Updated stock & price for ${adjustProduct.name}.`
    );
    setAdjustProduct(null);
  };

  const handleImageChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageToDataUrl(file);
      setImageDataUrl(dataUrl);
      setError('');
    } catch {
      setError('Could not process that image file.');
    }
    if (imageInputRef.current) imageInputRef.current.value = '';
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Product or specific name is required.');
      return;
    }
    const price = parseFloat(unitPrice || '0');
    if (!Number.isFinite(price) || price < 0) {
      setError('Enter a valid unit price.');
      return;
    }
    const cost = parseFloat(unitCost || '0');
    const parsedStock =
      stockQty.trim() !== '' ? Math.max(0, parseInt(stockQty, 10) || 0) : undefined;
    const parsedThreshold = Math.max(0, parseInt(lowStockThreshold, 10) || 5);
    const chosenSupplier = suppliers.find((s) => s.id === supplierId);

    const result = onSaveProduct({
      id: editingProduct?.id,
      name: name.trim(),
      sku: sku.trim(),
      barcode: barcode.trim() || undefined,
      batchCode: batchCode.trim(),
      expiryDate: expiryDate.trim() || undefined,
      stockQty: parsedStock,
      lowStockThreshold: parsedThreshold,
      location: location || settings.defaultLocation,
      supplierId: chosenSupplier?.id,
      supplierName: chosenSupplier?.name,
      imageDataUrl,
      category: category.trim() || 'General',
      subcategory: subcategory.trim() || undefined,
      unitPrice: price,
      unitCost: Number.isFinite(cost) && cost >= 0 ? cost : 0,
      description: description.trim(),
      active,
    });

    if (!result.ok) {
      setError(result.error || 'Could not save product.');
      return;
    }
    setFormOpen(false);
  };

  const openAddSupplier = () => {
    setEditingSupplier(null);
    setSupName('');
    setSupContact('');
    setSupPhone('');
    setSupEmail('');
    setSupAddress('');
    setSupNotes('');
    setSupplierModalOpen(true);
  };

  const openEditSupplier = (s: Supplier) => {
    setEditingSupplier(s);
    setSupName(s.name);
    setSupContact(s.contactName);
    setSupPhone(s.phone);
    setSupEmail(s.email);
    setSupAddress(s.address);
    setSupNotes(s.notes);
    setSupplierModalOpen(true);
  };

  const handleSupplierSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!supName.trim()) return;
    onSaveSupplier({
      id: editingSupplier?.id,
      name: supName.trim(),
      contactName: supContact.trim(),
      phone: supPhone.trim(),
      email: supEmail.trim(),
      address: supAddress.trim(),
      notes: supNotes.trim(),
    });
    onNotify('success', editingSupplier ? 'Supplier updated.' : 'Supplier added.');
    setSupplierModalOpen(false);
  };

  const inputClass =
    'w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-3 py-2 text-sm text-[#14233C] dark:text-[#F2EFE6] placeholder:text-[#7A8AA3] focus:border-[#1D3B6E] dark:focus:border-[#F5D77A] focus:outline-none';
  const labelClass = 'block text-xs font-medium text-[#14233C] dark:text-[#D6E0F0] mb-1';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#14233C] dark:text-[#F2EFE6]">
            Inventory &amp; Products
          </h1>
          <p className="mt-1 text-sm text-[#4B5E7B] dark:text-[#9FB0CC]">
            {products.length} {products.length === 1 ? 'item' : 'items'}
            {remainingQuota !== null
              ? ` · ${remainingQuota} slots remaining on ${planName}`
              : ' · Unlimited uploads'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {products.length > 0 && (
            <button
              type="button"
              onClick={() => {
                exportInventoryToCsv(products, settings.currency);
                onNotify('success', 'Inventory exported to CSV.');
              }}
              className="inline-flex items-center gap-2 rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] px-3.5 py-2 text-sm font-medium text-[#14233C] dark:text-[#F2EFE6] hover:bg-[#FBF0C4]/60 dark:hover:bg-[#1E3B6E] transition-colors whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              Export CSV
            </button>
          )}
          <button
            type="button"
            onClick={() => setMultiOpen(true)}
            className="inline-flex items-center gap-2 rounded-md border border-[#1D3B6E] dark:border-[#F5D77A] bg-[#EBF1FA] dark:bg-[#1E3B6E] px-3.5 py-2 text-sm font-medium text-[#1D3B6E] dark:text-[#F5D77A] hover:bg-[#DDE7F6] dark:hover:bg-[#274880] transition-colors whitespace-nowrap"
          >
            <TableProperties className="w-4 h-4" />
            Record Goods
          </button>
          <button
            type="button"
            onClick={() => setBulkOpen(true)}
            className="inline-flex items-center gap-2 rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] px-3.5 py-2 text-sm font-medium text-[#14233C] dark:text-[#F2EFE6] hover:bg-[#FBF0C4]/60 dark:hover:bg-[#1E3B6E] transition-colors whitespace-nowrap"
          >
            <Upload className="w-4 h-4" />
            Upload CSV
          </button>
          {tab === 'suppliers' ? (
            <button
              type="button"
              onClick={openAddSupplier}
              className="inline-flex items-center gap-2 rounded-md bg-[#1D3B6E] px-4 py-2 text-sm font-medium text-white hover:bg-[#16305B] transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Add Supplier
            </button>
          ) : (
            <button
              type="button"
              onClick={openAddForm}
              className="inline-flex items-center gap-2 rounded-md bg-[#1D3B6E] px-4 py-2 text-sm font-medium text-white hover:bg-[#16305B] transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Add Product
            </button>
          )}
        </div>
      </div>

      {/* Valuation KPI Strip */}
      <div className={`grid grid-cols-2 ${canSeeGain ? 'lg:grid-cols-5' : 'lg:grid-cols-4'} gap-4`}>
        <div className="rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] p-4">
          <p className="text-xs font-medium text-[#4B5E7B] dark:text-[#9FB0CC]">
            Total Stock Quantity
          </p>
          <p className="mt-1.5 text-xl font-semibold font-mono tabular-nums text-[#14233C] dark:text-[#F2EFE6]">
            {summary.totalUnits.toLocaleString()}
          </p>
        </div>
        {canSeeGain && (
          <div className="rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] p-4">
            <p className="text-xs font-medium text-[#4B5E7B] dark:text-[#9FB0CC]">
              Total Cost (Stock)
            </p>
            <p className="mt-1.5 text-xl font-semibold font-mono tabular-nums text-[#14233C] dark:text-[#F2EFE6]">
              {formatCurrency(summary.valuationCost, settings.currency)}
            </p>
          </div>
        )}
        <div className="rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] p-4">
          <p className="text-xs font-medium text-[#4B5E7B] dark:text-[#9FB0CC]">
            Remaining Stock Value
          </p>
          <p className="mt-1.5 text-xl font-semibold font-mono tabular-nums text-[#1D3B6E] dark:text-[#F5D77A]">
            {formatCurrency(summary.valuationRetail, settings.currency)}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setTab('products');
            setStockFilter((f) => (f === 'low' ? 'all' : 'low'));
          }}
          className="text-left rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] p-4 hover:border-[#D9A726] transition-colors"
        >
          <p className="text-xs font-medium text-[#4B5E7B] dark:text-[#9FB0CC]">
            Low Stock Alerts
          </p>
          <p className="mt-1.5 text-xl font-semibold font-mono tabular-nums text-amber-700 dark:text-amber-400">
            {summary.lowStockCount}
          </p>
        </button>
        <button
          type="button"
          onClick={() => {
            setTab('products');
            setStockFilter((f) => (f === 'expiring' ? 'all' : 'expiring'));
          }}
          className="text-left rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] p-4 hover:border-rose-400 transition-colors"
        >
          <p className="text-xs font-medium text-[#4B5E7B] dark:text-[#9FB0CC]">
            Expiring (30 Days)
          </p>
          <p className="mt-1.5 text-xl font-semibold font-mono tabular-nums text-rose-700 dark:text-rose-400">
            {summary.expiringCount}
          </p>
        </button>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[#E6DFC8] dark:border-[#233554] pb-3">
        {(
          [
            { id: 'products', label: `Products (${products.length})` },
            { id: 'suppliers', label: `Suppliers (${suppliers.length})` },
            { id: 'movements', label: `Stock History (${stockMovements.length})` },
          ] as { id: InventoryTab; label: string }[]
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`rounded-md px-3.5 py-1.5 text-sm font-medium transition-colors whitespace-nowrap ${
              tab === t.id
                ? 'bg-[#1D3B6E] text-white'
                : 'text-[#4B5E7B] dark:text-[#9FB0CC] hover:bg-[#FBF0C4]/50 dark:hover:bg-[#1E3B6E]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: PRODUCTS */}
      {tab === 'products' && (
        <>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 flex-wrap">
            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <Search className="w-4 h-4 text-[#7A8AA3] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search name, barcode, batch, SKU..."
                className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] pl-9 pr-3 py-2 text-sm text-[#14233C] dark:text-[#F2EFE6] placeholder:text-[#7A8AA3] focus:border-[#1D3B6E] dark:focus:border-[#F5D77A] focus:outline-none"
              />
            </div>
            {categories.length > 0 && (
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] px-3 py-2 text-sm text-[#14233C] dark:text-[#F2EFE6]"
              >
                <option value="all">All categories</option>
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            )}
            {locations.length > 1 && (
              <select
                value={locationFilter}
                onChange={(e) => setLocationFilter(e.target.value)}
                className="rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] px-3 py-2 text-sm text-[#14233C] dark:text-[#F2EFE6]"
              >
                <option value="all">All locations</option>
                {locations.map((loc) => (
                  <option key={loc} value={loc}>
                    {loc}
                  </option>
                ))}
              </select>
            )}
            {stockFilter !== 'all' && (
              <button
                type="button"
                onClick={() => setStockFilter('all')}
                className="inline-flex items-center gap-1 rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-[#FBF0C4]/60 dark:bg-[#1E3B6E] px-3 py-2 text-xs font-medium text-[#14233C] dark:text-[#F5D77A]"
              >
                Filter: {stockFilter === 'low' ? 'Low Stock' : 'Expiring'}
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] overflow-hidden">
            {rows.length === 0 ? (
              <div className="px-6 py-16 text-center">
                <h2 className="text-base font-semibold text-[#14233C] dark:text-[#F2EFE6]">
                  {products.length === 0 ? 'No products uploaded yet' : 'No matching items'}
                </h2>
                <p className="mt-1.5 text-sm text-[#4B5E7B] dark:text-[#9FB0CC] max-w-md mx-auto">
                  {products.length === 0
                    ? 'Add a specific product name with its barcode, batch code, price, and stock level, or upload a CSV file.'
                    : 'Try adjusting your search or filter selections.'}
                </p>
                {products.length === 0 && (
                  <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={openAddForm}
                      className="inline-flex items-center gap-2 rounded-md bg-[#1D3B6E] px-4 py-2 text-sm font-medium text-white hover:bg-[#16305B]"
                    >
                      <Plus className="w-4 h-4" />
                      Add First Product
                    </button>
                    <button
                      type="button"
                      onClick={() => setMultiOpen(true)}
                      className="inline-flex items-center gap-2 rounded-md border border-[#1D3B6E] dark:border-[#F5D77A] bg-[#EBF1FA] dark:bg-[#1E3B6E] px-4 py-2 text-sm font-medium text-[#1D3B6E] dark:text-[#F5D77A]"
                    >
                      <TableProperties className="w-4 h-4" />
                      Record Goods
                    </button>
                    <button
                      type="button"
                      onClick={() => setBulkOpen(true)}
                      className="inline-flex items-center gap-2 rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-4 py-2 text-sm font-medium text-[#14233C] dark:text-[#F2EFE6]"
                    >
                      <Upload className="w-4 h-4" />
                      Upload CSV
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#E6DFC8] dark:border-[#233554] bg-[#FAF7EE] dark:bg-[#0B1424] text-xs font-medium text-[#4B5E7B] dark:text-[#9FB0CC]">
                      <th className="py-2.5 pl-5 pr-3 whitespace-nowrap">Product</th>
                      <th className="py-2.5 px-3 whitespace-nowrap">Batch / Code</th>
                      <th className="py-2.5 px-3 whitespace-nowrap">Category</th>
                      <th className="py-2.5 px-3 text-right whitespace-nowrap">Price</th>
                      <th className="py-2.5 px-3 text-right whitespace-nowrap">Stock</th>
                      {canSeeGain && (
                        <th className="py-2.5 px-3 text-right whitespace-nowrap">Margin</th>
                      )}
                      <th className="py-2.5 px-3 text-right whitespace-nowrap">Revenue</th>
                      <th className="py-2.5 pl-3 pr-5 text-right whitespace-nowrap">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F0EBD8] dark:divide-[#1D2D48] text-sm">
                    {rows.map(({ product, revenue, margin, isLow, isExpiring, isExpired }) => (
                      <tr
                        key={product.id}
                        className="hover:bg-[#FAF7EE]/70 dark:hover:bg-[#192A46] transition-colors"
                      >
                        <td className="py-3 pl-5 pr-3 whitespace-nowrap">
                          <div className="flex items-center gap-3">
                            {product.imageDataUrl && (
                              <img
                                src={product.imageDataUrl}
                                alt={product.name}
                                className="w-9 h-9 rounded object-cover border border-[#E6DFC8] dark:border-[#233554] shrink-0"
                              />
                            )}
                            <div>
                              <p
                                className={`font-medium ${
                                  product.active
                                    ? 'text-[#14233C] dark:text-[#F2EFE6]'
                                    : 'text-[#7A8AA3]'
                                }`}
                              >
                                {product.name}
                              </p>
                              <button
                                type="button"
                                onClick={() => onToggleActive(product.id)}
                                className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC] hover:text-[#1D3B6E] dark:hover:text-[#F5D77A]"
                              >
                                {product.active ? 'Active' : 'Inactive'} · SKU {product.sku}
                                {product.location ? ` · ${product.location}` : ''}
                              </button>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-3 font-mono text-xs text-[#1D3B6E] dark:text-[#F5D77A] whitespace-nowrap">
                          {product.batchCode || product.barcode || '—'}
                          {product.expiryDate && (
                            <span
                              className={`block text-[11px] ${
                                isExpired
                                  ? 'text-rose-600 dark:text-rose-400 font-semibold'
                                  : isExpiring
                                  ? 'text-amber-700 dark:text-amber-400'
                                  : 'text-[#8A6100] dark:text-[#D9B64E]'
                              }`}
                            >
                              {isExpired ? 'Expired ' : 'Exp '}
                              {product.expiryDate}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-xs text-[#4B5E7B] dark:text-[#9FB0CC] whitespace-nowrap">
                          {product.category}
                          {product.subcategory ? ` / ${product.subcategory}` : ''}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-[#14233C] dark:text-[#F2EFE6] whitespace-nowrap">
                          {formatCurrency(product.unitPrice, settings.currency)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                          {product.stockQty === 0 ? (
                            <span className="inline-flex items-center rounded bg-rose-100 dark:bg-rose-950/60 px-2 py-0.5 text-[11px] font-semibold text-rose-700 dark:text-rose-300">
                              Sold Out (0)
                            </span>
                          ) : (
                            <span
                              className={`inline-flex items-center gap-1 ${
                                isLow
                                  ? 'text-rose-600 dark:text-rose-400 font-semibold'
                                  : 'text-[#4B5E7B] dark:text-[#C7D4EA]'
                              }`}
                            >
                              {isLow && <AlertTriangle className="w-3.5 h-3.5" />}
                              {product.stockQty ?? '—'}
                            </span>
                          )}
                        </td>
                        {canSeeGain && (
                          <td className="py-3 px-3 text-right font-mono tabular-nums text-[#8A6100] dark:text-[#F5D77A] font-medium whitespace-nowrap">
                            {margin.toFixed(0)}%
                          </td>
                        )}
                        <td className="py-3 px-3 text-right font-mono tabular-nums font-medium text-[#14233C] dark:text-[#F2EFE6] whitespace-nowrap">
                          {formatCurrency(revenue, settings.currency)}
                        </td>
                        <td className="py-3 pl-3 pr-5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setBarcodeProduct(product)}
                              title="View / Print barcode"
                              aria-label={`Barcode for ${product.name}`}
                              className="rounded p-1.5 text-[#4B5E7B] dark:text-[#9FB0CC] hover:bg-[#EBF1FA] dark:hover:bg-[#1E3B6E] hover:text-[#1D3B6E] dark:hover:text-[#F5D77A]"
                            >
                              <Barcode className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openAdjustModal(product)}
                              title="Adjust or transfer stock"
                              aria-label={`Adjust stock for ${product.name}`}
                              className="rounded p-1.5 text-[#4B5E7B] dark:text-[#9FB0CC] hover:bg-[#FBF0C4]/60 dark:hover:bg-[#1E3B6E]"
                            >
                              <ArrowLeftRight className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditForm(product)}
                              aria-label={`Edit ${product.name}`}
                              className="rounded p-1.5 text-[#4B5E7B] dark:text-[#9FB0CC] hover:bg-[#EBF1FA] dark:hover:bg-[#1E3B6E] hover:text-[#1D3B6E] dark:hover:text-[#F5D77A]"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            {canDelete ? (
                              <button
                                type="button"
                                onClick={() => onDeleteProduct(product)}
                                aria-label={`Delete ${product.name}`}
                                className="rounded p-1.5 text-[#7A8AA3] hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:text-rose-600"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            ) : (
                              <span
                                title="Deleting goods is locked by the business owner"
                                className="rounded p-1.5 text-[#9FB0CC] inline-flex"
                              >
                                <Lock className="w-3.5 h-3.5" />
                              </span>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {/* TAB 2: SUPPLIERS */}
      {tab === 'suppliers' && (
        <div className="rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] overflow-hidden">
          {suppliers.length === 0 ? (
            <div className="px-6 py-14 text-center">
              <Truck className="w-8 h-8 text-[#7A8AA3] mx-auto mb-2.5" />
              <h2 className="text-base font-semibold text-[#14233C] dark:text-[#F2EFE6]">
                No suppliers added yet
              </h2>
              <p className="mt-1 text-sm text-[#4B5E7B] dark:text-[#9FB0CC]">
                Add vendors and distributors so you can link them to products and restocks.
              </p>
              <button
                type="button"
                onClick={openAddSupplier}
                className="mt-4 inline-flex items-center gap-2 rounded-md bg-[#1D3B6E] px-4 py-2 text-sm font-medium text-white hover:bg-[#16305B]"
              >
                <Plus className="w-4 h-4" />
                Add First Supplier
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E6DFC8] dark:border-[#233554] bg-[#FAF7EE] dark:bg-[#0B1424] text-xs font-medium text-[#4B5E7B] dark:text-[#9FB0CC]">
                    <th className="py-2.5 pl-5 pr-3">Supplier</th>
                    <th className="py-2.5 px-3">Contact</th>
                    <th className="py-2.5 px-3">Address</th>
                    <th className="py-2.5 px-3 text-right">Products</th>
                    <th className="py-2.5 pl-3 pr-5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0EBD8] dark:divide-[#1D2D48] text-sm">
                  {suppliers.map((s) => {
                    const count = products.filter((p) => p.supplierId === s.id).length;
                    return (
                      <tr key={s.id} className="hover:bg-[#FAF7EE]/70 dark:hover:bg-[#192A46]">
                        <td className="py-3 pl-5 pr-3">
                          <p className="font-medium text-[#14233C] dark:text-[#F2EFE6]">{s.name}</p>
                          <p className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC]">
                            {s.contactName || '—'}
                          </p>
                        </td>
                        <td className="py-3 px-3 text-xs text-[#4B5E7B] dark:text-[#9FB0CC]">
                          {s.phone || s.email || '—'}
                        </td>
                        <td className="py-3 px-3 text-xs text-[#4B5E7B] dark:text-[#9FB0CC]">
                          {s.address || '—'}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-[#14233C] dark:text-[#F2EFE6]">
                          {count}
                        </td>
                        <td className="py-3 pl-3 pr-5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => openEditSupplier(s)}
                            className="rounded p-1.5 text-[#4B5E7B] dark:text-[#9FB0CC] hover:bg-[#EBF1FA] dark:hover:bg-[#1E3B6E]"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteSupplier(s.id);
                              onNotify('info', `Removed supplier ${s.name}.`);
                            }}
                            className="rounded p-1.5 text-[#7A8AA3] hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:text-rose-600"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: STOCK MOVEMENT HISTORY */}
      {tab === 'movements' && (
        <div className="rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] overflow-hidden">
          {stockMovements.length === 0 ? (
            <p className="px-6 py-14 text-center text-sm text-[#4B5E7B] dark:text-[#9FB0CC]">
              No stock movements logged yet. Sales, refunds, restocks, and transfers appear here automatically.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E6DFC8] dark:border-[#233554] bg-[#FAF7EE] dark:bg-[#0B1424] text-xs font-medium text-[#4B5E7B] dark:text-[#9FB0CC]">
                    <th className="py-2.5 pl-5 pr-3">Date</th>
                    <th className="py-2.5 px-3">Product</th>
                    <th className="py-2.5 px-3">Type</th>
                    <th className="py-2.5 px-3 text-right">Change</th>
                    <th className="py-2.5 px-3 text-right">Qty After</th>
                    <th className="py-2.5 pl-3 pr-5">Notes / Ref</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0EBD8] dark:divide-[#1D2D48] text-sm">
                  {stockMovements.map((mv) => (
                    <tr key={mv.id} className="hover:bg-[#FAF7EE]/70 dark:hover:bg-[#192A46]">
                      <td className="py-3 pl-5 pr-3 font-mono text-xs text-[#4B5E7B] dark:text-[#9FB0CC] whitespace-nowrap">
                        {new Date(mv.createdAt).toLocaleString('en-US', {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </td>
                      <td className="py-3 px-3 font-medium text-[#14233C] dark:text-[#F2EFE6]">
                        {mv.productName}
                      </td>
                      <td className="py-3 px-3 text-xs capitalize text-[#1D3B6E] dark:text-[#F5D77A]">
                        {mv.type}
                      </td>
                      <td
                        className={`py-3 px-3 text-right font-mono tabular-nums font-medium ${
                          mv.quantityChange >= 0
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-rose-700 dark:text-rose-400'
                        }`}
                      >
                        {mv.quantityChange > 0 ? `+${mv.quantityChange}` : mv.quantityChange}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-[#14233C] dark:text-[#F2EFE6]">
                        {mv.newQty}
                      </td>
                      <td className="py-3 pl-3 pr-5 text-xs text-[#4B5E7B] dark:text-[#9FB0CC]">
                        {[
                          mv.reference,
                          mv.fromLocation && mv.toLocation
                            ? `${mv.fromLocation} → ${mv.toLocation}`
                            : mv.toLocation,
                          mv.note,
                          mv.recordedByName ? `by ${mv.recordedByName}` : '',
                        ]
                          .filter(Boolean)
                          .join(' · ') || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Add/Edit Single Product Modal */}
      {formOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#14294D]/45 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] shadow-xl">
            <div className="flex items-center justify-between border-b border-[#E6DFC8] dark:border-[#233554] px-5 py-4">
              <h2 className="text-base font-semibold text-[#14233C] dark:text-[#F2EFE6]">
                {editingProduct ? 'Edit Product' : 'Add Product'}
              </h2>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                aria-label="Close modal"
                className="rounded p-1.5 text-[#4B5E7B] dark:text-[#9FB0CC] hover:bg-[#FAF7EE] dark:hover:bg-[#1E3B6E]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 space-y-4">
              {error && (
                <div className="rounded-md border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between gap-2">
                  <span>{error}</span>
                  {remainingQuota === 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setFormOpen(false);
                        onGoToBilling();
                      }}
                      className="underline font-semibold whitespace-nowrap"
                    >
                      Upgrade
                    </button>
                  )}
                </div>
              )}

              <div className="flex items-center gap-4">
                <div className="w-16 h-16 rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-[#FAF7EE] dark:bg-[#0B1424] flex items-center justify-center overflow-hidden shrink-0">
                  {imageDataUrl ? (
                    <img
                      src={imageDataUrl}
                      alt="Product preview"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <ImagePlus className="w-6 h-6 text-[#7A8AA3]" />
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => imageInputRef.current?.click()}
                    className="rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-3 py-1.5 text-xs font-medium text-[#14233C] dark:text-[#F2EFE6]"
                  >
                    Upload Photo
                  </button>
                  {imageDataUrl && (
                    <button
                      type="button"
                      onClick={() => setImageDataUrl(undefined)}
                      className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC] hover:text-rose-600"
                    >
                      Remove
                    </button>
                  )}
                  <input
                    ref={imageInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleImageChange}
                    className="hidden"
                  />
                </div>
              </div>

              <div>
                <label className={labelClass}>Product / Specific Name *</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className={inputClass}
                  placeholder="Enter exact product name"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className={labelClass}>SKU</label>
                  <input
                    type="text"
                    value={sku}
                    onChange={(e) => setSku(e.target.value)}
                    className={`${inputClass} font-mono uppercase`}
                    placeholder="Auto"
                  />
                </div>
                <div>
                  <label className={labelClass}>Barcode</label>
                  <input
                    type="text"
                    value={barcode}
                    onChange={(e) => setBarcode(e.target.value)}
                    className={`${inputClass} font-mono uppercase`}
                    placeholder="Auto from batch/SKU"
                  />
                </div>
                <div>
                  <label className={labelClass}>Batch / Lot Code</label>
                  <input
                    type="text"
                    value={batchCode}
                    onChange={(e) => setBatchCode(e.target.value)}
                    className={`${inputClass} font-mono uppercase`}
                    placeholder="e.g. BCH-2026-01"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={labelClass}>Category</label>
                  <input
                    type="text"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className={inputClass}
                    placeholder="General"
                  />
                </div>
                <div>
                  <label className={labelClass}>Subcategory</label>
                  <input
                    type="text"
                    value={subcategory}
                    onChange={(e) => setSubcategory(e.target.value)}
                    className={inputClass}
                    placeholder="Optional"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className={labelClass}>Selling Price *</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={unitPrice}
                    onChange={(e) => setUnitPrice(e.target.value)}
                    className={`${inputClass} font-mono tabular-nums`}
                    required
                  />
                </div>
                <div>
                  <label className={labelClass}>Buying / Cost Price *</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={unitCost}
                    onChange={(e) => setUnitCost(e.target.value)}
                    className={`${inputClass} font-mono tabular-nums`}
                    required
                  />
                </div>
                <div>
                  <label className={labelClass}>Stock Qty</label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={stockQty}
                    onChange={(e) => setStockQty(e.target.value)}
                    className={`${inputClass} font-mono tabular-nums`}
                    placeholder="Optional"
                  />
                </div>
                <div>
                  <label className={labelClass}>Low Alert</label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={lowStockThreshold}
                    onChange={(e) => setLowStockThreshold(e.target.value)}
                    className={`${inputClass} font-mono tabular-nums`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className={labelClass}>Expiry Date</label>
                  <input
                    type="date"
                    value={expiryDate}
                    onChange={(e) => setExpiryDate(e.target.value)}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Location</label>
                  <select
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    className={inputClass}
                  >
                    {locations.map((loc) => (
                      <option key={loc} value={loc}>
                        {loc}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelClass}>Supplier</label>
                  <select
                    value={supplierId}
                    onChange={(e) => setSupplierId(e.target.value)}
                    className={inputClass}
                  >
                    <option value="">None</option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className={labelClass}>Description</label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className={`${inputClass} resize-none`}
                  placeholder="Optional product notes..."
                />
              </div>

              <label className="flex items-center gap-2 text-sm text-[#14233C] dark:text-[#F2EFE6] cursor-pointer">
                <input
                  type="checkbox"
                  checked={active}
                  onChange={(e) => setActive(e.target.checked)}
                  className="rounded border-[#C9BE99] text-[#1D3B6E]"
                />
                Active in catalog
              </label>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-4 py-2 text-sm font-medium text-[#14233C] dark:text-[#F2EFE6]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-md bg-[#1D3B6E] px-4 py-2 text-sm font-medium text-white hover:bg-[#16305B]"
                >
                  {editingProduct ? 'Save Changes' : 'Add Product'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Barcode Preview / Print Modal */}
      {barcodeProduct && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#14294D]/45 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-[#14233C] dark:text-[#F2EFE6]">
                Barcode Label
              </h2>
              <button
                type="button"
                onClick={() => setBarcodeProduct(null)}
                className="rounded p-1 text-[#4B5E7B] dark:text-[#9FB0CC]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="rounded-md border border-[#E6DFC8] bg-white p-4 text-center space-y-2">
              <p className="text-sm font-semibold text-[#14233C]">{barcodeProduct.name}</p>
              <p className="text-xs font-mono text-[#4B5E7B]">
                {formatCurrency(barcodeProduct.unitPrice, settings.currency)}
              </p>
              <div className="flex justify-center">
                <BarcodeSvg
                  value={
                    barcodeProduct.barcode ||
                    barcodeProduct.batchCode ||
                    barcodeProduct.sku
                  }
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 no-print">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#1D3B6E] px-4 py-2 text-sm font-medium text-white hover:bg-[#16305B]"
              >
                <Printer className="w-4 h-4" />
                Print Label
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Stock Adjustment / Transfer Modal */}
      {adjustProduct && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#14294D]/45 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] shadow-xl">
            <div className="flex items-center justify-between border-b border-[#E6DFC8] dark:border-[#233554] px-5 py-4">
              <h2 className="text-base font-semibold text-[#14233C] dark:text-[#F2EFE6]">
                Stock Action · {adjustProduct.name}
              </h2>
              <button
                type="button"
                onClick={() => setAdjustProduct(null)}
                className="rounded p-1 text-[#4B5E7B] dark:text-[#9FB0CC]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleAdjustSubmit} className="p-5 space-y-4">
              <p className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC]">
                Current quantity:{' '}
                <span className="font-mono font-semibold text-[#14233C] dark:text-[#F2EFE6]">
                  {adjustProduct.stockQty ?? 0}
                </span>{' '}
                · Location: {adjustProduct.location || settings.defaultLocation}
              </p>
              <div>
                <label className={labelClass}>Action Type</label>
                <select
                  value={adjustType}
                  onChange={(e) => setAdjustType(e.target.value as StockMovementType)}
                  className={inputClass}
                >
                  <option value="restock">Restock (Add Quantity)</option>
                  <option value="adjustment">Adjustment (+/- Quantity)</option>
                  <option value="transfer">Transfer to Another Branch</option>
                </select>
              </div>
              <div>
                <label className={labelClass}>
                  {adjustType === 'adjustment' ? 'Quantity Change (e.g. -2 or 5)' : 'Quantity'}
                </label>
                <input
                  type="number"
                  step="1"
                  value={adjustQty}
                  onChange={(e) => setAdjustQty(e.target.value)}
                  className={`${inputClass} font-mono`}
                  required
                />
              </div>
              {adjustType === 'transfer' && (
                <div>
                  <label className={labelClass}>Destination Location</label>
                  <select
                    value={adjustToLocation}
                    onChange={(e) => setAdjustToLocation(e.target.value)}
                    className={inputClass}
                  >
                    {locations.map((loc) => (
                      <option key={loc} value={loc}>
                        {loc}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {adjustType !== 'transfer' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className={labelClass}>Selling Price (updates immediately)</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={adjustUnitPrice}
                      onChange={(e) => setAdjustUnitPrice(e.target.value)}
                      className={`${inputClass} font-mono`}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Buying / Cost Price</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={adjustUnitCost}
                      onChange={(e) => setAdjustUnitCost(e.target.value)}
                      className={`${inputClass} font-mono`}
                    />
                  </div>
                </div>
              )}
              <div>
                <label className={labelClass}>Note (optional)</label>
                <input
                  type="text"
                  value={adjustNote}
                  onChange={(e) => setAdjustNote(e.target.value)}
                  placeholder="PO number or reason"
                  className={inputClass}
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAdjustProduct(null)}
                  className="rounded-md border border-[#E6DFC8] dark:border-[#233554] px-4 py-2 text-sm text-[#14233C] dark:text-[#F2EFE6]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-md bg-[#1D3B6E] px-4 py-2 text-sm font-medium text-white hover:bg-[#16305B]"
                >
                  Apply Stock Update
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Supplier Modal */}
      {supplierModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#14294D]/45 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] shadow-xl">
            <div className="flex items-center justify-between border-b border-[#E6DFC8] dark:border-[#233554] px-5 py-4">
              <h2 className="text-base font-semibold text-[#14233C] dark:text-[#F2EFE6]">
                {editingSupplier ? 'Edit Supplier' : 'Add Supplier'}
              </h2>
              <button
                type="button"
                onClick={() => setSupplierModalOpen(false)}
                className="rounded p-1 text-[#4B5E7B] dark:text-[#9FB0CC]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSupplierSubmit} className="p-5 space-y-3.5">
              <div>
                <label className={labelClass}>Supplier Name *</label>
                <input
                  type="text"
                  value={supName}
                  onChange={(e) => setSupName(e.target.value)}
                  className={inputClass}
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={labelClass}>Contact Person</label>
                  <input
                    type="text"
                    value={supContact}
                    onChange={(e) => setSupContact(e.target.value)}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Phone</label>
                  <input
                    type="tel"
                    value={supPhone}
                    onChange={(e) => setSupPhone(e.target.value)}
                    className={inputClass}
                  />
                </div>
              </div>
              <div>
                <label className={labelClass}>Email</label>
                <input
                  type="email"
                  value={supEmail}
                  onChange={(e) => setSupEmail(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Address</label>
                <input
                  type="text"
                  value={supAddress}
                  onChange={(e) => setSupAddress(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Notes</label>
                <textarea
                  rows={2}
                  value={supNotes}
                  onChange={(e) => setSupNotes(e.target.value)}
                  className={`${inputClass} resize-none`}
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSupplierModalOpen(false)}
                  className="rounded-md border border-[#E6DFC8] dark:border-[#233554] px-4 py-2 text-sm text-[#14233C] dark:text-[#F2EFE6]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-md bg-[#1D3B6E] px-4 py-2 text-sm font-medium text-white hover:bg-[#16305B]"
                >
                  {editingSupplier ? 'Save Supplier' : 'Add Supplier'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <BulkProductUploadModal
        open={bulkOpen}
        settings={settings}
        remainingQuota={remainingQuota}
        planName={planName}
        onClose={() => setBulkOpen(false)}
        onImport={onBulkUpload}
        onGoToBilling={onGoToBilling}
      />

      <MultiStockRecordModal
        open={multiOpen}
        showGain={canSeeGain}
        settings={settings}
        products={products}
        remainingQuota={remainingQuota}
        planName={planName}
        onClose={() => setMultiOpen(false)}
        onSaveAll={onBulkUpload}
        onRestockExisting={(entries) => {
          let totalUnits = 0;
          for (const entry of entries) {
            onAdjustStock({
              productId: entry.productId,
              type: 'restock',
              quantityChange: entry.quantity,
              note: 'Restocked via Record Goods',
              actorName: activeActorName,
              newUnitPrice: entry.unitPrice,
              newUnitCost: entry.unitCost,
            });
            totalUnits += entry.quantity;
          }
          onNotify('success', `Restocked ${totalUnits.toLocaleString()} unit${totalUnits === 1 ? '' : 's'}.`);
        }}
        onGoToBilling={onGoToBilling}
      />
    </div>
  );
}
