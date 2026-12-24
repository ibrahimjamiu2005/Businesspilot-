import { useRef, useState } from 'react';
import {
  Building2,
  Download,
  ImagePlus,
  LifeBuoy,
  MapPin,
  Moon,
  Plus,
  Sparkles,
  Sun,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  BusinessCategory,
  BusinessSettings,
  BusinessTenant,
  CurrencyCode,
  ThemeMode,
} from '../types';
import { CURRENCY_OPTIONS, exportJsonBackup } from '../utils/format';
import { compressImageToDataUrl } from '../utils/productCsv';
import { PWAInstallButton } from './PWAInstallButton';
import { LogoStudioModal } from './LogoStudioModal';

interface SettingsViewProps {
  data: BusinessTenant;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onUpdateSettings: (patch: Partial<BusinessSettings>) => void;
  onSubmitSupportRequest: (subject: string, message: string) => void;
  onClearAllData: () => void;
  onImportBackup: (raw: string) => { ok: boolean; error?: string };
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

const BUSINESS_CATEGORIES: BusinessCategory[] = [
  'Retail Shop',
  'Supermarket',
  'Restaurant',
  'Salon & Barbershop',
  'Fashion',
  'Electronics',
  'Pharmacy',
  'Repair Business',
  'Freelancer',
  'Service Provider',
  'Agency',
  'Other',
];

export function SettingsView({
  data,
  theme,
  onToggleTheme,
  onUpdateSettings,
  onSubmitSupportRequest,
  onClearAllData,
  onImportBackup,
  onNotify,
}: SettingsViewProps) {
  const { settings } = data;
  const [businessName, setBusinessName] = useState(settings.businessName);
  const [tagline, setTagline] = useState(settings.tagline || '');
  const [category, setCategory] = useState<BusinessCategory>(settings.category || 'Retail Shop');
  const [logoDataUrl, setLogoDataUrl] = useState<string | undefined>(settings.logoDataUrl);
  const [email, setEmail] = useState(settings.email || '');
  const [phone, setPhone] = useState(settings.phone || '');
  const [address, setAddress] = useState(settings.address || '');
  const [website, setWebsite] = useState(settings.website || '');
  const [currency, setCurrency] = useState<CurrencyCode>(settings.currency);
  const [invoicePrefix, setInvoicePrefix] = useState(settings.invoicePrefix);
  const [defaultTaxRate, setDefaultTaxRate] = useState(String(settings.defaultTaxRate));
  const [monthlyGoal, setMonthlyGoal] = useState(String(settings.monthlyGoal));
  const [receiptFooter, setReceiptFooter] = useState(settings.receiptFooter || '');

  const [locations, setLocations] = useState<string[]>(
    settings.locations && settings.locations.length > 0 ? settings.locations : ['Main Branch']
  );
  const [defaultLocation, setDefaultLocation] = useState(
    settings.defaultLocation || settings.locations?.[0] || 'Main Branch'
  );
  const [newLocation, setNewLocation] = useState('');

  const [supportSubject, setSupportSubject] = useState('');
  const [supportMessage, setSupportMessage] = useState('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const [logoStudioOpen, setLogoStudioOpen] = useState(false);

  const handleLogoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageToDataUrl(file);
      setLogoDataUrl(dataUrl);
      onNotify('success', 'Logo uploaded. Click Save Business Profile to apply.');
    } catch {
      onNotify('error', 'Could not read that image file.');
    }
    if (logoInputRef.current) logoInputRef.current.value = '';
  };

  const handleAddLocation = () => {
    const trimmed = newLocation.trim();
    if (!trimmed) return;
    if (locations.some((l) => l.toLowerCase() === trimmed.toLowerCase())) {
      onNotify('info', 'That location already exists.');
      return;
    }
    const next = [...locations, trimmed];
    setLocations(next);
    if (!defaultLocation) setDefaultLocation(trimmed);
    setNewLocation('');
  };

