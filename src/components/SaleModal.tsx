import { useEffect, useMemo, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import {
  Calculator,
  Camera,
  CameraOff,
  Minus,
  Plus,
  Printer,
  ScanBarcode,
  Trash2,
  X,
} from 'lucide-react';
import type {
  BusinessSettings,
  Customer,
  HeldOrder,
  PaymentMethod,
  Product,
  Sale,
  SaleLineItem,
  SalesChannel,
  SaleStatus,
  StaffMember,
} from '../types';
import type { SaleInput } from '../hooks/useBusinessData';
import {
  calculateSaleTotals,
  formatCurrency,
  generateId,
  generateNextInvoiceNumber,
  round2,
  todayISO,
} from '../utils/format';
import { findProductByCode } from '../utils/productCsv';

interface SaleModalProps {
  open: boolean;
  isOwner?: boolean;
  canDelete?: boolean;
  editingSale: Sale | null;
  defaultCustomer?: Customer | null;
  defaultProduct?: Product | null;
  defaultItems?: SaleLineItem[] | null;
  activeStaff?: StaffMember | null;
  heldOrders: HeldOrder[];
  customers: Customer[];
  products: Product[];
  sales: Sale[];
  settings: BusinessSettings;
  onClose: () => void;
  onSave: (input: SaleInput) => { ok: boolean; error?: string };
  onSaveHeldOrder: (
    order: Omit<HeldOrder, 'id' | 'updatedAt'> & { id?: string }
  ) => HeldOrder;
  onDeleteHeldOrder: (orderId: string) => void;
  onDelete?: (saleId: string) => void;
  onGoToBilling: () => void;
}

const PAYMENT_METHODS: PaymentMethod[] = [
  'Cash',
  'Card',
  'Bank Transfer',
  'POS',
  'Mobile Money',
  'Invoice',
  'Credit',
];

const CHANNELS: SalesChannel[] = [
  'Direct',
  'Walk-in',
  'Online Store',
  'WhatsApp / Social',
  'Referral',
];

const EXTRA_STATUSES: { value: SaleStatus; label: string }[] = [
  { value: 'paid', label: 'Full Payment' },
  { value: 'partial', label: 'Half / Partial Payment' },
  { value: 'credit', label: 'Credit Sale' },
  { value: 'unpaid', label: 'Unpaid' },
  { value: 'pending', label: 'Pending' },
  { value: 'overdue', label: 'Overdue' },
  { value: 'refunded', label: 'Refunded' },
];

const POS_READER_ID = 'businesspilot-pos-reader';
const POS_DATALIST_ID = 'businesspilot-pos-product-list';

function findProductByCodeOrName(products: Product[], rawInput: string): Product | null {
  const byCode = findProductByCode(products, rawInput);
  if (byCode) return byCode;
  const q = rawInput.trim().toLowerCase();
  if (!q) return null;
  return (
    products.find((p) => p.name.trim().toLowerCase() === q) ??
    products.find((p) => p.name.trim().toLowerCase().includes(q)) ??
    null
  );
}

export function SaleModal({
  open,
  isOwner = false,
  canDelete = true,
  editingSale,
  defaultCustomer,
  defaultProduct,
  defaultItems,
  activeStaff,
  heldOrders,
  customers,
  products,
  sales,
  settings,
  onClose,
  onSave,
  onSaveHeldOrder,
  onDeleteHeldOrder,
  onDelete,
  onGoToBilling,
}: SaleModalProps) {
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [date, setDate] = useState(todayISO());
  const [customerMode, setCustomerMode] = useState<'existing' | 'new'>('new');
  const [customerId, setCustomerId] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [activeHoldId, setActiveHoldId] = useState<string | null>(null);
  const [items, setItems] = useState<SaleLineItem[]>([]);
  const [batchLookup, setBatchLookup] = useState('');
  const [batchMsg, setBatchMsg] = useState('');
  const [batchIsError, setBatchIsError] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [showCalculatedTable, setShowCalculatedTable] = useState(false);
  const [discount, setDiscount] = useState('0');
  const [taxRate, setTaxRate] = useState(String(settings.defaultTaxRate));
  const [status, setStatus] = useState<SaleStatus>('paid');
  const [amountPaidInput, setAmountPaidInput] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Cash');
  const [channel, setChannel] = useState<SalesChannel>('Walk-in');
  const [location, setLocation] = useState(settings.defaultLocation || '');
  const [sellerName, setSellerName] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [isLimitError, setIsLimitError] = useState(false);

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const lastScanRef = useRef<{ code: string; time: number }>({ code: '', time: 0 });
  const breakdownRef = useRef<HTMLDivElement | null>(null);
  const errorBannerRef = useRef<HTMLDivElement | null>(null);
  const productsRef = useRef(products);
  productsRef.current = products;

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
    setCameraOpen(false);
  };

  useEffect(() => {
    if (!open) {
      void stopCamera();
      return;
    }
    setError('');
    setIsLimitError(false);
    setBatchLookup('');
    setBatchMsg('');
    setBatchIsError(false);
    setCameraError('');
    setActiveHoldId(null);
    setShowCalculatedTable(Boolean(defaultItems && defaultItems.length > 0));

    if (editingSale) {
      setInvoiceNumber(editingSale.invoiceNumber);
      setDate(editingSale.date);
      const matchedCust = customers.find((c) => c.id === editingSale.customerId);
      setCustomerMode(matchedCust ? 'existing' : 'new');
      setCustomerId(editingSale.customerId);
      setCustomerName(editingSale.customerName);
      setCustomerPhone(matchedCust?.phone || '');
      setCustomerEmail(matchedCust?.email || '');
      setItems(editingSale.items.map((item) => ({ ...item })));
      setDiscount(String(editingSale.discount));
      setTaxRate(String(editingSale.taxRate));
      setStatus(editingSale.status);
      setAmountPaidInput(
        typeof editingSale.amountPaid === 'number' ? String(editingSale.amountPaid) : ''
      );
      setPaymentMethod(editingSale.paymentMethod);
      setChannel(editingSale.channel);
      setLocation(editingSale.location || settings.defaultLocation || '');
      setSellerName(editingSale.recordedByName || activeStaff?.name || '');
      setNotes(editingSale.notes);
    } else {
      setInvoiceNumber(generateNextInvoiceNumber(sales, settings.invoicePrefix));
      setDate(todayISO());
      const preselected = defaultCustomer || null;
      if (preselected) {
        setCustomerMode('existing');
        setCustomerId(preselected.id);
        setCustomerName(preselected.name);
        setCustomerPhone(preselected.phone || '');
        setCustomerEmail(preselected.email || '');
        setLocation(preselected.city || settings.defaultLocation || '');
      } else {
        setCustomerMode(customers.length > 0 ? 'existing' : 'new');
        setCustomerId(customers[0]?.id || '');
        setCustomerName(customers[0]?.name || '');
        setCustomerPhone(customers[0]?.phone || '');
        setCustomerEmail(customers[0]?.email || '');
        setLocation(customers[0]?.city || settings.defaultLocation || '');
      }

      if (defaultItems && defaultItems.length > 0) {
        setItems(defaultItems.map((i) => ({ ...i, id: generateId('li') })));
      } else if (defaultProduct) {
        if (typeof defaultProduct.stockQty === 'number' && defaultProduct.stockQty <= 0) {
          setItems([{ id: generateId('li'), name: '', quantity: 1, unitPrice: 0, unitCost: 0 }]);
          setBatchMsg(`"${defaultProduct.name}" is not in stock (0 available). Cannot sell.`);
          setBatchIsError(true);
          setError(`"${defaultProduct.name}" is not in stock (0 available). Restock it before selling.`);
        } else {
          setItems([
            {
              id: generateId('li'),
              productId: defaultProduct.id,
              batchCode: defaultProduct.batchCode || defaultProduct.barcode || defaultProduct.sku,
              name: defaultProduct.name,
              quantity: 1,
              unitPrice: defaultProduct.unitPrice,
              unitCost: defaultProduct.unitCost,
            },
          ]);
        }
      } else {
        setItems([
          {
            id: generateId('li'),
            name: '',
            quantity: 1,
            unitPrice: 0,
            unitCost: 0,
          },
        ]);
      }

      setDiscount('0');
      setTaxRate(String(settings.defaultTaxRate));
      setStatus('paid');
      setAmountPaidInput('');
      setPaymentMethod('Cash');
      setChannel('Walk-in');
      setSellerName(activeStaff?.name || '');
      setNotes('');
    }

    return () => {
      void stopCamera();
    };
  }, [
    open,
    editingSale,
    defaultCustomer,
    defaultProduct,
    defaultItems,
    customers,
    products,
    sales,
    settings,
  ]);

  const totals = useMemo(() => {
    const disc = parseFloat(discount) || 0;
    const tax = parseFloat(taxRate) || 0;
    return calculateSaleTotals(items, disc, tax);
  }, [items, discount, taxRate]);

  const computedPaid = useMemo(() => {
    if (status === 'paid') return totals.total;
    if (status === 'partial') {
      const parsed = parseFloat(amountPaidInput);
      return Number.isFinite(parsed)
        ? round2(Math.min(totals.total, Math.max(0, parsed)))
        : 0;
    }
    return 0;
  }, [status, amountPaidInput, totals.total]);

  const balanceDue = round2(Math.max(0, totals.total - computedPaid));
  const validItems = useMemo(
    () => items.filter((i) => i.name.trim().length > 0 && (Number(i.quantity) || 0) > 0),
    [items]
  );
  const totalUnits = items.reduce((sum, i) => sum + (Number(i.quantity) || 0), 0);

  const estimatedGain = totals.subtotal - totals.discount - totals.totalCost;
  const marginPct =
    totals.subtotal - totals.discount > 0
      ? (estimatedGain / (totals.subtotal - totals.discount)) * 100
      : 0;

  const quickSearchMatches = useMemo(() => {
    const q = batchLookup.trim().toLowerCase();
    if (!q) return [];
    return products
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          (p.barcode || '').toLowerCase().includes(q) ||
          (p.batchCode || '').toLowerCase().includes(q)
      )
      .slice(0, 6);
  }, [batchLookup, products]);

  if (!open) return null;

  const updateItem = (id: string, patch: Partial<SaleLineItem>) => {
    setItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...patch } : item))
    );
  };

  const showErrorBanner = (msg: string, isPlanLimit = false) => {
    setError(msg);
    setIsLimitError(isPlanLimit);
    window.setTimeout(() => {
      errorBannerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 30);
  };

  const getAvailableStockForProduct = (prod: Product): number | null => {
    if (typeof prod.stockQty !== 'number') return null;
    const prevSold = editingSale
      ? editingSale.items
          .filter((i) => i.productId === prod.id)
          .reduce((sum, i) => sum + (Number(i.quantity) || 0), 0)
      : 0;
    return prod.stockQty + prevSold;
  };

  const handleNameChangeWithAutoPrice = (lineId: string, value: string) => {
    const exactMatch = products.find(
      (p) =>
        p.name.trim().toLowerCase() === value.trim().toLowerCase() ||
        (p.batchCode && p.batchCode.toLowerCase() === value.trim().toLowerCase()) ||
        (p.barcode && p.barcode.toLowerCase() === value.trim().toLowerCase()) ||
        p.sku.toLowerCase() === value.trim().toLowerCase()
    );
    if (exactMatch) {
      const avail = getAvailableStockForProduct(exactMatch);
      if (avail !== null && avail <= 0) {
        updateItem(lineId, {
          productId: exactMatch.id,
          batchCode: exactMatch.batchCode || exactMatch.barcode || exactMatch.sku,
          name: exactMatch.name,
          unitPrice: exactMatch.unitPrice,
          unitCost: exactMatch.unitCost,
        });
        const msg = `"${exactMatch.name}" is not in stock (0 available). Cannot sell.`;
        setBatchMsg(msg);
        setBatchIsError(true);
        showErrorBanner(msg);
        return;
      }
      updateItem(lineId, {
        productId: exactMatch.id,
        batchCode: exactMatch.batchCode || exactMatch.barcode || exactMatch.sku,
        name: exactMatch.name,
        unitPrice: exactMatch.unitPrice,
        unitCost: exactMatch.unitCost,
      });
      setBatchIsError(false);
      setError('');
      setBatchMsg(
        `Matched ${exactMatch.name} — selling price ${formatCurrency(exactMatch.unitPrice, settings.currency)}.`
      );
    } else {
      updateItem(lineId, { name: value, productId: undefined });
      setBatchIsError(false);
    }
  };

  const handleSelectProduct = (lineId: string, productId: string) => {
    if (!productId) {
      updateItem(lineId, { productId: undefined, batchCode: undefined });
      return;
    }
    const product = products.find((p) => p.id === productId);
    if (!product) return;
    const avail = getAvailableStockForProduct(product);
    if (avail !== null && avail <= 0) {
      const msg = `"${product.name}" is not in stock (0 available). Restock it before selling.`;
      setBatchMsg(msg);
      setBatchIsError(true);
      showErrorBanner(msg);
      return;
    }
    updateItem(lineId, {
      productId: product.id,
      batchCode: product.batchCode || product.barcode || product.sku,
      name: product.name,
      unitPrice: product.unitPrice,
      unitCost: product.unitCost,
    });
    setBatchIsError(false);
    setError('');
  };

  const addScannedProduct = (rawCode: string, source: 'camera' | 'manual') => {
    const code = rawCode.trim();
    if (!code) return;
    const now = Date.now();
    if (
      source === 'camera' &&
      lastScanRef.current.code === code &&
      now - lastScanRef.current.time < 1400
    ) {
      return;
    }
    lastScanRef.current = { code, time: now };

    const matched = findProductByCodeOrName(productsRef.current, code);
    if (!matched) {
      const msg = `"${code}" is not in stock. Add it to Inventory with stock quantity before selling.`;
      setBatchMsg(msg);
      setBatchIsError(true);
      showErrorBanner(msg);
      return;
    }

    const avail = getAvailableStockForProduct(matched);
    if (avail !== null && avail <= 0) {
      const msg = `"${matched.name}" is not in stock (0 available). Cannot sell.`;
      setBatchMsg(msg);
      setBatchIsError(true);
      showErrorBanner(msg);
      if (source === 'manual') setBatchLookup('');
      return;
    }

    const existingTotal = items
      .filter((i) => i.productId === matched.id)
      .reduce((sum, i) => sum + (Number(i.quantity) || 0), 0);
    if (avail !== null && existingTotal + 1 > avail) {
      const msg = `Not enough stock for "${matched.name}" — only ${avail} left in stock.`;
      setBatchMsg(msg);
      setBatchIsError(true);
      showErrorBanner(msg);
      if (source === 'manual') setBatchLookup('');
      return;
    }

    setBatchIsError(false);
    setError('');
    setItems((prev) => {
      const existingIdx = prev.findIndex((i) => i.productId === matched.id);
      if (existingIdx >= 0) {
        const nextQty = (Number(prev[existingIdx].quantity) || 0) + 1;
        setBatchMsg(
          `${matched.name} added again — qty ${nextQty} · selling price ${formatCurrency(matched.unitPrice, settings.currency)}.`
        );
        return prev.map((item, idx) =>
          idx === existingIdx ? { ...item, quantity: nextQty } : item
        );
      }
      const cleaned = prev.filter((i) => i.name.trim().length > 0);
      setBatchMsg(
        `Added ${matched.name} (${formatCurrency(matched.unitPrice, settings.currency)} each).`
      );
      return [
        ...cleaned,
        {
          id: generateId('li'),
          productId: matched.id,
          batchCode: matched.batchCode || matched.barcode || matched.sku,
          name: matched.name,
          quantity: 1,
          unitPrice: matched.unitPrice,
          unitCost: matched.unitCost,
        },
      ];
    });
    if (source === 'manual') setBatchLookup('');
  };

  const startCamera = async () => {
    setCameraError('');
    setCameraOpen(true);
    window.setTimeout(async () => {
      try {
        const instance = new Html5Qrcode(POS_READER_ID);
        scannerRef.current = instance;
        await instance.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 220, height: 120 }, aspectRatio: 1.8 },
          (decoded) => addScannedProduct(decoded, 'camera'),
          () => {}
        );
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Camera unavailable or permission denied.';
        setCameraError(`${msg} You can type the name or barcode instead.`);
        setCameraOpen(false);
      }
    }, 60);
  };

  const addLineItem = () => {
    setItems((prev) => [
      ...prev,
      { id: generateId('li'), name: '', quantity: 1, unitPrice: 0, unitCost: 0 },
    ]);
  };

  const removeLineItem = (id: string) => {
    setItems((prev) => (prev.length > 1 ? prev.filter((i) => i.id !== id) : prev));
  };

  const handleCustomerSelect = (id: string) => {
    setCustomerId(id);
    const found = customers.find((c) => c.id === id);
    if (found) {
      setCustomerName(found.name);
      setCustomerPhone(found.phone || '');
      setCustomerEmail(found.email || '');
      if (!location) setLocation(found.city || '');
    }
  };

  const choosePaymentType = (next: 'paid' | 'partial' | 'credit') => {
    setStatus(next);
    if (next === 'partial') {
      const half = round2(totals.total / 2);
      setAmountPaidInput(half > 0 ? String(half) : '');
      if (paymentMethod === 'Credit') setPaymentMethod('Cash');
    } else if (next === 'credit') {
      setAmountPaidInput('0');
      setPaymentMethod('Credit');
    } else {
      setAmountPaidInput(String(totals.total));
      if (paymentMethod === 'Credit') setPaymentMethod('Cash');
    }
  };

  const handleCalculateAll = () => {
    setError('');
    if (validItems.length === 0) {
      setError('Add or scan at least one good before clicking Calculate All.');
      return;
    }
    setShowCalculatedTable(true);
    window.setTimeout(() => {
      breakdownRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 50);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setIsLimitError(false);
    const resolvedName = customerName.trim();
    if (!resolvedName) {
      showErrorBanner('Please enter the customer name.');
      return;
    }
    if (validItems.length === 0) {
      showErrorBanner('Add at least one item with a name and quantity greater than 0.');
      return;
    }
    const result = onSave({
      id: editingSale?.id,
      invoiceNumber: invoiceNumber.trim(),
      date: date || todayISO(),
      customerId: customerMode === 'existing' ? customerId : undefined,
      customerName: resolvedName,
      customerPhone: customerPhone.trim(),
      customerEmail: customerEmail.trim(),
      items: validItems.map((i) => ({
        ...i,
        name: i.name.trim(),
        quantity: Math.max(1, Number(i.quantity) || 1),
        unitPrice: Math.max(0, Number(i.unitPrice) || 0),
        unitCost: Math.max(0, Number(i.unitCost) || 0),
      })),
      discount: Math.max(0, parseFloat(discount) || 0),
      taxRate: Math.max(0, parseFloat(taxRate) || 0),
      amountPaid:
        status === 'partial'
          ? Math.max(0, parseFloat(amountPaidInput) || 0)
          : status === 'paid'
          ? totals.total
          : 0,
      status,
      paymentMethod,
      channel,
      location: location.trim(),
      notes: notes.trim(),
      recordedById: editingSale ? editingSale.recordedById : activeStaff?.id,
      recordedByName:
        sellerName.trim() || (editingSale ? editingSale.recordedByName : activeStaff?.name),
    });
    if (!result.ok) {
      const msg = result.error || 'Could not save sale.';
      showErrorBanner(msg, msg.toLowerCase().includes('plan limit'));
      return;
    }
    if (activeHoldId) {
      onDeleteHeldOrder(activeHoldId);
      setActiveHoldId(null);
    }
    void stopCamera();
    onClose();
  };

  const resetBlankOrder = () => {
    setActiveHoldId(null);
    setInvoiceNumber(generateNextInvoiceNumber(sales, settings.invoicePrefix));
    setDate(todayISO());
    setCustomerMode(customers.length > 0 ? 'existing' : 'new');
    setCustomerId('');
    setCustomerName('');
    setCustomerPhone('');
    setCustomerEmail('');
    setItems([{ id: generateId('li'), name: '', quantity: 1, unitPrice: 0, unitCost: 0 }]);
    setShowCalculatedTable(false);
    setDiscount('0');
    setTaxRate(String(settings.defaultTaxRate));
    setStatus('paid');
    setAmountPaidInput('');
    setPaymentMethod('Cash');
    setChannel('Walk-in');
    setLocation('');
    setSellerName(activeStaff?.name || '');
    setNotes('');
    setError('');
  };

  const handleHoldCurrentOrder = () => {
    const label = customerName.trim() || `Customer #${heldOrders.length + 1}`;
    onSaveHeldOrder({
      id: activeHoldId ?? undefined,
      label,
      customerName: customerName.trim(),
      customerId: customerId || undefined,
      items,
      discount: Math.max(0, parseFloat(discount) || 0),
      taxRate: Math.max(0, parseFloat(taxRate) || 0),
      paymentMethod,
      channel,
      location: location.trim(),
      notes: notes.trim(),
    });
    resetBlankOrder();
    setBatchMsg(`Paused "${label}" — ready for next customer.`);
  };

  const handleResumeOrder = (order: HeldOrder) => {
    setActiveHoldId(order.id);
    const matched = customers.find((c) => c.id === order.customerId);
    setCustomerMode(order.customerId ? 'existing' : 'new');
    setCustomerId(order.customerId || '');
    setCustomerName(order.customerName);
    setCustomerPhone(matched?.phone || '');
    setCustomerEmail(matched?.email || '');
    setItems(
      order.items.length > 0
        ? order.items.map((i) => ({ ...i }))
        : [{ id: generateId('li'), name: '', quantity: 1, unitPrice: 0, unitCost: 0 }]
    );
    setDiscount(String(order.discount));
    setTaxRate(String(order.taxRate));
    setPaymentMethod(order.paymentMethod);
    setChannel(order.channel);
    setLocation(order.location);
    setNotes(order.notes);
    setShowCalculatedTable(order.items.some((i) => i.name.trim().length > 0));
    setError('');
    setBatchMsg(`Resumed "${order.label}".`);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#14294D]/45"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sale-drawer-title"
    >
      <datalist id={POS_DATALIST_ID}>
        {products.map((p) => (
          <option
            key={p.id}
            value={p.name}
            label={`${p.batchCode || p.sku} · ${formatCurrency(p.unitPrice, settings.currency)}`}
          />
        ))}
      </datalist>

      <div className="flex h-full w-full max-w-3xl flex-col bg-white dark:bg-[#121F35] text-[#14233C] dark:text-[#F2EFE6] shadow-xl border-l border-[#E6DFC8] dark:border-[#233554]">
        <div className="flex items-center justify-between border-b border-[#E6DFC8] dark:border-[#233554] px-6 py-4 bg-[#FAF7EE]/80 dark:bg-[#0B1424]/80">
          <div>
            <h2
              id="sale-drawer-title"
              className="text-lg font-semibold text-[#14233C] dark:text-[#F2EFE6]"
            >
              {editingSale ? `Edit Sale · ${editingSale.invoiceNumber}` : 'Sell Goods'}
            </h2>
            <p className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC] mt-0.5">
              {activeStaff && !editingSale
                ? `Selling as ${activeStaff.name} (${activeStaff.role})`
                : 'Scan barcode or type product name to auto-fill price, tap Calculate All, then print receipt.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              void stopCamera();
              onClose();
            }}
            aria-label="Close drawer"
            className="rounded-md p-2 text-[#4B5E7B] dark:text-[#9FB0CC] hover:bg-[#FBF0C4]/60 dark:hover:bg-[#1E3B6E] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Multi-customer Held Orders strip */}
        {!editingSale && heldOrders.length > 0 && (
          <div className="border-b border-[#E6DFC8] dark:border-[#233554] bg-[#FBF0C4]/50 dark:bg-[#2A2616] px-6 py-2.5 flex items-center gap-2 overflow-x-auto">
            <span className="text-[11px] font-medium text-[#8A6100] dark:text-[#F5D77A] whitespace-nowrap shrink-0">
              On hold:
            </span>
            {heldOrders.map((order) => (
              <div
                key={order.id}
                className={`inline-flex items-center gap-1 rounded border px-2.5 py-1 text-xs whitespace-nowrap shrink-0 ${
                  activeHoldId === order.id
                    ? 'border-[#1D3B6E] bg-[#1D3B6E] text-white'
                    : 'border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] text-[#14233C] dark:text-[#F2EFE6]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => handleResumeOrder(order)}
                  className="font-medium"
                >
                  {order.label}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onDeleteHeldOrder(order.id);
                    if (activeHoldId === order.id) setActiveHoldId(null);
                  }}
                  aria-label={`Discard held order ${order.label}`}
                  className="opacity-70 hover:opacity-100 ml-0.5"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-5">
          {error && (
            <div
              ref={errorBannerRef}
              className="rounded-md border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 px-3.5 py-2.5 text-sm font-medium text-rose-700 dark:text-rose-300 flex items-center justify-between gap-3"
            >
              <span>{error}</span>
              {isLimitError && isOwner && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onGoToBilling();
                  }}
                  className="text-xs font-semibold underline whitespace-nowrap"
                >
                  Upgrade plan
                </button>
              )}
            </div>
          )}

          {/* Quick Add by Barcode / Batch Code / Product Name + Camera */}
          <div className="rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-[#FAF7EE] dark:bg-[#0B1424] p-3 space-y-2.5">
            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
              <div className="flex items-center gap-2 flex-1 min-w-[200px]">
                <ScanBarcode className="w-4 h-4 text-[#1D3B6E] dark:text-[#F5D77A] shrink-0" />
                <input
                  type="text"
                  list={POS_DATALIST_ID}
                  value={batchLookup}
                  onChange={(e) => setBatchLookup(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addScannedProduct(batchLookup, 'manual');
                    }
                  }}
                  placeholder="Search goods by name, barcode, batch code, or SKU..."
                  className="flex-1 rounded border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] px-2.5 py-2 text-xs text-[#14233C] dark:text-[#F2EFE6] placeholder:text-[#7A8AA3] focus:border-[#1D3B6E] focus:outline-none"
                />
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => addScannedProduct(batchLookup, 'manual')}
                  className="rounded bg-[#1D3B6E] px-3 py-2 text-xs font-medium text-white hover:bg-[#16305B] whitespace-nowrap"
                >
                  Add Item
                </button>
                <button
                  type="button"
                  onClick={() => (cameraOpen ? void stopCamera() : void startCamera())}
                  className="inline-flex items-center gap-1 rounded border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] px-3 py-2 text-xs font-medium hover:bg-[#FBF0C4]/60 whitespace-nowrap"
                >
                  {cameraOpen ? (
                    <CameraOff className="w-3.5 h-3.5" />
                  ) : (
                    <Camera className="w-3.5 h-3.5" />
                  )}
                  <span>{cameraOpen ? 'Stop' : 'Scan'}</span>
                </button>
              </div>
            </div>
            {quickSearchMatches.length > 0 && (
              <div className="rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] divide-y divide-[#F0EBD8] dark:divide-[#1D2D48] max-h-48 overflow-y-auto shadow-sm">
                {quickSearchMatches.map((prod) => {
                  const isOut = typeof prod.stockQty === 'number' && prod.stockQty <= 0;
                  return (
                    <button
                      key={prod.id}
                      type="button"
                      onClick={() => {
                        addScannedProduct(prod.batchCode || prod.barcode || prod.sku || prod.name, 'manual');
                      }}
                      className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 text-xs transition-colors ${
                        isOut
                          ? 'bg-rose-50/60 dark:bg-rose-950/20 hover:bg-rose-100/70 dark:hover:bg-rose-950/40'
                          : 'hover:bg-[#FAF7EE] dark:hover:bg-[#1E3B6E]'
                      }`}
                    >
                      <div className="min-w-0">
                        <span className="font-medium text-[#14233C] dark:text-[#F2EFE6] block truncate">
                          {prod.name}
                        </span>
                        <span className="text-[10px] font-mono text-[#4B5E7B] dark:text-[#9FB0CC]">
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
                          isOut ? 'text-rose-600 dark:text-rose-400' : 'text-[#1D3B6E] dark:text-[#F5D77A]'
                        }`}
                      >
                        {isOut ? 'Out of stock' : formatCurrency(prod.unitPrice, settings.currency)}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
            {cameraOpen && (
              <div className="overflow-hidden rounded border border-[#E6DFC8] dark:border-[#233554] bg-[#14294D]">
                <div
                  id={POS_READER_ID}
                  className="w-full [&_video]:w-full [&_video]:max-h-48 [&_video]:object-cover"
                />
              </div>
            )}
            {cameraError && (
              <p className="text-[11px] text-rose-600 dark:text-rose-400">{cameraError}</p>
            )}
            {batchMsg && (
              <p
                className={`text-[11px] font-semibold ${
                  batchIsError
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-[#1D3B6E] dark:text-[#F5D77A]'
                }`}
              >
                {batchMsg}
              </p>
            )}
          </div>

          {/* Items Entry Table (Name / Batch Code, Quantity, Price Each, Total Cost) */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-[#14233C] dark:text-[#F2EFE6]">
                Goods Table ({totalUnits} unit{totalUnits === 1 ? '' : 's'})
              </label>
              <button
                type="button"
                onClick={addLineItem}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#1D3B6E] dark:text-[#F5D77A] hover:underline"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Row
              </button>
            </div>

            <div className="rounded-lg border border-[#E6DFC8] dark:border-[#233554] overflow-x-auto bg-white dark:bg-[#0F1B2E]">
              <table className="w-full text-left border-collapse min-w-[540px]">
                <thead>
                  <tr className="border-b border-[#E6DFC8] dark:border-[#233554] bg-[#FAF7EE] dark:bg-[#0B1424] text-[11px] uppercase tracking-wider font-semibold text-[#4B5E7B] dark:text-[#9FB0CC]">
                    <th className="py-2.5 pl-3 pr-2">Name / Batch Code</th>
                    <th className="py-2.5 px-2 text-center w-[124px]">Quantity</th>
                    <th className="py-2.5 px-2 text-right w-[110px]">Price Each</th>
                    {isOwner && (
                      <th className="py-2.5 px-2 text-right w-[94px]">Unit Cost</th>
                    )}
                    <th className="py-2.5 px-2 text-right w-[108px]">Total Cost</th>
                    <th className="py-2.5 pl-1 pr-2 w-[38px]" aria-label="Remove" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0EBD8] dark:divide-[#1D2D48] text-xs">
                  {items.map((item) => {
                    const matchedProd = item.productId
                      ? products.find((p) => p.id === item.productId)
                      : undefined;
                    const lineTotal =
                      (Number(item.quantity) || 0) * (Number(item.unitPrice) || 0);
                    const overStock =
                      !editingSale &&
                      matchedProd &&
                      typeof matchedProd.stockQty === 'number' &&
                      item.quantity > matchedProd.stockQty;
                    return (
                      <tr key={item.id} className="align-top">
                        <td className="py-2.5 pl-3 pr-2 space-y-1.5">
                          <input
                            type="text"
                            list={POS_DATALIST_ID}
                            value={item.name}
                            onChange={(e) =>
                              handleNameChangeWithAutoPrice(item.id, e.target.value)
                            }
                            placeholder="Type name or scan code"
                            className="w-full rounded border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-2.5 py-1.5 text-xs text-[#14233C] dark:text-[#F2EFE6] focus:border-[#1D3B6E] focus:outline-none"
                          />
                          <div className="flex flex-wrap items-center gap-2">
                            {products.length > 0 && (
                              <select
                                value={item.productId || ''}
                                onChange={(e) =>
                                  handleSelectProduct(item.id, e.target.value)
                                }
                                aria-label="Choose recorded product"
                                className="max-w-[190px] rounded border border-[#E6DFC8] dark:border-[#233554] bg-[#FAF7EE] dark:bg-[#121F35] px-1.5 py-1 text-[11px] text-[#4B5E7B] dark:text-[#9FB0CC]"
                              >
                                <option value="">Select recorded…</option>
                                {products.map((p) => {
                                  const out = typeof p.stockQty === 'number' && p.stockQty <= 0;
                                  return (
                                    <option key={p.id} value={p.id}>
                                      {p.name} ({out ? 'Not in stock' : formatCurrency(p.unitPrice, settings.currency)})
                                    </option>
                                  );
                                })}
                              </select>
                            )}
                            {item.batchCode && (
                              <span className="font-mono text-[10px] text-[#1D3B6E] dark:text-[#F5D77A]">
                                {item.batchCode}
                              </span>
                            )}
                            {matchedProd && typeof matchedProd.stockQty === 'number' && (
                              <span
                                className={`text-[10px] font-semibold ${
                                  matchedProd.stockQty <= 0 || overStock
                                    ? 'text-rose-600 dark:text-rose-400'
                                    : 'text-[#4B5E7B] dark:text-[#9FB0CC] font-normal'
                                }`}
                              >
                                {matchedProd.stockQty <= 0
                                  ? 'Not in stock (0)'
                                  : overStock
                                  ? `Only ${matchedProd.stockQty} in stock`
                                  : `Stock: ${matchedProd.stockQty}`}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-2">
                          <div className="flex items-center justify-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                updateItem(item.id, {
                                  quantity: Math.max(1, (Number(item.quantity) || 1) - 1),
                                })
                              }
                              aria-label="Decrease quantity"
                              className="w-6 h-7 rounded border border-[#E6DFC8] dark:border-[#233554] flex items-center justify-center hover:bg-[#FAF7EE] dark:hover:bg-[#1E3B6E]"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <input
                              type="number"
                              min="1"
                              step="1"
                              value={item.quantity}
                              onChange={(e) => {
                                const desired = Math.max(1, parseInt(e.target.value, 10) || 1);
                                if (matchedProd && typeof matchedProd.stockQty === 'number') {
                                  const avail = getAvailableStockForProduct(matchedProd) ?? 0;
                                  if (desired > avail) {
                                    showErrorBanner(
                                      avail <= 0
                                        ? `"${matchedProd.name}" is not in stock (0 available).`
                                        : `Not enough stock for "${matchedProd.name}" — only ${avail} available.`
                                    );
                                  }
                                }
                                updateItem(item.id, { quantity: desired });
                              }}
                              aria-label="Quantity"
                              className="w-12 rounded border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-1.5 py-1 text-center text-xs font-mono tabular-nums"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const nextQty = (Number(item.quantity) || 1) + 1;
                                if (matchedProd && typeof matchedProd.stockQty === 'number') {
                                  const avail = getAvailableStockForProduct(matchedProd) ?? 0;
                                  if (nextQty > avail) {
                                    showErrorBanner(
                                      avail <= 0
                                        ? `"${matchedProd.name}" is not in stock (0 available).`
                                        : `Not enough stock for "${matchedProd.name}" — only ${avail} available.`
                                    );
                                    return;
                                  }
                                }
                                updateItem(item.id, { quantity: nextQty });
                              }}
                              aria-label="Increase quantity"
                              className="w-6 h-7 rounded border border-[#E6DFC8] dark:border-[#233554] flex items-center justify-center hover:bg-[#FAF7EE] dark:hover:bg-[#1E3B6E]"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                        </td>
                        <td className="py-2.5 px-2">
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={item.unitPrice}
                            onChange={(e) =>
                              updateItem(item.id, {
                                unitPrice: Math.max(0, parseFloat(e.target.value) || 0),
                              })
                            }
                            aria-label="Price each"
                            className="w-full rounded border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-2 py-1 text-right text-xs font-mono tabular-nums"
                          />
                        </td>
                        {isOwner && (
                          <td className="py-2.5 px-2">
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              value={item.unitCost}
                              onChange={(e) =>
                                updateItem(item.id, {
                                  unitCost: Math.max(0, parseFloat(e.target.value) || 0),
                                })
                              }
                              aria-label="Unit cost (owner only)"
                              className="w-full rounded border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-2 py-1 text-right text-xs font-mono tabular-nums"
                            />
                          </td>
                        )}
                        <td className="py-2.5 px-2 text-right font-mono font-semibold tabular-nums text-[#14233C] dark:text-[#F5D77A] pt-3.5">
                          {formatCurrency(lineTotal, settings.currency)}
                        </td>
                        <td className="py-2.5 pl-1 pr-2 text-right pt-3">
                          <button
                            type="button"
                            onClick={() => removeLineItem(item.id)}
                            disabled={items.length === 1}
                            aria-label="Remove item"
                            className="rounded p-1 text-[#7A8AA3] hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:text-rose-600 disabled:opacity-30"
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

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <span className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC]">
                Running subtotal:{' '}
                <strong className="font-mono text-[#14233C] dark:text-[#F2EFE6]">
                  {formatCurrency(totals.subtotal, settings.currency)}
                </strong>
              </span>
              <button
                type="button"
                onClick={handleCalculateAll}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#F5D77A] px-4 py-2 text-xs font-bold text-[#14294D] hover:bg-[#EACA66] transition-colors whitespace-nowrap"
              >
                <Calculator className="w-4 h-4" />
                Calculate All
              </button>
            </div>
          </div>

          {/* Calculated All Breakdown Table */}
          {showCalculatedTable && validItems.length > 0 && (
            <div
              ref={breakdownRef}
              className="rounded-lg border-2 border-[#1D3B6E] dark:border-[#F5D77A] bg-[#FAF7EE] dark:bg-[#0B1424] overflow-hidden"
            >
              <div className="bg-[#1D3B6E] dark:bg-[#1E3B6E] text-white px-4 py-2.5 flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider">
                  Calculated Sale Breakdown
                </span>
                <span className="text-xs font-mono text-[#F5D77A]">
                  {validItems.length} item{validItems.length === 1 ? '' : 's'} · {totalUnits} units
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#E6DFC8] dark:border-[#233554] bg-white/60 dark:bg-[#121F35] text-[#4B5E7B] dark:text-[#9FB0CC]">
                      <th className="py-2 pl-4 pr-2 font-semibold">Name / Batch Code</th>
                      <th className="py-2 px-2 text-right font-semibold">Qty</th>
                      <th className="py-2 px-2 text-right font-semibold">Unit Cost / Price</th>
                      <th className="py-2 pl-2 pr-4 text-right font-semibold">Total Cost</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E6DFC8]/70 dark:divide-[#1D2D48]">
                    {validItems.map((item) => (
                      <tr key={item.id}>
                        <td className="py-2 pl-4 pr-2">
                          <span className="font-medium text-[#14233C] dark:text-[#F2EFE6]">
                            {item.name}
                          </span>
                          {item.batchCode && (
                            <span className="block font-mono text-[10px] text-[#4B5E7B] dark:text-[#9FB0CC]">
                              Batch: {item.batchCode}
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums">
                          {item.quantity}
                        </td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums">
                          {formatCurrency(item.unitPrice, settings.currency)}
                        </td>
                        <td className="py-2 pl-2 pr-4 text-right font-mono font-semibold tabular-nums">
                          {formatCurrency(
                            (Number(item.quantity) || 0) * (Number(item.unitPrice) || 0),
                            settings.currency
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] font-bold">
                      <td className="py-2.5 pl-4 pr-2" colSpan={3}>
                        Grand Total (incl. discount &amp; tax)
                      </td>
                      <td className="py-2.5 pl-2 pr-4 text-right font-mono text-sm tabular-nums text-[#1D3B6E] dark:text-[#F5D77A]">
                        {formatCurrency(totals.total, settings.currency)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          )}

          {/* Customer Details (Name, Phone, Email always visible) */}
          <div className="rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-[#FAF7EE]/60 dark:bg-[#0B1424]/60 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-[#14233C] dark:text-[#F2EFE6]">
                Customer Details
              </label>
              {customers.length > 0 && (
                <div className="inline-flex rounded-md bg-white dark:bg-[#121F35] border border-[#E6DFC8] dark:border-[#233554] p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setCustomerMode('existing');
                      if (customers[0] && !customerId) handleCustomerSelect(customers[0].id);
                    }}
                    className={`px-2.5 py-1 rounded font-medium transition-colors ${
                      customerMode === 'existing'
                        ? 'bg-[#1D3B6E] text-white'
                        : 'text-[#4B5E7B] dark:text-[#9FB0CC]'
                    }`}
                  >
                    Existing
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCustomerMode('new');
                      setCustomerId('');
                      setCustomerName('');
                      setCustomerPhone('');
                      setCustomerEmail('');
                    }}
                    className={`px-2.5 py-1 rounded font-medium transition-colors ${
                      customerMode === 'new'
                        ? 'bg-[#1D3B6E] text-white'
                        : 'text-[#4B5E7B] dark:text-[#9FB0CC]'
                    }`}
                  >
                    New customer
                  </button>
                </div>
              )}
            </div>

            {customerMode === 'existing' && customers.length > 0 ? (
              <select
                value={customerId}
                onChange={(e) => handleCustomerSelect(e.target.value)}
                className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-3 py-2 text-sm text-[#14233C] dark:text-[#F2EFE6] focus:border-[#1D3B6E] focus:outline-none"
              >
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                    {c.phone ? ` · ${c.phone}` : ''}
                  </option>
                ))}
              </select>
            ) : (
              <div>
                <label className="block text-[11px] text-[#4B5E7B] dark:text-[#9FB0CC] mb-1">
                  Customer Name *
                </label>
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Enter customer full name"
                  required
                  className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-3 py-2 text-sm text-[#14233C] dark:text-[#F2EFE6] focus:border-[#1D3B6E] focus:outline-none"
                />
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-[#4B5E7B] dark:text-[#9FB0CC] mb-1">
                  Phone Number
                </label>
                <input
                  type="tel"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="Customer phone"
                  className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-3 py-2 text-sm text-[#14233C] dark:text-[#F2EFE6] focus:border-[#1D3B6E] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] text-[#4B5E7B] dark:text-[#9FB0CC] mb-1">
                  Email Address
                </label>
                <input
                  type="email"
                  value={customerEmail}
                  onChange={(e) => setCustomerEmail(e.target.value)}
                  placeholder="Customer email (optional)"
                  className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-3 py-2 text-sm text-[#14233C] dark:text-[#F2EFE6] focus:border-[#1D3B6E] focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Payment Type Selector (Full / Half / Credit) */}
          <div className="space-y-2.5">
            <label className="block text-xs font-semibold text-[#14233C] dark:text-[#F2EFE6]">
              Payment Type *
            </label>
            <div className="grid grid-cols-3 gap-2">
              {[
                { key: 'paid' as const, label: 'Full Payment', hint: 'Paid in full' },
                { key: 'partial' as const, label: 'Half / Partial', hint: 'Pay part now' },
                { key: 'credit' as const, label: 'Credit Sale', hint: 'Pay later' },
              ].map((opt) => {
                const active = status === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => choosePaymentType(opt.key)}
                    className={`rounded-md border px-3 py-2.5 text-center transition-colors ${
                      active
                        ? 'border-[#1D3B6E] dark:border-[#F5D77A] bg-[#1D3B6E] text-white'
                        : 'border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] text-[#14233C] dark:text-[#F2EFE6] hover:bg-[#FAF7EE] dark:hover:bg-[#1E3B6E]'
                    }`}
                  >
                    <span className="block text-xs font-semibold">{opt.label}</span>
                    <span
                      className={`block text-[10px] mt-0.5 ${
                        active ? 'text-[#D6E0F0]' : 'text-[#4B5E7B] dark:text-[#9FB0CC]'
                      }`}
                    >
                      {opt.hint}
                    </span>
                  </button>
                );
              })}
            </div>

            {status === 'partial' && (
              <div className="rounded-md border border-sky-200 dark:border-sky-800 bg-sky-50/70 dark:bg-sky-950/30 p-3 grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-medium text-sky-900 dark:text-sky-200">
                      Amount Paid Now ({settings.currency})
                    </label>
                    <button
                      type="button"
                      onClick={() => setAmountPaidInput(String(round2(totals.total / 2)))}
                      className="text-[11px] font-semibold text-[#1D3B6E] dark:text-[#F5D77A] hover:underline"
                    >
                      Set 50%
                    </button>
                  </div>
                  <input
                    type="number"
                    min="0"
                    max={totals.total}
                    step="0.01"
                    value={amountPaidInput}
                    onChange={(e) => setAmountPaidInput(e.target.value)}
                    placeholder="0.00"
                    required
                    className="w-full rounded-md border border-sky-300 dark:border-sky-700 bg-white dark:bg-[#121F35] px-3 py-2 text-sm font-mono tabular-nums text-[#14233C] dark:text-[#F2EFE6]"
                  />
                </div>
                <div className="text-xs text-sky-900 dark:text-sky-200">
                  <span className="block opacity-75">Remaining Balance Due</span>
                  <span className="font-mono text-lg font-bold tabular-nums">
                    {formatCurrency(balanceDue, settings.currency)}
                  </span>
                </div>
              </div>
            )}

            {status === 'credit' && (
              <p className="rounded-md border border-[#F5D77A] bg-[#FBF0C4]/50 dark:bg-[#2A2616] px-3 py-2 text-xs text-[#704E00] dark:text-[#F5D77A]">
                Full total of{' '}
                <strong className="font-mono">
                  {formatCurrency(totals.total, settings.currency)}
                </strong>{' '}
                will be recorded as money expected from {customerName.trim() || 'this customer'}.
              </p>
            )}
          </div>

          {/* Invoice #, Date, Payment Method */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#14233C] dark:text-[#F2EFE6] mb-1">
                Invoice #
              </label>
              <input
                type="text"
                value={invoiceNumber}
                onChange={(e) => setInvoiceNumber(e.target.value)}
                className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-3 py-2 text-sm font-mono text-[#14233C] dark:text-[#F2EFE6]"
                placeholder="BP-1001"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#14233C] dark:text-[#F2EFE6] mb-1">
                Sale Date
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-3 py-2 text-sm text-[#14233C] dark:text-[#F2EFE6]"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#14233C] dark:text-[#F2EFE6] mb-1">
                Payment Method
              </label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-3 py-2 text-sm text-[#14233C] dark:text-[#F2EFE6]"
              >
                {PAYMENT_METHODS.map((pm) => (
                  <option key={pm} value={pm}>
                    {pm}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Discount, Tax, Channel */}
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#14233C] dark:text-[#F2EFE6] mb-1">
                Discount ({settings.currency})
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={discount}
                onChange={(e) => setDiscount(e.target.value)}
                className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-3 py-2 text-sm font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#14233C] dark:text-[#F2EFE6] mb-1">
                Tax Rate (%)
              </label>
              <input
                type="number"
                min="0"
                max="100"
                step="0.1"
                value={taxRate}
                onChange={(e) => setTaxRate(e.target.value)}
                className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-3 py-2 text-sm font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#14233C] dark:text-[#F2EFE6] mb-1">
                Channel
              </label>
              <select
                value={channel}
                onChange={(e) => setChannel(e.target.value as SalesChannel)}
                className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-2.5 py-2 text-sm"
              >
                {CHANNELS.map((ch) => (
                  <option key={ch} value={ch}>
                    {ch}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {editingSale && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Order Status</label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as SaleStatus)}
                  className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-3 py-2 text-sm"
                >
                  {EXTRA_STATUSES.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">City / Location</label>
                <input
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="Optional"
                  className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-3 py-2 text-sm"
                />
              </div>
            </div>
          )}

          {/* Sold / Served By (Staff Name) */}
          <div>
            <label className="block text-xs font-medium text-[#14233C] dark:text-[#F2EFE6] mb-1">
              Sold / Served by (Staff Name)
            </label>
            <input
              type="text"
              value={sellerName}
              onChange={(e) => setSellerName(e.target.value)}
              placeholder="Enter staff member name (appears on receipt)..."
              className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-3 py-2 text-sm"
            />
          </div>

          {/* Notes */}
          <div>
            <label className="block text-xs font-medium text-[#14233C] dark:text-[#F2EFE6] mb-1">
              Notes
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Delivery details, payment terms, or follow-up reminder..."
              className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-3 py-2 text-sm resize-none"
            />
          </div>

          {/* Automatic Calculator Summary */}
          <div className="rounded-lg bg-[#FAF7EE] dark:bg-[#0B1424] p-4 space-y-2 text-sm border border-[#E6DFC8] dark:border-[#233554]">
            <div className="flex justify-between text-[#4B5E7B] dark:text-[#9FB0CC]">
              <span>Subtotal ({totalUnits} units)</span>
              <span className="font-mono tabular-nums">
                {formatCurrency(totals.subtotal, settings.currency)}
              </span>
            </div>
            {totals.discount > 0 && (
              <div className="flex justify-between text-[#4B5E7B] dark:text-[#9FB0CC]">
                <span>Discount</span>
                <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                  -{formatCurrency(totals.discount, settings.currency)}
                </span>
              </div>
            )}
            {totals.taxAmount > 0 && (
              <div className="flex justify-between text-[#4B5E7B] dark:text-[#9FB0CC]">
                <span>Tax ({taxRate || 0}%)</span>
                <span className="font-mono tabular-nums">
                  {formatCurrency(totals.taxAmount, settings.currency)}
                </span>
              </div>
            )}
            <div className="flex justify-between border-t border-[#E6DFC8] dark:border-[#233554] pt-2 text-lg font-bold text-[#14233C] dark:text-[#F2EFE6]">
              <span>Total Amount</span>
              <span className="font-mono tabular-nums text-[#1D3B6E] dark:text-[#F5D77A]">
                {formatCurrency(totals.total, settings.currency)}
              </span>
            </div>
            <div className="flex justify-between text-xs pt-0.5">
              <span className="text-[#4B5E7B] dark:text-[#9FB0CC]">Amount Paid Now</span>
              <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                {formatCurrency(computedPaid, settings.currency)}
              </span>
            </div>
            {balanceDue > 0 && (
              <div className="flex justify-between text-xs">
                <span className="text-[#8A6100] dark:text-[#F5D77A] font-medium">
                  Balance Due
                </span>
                <span className="font-mono font-bold text-[#8A6100] dark:text-[#F5D77A]">
                  {formatCurrency(balanceDue, settings.currency)}
                </span>
              </div>
            )}
            {isOwner && (
              <div className="flex justify-between text-xs text-[#4B5E7B] dark:text-[#9FB0CC] pt-1 border-t border-[#E6DFC8]/70 dark:border-[#233554]">
                <span>Owner Only · Estimated Gain (Profit)</span>
                <span
                  className={`font-mono tabular-nums font-semibold ${
                    estimatedGain >= 0
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-rose-700 dark:text-rose-400'
                  }`}
                >
                  {formatCurrency(estimatedGain, settings.currency)} · {marginPct.toFixed(0)}%
                </span>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1 pb-2">
            {editingSale && onDelete && canDelete ? (
              <button
                type="button"
                onClick={() => onDelete(editingSale.id)}
                className="text-sm font-medium text-rose-600 hover:text-rose-700 transition-colors"
              >
                Delete sale
              </button>
            ) : !editingSale ? (
              <button
                type="button"
                onClick={handleHoldCurrentOrder}
                className="rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-[#FBF0C4]/70 dark:bg-[#2A2616] px-3.5 py-2 text-xs font-medium text-[#14233C] dark:text-[#F5D77A] hover:bg-[#FBF0C4] transition-colors whitespace-nowrap"
              >
                Hold &amp; Next Customer
              </button>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  void stopCamera();
                  onClose();
                }}
                className="rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-4 py-2 text-sm font-medium text-[#14233C] dark:text-[#F2EFE6] hover:bg-[#FAF7EE] dark:hover:bg-[#1E3B6E] transition-colors whitespace-nowrap"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-2 rounded-md bg-[#1D3B6E] px-5 py-2 text-sm font-medium text-white hover:bg-[#16305B] transition-colors whitespace-nowrap"
              >
                <Printer className="w-4 h-4" />
                {editingSale ? 'Save Changes' : 'Record Sale & Print Receipt'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
