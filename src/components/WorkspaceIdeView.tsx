import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Code2,
  Copy,
  Cpu,
  Download,
  Eye,
  FileCode2,
  FileDiff,
  FilePlus2,
  Folder,
  FolderOpen,
  GitBranch,
  GitCommitHorizontal,
  History,
  ListTree,
  Minus,
  Play,
  Plus,
  RefreshCw,
  Replace,
  RotateCcw,
  Save,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Terminal,
  Trash2,
  Workflow,
  X,
} from 'lucide-react';
import { apiDelete, apiGet, apiPost, apiPut } from '../api/client';
import { classifyDiffLine } from '../engine/agent_edit_helpers';
import {
  buildClientInlineDiff,
  extractDiagnosticLinks,
  extractIdeSymbols,
  extractTscDiagnosticLinks,
} from '../utils/ideClientHelpers';
import { tokenizeCodeLine } from '../utils/syntaxHighlight';

export interface IdeTreeNode {
  name: string;
  path: string;
  type: 'dir' | 'file';
  bytes?: number;
  ext?: string;
  children?: IdeTreeNode[];
}

interface IdeFileDoc {
  path: string;
  content: string;
  bytes: number;
  lines: number;
  blake3: string;
  mtime: string;
  language: string;
}

interface IdeBackupItem {
  backupId: string;
  path: string;
  previousBlake3: string;
  nextBlake3: string;
  addedLines: number;
  removedLines: number;
  createdAt: string;
  bytes: number;
}

interface IdeSymbolItem {
  name: string;
  kind: 'function' | 'class' | 'interface' | 'type' | 'const' | 'struct' | 'method';
  line: number;
  exported: boolean;
}

interface IdeSearchHit {
  file: string;
  line: number;
  column: number;
  text: string;
}

interface IdeGitStatus {
  available: boolean;
  branch: string;
  clean: boolean;
  stagedCount?: number;
  changedFiles: Array<{ status: string; path: string; staged?: boolean; unstaged?: boolean }>;
  recentCommits: Array<{ hash: string; message: string; when: string }>;
  error?: string;
}

interface OpenEditorTab {
  path: string;
  savedContent: string;
  draftContent: string;
  language: string;
  blake3: string;
  bytes: number;
  lines: number;
  backups: IdeBackupItem[];
  symbols: IdeSymbolItem[];
}

interface RunnerLogItem {
  id: string;
  command: string;
  ok: boolean;
  allowed: boolean;
  exitCode: number;
  durationMs: number;
  stdout: string;
  stderr: string;
  ts: string;
}

export interface WorkspaceIdeViewProps {
  initialFilePath?: string;
  onSendFileToAgent: (filePath: string) => Promise<void> | void;
  onRefreshState: () => Promise<void>;
  onNavigateTab?: (tab: string) => void;
  onPlanInOrchestrator?: (prompt: string) => void;
  onOpenCoderWithSnippet?: (code: string, filePath?: string) => void;
  onOpenImpactLab?: (filePath: string) => void;
}

const PRESET_RUN_COMMANDS = [
  { label: 'npm run lint', cmd: 'npm run lint', desc: 'Проверка типов TypeScript' },
  { label: 'npm test', cmd: 'npm test', desc: 'Запуск всех юнит-тестов' },
  { label: 'gitleaks src', cmd: 'gitleaks src', desc: 'Сканер секретов' },
  { label: 'rg /ws/remote', cmd: 'rg /ws/remote', desc: 'Поиск по коду' },
  { label: 'fd engine', cmd: 'fd engine', desc: 'Поиск модулей' },
  { label: 'node -v', cmd: 'node -v', desc: 'Версия Node.js' },
];

const PROTECTED_FILES = new Set([
  'package.json',
  'package-lock.json',
  'server.ts',
  'tsconfig.json',
  'vite.config.ts',
  'index.html',
  'metadata.json',
  'src/App.tsx',
  'src/main.tsx',
]);

function filterTree(nodes: IdeTreeNode[], q: string): IdeTreeNode[] {
  if (!q) return nodes;
  const out: IdeTreeNode[] = [];
  for (const n of nodes) {
    if (n.type === 'file') {
      if (n.name.toLowerCase().includes(q) || n.path.toLowerCase().includes(q)) {
        out.push(n);
      }
    } else if (n.children) {
      const sub = filterTree(n.children, q);
      if (sub.length > 0 || n.name.toLowerCase().includes(q)) {
        out.push({ ...n, children: sub });
      }
    }
  }
  return out;
}

