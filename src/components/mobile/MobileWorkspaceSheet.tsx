import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  AtSign,
  Check,
  ChevronDown,
  ChevronRight,
  FileCode2,
  FilePlus2,
  Folder,
  GitBranch,
  GitCommit,
  Plus,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { apiGet, apiPost, apiPut } from '../../api/client';
import { MobileDiffViewer } from './MobileDiffViewer';

interface TreeNode {
  name: string;
  path: string;
  type: 'dir' | 'file';
  bytes?: number;
  children?: TreeNode[];
}

interface GitStatusPayload {
  available: boolean;
  branch: string;
  clean: boolean;
  stagedCount?: number;
  changedFiles: Array<{ status: string; path: string; staged?: boolean; unstaged?: boolean }>;
  recentCommits: Array<{ hash: string; message: string; when: string }>;
  error?: string;
}

interface SearchHit {
  file: string;
  line: number;
  text: string;
}

interface MobileWorkspaceSheetProps {
  activeSessionId?: string;
  attachedPaths: string[];
  accentBg: string;
  accentText: string;
  initialTarget?: { path: string; line?: number } | null;
  onTargetConsumed?: () => void;
  onAttachFile: (relPath: string) => Promise<void>;
  onAskAboutFile?: (relPath: string) => void;
  onReviewFile?: (relPath: string) => void;
}

type SubView = 'git' | 'files' | 'search';

