import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Dices, Sparkles, Upload, X } from 'lucide-react';
import {
  deriveInitials,
  LOGO_ICONS,
  LOGO_PALETTES,
  LOGO_SHAPES,
  pickRandomLogoDesign,
  renderBusinessLogoDataUrl,
} from '../utils/logoGenerator';
import type { LogoIcon, LogoShape } from '../utils/logoGenerator';
import { compressImageToDataUrl } from '../utils/productCsv';

interface LogoStudioModalProps {
  open: boolean;
  businessName: string;
  currentLogoDataUrl?: string;
  onClose: () => void;
  onApplyLogo: (dataUrl: string) => void;
  onNotify?: (type: 'success' | 'error' | 'info', text: string) => void;
}

export function LogoStudioModal({
  open,
  businessName,
  currentLogoDataUrl,
  onClose,
  onApplyLogo,
  onNotify,
}: LogoStudioModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [initials, setInitials] = useState(() => deriveInitials(businessName));
  const [subtitle, setSubtitle] = useState('');
  const [shape, setShape] = useState<LogoShape>('rounded');
  const [icon, setIcon] = useState<LogoIcon>('trend');
  const [paletteId, setPaletteId] = useState(LOGO_PALETTES[0].id);

  useEffect(() => {
    if (open) {
      setInitials(deriveInitials(businessName));
    }
  }, [open, businessName]);

  const palette = useMemo(
    () => LOGO_PALETTES.find((p) => p.id === paletteId) || LOGO_PALETTES[0],
    [paletteId]
  );

  const previewUrl = useMemo(() => {
    if (!open || typeof document === 'undefined') return '';
    return renderBusinessLogoDataUrl({
      initials,
      businessName,
      subtitle,
      shape,
      icon,
      palette,
    });
  }, [open, initials, businessName, subtitle, shape, icon, palette]);

  if (!open) return null;

  const handleRandomize = () => {
    const next = pickRandomLogoDesign(businessName);
    setInitials(next.initials);
    setShape(next.shape);
    setIcon(next.icon);
    setPaletteId(next.palette.id);
  };

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageToDataUrl(file, 320);
      onApplyLogo(dataUrl);
      onNotify?.('success', 'Business logo uploaded and ready for receipts.');
      onClose();
    } catch {
      onNotify?.('error', 'Could not read that image file.');
    }
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleUseCreatedLogo = () => {
    if (!previewUrl) return;
    onApplyLogo(previewUrl);
    onNotify?.('success', 'Custom business logo created and applied to your receipts.');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-[#14294D]/65 p-3 sm:p-6 overflow-y-auto"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-2xl rounded-xl border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] shadow-2xl overflow-hidden my-auto">
        <div className="flex items-center justify-between border-b border-[#223E6F] bg-[#14294D] text-[#FAF7EE] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <Sparkles className="w-5 h-5 text-[#F5D77A]" />
            <div>
              <h2 className="font-display text-base font-bold leading-tight">
                Business Logo Studio
              </h2>
              <p className="text-[11px] text-[#C7D4EA]">
                Upload your own image or create a custom logo exclusively for your receipts
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close logo studio"
            className="rounded-md p-1.5 text-[#C7D4EA] hover:bg-[#223E6F] hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {/* Upload Option Banner */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-[#FAF7EE] dark:bg-[#0B1424] px-4 py-3">
            <div className="flex items-center gap-3 min-w-0">
              {currentLogoDataUrl && (
                <img
                  src={currentLogoDataUrl}
                  alt="Current logo"
                  className="w-10 h-10 rounded border border-[#E6DFC8] dark:border-[#233554] bg-white object-contain p-0.5 shrink-0"
                />
              )}
              <div className="text-xs">
                <div className="font-semibold text-[#14233C] dark:text-[#F2EFE6]">
                  Already have a logo image?
                </div>
                <div className="text-[#4B5E7B] dark:text-[#9FB0CC]">
                  Upload PNG, JPG, or WebP from your device.
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#1D3B6E] dark:border-[#F5D77A] bg-white dark:bg-[#121F35] px-3 py-1.5 text-xs font-semibold text-[#1D3B6E] dark:text-[#F5D77A] hover:bg-[#EBF1FA] dark:hover:bg-[#1E3B6E] whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              Upload Logo
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleUploadFile}
              className="hidden"
            />
          </div>

          {/* Live Preview + Receipt Header Preview */}
          <div className="grid grid-cols-1 sm:grid-cols-5 gap-4 items-center">
            <div className="sm:col-span-2 flex flex-col items-center justify-center rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-[#FAF7EE] dark:bg-[#0B1424] p-4">
              {previewUrl && (
                <img
                  src={previewUrl}
                  alt="Logo preview"
                  className="w-32 h-32 object-contain drop-shadow-sm"
                />
              )}
              <button
                type="button"
                onClick={handleRandomize}
                className="mt-3 inline-flex items-center gap-1.5 rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] px-3 py-1 text-[11px] font-medium text-[#14233C] dark:text-[#F2EFE6] hover:bg-[#FBF0C4]/50 dark:hover:bg-[#1E3B6E]"
              >
                <Dices className="w-3.5 h-3.5" />
                Surprise Me
              </button>
            </div>

            <div className="sm:col-span-3 space-y-3">
              <div className="rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white p-3.5 text-[#14233C]">
                <div className="text-[10px] uppercase tracking-wider text-[#4B5E7B] mb-2">
                  Receipt Preview
                </div>
                <div className="flex items-center gap-3 border-b-2 border-[#F5D77A] pb-2.5">
                  {previewUrl && (
                    <img
                      src={previewUrl}
                      alt="Receipt preview logo"
                      className="w-11 h-11 object-contain shrink-0"
                    />
                  )}
                  <div className="min-w-0">
                    <div className="font-display text-sm font-bold truncate">
                      {businessName || 'Your Business'}
                    </div>
                    <div className="text-[10px] text-[#4B5E7B]">
                      Official Sales Receipt
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-medium text-[#14233C] dark:text-[#D6E0F0] mb-1">
                    Initials (1–3 letters)
                  </label>
                  <input
                    type="text"
                    maxLength={3}
                    value={initials}
                    onChange={(e) => setInitials(e.target.value.toUpperCase())}
                    placeholder="BP"
                    className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-2.5 py-1.5 text-xs font-mono uppercase text-[#14233C] dark:text-[#F2EFE6] focus:border-[#1D3B6E] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#14233C] dark:text-[#D6E0F0] mb-1">
                    Short Subtitle (optional)
                  </label>
                  <input
                    type="text"
                    maxLength={14}
                    value={subtitle}
                    onChange={(e) => setSubtitle(e.target.value)}
                    placeholder="e.g. STORES"
                    className="w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-2.5 py-1.5 text-xs uppercase text-[#14233C] dark:text-[#F2EFE6] focus:border-[#1D3B6E] focus:outline-none"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Shape Selector */}
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wide text-[#4B5E7B] dark:text-[#9FB0CC] mb-1.5">
              Style &amp; Shape
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
              {LOGO_SHAPES.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setShape(s.id)}
                  className={`rounded-md border px-2 py-1.5 text-xs font-medium transition-colors ${
                    shape === s.id
                      ? 'border-[#1D3B6E] dark:border-[#F5D77A] bg-[#1D3B6E] text-white'
                      : 'border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] text-[#14233C] dark:text-[#F2EFE6] hover:bg-[#FAF7EE] dark:hover:bg-[#1E3B6E]'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          {/* Icon Selector */}
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wide text-[#4B5E7B] dark:text-[#9FB0CC] mb-1.5">
              Emblem Icon
            </div>
            <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5">
              {LOGO_ICONS.map((ic) => (
                <button
                  key={ic.id}
                  type="button"
                  onClick={() => setIcon(ic.id)}
                  className={`rounded-md border px-2 py-1.5 text-[11px] font-medium transition-colors ${
                    icon === ic.id
                      ? 'border-[#1D3B6E] dark:border-[#F5D77A] bg-[#1D3B6E] text-white'
                      : 'border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] text-[#14233C] dark:text-[#F2EFE6] hover:bg-[#FAF7EE] dark:hover:bg-[#1E3B6E]'
                  }`}
                >
                  {ic.label}
                </button>
              ))}
            </div>
          </div>

          {/* Palette Selector */}
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wide text-[#4B5E7B] dark:text-[#9FB0CC] mb-1.5">
              Brand Colors
            </div>
            <div className="grid grid-cols-4 sm:grid-cols-8 gap-2">
              {LOGO_PALETTES.map((p) => {
                const selected = p.id === paletteId;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setPaletteId(p.id)}
                    title={p.name}
                    aria-label={p.name}
                    className={`h-9 rounded-md border-2 flex items-center justify-center transition-transform ${
                      selected
                        ? 'border-[#1D3B6E] dark:border-[#F5D77A] scale-105'
                        : 'border-transparent hover:scale-105'
                    }`}
                    style={{ backgroundColor: p.bg }}
                  >
                    <span
                      className="w-4 h-4 rounded-full flex items-center justify-center"
                      style={{ backgroundColor: p.accent }}
                    >
                      {selected && <Check className="w-2.5 h-2.5 text-[#14294D]" />}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#E6DFC8] dark:border-[#233554]">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-[#E6DFC8] dark:border-[#233554] px-4 py-2 text-xs font-semibold text-[#14233C] dark:text-[#F2EFE6] hover:bg-[#FAF7EE] dark:hover:bg-[#1E3B6E]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleUseCreatedLogo}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#1D3B6E] px-5 py-2 text-xs font-semibold text-white hover:bg-[#16305B]"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#F5D77A]" />
              Use This Logo on Receipts
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