  const handleRemoveLocation = (loc: string) => {
    if (locations.length <= 1) {
      onNotify('info', 'Keep at least one business location.');
      return;
    }
    const next = locations.filter((l) => l !== loc);
    setLocations(next);
    if (defaultLocation === loc) {
      setDefaultLocation(next[0]);
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanLocations = locations.length > 0 ? locations : ['Main Branch'];
    const cleanDefault = cleanLocations.includes(defaultLocation)
      ? defaultLocation
      : cleanLocations[0];
    onUpdateSettings({
      businessName: businessName.trim() || 'BusinessPilot',
      tagline: tagline.trim() || undefined,
      category,
      logoDataUrl,
      email: email.trim(),
      phone: phone.trim(),
      address: address.trim(),
      website: website.trim(),
      currency,
      invoicePrefix: invoicePrefix.trim().toUpperCase() || 'BP',
      defaultTaxRate: Math.max(0, Math.min(100, parseFloat(defaultTaxRate) || 0)),
      monthlyGoal: Math.max(0, parseFloat(monthlyGoal) || 0),
      receiptFooter: receiptFooter.trim(),
      locations: cleanLocations,
      defaultLocation: cleanDefault,
    });
    onNotify('success', 'Business profile and preferences saved.');
  };

  const handleSupportSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!supportSubject.trim() || !supportMessage.trim()) {
      onNotify('error', 'Enter a subject and message for support.');
      return;
    }
    onSubmitSupportRequest(supportSubject, supportMessage);
    setSupportSubject('');
    setSupportMessage('');
    onNotify('success', 'Support request submitted to Platform Admin.');
  };

  const handleExportBackup = () => {
    exportJsonBackup(data);
    onNotify('success', 'Backup downloaded as JSON.');
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      const result = onImportBackup(content);
      if (result.ok) {
        onNotify('success', 'Backup imported successfully.');
      } else {
        onNotify('error', result.error || 'Import failed.');
      }
      if (fileInputRef.current) fileInputRef.current.value = '';
    };
    reader.readAsText(file);
  };

  const inputClass =
    'w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-3 py-2 text-sm text-[#14233C] dark:text-[#F2EFE6] placeholder:text-[#7A8AA3] focus:border-[#1D3B6E] dark:focus:border-[#F5D77A] focus:outline-none';
  const labelClass = 'block text-xs font-medium text-[#14233C] dark:text-[#D6E0F0] mb-1.5';

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-[#14233C] dark:text-[#F2EFE6]">
          Business Settings
        </h1>
        <p className="mt-1 text-sm text-[#4B5E7B] dark:text-[#9FB0CC]">
          Manage your business profile, logo, branches, taxes, theme, and local backups.
        </p>
      </div>

      {/* Business Profile Form */}
      <form
        onSubmit={handleSave}
        className="rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] p-6 space-y-5"
      >
        <div className="flex items-center gap-2 text-[#1D3B6E] dark:text-[#F5D77A]">
          <Building2 className="w-5 h-5" />
          <h2 className="text-base font-semibold text-[#14233C] dark:text-[#F2EFE6]">
            Business Profile &amp; Branding
          </h2>
        </div>

        {/* Logo Upload */}
        <div className="flex flex-wrap items-center gap-4">
          <div className="w-16 h-16 rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-[#FAF7EE] dark:bg-[#0B1424] flex items-center justify-center overflow-hidden shrink-0">
            {logoDataUrl ? (
              <img
                src={logoDataUrl}
                alt="Business logo"
                className="w-full h-full object-contain p-1"
              />
            ) : (
              <ImagePlus className="w-6 h-6 text-[#7A8AA3]" />
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => logoInputRef.current?.click()}
              className="rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-3 py-1.5 text-xs font-medium text-[#14233C] dark:text-[#F2EFE6] hover:bg-[#FBF0C4]/50 dark:hover:bg-[#1E3B6E]"
            >
              Upload Logo
            </button>
            <button
              type="button"
              onClick={() => setLogoStudioOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#1D3B6E] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#16305B]"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#F5D77A]" />
              Create Logo
            </button>
            {logoDataUrl && (
              <button
                type="button"
                onClick={() => {
                  setLogoDataUrl(undefined);
                  onUpdateSettings({ logoDataUrl: undefined });
                }}
                className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC] hover:text-rose-600"
              >
                Remove
              </button>
            )}
            <p className="w-full text-[11px] text-[#7A8AA3] dark:text-[#8699B8]">
              Upload your own logo or create a custom logo — shown on all printed receipts &amp; PNG exports.
            </p>
            <input
              ref={logoInputRef}
              type="file"
              accept="image/*"
              onChange={handleLogoChange}
              className="hidden"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className={labelClass}>Business Name</label>
            <input
              type="text"
              value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
              className={inputClass}
              required
            />
          </div>
          <div>
            <label className={labelClass}>Business Category</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as BusinessCategory)}
              className={inputClass}
            >
              {BUSINESS_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className={labelClass}>Tagline (optional)</label>
            <input
              type="text"
              value={tagline}
              onChange={(e) => setTagline(e.target.value)}
              placeholder="e.g. Quality goods daily"
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>Currency</label>
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
              className={inputClass}
            >
              {CURRENCY_OPTIONS.map((opt) => (
                <option key={opt.code} value={opt.code}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className={labelClass}>Business Email</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="contact@yourbusiness.com"
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>Business Phone</label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+1 555 000 0000"
              className={inputClass}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className={labelClass}>Address</label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Street, city, country"
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>Website</label>
            <input
              type="text"
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
              placeholder="https://yourbusiness.com"
              className={inputClass}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className={labelClass}>Invoice Prefix</label>
            <input
              type="text"
              value={invoicePrefix}
              onChange={(e) => setInvoicePrefix(e.target.value)}
              maxLength={8}
              className={`${inputClass} font-mono uppercase`}
            />
          </div>
          <div>
            <label className={labelClass}>Default Tax (%)</label>
            <input
              type="number"
              min="0"
              max="100"
              step="0.1"
              value={defaultTaxRate}
              onChange={(e) => setDefaultTaxRate(e.target.value)}
              className={`${inputClass} font-mono tabular-nums`}
            />
          </div>
          <div>
            <label className={labelClass}>Monthly Goal ({currency})</label>
            <input
              type="number"
              min="0"
              step="100"
              value={monthlyGoal}
              onChange={(e) => setMonthlyGoal(e.target.value)}
              className={`${inputClass} font-mono tabular-nums`}
            />
          </div>
        </div>

        <div>
          <label className={labelClass}>Receipt Footer Message</label>
          <input
            type="text"
            value={receiptFooter}
            onChange={(e) => setReceiptFooter(e.target.value)}
            placeholder="Thank you for your business!"
            className={inputClass}
          />
        </div>

        {/* Locations Manager */}
        <div className="border-t border-[#E6DFC8] dark:border-[#233554] pt-5 space-y-3">
          <div className="flex items-center gap-2 text-[#1D3B6E] dark:text-[#F5D77A]">
            <MapPin className="w-4 h-4" />
            <h3 className="text-sm font-semibold text-[#14233C] dark:text-[#F2EFE6]">
              Business Locations / Branches
            </h3>
          </div>
          <div className="flex flex-wrap gap-2">
            {locations.map((loc) => {
              const isDefault = loc === defaultLocation;
              return (
                <div
                  key={loc}
                  className={`inline-flex items-center gap-2 rounded-md border px-3 py-1.5 text-xs ${
                    isDefault
                      ? 'border-[#1D3B6E] dark:border-[#F5D77A] bg-[#EBF1FA] dark:bg-[#1E3B6E] text-[#14233C] dark:text-[#F5D77A] font-medium'
                      : 'border-[#E6DFC8] dark:border-[#233554] bg-[#FAF7EE] dark:bg-[#0B1424] text-[#4B5E7B] dark:text-[#C7D4EA]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setDefaultLocation(loc)}
                    title="Set as default location"
                    className="hover:underline"
                  >
                    {loc}
                    {isDefault ? ' (default)' : ''}
                  </button>
                  {locations.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveLocation(loc)}
                      aria-label={`Remove ${loc}`}
                      className="opacity-70 hover:opacity-100 hover:text-rose-600"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
          <div className="flex gap-2 max-w-sm">
            <input
              type="text"
              value={newLocation}
              onChange={(e) => setNewLocation(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddLocation();
                }
              }}
              placeholder="Add branch or location name"
              className={inputClass}
            />
            <button
              type="button"
              onClick={handleAddLocation}
              className="inline-flex items-center gap-1 rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-3 py-2 text-xs font-medium text-[#14233C] dark:text-[#F2EFE6] hover:bg-[#FBF0C4]/50 dark:hover:bg-[#1E3B6E] whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Add
            </button>
          </div>
        </div>

        <div className="flex justify-end pt-3 border-t border-[#F0EBD8] dark:border-[#233554]">
          <button
            type="submit"
            className="rounded-md bg-[#1D3B6E] px-5 py-2 text-sm font-medium text-white hover:bg-[#16305B] transition-colors"
          >
            Save Business Profile
          </button>
        </div>
      </form>

      {/* Appearance & App Installation */}
      <div className="rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] p-6 space-y-4">
        <h2 className="text-base font-semibold text-[#14233C] dark:text-[#F2EFE6]">
          Appearance &amp; Install App
        </h2>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-[#14233C] dark:text-[#F2EFE6]">
              Theme Mode
            </p>
            <p className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC]">
              Switch between Light Butter and Dark Navy themes.
            </p>
          </div>
          <button
            type="button"
            onClick={onToggleTheme}
            className="inline-flex items-center gap-2 rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-[#FAF7EE] dark:bg-[#0B1424] px-4 py-2 text-sm font-medium text-[#14233C] dark:text-[#F2EFE6] hover:bg-[#FBF0C4]/60 dark:hover:bg-[#1E3B6E] transition-colors"
          >
            {theme === 'dark' ? (
              <>
                <Sun className="w-4 h-4 text-[#F5D77A]" />
                Switch to Light
              </>
            ) : (
              <>
                <Moon className="w-4 h-4 text-[#1D3B6E]" />
                Switch to Dark
              </>
            )}
          </button>
        </div>
        <div className="pt-3 border-t border-[#F0EBD8] dark:border-[#233554] flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-[#14233C] dark:text-[#F2EFE6]">
              Install BusinessPilot (PWA)
            </p>
            <p className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC]">
              Add to your phone or desktop home screen for quick offline-ready access.
            </p>
          </div>
          <PWAInstallButton compact />
        </div>
      </div>

      {/* Support Request */}
      <form
        onSubmit={handleSupportSubmit}
        className="rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] p-6 space-y-4"
      >
        <div className="flex items-center gap-2 text-[#1D3B6E] dark:text-[#F5D77A]">
          <LifeBuoy className="w-5 h-5" />
          <h2 className="text-base font-semibold text-[#14233C] dark:text-[#F2EFE6]">
            Contact Platform Support
          </h2>
        </div>
        <p className="text-xs text-[#4B5E7B] dark:text-[#9FB0CC]">
          Send a question or billing request directly to the Platform Admin queue.
        </p>
        <div>
          <label className={labelClass}>Subject</label>
          <input
            type="text"
            value={supportSubject}
            onChange={(e) => setSupportSubject(e.target.value)}
            placeholder="e.g. Request plan upgrade or help with barcode import"
            className={inputClass}
          />
        </div>
        <div>
          <label className={labelClass}>Message</label>
          <textarea
            rows={3}
            value={supportMessage}
            onChange={(e) => setSupportMessage(e.target.value)}
            placeholder="Describe how we can help..."
            className={`${inputClass} resize-none`}
          />
        </div>
        <div className="flex justify-end">
          <button
            type="submit"
            className="rounded-md bg-[#1D3B6E] px-4 py-2 text-sm font-medium text-white hover:bg-[#16305B] transition-colors"
          >
            Submit Support Request
          </button>
        </div>
      </form>

      {/* Data & Backups */}
      <div className="rounded-lg border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] p-6 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-[#14233C] dark:text-[#F2EFE6]">
            Data &amp; Backups
          </h2>
          <p className="mt-1 text-sm text-[#4B5E7B] dark:text-[#9FB0CC]">
            Your goods, sales, customers, and business records save automatically to your Supabase database when signed in online (and are cached in your browser for offline use). The JSON backup is only an extra copy you can download to your device for safekeeping or restoring later.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="button"
            onClick={handleExportBackup}
            className="inline-flex items-center gap-2 rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-4 py-2 text-sm font-medium text-[#14233C] dark:text-[#F2EFE6] hover:bg-[#FBF0C4]/60 dark:hover:bg-[#1E3B6E] transition-colors"
          >
            <Download className="w-4 h-4" />
            Download JSON Backup
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] px-4 py-2 text-sm font-medium text-[#14233C] dark:text-[#F2EFE6] hover:bg-[#FBF0C4]/60 dark:hover:bg-[#1E3B6E] transition-colors"
          >
            <Upload className="w-4 h-4" />
            Import Backup
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleFileChange}
            className="hidden"
          />
        </div>

        <div className="border-t border-[#E6DFC8] dark:border-[#233554] pt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onClearAllData}
            className="inline-flex items-center gap-2 rounded-md border border-rose-200 dark:border-rose-900 bg-white dark:bg-[#0B1424] px-4 py-2 text-sm font-medium text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
          >
            <Trash2 className="w-4 h-4" />
            Clear All Business Records
          </button>
        </div>
      </div>

      <LogoStudioModal
        open={logoStudioOpen}
        businessName={businessName || settings.businessName}
        currentLogoDataUrl={logoDataUrl}
        onClose={() => setLogoStudioOpen(false)}
        onApplyLogo={(dataUrl) => {
          setLogoDataUrl(dataUrl);
          onUpdateSettings({ logoDataUrl: dataUrl });
        }}
        onNotify={onNotify}
      />
    </div>
  );
}