export const MobileWorkspaceSheet: React.FC<MobileWorkspaceSheetProps> = ({
  activeSessionId,
  attachedPaths,
  accentBg,
  accentText,
  initialTarget,
  onTargetConsumed,
  onAttachFile,
  onAskAboutFile,
  onReviewFile,
}) => {
  const [subView, setSubView] = useState<SubView>('git');
  const [git, setGit] = useState<GitStatusPayload | null>(null);
  const [gitLoading, setGitLoading] = useState(false);
  const [gitBusy, setGitBusy] = useState(false);
  const [commitMsg, setCommitMsg] = useState('');
  const [selectedDiffPath, setSelectedDiffPath] = useState<string | null>(null);
  const [diffText, setDiffText] = useState('');
  const [diffLoading, setDiffLoading] = useState(false);

  const [tree, setTree] = useState<TreeNode[]>([]);
  const [expandedDirs, setExpandedDirs] = useState<Record<string, boolean>>({ src: true, server: true });
  const [treeLoading, setTreeLoading] = useState(false);

  const [viewerPath, setViewerPath] = useState<string | null>(null);
  const [viewerHighlightLine, setViewerHighlightLine] = useState<number | null>(null);
  const [viewerContent, setViewerContent] = useState('');
  const [viewerMeta, setViewerMeta] = useState<{ lines: number; bytes: number; blake3: string } | null>(null);
  const [viewerLoading, setViewerLoading] = useState(false);
  const highlightLineRef = React.useRef<HTMLDivElement | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchHits, setSearchHits] = useState<SearchHit[]>([]);
  const [searchBusy, setSearchBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // Branches
  const [showBranches, setShowBranches] = useState(false);
  const [branchesList, setBranchesList] = useState<string[]>([]);
  const [newBranchInput, setNewBranchInput] = useState('');
  const [branchBusy, setBranchBusy] = useState(false);

  // Typecheck
  const [typecheckBusy, setTypecheckBusy] = useState(false);

  // New File Creation
  const [showCreateFile, setShowCreateFile] = useState(false);
  const [newFilePath, setNewFilePath] = useState('src/utils/new_helper.ts');
  const [newFileContent, setNewFileContent] = useState('');
  const [createFileBusy, setCreateFileBusy] = useState(false);
  const [subReviewBusy, setSubReviewBusy] = useState(false);

  const loadBranches = useCallback(async () => {
    try {
      const res = await apiGet<{ ok: boolean; current: string; branches: string[] }>('/api/ide/git/branches');
      setBranchesList(res.branches || []);
    } catch {
      // ignore
    }
  }, []);

  const handleCheckoutBranch = async (branchName: string, createNew = false) => {
    if (branchBusy) return;
    setBranchBusy(true);
    try {
      const res = await apiPost<{ ok: boolean; branch: string; status: GitStatusPayload }>('/api/ide/git/checkout', {
        branch: branchName,
        createNew,
      });
      if (res.status) setGit(res.status);
      setShowBranches(false);
      setNewBranchInput('');
      setNotice(createNew ? `Создана и выбрана ветка ${res.branch}` : `Переключено на ${res.branch}`);
      void loadBranches();
    } catch (err) {
      setNotice(`Ошибка ветки: ${(err as Error).message}`);
    } finally {
      setBranchBusy(false);
    }
  };

  const handleInspectCommitDiff = async (hash: string) => {
    setSelectedDiffPath(`Коммит ${hash.slice(0, 7)}`);
    setDiffLoading(true);
    setDiffText('');
    try {
      const res = await apiGet<{ ok: boolean; hash: string; message: string; diff: string }>(
        `/api/ide/git/commit-diff?hash=${encodeURIComponent(hash)}`,
      );
      setSelectedDiffPath(`Коммит ${res.hash}: ${res.message}`);
      setDiffText(res.diff || '');
    } catch (err) {
      setDiffText(`Ошибка diff коммита: ${(err as Error).message}`);
    } finally {
      setDiffLoading(false);
    }
  };

  const handleRunTypecheck = async () => {
    if (typecheckBusy) return;
    setTypecheckBusy(true);
    try {
      const res = await apiGet<{ ok: boolean; summary: string; errorsCount: number }>('/api/ide/typecheck');
      setNotice(res.summary);
    } catch (err) {
      setNotice(`Ошибка typecheck: ${(err as Error).message}`);
    } finally {
      setTypecheckBusy(false);
    }
  };

  const handleCreateFileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPath = newFilePath.trim();
    if (!cleanPath || createFileBusy) return;
    setCreateFileBusy(true);
    try {
      await apiPut('/api/ide/file', {
        path: cleanPath,
        content: newFileContent,
      });
      setShowCreateFile(false);
      setNewFileContent('');
      setNotice(`Файл ${cleanPath} создан на диске.`);
      void loadTree();
      void openFile(cleanPath);
    } catch (err) {
      setNotice(`Ошибка создания файла: ${(err as Error).message}`);
    } finally {
      setCreateFileBusy(false);
    }
  };

  const loadGit = useCallback(async () => {
    setGitLoading(true);
    try {
      const res = await apiGet<GitStatusPayload & { ok: boolean }>('/api/ide/git/status');
      setGit(res);
    } catch {
      setGit({ available: false, branch: 'unknown', clean: true, changedFiles: [], recentCommits: [], error: 'Не удалось прочитать git status' });
    } finally {
      setGitLoading(false);
    }
  }, []);

  const loadTree = useCallback(async () => {
    setTreeLoading(true);
    try {
      const res = await apiGet<{ ok: boolean; tree: TreeNode[] }>('/api/ide/tree');
      setTree(res.tree || []);
    } catch {
      setTree([]);
    } finally {
      setTreeLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadGit();
    void loadTree();
  }, [loadGit, loadTree]);

  const openFile = useCallback(async (relPath: string, line?: number) => {
    setViewerPath(relPath);
    setViewerHighlightLine(line ?? null);
    setViewerLoading(true);
    setViewerContent('');
    setViewerMeta(null);
    try {
      const res = await apiGet<{
        ok: boolean;
        file?: {
          content: string;
          lines: number;
          bytes: number;
          blake3: string;
        };
        content?: string;
        lines?: number;
        bytes?: number;
        blake3?: string;
      }>(`/api/ide/file?path=${encodeURIComponent(relPath)}`);
      const doc = res.file ?? res;
      const content = doc.content ?? '';
      setViewerContent(content);
      setViewerMeta({
        lines: doc.lines ?? content.split('\n').length,
        bytes: doc.bytes ?? content.length,
        blake3: doc.blake3 ?? '',
      });
    } catch (err) {
      setNotice(`Ошибка чтения: ${(err as Error).message}`);
      setViewerPath(null);
    } finally {
      setViewerLoading(false);
    }
  }, []);

  useEffect(() => {
    if (initialTarget?.path) {
      void openFile(initialTarget.path, initialTarget.line);
      onTargetConsumed?.();
    }
  }, [initialTarget, onTargetConsumed, openFile]);

  useEffect(() => {
    if (!viewerLoading && viewerHighlightLine && highlightLineRef.current) {
      highlightLineRef.current.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  }, [viewerLoading, viewerHighlightLine, viewerContent]);

  const openGitDiff = async (relPath?: string, staged = false) => {
    setSelectedDiffPath(relPath ? (staged ? `${relPath} (staged)` : relPath) : staged ? '(staged)' : '(весь репозиторий)');
    setDiffLoading(true);
    setDiffText('');
    try {
      const qs = new URLSearchParams();
      if (relPath) qs.set('path', relPath);
      if (staged) qs.set('staged', '1');
      const suffix = qs.toString() ? `?${qs.toString()}` : '';
      const res = await apiGet<{ ok: boolean; diff: string }>(`/api/ide/git/diff${suffix}`);
      setDiffText(res.diff || '');
    } catch (err) {
      setDiffText(`Ошибка diff: ${(err as Error).message}`);
    } finally {
      setDiffLoading(false);
    }
  };

  const handleStageToggle = async (action: 'stage' | 'unstage', paths?: string[]) => {
    setGitBusy(true);
    try {
      const res = await apiPost<{ ok: boolean; status: GitStatusPayload }>(
        `/api/ide/git/${action}`,
        paths ? { paths } : {},
      );
      if (res.status) setGit(res.status);
      setNotice(action === 'stage' ? 'Добавлено в индекс (staged).' : 'Убрано из индекса.');
    } catch (err) {
      setNotice(`Ошибка Git: ${(err as Error).message}`);
    } finally {
      setGitBusy(false);
    }
  };

  const handleCommit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commitMsg.trim() || gitBusy) return;
    setGitBusy(true);
    try {
      const res = await apiPost<{ ok: boolean; hash: string; status: GitStatusPayload }>('/api/ide/git/commit', {
        message: commitMsg.trim(),
      });
      setCommitMsg('');
      if (res.status) setGit(res.status);
      setNotice(`Коммит создан: ${res.hash || 'OK'}`);
    } catch (err) {
      setNotice(`Ошибка commit: ${(err as Error).message}`);
    } finally {
      setGitBusy(false);
    }
  };

  const runSearch = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const q = searchQuery.trim();
    if (!q) return;
    setSearchBusy(true);
    try {
      const res = await apiPost<{ ok: boolean; matches: SearchHit[] }>('/api/ide/search', { query: q });
      setSearchHits((res.matches || []).slice(0, 40));
    } catch (err) {
      setNotice(`Ошибка поиска: ${(err as Error).message}`);
    } finally {
      setSearchBusy(false);
    }
  };

  const handleAttach = async (relPath: string) => {
    try {
      await onAttachFile(relPath);
      setNotice(`@${relPath} прикреплён к активной сессии.`);
    } catch (err) {
      setNotice(`Не удалось прикрепить: ${(err as Error).message}`);
    }
  };

  const renderNodes = (nodes: TreeNode[], depth = 0): React.ReactNode =>
    nodes.map((node) => {
      if (node.type === 'dir') {
        const isOpen = Boolean(expandedDirs[node.path]);
        return (
          <div key={node.path}>
            <button
              type="button"
              onClick={() => setExpandedDirs((prev) => ({ ...prev, [node.path]: !prev[node.path] }))}
              style={{ paddingLeft: `${8 + depth * 12}px` }}
              className="w-full py-2 pr-2 flex items-center gap-1.5 text-left text-xs text-slate-200 hover:bg-slate-900 border-b border-slate-900"
            >
              <ChevronRight className={`w-3.5 h-3.5 text-slate-500 shrink-0 transition-transform ${isOpen ? 'rotate-90' : ''}`} />
              <Folder className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span className="truncate font-mono">{node.name}</span>
            </button>
            {isOpen && node.children && renderNodes(node.children, depth + 1)}
          </div>
        );
      }

      const attached = attachedPaths.includes(node.path);
      return (
        <div
          key={node.path}
          style={{ paddingLeft: `${12 + depth * 12}px` }}
          className="pr-2 py-1.5 flex items-center justify-between gap-2 border-b border-slate-900/90 hover:bg-slate-900/60"
        >
          <button
            type="button"
            onClick={() => void openFile(node.path)}
            className="min-w-0 flex-1 flex items-center gap-1.5 text-left"
          >
            <FileCode2 className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
            <span className="truncate text-xs font-mono text-slate-200">{node.name}</span>
          </button>
          <div className="shrink-0 flex items-center gap-1.5">
            {typeof node.bytes === 'number' && (
              <span className="text-[10px] font-mono text-slate-500 tabular-nums">
                {node.bytes >= 1024 ? `${(node.bytes / 1024).toFixed(1)}K` : `${node.bytes}B`}
              </span>
            )}
            {activeSessionId && (
              <button
                type="button"
                onClick={() => void handleAttach(node.path)}
                aria-label={`Прикрепить ${node.path}`}
                className={`p-1 rounded border text-[10px] ${
                  attached
                    ? 'border-emerald-700 bg-emerald-950/60 text-emerald-300'
                    : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-blue-500'
                }`}
              >
                {attached ? <Check className="w-3 h-3" /> : <AtSign className="w-3 h-3" />}
              </button>
            )}
          </div>
        </div>
      );
    });

  if (viewerPath) {
    const lines = viewerContent.split('\n');
    const attached = attachedPaths.includes(viewerPath);
    return (
      <div className="flex-1 min-h-0 flex flex-col">
        <div className="shrink-0 px-3 py-2 border-b border-slate-800 bg-[#0E131F] flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setViewerPath(null)}
            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-700 bg-slate-900 text-xs text-slate-200 shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Назад
          </button>
          <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-white text-center">{viewerPath}</span>
          {activeSessionId && (
            <button
              type="button"
              onClick={() => void handleAttach(viewerPath)}
              className={`shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium text-white ${
                attached ? 'bg-emerald-600' : accentBg
              }`}
            >
              {attached ? <Check className="w-3 h-3" /> : <AtSign className="w-3 h-3" />}
              {attached ? 'В чате' : 'файл'}
            </button>
          )}
        </div>
        {viewerMeta && (
          <div className="shrink-0 px-3 py-1 bg-slate-950 border-b border-slate-800 flex items-center justify-between gap-2 text-[10px] font-mono text-slate-400">
            <span className="truncate">
              {viewerMeta.lines} стр. · {(viewerMeta.bytes / 1024).toFixed(1)} КБ
              {viewerMeta.blake3 ? ` · ${viewerMeta.blake3.slice(0, 8)}` : ''}
            </span>
            <div className="shrink-0 flex items-center gap-2">
              {activeSessionId && (
                <button
                  type="button"
                  disabled={subReviewBusy}
                  onClick={async () => {
                    if (subReviewBusy) return;
                    setSubReviewBusy(true);
                    try {
                      await apiPost(`/api/remote/sessions/${encodeURIComponent(activeSessionId)}/subagent`, {
                        role: 'review',
                        task: `/diff ${viewerPath}`,
                        autoRun: true,
                      });
                      setNotice(`Субагент-ревью запущен для ${viewerPath}`);
                    } catch (err) {
                      setNotice(`Ошибка субагента: ${(err as Error).message}`);
                    } finally {
                      setSubReviewBusy(false);
                    }
                  }}
                  className="font-medium text-cyan-300 hover:underline whitespace-nowrap disabled:opacity-40"
                >
                  {subReviewBusy ? 'Запуск…' : 'Субагент'}
                </button>
              )}
              {onReviewFile && (
                <button
                  type="button"
                  onClick={() => onReviewFile(viewerPath)}
                  className="font-medium text-amber-300 hover:underline whitespace-nowrap"
                >
                  AI-ревью
                </button>
              )}
              {onAskAboutFile && (
                <button
                  type="button"
                  onClick={() => onAskAboutFile(viewerPath)}
                  className={`font-medium ${accentText} hover:underline whitespace-nowrap`}
                >
                  Спросить →
                </button>
              )}
            </div>
          </div>
        )}
        {notice && (
          <div className="shrink-0 px-3 py-1 bg-emerald-950/60 border-b border-emerald-800/70 text-[10px] font-mono text-emerald-200 flex items-center justify-between gap-2">
            <span className="truncate">{notice}</span>
            <button type="button" onClick={() => setNotice(null)} className="text-slate-400">×</button>
          </div>
        )}
        <div className="flex-1 min-h-0 overflow-auto bg-[#05070B] font-mono text-[11px] leading-relaxed">
          {viewerLoading ? (
            <div className="p-4 text-slate-400 text-xs">Чтение файла с диска…</div>
          ) : (
            lines.slice(0, Math.max(500, (viewerHighlightLine ?? 0) + 40)).map((ln, idx) => {
              const lineNo = idx + 1;
              const isHighlighted = viewerHighlightLine === lineNo;
              return (
                <div
                  key={idx}
                  ref={isHighlighted ? highlightLineRef : undefined}
                  className={`flex whitespace-pre ${isHighlighted ? 'bg-amber-900/45 text-amber-100' : ''}`}
                >
                  <span
                    className={`w-10 shrink-0 px-2 text-right select-none border-r border-slate-800/60 tabular-nums ${
                      isHighlighted ? 'text-amber-300 font-semibold' : 'text-slate-600'
                    }`}
                  >
                    {lineNo}
                  </span>
                  <span className="px-2.5 text-slate-200">{ln}</span>
                </div>
              );
            })
          )}
          {lines.length > 500 && (
            <div className="px-3 py-2 text-[10px] text-slate-500 border-t border-slate-800">
              Показаны первые 500 из {lines.length} строк.
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      {/* Sub-navigation */}
      <div className="shrink-0 px-3 py-2 border-b border-slate-800 bg-[#0C111B] flex items-center justify-between gap-2">
        <div className="inline-flex p-0.5 rounded-lg bg-slate-950 border border-slate-800 flex-1">
          {(
            [
              { id: 'git', label: 'Git и Diff' },
              { id: 'files', label: 'Файлы' },
              { id: 'search', label: 'Поиск rg' },
            ] as Array<{ id: SubView; label: string }>
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setSubView(item.id)}
              className={`flex-1 py-1.5 px-2 rounded-md text-xs font-medium transition-colors ${
                subView === item.id ? `${accentBg} text-white` : 'text-slate-400 hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          aria-label="Обновить файлы и Git"
          onClick={() => {
            void loadGit();
            void loadTree();
          }}
          className="p-2 rounded-lg border border-slate-800 bg-slate-900 text-slate-300 hover:text-white shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${(gitLoading || treeLoading) ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {notice && (
        <div className="shrink-0 px-3 py-1.5 bg-emerald-950/60 border-b border-emerald-800/60 text-[11px] font-mono text-emerald-200 flex items-center justify-between">
          <span className="truncate">{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="text-slate-400 pl-2">×</button>
        </div>
      )}

      {/* GIT SUB-VIEW */}
      {subView === 'git' && (
        <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-3">
          <div className="p-3 rounded-xl bg-[#111827] border border-slate-800 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                <button
                  type="button"
                  onClick={() => {
                    const next = !showBranches;
                    setShowBranches(next);
                    if (next) void loadBranches();
                  }}
                  className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-slate-900 border border-slate-700 hover:border-emerald-500 font-mono text-xs text-white"
                >
                  <GitBranch className={`w-3.5 h-3.5 ${accentText}`} />
                  <span className="truncate">{git?.branch || 'git'}</span>
                  <ChevronDown className="w-3 h-3 text-slate-400" />
                </button>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={typecheckBusy}
                  onClick={() => void handleRunTypecheck()}
                  className="text-[10px] font-mono px-2 py-0.5 rounded border border-cyan-800/70 bg-cyan-950/40 text-cyan-300 hover:border-cyan-500 disabled:opacity-40"
                >
                  {typecheckBusy ? 'tsc…' : 'tsc'}
                </button>
                <span
                  className={`text-[10px] font-mono px-1.5 py-0.5 rounded border ${
                    git?.clean
                      ? 'border-emerald-800/70 bg-emerald-950/40 text-emerald-300'
                      : 'border-amber-800/70 bg-amber-950/40 text-amber-300'
                  }`}
                >
                  {git?.clean ? 'чисто' : `изм: ${git?.changedFiles.length ?? 0}`}
                </span>
              </div>
            </div>

            {/* Mobile Branch Switcher / Creator Drawer */}
            {showBranches && (
              <div className="p-2.5 rounded-lg bg-slate-950 border border-slate-800 space-y-2 text-xs">
                <div className="flex items-center justify-between text-[11px] font-semibold text-slate-300">
                  <span>Ветки репозитория</span>
                  <button type="button" onClick={() => setShowBranches(false)} className="text-slate-400 hover:text-white">
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="space-y-1 max-h-28 overflow-y-auto">
                  {branchesList.map((b) => {
                    const isCurr = b === git?.branch;
                    return (
                      <div key={b} className="flex items-center justify-between gap-1 py-1 px-1.5 rounded bg-slate-900 font-mono text-[11px]">
                        <span className={isCurr ? 'text-emerald-400 font-bold' : 'text-slate-300'}>
                          {isCurr ? '● ' : '  '}{b}
                        </span>
                        {!isCurr && (
                          <button
                            type="button"
                            disabled={branchBusy}
                            onClick={() => void handleCheckoutBranch(b)}
                            className="px-2 py-0.5 rounded bg-slate-800 text-[10px] text-slate-300 hover:bg-emerald-600 hover:text-white"
                          >
                            switch
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
                <div className="flex gap-1 pt-1">
                  <input
                    type="text"
                    value={newBranchInput}
                    onChange={(e) => setNewBranchInput(e.target.value)}
                    placeholder="Новая ветка..."
                    className="flex-1 min-w-0 px-2 py-1 rounded bg-slate-900 border border-slate-700 font-mono text-[11px] text-white"
                  />
                  <button
                    type="button"
                    disabled={branchBusy || !newBranchInput.trim()}
                    onClick={() => void handleCheckoutBranch(newBranchInput.trim(), true)}
                    className="px-2 py-1 rounded bg-emerald-600 text-white text-[10px] font-medium disabled:opacity-40"
                  >
                    + Ветка
                  </button>
                </div>
              </div>
            )}

            {git && !git.available && (
              <div className="text-xs text-slate-400">
                {git.error || 'Git-репозиторий не обнаружен в рабочей папке.'}
              </div>
            )}

            {git?.available && (
              <button
                type="button"
                onClick={() => void openGitDiff()}
                className="w-full py-1.5 px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-200 hover:border-cyan-500 text-left flex items-center justify-between"
              >
                <span>Посмотреть общий git diff</span>
                <span className="font-mono text-[10px] text-cyan-400">diff →</span>
              </button>
            )}
          </div>

          {selectedDiffPath && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-slate-300">
                <span className="truncate">Diff: {selectedDiffPath}</span>
                <div className="shrink-0 flex items-center gap-2.5">
                  {activeSessionId && (
                    <button
                      type="button"
                      disabled={subReviewBusy}
                      onClick={async () => {
                        if (subReviewBusy) return;
                        setSubReviewBusy(true);
                        try {
                          const target = selectedDiffPath.startsWith('(')
                            ? '/diff'
                            : `/diff ${selectedDiffPath.replace(/\s*\(staged\)$/, '')}`;
                          await apiPost(`/api/remote/sessions/${encodeURIComponent(activeSessionId)}/subagent`, {
                            role: 'review',
                            task: target,
                            autoRun: true,
                          });
                          setNotice(`Субагент-ревью запущен (${target})`);
                        } catch (err) {
                          setNotice(`Ошибка субагента: ${(err as Error).message}`);
                        } finally {
                          setSubReviewBusy(false);
                        }
                      }}
                      className="font-medium text-cyan-300 hover:underline whitespace-nowrap disabled:opacity-40"
                    >
                      {subReviewBusy ? 'Запуск…' : 'Субагент'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setSelectedDiffPath(null)}
                    className="text-slate-400 hover:text-white shrink-0"
                  >
                    Закрыть
                  </button>
                </div>
              </div>
              {diffLoading ? (
                <div className="p-3 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-400">
                  Загрузка diff…
                </div>
              ) : (
                <MobileDiffViewer
                  filePath={selectedDiffPath}
                  unifiedDiff={diffText || 'Нет незафиксированных изменений.'}
                  defaultExpanded
                />
              )}
            </div>
          )}

          {git && git.changedFiles.length > 0 && (
            <div className="p-3 rounded-xl bg-[#111827] border border-slate-800 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-semibold text-slate-200">
                  Изменённые ({git.changedFiles.length})
                  {(git.stagedCount ?? 0) > 0 && (
                    <span className="ml-1.5 text-[10px] font-mono text-emerald-400">
                      staged: {git.stagedCount}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1.5 text-[10px] font-mono">
                  <button
                    type="button"
                    disabled={gitBusy}
                    onClick={() => void handleStageToggle('stage')}
                    className="px-1.5 py-0.5 rounded bg-emerald-950/60 border border-emerald-800/70 text-emerald-300 disabled:opacity-50"
                  >
                    + все
                  </button>
                  {(git.stagedCount ?? 0) > 0 && (
                    <button
                      type="button"
                      disabled={gitBusy}
                      onClick={() => void handleStageToggle('unstage')}
                      className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-300 disabled:opacity-50"
                    >
                      − все
                    </button>
                  )}
                </div>
              </div>
              {git.changedFiles.slice(0, 20).map((cf) => (
                <div
                  key={`${cf.status}-${cf.path}`}
                  className="py-1.5 border-b last:border-b-0 border-slate-800/80 flex items-center justify-between gap-2"
                >
                  <button
                    type="button"
                    onClick={() => void openGitDiff(cf.path, Boolean(cf.staged && !cf.unstaged))}
                    className="min-w-0 flex-1 flex items-center gap-2 text-left"
                  >
                    <span
                      className={`font-mono text-[10px] px-1 rounded border shrink-0 ${
                        cf.staged && !cf.unstaged
                          ? 'bg-emerald-950/60 text-emerald-300 border-emerald-800/60'
                          : 'bg-amber-950/60 text-amber-300 border-amber-800/60'
                      }`}
                    >
                      {cf.status.trim() || 'M'}
                    </span>
                    <span className="truncate font-mono text-[11px] text-slate-200">{cf.path}</span>
                  </button>
                  <div className="shrink-0 flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={gitBusy}
                      onClick={() => void handleStageToggle(cf.staged ? 'unstage' : 'stage', [cf.path])}
                      aria-label={cf.staged ? `Убрать ${cf.path} из индекса` : `Добавить ${cf.path} в индекс`}
                      className="px-1.5 py-0.5 rounded border border-slate-700 bg-slate-900 font-mono text-[10px] text-slate-200 hover:border-cyan-500 disabled:opacity-50"
                    >
                      {cf.staged ? '−' : '+'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void openFile(cf.path)}
                      className="text-[10px] font-mono text-cyan-400"
                    >
                      файл
                    </button>
                  </div>
                </div>
              ))}
              <form onSubmit={(e) => void handleCommit(e)} className="pt-2 border-t border-slate-800 flex items-center gap-1.5">
                <input
                  type="text"
                  value={commitMsg}
                  onChange={(e) => setCommitMsg(e.target.value)}
                  placeholder="Сообщение коммита..."
                  className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white focus:outline-none focus:border-emerald-500"
                />
                <button
                  type="submit"
                  disabled={gitBusy || !commitMsg.trim() || (git.stagedCount ?? 0) === 0}
                  className="shrink-0 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium disabled:opacity-40"
                >
                  Commit
                </button>
              </form>
            </div>
          )}

          {git && git.recentCommits.length > 0 && (
            <div className="p-3 rounded-xl bg-[#111827] border border-slate-800 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                <GitCommit className="w-3.5 h-3.5 text-slate-400" />
                <span>Последние коммиты</span>
              </div>
              <div className="space-y-1.5">
                {git.recentCommits.slice(0, 8).map((c) => (
                  <div
                    key={c.hash}
                    className="text-[11px] border-b last:border-b-0 border-slate-800/80 pb-1.5 last:pb-0 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-slate-200 truncate">{c.message}</div>
                      <div className="font-mono text-[10px] text-slate-500">
                        {c.hash.slice(0, 7)} · {c.when}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleInspectCommitDiff(c.hash)}
                      className="shrink-0 px-2 py-0.5 rounded border border-slate-700 bg-slate-900 font-mono text-[10px] text-cyan-300 hover:border-cyan-500"
                    >
                      diff →
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* FILES TREE SUB-VIEW */}
      {subView === 'files' && (
        <div className="flex-1 min-h-0 flex flex-col bg-[#070B12]">
          <div className="shrink-0 px-3 py-2 border-b border-slate-800 bg-[#0A0F19] flex items-center justify-between gap-2">
            <span className="text-[11px] font-mono text-slate-400">Дерево файлов</span>
            <button
              type="button"
              onClick={() => setShowCreateFile((v) => !v)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-emerald-600 text-white text-[11px] font-medium transition-colors"
            >
              <FilePlus2 className="w-3.5 h-3.5 text-emerald-400" />
              + Новый файл
            </button>
          </div>

          {showCreateFile && (
            <form onSubmit={handleCreateFileSubmit} className="shrink-0 p-3 bg-slate-900 border-b border-slate-800 space-y-2 text-xs">
              <div className="flex items-center justify-between text-[11px] font-semibold text-slate-200">
                <span>Создать файл на диске</span>
                <button type="button" onClick={() => setShowCreateFile(false)} className="text-slate-400 hover:text-white">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <input
                type="text"
                value={newFilePath}
                onChange={(e) => setNewFilePath(e.target.value)}
                placeholder="src/utils/my_helper.ts"
                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 font-mono text-[11px] text-white focus:outline-none focus:border-emerald-500"
              />
              <textarea
                value={newFileContent}
                onChange={(e) => setNewFileContent(e.target.value)}
                placeholder="Начальное содержимое файла..."
                rows={3}
                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 font-mono text-[11px] text-white focus:outline-none focus:border-emerald-500"
              />
              <button
                type="submit"
                disabled={createFileBusy || !newFilePath.trim()}
                className="w-full py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium disabled:opacity-40"
              >
                {createFileBusy ? 'Запись на диск…' : 'Записать файл на диск'}
              </button>
            </form>
          )}

          <div className="flex-1 min-h-0 overflow-y-auto">
            {tree.length === 0 ? (
              <div className="p-4 text-xs text-slate-400">
                {treeLoading ? 'Загрузка дерева файлов…' : 'Файлы не найдены.'}
              </div>
            ) : (
              renderNodes(tree)
            )}
          </div>
        </div>
      )}

      {/* PROJECT SEARCH SUB-VIEW */}
      {subView === 'search' && (
        <div className="flex-1 min-h-0 flex flex-col">
          <form onSubmit={runSearch} className="shrink-0 p-2.5 border-b border-slate-800 bg-[#0E131F] flex items-center gap-2">
            <div className="flex-1 min-w-0 flex items-center gap-1.5 px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700">
              <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Поиск по коду (ripgrep)..."
                className="flex-1 min-w-0 bg-transparent text-xs text-white focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={searchBusy}
              className={`shrink-0 px-3 py-2 rounded-lg text-xs font-medium text-white ${accentBg} disabled:opacity-50`}
            >
              {searchBusy ? '…' : 'Найти'}
            </button>
          </form>
          <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-slate-800/80">
            {searchHits.length === 0 ? (
              <div className="p-4 text-xs text-slate-500 text-center">
                Введите символ или строку для мгновенного поиска по всему репозиторию.
              </div>
            ) : (
              searchHits.map((hit, idx) => (
                <button
                  key={`${hit.file}-${hit.line}-${idx}`}
                  type="button"
                  onClick={() => void openFile(hit.file, hit.line)}
                  className="w-full px-3 py-2 text-left hover:bg-slate-900/70 space-y-0.5"
                >
                  <div className="font-mono text-[10px] text-cyan-400 truncate">
                    {hit.file}:{hit.line}
                  </div>
                  <div className="font-mono text-[11px] text-slate-200 truncate">{hit.text}</div>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};
