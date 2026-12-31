import React, { useState } from 'react';
import { Check, Download, Share } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton({ compact = false }: { compact?: boolean }) {
  const { canInstall, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md bg-emerald-950/60 border border-emerald-800 text-emerald-300">
        <Check className="w-3.5 h-3.5" />
        PWA установлен
      </span>
    );
  }

  const handleClick = async () => {
    if (canInstall) {
      await install();
    } else {
      setShowGuide((v) => !v);
    }
  };

  return (
    <div className="relative inline-block">
      <button
        type="button"
        onClick={handleClick}
        className={`inline-flex items-center gap-1.5 font-medium rounded-md transition-colors ${
          compact
            ? 'px-2.5 py-1.5 text-xs bg-blue-600 text-white hover:bg-blue-700'
            : 'px-3.5 py-2 text-xs bg-blue-600 text-white hover:bg-blue-700'
        }`}
      >
        {isIOS ? <Share className="w-3.5 h-3.5" /> : <Download className="w-3.5 h-3.5" />}
        <span>{canInstall ? 'Установить PWA' : 'На экран смартфона (PWA)'}</span>
      </button>

      {showGuide && (
        <div className="mt-2 p-3 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-200 max-w-xs space-y-1.5 shadow-lg">
          <div className="font-semibold text-white">Установка как нативного приложения</div>
          {isIOS ? (
            <p className="text-slate-300">
              Safari: нажмите «Поделиться» → «На экран „Домой“». Приложение откроется на весь экран без панели браузера.
            </p>
          ) : (
            <p className="text-slate-300">
              Android Chrome / Edge: откройте меню браузера (⋮) → «Установить приложение» или «Добавить на главный экран».
            </p>
          )}
        </div>
      )}
    </div>
  );
}
