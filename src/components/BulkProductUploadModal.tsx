import { useRef, useState } from 'react';
import { Download, FileSpreadsheet, Upload, X } from 'lucide-react';
import type { BusinessSettings } from '../types';
import { formatCurrency } from '../utils/format';
import {
  downloadProductCsvTemplate,
  parseProductsCsv,
  type ParsedProductRow,
} from '../utils/productCsv';

interface BulkProductUploadModalProps {
  open: boolean;
  settings: BusinessSettings;
  remainingQuota: number | null;
  planName: string;
  onClose: () => void;
  onImport: (rows: ParsedProductRow[]) => { ok: boolean; added: number; error?: string };
  onGoToBilling: () => void;
}

export function BulkProductUploadModal({
  open,
  settings,
  remainingQuota,
  planName,
  onClose,
  onImport,
  onGoToBilling,
}: BulkProductUploadModalProps) {
  const [mode, setMode] = useState<'csv' | 'paste'>('csv');
  const [pasteText, setPasteText] = useState('');
  const [previewRows, setPreviewRows] = useState<ParsedProductRow[]>([]);
  const [error, setError] = useState('');
  const fileRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const resetAndClose = () => {
    setPasteText('');
    setPreviewRows([]);
    setError('');
    onClose();
  };

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    setError('');
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      const parsed = parseProductsCsv(content);
      if (parsed.length === 0) {
        setError('Could not find any product names in this file.');
        setPreviewRows([]);
      } else {
        setPreviewRows(parsed);
      }
      if (fileRef.current) fileRef.current.value = '';
    };
    reader.readAsText(file);
  };

  const handleParsePaste = () => {
    setError('');
    const parsed = parseProductsCsv(pasteText);
    if (parsed.length === 0) {
      setError('Enter at least one product name (one per line).');
      setPreviewRows([]);
    } else {
      setPreviewRows(parsed);
    }
  };

  const handleConfirmImport = () => {
    setError('');
    const result = onImport(previewRows);
    if (!result.ok) {
      setError(result.error || 'Upload failed.');
      return;
    }
    resetAndClose();
  };

  const overLimit = remainingQuota !== null && previewRows.length > remainingQuota;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#14294D]/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bulk-upload-title"
    >
      <div className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] shadow-xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#E6DFC8] dark:border-[#233554] px-6 py-4">
          <div>
            <h2 id="bulk-upload-title" className="text-lg font-semibold text-[#14233C] dark:text-[#F2EFE6]">
              Upload Products
            </h2>
            <p className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC] mt-0.5">
              Upload a CSV spreadsheet or paste specific product names with optional batch codes.
            </p>
          </div>
          <button
            type="button"
            onClick={resetAndClose}
            aria-label="Close modal"
            className="rounded-md p-1.5 text-[#4B5E7B] dark:text-[#9FB0CC] hover:bg-[#FAF7EE] dark:hover:bg-[#1E3B6E] hover:text-[#14233C] dark:text-[#F2EFE6]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Mode Switch */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-[#FAF7EE] dark:bg-[#0B1424] p-1">
              <button
                type="button"
                onClick={() => {
                  setMode('csv');
                  setError('');
                }}
                className={`rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  mode === 'csv'
                    ? 'bg-[#1D3B6E] text-white'
                    : 'text-[#4B5E7B] dark:text-[#9FB0CC] hover:text-[#14233C] dark:text-[#F2EFE6]'
                }`}
              >
                CSV File Upload
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('paste');
                  setError('');
                }}
                className={`rounded px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  mode === 'paste'
                    ? 'bg-[#1D3B6E] text-white'
                    : 'text-[#4B5E7B] dark:text-[#9FB0CC] hover:text-[#14233C] dark:text-[#F2EFE6]'
                }`}
              >
                Paste Product Names
              </button>
            </div>

            {remainingQuota !== null && (
              <p className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC] font-mono tabular-nums">
                {remainingQuota} slots left on {planName}
              </p>
            )}
          </div>

          {error && (
            <div className="rounded-md border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700 flex flex-wrap items-center justify-between gap-2">
              <span>{error}</span>
              {overLimit && (
                <button
                  type="button"
                  onClick={() => {
                    resetAndClose();
                    onGoToBilling();
                  }}
                  className="text-xs font-semibold underline text-rose-800 whitespace-nowrap"
                >
                  Upgrade plan
                </button>
              )}
            </div>
          )}

          {mode === 'csv' ? (
            <div className="space-y-3">
              <div className="rounded-lg border border-dashed border-[#C9BE99] bg-[#FAF7EE] dark:bg-[#0B1424]/70 px-6 py-8 text-center">
                <FileSpreadsheet className="w-8 h-8 text-[#1D3B6E] mx-auto mb-2.5" />
                <p className="text-sm font-medium text-[#14233C] dark:text-[#F2EFE6]">
                  Choose a .csv or .txt file to upload
                </p>
                <p className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC] mt-1">
                  Supported columns: Name, Batch Code, SKU, Category, Price, Cost, Stock, Expiry Date
                </p>
                <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    className="inline-flex items-center gap-2 rounded-md bg-[#1D3B6E] px-4 py-2 text-sm font-medium text-white hover:bg-[#16305B] transition-colors"
                  >
                    <Upload className="w-4 h-4" />
                    Select CSV File
                  </button>
                  <button
                    type="button"
                    onClick={downloadProductCsvTemplate}
                    className="inline-flex items-center gap-2 rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] px-4 py-2 text-sm font-medium text-[#14233C] dark:text-[#F2EFE6] hover:bg-[#FBF0C4]/50 transition-colors"
                  >
                    <Download className="w-4 h-4" />
                    Download Template
                  </button>
                </div>
                <input
                  ref={fileRef}
                  type="file"
                  accept=".csv,.txt,text/csv,text/plain"
                  onChange={handleFile}
                  className="hidden"
                />
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <label className="block text-xs font-medium text-[#14233C] dark:text-[#F2EFE6]">
                Enter one product per line (just the name, or Name, Batch Code, Price, Cost)
              </label>
              <textarea
                rows={5}
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                placeholder={'Example format:\nProduct name only\nOR: Product name, BATCH-001, 25, 12'}
                className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-[#FAF7EE]/50 dark:bg-[#0B1424] px-3 py-2.5 text-sm font-mono text-[#14233C] dark:text-[#F2EFE6] placeholder:text-[#7A8AA3] focus:border-[#1D3B6E] dark:focus:border-[#F5D77A] focus:bg-white dark:focus:bg-[#0B1424] focus:outline-none"
              />
              <button
                type="button"
                onClick={handleParsePaste}
                className="rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] px-4 py-2 text-xs font-medium text-[#14233C] dark:text-[#F2EFE6] hover:bg-[#FBF0C4]/50 transition-colors"
              >
                Preview Items
              </button>
            </div>
          )}

          {/* Preview */}
          {previewRows.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-[#14233C] dark:text-[#F2EFE6]">
                  Ready to upload ({previewRows.length}{' '}
                  {previewRows.length === 1 ? 'item' : 'items'})
                </h3>
                <button
                  type="button"
                  onClick={() => setPreviewRows([])}
                  className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC] hover:text-[#14233C] dark:text-[#F2EFE6]"
                >
                  Clear preview
                </button>
              </div>
              <div className="max-h-52 overflow-auto rounded-md border border-[#E6DFC8] dark:border-[#233554]">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#FAF7EE] dark:bg-[#0B1424] border-b border-[#E6DFC8] dark:border-[#233554] text-[#4B5E7B] dark:text-[#9FB0CC]">
                      <th className="py-2 px-3">Name</th>
                      <th className="py-2 px-3">Batch Code</th>
                      <th className="py-2 px-3 text-right">Price</th>
                      <th className="py-2 px-3 text-right">Stock</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F0EBD8] dark:divide-[#1D2D48]">
                    {previewRows.slice(0, 50).map((row, idx) => (
                      <tr key={`${row.name}-${idx}`}>
                        <td className="py-2 px-3 font-medium text-[#14233C] dark:text-[#F2EFE6]">{row.name}</td>
                        <td className="py-2 px-3 font-mono text-[#4B5E7B] dark:text-[#9FB0CC]">
                          {row.batchCode || '—'}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-[#14233C] dark:text-[#F2EFE6]">
                          {formatCurrency(row.unitPrice, settings.currency)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-[#4B5E7B] dark:text-[#9FB0CC]">
                          {row.stockQty ?? '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-3 border-t border-[#E6DFC8] dark:border-[#233554] px-6 py-4 bg-[#FAF7EE] dark:bg-[#0B1424]/40">
          <button
            type="button"
            onClick={resetAndClose}
            className="rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] px-4 py-2 text-sm font-medium text-[#14233C] dark:text-[#F2EFE6] hover:bg-[#FAF7EE] dark:hover:bg-[#1E3B6E]"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={previewRows.length === 0}
            onClick={handleConfirmImport}
            className="rounded-md bg-[#1D3B6E] px-5 py-2 text-sm font-medium text-white hover:bg-[#16305B] disabled:opacity-40 transition-colors"
          >
            Upload {previewRows.length > 0 ? `${previewRows.length} Items` : 'Products'}
          </button>
        </div>
      </div>
    </div>
  );
}
