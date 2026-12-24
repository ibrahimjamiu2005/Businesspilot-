import type { Product } from '../types';

export interface ParsedProductRow {
  name: string;
  batchCode: string;
  sku: string;
  category: string;
  unitPrice: number;
  unitCost: number;
  stockQty?: number;
  expiryDate?: string;
  description: string;
}

function splitCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function normalizeHeader(h: string): string {
  return h.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function toNumber(val: string | undefined): number {
  if (!val) return 0;
  const cleaned = val.replace(/[^0-9.-]/g, '');
  const n = parseFloat(cleaned);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

export function parseProductsCsv(rawText: string): ParsedProductRow[] {
  const lines = rawText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length === 0) return [];

  const firstCols = splitCsvLine(lines[0]).map(normalizeHeader);
  const hasHeader = firstCols.some((c) =>
    [
      'name',
      'product',
      'productname',
      'item',
      'itemname',
      'batch',
      'batchcode',
      'sku',
      'price',
      'unitprice',
    ].includes(c)
  );

  const colIndex = (aliases: string[]) =>
    firstCols.findIndex((c) => aliases.includes(c));

  const nameIdx = hasHeader ? colIndex(['name', 'productname', 'product', 'itemname', 'item']) : 0;
  const batchIdx = hasHeader ? colIndex(['batchcode', 'batch', 'lot', 'lotnumber', 'barcode']) : 1;
  const skuIdx = hasHeader ? colIndex(['sku', 'code', 'itemcode']) : -1;
  const catIdx = hasHeader ? colIndex(['category', 'group', 'type']) : -1;
  const priceIdx = hasHeader ? colIndex(['price', 'unitprice', 'sellingprice', 'amount']) : 2;
  const costIdx = hasHeader ? colIndex(['cost', 'unitcost', 'costprice']) : 3;
  const stockIdx = hasHeader ? colIndex(['stock', 'stockqty', 'qty', 'quantity']) : -1;
  const expiryIdx = hasHeader ? colIndex(['expiry', 'expirydate', 'exp', 'expiration']) : -1;
  const descIdx = hasHeader ? colIndex(['description', 'desc', 'notes']) : -1;

  const dataLines = hasHeader ? lines.slice(1) : lines;
  const rows: ParsedProductRow[] = [];

  for (const line of dataLines) {
    const cols = splitCsvLine(line);
    const name = (nameIdx >= 0 ? cols[nameIdx] : cols[0])?.trim() ?? '';
    if (!name) continue;
    const stockRaw = stockIdx >= 0 ? cols[stockIdx] : undefined;
    const parsedStock =
      stockRaw !== undefined && stockRaw !== '' ? Math.max(0, Math.round(toNumber(stockRaw))) : undefined;

    rows.push({
      name,
      batchCode: batchIdx >= 0 ? (cols[batchIdx] ?? '').trim().toUpperCase() : '',
      sku: skuIdx >= 0 ? (cols[skuIdx] ?? '').trim().toUpperCase() : '',
      category: (catIdx >= 0 ? cols[catIdx] : '')?.trim() || 'General',
      unitPrice: priceIdx >= 0 ? toNumber(cols[priceIdx]) : 0,
      unitCost: costIdx >= 0 ? toNumber(cols[costIdx]) : 0,
      stockQty: parsedStock,
      expiryDate: expiryIdx >= 0 && cols[expiryIdx] ? cols[expiryIdx].trim() : undefined,
      description: descIdx >= 0 ? (cols[descIdx] ?? '').trim() : '',
    });
  }

  return rows;
}

export function downloadProductCsvTemplate(): void {
  const csv = [
    'Name,Batch Code,SKU,Category,Price,Cost,Stock,Expiry Date,Description',
    ',,,,,,,,',
  ].join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'businesspilot-product-template.csv';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function compressImageToDataUrl(file: File, maxSize = 240): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Could not process image.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.78));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function findProductByCode(products: Product[], rawCode: string): Product | null {
  const normalized = rawCode.trim().toLowerCase();
  if (!normalized) return null;
  return (
    products.find((p) => p.batchCode && p.batchCode.trim().toLowerCase() === normalized) ||
    products.find((p) => p.sku && p.sku.trim().toLowerCase() === normalized) ||
    null
  );
}
