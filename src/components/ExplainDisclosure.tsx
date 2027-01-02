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
  title = 'Справка по модулю',
  what,
  why,
  how,
}) => {
  return (
    <details className="group text-[11px] text-slate-500 dark:text-slate-400">
      <summary className="cursor-pointer select-none inline-flex items-center gap-1.5 py-0.5 font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 list-none transition-colors">
        <HelpCircle className="w-3 h-3 text-slate-400 group-open:text-blue-500 shrink-0" />
        <span>{title}</span>
        <ChevronDown className="w-3 h-3 text-slate-400 transition-transform duration-150 group-open:rotate-180 shrink-0" />
      </summary>
      <div className="mt-1.5 pl-3 border-l border-slate-200 dark:border-slate-800 space-y-1 text-slate-600 dark:text-slate-400 leading-relaxed">
        <div>
          <span className="font-medium text-slate-800 dark:text-slate-200">Механика: </span>
          {what}
        </div>
        <div>
          <span className="font-medium text-slate-800 dark:text-slate-200">Назначение: </span>
          {why}
        </div>
        {how && (
          <div>
            <span className="font-medium text-slate-800 dark:text-slate-200">Реализация: </span>
            {how}
          </div>
        )}
      </div>
    </details>
  );
};
