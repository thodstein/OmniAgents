import React from 'react';
import { ChevronDown, HelpCircle } from 'lucide-react';

interface Props {
  title?: string;
  what: string;
  why: string;
  how?: string;
  compact?: boolean;
}

export const ExplainDisclosure: React.FC<Props> = ({
  title = 'Что это и зачем?',
  what,
  why,
  how,
  compact = false,
}) => {
  return (
    <details className="group rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-[#0B0F17]/70 text-xs">
      <summary
        className={`cursor-pointer select-none flex items-center justify-between gap-2 font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 list-none ${
          compact ? 'px-2.5 py-1.5' : 'px-3 py-2'
        }`}
      >
        <span className="inline-flex items-center gap-1.5">
          <HelpCircle className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
          <span>{title}</span>
        </span>
        <ChevronDown className="w-3.5 h-3.5 text-slate-400 transition-transform duration-150 group-open:rotate-180 shrink-0" />
      </summary>
      <div className="px-3 pb-2.5 pt-1 border-t border-slate-200/80 dark:border-slate-800/80 space-y-1.5 text-slate-600 dark:text-slate-400 leading-relaxed">
        <div>
          <span className="font-semibold text-slate-800 dark:text-slate-200">Что делает: </span>
          {what}
        </div>
        <div>
          <span className="font-semibold text-slate-800 dark:text-slate-200">Зачем нужно: </span>
          {why}
        </div>
        {how && (
          <div>
            <span className="font-semibold text-slate-800 dark:text-slate-200">Как работает в коде/файлах: </span>
            {how}
          </div>
        )}
      </div>
    </details>
  );
};