export const WorkspaceIdeView: React.FC<WorkspaceIdeViewProps> = ({
  initialFilePath,
  onSendFileToAgent,
  onRefreshState,
  onNavigateTab,
  onPlanInOrchestrator,
  onOpenCoderWithSnippet,
  onOpenImpactLab,
}) => {
  // Left Sidebar Mode: Files | Project Search | Git Source Control
  const [sidebarMode, setSidebarMode] = useState<'files' | 'search' | 'git'>('files');

  const [tree, setTree] = useState<IdeTreeNode[]>([]);
  const [treeLoading, setTreeLoading] = useState(false);
  const [treeFilter, setTreeFilter] = useState('');
  const [expandedDirs, setExpandedDirs] = useState<Record<string, boolean>>({
    src: true,
    'src/components': true,
    'src/engine': true,
    server: true,
  });

  // Project-Wide Search (rg) & Replace All
  const [searchQuery, setSearchQuery] = useState('');
  const [searchSubDir, setSearchSubDir] = useState('');
  const [searchBusy, setSearchBusy] = useState(false);
  const [searchHits, setSearchHits] = useState<IdeSearchHit[]>([]);
  const [searchScanned, setSearchScanned] = useState(0);
  const [searchTabMode, setSearchTabMode] = useState<'find' | 'replace'>('find');
  const [replaceWith, setReplaceWith] = useState('');
  const [replaceIsRegex, setReplaceIsRegex] = useState(false);
  const [replaceCaseSensitive, setReplaceCaseSensitive] = useState(false);
  const [replaceBusy, setReplaceBusy] = useState(false);
  const [replaceResult, setReplaceResult] = useState<{
    filesChanged: string[];
    replacementsCount: number;
    backupsCreated: string[];
  } | null>(null);

  // Git Source Control
  const [gitStatus, setGitStatus] = useState<IdeGitStatus | null>(null);
  const [gitLoading, setGitLoading] = useState(false);
  const [gitBusy, setGitBusy] = useState(false);
  const [gitCommitMsg, setGitCommitMsg] = useState('');
  const [gitDiffPreview, setGitDiffPreview] = useState<{ path: string; diff: string; staged?: boolean } | null>(null);

  // Multi-tab real code editor
  const [tabs, setTabs] = useState<OpenEditorTab[]>([]);
  const [activePath, setActivePath] = useState<string>('');
  const [editorMode, setEditorMode] = useState<'code' | 'diff' | 'preview'>('code');
  const [quickOpenVisible, setQuickOpenVisible] = useState(false);
  const [quickOpenQuery, setQuickOpenQuery] = useState('');
  const [quickOpenIdx, setQuickOpenIdx] = useState(0);
  const quickOpenInputRef = useRef<HTMLInputElement | null>(null);
  const [saving, setSaving] = useState(false);
  const [sendingDiff, setSendingDiff] = useState(false);
  const [spawningReviewSub, setSpawningReviewSub] = useState(false);
  const [showBackups, setShowBackups] = useState(false);
  const [showSymbols, setShowSymbols] = useState(false);
  const [showFindBar, setShowFindBar] = useState(false);
  const [showAiBar, setShowAiBar] = useState(false);
  const [aiInstruction, setAiInstruction] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiResult, setAiResult] = useState<{
    ok: boolean;
    noChanges: boolean;
    filePath: string;
    title: string;
    reason: string;
    proposedContent: string;
    unifiedDiff: string;
    addedLines: number;
    removedLines: number;
    durationMs: number;
  } | null>(null);
  const [findText, setFindText] = useState('');
  const [replaceText, setReplaceText] = useState('');
  const [highlightedLine, setHighlightedLine] = useState<number | null>(null);
  const [confirmDeletePath, setConfirmDeletePath] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // New file inline creator
  const [creatingFile, setCreatingFile] = useState(false);
  const [newFilePath, setNewFilePath] = useState('src/utils/new_helper.ts');
  const [creatingBusy, setCreatingBusy] = useState(false);

  // Live Command Runner
  const [runnerCmd, setRunnerCmd] = useState('npm run lint');
  const [runnerBusy, setRunnerBusy] = useState(false);
  const [runnerLogs, setRunnerLogs] = useState<RunnerLogItem[]>([]);
  const [runnerExpanded, setRunnerExpanded] = useState(false);
  const [agentMenuOpen, setAgentMenuOpen] = useState(false);
  const [cursorPos, setCursorPos] = useState<{ line: number; col: number }>({ line: 1, col: 1 });

  // Git Branches & Worktrees
  const [showBranches, setShowBranches] = useState(false);
  const [branchesList, setBranchesList] = useState<string[]>([]);
  const [newBranchName, setNewBranchName] = useState('');
  const [branchBusy, setBranchBusy] = useState(false);
  const [ideWorktrees, setIdeWorktrees] = useState<Array<{ slug: string; branch: string; relPath: string; status?: string }>>([]);
  const [wtBusy, setWtBusy] = useState(false);

  // Typecheck & Test quick runners
  const [typecheckResult, setTypecheckResult] = useState<{
    ok: boolean;
    errorsCount: number;
    diagnostics: string[];
    summary: string;
  } | null>(null);
  const [typecheckBusy, setTypecheckBusy] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const gutterRef = useRef<HTMLDivElement | null>(null);
  const highlightRef = useRef<HTMLDivElement | null>(null);
  const pendingJumpLineRef = useRef<number | null>(null);

  const loadTree = useCallback(async () => {
    setTreeLoading(true);
    try {
      const res = await apiGet<{ ok: boolean; tree: IdeTreeNode[] }>('/api/ide/tree');
      setTree(res.tree ?? []);
    } catch (err) {
      setNotice(`Ошибка чтения дерева проекта: ${(err as Error).message}`);
    } finally {
      setTreeLoading(false);
    }
  }, []);

  const loadGitStatus = useCallback(async () => {
    setGitLoading(true);
    try {
      const res = await apiGet<IdeGitStatus & { ok: boolean }>('/api/ide/git/status');
      setGitStatus(res);
    } catch (err) {
      setNotice(`Не удалось прочитать статус Git: ${(err as Error).message}`);
    } finally {
      setGitLoading(false);
    }
  }, []);

  const jumpToLine = useCallback((lineNo: number, contentOverride?: string) => {
    const safeLine = Math.max(1, Math.floor(lineNo));
    setEditorMode('code');
    setHighlightedLine(safeLine);
    setCursorPos({ line: safeLine, col: 1 });
    window.requestAnimationFrame(() => {
      const ta = textareaRef.current;
      if (!ta) return;
      const text = contentOverride ?? ta.value;
      const lines = text.split('\n');
      let charIdx = 0;
      for (let i = 0; i < Math.min(safeLine - 1, lines.length); i++) {
        charIdx += lines[i].length + 1;
      }
      const lineLen = lines[Math.min(safeLine - 1, lines.length - 1)]?.length ?? 0;
      ta.focus();
      ta.setSelectionRange(charIdx, charIdx + lineLen);
      const scrollY = Math.max(0, (safeLine - 5) * 24);
      ta.scrollTop = scrollY;
      if (gutterRef.current) gutterRef.current.scrollTop = scrollY;
      if (highlightRef.current) highlightRef.current.scrollTop = scrollY;
    });
  }, []);

  const openFile = useCallback(
    async (relPath: string, targetLine?: number) => {
      const clean = relPath.trim();
      if (!clean) return;
      const existing = tabs.find((t) => t.path === clean);
      if (existing) {
        setActivePath(clean);
        if (targetLine) {
          jumpToLine(targetLine, existing.draftContent);
        }
        return;
      }
      try {
        const res = await apiGet<{
          ok: boolean;
          file: IdeFileDoc;
          backups: IdeBackupItem[];
          symbols?: IdeSymbolItem[];
        }>(`/api/ide/file?path=${encodeURIComponent(clean)}`);
        const syms =
          res.symbols && res.symbols.length > 0
            ? res.symbols
            : extractIdeSymbols(res.file.content, res.file.language);
        const nextTab: OpenEditorTab = {
          path: res.file.path,
          savedContent: res.file.content,
          draftContent: res.file.content,
          language: res.file.language,
          blake3: res.file.blake3,
          bytes: res.file.bytes,
          lines: res.file.lines,
          backups: res.backups ?? [],
          symbols: syms,
        };
        setTabs((prev) => [...prev.filter((t) => t.path !== nextTab.path), nextTab]);
        setActivePath(nextTab.path);
        setEditorMode('code');
        setNotice(null);
        if (targetLine) {
          pendingJumpLineRef.current = targetLine;
        }
      } catch (err) {
        setNotice(`Не удалось открыть файл ${clean}: ${(err as Error).message}`);
      }
    },
    [tabs, jumpToLine],
  );

  useEffect(() => {
    void loadTree();
  }, [loadTree]);

  const loadIdeWorktrees = useCallback(async () => {
    try {
      const res = await apiGet<{ ok: boolean; worktrees?: Array<{ slug: string; branch: string; relPath: string; status?: string }> }>('/api/worktrees');
      setIdeWorktrees(res.worktrees ?? []);
    } catch {
      // ignore if git worktrees endpoint unavailable
    }
  }, []);

  const handleCreateIdeWorktree = async () => {
    setWtBusy(true);
    try {
      const slug = `ide-${Date.now().toString(36).slice(-4)}`;
      const res = await apiPost<{ ok: boolean; branch?: string; relPath?: string; worktrees?: Array<{ slug: string; branch: string; relPath: string; status?: string }> }>('/api/worktrees/create', {
        slug,
        autoInitGitIfMissing: true,
      });
      if (Array.isArray(res.worktrees)) {
        setIdeWorktrees(res.worktrees);
      } else {
        await loadIdeWorktrees();
      }
      setNotice(`Создан изолированный Git Worktree: ${res.branch || slug} (${res.relPath || '.omni/worktrees'}).`);
      if (onRefreshState) void onRefreshState();
    } catch (err) {
      setNotice(`Ошибка создания Worktree: ${(err as Error).message}`);
    } finally {
      setWtBusy(false);
    }
  };

  useEffect(() => {
    if (sidebarMode === 'git') {
      if (!gitStatus) void loadGitStatus();
      void loadIdeWorktrees();
    }
  }, [sidebarMode, gitStatus, loadGitStatus, loadIdeWorktrees]);

  useEffect(() => {
    if (initialFilePath) {
      void openFile(initialFilePath);
    } else if (tabs.length === 0) {
      void openFile('src/engine/core_engine.ts');
    }
  }, [initialFilePath]); // eslint-disable-line react-hooks/exhaustive-deps

  const activeTab = useMemo(
    () => tabs.find((t) => t.path === activePath) ?? tabs[0] ?? null,
    [tabs, activePath],
  );

  // Execute deferred line jump after newly opened tab renders, and keep gutter scroll synced
  useEffect(() => {
    if (activeTab && pendingJumpLineRef.current !== null) {
      const target = pendingJumpLineRef.current;
      pendingJumpLineRef.current = null;
      jumpToLine(target, activeTab.draftContent);
      return;
    }
    if (editorMode === 'code' && gutterRef.current && textareaRef.current) {
      gutterRef.current.scrollTop = textareaRef.current.scrollTop;
      if (highlightRef.current) {
        highlightRef.current.scrollTop = textareaRef.current.scrollTop;
        highlightRef.current.scrollLeft = textareaRef.current.scrollLeft;
      }
    }
  }, [activeTab, editorMode, jumpToLine]);

  const updateCursorMetrics = useCallback((ta: HTMLTextAreaElement) => {
    const pos = ta.selectionStart ?? 0;
    const before = ta.value.slice(0, pos);
    const lines = before.split('\n');
    setCursorPos({ line: lines.length, col: (lines[lines.length - 1]?.length ?? 0) + 1 });
  }, []);

  const isDirty = activeTab ? activeTab.draftContent !== activeTab.savedContent : false;

  const [copiedBuffer, setCopiedBuffer] = useState(false);

  const activeBufferMetrics = useMemo(() => {
    if (!activeTab) return { lines: 0, words: 0, bytes: 0, estTokens: 0 };
    const text = activeTab.draftContent;
    const lines = text.length === 0 ? 0 : text.split('\n').length;
    const trimmed = text.trim();
    const words = trimmed ? trimmed.split(/\s+/).length : 0;
    const bytes = new Blob([text]).size;
    const estTokens = Math.max(1, Math.ceil(text.length / 4));
    return { lines, words, bytes, estTokens };
  }, [activeTab]);

  const handleCopyActiveBuffer = async () => {
    if (!activeTab) return;
    try {
      await navigator.clipboard.writeText(activeTab.draftContent);
      setCopiedBuffer(true);
      setNotice(`Буфер ${activeTab.path} скопирован в буфер обмена.`);
      window.setTimeout(() => setCopiedBuffer(false), 1600);
    } catch {
      setNotice('Не удалось скопировать содержимое файла.');
    }
  };

  const handleDownloadActiveBuffer = () => {
    if (!activeTab) return;
    const blob = new Blob([activeTab.draftContent], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const name = activeTab.path.split('/').pop() || 'file.txt';
    a.href = url;
    a.download = name;
    a.click();
    URL.revokeObjectURL(url);
    setNotice(`Файл ${name} скачан (${activeBufferMetrics.bytes.toLocaleString('ru-RU')} Б).`);
  };

  const inlineDiff = useMemo(() => {
    if (!activeTab) return { lines: [], added: 0, removed: 0 };
    return buildClientInlineDiff(activeTab.savedContent, activeTab.draftContent);
  }, [activeTab]);

  const findMatchCount = useMemo(() => {
    if (!activeTab || !findText) return 0;
    const escaped = findText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const matches = activeTab.draftContent.match(new RegExp(escaped, 'gi'));
    return matches ? matches.length : 0;
  }, [activeTab, findText]);

  const handleDraftChange = (val: string) => {
    if (!activeTab) return;
    setTabs((prev) =>
      prev.map((t) =>
        t.path === activeTab.path
          ? { ...t, draftContent: val, lines: val.split('\n').length }
          : t,
      ),
    );
  };

  const handleSaveActive = useCallback(async () => {
    if (!activeTab || saving || activeTab.draftContent === activeTab.savedContent) return;
    setSaving(true);
    try {
      const res = await apiPut<{
        ok: boolean;
        saved: {
          path: string;
          bytes: number;
          lines: number;
          blake3: string;
          backupId: string;
          addedLines: number;
          removedLines: number;
        };
        backups: IdeBackupItem[];
        symbols?: IdeSymbolItem[];
      }>('/api/ide/file', {
        path: activeTab.path,
        content: activeTab.draftContent,
      });
      setTabs((prev) =>
        prev.map((t) =>
          t.path === activeTab.path
            ? {
                ...t,
                savedContent: activeTab.draftContent,
                blake3: res.saved.blake3,
                bytes: res.saved.bytes,
                lines: res.saved.lines,
                backups: res.backups ?? t.backups,
                symbols: res.symbols ?? t.symbols,
              }
            : t,
        ),
      );
      setNotice(
        `Сохранено на диск: ${res.saved.path} (+${res.saved.addedLines}/-${res.saved.removedLines} · BLAKE3 ${res.saved.blake3.slice(0, 10)} · бэкап создан).`,
      );
      if (sidebarMode === 'git') void loadGitStatus();
      void onRefreshState();
    } catch (err) {
      setNotice(`Ошибка сохранения: ${(err as Error).message}`);
    } finally {
      setSaving(false);
    }
  }, [activeTab, saving, onRefreshState, sidebarMode, loadGitStatus]);

  // Keyboard shortcuts: Ctrl+S (save), Ctrl+F (in-file find), Ctrl+P (quick open)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        if (activeTab && activeTab.draftContent !== activeTab.savedContent) {
          e.preventDefault();
          void handleSaveActive();
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        if (activeTab) {
          e.preventDefault();
          setShowFindBar(true);
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        setQuickOpenQuery('');
        setQuickOpenIdx(0);
        setQuickOpenVisible(true);
        window.setTimeout(() => quickOpenInputRef.current?.focus(), 20);
      } else if (e.key === 'Escape' && quickOpenVisible) {
        setQuickOpenVisible(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeTab, handleSaveActive, quickOpenVisible]);

  const flatWorkspaceFiles = useMemo(() => {
    const out: string[] = [];
    const walk = (nodes: IdeTreeNode[]) => {
      for (const n of nodes) {
        if (n.type === 'file') out.push(n.path);
        else if (n.children) walk(n.children);
      }
    };
    walk(tree);
    return out;
  }, [tree]);

  const quickOpenMatches = useMemo(() => {
    const q = quickOpenQuery.trim().toLowerCase();
    if (!q) return flatWorkspaceFiles.slice(0, 24);
    const terms = q.split(/\s+/).filter(Boolean);
    return flatWorkspaceFiles
      .filter((fp) => {
        const low = fp.toLowerCase();
        return terms.every((t) => low.includes(t));
      })
      .slice(0, 24);
  }, [flatWorkspaceFiles, quickOpenQuery]);

  const handleRevertUnsaved = () => {
    if (!activeTab) return;
    setTabs((prev) =>
      prev.map((t) =>
        t.path === activeTab.path
          ? { ...t, draftContent: t.savedContent, lines: t.savedContent.split('\n').length }
          : t,
      ),
    );
    setEditorMode('code');
    setNotice(`Несохранённые правки в ${activeTab.path} отменены.`);
  };

  const handleProposeDiffToAgent = async () => {
    if (!activeTab || !isDirty || sendingDiff) return;
    setSendingDiff(true);
    try {
      await apiPost<{ ok: boolean }>('/api/ide/propose-diff', {
        filePath: activeTab.path,
        proposedContent: activeTab.draftContent,
        title: `Правка IDE: ${activeTab.path} (+${inlineDiff.added}/-${inlineDiff.removed})`,
      });
      setNotice(`Diff-патч для ${activeTab.path} отправлен в очередь утверждения агента.`);
      void onRefreshState();
    } catch (err) {
      setNotice(`Не удалось отправить Diff агенту: ${(err as Error).message}`);
    } finally {
      setSendingDiff(false);
    }
  };

  const handleRestoreBackup = async (backupId: string) => {
    if (!activeTab) return;
    try {
      const res = await apiPost<{
        ok: boolean;
        file: IdeFileDoc;
        backups: IdeBackupItem[];
        symbols?: IdeSymbolItem[];
      }>('/api/ide/file/restore', { backupId });
      setTabs((prev) =>
        prev.map((t) =>
          t.path === res.file.path
            ? {
                ...t,
                savedContent: res.file.content,
                draftContent: res.file.content,
                blake3: res.file.blake3,
                bytes: res.file.bytes,
                lines: res.file.lines,
                backups: res.backups ?? t.backups,
                symbols: res.symbols ?? t.symbols,
              }
            : t,
        ),
      );
      setShowBackups(false);
      setEditorMode('code');
      setNotice(`Файл ${res.file.path} восстановлен из CAS-бэкапа (${res.file.blake3.slice(0, 10)}).`);
    } catch (err) {
      setNotice(`Ошибка восстановления: ${(err as Error).message}`);
    }
  };

  const handleCreateNewFile = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newFilePath.trim();
    if (!clean || creatingBusy) return;
    setCreatingBusy(true);
    try {
      const res = await apiPost<{ ok: boolean; file: IdeFileDoc; symbols?: IdeSymbolItem[] }>(
        '/api/ide/file/create',
        {
          path: clean,
          content:
            clean.endsWith('.ts') || clean.endsWith('.tsx')
              ? `// Создано в OmniAgents IDE\nexport const createdAt = '${new Date().toISOString()}';\n`
              : '',
        },
      );
      setCreatingFile(false);
      await loadTree();
      const nextTab: OpenEditorTab = {
        path: res.file.path,
        savedContent: res.file.content,
        draftContent: res.file.content,
        language: res.file.language,
        blake3: res.file.blake3,
        bytes: res.file.bytes,
        lines: res.file.lines,
        backups: [],
        symbols: res.symbols ?? [],
      };
      setTabs((prev) => [...prev.filter((t) => t.path !== nextTab.path), nextTab]);
      setActivePath(nextTab.path);
      setNotice(`Создан новый файл на диске: ${res.file.path}.`);
    } catch (err) {
      setNotice(`Не удалось создать файл: ${(err as Error).message}`);
    } finally {
      setCreatingBusy(false);
    }
  };

  const handleDeleteFile = async (relPath: string) => {
    try {
      const res = await apiDelete<{ ok: boolean; deleted: { path: string; backupId: string } }>(
        `/api/ide/file?path=${encodeURIComponent(relPath)}`,
      );
      setConfirmDeletePath(null);
      handleCloseTab(relPath);
      await loadTree();
      setNotice(
        `Файл ${res.deleted.path} удалён (создан CAS-бэкап ${res.deleted.backupId} для возможного восстановления).`,
      );
    } catch (err) {
      setConfirmDeletePath(null);
      setNotice(`Ошибка удаления: ${(err as Error).message}`);
    }
  };

  const handleCloseTab = (pathToClose: string) => {
    setTabs((prev) => {
      const next = prev.filter((t) => t.path !== pathToClose);
      if (activePath === pathToClose) {
        setActivePath(next[next.length - 1]?.path ?? '');
      }
      return next;
    });
  };

  const handleProjectSearch = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const q = searchQuery.trim();
    if (!q || searchBusy) return;
    setSearchBusy(true);
    try {
      const res = await apiPost<{
        ok: boolean;
        filesScanned: number;
        matches: IdeSearchHit[];
      }>('/api/ide/search', {
        query: q,
        subDir: searchSubDir.trim() || undefined,
        maxMatches: 80,
      });
      setSearchHits(res.matches ?? []);
      setSearchScanned(res.filesScanned ?? 0);
    } catch (err) {
      setNotice(`Ошибка поиска: ${(err as Error).message}`);
    } finally {
      setSearchBusy(false);
    }
  };

  const handleWorkspaceReplaceAll = async (dryRun = false) => {
    const q = searchQuery.trim();
    if (!q || replaceBusy) return;
    setReplaceBusy(true);
    try {
      const res = await apiPost<{
        ok: boolean;
        filesScanned: number;
        filesChanged: string[];
        replacementsCount: number;
        backupsCreated: string[];
      }>('/api/ide/replace-all', {
        query: q,
        replacement: replaceWith,
        subDir: searchSubDir.trim() || undefined,
        isRegex: replaceIsRegex,
        caseSensitive: replaceCaseSensitive,
        dryRun,
      });
      setReplaceResult({
        filesChanged: res.filesChanged ?? [],
        replacementsCount: res.replacementsCount ?? 0,
        backupsCreated: res.backupsCreated ?? [],
      });
      setNotice(
        dryRun
          ? `Предпросмотр замены: ${res.replacementsCount} совпадений в ${res.filesChanged.length} файлах.`
          : `Заменено: ${res.replacementsCount} вхождений в ${res.filesChanged.length} файлах. Создано ${res.backupsCreated.length} CAS BLAKE3 бэкапов.`,
      );
      if (!dryRun && res.filesChanged.length > 0) {
        await loadTree();
        if (activePath && res.filesChanged.includes(activePath)) {
          await openFile(activePath);
        }
      }
    } catch (err) {
      setNotice(`Ошибка замены: ${(err as Error).message}`);
    } finally {
      setReplaceBusy(false);
    }
  };

  const handleFormatActiveFile = () => {
    if (!activeTab) return;
    try {
      const lines = activeTab.draftContent.split('\n');
      const cleaned = lines.map((l) => l.trimEnd()).join('\n').trimEnd() + '\n';
      if (cleaned !== activeTab.draftContent) {
        handleDraftChange(cleaned);
        setNotice(`Файл ${activeTab.path} отформатирован (пробелы и отступы выровнены).`);
      } else {
        setNotice(`Файл ${activeTab.path} уже отформатирован.`);
      }
    } catch (err) {
      setNotice(`Ошибка форматирования: ${(err as Error).message}`);
    }
  };

  const handleInspectGitDiff = async (relPath?: string, staged = false) => {
    try {
      const qs = new URLSearchParams();
      if (relPath) qs.set('path', relPath);
      if (staged) qs.set('staged', '1');
      const query = qs.toString() ? `?${qs.toString()}` : '';
      const res = await apiGet<{ ok: boolean; path: string; diff: string }>(`/api/ide/git/diff${query}`);
      setGitDiffPreview({ path: res.path, diff: res.diff, staged });
    } catch (err) {
      setNotice(`Не удалось загрузить git diff: ${(err as Error).message}`);
    }
  };

  const handleGitStage = async (paths?: string[]) => {
    if (gitBusy) return;
    setGitBusy(true);
    try {
      const res = await apiPost<{ ok: boolean; status: IdeGitStatus }>('/api/ide/git/stage', { paths });
      setGitStatus(res.status);
      setNotice(paths ? `В индекс добавлен: ${paths.join(', ')}` : 'Все изменения добавлены в индекс (git add).');
    } catch (err) {
      setNotice(`Ошибка git add: ${(err as Error).message}`);
    } finally {
      setGitBusy(false);
    }
  };

  const handleGitUnstage = async (paths?: string[]) => {
    if (gitBusy) return;
    setGitBusy(true);
    try {
      const res = await apiPost<{ ok: boolean; status: IdeGitStatus }>('/api/ide/git/unstage', { paths });
      setGitStatus(res.status);
      setNotice(paths ? `Убран из индекса: ${paths.join(', ')}` : 'Индекс очищен (git reset HEAD).');
    } catch (err) {
      setNotice(`Ошибка unstage: ${(err as Error).message}`);
    } finally {
      setGitBusy(false);
    }
  };

  const handleGitCommit = async (e: React.FormEvent) => {
    e.preventDefault();
    const msg = gitCommitMsg.trim();
    if (!msg || gitBusy) return;
    setGitBusy(true);
    try {
      const res = await apiPost<{ ok: boolean; hash: string; message: string; status: IdeGitStatus }>(
        '/api/ide/git/commit',
        { message: msg },
      );
      setGitStatus(res.status);
      setGitCommitMsg('');
      setGitDiffPreview(null);
      setNotice(`Создан коммит ${res.hash}: ${res.message}`);
    } catch (err) {
      setNotice(`Ошибка коммита: ${(err as Error).message}`);
    } finally {
      setGitBusy(false);
    }
  };

  const loadBranches = useCallback(async () => {
    try {
      const res = await apiGet<{ ok: boolean; current: string; branches: string[] }>('/api/ide/git/branches');
      setBranchesList(res.branches || []);
    } catch {
      // ignore
    }
  }, []);

  const handleCheckoutBranch = async (branch: string, createNew = false) => {
    if (branchBusy) return;
    setBranchBusy(true);
    try {
      const res = await apiPost<{ ok: boolean; branch: string; status: IdeGitStatus }>('/api/ide/git/checkout', {
        branch,
        createNew,
      });
      setGitStatus(res.status);
      setShowBranches(false);
      setNewBranchName('');
      setNotice(createNew ? `Создана и активирована ветка ${res.branch}` : `Переключено на ветку ${res.branch}`);
      void loadBranches();
    } catch (err) {
      setNotice(`Ошибка переключения ветки: ${(err as Error).message}`);
    } finally {
      setBranchBusy(false);
    }
  };

  const handleInspectCommitDiff = async (hash: string) => {
    try {
      const res = await apiGet<{ ok: boolean; hash: string; message: string; diff: string }>(
        `/api/ide/git/commit-diff?hash=${encodeURIComponent(hash)}`,
      );
      setGitDiffPreview({
        path: `Коммит ${res.hash}: ${res.message}`,
        diff: res.diff,
        staged: false,
      });
    } catch (err) {
      setNotice(`Ошибка diff коммита: ${(err as Error).message}`);
    }
  };

  const handleRunTypecheck = async () => {
    setRunnerExpanded(true);
    setTypecheckBusy(true);
    setTypecheckResult(null);
    try {
      const res = await apiGet<{
        ok: boolean;
        errorsCount: number;
        diagnostics: string[];
        summary: string;
      }>('/api/ide/typecheck');
      setTypecheckResult(res);
      setNotice(res.summary);
    } catch (err) {
      setNotice(`Ошибка typecheck: ${(err as Error).message}`);
    } finally {
      setTypecheckBusy(false);
    }
  };

  const handleRunAiReview = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!activeTab || aiBusy) return;
    setAiBusy(true);
    setAiResult(null);
    try {
      const res = await apiPost<{
        ok: boolean;
        noChanges: boolean;
        filePath: string;
        title: string;
        reason: string;
        proposedContent: string;
        unifiedDiff: string;
        addedLines: number;
        removedLines: number;
        durationMs: number;
        summary: string;
      }>('/api/ide/ai-review', {
        filePath: activeTab.path,
        instruction: aiInstruction.trim(),
        addToSession: false,
      });
      setAiResult(res);
      if (res.noChanges) {
        setNotice(`AI-ревью ${res.filePath}: ${res.reason}`);
      } else {
        setNotice(`AI подготовил правку «${res.title}» (+${res.addedLines}/-${res.removedLines}) за ${res.durationMs} мс.`);
      }
    } catch (err) {
      setNotice(`Ошибка AI-ревью: ${(err as Error).message}`);
    } finally {
      setAiBusy(false);
    }
  };

  const handleApplyAiPatchToBuffer = () => {
    if (!activeTab || !aiResult || aiResult.noChanges) return;
    handleDraftChange(aiResult.proposedContent);
    setEditorMode('diff');
    setNotice(`AI-патч загружен в буфер ${activeTab.path}. Проверьте Diff и нажмите «Сохранить (Ctrl+S)».`);
  };

  const handleSendAiPatchToAgent = async () => {
    if (!activeTab || !aiResult || aiResult.noChanges || sendingDiff) return;
    setSendingDiff(true);
    try {
      await apiPost('/api/ide/propose-diff', {
        filePath: activeTab.path,
        proposedContent: aiResult.proposedContent,
        title: aiResult.title || `AI-правка ${activeTab.path}`,
      });
      setAiResult(null);
      setNotice(`AI-патч для ${activeTab.path} отправлен в очередь утверждения агента (Desktop + Mobile).`);
      void onRefreshState();
    } catch (err) {
      setNotice(`Не удалось отправить AI-патч агенту: ${(err as Error).message}`);
    } finally {
      setSendingDiff(false);
    }
  };

  const handleSpawnFileReviewSubagent = async () => {
    if (!activeTab || spawningReviewSub) return;
    setSpawningReviewSub(true);
    try {
      const list = await apiGet<{ sessions?: Array<{ id: string; archived?: boolean; parentSessionId?: string | null }> }>(
        '/api/remote/sessions',
      );
      const target =
        list.sessions?.find((s) => !s.archived && !s.parentSessionId) ??
        list.sessions?.[0];
      if (!target) {
        setNotice('Не найдена активная сессия агента для запуска субагента-ревьюера.');
        return;
      }
      const res = await apiPost<{ subagent?: { title?: string } }>(
        `/api/remote/sessions/${encodeURIComponent(target.id)}/subagent`,
        {
          role: 'review',
          task: `/diff ${activeTab.path}`,
          autoRun: true,
        },
      );
      setNotice(
        `Субагент-ревью запущен для ${activeTab.path}${res.subagent?.title ? ` («${res.subagent.title}»)` : ''}. Откройте «Управление агентами» для слияния отчёта.`,
      );
    } catch (err) {
      setNotice(`Ошибка запуска субагента-ревью: ${(err as Error).message}`);
    } finally {
      setSpawningReviewSub(false);
    }
  };

  const handleReplaceInFile = (replaceAll: boolean) => {
    if (!activeTab || !findText) return;
    const content = activeTab.draftContent;
    if (replaceAll) {
      const escaped = findText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const next = content.replace(new RegExp(escaped, 'g'), replaceText);
      if (next !== content) {
        handleDraftChange(next);
        setNotice(`Выполнена замена всех вхождений «${findText}».`);
      }
    } else {
      const idx = content.indexOf(findText);
      if (idx >= 0) {
        const next = content.slice(0, idx) + replaceText + content.slice(idx + findText.length);
        handleDraftChange(next);
        const targetLine = content.slice(0, idx).split('\n').length;
        jumpToLine(targetLine, next);
      }
    }
  };

  const handleRunCommand = async (overrideCmd?: string) => {
    const cmd = (overrideCmd ?? runnerCmd).trim();
    if (!cmd || runnerBusy) return;
    setRunnerExpanded(true);
    setRunnerCmd(cmd);
    setRunnerBusy(true);
    try {
      const res = await apiPost<{
        ok: boolean;
        allowed: boolean;
        command: string;
        exitCode: number;
        durationMs: number;
        stdout: string;
        stderr: string;
      }>('/api/ide/run', { command: cmd });
      setRunnerLogs((prev) =>
        [
          {
            id: `run-${Date.now().toString(36)}`,
            command: res.command || cmd,
            ok: Boolean(res.ok),
            allowed: Boolean(res.allowed),
            exitCode: res.exitCode ?? 0,
            durationMs: res.durationMs ?? 0,
            stdout: res.stdout || '',
            stderr: res.stderr || '',
            ts: new Date().toLocaleTimeString('ru-RU'),
          },
          ...prev,
        ].slice(0, 12),
      );
    } catch (err) {
      setRunnerLogs((prev) =>
        [
          {
            id: `run-${Date.now().toString(36)}`,
            command: cmd,
            ok: false,
            allowed: false,
            exitCode: 1,
            durationMs: 0,
            stdout: '',
            stderr: (err as Error).message,
            ts: new Date().toLocaleTimeString('ru-RU'),
          },
          ...prev,
        ].slice(0, 12),
      );
    } finally {
      setRunnerBusy(false);
    }
  };

  const filteredTree = useMemo(
    () => filterTree(tree, treeFilter.trim().toLowerCase()),
    [tree, treeFilter],
  );

  const renderTreeNodes = (nodes: IdeTreeNode[], depth = 0) =>
    nodes.map((node) => {
      if (node.type === 'dir') {
        const expanded = treeFilter.trim().length > 0 ? true : Boolean(expandedDirs[node.path]);
        return (
          <div key={node.path}>
            <button
              type="button"
              onClick={() =>
                setExpandedDirs((prev) => ({ ...prev, [node.path]: !prev[node.path] }))
              }
              style={{ paddingLeft: `${8 + depth * 10}px` }}
              className="w-full py-1 pr-2 flex items-center gap-1.5 text-left text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/60"
            >
              {expanded ? (
                <ChevronDown className="w-3 h-3 shrink-0 text-slate-400" />
              ) : (
                <ChevronRight className="w-3 h-3 shrink-0 text-slate-400" />
              )}
              {expanded ? (
                <FolderOpen className="w-3.5 h-3.5 shrink-0 text-blue-500" />
              ) : (
                <Folder className="w-3.5 h-3.5 shrink-0 text-slate-400" />
              )}
              <span className="truncate font-medium">{node.name}</span>
            </button>
            {expanded && node.children && renderTreeNodes(node.children, depth + 1)}
          </div>
        );
      }
      const isSelected = activeTab?.path === node.path;
      const canDelete = !PROTECTED_FILES.has(node.path);
      return (
        <div
          key={node.path}
          style={{ paddingLeft: `${18 + depth * 10}px` }}
          className={`group pr-1.5 flex items-center justify-between gap-1 text-[11.5px] font-mono transition-colors ${
            isSelected
              ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 font-medium'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-100'
          }`}
        >
          <button
            type="button"
            title={node.path}
            onClick={() => void openFile(node.path)}
            className="flex-1 min-w-0 py-1 flex items-center gap-1.5 text-left"
          >
            <FileCode2 className="w-3 h-3 shrink-0 opacity-70" />
            <span className="truncate">{node.name}</span>
          </button>
          <div className="flex items-center gap-1 shrink-0">
            {typeof node.bytes === 'number' && (
              <span className="text-[10px] text-slate-400 tabular-nums opacity-0 group-hover:opacity-100 transition-opacity">
                {node.bytes >= 1024 ? `${(node.bytes / 1024).toFixed(1)}K` : `${node.bytes}B`}
              </span>
            )}
            {canDelete && (
              <button
                type="button"
                aria-label={`Удалить ${node.path}`}
                onClick={() => setConfirmDeletePath(node.path)}
                className="opacity-0 group-hover:opacity-100 p-0.5 text-slate-400 hover:text-red-500 transition-opacity"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>
      );
    });

  const codeLines = useMemo(
    () => (activeTab ? activeTab.draftContent.split('\n') : []),
    [activeTab],
  );
  const highlightedLines = useMemo(
    () =>
      activeTab
        ? codeLines.map((line) => tokenizeCodeLine(line, activeTab.path || activeTab.language))
        : [],
    [activeTab, codeLines],
  );
  const lineCount = codeLines.length;
  const lastRunnerLog = runnerLogs[0] ?? null;

  return (
    <div className="space-y-3">
      {/* Compact Single-Row Top IDE Header */}
      <section className="px-4 py-2.5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-3 min-w-0">
          <h1 className="text-base font-bold tracking-tight text-slate-900 dark:text-slate-100 shrink-0">
            Код и IDE Workbench
          </h1>
          <span className="hidden md:inline-block text-xs text-slate-500 dark:text-slate-400 truncate">
            Редактор кода с подсветкой синтаксиса, поиском rg, Git-клиентом, CAS-бэкапами и Live Runner
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0 relative">
          <button
            type="button"
            onClick={() => setCreatingFile((v) => !v)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-blue-500"
          >
            <FilePlus2 className="w-3.5 h-3.5" />
            Новый файл
          </button>

          {activeTab && (
            <div className="relative">
              <button
                type="button"
                onClick={() => setAgentMenuOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-indigo-500"
              >
                <Bot className="w-3.5 h-3.5 text-indigo-500" />
                Агенту
                <ChevronDown className="w-3 h-3 text-slate-400" />
              </button>
              {agentMenuOpen && (
                <div
                  onMouseLeave={() => setAgentMenuOpen(false)}
                  className="absolute right-0 mt-1.5 w-56 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-700 shadow-xl py-1 z-30 text-xs"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setAgentMenuOpen(false);
                      void onSendFileToAgent(activeTab.path);
                    }}
                    className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
                  >
                    <Bot className="w-3.5 h-3.5 text-indigo-500" />
                    Обсудить с агентом (@файл)
                  </button>
                  <button
                    type="button"
                    disabled={spawningReviewSub}
                    onClick={() => {
                      setAgentMenuOpen(false);
                      void handleSpawnFileReviewSubagent();
                    }}
                    className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 disabled:opacity-40"
                  >
                    <ShieldCheck className="w-3.5 h-3.5 text-cyan-500" />
                    {spawningReviewSub ? 'Запуск ревью…' : 'Субагент-ревью файла'}
                  </button>
                  <button
                    type="button"
                    disabled={!isDirty || sendingDiff}
                    onClick={() => {
                      setAgentMenuOpen(false);
                      void handleProposeDiffToAgent();
                    }}
                    className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-slate-100 dark:hover:bg-slate-800 text-emerald-700 dark:text-emerald-300 disabled:opacity-40"
                  >
                    <Send className="w-3.5 h-3.5" />
                    {sendingDiff ? 'Отправляю Diff…' : 'Отправить Diff в утверждение'}
                  </button>
                  <div className="my-1 border-t border-slate-200 dark:border-slate-800" />
                  {onPlanInOrchestrator && (
                    <button
                      type="button"
                      onClick={() => {
                        setAgentMenuOpen(false);
                        const prompt = `Синтезировать автономный пайплайн DAG для файла ${activeTab.path}: проверить типизацию, AST зависимости и подготовить CAS-патч.`;
                        onPlanInOrchestrator(prompt);
                      }}
                      className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-slate-100 dark:hover:bg-slate-800 text-blue-600 dark:text-blue-400"
                    >
                      <Workflow className="w-3.5 h-3.5" />
                      Синтезировать DAG в Оркестраторе
                    </button>
                  )}
                  {onOpenCoderWithSnippet && (
                    <button
                      type="button"
                      onClick={() => {
                        setAgentMenuOpen(false);
                        onOpenCoderWithSnippet(activeTab.draftContent, activeTab.path);
                      }}
                      className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-slate-100 dark:hover:bg-slate-800 text-purple-600 dark:text-purple-400"
                    >
                      <Cpu className="w-3.5 h-3.5" />
                      AST Skeleton в Coder Economy
                    </button>
                  )}
                  {onOpenImpactLab && (
                    <button
                      type="button"
                      onClick={() => {
                        setAgentMenuOpen(false);
                        onOpenImpactLab(activeTab.path);
                      }}
                      className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-slate-100 dark:hover:bg-slate-800 text-amber-600 dark:text-amber-400"
                    >
                      <Search className="w-3.5 h-3.5" />
                      Проверить влияние в OmniQA Lab
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            disabled={!isDirty || saving}
            onClick={() => void handleSaveActive()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-40"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Сохраняю…' : 'Сохранить (Ctrl+S)'}
          </button>
        </div>
      </section>

      {notice && (
        <div
          role="status"
          className="px-4 py-2 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-700 dark:text-slate-200"
        >
          <span>{notice}</span>
          <button
            type="button"
            aria-label="Скрыть уведомление"
            onClick={() => setNotice(null)}
            className="text-slate-400 hover:text-slate-200"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {confirmDeletePath && (
        <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-300 dark:border-red-800 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-red-800 dark:text-red-200 font-mono">
            Удалить {confirmDeletePath}? Перед удалением будет создан CAS BLAKE3-бэкап.
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleDeleteFile(confirmDeletePath)}
              className="px-3 py-1 rounded bg-red-600 hover:bg-red-700 text-white font-medium"
            >
              Подтвердить удаление
            </button>
            <button
              type="button"
              onClick={() => setConfirmDeletePath(null)}
              className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300"
            >
              Отмена
            </button>
          </div>
        </div>
      )}

      {creatingFile && (
        <form
          onSubmit={(e) => void handleCreateNewFile(e)}
          className="p-3.5 rounded-lg bg-white dark:bg-[#111827] border border-blue-300 dark:border-blue-800 flex flex-wrap items-center gap-2"
        >
          <input
            type="text"
            value={newFilePath}
            onChange={(e) => setNewFilePath(e.target.value)}
            placeholder="src/utils/my_module.ts"
            className="flex-1 min-w-[220px] px-3 py-1.5 text-xs font-mono rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
          />
          <button
            type="submit"
            disabled={creatingBusy || !newFilePath.trim()}
            className="px-3 py-1.5 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium disabled:opacity-40"
          >
            Создать на диске
          </button>
          <button
            type="button"
            onClick={() => setCreatingFile(false)}
            className="px-2.5 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300"
          >
            Отмена
          </button>
        </form>
      )}

      {/* Main Split IDE Layout: Explorer/Search/Git (305px fixed on desktop) + Editor & Collapsible Runner */}
      <div className="flex flex-col lg:flex-row gap-3 items-stretch">
        {/* LEFT: 3-Mode Sidebar */}
        <aside className="w-full lg:w-[300px] xl:w-[320px] shrink-0 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col">
          {/* Sidebar Mode Switcher */}
          <div className="grid grid-cols-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0E131F] text-xs font-medium">
            <button
              type="button"
              onClick={() => setSidebarMode('files')}
              className={`py-2 px-2 flex items-center justify-center gap-1 border-b-2 transition-colors ${
                sidebarMode === 'files'
                  ? 'border-blue-600 text-blue-600 dark:text-blue-400 bg-white dark:bg-[#111827]'
                  : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <Folder className="w-3.5 h-3.5" />
              Файлы
            </button>
            <button
              type="button"
              onClick={() => setSidebarMode('search')}
              className={`py-2 px-2 flex items-center justify-center gap-1 border-b-2 transition-colors ${
                sidebarMode === 'search'
                  ? 'border-blue-600 text-blue-600 dark:text-blue-400 bg-white dark:bg-[#111827]'
                  : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <Search className="w-3.5 h-3.5" />
              Поиск
            </button>
            <button
              type="button"
              onClick={() => {
                setSidebarMode('git');
                void loadGitStatus();
              }}
              className={`py-2 px-2 flex items-center justify-center gap-1 border-b-2 transition-colors ${
                sidebarMode === 'git'
                  ? 'border-blue-600 text-blue-600 dark:text-blue-400 bg-white dark:bg-[#111827]'
                  : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <GitBranch className="w-3.5 h-3.5" />
              Git
            </button>
          </div>

          {/* MODE 1: File Explorer */}
          {sidebarMode === 'files' && (
            <>
              <div className="p-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center gap-1.5">
                <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <input
                  type="text"
                  value={treeFilter}
                  onChange={(e) => setTreeFilter(e.target.value)}
                  placeholder="Фильтр файлов..."
                  className="flex-1 min-w-0 bg-transparent text-xs text-slate-900 dark:text-slate-100 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => void loadTree()}
                  aria-label="Обновить дерево проекта"
                  className="p-1 rounded text-slate-400 hover:text-slate-900 dark:hover:text-white"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${treeLoading ? 'animate-spin' : ''}`} />
                </button>
              </div>
              <div className="max-h-[680px] overflow-y-auto py-1">
                {filteredTree.length === 0 ? (
                  <div className="p-3 text-xs text-slate-500">
                    {treeLoading ? 'Загрузка дерева файлов…' : 'Файлы не найдены.'}
                  </div>
                ) : (
                  renderTreeNodes(filteredTree)
                )}
              </div>
            </>
          )}

          {/* MODE 2: Project-Wide Code Search & Replace */}
          {sidebarMode === 'search' && (
            <div className="flex flex-col max-h-[640px]">
              <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-xs">
                <button
                  type="button"
                  onClick={() => setSearchTabMode('find')}
                  className={`flex-1 py-1 text-center font-medium rounded transition-colors ${
                    searchTabMode === 'find'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  Поиск
                </button>
                <button
                  type="button"
                  onClick={() => setSearchTabMode('replace')}
                  className={`flex-1 py-1 text-center font-medium rounded transition-colors ${
                    searchTabMode === 'replace'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  Замена во всех
                </button>
              </div>

              <form
                onSubmit={(e) => void handleProjectSearch(e)}
                className="p-2.5 border-b border-slate-200 dark:border-slate-800 space-y-2"
              >
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Искать (строка или регулярное выражение)..."
                  className="w-full px-2.5 py-1.5 rounded bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 font-mono text-xs text-slate-900 dark:text-slate-100"
                />

                {searchTabMode === 'replace' && (
                  <input
                    type="text"
                    value={replaceWith}
                    onChange={(e) => setReplaceWith(e.target.value)}
                    placeholder="Заменить на..."
                    className="w-full px-2.5 py-1.5 rounded bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 font-mono text-xs text-slate-900 dark:text-slate-100"
                  />
                )}

                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={searchSubDir}
                    onChange={(e) => setSearchSubDir(e.target.value)}
                    placeholder="Папка (напр. src)"
                    className="flex-1 min-w-0 px-2 py-1 rounded bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 font-mono text-[11px] text-slate-900 dark:text-slate-100"
                  />
                  <button
                    type="submit"
                    disabled={searchBusy || !searchQuery.trim()}
                    className="px-2.5 py-1 rounded bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium disabled:opacity-40"
                  >
                    {searchBusy ? '…' : 'Найти'}
                  </button>
                </div>

                {searchTabMode === 'replace' && (
                  <div className="space-y-2 pt-1 border-t border-slate-200 dark:border-slate-800/80">
                    <div className="flex items-center gap-3 text-[11px] text-slate-600 dark:text-slate-400">
                      <label className="flex items-center gap-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={replaceIsRegex}
                          onChange={(e) => setReplaceIsRegex(e.target.checked)}
                          className="rounded text-blue-600"
                        />
                        <span>.* Regex</span>
                      </label>
                      <label className="flex items-center gap-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={replaceCaseSensitive}
                          onChange={(e) => setReplaceCaseSensitive(e.target.checked)}
                          className="rounded text-blue-600"
                        />
                        <span>Aa Регистр</span>
                      </label>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={replaceBusy || !searchQuery.trim()}
                        onClick={() => void handleWorkspaceReplaceAll(true)}
                        className="flex-1 py-1 rounded border border-slate-300 dark:border-slate-700 text-[11px] font-medium text-slate-700 dark:text-slate-300 hover:border-blue-500 disabled:opacity-40"
                      >
                        Тест
                      </button>
                      <button
                        type="button"
                        disabled={replaceBusy || !searchQuery.trim()}
                        onClick={() => void handleWorkspaceReplaceAll(false)}
                        className="flex-1 py-1 rounded bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-medium disabled:opacity-40"
                      >
                        {replaceBusy ? 'Замена…' : 'Заменить все'}
                      </button>
                    </div>

                    {replaceResult && (
                      <div className="p-1.5 rounded bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-500/30 text-[11px] font-mono text-emerald-700 dark:text-emerald-300">
                        Файлов изменено: {replaceResult.filesChanged.length} · Бэкапов CAS: {replaceResult.backupsCreated.length}
                      </div>
                    )}
                  </div>
                )}
              </form>

              <div className="px-2.5 py-1.5 text-[11px] font-mono text-slate-500 border-b border-slate-200 dark:border-slate-800 tabular-nums">
                Найдено: {searchHits.length} {searchScanned > 0 ? `· проверено ${searchScanned} ф.` : ''}
              </div>
              <div className="flex-1 overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800">
                {searchHits.length === 0 ? (
                  <div className="p-3 text-xs text-slate-500">
                    Введите текст или регулярное выражение для поиска по репозиторию (rg).
                  </div>
                ) : (
                  searchHits.map((hit, idx) => (
                    <button
                      key={`${hit.file}:${hit.line}:${idx}`}
                      type="button"
                      onClick={() => void openFile(hit.file, hit.line)}
                      className="w-full px-2.5 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800/60 space-y-0.5"
                    >
                      <div className="flex items-center justify-between gap-2 font-mono text-[11px] text-blue-600 dark:text-blue-400">
                        <span className="truncate">{hit.file}</span>
                        <span className="shrink-0 tabular-nums text-slate-400">:{hit.line}</span>
                      </div>
                      <div className="font-mono text-[11px] text-slate-600 dark:text-slate-300 truncate">
                        {hit.text}
                      </div>
                    </button>
                  ))
                )}
              </div>
            </div>
          )}

          {/* MODE 3: Real Git Source Control (Stage / Unstage / Colored Diff / Commit) */}
          {sidebarMode === 'git' && (
            <div className="flex flex-col max-h-[640px]">
              <div className="p-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1.5 font-mono text-xs text-slate-800 dark:text-slate-200 truncate">
                  <button
                    type="button"
                    onClick={() => {
                      const next = !showBranches;
                      setShowBranches(next);
                      if (next) void loadBranches();
                    }}
                    title="Переключить или создать ветку Git"
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-900 hover:border-emerald-500 font-mono text-xs text-emerald-600 dark:text-emerald-400"
                  >
                    <GitBranch className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{gitStatus?.branch || 'загрузка…'}</span>
                    <ChevronDown className="w-3 h-3 text-slate-400" />
                  </button>
                  {typeof gitStatus?.stagedCount === 'number' && gitStatus.stagedCount > 0 && (
                    <span className="text-[10px] text-emerald-600 dark:text-emerald-400 shrink-0">
                      · staged {gitStatus.stagedCount}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleRunTypecheck()}
                    disabled={typecheckBusy}
                    title="Запустить быструю проверку типов TypeScript (tsc --noEmit)"
                    className="px-1.5 py-0.5 rounded text-[10px] font-mono border border-slate-300 dark:border-slate-700 text-cyan-600 dark:text-cyan-400 hover:border-cyan-500 disabled:opacity-40"
                  >
                    {typecheckBusy ? 'tsc…' : 'tsc'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void loadGitStatus()}
                    aria-label="Обновить статус Git"
                    className="p-1 rounded text-slate-400 hover:text-slate-900 dark:hover:text-white"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${gitLoading ? 'animate-spin' : ''}`} />
                  </button>
                </div>
              </div>

              {/* Isolated Git Worktrees Quickbar */}
              <div className="px-2.5 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B0F17] space-y-1.5 text-[11px]">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">
                    Worktrees ({ideWorktrees.length})
                  </span>
                  <button
                    type="button"
                    disabled={wtBusy}
                    onClick={() => void handleCreateIdeWorktree()}
                    className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-medium disabled:opacity-50"
                  >
                    {wtBusy ? 'Создаю…' : '+ Worktree'}
                  </button>
                </div>
                {ideWorktrees.length > 0 && (
                  <div className="space-y-1 max-h-20 overflow-y-auto font-mono text-[10px]">
                    {ideWorktrees.slice(0, 4).map((wt) => (
                      <div key={wt.slug} className="flex items-center justify-between gap-1 text-slate-600 dark:text-slate-400">
                        <span className="truncate text-emerald-600 dark:text-emerald-400">{wt.branch}</span>
                        <span className="shrink-0 text-[9px] text-slate-500">{wt.slug}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Branch switcher & creator drawer */}
              {showBranches && (
                <div className="p-2.5 bg-slate-100/90 dark:bg-[#080D1A] border-b border-slate-200 dark:border-slate-800 space-y-2 text-xs">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                    <span>Ветки Git</span>
                    <button
                      type="button"
                      onClick={() => setShowBranches(false)}
                      className="text-slate-400 hover:text-slate-200"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                  <div className="space-y-1 max-h-32 overflow-y-auto">
                    {branchesList.map((b) => {
                      const isCurrent = b === gitStatus?.branch;
                      return (
                        <div
                          key={b}
                          className="flex items-center justify-between gap-1 py-1 px-1.5 rounded bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-[11px] font-mono"
                        >
                          <span className={isCurrent ? 'text-emerald-500 font-bold' : 'text-slate-300'}>
                            {isCurrent ? '● ' : '  '}{b}
                          </span>
                          {!isCurrent && (
                            <button
                              type="button"
                              disabled={branchBusy}
                              onClick={() => void handleCheckoutBranch(b)}
                              className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 hover:bg-emerald-600 hover:text-white text-[10px] text-slate-600 dark:text-slate-300"
                            >
                              checkout
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (newBranchName.trim()) void handleCheckoutBranch(newBranchName.trim(), true);
                    }}
                    className="flex gap-1 pt-1"
                  >
                    <input
                      type="text"
                      value={newBranchName}
                      onChange={(e) => setNewBranchName(e.target.value)}
                      placeholder="Новая ветка (feat/my-patch)..."
                      className="flex-1 min-w-0 px-2 py-1 rounded bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 font-mono text-[11px] text-slate-900 dark:text-slate-100"
                    />
                    <button
                      type="submit"
                      disabled={branchBusy || !newBranchName.trim()}
                      className="px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-medium disabled:opacity-40 whitespace-nowrap"
                    >
                      + Создать
                    </button>
                  </form>
                </div>
              )}

              {/* Typecheck quick banner */}
              {typecheckResult && (
                <div
                  className={`p-2 border-b text-[11px] font-mono flex items-start justify-between gap-2 ${
                    typecheckResult.ok
                      ? 'bg-emerald-950/40 border-emerald-800/60 text-emerald-300'
                      : 'bg-rose-950/40 border-rose-800/60 text-rose-300'
                  }`}
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="font-semibold">{typecheckResult.summary}</div>
                    {typecheckResult.diagnostics.length > 0 && (
                      <div className="max-h-24 overflow-y-auto space-y-0.5 text-[10px] text-slate-300">
                        {typecheckResult.diagnostics.slice(0, 5).map((d, i) => (
                          <div key={i} className="truncate">{d}</div>
                        ))}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setTypecheckResult(null)}
                    className="text-slate-400 hover:text-white shrink-0"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              )}

              <div className="overflow-y-auto p-2.5 space-y-3 text-xs">
                {/* Commit Form */}
                {gitStatus && gitStatus.available && (
                  <form onSubmit={(e) => void handleGitCommit(e)} className="space-y-1.5">
                    <input
                      type="text"
                      value={gitCommitMsg}
                      onChange={(e) => setGitCommitMsg(e.target.value)}
                      placeholder="Сообщение коммита..."
                      className="w-full px-2.5 py-1.5 rounded bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-500"
                    />
                    <div className="flex items-center gap-1.5">
                      <button
                        type="submit"
                        disabled={gitBusy || !gitCommitMsg.trim() || (gitStatus.stagedCount ?? 0) === 0}
                        className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 px-2.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-medium disabled:opacity-40"
                      >
                        <GitCommitHorizontal className="w-3.5 h-3.5" />
                        Commit ({gitStatus.stagedCount ?? 0})
                      </button>
                      {(gitStatus.stagedCount ?? 0) > 0 && (
                        <button
                          type="button"
                          onClick={() => void handleInspectGitDiff(undefined, true)}
                          className="px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 text-[11px] text-slate-600 dark:text-slate-300 hover:border-cyan-500"
                        >
                          Staged
                        </button>
                      )}
                    </div>
                  </form>
                )}

                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">
                      Изменения ({gitStatus?.changedFiles.length ?? 0})
                    </span>
                    {gitStatus && gitStatus.changedFiles.length > 0 && (
                      <div className="flex items-center gap-1.5 text-[10px]">
                        <button
                          type="button"
                          disabled={gitBusy}
                          onClick={() => void handleGitStage()}
                          className="text-emerald-600 dark:text-emerald-400 hover:underline disabled:opacity-40"
                        >
                          + все
                        </button>
                        {(gitStatus.stagedCount ?? 0) > 0 && (
                          <button
                            type="button"
                            disabled={gitBusy}
                            onClick={() => void handleGitUnstage()}
                            className="text-amber-600 dark:text-amber-400 hover:underline disabled:opacity-40"
                          >
                            − все
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleInspectGitDiff(undefined, false)}
                          className="text-blue-600 dark:text-blue-400 hover:underline"
                        >
                          diff
                        </button>
                      </div>
                    )}
                  </div>
                  {!gitStatus || gitStatus.changedFiles.length === 0 ? (
                    <div className="text-[11px] text-slate-500">Рабочее дерево чистое.</div>
                  ) : (
                    <div className="space-y-1">
                      {gitStatus.changedFiles.map((f) => (
                        <div
                          key={`${f.status}-${f.path}`}
                          className="flex items-center justify-between gap-1 py-1 px-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800/60 font-mono text-[11px]"
                        >
                          <button
                            type="button"
                            onClick={() => void openFile(f.path)}
                            className="flex-1 min-w-0 text-left truncate text-slate-700 dark:text-slate-300"
                          >
                            <span
                              className={`mr-1.5 font-semibold ${
                                f.staged ? 'text-emerald-500' : 'text-amber-500'
                              }`}
                            >
                              {f.status}
                            </span>
                            {f.path}
                          </button>
                          <div className="flex items-center gap-0.5 shrink-0">
                            {f.unstaged !== false && (
                              <button
                                type="button"
                                disabled={gitBusy}
                                title="Добавить в индекс (git add)"
                                aria-label={`Stage ${f.path}`}
                                onClick={() => void handleGitStage([f.path])}
                                className="p-0.5 rounded text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/15 disabled:opacity-40"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            )}
                            {f.staged && (
                              <button
                                type="button"
                                disabled={gitBusy}
                                title="Убрать из индекса"
                                aria-label={`Unstage ${f.path}`}
                                onClick={() => void handleGitUnstage([f.path])}
                                className="p-0.5 rounded text-amber-600 dark:text-amber-400 hover:bg-amber-500/15 disabled:opacity-40"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => void handleInspectGitDiff(f.path, Boolean(f.staged && !f.unstaged))}
                              className="text-[10px] px-1 py-0.5 rounded border border-slate-300 dark:border-slate-700 text-slate-500 hover:text-blue-400 shrink-0"
                            >
                              diff
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {gitDiffPreview && (
                  <div className="rounded border border-slate-200 dark:border-slate-800 bg-[#070B14] overflow-hidden">
                    <div className="px-2 py-1 border-b border-slate-800 flex items-center justify-between text-[10px] font-mono text-slate-400">
                      <span className="truncate">
                        git diff {gitDiffPreview.staged ? '--cached ' : ''}: {gitDiffPreview.path}
                      </span>
                      <button
                        type="button"
                        onClick={() => setGitDiffPreview(null)}
                        className="text-slate-400 hover:text-white"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                    <div className="p-2 text-[10px] font-mono max-h-52 overflow-auto leading-relaxed">
                      {gitDiffPreview.diff.split('\n').map((line, idx) => {
                        const kind = classifyDiffLine(line);
                        const cls =
                          kind === 'add'
                            ? 'text-emerald-300 bg-emerald-950/50 px-1'
                            : kind === 'remove'
                              ? 'text-rose-300 bg-rose-950/50 px-1'
                              : kind === 'hunk'
                                ? 'text-cyan-400 px-1'
                                : kind === 'meta'
                                  ? 'text-slate-500 px-1'
                                  : 'text-slate-300 px-1';
                        return (
                          <div key={idx} className={`${cls} whitespace-pre-wrap break-words`}>
                            {line || ' '}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div>
                  <div className="font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Последние коммиты
                  </div>
                  {!gitStatus || gitStatus.recentCommits.length === 0 ? (
                    <div className="text-[11px] text-slate-500">История коммитов недоступна.</div>
                  ) : (
                    <div className="space-y-1.5">
                      {gitStatus.recentCommits.map((c) => (
                        <div
                          key={c.hash}
                          className="p-1.5 rounded bg-slate-50 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-800/80 space-y-0.5"
                        >
                          <div className="flex items-center justify-between font-mono text-[10px] text-slate-500">
                            <span className="text-blue-500">{c.hash}</span>
                            <div className="flex items-center gap-1.5">
                              <span>{c.when}</span>
                              <button
                                type="button"
                                onClick={() => void handleInspectCommitDiff(c.hash)}
                                className="px-1 py-0.5 rounded border border-slate-300 dark:border-slate-700 text-slate-400 hover:text-cyan-400 text-[9px] font-mono hover:border-cyan-500"
                              >
                                diff
                              </button>
                            </div>
                          </div>
                          <div className="text-[11px] text-slate-700 dark:text-slate-300 truncate">
                            {c.message}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </aside>

        {/* RIGHT: Multi-Tab Code Editor + Collapsible Live Runner */}
        <section className="flex-1 min-w-0 space-y-3">
          <div className="rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col">
            {/* Row 1: Open Editor Tabs Bar (dedicated horizontal scroll, zero overlap) */}
            <div className="flex items-center gap-1 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0E131F] px-2 pt-1.5 overflow-x-auto">
              {tabs.map((t) => {
                const selected = t.path === activeTab?.path;
                const tabDirty = t.draftContent !== t.savedContent;
                return (
                  <div
                    key={t.path}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-t-md border-t border-x text-xs font-mono shrink-0 ${
                      selected
                        ? 'bg-white dark:bg-[#111827] border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 font-medium'
                        : 'border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setActivePath(t.path);
                        setHighlightedLine(null);
                      }}
                      className="truncate max-w-[200px]"
                    >
                      {t.path.split('/').pop()}
                      {tabDirty ? ' *' : ''}
                    </button>
                    <button
                      type="button"
                      aria-label={`Закрыть ${t.path}`}
                      onClick={() => handleCloseTab(t.path)}
                      className="text-slate-400 hover:text-red-500"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                );
              })}
            </div>

            {/* Row 2: Active File Breadcrumb & Editor Controls Toolbar */}
            {activeTab && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-[11px] font-mono tabular-nums text-slate-500">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="truncate text-slate-700 dark:text-slate-300">{activeTab.path}</span>
                  <span>·</span>
                  <span className="shrink-0">{activeTab.lines} стр.</span>
                  <span className="hidden sm:inline">·</span>
                  <span className="hidden sm:inline shrink-0">{activeTab.blake3.slice(0, 10)}</span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setQuickOpenQuery('');
                      setQuickOpenIdx(0);
                      setQuickOpenVisible(true);
                      window.setTimeout(() => quickOpenInputRef.current?.focus(), 20);
                    }}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-blue-500"
                    title="Быстрый переход к файлу (Ctrl+P)"
                  >
                    <Search className="w-3 h-3" />
                    Ctrl+P
                  </button>
                  {activeTab.path.toLowerCase().endsWith('.md') && (
                    <button
                      type="button"
                      onClick={() => setEditorMode((m) => (m === 'preview' ? 'code' : 'preview'))}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border ${
                        editorMode === 'preview'
                          ? 'border-purple-500 bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300'
                          : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-purple-500'
                      }`}
                    >
                      <Eye className="w-3 h-3" />
                      {editorMode === 'preview' ? 'Редактор' : 'Предпросмотр'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setEditorMode((m) => (m === 'diff' ? 'code' : 'diff'))}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border ${
                      editorMode === 'diff'
                        ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                        : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-blue-500'
                    }`}
                  >
                    {editorMode === 'diff' ? <Code2 className="w-3 h-3" /> : <FileDiff className="w-3 h-3" />}
                    {editorMode === 'diff'
                      ? 'Код'
                      : isDirty
                        ? `Diff (+${inlineDiff.added}/-${inlineDiff.removed})`
                        : 'Diff'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowFindBar((v) => !v)}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border ${
                      showFindBar
                        ? 'border-blue-500 text-blue-600 dark:text-blue-400'
                        : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-blue-500'
                    }`}
                  >
                    <Replace className="w-3 h-3" />
                    Замена
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowSymbols((v) => !v)}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border ${
                      showSymbols
                        ? 'border-indigo-500 text-indigo-600 dark:text-indigo-400'
                        : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-indigo-500'
                    }`}
                  >
                    <ListTree className="w-3 h-3" />
                    Символы ({activeTab.symbols.length})
                  </button>
                  <button
                    type="button"
                    onClick={handleFormatActiveFile}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-emerald-500 hover:text-emerald-500"
                    title="Очистить пробелы и выровнять отступы"
                  >
                    <Code2 className="w-3 h-3 text-emerald-500" />
                    Форматировать
                  </button>
                  {isDirty && (
                    <button
                      type="button"
                      onClick={handleRevertUnsaved}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 text-amber-600 dark:text-amber-400 hover:border-amber-500"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Сбросить
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowAiBar((v) => !v)}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border ${
                      showAiBar
                        ? 'border-cyan-500 bg-cyan-50 dark:bg-cyan-950/40 text-cyan-700 dark:text-cyan-300'
                        : 'border-slate-300 dark:border-slate-700 text-cyan-700 dark:text-cyan-400 hover:border-cyan-500'
                    }`}
                  >
                    <Sparkles className="w-3 h-3" />
                    AI-правка
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowBackups((v) => !v)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-indigo-500"
                  >
                    <History className="w-3 h-3" />
                    Бэкапы ({activeTab.backups.length})
                  </button>
                </div>
              </div>
            )}

            {/* Inline Real AI Code Review & Surgical Patch Generator */}
            {showAiBar && activeTab && (
              <div className="px-3.5 py-2.5 border-b border-cyan-300/60 dark:border-cyan-800/70 bg-cyan-50/40 dark:bg-[#0B1320] space-y-2 text-xs">
                <form onSubmit={(e) => void handleRunAiReview(e)} className="flex flex-wrap items-center gap-2">
                  <Sparkles className="w-3.5 h-3.5 text-cyan-500 shrink-0" />
                  <input
                    type="text"
                    value={aiInstruction}
                    onChange={(e) => setAiInstruction(e.target.value)}
                    placeholder="Опишите правку (или оставьте пустым для авто-ревью файла)..."
                    className="flex-1 min-w-[200px] px-2.5 py-1.5 rounded bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-cyan-500"
                  />
                  <button
                    type="submit"
                    disabled={aiBusy}
                    className="px-3 py-1.5 rounded bg-cyan-600 hover:bg-cyan-700 text-white text-xs font-medium disabled:opacity-40 whitespace-nowrap"
                  >
                    {aiBusy ? 'Анализ…' : 'Сгенерировать патч'}
                  </button>
                  <button
                    type="button"
                    aria-label="Закрыть панель AI-правки"
                    onClick={() => setShowAiBar(false)}
                    className="text-slate-400 hover:text-slate-200"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </form>

                {aiResult && (
                  <div className="rounded border border-slate-200 dark:border-slate-800 bg-[#070B14] overflow-hidden">
                    <div className="px-2.5 py-1.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
                      <span className="text-slate-200 truncate">
                        {aiResult.noChanges
                          ? `Без изменений · ${aiResult.durationMs} мс`
                          : `${aiResult.title} (+${aiResult.addedLines}/-${aiResult.removedLines}) · ${aiResult.durationMs} мс`}
                      </span>
                      {!aiResult.noChanges && (
                        <div className="flex items-center gap-1.5 shrink-0 font-sans">
                          <button
                            type="button"
                            onClick={handleApplyAiPatchToBuffer}
                            className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-medium"
                          >
                            В буфер редактора
                          </button>
                          <button
                            type="button"
                            disabled={sendingDiff}
                            onClick={() => void handleSendAiPatchToAgent()}
                            className="px-2 py-0.5 rounded bg-blue-600 hover:bg-blue-700 text-white text-[10px] font-medium disabled:opacity-40"
                          >
                            В Diff агента
                          </button>
                        </div>
                      )}
                    </div>
                    {aiResult.reason && (
                      <div className="px-2.5 py-1.5 text-[11px] text-slate-300 border-b border-slate-800/70">
                        {aiResult.reason}
                      </div>
                    )}
                    {!aiResult.noChanges && aiResult.unifiedDiff && (
                      <div className="p-2 text-[10px] font-mono max-h-44 overflow-auto leading-relaxed">
                        {aiResult.unifiedDiff.split('\n').slice(0, 60).map((line, i) => {
                          const kind = classifyDiffLine(line);
                          const cls =
                            kind === 'add'
                              ? 'text-emerald-300 bg-emerald-950/50 px-1'
                              : kind === 'remove'
                                ? 'text-rose-300 bg-rose-950/50 px-1'
                                : kind === 'hunk'
                                  ? 'text-cyan-400 px-1'
                                  : kind === 'meta'
                                    ? 'text-slate-500 px-1'
                                    : 'text-slate-300 px-1';
                          return (
                            <div key={i} className={`${cls} whitespace-pre-wrap break-words`}>
                              {line || ' '}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* In-File Find & Replace Bar */}
            {showFindBar && activeTab && (
              <div className="px-3 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B101B] flex flex-wrap items-center gap-2 text-xs">
                <input
                  type="text"
                  value={findText}
                  onChange={(e) => setFindText(e.target.value)}
                  placeholder="Найти в файле..."
                  className="px-2.5 py-1 rounded bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 font-mono text-xs text-slate-900 dark:text-slate-100 w-44"
                />
                <input
                  type="text"
                  value={replaceText}
                  onChange={(e) => setReplaceText(e.target.value)}
                  placeholder="Заменить на..."
                  className="px-2.5 py-1 rounded bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 font-mono text-xs text-slate-900 dark:text-slate-100 w-44"
                />
                <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                  {findText ? `совпадений: ${findMatchCount}` : ''}
                </span>
                <button
                  type="button"
                  disabled={!findText || findMatchCount === 0}
                  onClick={() => handleReplaceInFile(false)}
                  className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 hover:border-blue-500 text-slate-700 dark:text-slate-200 disabled:opacity-40"
                >
                  Заменить
                </button>
                <button
                  type="button"
                  disabled={!findText || findMatchCount === 0}
                  onClick={() => handleReplaceInFile(true)}
                  className="px-2.5 py-1 rounded bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-40"
                >
                  Все
                </button>
                <button
                  type="button"
                  aria-label="Закрыть поиск по файлу"
                  onClick={() => setShowFindBar(false)}
                  className="ml-auto text-slate-400 hover:text-slate-200"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* AST Symbols Outline Drawer */}
            {showSymbols && activeTab && (
              <div className="px-3.5 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/70 space-y-1.5">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-300">
                  <span>Символы AST в {activeTab.path}</span>
                  <span className="font-mono text-[11px] font-normal text-slate-500">
                    {activeTab.language} · {activeTab.blake3.slice(0, 10)}
                  </span>
                </div>
                {activeTab.symbols.length === 0 ? (
                  <div className="text-xs text-slate-500">
                    В этом файле не обнаружено функций, классов или интерфейсов.
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto">
                    {activeTab.symbols.map((sym) => (
                      <button
                        key={`${sym.kind}-${sym.name}-${sym.line}`}
                        type="button"
                        onClick={() => jumpToLine(sym.line, activeTab.draftContent)}
                        className="inline-flex items-center gap-1.5 px-2 py-1 rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-indigo-500 font-mono text-[11px] text-slate-700 dark:text-slate-200"
                      >
                        <span className="text-[10px] text-indigo-500 uppercase">{sym.kind.slice(0, 3)}</span>
                        <span>{sym.name}</span>
                        <span className="text-[10px] text-slate-400 tabular-nums">:{sym.line}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* CAS Backups Drawer */}
            {showBackups && activeTab && (
              <div className="px-3.5 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/70 space-y-1.5">
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  История автоматических CAS-бэкапов для {activeTab.path}
                </div>
                {activeTab.backups.length === 0 ? (
                  <div className="text-xs text-slate-500">
                    Бэкапы создаются автоматически при каждом сохранении файла (Ctrl+S).
                  </div>
                ) : (
                  <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-md max-h-36 overflow-y-auto">
                    {activeTab.backups.map((b) => (
                      <div
                        key={b.backupId}
                        className="px-2.5 py-1.5 bg-white dark:bg-slate-950 flex items-center justify-between gap-2 text-[11px] font-mono"
                      >
                        <span className="truncate text-slate-600 dark:text-slate-300">
                          {new Date(b.createdAt).toLocaleString('ru-RU')} · +{b.addedLines}/-{b.removedLines} · {b.previousBlake3.slice(0, 8)}
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleRestoreBackup(b.backupId)}
                          className="px-2 py-0.5 rounded bg-amber-600 hover:bg-amber-700 text-white text-[10px] font-sans shrink-0"
                        >
                          Восстановить
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Editor Surface OR Live Inline Diff Surface */}
            {activeTab ? (
              editorMode === 'diff' ? (
                <div
                  className={`bg-[#0A0F1A] text-slate-100 ${
                    runnerExpanded ? 'h-[390px]' : 'h-[560px]'
                  } overflow-auto font-mono text-xs leading-6 transition-[height] duration-150`}
                >
                  {inlineDiff.lines.length === 0 ? (
                    <div className="h-full flex items-center justify-center text-slate-400">
                      Нет несохранённых изменений в {activeTab.path} по сравнению с диском.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-900/60">
                      {inlineDiff.lines.map((dl, idx) => (
                        <div
                          key={idx}
                          className={`flex px-3 ${
                            dl.type === 'add'
                              ? 'bg-emerald-950/50 text-emerald-200'
                              : dl.type === 'remove'
                                ? 'bg-red-950/50 text-red-200'
                                : 'text-slate-400'
                          }`}
                        >
                          <span className="w-10 shrink-0 text-right pr-2 select-none text-slate-500 tabular-nums">
                            {dl.oldLine ?? ''}
                          </span>
                          <span className="w-10 shrink-0 text-right pr-3 select-none text-slate-500 tabular-nums">
                            {dl.newLine ?? ''}
                          </span>
                          <span className="w-4 shrink-0 select-none">
                            {dl.type === 'add' ? '+' : dl.type === 'remove' ? '-' : ' '}
                          </span>
                          <span className="whitespace-pre flex-1">{dl.text}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : editorMode === 'preview' ? (
                <div
                  className={`bg-white dark:bg-[#0A0F1A] text-slate-800 dark:text-slate-100 ${
                    runnerExpanded ? 'h-[390px]' : 'h-[560px]'
                  } overflow-auto p-6 space-y-2 text-sm leading-relaxed transition-[height] duration-150`}
                >
                  {activeTab.draftContent.split('\n').map((line, idx) => {
                    const trimmed = line.trim();
                    if (!trimmed) return <div key={idx} className="h-2" />;
                    if (trimmed.startsWith('### ')) {
                      return <h3 key={idx} className="text-base font-bold pt-2 text-slate-900 dark:text-slate-100">{trimmed.slice(4)}</h3>;
                    }
                    if (trimmed.startsWith('## ')) {
                      return <h2 key={idx} className="text-lg font-bold pt-3 pb-1 border-b border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100">{trimmed.slice(3)}</h2>;
                    }
                    if (trimmed.startsWith('# ')) {
                      return <h1 key={idx} className="text-2xl font-bold pb-2 border-b border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-50">{trimmed.slice(2)}</h1>;
                    }
                    if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
                      return <div key={idx} className="pl-4 flex gap-2"><span className="text-blue-500">•</span><span>{trimmed.slice(2)}</span></div>;
                    }
                    if (trimmed.startsWith('```')) {
                      return <div key={idx} className="text-[11px] font-mono text-slate-400 border-t border-slate-800 pt-1">{trimmed}</div>;
                    }
                    return <p key={idx} className="text-slate-700 dark:text-slate-300 whitespace-pre-wrap">{line}</p>;
                  })}
                </div>
              ) : (
                <div
                  className={`flex bg-[#0A0F1A] text-slate-100 ${
                    runnerExpanded ? 'h-[390px]' : 'h-[560px]'
                  } overflow-hidden font-mono text-[12.5px] leading-6 transition-[height] duration-150`}
                >
                  <div
                    ref={gutterRef}
                    aria-hidden="true"
                    className="w-12 shrink-0 py-3 pr-2.5 text-right text-slate-500 bg-[#080C14] border-r border-slate-800/80 select-none overflow-hidden tabular-nums"
                  >
                    {Array.from({ length: lineCount }, (_, idx) => {
                      const ln = idx + 1;
                      const isActiveLn = cursorPos.line === ln || highlightedLine === ln;
                      return (
                        <div
                          key={idx}
                          className={isActiveLn ? 'text-blue-400 font-bold' : undefined}
                        >
                          {ln}
                        </div>
                      );
                    })}
                  </div>
                  <div className="relative flex-1 min-w-0 overflow-hidden">
                    <div
                      ref={highlightRef}
                      aria-hidden="true"
                      className="absolute inset-0 p-3 pointer-events-none overflow-hidden whitespace-pre select-none"
                    >
                      {highlightedLines.map((segs, idx) => {
                        const ln = idx + 1;
                        const isActiveLn = cursorPos.line === ln || highlightedLine === ln;
                        return (
                          <div
                            key={idx}
                            className={`min-h-6 ${isActiveLn ? 'bg-slate-800/45 -mx-3 px-3' : ''}`}
                          >
                            {segs.map((seg, si) => (
                              <span key={si} className={seg.cls}>
                                {seg.text}
                              </span>
                            ))}
                          </div>
                        );
                      })}
                    </div>
                    <textarea
                      ref={textareaRef}
                      aria-label={`Редактор файла ${activeTab.path}`}
                      spellCheck={false}
                      value={activeTab.draftContent}
                      onChange={(e) => {
                        handleDraftChange(e.target.value);
                        updateCursorMetrics(e.currentTarget);
                      }}
                      onClick={(e) => updateCursorMetrics(e.currentTarget)}
                      onKeyUp={(e) => updateCursorMetrics(e.currentTarget)}
                      onKeyDown={(e) => {
                        if (e.key === 'Tab') {
                          e.preventDefault();
                          const ta = e.currentTarget;
                          const s = ta.selectionStart;
                          const end = ta.selectionEnd;
                          const nextVal =
                            activeTab.draftContent.slice(0, s) + '  ' + activeTab.draftContent.slice(end);
                          handleDraftChange(nextVal);
                          window.requestAnimationFrame(() => {
                            ta.setSelectionRange(s + 2, s + 2);
                            updateCursorMetrics(ta);
                          });
                        }
                      }}
                      onScroll={(e) => {
                        const st = e.currentTarget.scrollTop;
                        const sl = e.currentTarget.scrollLeft;
                        if (gutterRef.current) gutterRef.current.scrollTop = st;
                        if (highlightRef.current) {
                          highlightRef.current.scrollTop = st;
                          highlightRef.current.scrollLeft = sl;
                        }
                      }}
                      className="relative z-10 w-full h-full p-3 bg-transparent text-transparent caret-blue-400 selection:bg-blue-500/30 resize-none focus:outline-none overflow-auto whitespace-pre"
                    />
                  </div>
                </div>
              )
            ) : (
              <div className="h-[480px] flex items-center justify-center text-xs text-slate-500">
                Выберите любой файл из дерева проекта слева для редактирования.
              </div>
            )}

            {/* Editor Status Strip */}
            {activeTab && (
              <div className="px-3 py-1 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F17] flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-slate-500">
                <div className="flex flex-wrap items-center gap-3">
                  <span>Ln {cursorPos.line}, Col {cursorPos.col}</span>
                  <span>{activeTab.language}</span>
                  <span>UTF-8</span>
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">|</span>
                  <span>{activeBufferMetrics.lines.toLocaleString('ru-RU')} стр</span>
                  <span>{activeBufferMetrics.words.toLocaleString('ru-RU')} сл</span>
                  <span>~{activeBufferMetrics.estTokens.toLocaleString('ru-RU')} ток</span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span>{activeBufferMetrics.bytes.toLocaleString('ru-RU')} Б</span>
                  {isDirty && <span className="text-amber-500 font-semibold">● Изменён</span>}
                  <button
                    type="button"
                    onClick={() => void handleCopyActiveBuffer()}
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-slate-300 dark:border-slate-700 font-sans text-[10px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-800"
                    title="Скопировать содержимое активного файла"
                  >
                    {copiedBuffer ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                    {copiedBuffer ? 'Скопировано' : 'Копировать'}
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadActiveBuffer}
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-slate-300 dark:border-slate-700 font-sans text-[10px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-800"
                    title="Скачать текущий буфер файла"
                  >
                    <Download className="w-3 h-3" />
                    Скачать
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Collapsible Real Live Build, Typecheck & Test Runner Console */}
          <div className="rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="px-3.5 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0E131F] flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={() => setRunnerExpanded((v) => !v)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100 hover:text-blue-600 dark:hover:text-blue-400"
                >
                  <Terminal className="w-3.5 h-3.5 text-emerald-500" />
                  Live Runner
                  {runnerExpanded ? (
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                  ) : (
                    <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
                  )}
                </button>
                {lastRunnerLog && (
                  <span
                    className={`font-mono text-[10px] tabular-nums px-1.5 py-0.5 rounded border ${
                      lastRunnerLog.ok
                        ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                        : 'border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400'
                    }`}
                  >
                    {lastRunnerLog.command}: {lastRunnerLog.ok ? 'OK' : `ERR ${lastRunnerLog.exitCode}`} · {lastRunnerLog.durationMs} мс
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  disabled={typecheckBusy}
                  onClick={() => void handleRunTypecheck()}
                  className="px-2 py-0.5 rounded border border-blue-500/40 bg-blue-500/10 font-mono text-[11px] text-blue-700 dark:text-blue-300 hover:bg-blue-500/20 disabled:opacity-40"
                >
                  {typecheckBusy ? 'tsc…' : 'tsc'}
                </button>
                {PRESET_RUN_COMMANDS.slice(0, 4).map((p) => (
                  <button
                    key={p.cmd}
                    type="button"
                    title={p.desc}
                    disabled={runnerBusy}
                    onClick={() => void handleRunCommand(p.cmd)}
                    className="px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-[11px] text-slate-700 dark:text-slate-300 hover:border-emerald-500 disabled:opacity-40"
                  >
                    {p.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setRunnerExpanded((v) => !v)}
                  className="px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 text-[11px] text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                >
                  {runnerExpanded ? 'Свернуть' : 'Терминал'}
                </button>
              </div>
            </div>

            {runnerExpanded && (
              <>
                {typecheckResult && (
                  <div
                    className={`mx-3 mt-2.5 p-2.5 rounded-md border text-xs font-mono space-y-1.5 ${
                      typecheckResult.ok
                        ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-200'
                        : 'bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-900 text-red-800 dark:text-red-200'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold">{typecheckResult.summary}</span>
                      <button
                        type="button"
                        onClick={() => setTypecheckResult(null)}
                        className="text-[11px] opacity-70 hover:opacity-100"
                      >
                        Скрыть
                      </button>
                    </div>
                    {typecheckResult.diagnostics.length > 0 && (
                      <div className="space-y-1 max-h-28 overflow-y-auto">
                        {extractTscDiagnosticLinks(typecheckResult.diagnostics).map((dl, idx) => (
                          <div key={idx} className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="truncate">{dl.raw}</span>
                            {dl.file && (
                              <button
                                type="button"
                                onClick={() => void openFile(dl.file!, dl.line)}
                                className="px-1.5 py-0.5 rounded bg-blue-600 text-white shrink-0 hover:bg-blue-700"
                              >
                                ↗ {dl.file}:{dl.line}
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                <div className="p-3 space-y-2.5">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void handleRunCommand();
                    }}
                    className="flex gap-2"
                  >
                    <input
                      type="text"
                      value={runnerCmd}
                      onChange={(e) => setRunnerCmd(e.target.value)}
                      placeholder="npm run lint, npm test, rg <запрос>, gitleaks src..."
                      className="flex-1 min-w-0 px-3 py-1.5 rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 font-mono text-xs text-slate-900 dark:text-slate-100"
                    />
                    <button
                      type="submit"
                      disabled={runnerBusy || !runnerCmd.trim()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium disabled:opacity-40"
                    >
                      <Play className="w-3.5 h-3.5" />
                      {runnerBusy ? 'Выполняю…' : 'Запустить'}
                    </button>
                  </form>

                  <div className="p-3 rounded-md bg-[#060911] border border-slate-800 font-mono text-[11px] max-h-52 overflow-y-auto space-y-2.5">
                    {runnerLogs.length === 0 ? (
                      <div className="text-slate-500">
                        Нажмите «npm run lint», «npm test» или введите команду выше — вывод реального процесса появится здесь.
                      </div>
                    ) : (
                      runnerLogs.map((log) => {
                        const links = extractDiagnosticLinks(`${log.stdout}\n${log.stderr}`, 8);
                        return (
                          <div key={log.id} className="space-y-1.5 pb-2 border-b border-slate-800/80 last:border-0">
                            <div className="flex flex-wrap items-center justify-between gap-2 text-[10px]">
                              <span className="text-emerald-400">$ {log.command}</span>
                              <div className="flex items-center gap-2">
                                <span className={log.ok ? 'text-emerald-400 tabular-nums' : 'text-red-400 tabular-nums'}>
                                  {log.ok ? 'OK' : `FAIL (${log.exitCode})`} · {log.durationMs} мс · {log.ts}
                                </span>
                                {!log.ok && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const targetFile = links[0]?.file || activeTab?.path || 'package.json';
                                      const snippet = `Исправь ошибку команды \`${log.command}\` (exit ${log.exitCode}):\n${(log.stderr || log.stdout).slice(0, 600)}`;
                                      void navigator.clipboard?.writeText(snippet).catch(() => {});
                                      setNotice(`Файл ${targetFile} и контекст ошибки переданы агенту.`);
                                      void onSendFileToAgent(targetFile);
                                    }}
                                    className="px-2 py-0.5 rounded bg-amber-600 hover:bg-amber-700 text-white font-sans font-medium text-[10px]"
                                  >
                                    Агенту на фикс
                                  </button>
                                )}
                              </div>
                            </div>
                            {links.length > 0 && (
                              <div className="flex flex-wrap gap-1">
                                {links.map((lk) => (
                                  <button
                                    key={lk.label}
                                    type="button"
                                    onClick={() => void openFile(lk.file, lk.line)}
                                    className="px-1.5 py-0.5 rounded bg-blue-950/70 border border-blue-800/80 text-blue-300 hover:bg-blue-900 text-[10px]"
                                  >
                                    ↗ {lk.label}
                                  </button>
                                ))}
                              </div>
                            )}
                            {log.stdout && (
                              <pre className="whitespace-pre-wrap break-words text-slate-200 leading-relaxed">
                                {log.stdout}
                              </pre>
                            )}
                            {log.stderr && (
                              <pre className="whitespace-pre-wrap break-words text-amber-300 leading-relaxed">
                                {log.stderr}
                              </pre>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
        </section>
      </div>
      {/* Quick-Open File Palette Modal (Ctrl+P) */}
      {quickOpenVisible && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-start justify-center pt-20 p-4"
          onClick={() => setQuickOpenVisible(false)}
        >
          <div
            role="dialog"
            aria-label="Быстрый переход к файлу"
            className="w-full max-w-xl rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 px-3 py-2.5 border-b border-slate-200 dark:border-slate-800">
              <Search className="w-4 h-4 text-slate-400" />
              <input
                ref={quickOpenInputRef}
                type="text"
                value={quickOpenQuery}
                onChange={(e) => {
                  setQuickOpenQuery(e.target.value);
                  setQuickOpenIdx(0);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setQuickOpenIdx((i) => Math.min(Math.max(0, quickOpenMatches.length - 1), i + 1));
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setQuickOpenIdx((i) => Math.max(0, i - 1));
                  } else if (e.key === 'Enter' && quickOpenMatches[quickOpenIdx]) {
                    e.preventDefault();
                    const pick = quickOpenMatches[quickOpenIdx];
                    setQuickOpenVisible(false);
                    void openFile(pick);
                  } else if (e.key === 'Escape') {
                    setQuickOpenVisible(false);
                  }
                }}
                placeholder="Имя или путь файла (напр. qa_generators, server.ts)..."
                aria-label="Поиск файла для быстрого открытия"
                className="flex-1 bg-transparent text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setQuickOpenVisible(false)}
                className="p-1 rounded text-slate-400 hover:text-slate-200"
                aria-label="Закрыть быстрый переход"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/70">
              {quickOpenMatches.length === 0 ? (
                <div className="px-4 py-6 text-center text-xs text-slate-500">
                  Файлы не найдены по запросу «{quickOpenQuery}»
                </div>
              ) : (
                quickOpenMatches.map((fp, idx) => (
                  <button
                    key={fp}
                    type="button"
                    onClick={() => {
                      setQuickOpenVisible(false);
                      void openFile(fp);
                    }}
                    className={`w-full px-3.5 py-2 text-left text-xs font-mono flex items-center gap-2 transition-colors ${
                      idx === quickOpenIdx
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    <FileCode2 className="w-3.5 h-3.5 shrink-0 opacity-75" />
                    <span className="truncate">{fp}</span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
