import React, { useCallback, useEffect, useState } from 'react';
import {
  ChevronUp,
  Download,
  FileCode2,
  Folder,
  HardDrive,
  RefreshCw,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import { apiGet } from '../api/client';
import type { WorkspaceBrowseResult, WorkspaceFileReadResult } from '../engine/workspace_inspector';

interface Props {
  open: boolean;
  initialDir?: string;
  onClose: () => void;
}

const QUICK_SCOPES = ['.omni', 'skills', 'patches', 'src/engine', 'crates', 'canonical', 'distill'];

export const WorkspaceInspectorModal: React.FC<Props> = ({ open, initialDir = '.omni', onClose }) => {
  const [currentDir, setCurrentDir] = useState(initialDir);
  const [browse, setBrowse] = useState<WorkspaceBrowseResult | null>(null);
  const [fileData, setFileData] = useState<WorkspaceFileReadResult | null>(null);
  const [filterText, setFilterText] = useState('');
  const [loadingDir, setLoadingDir] = useState(false);
  const [loadingFile, setLoadingFile] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadDir = useCallback(async (dir: string) => {
    setLoadingDir(true);
    setError(null);
    try {
      const res = await apiGet<WorkspaceBrowseResult>(`/api/workspace/browse?dir=${encodeURIComponent(dir)}`);
      setBrowse(res);
      setCurrentDir(res.currentRel);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoadingDir(false);
    }
  }, []);

  const loadFile = useCallback(async (relPath: string) => {
    setLoadingFile(true);
    setError(null);
    try {
      const res = await apiGet<WorkspaceFileReadResult>(`/api/workspace/read?path=${encodeURIComponent(relPath)}`);
      setFileData(res);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoadingFile(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    void loadDir(initialDir);
  }, [open, initialDir, loadDir]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const visibleEntries = (browse?.entries ?? []).filter((entry) => {
    if (!filterText.trim()) return true;
    const q = filterText.toLowerCase();
    return entry.name.toLowerCase().includes(q) || entry.relPath.toLowerCase().includes(q);
  });

  const formatSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes} Б`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} КБ`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} МБ`;
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Инспектор диска и артефактов .omni"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-5xl max-h-[86vh] flex flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E131F] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <HardDrive className="w-4 h-4 text-blue-500 shrink-0" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Инспектор диска и артефактов (PrivacyGate + BLAKE3)
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Живые файлы рабочего пространства: директивы кодеров, прогоны DAG, 52 SKILL.md, патчи и исходники
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadDir(currentDir)}
              aria-label="Обновить каталог"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingDir ? 'animate-spin' : ''}`} />
              Обновить
            </button>
            <button
              type="button"
              aria-label="Закрыть инспектор диска"
              onClick={onClose}
              className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scope quick-bar */}
        <div className="px-5 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F17] flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {QUICK_SCOPES.map((sc) => (
              <button
                key={sc}
                type="button"
                onClick={() => void loadDir(sc)}
                className={`px-2.5 py-1 text-xs font-mono rounded-md border transition-colors ${
                  currentDir === sc || currentDir.startsWith(`${sc}/`)
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-blue-500'
                }`}
              >
                {sc}
              </button>
            ))}
          </div>
          <div className="relative w-full sm:w-56">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              aria-label="Фильтр файлов в каталоге"
              type="text"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder="Фильтр файлов..."
              className="w-full pl-8 pr-2.5 py-1 text-xs rounded-md bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
            />
          </div>
        </div>

        {error && (
          <div role="alert" className="mx-5 mt-3 px-3 py-2 rounded-md bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        {/* Split Explorer Body */}
        <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-12 divide-y md:divide-y-0 md:divide-x divide-slate-200 dark:divide-slate-800 overflow-hidden">
          {/* Left: Directory tree */}
          <div className="md:col-span-5 flex flex-col min-h-0 overflow-hidden">
            <div className="px-4 py-2 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
              <span className="font-mono text-slate-700 dark:text-slate-300 truncate">/{currentDir}</span>
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-[11px] text-slate-500">
                  {browse ? `${browse.totalDirs} пап. · ${browse.totalFiles} файл.` : '…'}
                </span>
                {browse?.parentRel && (
                  <button
                    type="button"
                    onClick={() => void loadDir(browse.parentRel!)}
                    className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <ChevronUp className="w-3 h-3" />
                    Вверх
                  </button>
                )}
              </div>
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/70">
              {visibleEntries.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">Каталог пуст или ничего не найдено.</div>
              ) : (
                visibleEntries.map((entry) => {
                  const selected = fileData?.relPath === entry.relPath;
                  return (
                    <button
                      key={entry.relPath}
                      type="button"
                      onClick={() => {
                        if (entry.kind === 'dir') {
                          void loadDir(entry.relPath);
                        } else {
                          void loadFile(entry.relPath);
                        }
                      }}
                      className={`w-full px-4 py-2 text-left flex items-center justify-between gap-2 text-xs transition-colors ${
                        selected
                          ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/50 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        {entry.kind === 'dir' ? (
                          <Folder className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                        ) : (
                          <FileCode2 className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                        )}
                        <span className="font-mono truncate">{entry.name}</span>
                      </span>
                      <span className="font-mono text-[11px] text-slate-400 shrink-0">
                        {entry.kind === 'dir' ? 'папка' : formatSize(entry.bytes)}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Right: File content & BLAKE3 verification */}
          <div className="md:col-span-7 flex flex-col min-h-0 overflow-hidden bg-slate-50/70 dark:bg-[#0B0F17]">
            {loadingFile ? (
              <div className="p-8 text-xs text-slate-500">Чтение файла и расчёт BLAKE3…</div>
            ) : !fileData ? (
              <div className="p-8 text-xs text-slate-500 space-y-2">
                <p className="font-medium text-slate-700 dark:text-slate-300">Выберите любой файл слева для живого просмотра.</p>
                <p>Секреты автоматически маскируются санитайзером PrivacyGate, а контрольная сумма BLAKE3 вычисляется на лету с диска.</p>
              </div>
            ) : (
              <>
                <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {fileData.relPath}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 font-mono">
                      <span>{formatSize(fileData.bytes)}</span>
                      <span>·</span>
                      <span>{fileData.lines} строк</span>
                      <span>·</span>
                      <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                        <ShieldCheck className="w-3 h-3" />
                        BLAKE3: {fileData.blake3.slice(0, 16)}…
                      </span>
                    </div>
                  </div>
                  <a
                    href={`/api/workspace/download?path=${encodeURIComponent(fileData.relPath)}`}
                    download={fileData.name}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md bg-blue-600 text-white hover:bg-blue-700 shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Скачать
                  </a>
                </div>
                <pre className="flex-1 overflow-auto p-4 text-[11px] leading-relaxed font-mono text-slate-800 dark:text-slate-200 whitespace-pre-wrap break-words">
                  {fileData.content}
                </pre>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
