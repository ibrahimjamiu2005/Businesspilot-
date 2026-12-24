import { useState } from 'react';
import { Download, MonitorSmartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export function PWAInstallButton({ compact = false }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  // Hide only once launched as an installed standalone PWA
  if (isInstalled) return null;

  const handleClick = () => {
    if (isInstallable) {
      void install();
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={`inline-flex items-center justify-center gap-1.5 rounded-md border border-[#F5D77A]/60 bg-[#F5D77A] font-semibold text-[#14294D] hover:bg-[#f0cb5c] transition-colors whitespace-nowrap ${
          compact ? 'px-2.5 py-2 text-xs' : 'w-full px-3 py-2 text-xs'
        }`}
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span>{isIOS ? 'Install on iOS' : 'Install App'}</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-[#14294D]/65 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-xl border border-[#E6DFC8] dark:border-[#233554] bg-white dark:bg-[#121F35] p-5 shadow-2xl text-[#14233C] dark:text-[#F2EFE6]">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <img
                  src="/businesspilot-logo.png"
                  alt="BusinessPilot"
                  className="w-9 h-9 rounded-lg object-cover shrink-0"
                />
                <div>
                  <h3 className="text-sm font-bold leading-tight">Install BusinessPilot</h3>
                  <p className="text-[11px] text-[#4B5E7B] dark:text-[#9FB0CC]">
                    Desktop &amp; Mobile App
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close"
                className="rounded p-1 hover:bg-[#FAF7EE] dark:hover:bg-[#1a2b49]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="mt-4 space-y-2 text-xs text-[#4B5E7B] dark:text-[#C7D4EA] list-decimal list-inside leading-relaxed">
                <li>Tap the <strong>Share</strong> button in Safari&apos;s toolbar.</li>
                <li>Scroll down and tap <strong>Add to Home Screen</strong>.</li>
                <li>Tap <strong>Add</strong> to open BusinessPilot full-screen.</li>
              </ol>
            ) : (
              <div className="mt-4 space-y-3 text-xs text-[#4B5E7B] dark:text-[#C7D4EA] leading-relaxed">
                <div className="flex items-start gap-2">
                  <MonitorSmartphone className="w-4 h-4 text-[#1D3B6E] dark:text-[#F5D77A] shrink-0 mt-0.5" />
                  <p>
                    <strong>Desktop (Chrome / Edge):</strong> Open the app link in its own browser tab, then click the <strong>Install</strong> icon inside the address bar (or Menu &rarr; <strong>Install BusinessPilot</strong>).
                  </p>
                </div>
                <p>
                  <strong>Android (Chrome):</strong> Tap Menu (&#8942;) &rarr; <strong>Install app</strong> / <strong>Add to Home screen</strong>.
                </p>
                <p className="text-[11px] text-[#7A8AA3] dark:text-[#8699B8]">
                  Once installed, BusinessPilot launches in its own desktop/mobile window and works offline.
                </p>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-4 w-full rounded-md bg-[#1D3B6E] py-2 text-xs font-semibold text-white hover:bg-[#16305B]"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
}
