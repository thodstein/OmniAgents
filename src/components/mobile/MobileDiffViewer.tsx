import React, { useMemo, useState } from 'react';
import { Check, Copy, FileDiff, X } from 'lucide-react';
import { parseUnifiedDiffLines } from '../../engine/mobile_control_helpers';

interface MobileDiffViewerProps {
  title?: string;
  filePath: string;
  unifiedDiff: string;
  addedLines?: number;
  removedLines?: number;
  status?: 'pending' | 'applied' | 'rejected';
  defaultExpanded?: boolean;
  onApply?: () => void;
  onReject?: () => void;
}

export const MobileDiffViewer: React.FC<MobileDiffViewerProps> = ({
  title,
  filePath,
  unifiedDiff,
  addedLines,
  removedLines,
  status = 'pending',
  defaultExpanded = false,
  onApply,
  onReject,
}) => {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [copied, setCopied] = useState(false);

  const parsed = useMemo(() => parseUnifiedDiffLines(unifiedDiff), [unifiedDiff]);
  const addCount = addedLines ?? parsed.addedCount;
  const delCount = removedLines ?? parsed.removedCount;

  const handleCopy = () => {
    navigator.clipboard?.writeText(unifiedDiff).catch(() => undefined);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1400);
  };

  return (
    <div className="rounded-lg bg-slate-950 border border-slate-800 overflow-hidden">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="w-full px-2.5 py-2 flex items-center justify-between gap-2 text-left hover:bg-slate-900/70 transition-colors"
      >
        <div className="min-w-0 flex items-center gap-1.5">
          <FileDiff className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
          <div className="min-w-0">
            <div className="font-mono text-[11px] text-slate-100 truncate">{filePath}</div>
            {title && <div className="text-[10px] text-slate-400 truncate">{title}</div>}
          </div>
        </div>
        <div className="shrink-0 flex items-center gap-1.5 font-mono text-[10px] tabular-nums">
          <span className="text-emerald-400">+{addCount}</span>
          <span className="text-rose-400">-{delCount}</span>
          <span className="text-slate-500">{expanded ? '▾' : '▸'}</span>
        </div>
      </button>

      {expanded && (
        <div className="border-t border-slate-800">
          <div className="px-2.5 py-1 bg-slate-900/90 flex items-center justify-between gap-2 text-[10px] font-mono text-slate-400">
            <span>
              {parsed.hunksCount > 0 ? `${parsed.hunksCount} hunk(s)` : 'diff'} · {parsed.lines.length} строк
            </span>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1 text-slate-300 hover:text-white"
            >
              {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
              {copied ? 'Скопировано' : 'Копировать'}
            </button>
          </div>
          <div className="max-h-72 overflow-auto font-mono text-[10.5px] leading-relaxed bg-[#05070B]">
            {parsed.lines.length === 0 ? (
              <div className="px-3 py-3 text-slate-500">Нет изменений в diff.</div>
            ) : (
              parsed.lines.map((line, idx) => {
                const bg =
                  line.kind === 'add'
                    ? 'bg-emerald-950/55 text-emerald-200'
                    : line.kind === 'del'
                      ? 'bg-rose-950/55 text-rose-200'
                      : line.kind === 'hunk'
                        ? 'bg-cyan-950/45 text-cyan-300'
                        : line.kind === 'meta'
                          ? 'bg-slate-900/60 text-slate-400'
                          : 'text-slate-300';
                return (
                  <div key={idx} className={`flex whitespace-pre ${bg}`}>
                    <span className="w-8 shrink-0 px-1 text-right select-none text-slate-600 tabular-nums border-r border-slate-800/50">
                      {line.oldLine ?? ''}
                    </span>
                    <span className="w-8 shrink-0 px-1 text-right select-none text-slate-600 tabular-nums border-r border-slate-800/50">
                      {line.newLine ?? ''}
                    </span>
                    <span className="px-2 py-px">{line.text}</span>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {status === 'pending' && (onApply || onReject) && (
        <div className="grid grid-cols-2 gap-1.5 p-2 border-t border-slate-800 bg-slate-900/60">
          {onApply && (
            <button
              type="button"
              onClick={onApply}
              className="py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium flex items-center justify-center gap-1"
            >
              <Check className="w-3.5 h-3.5" />
              Применить
            </button>
          )}
          {onReject && (
            <button
              type="button"
              onClick={onReject}
              className="py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium flex items-center justify-center gap-1"
            >
              <X className="w-3.5 h-3.5" />
              Отклонить
            </button>
          )}
        </div>
      )}
    </div>
  );
};
