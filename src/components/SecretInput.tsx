import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

interface SecretInputProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  autoComplete?: string;
  autoFocus?: boolean;
  required?: boolean;
  disabled?: boolean;
  inputMode?: 'text' | 'numeric';
  className?: string;
  showLabel?: string;
  hideLabel?: string;
}

export function SecretInput({
  id,
  value,
  onChange,
  placeholder,
  autoComplete = 'off',
  autoFocus = false,
  required = false,
  disabled = false,
  inputMode = 'text',
  className = '',
  showLabel = 'Show secret',
  hideLabel = 'Hide secret',
}: SecretInputProps) {
  const [visible, setVisible] = useState(false);

  return (
    <div className="relative">
      <input
        id={id}
        type={visible ? 'text' : 'password'}
        inputMode={inputMode}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        autoComplete={autoComplete}
        autoFocus={autoFocus}
        required={required}
        disabled={disabled}
        className={`w-full rounded-md border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#0B1424] pl-3 pr-10 py-2.5 text-base sm:text-sm text-[#14233C] dark:text-[#F2EFE6] placeholder:text-[#7A8AA3] focus:border-[#1D3B6E] dark:focus:border-[#F5D77A] focus:outline-none disabled:opacity-60 ${className}`}
      />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? hideLabel : showLabel}
        title={visible ? hideLabel : showLabel}
        className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1.5 text-[#4B5E7B] dark:text-[#9FB0CC] hover:text-[#14233C] dark:hover:text-[#F2EFE6] hover:bg-[#FAF7EE] dark:hover:bg-[#1E3B6E] transition-colors"
      >
        {visible ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
      </button>
    </div>
  );
}
