import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  AtSign,
  Bookmark,
  BookmarkPlus,
  Bot,
  Brain,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  Cpu,
  Download,
  Eraser,
  FileCode2,
  FileDiff,
  FileText,
  GitFork,
  History,
  Layers,
  ListPlus,
  ListTodo,
  Minimize2,
  MoreHorizontal,
  PanelLeft,
  PanelRight,
  PauseCircle,
  Pencil,
  Pin,
  Play,
  Plug,
  Plus,
  QrCode,
  Radio,
  Redo2,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Square,
  SquareCheck,
  Terminal,
  Trash2,
  Undo2,
  Upload,
  Video,
  Wifi,
  WifiOff,
  Workflow,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import { apiGet, apiPost, apiPut, type OmniAppState } from '../api/client';
import {
  useRemoteBridge,
  type ExecutionMode,
  type MobilePersona,
  type PermissionPolicy,
  type ReasoningEffort,
  type RemoteCoderKind,
  type SessionToolCallTrace,
  type WorkspaceFileChoice,
  type WorkspaceRecentFile,
} from '../hooks/useRemoteBridge';
import { SLASH_COMMAND_CATALOG, type SlashCommandSpec } from '../engine/mobile_control_helpers';
import {
  createDefaultPermissionRules,
  extractThinkingBlock,
  filterPrimaryAndSubagentSessions,
  type SessionPermissionRule,
  type SubagentRole,
} from '../engine/agent_client_helpers';
import { AgentMarkdown } from './shared/AgentMarkdown';
import { CoderConnectionPanel } from './CoderConnectionPanel';
import { AgentWatchersPanel } from './AgentWatchersPanel';
import { AgentBroadcastPanel } from './AgentBroadcastPanel';
import { AgentSubagentsPermissionsPanel } from './AgentSubagentsPermissionsPanel';
import { AgentPowerSuitePanel, type PowerPanelSection } from './AgentPowerSuitePanel';

interface AgentsControlViewProps {
  state: OmniAppState;
  onRefresh: () => Promise<void>;
  onOpenMobileClient: (persona: MobilePersona) => void;
  onNavigateTab: (tab: string) => void;
  onPlanInOrchestrator?: (prompt: string) => void;
  onOpenFileInIde?: (filePath: string) => void;
  initialSessionId?: string;
  initialAttachFile?: string;
  onConsumeAttachFile?: () => void;
}

type InspectorTab = 'plan' | 'diff' | 'skills' | 'subagents' | 'mesh' | 'hitl' | 'pty';

const CODERS: Array<{ id: RemoteCoderKind; label: string; defaultModel: string }> = [
  { id: 'antigravity', label: 'Antigravity', defaultModel: 'gemini-3.1-pro' },
  { id: 'opencode', label: 'OpenCode', defaultModel: 'deepseek-r1' },
  { id: 'claude_code', label: 'Claude Code', defaultModel: 'claude-sonnet-4-6' },
  { id: 'omnicoder', label: 'OmniCoder', defaultModel: 'qwen3-coder-30b' },
  { id: 'cursor', label: 'Cursor', defaultModel: 'claude-sonnet-4-6' },
  { id: 'codex', label: 'Codex CLI', defaultModel: 'gpt-5.3-codex' },
];

const EXECUTION_MODES: Array<{ id: ExecutionMode; label: string; hint: string }> = [
  { id: 'plan', label: 'Plan', hint: 'Сначала пошаговый план и чек-лист без изменения файлов' },
  { id: 'agent', label: 'Agent', hint: 'Выполнение с инструментами, @файлами и чекпоинтами' },
  { id: 'auto', label: 'Auto', hint: 'Автономный многошаговый режим с защитой DCG' },
  { id: 'ask', label: 'Ask', hint: 'Вопросы по кодовой базе и @файлам (только чтение)' },
];

const EFFORT_OPTIONS: Array<{ id: ReasoningEffort; label: string }> = [
  { id: 'low', label: 'Низк.' },
  { id: 'medium', label: 'Средн.' },
  { id: 'high', label: 'Макс.' },
];

const POLICY_OPTIONS: Array<{ id: PermissionPolicy; label: string }> = [
  { id: 'ask_hitl', label: 'HITL-контроль' },
  { id: 'auto_read', label: 'Авто-чтение' },
  { id: 'read_only', label: 'Только чтение' },
];

const QUICK_FILES = [
  'package.json',
  'src/App.tsx',
  'server/remoteBridgeServer.ts',
  'src/engine/remote_agent_bridge.ts',
];

function formatTokens(n: number): string {
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return String(n);
}

function extractFilePaths(text: string): string[] {
  const matches = text.match(/(?:src|server|crates|public)\/[A-Za-z0-9_./-]+\.[A-Za-z0-9]+/g) ?? [];
  return Array.from(new Set(matches)).slice(0, 4);
}

export const AgentsControlView: React.FC<AgentsControlViewProps> = ({
  state,
  onRefresh,
  onOpenMobileClient,
  onNavigateTab,
  onPlanInOrchestrator,
  onOpenFileInIde,
  initialSessionId,
  initialAttachFile,
  onConsumeAttachFile,
}) => {
  const [workspaceMode, setWorkspaceMode] = useState<MobilePersona>('antigravity_mobile');
  const [coderFilter, setCoderFilter] = useState<RemoteCoderKind | 'all'>('all');
  const [sessionSearchQuery, setSessionSearchQuery] = useState('');
  const [showArchivedSessions, setShowArchivedSessions] = useState(false);
  const [showSubagents, setShowSubagents] = useState(false);
  const [selectedSessionId, setSelectedSessionId] = useState<string>(initialSessionId ?? '');
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('plan');
  const [showSessionsRail, setShowSessionsRail] = useState(true);
  const [showInspectorRail, setShowInspectorRail] = useState(true);
  const [topToolsMenuOpen, setTopToolsMenuOpen] = useState(false);

  // Prompt & session composer
  const [promptInput, setPromptInput] = useState('');
  const [sending, setSending] = useState(false);
  const [expandedToolIds, setExpandedToolIds] = useState<Record<string, boolean>>({});
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [editMessageDraft, setEditMessageDraft] = useState('');
  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null);
  const [undoRedoBusy, setUndoRedoBusy] = useState(false);

  // @file context picker
  const [filePickerOpen, setFilePickerOpen] = useState(false);
  const [fileSearchQuery, setFileSearchQuery] = useState('');
  const [fileSearchResults, setFileSearchResults] = useState<WorkspaceFileChoice[]>([]);
  const [fileSearchBusy, setFileSearchBusy] = useState(false);

  // New session inline drawer
  const [creatingNew, setCreatingNew] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newCoder, setNewCoder] = useState<RemoteCoderKind>('antigravity');
  const [newMode, setNewMode] = useState<ExecutionMode>('agent');

  // Plan / Todos tab
  const [newTodoTitle, setNewTodoTitle] = useState('');
  const [runningTodoId, setRunningTodoId] = useState<string | null>(null);

  // Diff & Rewind tab
  const [diffFilePath, setDiffFilePath] = useState('package.json');
  const [diffDraftContent, setDiffDraftContent] = useState('');
  const [diffOriginalLoaded, setDiffOriginalLoaded] = useState<string | null>(null);
  const [diffTitle, setDiffTitle] = useState('');
  const [diffBusy, setDiffBusy] = useState(false);
  const [aiDiffInstruction, setAiDiffInstruction] = useState('');
  const [aiDiffBusy, setAiDiffBusy] = useState(false);
  const [checkpointLabel, setCheckpointLabel] = useState('');

  // Skills, Rules & Macros
  const [skillsQuery, setSkillsQuery] = useState('');
  const [rulesDraft, setRulesDraft] = useState('');
  const [rulesSaving, setRulesSaving] = useState(false);
  const [macroCmd, setMacroCmd] = useState('');
  const [macroTitle, setMacroTitle] = useState('');
  const [macroPrompt, setMacroPrompt] = useState('');
  const [macroBusy, setMacroBusy] = useState(false);

  // Live SKILL.md Inspector & MCP Tool Tester
  const [inspectingSkillId, setInspectingSkillId] = useState<string | null>(null);
  const [skillDocContent, setSkillDocContent] = useState('');
  const [skillDocMeta, setSkillDocMeta] = useState<{ dirRel: string; blake3: string; tokensEst: number } | null>(null);
  const [skillDocLoading, setSkillDocLoading] = useState(false);
  const [skillDocSaving, setSkillDocSaving] = useState(false);
  const [testingMcpId, setTestingMcpId] = useState<string | null>(null);
  const [mcpTestResult, setMcpTestResult] = useState<{
    serverId: string;
    tool: string;
    ok: boolean;
    output: string;
    blake3?: string;
  } | null>(null);

  // Inline session rename & Multi-agent broadcast
  const [renamingSession, setRenamingSession] = useState(false);
  const [renameDraft, setRenameDraft] = useState('');
  const [moreActionsOpen, setMoreActionsOpen] = useState(false);
  const [broadcastOpen, setBroadcastOpen] = useState(false);
  const [connectPanelOpen, setConnectPanelOpen] = useState(false);
  const [broadcastTargets, setBroadcastTargets] = useState<string[]>([]);
  const [broadcastPromptText, setBroadcastPromptText] = useState('');
  const [broadcastBusy, setBroadcastBusy] = useState(false);

  // Multi-Agent Consensus Arena state
  const [consensusArenaOpen, setConsensusArenaOpen] = useState(false);
  const [consensusCoderA, setConsensusCoderA] = useState<RemoteCoderKind>('claude_code');
  const [consensusCoderB, setConsensusCoderB] = useState<RemoteCoderKind>('antigravity');
  const [consensusPrompt, setConsensusPrompt] = useState('Проверить CAS BLAKE3 целостность и устранить утечку памяти в буфере');
  const [consensusBusy, setConsensusBusy] = useState(false);
  const [consensusErr, setConsensusErr] = useState<string | null>(null);
  const [consensusResult, setConsensusResult] = useState<{
    agreementScore: number;
    sharedKeywords: string[];
    coderAProposal: string;
    coderBProposal: string;
    synthesizedPatch: string;
    unifiedRationale: string;
    matchedFiles: string[];
    blake3: string;
    mode: 'live_llm' | 'workspace_static_analysis';
  } | null>(null);

  // Agent Power Suite panel (search, prompt templates, analytics, compare, guardrails, bookmarks, batch)
  const [powerPanelOpen, setPowerPanelOpen] = useState(false);
  const [powerPanelSection, setPowerPanelSection] = useState<PowerPanelSection>('search');
  const [bookmarksVersion, setBookmarksVersion] = useState(0);

  // Recent workspace files (Diff tab)
  const [recentFiles, setRecentFiles] = useState<WorkspaceRecentFile[]>([]);
  const [recentLoading, setRecentLoading] = useState(false);

  // PTY & Files tab
  const [ptyCmd, setPtyCmd] = useState('rg blake3Hex');
  const [ptyBusy, setPtyBusy] = useState(false);
  const [filePathInput, setFilePathInput] = useState('src/engine/remote_agent_bridge.ts');
  const [filePeekData, setFilePeekData] = useState<{
    file: string;
    totalLines: number;
    numberedPreview: string;
  } | null>(null);
  const [filePeekErr, setFilePeekErr] = useState<string | null>(null);
  const [filePeekBusy, setFilePeekBusy] = useState(false);

  // Git Worktree, Task Sub-Router & Spend Cap, Two-Way P2P Handoff (Mesh tab)
  const [worktreeBranchInput, setWorktreeBranchInput] = useState('');
  const [worktreeDiffText, setWorktreeDiffText] = useState<string | null>(null);
  const [worktreeStatusShort, setWorktreeStatusShort] = useState<string>('');
  const [worktreeNeedsGitInit, setWorktreeNeedsGitInit] = useState(false);
  const [worktreeBusy, setWorktreeBusy] = useState(false);
  const [spendCapDraft, setSpendCapDraft] = useState('0');
  const [budgetBusy, setBudgetBusy] = useState(false);
  const [p2pTargetId, setP2pTargetId] = useState('');
  const [p2pPrompt, setP2pPrompt] = useState('');
  const [p2pMaxHops, setP2pMaxHops] = useState(4);
  const [p2pAutoExec, setP2pAutoExec] = useState(true);
  const [p2pBusy, setP2pBusy] = useState(false);
  const [p2pLoading, setP2pLoading] = useState(false);
  const [p2pChannels, setP2pChannels] = useState<
    Array<{
      id: string;
      pairKey: string;
      sessionA: string;
      sessionB: string;
      maxHops: number;
      updatedAt: string;
      messages: Array<{
        id: string;
        fromSessionId: string;
        fromCoder: string;
        toSessionId: string;
        toCoder: string;
        prompt: string;
        replyExcerpt?: string;
        hopIndex: number;
        maxHops: number;
        loopBlocked: boolean;
        status: string;
        createdAt: string;
        blake3Proof: string;
      }>;
    }>
  >([]);

  // Competitive Best-of-N Swarm Race (Mesh tab)
  const [raceSessionIds, setRaceSessionIds] = useState<string[]>([]);
  const [racePrompt, setRacePrompt] = useState('Проанализируй архитектуру проекта и предложи 3 приоритетных улучшения производительности и безопасности.');
  const [raceIsolateWt, setRaceIsolateWt] = useState(false);
  const [raceBusy, setRaceBusy] = useState(false);
  const [racePromoting, setRacePromoting] = useState(false);
  const [raceResult, setRaceResult] = useState<{
    raceId: string;
    totalContenders: number;
    succeededCount: number;
    winnerSessionId: string | null;
    winnerCoder: string | null;
    winnerTitle: string | null;
    winnerScore: number;
    marginVsRunnerUp: number;
    blake3: string;
    contenders: Array<{
      rank: number;
      sessionId: string;
      sessionTitle: string;
      coder: string;
      model: string;
      ok: boolean;
      score: number;
      isWinner: boolean;
      scoreBreakdown: string;
      reply: string;
      replyPreview: string;
      latencyMs: number;
      toolCallsCount: number;
      backendUsed: string;
      worktreeBranch?: string;
      error?: string;
    }>;
  } | null>(null);

  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [slashFocusIdx, setSlashFocusIdx] = useState(0);
  const [slashDismissed, setSlashDismissed] = useState(false);
  const promptInputRef = useRef<HTMLInputElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const bridge = useRemoteBridge({
    persona: workspaceMode,
    autoConnectWs: true,
    onHitlUpdated: () => {
      void onRefresh();
    },
  });

  useEffect(() => {
    if (initialSessionId && bridge.sessions.some((s) => s.id === initialSessionId)) {
      setSelectedSessionId(initialSessionId);
    }
  }, [initialSessionId, bridge.sessions]);

  useEffect(() => {
    if (!bridge.sessions.length) return;
    if (!selectedSessionId || !bridge.sessions.some((s) => s.id === selectedSessionId)) {
      setSelectedSessionId(bridge.sessions[0].id);
    }
  }, [bridge.sessions, selectedSessionId]);

  const archivedSessionsCount = useMemo(
    () => bridge.sessions.filter((s) => Boolean(s.archived)).length,
    [bridge.sessions],
  );

  const sessionGroup = useMemo(
    () =>
      filterPrimaryAndSubagentSessions(bridge.sessions, {
        showArchived: showArchivedSessions,
        includeSubagents: showSubagents,
        coderFilter,
        searchQuery: sessionSearchQuery,
      }),
    [bridge.sessions, coderFilter, sessionSearchQuery, showArchivedSessions, showSubagents],
  );

  const filteredSessions = sessionGroup.items;

  const activeSession = useMemo(
    () => bridge.sessions.find((s) => s.id === selectedSessionId) ?? bridge.sessions[0] ?? null,
    [bridge.sessions, selectedSessionId],
  );

  const activeAccount = useMemo(
    () => state.accounts.find((a) => a.status === 'active') ?? state.accounts[0] ?? null,
    [state.accounts],
  );

  const childCountBySessionId = useMemo(() => {
    const map: Record<string, number> = {};
    for (const s of bridge.sessions) {
      if (s.parentSessionId) {
        map[s.parentSessionId] = (map[s.parentSessionId] || 0) + 1;
      }
    }
    return map;
  }, [bridge.sessions]);

  const activeLiveSteps = activeSession ? (bridge.liveStepsBySession[activeSession.id] ?? []) : [];

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeSession?.messages.length, bridge.streamingChunkBySession, activeLiveSteps.length]);

  // Auto-attach file sent directly from IDE Workbench
  useEffect(() => {
    if (!initialAttachFile || !activeSession) return;
    void bridge
      .attachFile(activeSession.id, initialAttachFile)
      .then(() => {
        setActionNotice(`Файл @${initialAttachFile} передан из IDE в контекст агента.`);
      })
      .catch((err) => {
        setActionNotice(`Не удалось прикрепить ${initialAttachFile}: ${(err as Error).message}`);
      })
      .finally(() => {
        onConsumeAttachFile?.();
      });
  }, [initialAttachFile, activeSession?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Sync customRules, spendCapDraft, worktree branch & p2p target when switching active session
  useEffect(() => {
    setRulesDraft(activeSession?.customRules ?? '');
    setRenamingSession(false);
    setRenameDraft(activeSession?.title ?? '');
    setSpendCapDraft(String(activeSession?.spendCapUsd ?? 0));
    setWorktreeNeedsGitInit(false);
    setWorktreeDiffText(null);
    setWorktreeStatusShort('');
    if (activeSession?.id) {
      const slugBase = activeSession.id.replace(/[^a-z0-9-]/gi, '').slice(-8) || 'agent';
      setWorktreeBranchInput(activeSession.worktreeBranch || `wt/${activeSession.coder}-${slugBase}`);
    }
    const otherSession = bridge.sessions.find((s) => s.id !== activeSession?.id);
    if (otherSession && (!p2pTargetId || p2pTargetId === activeSession?.id)) {
      setP2pTargetId(otherSession.id);
    }
  }, [activeSession?.id, activeSession?.customRules, activeSession?.title, activeSession?.spendCapUsd, activeSession?.worktreeBranch, activeSession?.coder, bridge.sessions, p2pTargetId]);

  // Pre-select up to 2 sessions when Broadcast panel opens
  useEffect(() => {
    if (!broadcastOpen) return;
    setBroadcastTargets((prev) => {
      const valid = prev.filter((id) => bridge.sessions.some((s) => s.id === id));
      if (valid.length >= 2) return valid;
      return bridge.sessions.slice(0, Math.min(2, bridge.sessions.length)).map((s) => s.id);
    });
  }, [broadcastOpen, bridge.sessions]);

  // Load P2P bridge channels when Mesh tab is opened
  useEffect(() => {
    if (inspectorTab !== 'mesh') return;
    let cancelled = false;
    setP2pLoading(true);
    void bridge
      .fetchP2PChannels()
      .then((res) => {
        if (!cancelled) setP2pChannels(res.channels ?? []);
      })
      .catch(() => {
        if (!cancelled) setP2pChannels([]);
      })
      .finally(() => {
        if (!cancelled) setP2pLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [inspectorTab, bridge.fetchP2PChannels]);

  // Load recent workspace files when Diff tab is opened
  useEffect(() => {
    if (inspectorTab !== 'diff') return;
    let cancelled = false;
    setRecentLoading(true);
    void bridge
      .fetchRecentFiles(10)
      .then((files) => {
        if (!cancelled) setRecentFiles(files);
      })
      .catch(() => {
        if (!cancelled) setRecentFiles([]);
      })
      .finally(() => {
        if (!cancelled) setRecentLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [inspectorTab, bridge.fetchRecentFiles]);

  // Live workspace file search when @file picker opens or query changes
  useEffect(() => {
    if (!filePickerOpen) return;
    let cancelled = false;
    setFileSearchBusy(true);
    const timer = window.setTimeout(async () => {
      try {
        const files = await bridge.searchWorkspaceFiles(fileSearchQuery, 24);
        if (!cancelled) setFileSearchResults(files);
      } catch {
        if (!cancelled) setFileSearchResults([]);
      } finally {
        if (!cancelled) setFileSearchBusy(false);
      }
    }, 120);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [filePickerOpen, fileSearchQuery, bridge.searchWorkspaceFiles]);

  const availableModelOptions = useMemo(() => {
    const map = new Map<string, string>();
    const addOpt = (value: string, label: string) => {
      if (value && !map.has(value)) map.set(value, label);
    };
    addOpt('omniroute/auto', 'omniroute/auto · Smart 429 Failover');
    addOpt('omniroute/coding-best', 'omniroute/coding-best · Flagship Coders');
    addOpt('omniroute/local-first', 'omniroute/local-first · Local Airgap');
    addOpt('gemini-3.1-pro', 'gemini-3.1-pro');
    addOpt('claude-sonnet-4-6', 'claude-sonnet-4-6');
    addOpt('deepseek-r1', 'deepseek-r1');
    addOpt('gpt-5.3-codex', 'gpt-5.3-codex');
    addOpt('qwen3-coder-30b', 'qwen3-coder-30b');
    for (const m of state.llmModels.filter((x) => x.enabled)) {
      addOpt(m.modelId, `${m.modelId} · ${m.displayName}`);
    }
    if (activeSession?.model && !map.has(activeSession.model)) {
      return [
        { value: activeSession.model, label: activeSession.model },
        ...Array.from(map.entries()).map(([value, label]) => ({ value, label })),
      ];
    }
    return Array.from(map.entries()).map(([value, label]) => ({ value, label }));
  }, [state.llmModels, activeSession?.model]);

  const pendingApprovals = useMemo(
    () => state.approvals.filter((a) => a.status === 'pending'),
    [state.approvals],
  );

  const pendingDiffsCount = useMemo(
    () => (activeSession?.diffProposals ?? []).filter((d) => d.status === 'pending').length,
    [activeSession?.diffProposals],
  );

  const todosDoneCount = useMemo(
    () => (activeSession?.todos ?? []).filter((t) => t.status === 'done').length,
    [activeSession?.todos],
  );

  const contextPct = useMemo(() => {
    if (!activeSession || !activeSession.contextLimitTokens) return 0;
    return Math.min(100, Math.round((activeSession.contextUsedTokens / activeSession.contextLimitTokens) * 100));
  }, [activeSession]);

  const filteredSkills = useMemo(() => {
    const q = skillsQuery.trim().toLowerCase();
    const list = state.skills ?? [];
    if (!q) return list.slice(0, 52);
    return list
      .filter((s) => s.id.toLowerCase().includes(q) || s.title.toLowerCase().includes(q) || s.category.toLowerCase().includes(q))
      .slice(0, 52);
  }, [state.skills, skillsQuery]);

  const filteredMcps = useMemo(() => {
    const q = skillsQuery.trim().toLowerCase();
    const list = state.mcpServers ?? [];
    if (!q) return list.slice(0, 72);
    return list
      .filter((m) => m.id.toLowerCase().includes(q) || m.domainName.toLowerCase().includes(q) || m.stack.toLowerCase().includes(q))
      .slice(0, 72);
  }, [state.mcpServers, skillsQuery]);

  const isOpenCodeMode = workspaceMode === 'opencode_mobile';
  const accentBtn = isOpenCodeMode
    ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
    : 'bg-blue-600 hover:bg-blue-700 text-white';

  const quickCommands = isOpenCodeMode
    ? [
        { label: '/git', cmd: '/git' },
        { label: '/typecheck', cmd: '/typecheck' },
        { label: '/test', cmd: '/test' },
        { label: '/rg ws/remote', cmd: '/rg ws/remote' },
        { label: '/diff package.json', cmd: '/diff package.json' },
        { label: '/coders', cmd: '/coders' },
        { label: '/mcp', cmd: '/mcp' },
        { label: '/help', cmd: '/help' },
      ]
    : [
        { label: '/git', cmd: '/git' },
        { label: '/typecheck', cmd: '/typecheck' },
        { label: '/coders', cmd: '/coders' },
        { label: '/mcp', cmd: '/mcp' },
        { label: '/skill rust', cmd: '/skill rust-systems-strict' },
        { label: '/dag Аудит src', cmd: '/dag Провести аудит безопасности src и проверить BLAKE3' },
        { label: '/diff package.json', cmd: '/diff package.json' },
        { label: '/status', cmd: '/status' },
        { label: '/help', cmd: '/help' },
      ];

  const slashSuggestions: SlashCommandSpec[] = useMemo(() => {
    const trimmed = promptInput.trimStart();
    if (slashDismissed || !trimmed.startsWith('/') || trimmed.includes(' ')) return [];
    const q = trimmed.toLowerCase();
    return SLASH_COMMAND_CATALOG.filter((s) => s.cmd.startsWith(q) || s.description.toLowerCase().includes(q.slice(1))).slice(0, 8);
  }, [promptInput, slashDismissed]);

  useEffect(() => {
    setSlashFocusIdx(0);
  }, [promptInput]);

  const applySlashTemplate = (spec: SlashCommandSpec) => {
    if (spec.template.endsWith(' ')) {
      setPromptInput(spec.template);
      setSlashDismissed(true);
      promptInputRef.current?.focus();
    } else {
      setSlashDismissed(true);
      void handleSend(spec.template);
    }
  };

  const notify = (msg: string) => setActionNotice(msg);

  const handleSend = async (overrideText?: string) => {
    const text = (overrideText ?? promptInput).trim();
    if (!text || !activeSession) return;
    if (sending) {
      await bridge.enqueuePrompt(activeSession.id, text);
      if (!overrideText) setPromptInput('');
      notify(`Добавлено в очередь выполнения (${activeSession.promptQueue.length + 1}).`);
      return;
    }
    setSending(true);
    if (!overrideText) setPromptInput('');
    setActionNotice(null);
    try {
      await bridge.sendSessionPrompt(activeSession.id, text);
    } catch (err) {
      notify(`Ошибка отправки: ${(err as Error).message}`);
    } finally {
      setSending(false);
    }
  };

  const handleCreateSession = async (e: React.FormEvent) => {
    e.preventDefault();
    const created = await bridge.createSession(newCoder, workspaceMode, newTitle.trim() || undefined, {
      executionMode: newMode,
    });
    setSelectedSessionId(created.id);
    setNewTitle('');
    setCreatingNew(false);
    notify(`Создана сессия «${created.title}» (${created.coder} · ${created.executionMode.toUpperCase()}).`);
  };

  const handleCoderChange = async (nextCoder: RemoteCoderKind) => {
    if (!activeSession) return;
    const preset = CODERS.find((c) => c.id === nextCoder);
    await bridge.updateSession(activeSession.id, {
      coder: nextCoder,
      model: preset?.defaultModel ?? activeSession.model,
    });
    notify(`Агент переключён на ${preset?.label ?? nextCoder}.`);
  };

  const handleModelChange = async (nextModel: string) => {
    if (!activeSession) return;
    await bridge.updateSession(activeSession.id, { model: nextModel });
    notify(`Модель обновлена: ${nextModel}.`);
  };

  const handleModeChange = async (mode: ExecutionMode) => {
    if (!activeSession) return;
    await bridge.updateSession(activeSession.id, { executionMode: mode });
    notify(`Режим сессии: ${mode.toUpperCase()} — ${EXECUTION_MODES.find((m) => m.id === mode)?.hint ?? ''}`);
  };

  const handleEffortChange = async (effort: ReasoningEffort) => {
    if (!activeSession) return;
    await bridge.updateSession(activeSession.id, { reasoningEffort: effort });
    notify(`Глубина рассуждений: ${effort}.`);
  };

  const handlePolicyChange = async (policy: PermissionPolicy) => {
    if (!activeSession) return;
    await bridge.updateSession(activeSession.id, { permissionPolicy: policy });
    notify(`Политика доступа обновлена: ${POLICY_OPTIONS.find((p) => p.id === policy)?.label ?? policy}.`);
  };

  const handleAttachFile = async (relPath: string) => {
    if (!activeSession) return;
    try {
      await bridge.attachFile(activeSession.id, relPath);
      setFilePickerOpen(false);
      notify(`Файл @${relPath} добавлен в контекст агента.`);
    } catch (err) {
      notify(`Не удалось прикрепить файл: ${(err as Error).message}`);
    }
  };

  const handleDetachFile = async (relPath: string) => {
    if (!activeSession) return;
    await bridge.detachFile(activeSession.id, relPath);
  };

  const handleCompactContext = async () => {
    if (!activeSession) return;
    const res = await bridge.compactContext(activeSession.id);
    notify(
      res.compactedCount > 0
        ? `Контекст сжат (/compact): ${res.compactedCount} сообщ. -> экономия ${Math.max(0, res.tokensBefore - res.tokensAfter)} ток. (чекпоинт сохранён).`
        : 'История компактна — сжатие пока не требуется (нужно более 4 сообщений).',
    );
  };

  const handleCreateCheckpoint = async (customLabel?: string) => {
    if (!activeSession) return;
    const cp = await bridge.createCheckpoint(activeSession.id, customLabel || checkpointLabel.trim() || undefined);
    setCheckpointLabel('');
    notify(`Создан чекпоинт «${cp.label}» (BLAKE3 ${cp.merkleHash.slice(0, 10)}).`);
  };

  const handleRewind = async (checkpointId: string) => {
    if (!activeSession) return;
    try {
      const res = await bridge.rewindCheckpoint(activeSession.id, checkpointId);
      notify(
        `Выполнен откат (Rewind)${res.restoredFiles.length ? ` · восстановлены файлы: ${res.restoredFiles.join(', ')}` : ''}.`,
      );
    } catch (err) {
      notify(`Ошибка отката: ${(err as Error).message}`);
    }
  };

  const handleAddTodo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSession || !newTodoTitle.trim()) return;
    await bridge.manageTodo(activeSession.id, { action: 'add', title: newTodoTitle.trim() });
    setNewTodoTitle('');
  };

  const handleRunTodo = async (todoId: string) => {
    if (!activeSession || runningTodoId) return;
    setRunningTodoId(todoId);
    try {
      await bridge.manageTodo(activeSession.id, { action: 'run', todoId });
      notify('Пункт плана выполнен агентом.');
    } catch (err) {
      notify(`Ошибка шага: ${(err as Error).message}`);
    } finally {
      setRunningTodoId(null);
    }
  };

  const handleLoadDiffFile = async (targetPath?: string) => {
    const p = (targetPath ?? diffFilePath).trim();
    if (!p) return;
    setDiffFilePath(p);
    setDiffBusy(true);
    try {
      const data = await bridge.readFileRaw(p);
      setDiffOriginalLoaded(data.content);
      setDiffDraftContent(data.content);
      setDiffTitle(`Правка ${data.path}`);
      setInspectorTab('diff');
    } catch (err) {
      notify(`Не удалось открыть файл в Diff-редакторе: ${(err as Error).message}`);
    } finally {
      setDiffBusy(false);
    }
  };

  const handleCreateDiffProposal = async () => {
    if (!activeSession || !diffFilePath.trim()) return;
    setDiffBusy(true);
    try {
      const prop = await bridge.proposeDiff(
        activeSession.id,
        diffFilePath.trim(),
        diffDraftContent,
        diffTitle.trim() || `Правка ${diffFilePath.trim()}`,
      );
      notify(`Сформирован Unified Diff для ${prop.filePath} (+${prop.addedLines} / -${prop.removedLines}).`);
    } catch (err) {
      notify(`Diff не создан: ${(err as Error).message}`);
    } finally {
      setDiffBusy(false);
    }
  };

  const handleGenerateAiDiff = async () => {
    const target = diffFilePath.trim();
    if (!activeSession || !target || aiDiffBusy) return;
    setAiDiffBusy(true);
    try {
      const res = await apiPost<{
        ok: boolean;
        noChanges: boolean;
        title: string;
        reason: string;
        addedLines: number;
        removedLines: number;
        durationMs: number;
        proposal?: { id: string } | null;
      }>('/api/ide/ai-review', {
        filePath: target,
        instruction: aiDiffInstruction.trim(),
        addToSession: true,
        sessionId: activeSession.id,
      });
      await bridge.refreshStatus();
      if (res.noChanges) {
        notify(`AI-ревью ${target}: ${res.reason}`);
      } else if (res.proposal) {
        setAiDiffInstruction('');
        notify(`Создан AI-патч «${res.title}» (+${res.addedLines}/-${res.removedLines}) за ${res.durationMs} мс.`);
      } else {
        notify(res.reason || `AI-ревью ${target} завершено.`);
      }
    } catch (err) {
      notify(`Ошибка AI-ревью: ${(err as Error).message}`);
    } finally {
      setAiDiffBusy(false);
    }
  };

  const handleResolveDiff = async (diffId: string, decision: 'apply' | 'reject') => {
    if (!activeSession) return;
    try {
      await bridge.resolveDiff(activeSession.id, diffId, decision);
      notify(
        decision === 'apply'
          ? 'Патч применён на диск! Создан бэкап-чекпоинт для мгновенного отката.'
          : 'Предложение патча отклонено.',
      );
    } catch (err) {
      notify(`Ошибка обработки патча: ${(err as Error).message}`);
    }
  };

  const handleToggleSkill = async (skillId: string) => {
    if (!activeSession) return;
    const exists = activeSession.pinnedSkills.includes(skillId);
    const next = exists
      ? activeSession.pinnedSkills.filter((id) => id !== skillId)
      : [...activeSession.pinnedSkills, skillId];
    await bridge.updateSession(activeSession.id, { pinnedSkills: next });
  };

  const handleToggleMcp = async (mcpId: string) => {
    if (!activeSession) return;
    const exists = activeSession.pinnedMcps.includes(mcpId);
    const next = exists
      ? activeSession.pinnedMcps.filter((id) => id !== mcpId)
      : [...activeSession.pinnedMcps, mcpId];
    await bridge.updateSession(activeSession.id, { pinnedMcps: next });
  };

  const handleInspectSkill = async (skillId: string) => {
    if (inspectingSkillId === skillId) {
      setInspectingSkillId(null);
      return;
    }
    setInspectingSkillId(skillId);
    setSkillDocLoading(true);
    try {
      const bundle = await apiGet<{
        skillId: string;
        dirRel: string;
        skillMdContent: string;
        skillMdTokensEst: number;
        blake3: string;
      }>(`/api/skills/${encodeURIComponent(skillId)}/files`);
      setSkillDocContent(bundle.skillMdContent);
      setSkillDocMeta({
        dirRel: bundle.dirRel,
        blake3: bundle.blake3,
        tokensEst: bundle.skillMdTokensEst,
      });
    } catch (err) {
      setSkillDocContent(`Ошибка загрузки SKILL.md: ${(err as Error).message}`);
      setSkillDocMeta(null);
    } finally {
      setSkillDocLoading(false);
    }
  };

  const handleSaveSkillDoc = async () => {
    if (!inspectingSkillId || !skillDocContent.trim() || skillDocSaving) return;
    setSkillDocSaving(true);
    try {
      const saved = await apiPut<{ skillId: string; skillMdBytes: number; blake3: string }>(
        `/api/skills/${encodeURIComponent(inspectingSkillId)}/files`,
        { skillMdContent: skillDocContent },
      );
      setSkillDocMeta((prev) => ({
        dirRel: prev?.dirRel || `skills/${inspectingSkillId}`,
        blake3: saved.blake3,
        tokensEst: Math.ceil(skillDocContent.length / 3.8),
      }));
      notify(`SKILL.md для «${inspectingSkillId}» сохранён (${saved.skillMdBytes} Б · BLAKE3 ${saved.blake3.slice(0, 10)}).`);
      await onRefresh();
    } catch (err) {
      notify(`Ошибка сохранения SKILL.md: ${(err as Error).message}`);
    } finally {
      setSkillDocSaving(false);
    }
  };

  const handleTestMcp = async (serverId: string) => {
    if (testingMcpId) return;
    setTestingMcpId(serverId);
    try {
      const res = await apiPost<{
        result?: { server: string; tool: string; status: string; blake3: string; output: string };
      }>('/api/mcp/invoke', { serverId });
      const r = res.result;
      setMcpTestResult({
        serverId,
        tool: r?.tool || 'invoke',
        ok: true,
        output: r?.output || JSON.stringify(res, null, 2),
        blake3: r?.blake3,
      });
      notify(`MCP «${serverId}» (${r?.tool || 'tool'}) ответил без ошибок.`);
    } catch (err) {
      const msg = (err as Error).message;
      setMcpTestResult({
        serverId,
        tool: 'invoke',
        ok: false,
        output: msg,
      });
      notify(`Ошибка теста MCP «${serverId}»: ${msg}`);
    } finally {
      setTestingMcpId(null);
    }
  };

  const handleStopRun = async () => {
    if (!activeSession) return;
    await bridge.stopSession(activeSession.id);
    setSending(false);
    notify('Выполнение агента остановлено (Stop Signal).');
  };

  const handleClearHistory = async () => {
    if (!activeSession) return;
    await bridge.clearSession(activeSession.id);
    notify('История сообщений очищена.');
  };

  const handleDeleteSession = async (sessionId: string) => {
    try {
      await bridge.deleteSession(sessionId);
      notify('Сессия удалена.');
    } catch (err) {
      notify((err as Error).message);
    }
  };

  const handleForkSession = async () => {
    if (!activeSession) return;
    try {
      const forked = await bridge.forkSession(activeSession.id);
      setSelectedSessionId(forked.id);
      notify(`Создана параллельная ветка «${forked.title}» (${forked.messages.length} сообщ., ${forked.contextFiles.length} @файл.).`);
    } catch (err) {
      notify(`Ошибка ветвления: ${(err as Error).message}`);
    }
  };

  const handleSaveRename = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!activeSession) return;
    const nextTitle = renameDraft.trim();
    if (!nextTitle) {
      setRenamingSession(false);
      return;
    }
    await bridge.updateSession(activeSession.id, { title: nextTitle });
    setRenamingSession(false);
    notify(`Сессия переименована: «${nextTitle}».`);
  };

  const handleToggleBroadcastTarget = (sessionId: string) => {
    setBroadcastTargets((prev) =>
      prev.includes(sessionId) ? prev.filter((id) => id !== sessionId) : [...prev, sessionId].slice(0, 6),
    );
  };

  const handleSendBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    const prompt = broadcastPromptText.trim();
    if (!prompt || broadcastTargets.length === 0 || broadcastBusy) return;
    setBroadcastBusy(true);
    try {
      const res = await bridge.broadcastPrompt(broadcastTargets, prompt);
      setBroadcastPromptText('');
      notify(`Мульти-рассылка выполнена: ${res.succeeded} из ${res.dispatched} агентов ответили.`);
    } catch (err) {
      notify(`Ошибка рассылки: ${(err as Error).message}`);
    } finally {
      setBroadcastBusy(false);
    }
  };

  const handleBookmarkMessage = async (messageId: string) => {
    if (!activeSession) return;
    try {
      await apiPost('/api/remote/bookmarks', {
        sessionId: activeSession.id,
        messageId,
        tag: 'important',
      });
      setBookmarksVersion((v) => v + 1);
      notify('Сообщение сохранено в закладки (откройте «Инструменты+ → Закладки»).');
    } catch (err) {
      notify(`Не удалось сохранить закладку: ${(err as Error).message}`);
    }
  };

  const handleExtractTodosFromMessage = async (messageId: string) => {
    if (!activeSession) return;
    try {
      const res = await apiPost<{ ok: boolean; addedCount: number; added: string[] }>(
        '/api/agents/extract-todos',
        { sessionId: activeSession.id, messageId }
      );
      await bridge.refreshStatus();
      if (res.addedCount > 0) {
        notify(`В план сессии добавлено задач: ${res.addedCount}.`);
      } else {
        notify('Новых задач в этом сообщении не найдено (либо все уже в плане).');
      }
    } catch (err) {
      notify(`Ошибка извлечения задач: ${(err as Error).message}`);
    }
  };

  const handleSaveRules = async () => {
    if (!activeSession || rulesSaving) return;
    setRulesSaving(true);
    try {
      await bridge.updateSession(activeSession.id, { customRules: rulesDraft });
      notify('Системные правила сессии (CLAUDE.md / System Rules) сохранены и учтены в контексте.');
    } catch (err) {
      notify(`Ошибка сохранения правил: ${(err as Error).message}`);
    } finally {
      setRulesSaving(false);
    }
  };

  const handleCreateMacro = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!macroCmd.trim() || !macroPrompt.trim() || macroBusy) return;
    setMacroBusy(true);
    try {
      const created = await bridge.createMacro(macroCmd.trim(), macroTitle.trim() || macroCmd.trim(), macroPrompt.trim());
      setMacroCmd('');
      setMacroTitle('');
      setMacroPrompt('');
      notify(`Сохранён /макрос ${created.command} — доступен на Desktop и Mobile.`);
    } catch (err) {
      notify(`Ошибка создания макроса: ${(err as Error).message}`);
    } finally {
      setMacroBusy(false);
    }
  };

  const handleRemoveMacro = async (macroId: string, command: string) => {
    try {
      await bridge.removeMacro(macroId);
      notify(`Макрос ${command} удалён.`);
    } catch (err) {
      notify(`Не удалось удалить макрос: ${(err as Error).message}`);
    }
  };

  const handleRefreshRecentFiles = async () => {
    setRecentLoading(true);
    try {
      const files = await bridge.fetchRecentFiles(10);
      setRecentFiles(files);
    } finally {
      setRecentLoading(false);
    }
  };

  const handleExportTranscript = () => {
    if (!activeSession) return;
    const md = [
      `# ${activeSession.title}`,
      `- Агент: ${activeSession.coder} · Модель: ${activeSession.model} · Режим: ${activeSession.executionMode}`,
      `- Контекст: ${activeSession.contextUsedTokens}/${activeSession.contextLimitTokens} ток.`,
      `- @Файлы: ${activeSession.contextFiles.map((f) => f.path).join(', ') || 'нет'}`,
      '',
      ...activeSession.messages.map(
        (m) => `### [${m.role.toUpperCase()}] ${new Date(m.ts).toLocaleString('ru-RU')}${m.toolName ? ` · ${m.toolName}` : ''}\n${m.content}\n`,
      ),
    ].join('\n');
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeSession.id}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRunPty = async (overrideCmd?: string) => {
    const cmd = (overrideCmd ?? ptyCmd).trim();
    if (!cmd || ptyBusy) return;
    setPtyBusy(true);
    try {
      await bridge.execPty(cmd);
      await onRefresh();
    } finally {
      setPtyBusy(false);
    }
  };

  const handlePeekFile = async (relPath?: string) => {
    const target = (relPath ?? filePathInput).trim();
    if (!target) return;
    setFilePathInput(target);
    setFilePeekBusy(true);
    setFilePeekErr(null);
    setInspectorTab('pty');
    try {
      const data = await bridge.peekFile(target, 1, 70);
      setFilePeekData(data);
    } catch (err) {
      setFilePeekErr((err as Error).message);
    } finally {
      setFilePeekBusy(false);
    }
  };

  const handleActivateAccount = async (accountId: string) => {
    await apiPost('/api/switch/activate', { accountId });
    await onRefresh();
    notify('Активный профиль аккаунта переключён.');
  };

  const handleVramPreempt = async () => {
    await apiPost('/api/distill/train-and-exam', { preemptTest: true });
    await onRefresh();
    notify('Выполнен VRAM Preempt для приоритетных агентов.');
  };

  const handleCreateWorktree = async (autoInitGitIfMissing = false) => {
    if (!activeSession || worktreeBusy) return;
    setWorktreeBusy(true);
    try {
      const branch = worktreeBranchInput.trim() || undefined;
      const res = await bridge.createSessionWorktree(activeSession.id, {
        branchName: branch,
        autoInitGitIfMissing,
      });
      setWorktreeNeedsGitInit(false);
      notify(res.message || `Worktree ${res.slug} (${res.branch}) создан.`);
      await onRefresh();
    } catch (err) {
      const msg = (err as Error).message || '';
      if (msg.includes('NOT_A_GIT_REPO') || msg.toLowerCase().includes('git')) {
        setWorktreeNeedsGitInit(true);
      }
      notify(`Worktree: ${msg}`);
    } finally {
      setWorktreeBusy(false);
    }
  };

  const handleLoadWorktreeDiff = async () => {
    if (!activeSession?.worktreeSlug || worktreeBusy) return;
    setWorktreeBusy(true);
    try {
      const res = await bridge.getWorktreeDiff(activeSession.worktreeSlug);
      setWorktreeStatusShort(res.statusShort || '');
      setWorktreeDiffText(res.diff || '(изменений в worktree пока нет)');
    } catch (err) {
      notify(`Ошибка чтения Worktree Diff: ${(err as Error).message}`);
    } finally {
      setWorktreeBusy(false);
    }
  };

  const handleMergeWorktree = async () => {
    if (!activeSession?.worktreeSlug || worktreeBusy) return;
    setWorktreeBusy(true);
    try {
      const res = await bridge.mergeSessionWorktree(
        activeSession.worktreeSlug,
        `Merge agent worktree ${activeSession.worktreeSlug}`,
      );
      notify(`Ветка ${res.mergedBranch} влита в HEAD (${res.commitHash || 'ok'}).`);
      await handleLoadWorktreeDiff();
      await onRefresh();
    } catch (err) {
      notify(`Ошибка Merge Worktree: ${(err as Error).message}`);
    } finally {
      setWorktreeBusy(false);
    }
  };

  const handleRemoveWorktree = async () => {
    if (!activeSession?.worktreeSlug || worktreeBusy) return;
    setWorktreeBusy(true);
    try {
      const slug = activeSession.worktreeSlug;
      await bridge.removeSessionWorktree(slug, activeSession.id);
      setWorktreeDiffText(null);
      setWorktreeStatusShort('');
      notify(`Worktree ${slug} удалён, сессия возвращена в корень воркспейса.`);
      await onRefresh();
    } catch (err) {
      notify(`Ошибка удаления Worktree: ${(err as Error).message}`);
    } finally {
      setWorktreeBusy(false);
    }
  };

  const handleToggleSubRouter = async () => {
    if (!activeSession || budgetBusy) return;
    setBudgetBusy(true);
    try {
      const next = activeSession.subRouterEnabled === false;
      await bridge.updateSession(activeSession.id, { subRouterEnabled: next });
      notify(`Task Sub-Router ${next ? 'включён' : 'выключен'} для сессии.`);
    } catch (err) {
      notify(`Ошибка переключения Sub-Router: ${(err as Error).message}`);
    } finally {
      setBudgetBusy(false);
    }
  };

  const handleSaveSpendCap = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!activeSession || budgetBusy) return;
    const parsed = Math.max(0, Number(spendCapDraft) || 0);
    setBudgetBusy(true);
    try {
      await bridge.updateSession(activeSession.id, { spendCapUsd: parsed });
      notify(parsed > 0 ? `Spend Cap установлен: $${parsed.toFixed(2)}.` : 'Лимит бюджета снят ($0 = без лимита).');
    } catch (err) {
      notify(`Ошибка сохранения Spend Cap: ${(err as Error).message}`);
    } finally {
      setBudgetBusy(false);
    }
  };

  const handleRefreshP2PChannels = async () => {
    setP2pLoading(true);
    try {
      const res = await bridge.fetchP2PChannels();
      setP2pChannels(res.channels ?? []);
    } finally {
      setP2pLoading(false);
    }
  };

  const handleSendP2PHandoff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSession || !p2pTargetId || !p2pPrompt.trim() || p2pBusy) return;
    setP2pBusy(true);
    try {
      const res = await bridge.sendP2PHandoff({
        fromSessionId: activeSession.id,
        toSessionId: p2pTargetId,
        prompt: p2pPrompt.trim(),
        autoExecute: p2pAutoExec,
        maxHops: p2pMaxHops,
      });
      if (res.message?.loopBlocked) {
        notify(`Loop Guard заблокировал P2P-цепочку (hop ${res.message.hopIndex}/${res.message.maxHops}).`);
      } else {
        setP2pPrompt('');
        notify(`P2P Handoff отправлен (${res.message?.status || 'ok'}, hop ${res.message?.hopIndex ?? 1}/${p2pMaxHops}).`);
      }
      await handleRefreshP2PChannels();
    } catch (err) {
      notify(`Ошибка P2P Handoff: ${(err as Error).message}`);
    } finally {
      setP2pBusy(false);
    }
  };

  const toggleRaceSessionId = (id: string) => {
    setRaceSessionIds((prev) => {
      const base = prev.length > 0 ? prev : bridge.sessions.slice(0, 2).map((s) => s.id);
      if (base.includes(id)) {
        return base.filter((x) => x !== id);
      }
      return [...base, id].slice(0, 4);
    });
  };

  const handleRunSwarmRace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!racePrompt.trim() || raceBusy) return;
    const chosen = raceSessionIds.length >= 2 ? raceSessionIds : bridge.sessions.slice(0, 2).map((s) => s.id);
    if (chosen.length < 2) {
      notify('Для Swarm Race нужно минимум 2 сессии агентов.');
      return;
    }
    setRaceBusy(true);
    try {
      const res = await apiPost<{
        ok: boolean;
        race: NonNullable<typeof raceResult>;
      }>('/api/agents/swarm-race', {
        prompt: racePrompt.trim(),
        sessionIds: chosen,
        isolateWorktrees: raceIsolateWt,
      });
      setRaceResult(res.race);
      await bridge.refreshStatus();
      notify(`Swarm Race завершён: победитель ${res.race.winnerCoder || '—'} (score ${res.race.winnerScore}/100).`);
    } catch (err) {
      notify(`Ошибка Swarm Race: ${(err as Error).message}`);
    } finally {
      setRaceBusy(false);
    }
  };

  const handlePromoteSwarmWinner = async () => {
    if (!activeSession || !raceResult || !raceResult.winnerSessionId || racePromoting) return;
    const winner = raceResult.contenders.find((c) => c.sessionId === raceResult.winnerSessionId);
    if (!winner) return;
    setRacePromoting(true);
    try {
      await apiPost('/api/agents/swarm-race/promote', {
        targetSessionId: activeSession.id,
        raceId: raceResult.raceId,
        winnerCoder: winner.coder,
        winnerTitle: winner.sessionTitle,
        winnerScore: winner.score,
        reply: winner.reply,
      });
      await bridge.refreshStatus();
      notify(`Ответ победителя (${winner.coder}, ${winner.score}/100) перенесён в активную сессию.`);
    } catch (err) {
      notify(`Ошибка переноса победителя: ${(err as Error).message}`);
    } finally {
      setRacePromoting(false);
    }
  };

  const [distillHarvesting, setDistillHarvesting] = useState(false);
  const [showImportJson, setShowImportJson] = useState(false);
  const [importJsonDraft, setImportJsonDraft] = useState('');
  const [importJsonBusy, setImportJsonBusy] = useState(false);

  const handleHarvestToDistill = async () => {
    if (!activeSession || distillHarvesting) return;
    setDistillHarvesting(true);
    try {
      const res = await apiPost<{
        ok: boolean;
        harvestedCount: number;
        redactedSecrets: number;
      }>('/api/distill/harvest-session', { sessionId: activeSession.id });
      await onRefresh();
      notify(
        `В OmniDistill сохранена золотая трасса из «${activeSession.title.split('·')[0].trim()}» (скрыто секретов: ${res.redactedSecrets}).`,
      );
    } catch (err) {
      notify(`OmniDistill: ${(err as Error).message}`);
    } finally {
      setDistillHarvesting(false);
    }
  };

  const handleExportSessionJson = async () => {
    if (!activeSession) return;
    try {
      const res = await apiGet<{
        ok: boolean;
        snapshot: { blake3: string; redactedSecrets: number; session: { title: string } };
      }>(`/api/remote/sessions/${encodeURIComponent(activeSession.id)}/export`);
      const blob = new Blob([JSON.stringify(res.snapshot, null, 2)], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `omni-session-${activeSession.id}.json`;
      a.click();
      URL.revokeObjectURL(url);
      notify(
        `Снимок сессии экспортирован (BLAKE3 ${res.snapshot.blake3.slice(0, 10)}, скрыто секретов: ${res.snapshot.redactedSecrets}).`,
      );
    } catch (err) {
      notify(`Ошибка экспорта JSON: ${(err as Error).message}`);
    }
  };

  const handleImportSessionJson = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!importJsonDraft.trim() || importJsonBusy) return;
    setImportJsonBusy(true);
    try {
      const res = await apiPost<{ ok: boolean; session: { id: string; title: string } }>(
        '/api/remote/sessions/import',
        { snapshot: importJsonDraft.trim() },
      );
      await bridge.refreshStatus();
      setSelectedSessionId(res.session.id);
      setImportJsonDraft('');
      setShowImportJson(false);
      notify(`Импортирована сессия «${res.session.title}».`);
    } catch (err) {
      notify(`Ошибка импорта снимка: ${(err as Error).message}`);
    } finally {
      setImportJsonBusy(false);
    }
  };

  const toggleToolExpand = (id: string) => {
    setExpandedToolIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleTogglePin = async (sessionId: string, currentPinned: boolean) => {
    await bridge.updateSession(sessionId, { pinned: !currentPinned });
    notify(!currentPinned ? 'Сессия закреплена вверху списка.' : 'Сессия откреплена.');
  };

  const handleToggleArchive = async (sessionId: string, currentArchived: boolean) => {
    await bridge.updateSession(sessionId, { archived: !currentArchived });
    notify(!currentArchived ? 'Сессия перемещена в архив.' : 'Сессия возвращена из архива.');
  };

  const handleToggleAutoAccept = async () => {
    if (!activeSession) return;
    const next = !activeSession.autoAccept;
    await bridge.updateSession(activeSession.id, { autoAccept: next });
    notify(
      next
        ? 'Auto-Accept включён: правила ask выполняются без пауз (запреты deny сохраняют приоритет).'
        : 'Auto-Accept выключен: опасные шаги запрашивают подтверждение HITL.',
    );
  };

  const handleUndoTurn = async () => {
    if (!activeSession || undoRedoBusy) return;
    setUndoRedoBusy(true);
    try {
      const res = await bridge.undoTurn(activeSession.id);
      notify(res.ok ? 'Последний ход отменён (Undo).' : 'Нет сохранённых шагов для Undo.');
    } catch (err) {
      notify(`Ошибка Undo: ${(err as Error).message}`);
    } finally {
      setUndoRedoBusy(false);
    }
  };

  const handleRedoTurn = async () => {
    if (!activeSession || undoRedoBusy) return;
    setUndoRedoBusy(true);
    try {
      const res = await bridge.redoTurn(activeSession.id);
      notify(res.ok ? 'Отменённый ход восстановлен (Redo).' : 'Нет шагов для Redo.');
    } catch (err) {
      notify(`Ошибка Redo: ${(err as Error).message}`);
    } finally {
      setUndoRedoBusy(false);
    }
  };

  const handleCopyMessage = async (msgId: string, content: string) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedMessageId(msgId);
      window.setTimeout(() => setCopiedMessageId((prev) => (prev === msgId ? null : prev)), 1600);
    } catch {
      notify('Не удалось скопировать текст в буфер обмена.');
    }
  };

  const handleForkAtMessage = async (msgId: string) => {
    if (!activeSession) return;
    try {
      const forked = await bridge.forkAtMessage(activeSession.id, msgId);
      setSelectedSessionId(forked.id);
      notify(`Создана ветка от выбранного сообщения: «${forked.title}».`);
    } catch (err) {
      notify(`Ошибка ветвления: ${(err as Error).message}`);
    }
  };

  const handleRevertToMessage = async (msgId: string) => {
    if (!activeSession) return;
    try {
      const res = await bridge.revertToMessage(activeSession.id, msgId, false);
      notify(`История откатана до выбранной точки (удалено сообщений: ${res.removedCount ?? 0}).`);
    } catch (err) {
      notify(`Ошибка отката: ${(err as Error).message}`);
    }
  };

  const handleSaveEditedMessage = async (msgId: string) => {
    if (!activeSession) return;
    const nextPrompt = editMessageDraft.trim();
    if (!nextPrompt) return;
    setEditingMessageId(null);
    setEditMessageDraft('');
    try {
      await bridge.revertToMessage(activeSession.id, msgId, false);
      await handleSend(nextPrompt);
    } catch (err) {
      notify(`Ошибка повторной отправки: ${(err as Error).message}`);
    }
  };

  const handleApproveHitlWithRule = async (approvalId: string, commandOrAction: string) => {
    await bridge.decideHitl(approvalId, 'approved');
    if (activeSession) {
      const baseRules: SessionPermissionRule[] =
        Array.isArray(activeSession.permissionRules) && activeSession.permissionRules.length > 0
          ? activeSession.permissionRules
          : createDefaultPermissionRules();
      const firstTokens = commandOrAction.trim().split(/\s+/).slice(0, 2).join(' ');
      const pattern = `${firstTokens || commandOrAction.trim().slice(0, 24)}*`;
      if (!baseRules.some((r) => r.pattern === pattern && r.action === 'allow')) {
        await bridge.savePermissionRules(activeSession.id, [
          ...baseRules,
          {
            id: `perm-hitl-${Date.now().toString(36)}`,
            pattern,
            action: 'allow',
            description: 'Добавлено из inline HITL-карточки',
          },
        ]);
      }
      notify(`Операция разрешена и добавлено правило allow «${pattern}».`);
    }
  };

  const handleSpawnSubagent = async (role: SubagentRole, task: string) => {
    if (!activeSession) return;
    const sub = await bridge.spawnSubagent(activeSession.id, { role, task, autoRun: true });
    notify(`Субагент «${sub.title}» запущен (${sub.messages.length} сообщ.).`);
  };

  const handleMergeSubagent = async (childSessionId: string) => {
    if (!activeSession) return;
    const res = await bridge.mergeSubagent(activeSession.id, childSessionId);
    notify(
      `Отчёт субагента влит в родительскую сессию (BLAKE3 ${(res.blake3 ?? 'verified').slice(0, 10)}, скрыто секретов: ${res.redactedSecrets}).`,
    );
  };

  const handleSavePermissionRules = async (rules: SessionPermissionRule[]) => {
    if (!activeSession) return;
    await bridge.savePermissionRules(activeSession.id, rules);
    notify(`Матрица разрешений обновлена (${rules.length} правил).`);
  };

  const activeStreaming = activeSession ? bridge.streamingChunkBySession[activeSession.id] : '';

  const renderToolCallCard = (tc: SessionToolCallTrace) => {
    const expanded = Boolean(expandedToolIds[tc.id]);
    return (
      <div
        key={tc.id}
        className={`rounded border text-[11px] font-mono ${
          isOpenCodeMode
            ? 'border-slate-800 bg-slate-950/80 text-slate-200'
            : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 text-slate-800 dark:text-slate-200'
        }`}
      >
        <button
          type="button"
          onClick={() => toggleToolExpand(tc.id)}
          className="w-full px-2.5 py-1.5 flex items-center justify-between gap-2 text-left hover:bg-slate-100/60 dark:hover:bg-slate-900/60"
        >
          <span className="inline-flex items-center gap-1.5 min-w-0">
            {expanded ? <ChevronDown className="w-3 h-3 shrink-0 text-slate-400" /> : <ChevronRight className="w-3 h-3 shrink-0 text-slate-400" />}
            <Wrench className="w-3 h-3 shrink-0 text-blue-500" />
            <span className="font-semibold truncate">{tc.tool}</span>
            <span className="text-slate-500 dark:text-slate-400 truncate">{tc.args}</span>
          </span>
          <span className="inline-flex items-center gap-2 shrink-0 tabular-nums">
            <span
              className={
                tc.status === 'ok'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : tc.status === 'blocked'
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-red-500'
              }
            >
              {tc.status}
            </span>
            <span className="text-slate-400">{tc.durationMs} мс</span>
          </span>
        </button>
        {expanded && (
          <div className="px-2.5 py-2 border-t border-slate-200/60 dark:border-slate-800 space-y-1.5">
            <pre className="whitespace-pre-wrap break-words text-[10px] leading-relaxed text-slate-600 dark:text-slate-300 max-h-44 overflow-y-auto">
              {tc.output}
            </pre>
            {tc.files && tc.files.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-1 border-t border-slate-200/40 dark:border-slate-800/80">
                {tc.files.slice(0, 5).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => void handlePeekFile(f)}
                    className="inline-flex items-center gap-1 text-[10px] text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    <FileCode2 className="w-3 h-3" />
                    {f}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* Top Control Header — clean, calm, zero button soup */}
      <section className="px-4 py-2.5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          {/* Segmented App Style Switch: Antigravity vs OpenCode */}
          <div className="inline-flex p-0.5 rounded-md bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shrink-0">
            <button
              type="button"
              onClick={() => setWorkspaceMode('antigravity_mobile')}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                !isOpenCodeMode
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              Antigravity
            </button>
            <button
              type="button"
              onClick={() => setWorkspaceMode('opencode_mobile')}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                isOpenCodeMode
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Terminal className="w-3.5 h-3.5" />
              OpenCode
            </button>
          </div>

          <div className="hidden sm:flex items-center gap-x-2 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums min-w-0">
            <span className={`inline-flex items-center gap-1 whitespace-nowrap ${bridge.wsState === 'connected' ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
              {bridge.wsState === 'connected' ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
              {bridge.wsState === 'connected' ? 'WS онлайн' : 'Подключение…'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="whitespace-nowrap">
              {(() => {
                const n = bridge.sessions.length;
                const mod10 = n % 10;
                const mod100 = n % 100;
                const word = mod10 === 1 && mod100 !== 11 ? 'сессия' : mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14) ? 'сессии' : 'сессий';
                return `${n} ${word}`;
              })()}
            </span>
            <span aria-hidden="true">·</span>
            <span className="whitespace-nowrap">
              {(() => {
                const n = bridge.status?.liveWsClientsCount ?? 0;
                const mod10 = n % 10;
                const mod100 = n % 100;
                const word = mod10 === 1 && mod100 !== 11 ? 'узел' : mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14) ? 'узла' : 'узлов';
                return `${n} ${word}`;
              })()}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              setPowerPanelSection('templates');
              setPowerPanelOpen((v) => !v);
            }}
            aria-expanded={powerPanelOpen}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border whitespace-nowrap shrink-0 transition-colors ${
              powerPanelOpen
                ? 'border-cyan-500 bg-cyan-50 dark:bg-cyan-950/40 text-cyan-700 dark:text-cyan-300'
                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-cyan-500'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 text-cyan-500" />
            Инструменты+
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setTopToolsMenuOpen((v) => !v)}
              aria-expanded={topToolsMenuOpen}
              aria-label="Ещё: дополнительные инструменты агентов"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border whitespace-nowrap shrink-0 transition-colors ${
                topToolsMenuOpen || connectPanelOpen || broadcastOpen || consensusArenaOpen
                  ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-blue-500'
              }`}
            >
              <MoreHorizontal className="w-3.5 h-3.5" />
              Ещё
            </button>
            {topToolsMenuOpen && (
              <div
                role="menu"
                className="absolute right-0 mt-1.5 w-56 z-40 rounded-lg bg-white dark:bg-[#0B0F1A] border border-slate-200 dark:border-slate-700 shadow-xl p-1.5 space-y-0.5 text-xs"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setConnectPanelOpen((v) => !v);
                    setTopToolsMenuOpen(false);
                  }}
                  className="w-full px-2.5 py-2 rounded flex items-center gap-2 text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  <Plug className="w-3.5 h-3.5 text-blue-500" />
                  Подключить кодер
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setBroadcastOpen((v) => !v);
                    setTopToolsMenuOpen(false);
                  }}
                  className="w-full px-2.5 py-2 rounded flex items-center gap-2 text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  <Share2 className="w-3.5 h-3.5 text-indigo-500" />
                  Рассылка в сессии
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setConsensusArenaOpen((v) => !v);
                    setTopToolsMenuOpen(false);
                  }}
                  className="w-full px-2.5 py-2 rounded flex items-center gap-2 text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  <Brain className="w-3.5 h-3.5 text-purple-500" />
                  Арена консенсуса
                </button>
                <div className="my-1 border-t border-slate-200 dark:border-slate-800" />
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setTopToolsMenuOpen(false);
                    onOpenMobileClient(workspaceMode);
                  }}
                  className="w-full px-2.5 py-2 rounded flex items-center gap-2 text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  <Smartphone className="w-3.5 h-3.5 text-emerald-500" />
                  Открыть в Mobile
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setCreatingNew((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${accentBtn}`}
          >
            <Plus className="w-3.5 h-3.5" />
            Новая сессия
          </button>
        </div>
      </section>

      {/* Real Coder Connection, MCP Config Installer & Backend Binding Panel */}
      {connectPanelOpen && (
        <CoderConnectionPanel
          activeSession={activeSession}
          onBindSession={async (patch) => {
            if (!activeSession) return;
            await bridge.updateSession(activeSession.id, patch);
            notify('Настройки подключения сессии обновлены.');
          }}
          onClose={() => setConnectPanelOpen(false)}
          onNotify={notify}
        />
      )}

      {/* Inline Multi-Agent Broadcast Panel */}
      {broadcastOpen && (
        <form
          onSubmit={(e) => void handleSendBroadcast(e)}
          className="p-4 rounded-lg bg-white dark:bg-[#111827] border border-indigo-300/80 dark:border-indigo-800/80 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
              <Share2 className="w-3.5 h-3.5 text-indigo-500" />
              Параллельная рассылка (Multi-Agent Split Dispatch)
            </div>
            <button
              type="button"
              onClick={() => setBroadcastOpen(false)}
              className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              aria-label="Закрыть панель рассылки"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {bridge.sessions.map((s) => {
              const checked = broadcastTargets.includes(s.id);
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => handleToggleBroadcastTarget(s.id)}
                  className={`px-2.5 py-1 rounded text-[11px] font-medium border transition-colors inline-flex items-center gap-1.5 ${
                    checked
                      ? 'bg-indigo-600 border-indigo-600 text-white'
                      : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <Check className={`w-3 h-3 ${checked ? 'opacity-100' : 'opacity-30'}`} />
                  <span className="truncate max-w-[160px]">{s.title}</span>
                  <span className="font-mono text-[10px] opacity-75">({s.coder})</span>
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={broadcastPromptText}
              onChange={(e) => setBroadcastPromptText(e.target.value)}
              placeholder="Единая задача или /команда для одновременного запуска во всех выбранных сессиях..."
              className="flex-1 min-w-0 px-3 py-2 text-xs rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
            />
            <button
              type="submit"
              disabled={broadcastBusy || broadcastTargets.length === 0 || !broadcastPromptText.trim()}
              className="px-3.5 py-2 rounded-md bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium whitespace-nowrap disabled:opacity-40"
            >
              {broadcastBusy ? 'Отправляю…' : `Отправить выбранным (${broadcastTargets.length})`}
            </button>
          </div>
        </form>
      )}

      {/* Inline Multi-Agent Consensus Arena Panel */}
      {consensusArenaOpen && (
        <div className="p-4 rounded-xl bg-white dark:bg-[#111827] border border-purple-500/40 space-y-3">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <span className="p-1 rounded bg-purple-500/10 text-purple-500">
                <Brain className="w-4 h-4" />
              </span>
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Арена консенсуса двух агентов (Multi-Agent Debate &amp; Consensus)
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Параллельное решение одной задачи двумя независимыми кодерами со сравнением и синтезом единого патча
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setConsensusArenaOpen(false)}
              className="p-1 rounded text-slate-400 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 space-y-1">
              <label className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">Кодер A</label>
              <select
                value={consensusCoderA}
                onChange={(e) => setConsensusCoderA(e.target.value as RemoteCoderKind)}
                className="w-full px-2 py-1.5 rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700"
              >
                {CODERS.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label} ({c.defaultModel})
                  </option>
                ))}
              </select>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 space-y-1">
              <label className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">Кодер B</label>
              <select
                value={consensusCoderB}
                onChange={(e) => setConsensusCoderB(e.target.value as RemoteCoderKind)}
                className="w-full px-2 py-1.5 rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700"
              >
                {CODERS.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label} ({c.defaultModel})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              value={consensusPrompt}
              onChange={(e) => setConsensusPrompt(e.target.value)}
              placeholder="Задача для состязания агентов (напр. Исправить утечку памяти в буфере)..."
              className="flex-1 px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-xs font-mono"
            />
            <button
              type="button"
              disabled={consensusBusy || !consensusPrompt.trim()}
              onClick={() => {
                setConsensusBusy(true);
                setConsensusErr(null);
                void apiPost<{
                  ok: boolean;
                  agreementScore: number;
                  sharedKeywords: string[];
                  coderAProposal: string;
                  coderBProposal: string;
                  synthesizedPatch: string;
                  unifiedRationale: string;
                  matchedFiles: string[];
                  blake3: string;
                  mode: 'live_llm' | 'workspace_static_analysis';
                }>('/api/agents/consensus', {
                  prompt: consensusPrompt.trim(),
                  coderA: consensusCoderA,
                  coderB: consensusCoderB,
                })
                  .then((res) => {
                    setConsensusResult({
                      agreementScore: res.agreementScore,
                      sharedKeywords: res.sharedKeywords ?? [],
                      coderAProposal: res.coderAProposal,
                      coderBProposal: res.coderBProposal,
                      synthesizedPatch: res.synthesizedPatch,
                      unifiedRationale: res.unifiedRationale,
                      matchedFiles: res.matchedFiles ?? [],
                      blake3: res.blake3 ?? '',
                      mode: res.mode ?? 'workspace_static_analysis',
                    });
                  })
                  .catch((err) => {
                    setConsensusErr((err as Error).message);
                  })
                  .finally(() => {
                    setConsensusBusy(false);
                  });
              }}
              className="px-4 py-2 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-xs font-medium disabled:opacity-40 whitespace-nowrap"
            >
              {consensusBusy ? 'Анализ…' : 'Запустить консенсус'}
            </button>
          </div>

          {consensusErr && (
            <div role="alert" className="px-3 py-2 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-500">
              {consensusErr}
            </div>
          )}

          {consensusResult && (
            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-purple-500/30 space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
                <span className="font-semibold text-purple-400">
                  Согласие агентов: {consensusResult.agreementScore}% · {consensusResult.mode === 'live_llm' ? 'Live LLM' : 'Анализ кода'} · blake3:{consensusResult.blake3.slice(0, 10)}
                </span>
                <span className="text-slate-500 text-[11px]">{consensusResult.unifiedRationale}</span>
              </div>

              {(consensusResult.matchedFiles.length > 0 || consensusResult.sharedKeywords.length > 0) && (
                <div className="flex flex-wrap gap-2 text-[11px] font-mono text-slate-400">
                  {consensusResult.matchedFiles.length > 0 && (
                    <span>
                      Файлы: <strong className="text-slate-200">{consensusResult.matchedFiles.slice(0, 4).join(', ')}</strong>
                    </span>
                  )}
                  {consensusResult.sharedKeywords.length > 0 && (
                    <span>
                      Инварианты: <strong className="text-purple-300">{consensusResult.sharedKeywords.join(', ')}</strong>
                    </span>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 font-mono text-[11px]">
                <pre className="p-2.5 rounded bg-slate-900 border border-slate-800 text-slate-300 whitespace-pre-wrap break-words">
                  {consensusResult.coderAProposal}
                </pre>
                <pre className="p-2.5 rounded bg-slate-900 border border-slate-800 text-slate-300 whitespace-pre-wrap break-words">
                  {consensusResult.coderBProposal}
                </pre>
              </div>

              <div className="space-y-1">
                <span className="font-semibold text-emerald-400 font-mono text-[11px] block">
                  Единый синтезированный патч:
                </span>
                <pre className="p-2.5 rounded bg-emerald-950/30 border border-emerald-500/40 text-emerald-300 font-mono text-[11px] whitespace-pre-wrap break-words">
                  {consensusResult.synthesizedPatch}
                </pre>
              </div>

              {activeSession && (
                <button
                  type="button"
                  onClick={() => {
                    void bridge.sendSessionPrompt(
                      activeSession.id,
                      `Применить синтезированный консенсус-патч:\n${consensusResult.synthesizedPatch}`
                    );
                    setConsensusArenaOpen(false);
                    notify('Синтезированный консенсус-патч отправлен в активную сессию агента.');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium"
                >
                  <Check className="w-3.5 h-3.5" />
                  Применить патч в сессию «{activeSession.title}»
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Agent Power Suite Panel: Search, Prompt Playbook, Analytics, Compare, Guardrails, Bookmarks, Batch Ops */}
      <AgentPowerSuitePanel
        open={powerPanelOpen}
        initialSection={powerPanelSection}
        sessions={bridge.sessions}
        activeSessionId={activeSession?.id ?? null}
        onClose={() => setPowerPanelOpen(false)}
        onSelectSession={(sid) => {
          setSelectedSessionId(sid);
          setPowerPanelOpen(false);
        }}
        onInsertPrompt={(text, sendNow) => {
          if (sendNow) {
            void handleSend(text);
          } else {
            setPromptInput(text);
            notify('Шаблон вставлен в поле ввода промпта.');
          }
          setPowerPanelOpen(false);
        }}
        onCompactActive={() => void handleCompactContext()}
        onRefreshSessions={async () => {
          await bridge.refreshStatus();
        }}
        onNotify={notify}
        bookmarksVersion={bookmarksVersion}
      />

      {actionNotice && (
        <div
          role="status"
          className="px-4 py-2 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-700 dark:text-slate-200"
        >
          <span>{actionNotice}</span>
          <button type="button" onClick={() => setActionNotice(null)} className="text-slate-400 hover:text-slate-200">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Inline New Session Creator */}
      {creatingNew && (
        <form
          onSubmit={(e) => void handleCreateSession(e)}
          className="p-4 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
        >
          <div className="md:col-span-5 space-y-1">
            <label className="text-xs font-medium text-slate-600 dark:text-slate-400">Название сессии</label>
            <input
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Например: Рефакторинг маршрутизатора и тесты"
              className="w-full px-3 py-2 text-xs rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
            />
          </div>
          <div className="md:col-span-3 space-y-1">
            <label className="text-xs font-medium text-slate-600 dark:text-slate-400">Кодер</label>
            <select
              value={newCoder}
              onChange={(e) => setNewCoder(e.target.value as RemoteCoderKind)}
              className="w-full px-3 py-2 text-xs rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
            >
              {CODERS.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label} ({c.defaultModel})
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-2 space-y-1">
            <label className="text-xs font-medium text-slate-600 dark:text-slate-400">Режим</label>
            <select
              value={newMode}
              onChange={(e) => setNewMode(e.target.value as ExecutionMode)}
              className="w-full px-3 py-2 text-xs rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
            >
              {EXECUTION_MODES.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-2 flex items-center gap-2">
            <button type="submit" className={`flex-1 px-3 py-2 text-xs font-medium rounded-md whitespace-nowrap ${accentBtn}`}>
              Создать
            </button>
            <button
              type="button"
              onClick={() => setCreatingNew(false)}
              className="px-2.5 py-2 text-xs rounded-md border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </form>
      )}

      {/* Main Responsive Workstation with Collapsible Sessions & Inspector Rails */}
      <div className="flex flex-col xl:flex-row gap-3 items-stretch">
        {/* LEFT RAIL: Active Agent Sessions & Connected Nodes */}
        {showSessionsRail && (
        <aside className="xl:w-[240px] shrink-0 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden xl:h-[calc(100vh-195px)] xl:min-h-[620px]">
          <div className="p-3 border-b border-slate-200 dark:border-slate-800 space-y-2 shrink-0">
            <div className="flex items-center justify-between gap-1.5">
              <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0">
                Сессии ({filteredSessions.length})
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowImportJson((v) => !v)}
                  className="text-[11px] text-emerald-600 dark:text-emerald-400 hover:underline inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <Upload className="w-3 h-3" />
                  Импорт
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateTab('mobile')}
                  className="text-[11px] text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <QrCode className="w-3 h-3" />
                  QR / CLI
                </button>
              </div>
            </div>

            {showImportJson && (
              <form
                onSubmit={(e) => void handleImportSessionJson(e)}
                className="p-2 rounded border border-emerald-500/40 bg-slate-50 dark:bg-slate-950/70 space-y-1.5"
              >
                <textarea
                  rows={3}
                  value={importJsonDraft}
                  onChange={(e) => setImportJsonDraft(e.target.value)}
                  aria-label="JSON-снимок сессии для импорта"
                  placeholder='{"schemaVersion":"omni-session-v1","session":{"title":"...","coder":"claude_code"}}'
                  className="w-full px-2 py-1 text-[11px] font-mono rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 resize-y"
                />
                <div className="flex items-center justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => setShowImportJson(false)}
                    className="px-2 py-0.5 text-[11px] rounded border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                  >
                    Отмена
                  </button>
                  <button
                    type="submit"
                    disabled={importJsonBusy || !importJsonDraft.trim()}
                    className="px-2.5 py-0.5 text-[11px] font-medium rounded bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-40"
                  >
                    {importJsonBusy ? 'Импорт…' : 'Импортировать сессию'}
                  </button>
                </div>
              </form>
            )}

            {/* Live Session Search + Coder Filter + Subagents & Archive Switches */}
            <div className="flex items-center gap-1.5">
              <div className="relative flex-1 min-w-0">
                <Search className="w-3 h-3 text-slate-400 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={sessionSearchQuery}
                  onChange={(e) => setSessionSearchQuery(e.target.value)}
                  aria-label="Поиск сессий"
                  placeholder="Поиск сессий…"
                  className="w-full pl-6 pr-2 py-1 text-[11px] rounded bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-500"
                />
              </div>
              <select
                aria-label="Фильтр по кодеру"
                value={coderFilter}
                onChange={(e) => setCoderFilter(e.target.value as RemoteCoderKind | 'all')}
                className="px-2 py-1 text-[11px] rounded bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 shrink-0"
              >
                <option value="all">Все кодеры</option>
                <option value="antigravity">Antigravity</option>
                <option value="opencode">OpenCode</option>
                <option value="claude_code">Claude Code</option>
                <option value="cursor">Cursor</option>
                <option value="codex">Codex CLI</option>
                <option value="omnicoder">OmniCoder</option>
              </select>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShowSubagents((v) => !v)}
                title="Показать или скрыть фоновые субагент-сессии"
                className={`flex-1 py-1 px-2 text-[11px] font-medium rounded border whitespace-nowrap transition-colors ${
                  showSubagents
                    ? 'border-cyan-500 bg-cyan-50 dark:bg-cyan-950/40 text-cyan-700 dark:text-cyan-300'
                    : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:border-slate-400'
                }`}
              >
                Субагенты ({sessionGroup.subagentCount})
              </button>
              <button
                type="button"
                onClick={() => setShowArchivedSessions((v) => !v)}
                className={`flex-1 py-1 px-2 text-[11px] font-medium rounded border whitespace-nowrap transition-colors ${
                  showArchivedSessions
                    ? 'border-amber-500 bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300'
                    : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:border-slate-400'
                }`}
              >
                Архив ({archivedSessionsCount})
              </button>
            </div>
            {sessionGroup.cleanableSubagentIds.length > 0 && !showArchivedSessions && (
              <div className="flex items-center justify-between text-[10px] font-mono text-slate-500 dark:text-slate-400">
                <span>Завершённых субагентов: {sessionGroup.cleanableSubagentIds.length}</span>
                <button
                  type="button"
                  onClick={() => {
                    void Promise.all(
                      sessionGroup.cleanableSubagentIds.map((id) => bridge.updateSession(id, { archived: true })),
                    ).then(() => notify(`Перемещено в архив субагентов: ${sessionGroup.cleanableSubagentIds.length}.`));
                  }}
                  className="text-blue-600 dark:text-blue-400 hover:underline"
                >
                  Убрать в архив
                </button>
              </div>
            )}
          </div>

          <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-[500px] overflow-y-auto">
            {filteredSessions.length === 0 && (
              <div className="p-4 text-xs text-slate-500 dark:text-slate-400">
                {showArchivedSessions ? 'Архивных сессий нет.' : 'Сессии по фильтру не найдены.'}
              </div>
            )}
            {filteredSessions.map((sess) => {
              const selected = sess.id === activeSession?.id;
              const pct = Math.min(100, Math.round((sess.contextUsedTokens / (sess.contextLimitTokens || 200000)) * 100));
              const doneT = sess.todos.filter((t) => t.status === 'done').length;
              const pendingD = sess.diffProposals.filter((d) => d.status === 'pending').length;
              const childCount = childCountBySessionId[sess.id] || 0;
              return (
                <div
                  key={sess.id}
                  className={`group flex items-start justify-between gap-1.5 py-2.5 transition-colors ${
                    sess.parentSessionId ? 'pl-6 pr-3' : 'px-3'
                  } ${
                    selected
                      ? 'bg-blue-50/70 dark:bg-blue-950/35'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedSessionId(sess.id)}
                    className="flex-1 min-w-0 text-left space-y-1"
                  >
                    <div className="flex items-center gap-1.5">
                      {sess.pinned ? (
                        <Pin className="w-3 h-3 shrink-0 text-amber-500" />
                      ) : (
                        <Bot className={`w-3.5 h-3.5 shrink-0 ${selected ? 'text-blue-600 dark:text-blue-400' : 'text-slate-400'}`} />
                      )}
                      <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {sess.title}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono truncate">
                      {sess.subagentRole ? `sub:${sess.subagentRole} · ` : ''}
                      {sess.executionMode.toUpperCase()} · {sess.coder} · {sess.model}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-1 gap-y-0.5 text-[10px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                      <span className="whitespace-nowrap">ctx {pct}%</span>
                      <span aria-hidden="true">·</span>
                      <span className="whitespace-nowrap">{doneT}/{sess.todos.length}</span>
                      {childCount > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-indigo-600 dark:text-indigo-400 whitespace-nowrap shrink-0">суб {childCount}</span>
                        </>
                      )}
                      {pendingD > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-amber-600 dark:text-amber-400 whitespace-nowrap shrink-0">diff {pendingD}</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span
                        className={`whitespace-nowrap shrink-0 ${
                          sess.status === 'running'
                            ? 'text-amber-600 dark:text-amber-400'
                            : sess.daemonDeviceId
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {sess.status === 'running' ? 'в работе' : sess.daemonDeviceId ? 'CLI' : 'готов'}
                      </span>
                    </div>
                  </button>

                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      aria-label={sess.pinned ? `Открепить сессию ${sess.title}` : `Закрепить сессию ${sess.title}`}
                      title={sess.pinned ? 'Открепить' : 'Закрепить вверху'}
                      onClick={() => void handleTogglePin(sess.id, Boolean(sess.pinned))}
                      className={`p-1 rounded transition-colors ${
                        sess.pinned
                          ? 'text-amber-500 opacity-100'
                          : 'text-slate-400 opacity-60 group-hover:opacity-100 hover:text-amber-500'
                      }`}
                    >
                      <Pin className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      aria-label={sess.archived ? `Вернуть из архива ${sess.title}` : `В архив ${sess.title}`}
                      title={sess.archived ? 'Вернуть из архива' : 'Архивировать'}
                      onClick={() => void handleToggleArchive(sess.id, Boolean(sess.archived))}
                      className="p-1 rounded text-slate-400 opacity-60 group-hover:opacity-100 hover:text-blue-500"
                    >
                      <Archive className="w-3 h-3" />
                    </button>
                    {bridge.sessions.length > 1 && (
                      <button
                        type="button"
                        aria-label={`Удалить сессию ${sess.title}`}
                        onClick={() => void handleDeleteSession(sess.id)}
                        className="p-1 rounded text-slate-400 opacity-60 group-hover:opacity-100 hover:text-red-500"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="p-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 space-y-1.5">
            <div className="flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-300">
              <span className="inline-flex items-center gap-1.5">
                <Radio className="w-3.5 h-3.5 text-emerald-500" />
                Узлы моста
              </span>
              <span className="font-mono tabular-nums text-[11px] text-slate-500">
                {bridge.status?.devices.filter((d) => d.online).length ?? 1} онлайн
              </span>
            </div>
            <div className="space-y-1 text-[11px] font-mono text-slate-500 dark:text-slate-400">
              {(bridge.status?.devices ?? []).slice(0, 3).map((dev) => (
                <div key={dev.id} className="flex items-center justify-between gap-2">
                  <span className="truncate">{dev.name}</span>
                  <span className={dev.online ? 'text-emerald-600 dark:text-emerald-400 shrink-0' : 'shrink-0'}>
                    {dev.online ? 'online' : 'offline'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </aside>
        )}

        {/* CENTER WORKSPACE: Spacious Flexible Chat & Composer */}
        <section className="flex-1 min-w-0 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 flex flex-col h-[calc(100vh-195px)] min-h-[620px] overflow-hidden">
          {activeSession && (
            <div className="relative border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0E131F] shrink-0">
              <div className="px-3 py-2 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setShowSessionsRail((v) => !v)}
                  title={showSessionsRail ? 'Скрыть список сессий' : 'Показать список сессий'}
                  aria-label={showSessionsRail ? 'Скрыть список сессий' : 'Показать список сессий'}
                  className={`p-1.5 rounded border transition-colors shrink-0 ${
                    showSessionsRail
                      ? 'border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white'
                      : 'border-blue-500 bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400'
                  }`}
                >
                  <PanelLeft className="w-3.5 h-3.5" />
                </button>
                {renamingSession ? (
                  <form onSubmit={(e) => void handleSaveRename(e)} className="flex items-center gap-1.5 flex-1 min-w-0">
                    <input
                      type="text"
                      value={renameDraft}
                      onChange={(e) => setRenameDraft(e.target.value)}
                      autoFocus
                      aria-label="Новое название сессии"
                      className="flex-1 min-w-0 px-2 py-1 text-xs rounded bg-white dark:bg-slate-950 border border-blue-500 text-slate-900 dark:text-slate-100 focus:outline-none"
                    />
                    <button
                      type="submit"
                      aria-label="Сохранить название сессии"
                      className="p-1 rounded bg-blue-600 text-white hover:bg-blue-700"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRenamingSession(false);
                        setRenameDraft(activeSession.title);
                      }}
                      aria-label="Отменить переименование"
                      className="p-1 rounded border border-slate-300 dark:border-slate-700 text-slate-500"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </form>
                ) : (
                  <div className="flex items-center gap-1.5 min-w-0 flex-1">
                    <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {activeSession.title}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setRenameDraft(activeSession.title);
                        setRenamingSession(true);
                      }}
                      aria-label="Переименовать сессию"
                      title="Переименовать сессию"
                      className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 shrink-0"
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setConnectPanelOpen(true)}
                      title="Настройки подключения бэкенда"
                      className="px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 font-mono text-[10px] text-slate-600 dark:text-slate-300 hover:border-blue-500 shrink-0"
                    >
                      {activeSession.daemonDeviceId
                        ? 'daemon'
                        : activeSession.providerId === 'prov-omniroute' || activeSession.model.startsWith('omniroute/')
                          ? 'omniroute'
                          : activeSession.lastBackendUsed?.split(':')[0] || 'auto'}
                    </button>
                    {activeSession.worktreeBranch && (
                      <button
                        type="button"
                        onClick={() => setInspectorTab('mesh')}
                        className="px-1.5 py-0.5 rounded border border-emerald-500/40 font-mono text-[10px] text-emerald-600 dark:text-emerald-400 shrink-0"
                      >
                        wt:{activeSession.worktreeBranch}
                      </button>
                    )}
                  </div>
                )}

                <div className="flex items-center gap-2 shrink-0 text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  <span title="Использование контекстного окна" className="inline-flex items-center gap-1">
                    <span>ctx {contextPct}%</span>
                    <span className="w-8 h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden inline-block">
                      <span
                        className={`block h-full ${contextPct > 75 ? 'bg-amber-500' : 'bg-blue-600'}`}
                        style={{ width: `${Math.max(4, contextPct)}%` }}
                      />
                    </span>
                  </span>
                  {activeAccount && (
                    <span className="hidden sm:inline" title={activeAccount.label}>
                      5ч:{activeAccount.quota5hPct}%
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => setMoreActionsOpen((v) => !v)}
                    aria-expanded={moreActionsOpen}
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded border text-[11px] font-sans font-medium transition-colors whitespace-nowrap shrink-0 ${
                      moreActionsOpen
                        ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-blue-500'
                    }`}
                  >
                    <span>Действия</span>
                    <ChevronDown className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowInspectorRail((v) => !v)}
                    title={showInspectorRail ? 'Скрыть инспектор' : 'Показать инспектор'}
                    aria-label={showInspectorRail ? 'Скрыть инспектор' : 'Показать инспектор'}
                    className={`p-1.5 rounded border transition-colors shrink-0 ${
                      showInspectorRail
                        ? 'border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white'
                        : 'border-blue-500 bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400'
                    }`}
                  >
                    <PanelRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {moreActionsOpen && (
                <div className="px-3.5 py-2.5 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0F17] space-y-2.5 text-[11px]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <label className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
                        <span>Мышление:</span>
                        <select
                          aria-label="Усилие рассуждений"
                          value={activeSession.reasoningEffort}
                          onChange={(e) => void handleEffortChange(e.target.value as ReasoningEffort)}
                          className="px-1.5 py-0.5 rounded bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200"
                        >
                          {EFFORT_OPTIONS.map((o) => (
                            <option key={o.id} value={o.id}>{o.label}</option>
                          ))}
                        </select>
                      </label>
                      <label className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
                        <span>Права:</span>
                        <select
                          aria-label="Политика разрешений"
                          value={activeSession.permissionPolicy}
                          onChange={(e) => void handlePolicyChange(e.target.value as PermissionPolicy)}
                          className="px-1.5 py-0.5 rounded bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200"
                        >
                          {POLICY_OPTIONS.map((p) => (
                            <option key={p.id} value={p.id}>{p.label}</option>
                          ))}
                        </select>
                      </label>
                    </div>
                    <div className="font-mono text-[10px] text-slate-500">
                      {activeSession.metrics?.totalToolCalls ?? 0} вызов. · {activeSession.metrics?.avgLatencyMs ?? 0} мс · экон. {formatTokens(activeSession.metrics?.tokensSavedEst ?? 0)}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={undoRedoBusy || !(activeSession.undoStack && activeSession.undoStack.length > 0)}
                      onClick={() => void handleUndoTurn()}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 hover:border-blue-500 disabled:opacity-40"
                    >
                      <Undo2 className="w-3 h-3" /> Undo
                    </button>
                    <button
                      type="button"
                      disabled={undoRedoBusy || !(activeSession.redoStack && activeSession.redoStack.length > 0)}
                      onClick={() => void handleRedoTurn()}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 hover:border-blue-500 disabled:opacity-40"
                    >
                      <Redo2 className="w-3 h-3" /> Redo
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCompactContext()}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 hover:border-blue-500"
                    >
                      <Minimize2 className="w-3 h-3" /> Сжать (/compact)
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleForkSession()}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 hover:border-indigo-500"
                    >
                      <GitFork className="w-3 h-3" /> Fork
                    </button>
                    <button
                      type="button"
                      disabled={distillHarvesting}
                      onClick={() => void handleHarvestToDistill()}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 hover:border-emerald-500 disabled:opacity-50"
                    >
                      <Sparkles className="w-3 h-3 text-emerald-500" /> {distillHarvesting ? '…' : 'В Distill'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCreateCheckpoint()}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 hover:border-blue-500"
                    >
                      <BookmarkPlus className="w-3 h-3" /> Чекпоинт
                    </button>
                    <button
                      type="button"
                      onClick={handleExportTranscript}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 hover:border-blue-500"
                    >
                      <Download className="w-3 h-3" /> .md
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleExportSessionJson()}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 hover:border-emerald-500 font-mono"
                    >
                      JSON
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleClearHistory()}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 text-red-600 dark:text-red-400 hover:border-red-500"
                    >
                      <Eraser className="w-3 h-3" /> Очистить
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Pending Diff Notice Bar */}
          {pendingDiffsCount > 0 && (
            <div className="px-3.5 py-2 border-b border-amber-300/60 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/30 flex items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 text-amber-800 dark:text-amber-200 font-medium">
                <FileDiff className="w-3.5 h-3.5" />
                Ожидают проверки Diff-патчи: {pendingDiffsCount}
              </span>
              <button
                type="button"
                onClick={() => setInspectorTab('diff')}
                className="text-xs font-semibold text-amber-700 dark:text-amber-300 hover:underline whitespace-nowrap"
              >
                Открыть Diff →
              </button>
            </div>
          )}

          {/* Live Synchronized Messages Stream with Collapsible Tool Calls */}
          <div
            className={`flex-1 min-h-0 overflow-y-auto p-3.5 space-y-3 ${
              isOpenCodeMode ? 'bg-slate-950/95 text-slate-100' : 'bg-slate-50/40 dark:bg-[#0B0F17]/60'
            }`}
          >
            {activeSession?.messages.map((m) => {
              const isUser = m.role === 'user';
              const isTool = m.role === 'tool';
              const isSystem = m.role === 'system';
              const referencedFiles = !isUser ? extractFilePaths(m.content) : [];
              const parsedThinking = !isUser ? extractThinkingBlock(m.content) : { thinking: null, answer: m.content };
              const isEditingThis = editingMessageId === m.id;

              return (
                <div
                  key={m.id}
                  className={`group rounded-lg px-3.5 py-2.5 text-xs leading-relaxed ${
                    isUser
                      ? `ml-8 ${isOpenCodeMode ? 'bg-emerald-700 text-white' : 'bg-blue-600 text-white'}`
                      : isTool
                        ? 'bg-slate-900 text-cyan-300 border border-slate-800 font-mono text-[11px]'
                        : isSystem
                          ? isOpenCodeMode
                            ? 'bg-slate-900/70 border border-slate-800 text-slate-400'
                            : 'bg-slate-100 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
                          : isOpenCodeMode
                            ? 'bg-[#0E1525] border border-emerald-900/60 text-slate-100'
                            : 'bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1 text-[11px] font-mono opacity-75">
                    <span>
                      {isUser
                        ? m.deviceName || 'Вы (Desktop)'
                        : isTool
                          ? `tool · ${m.toolName ?? 'engine'}`
                          : isSystem
                            ? `система · ${m.coder}`
                            : `${m.coder} · ${m.toolName ?? 'agent'}`}
                    </span>
                    <span className="tabular-nums">
                      {m.durationMs
                        ? `${m.durationMs} мс`
                        : new Date(m.ts).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>

                  {/* Collapsible Inline Tool-Call Trace Cards */}
                  {m.toolCalls && m.toolCalls.length > 0 && (
                    <div className="mb-2 space-y-1">
                      {m.toolCalls.map((tc) => renderToolCallCard(tc))}
                    </div>
                  )}

                  {/* Collapsible Extended Thinking (<think>...</think>) Disclosure */}
                  {parsedThinking.thinking && (
                    <details className="mb-2 rounded border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/70 text-[11px]">
                      <summary className="px-2.5 py-1.5 cursor-pointer select-none inline-flex items-center gap-1.5 font-mono text-slate-600 dark:text-slate-300">
                        <Brain className="w-3 h-3 text-indigo-500" />
                        Ход рассуждений (Thinking · {parsedThinking.thinking.length} симв.)
                      </summary>
                      <pre className="px-2.5 pb-2 pt-1 border-t border-slate-200/60 dark:border-slate-800 whitespace-pre-wrap break-words font-mono text-[10px] text-slate-500 dark:text-slate-400 max-h-44 overflow-y-auto">
                        {parsedThinking.thinking}
                      </pre>
                    </details>
                  )}

                  {isUser ? (
                    isEditingThis ? (
                      <div className="space-y-2">
                        <textarea
                          rows={2}
                          value={editMessageDraft}
                          onChange={(e) => setEditMessageDraft(e.target.value)}
                          aria-label="Редактировать запрос"
                          className="w-full p-2 rounded bg-white/95 text-slate-900 text-xs font-sans focus:outline-none"
                        />
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setEditingMessageId(null)}
                            className="px-2 py-1 rounded bg-white/15 hover:bg-white/25 text-white text-[11px]"
                          >
                            Отмена
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleSaveEditedMessage(m.id)}
                            className="px-2.5 py-1 rounded bg-slate-950 text-white text-[11px] font-medium hover:bg-slate-900"
                          >
                            Отправить заново
                          </button>
                        </div>
                      </div>
                    ) : (
                      <pre className={`whitespace-pre-wrap break-words ${isOpenCodeMode ? 'font-mono text-[11px]' : 'font-sans text-xs'}`}>
                        {m.content}
                      </pre>
                    )
                  ) : (
                    <AgentMarkdown
                      content={parsedThinking.answer}
                      mono={isOpenCodeMode || isTool}
                      onOpenFileRef={(filePath) => void handlePeekFile(filePath)}
                    />
                  )}

                  {/* OpenCode Turn-Level Per-Message Actions */}
                  {!isEditingThis && (
                    <div
                      className={`mt-2 pt-1.5 border-t flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] font-mono ${
                        isUser
                          ? 'border-white/20 text-white/85'
                          : 'border-slate-200/50 dark:border-slate-800/80 text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => void handleCopyMessage(m.id, m.content)}
                        className="inline-flex items-center gap-1 hover:underline"
                      >
                        <Copy className="w-2.5 h-2.5" />
                        {copiedMessageId === m.id ? 'Скопировано' : 'Копировать'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleBookmarkMessage(m.id)}
                        className="inline-flex items-center gap-1 hover:underline"
                        title="Добавить сообщение в закладки"
                      >
                        <Bookmark className="w-2.5 h-2.5" />
                        Закладка
                      </button>
                      {!isUser && !isSystem && !isTool && (
                        <button
                          type="button"
                          onClick={() => void handleExtractTodosFromMessage(m.id)}
                          className="inline-flex items-center gap-1 hover:underline"
                          title="Извлечь чек-лист/шаги в план сессии"
                        >
                          <ListPlus className="w-2.5 h-2.5" />
                          → В план
                        </button>
                      )}
                      {isUser && (
                        <>
                          <button
                            type="button"
                            onClick={() => void handleSend(m.content)}
                            className="hover:underline"
                          >
                            Повторить
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingMessageId(m.id);
                              setEditMessageDraft(m.content);
                            }}
                            className="hover:underline"
                          >
                            Изменить
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleForkAtMessage(m.id)}
                            className="hover:underline"
                          >
                            Ветвить отсюда
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleRevertToMessage(m.id)}
                            className="hover:underline"
                          >
                            Откатить до сюда
                          </button>
                        </>
                      )}
                    </div>
                  )}

                  {(m.proofBlake3 || referencedFiles.length > 0) && (
                    <div className="mt-1.5 pt-1.5 border-t border-slate-200/20 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
                      {m.proofBlake3 ? <span className="text-slate-400">BLAKE3: {m.proofBlake3}</span> : <span />}
                      {referencedFiles.length > 0 && (
                        <div className="flex flex-wrap gap-2">
                          {referencedFiles.map((f) => (
                            <button
                              key={f}
                              type="button"
                              onClick={() => void handlePeekFile(f)}
                              className="inline-flex items-center gap-1 text-blue-500 dark:text-blue-400 hover:underline"
                            >
                              <FileCode2 className="w-3 h-3" />
                              {f}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}

            {activeSession?.status === 'running' && (
              <div
                data-testid="desktop-live-steps"
                className="rounded-lg px-3.5 py-2.5 bg-slate-900/95 border border-cyan-700/60 font-mono text-[11px] space-y-1.5"
              >
                <div className="flex items-center gap-2 text-[11px] text-cyan-300">
                  <span className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse shrink-0" />
                  <span>
                    {activeLiveSteps.length > 0
                      ? `Автономный цикл выполняется · шагов: ${activeLiveSteps.length}`
                      : 'Агент планирует и выбирает инструменты…'}
                  </span>
                </div>
                {activeLiveSteps.map((step) => (
                  <div
                    key={step.id}
                    className="px-2.5 py-1 rounded bg-slate-950/90 border border-slate-800 flex items-center justify-between gap-2 text-[10px]"
                  >
                    <span className="truncate text-slate-200">
                      <span className="text-cyan-400">{step.tool}</span>{' '}
                      <span className="text-slate-400">{step.args}</span>
                    </span>
                    <span
                      className={`shrink-0 tabular-nums ${
                        step.status === 'ok'
                          ? 'text-emerald-400'
                          : step.status === 'blocked'
                            ? 'text-amber-400'
                            : 'text-rose-400'
                      }`}
                    >
                      {step.status} · {step.durationMs} мс
                    </span>
                  </div>
                ))}
              </div>
            )}

            {activeStreaming && (
              <div className="rounded-lg px-3.5 py-2.5 bg-slate-900 border border-emerald-700/60 font-mono text-[11px] text-emerald-300">
                <div className="text-[10px] text-emerald-400 mb-1">stream · внешний CLI-демон ПК</div>
                <pre className="whitespace-pre-wrap break-words">{activeStreaming}</pre>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Attached @Files Context Bar (compact — only renders when files, picker, or queue are active) */}
          {activeSession && (activeSession.contextFiles.length > 0 || filePickerOpen || activeSession.promptQueue.length > 0) && (
            <div className="px-3.5 py-2 border-t border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-[#0E131F] space-y-2 relative shrink-0">
              {activeSession.contextFiles.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                {activeSession.contextFiles.map((cf) => (
                  <span
                    key={cf.path}
                    className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded border border-blue-300/70 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/40 font-mono text-[11px] text-blue-800 dark:text-blue-200"
                  >
                    <button
                      type="button"
                      onClick={() => void handlePeekFile(cf.path)}
                      className="hover:underline truncate max-w-[160px]"
                    >
                      @{cf.path}
                    </button>
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">{cf.lines}с</span>
                    <button
                      type="button"
                      aria-label={`Открепить ${cf.path}`}
                      onClick={() => void handleDetachFile(cf.path)}
                      className="text-slate-400 hover:text-red-500"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
              )}

              {filePickerOpen && (
                <div className="p-2.5 rounded-md bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 space-y-2">
                  <div className="flex items-center gap-1.5">
                    <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <input
                      type="text"
                      value={fileSearchQuery}
                      onChange={(e) => setFileSearchQuery(e.target.value)}
                      placeholder="Поиск файла (например: remote, App.tsx, server)..."
                      className="flex-1 min-w-0 bg-transparent text-xs text-slate-900 dark:text-slate-100 focus:outline-none"
                    />
                    <button type="button" onClick={() => setFilePickerOpen(false)} className="text-slate-400 hover:text-slate-200">
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="max-h-36 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/80 text-xs font-mono">
                    {fileSearchBusy ? (
                      <div className="py-2 text-slate-400">Поиск по рабочему пространству…</div>
                    ) : fileSearchResults.length === 0 ? (
                      <div className="py-2 text-slate-400">Файлы не найдены.</div>
                    ) : (
                      fileSearchResults.map((f) => (
                        <button
                          key={f.path}
                          type="button"
                          onClick={() => void handleAttachFile(f.path)}
                          className="w-full py-1.5 px-1.5 flex items-center justify-between gap-2 text-left hover:bg-slate-100 dark:hover:bg-slate-900 text-slate-700 dark:text-slate-200"
                        >
                          <span className="truncate">{f.path}</span>
                          <span className="text-[10px] text-slate-400 shrink-0 tabular-nums">{f.bytes} Б</span>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}

              {/* Prompt Queue Banner with per-item remove */}
              {activeSession.promptQueue.length > 0 && (
                <div className="p-2 rounded bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1 text-[11px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-slate-700 dark:text-slate-300">
                      Очередь промптов ({activeSession.promptQueue.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => void bridge.clearPromptQueue(activeSession.id)}
                      className="text-red-500 hover:underline shrink-0"
                    >
                      Очистить все
                    </button>
                  </div>
                  <div className="space-y-1 max-h-24 overflow-y-auto">
                    {activeSession.promptQueue.map((qp, idx) => (
                      <div
                        key={`${idx}-${qp.slice(0, 12)}`}
                        className="flex items-center justify-between gap-2 px-2 py-1 rounded bg-white dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800"
                      >
                        <span className="truncate text-slate-700 dark:text-slate-300">
                          {idx + 1}. {qp}
                        </span>
                        <button
                          type="button"
                          aria-label={`Удалить задачу ${idx + 1} из очереди`}
                          onClick={() => void bridge.removeQueuedPrompt(activeSession.id, idx)}
                          className="p-0.5 text-slate-400 hover:text-red-500 shrink-0"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Antigravity Mobile Inline HITL Approval Cards right above composer */}
          {pendingApprovals.length > 0 && (
            <div className="shrink-0 px-3.5 py-2 border-t border-amber-300/70 dark:border-amber-800/70 bg-amber-50/75 dark:bg-amber-950/35 space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-amber-800 dark:text-amber-200">
                <span className="inline-flex items-center gap-1.5">
                  <ShieldAlert className="w-3.5 h-3.5 text-amber-500" />
                  Ожидает подтверждения HITL ({pendingApprovals.length})
                </span>
                <button
                  type="button"
                  onClick={() => setInspectorTab('hitl')}
                  className="text-[11px] font-medium hover:underline whitespace-nowrap"
                >
                  Все запросы →
                </button>
              </div>
              {pendingApprovals.slice(0, 1).map((item) => (
                <div
                  key={item.id}
                  className="px-2.5 py-1.5 rounded bg-white dark:bg-slate-950 border border-amber-300/70 dark:border-amber-800/60 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0 font-mono text-[11px] text-slate-900 dark:text-slate-100 truncate">
                    <span className="text-amber-600 dark:text-amber-400 mr-1.5">[{item.riskLevel}]</span>
                    {item.commandOrAction}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => void bridge.decideHitl(item.id, 'approved')}
                      className="px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-medium whitespace-nowrap"
                    >
                      1 раз
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleApproveHitlWithRule(item.id, item.commandOrAction)}
                      className="px-2 py-1 rounded border border-emerald-500/70 text-emerald-700 dark:text-emerald-300 text-[11px] font-medium hover:bg-emerald-50 dark:hover:bg-emerald-950/50 whitespace-nowrap"
                    >
                      Allow
                    </button>
                    <button
                      type="button"
                      onClick={() => void bridge.decideHitl(item.id, 'rejected')}
                      className="px-2 py-1 rounded bg-red-600 hover:bg-red-700 text-white text-[11px] font-medium whitespace-nowrap"
                    >
                      Отклонить
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Cursor-Grade Integrated Composer Card */}
          <div className="relative shrink-0 p-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0E131F]">
            {/* Slash Command Autocomplete Popup */}
            {slashSuggestions.length > 0 && (
              <div
                role="listbox"
                aria-label="Подсказки slash-команд"
                className="absolute bottom-full left-3 right-3 mb-1.5 z-30 max-h-60 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0F1A] shadow-xl divide-y divide-slate-100 dark:divide-slate-800"
              >
                {slashSuggestions.map((spec, idx) => (
                  <button
                    key={spec.cmd}
                    type="button"
                    role="option"
                    aria-selected={idx === slashFocusIdx}
                    onMouseEnter={() => setSlashFocusIdx(idx)}
                    onClick={() => applySlashTemplate(spec)}
                    className={`w-full px-3 py-2 flex items-center justify-between gap-3 text-left text-xs transition-colors ${
                      idx === slashFocusIdx
                        ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-200'
                        : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-900'
                    }`}
                  >
                    <span className="font-mono font-semibold shrink-0">{spec.label}</span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{spec.description}</span>
                  </button>
                ))}
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSend();
              }}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 focus-within:border-blue-500 transition-colors overflow-hidden"
            >
              {promptInput.trimStart().startsWith('!') && (
                <div className="px-3 py-1 border-b border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-950/40 flex items-center justify-between gap-2 text-[11px] font-mono text-emerald-700 dark:text-emerald-300">
                  <span className="inline-flex items-center gap-1.5 truncate">
                    <Terminal className="w-3 h-3 shrink-0" />
                    !shell режим · запуск в DCG-песочнице
                  </span>
                  <span className="text-[10px] opacity-75">Enter → выполнить</span>
                </div>
              )}

              <textarea
                ref={promptInputRef as unknown as React.RefObject<HTMLTextAreaElement>}
                rows={3}
                value={promptInput}
                onChange={(e) => {
                  setSlashDismissed(false);
                  setPromptInput(e.target.value);
                }}
                onKeyDown={(e) => {
                  if (slashSuggestions.length > 0) {
                    if (e.key === 'ArrowDown') {
                      e.preventDefault();
                      setSlashFocusIdx((i) => (i + 1) % slashSuggestions.length);
                      return;
                    }
                    if (e.key === 'ArrowUp') {
                      e.preventDefault();
                      setSlashFocusIdx((i) => (i - 1 + slashSuggestions.length) % slashSuggestions.length);
                      return;
                    }
                    if (e.key === 'Tab') {
                      e.preventDefault();
                      const chosen = slashSuggestions[slashFocusIdx] ?? slashSuggestions[0];
                      if (chosen) applySlashTemplate(chosen);
                      return;
                    }
                    if (e.key === 'Escape') {
                      setSlashDismissed(true);
                      return;
                    }
                  }
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    if (promptInput.trim()) void handleSend();
                  }
                }}
                placeholder={
                  activeSession?.executionMode === 'plan'
                    ? 'Опишите цель — агент построит план без изменения файлов…'
                    : activeSession?.executionMode === 'ask'
                      ? 'Задайте вопрос по кодовой базе и прикреплённым @файлам…'
                      : 'Поставьте задачу агенту, введите / для команд или ! для запуска в shell…'
                }
                className="w-full px-3 pt-2.5 pb-1.5 bg-transparent text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none resize-none"
              />

              {/* Unified Bottom Composer Control Strip — strictly single-line controls */}
              <div className="px-3 py-2 border-t border-slate-100 dark:border-slate-800/80 space-y-2">
                {activeSession && (
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <div
                      role="group"
                      aria-label="Режим работы агента"
                      className="inline-flex p-0.5 rounded bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shrink-0"
                    >
                      {EXECUTION_MODES.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          title={m.hint}
                          onClick={() => void handleModeChange(m.id)}
                          className={`px-2 py-1 text-[11px] font-semibold rounded transition-colors whitespace-nowrap shrink-0 ${
                            activeSession.executionMode === m.id
                              ? m.id === 'plan'
                                ? 'bg-indigo-600 text-white'
                                : m.id === 'auto'
                                  ? 'bg-amber-600 text-white'
                                  : m.id === 'ask'
                                    ? 'bg-slate-700 text-white'
                                    : 'bg-blue-600 text-white'
                              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                    <div className="flex items-center gap-1.5 min-w-0 flex-1 justify-end">
                      <select
                        aria-label="Выбрать кодер для сессии"
                        value={activeSession.coder}
                        onChange={(e) => void handleCoderChange(e.target.value as RemoteCoderKind)}
                        className="px-1.5 py-1 text-[11px] font-medium rounded bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 shrink-0"
                      >
                        {CODERS.map((c) => (
                          <option key={c.id} value={c.id}>{c.label}</option>
                        ))}
                      </select>
                      <select
                        aria-label="Выбрать модель для сессии"
                        value={activeSession.model}
                        onChange={(e) => void handleModelChange(e.target.value)}
                        className="px-1.5 py-1 text-[11px] font-mono rounded bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 min-w-[165px] max-w-[260px] flex-1"
                      >
                        {availableModelOptions.map((m) => (
                          <option key={m.value} value={m.value}>{m.label}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <div className="flex flex-wrap items-center gap-1 min-w-0">
                    {activeSession && (
                      <button
                        type="button"
                        onClick={() => setFilePickerOpen((v) => !v)}
                        title="Прикрепить файлы проекта (@файл)"
                        className={`inline-flex items-center gap-1 px-1.5 py-1 rounded border text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                          filePickerOpen || activeSession.contextFiles.length > 0
                            ? 'border-blue-500 text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/30'
                            : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-blue-500'
                        }`}
                      >
                        <AtSign className="w-3 h-3" />
                        @файл
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setSlashDismissed(false);
                        setPromptInput((prev) => (prev.startsWith('/') ? '' : '/'));
                        promptInputRef.current?.focus();
                      }}
                      title="Команды и макросы (/)"
                      className="px-1.5 py-1 rounded border border-slate-200 dark:border-slate-700 text-[11px] font-mono text-slate-600 dark:text-slate-300 hover:border-blue-500 whitespace-nowrap shrink-0"
                    >
                      / команды
                    </button>
                    {activeSession && (
                      <button
                        type="button"
                        onClick={() => void handleToggleAutoAccept()}
                        title="Автоматическое одобрение безопасных шагов"
                        className={`px-1.5 py-1 rounded border text-[11px] font-mono transition-colors whitespace-nowrap shrink-0 ${
                          activeSession.autoAccept
                            ? 'border-emerald-500 bg-emerald-600 text-white'
                            : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:border-emerald-500'
                        }`}
                      >
                        Auto: {activeSession.autoAccept ? 'ВКЛ' : 'ВЫКЛ'}
                      </button>
                    )}
                    {onPlanInOrchestrator && promptInput.trim() && (
                      <button
                        type="button"
                        title="Открыть задачу в Авто-Оркестраторе (DAG)"
                        onClick={() => onPlanInOrchestrator(promptInput.trim())}
                        className="px-1.5 py-1 rounded border border-slate-200 dark:border-slate-700 text-[11px] text-slate-700 dark:text-slate-200 hover:border-blue-500 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                      >
                        <Workflow className="w-3 h-3" />
                        DAG
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setPromptInput(
                          'Провести аудит безопасности репозитория, проверить отсутствие утечек секретов в git и валидировать BLAKE3 CAS целостность.'
                        )
                      }
                      title="Вставить пресет аудита безопасности"
                      className="px-1.5 py-1 rounded border border-slate-200 dark:border-slate-700 text-[11px] text-slate-600 dark:text-slate-300 hover:border-emerald-500 hover:text-emerald-600 dark:hover:text-emerald-400 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                    >
                      <ShieldCheck className="w-3 h-3" />
                      Аудит
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setPromptInput(
                          'Используя навыки TubeLabHQ/youtube-research-skills (yt-niche-finder, yt-outlier-reverse, yt-comment-mining), проанализируй нишу «AI-агенты и локальные LLM»: спрос, конкуренция, RPM, 3 выброса 2x–22x, боли зрителей и 5 заголовков CTR (45–68 символов).'
                        )
                      }
                      title="Вставить YouTube Research (TubeLabHQ) пресет"
                      className="px-1.5 py-1 rounded border border-slate-200 dark:border-slate-700 text-[11px] text-slate-600 dark:text-slate-300 hover:border-rose-500 hover:text-rose-600 dark:hover:text-rose-400 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                    >
                      <Video className="w-3 h-3" />
                      YouTube
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0 ml-auto">
                    {(sending || activeSession?.status === 'running') && (
                      <button
                        type="button"
                        onClick={() => void handleStopRun()}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-red-600 hover:bg-red-700 text-white text-xs font-medium whitespace-nowrap shrink-0"
                      >
                        <RotateCcw className="w-3 h-3" />
                        Стоп
                      </button>
                    )}
                    <button
                      type="submit"
                      disabled={!promptInput.trim()}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium transition-colors disabled:opacity-40 whitespace-nowrap shrink-0 ${accentBtn}`}
                    >
                      <Send className="w-3.5 h-3.5" />
                      {sending ? 'В очередь' : 'Отправить'}
                    </button>
                  </div>
                </div>
              </div>
            </form>
          </div>
        </section>

        {/* RIGHT RAIL: Collapsible 4-Group Agent Inspector */}
        {showInspectorRail && (
        <aside className="xl:w-[308px] shrink-0 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col xl:h-[calc(100vh-195px)] xl:min-h-[620px]">
          <div
            role="tablist"
            aria-label="Инспектор активного агента"
            className="grid grid-cols-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0E131F] text-xs font-medium shrink-0"
          >
            <button
              type="button"
              role="tab"
              aria-selected={inspectorTab === 'plan'}
              onClick={() => setInspectorTab('plan')}
              className={`py-2.5 px-2 text-center transition-colors border-b-2 whitespace-nowrap ${
                inspectorTab === 'plan'
                  ? 'border-blue-600 text-blue-600 dark:text-blue-400'
                  : 'border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              План ({activeSession?.todos.length ?? 0})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={inspectorTab === 'diff' || inspectorTab === 'hitl'}
              onClick={() => setInspectorTab(pendingApprovals.length > 0 && pendingDiffsCount === 0 ? 'hitl' : 'diff')}
              className={`py-2.5 px-2 text-center transition-colors border-b-2 whitespace-nowrap ${
                inspectorTab === 'diff' || inspectorTab === 'hitl'
                  ? 'border-amber-600 text-amber-600 dark:text-amber-400'
                  : 'border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Правки ({pendingDiffsCount + pendingApprovals.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={inspectorTab === 'skills' || inspectorTab === 'subagents' || inspectorTab === 'mesh'}
              onClick={() => setInspectorTab('skills')}
              className={`py-2.5 px-2 text-center transition-colors border-b-2 whitespace-nowrap ${
                inspectorTab === 'skills' || inspectorTab === 'subagents' || inspectorTab === 'mesh'
                  ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
                  : 'border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Среда
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={inspectorTab === 'pty'}
              onClick={() => setInspectorTab('pty')}
              className={`py-2.5 px-2 text-center transition-colors border-b-2 whitespace-nowrap ${
                inspectorTab === 'pty'
                  ? 'border-emerald-600 text-emerald-600 dark:text-emerald-400'
                  : 'border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Терминал
            </button>
          </div>

          {(inspectorTab === 'diff' || inspectorTab === 'hitl') && (
            <div className="px-3 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-[#0B0F17] flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setInspectorTab('diff')}
                className={`flex-1 py-1 px-2 rounded text-[11px] font-medium transition-colors ${
                  inspectorTab === 'diff'
                    ? 'bg-amber-600 text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-800'
                }`}
              >
                Diff-патчи ({pendingDiffsCount})
              </button>
              <button
                type="button"
                onClick={() => setInspectorTab('hitl')}
                className={`flex-1 py-1 px-2 rounded text-[11px] font-medium transition-colors ${
                  inspectorTab === 'hitl'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-800'
                }`}
              >
                HITL и Профиль ({pendingApprovals.length})
              </button>
            </div>
          )}

          {(inspectorTab === 'skills' || inspectorTab === 'subagents' || inspectorTab === 'mesh') && (
            <div className="px-3 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-[#0B0F17] flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setInspectorTab('skills')}
                className={`flex-1 py-1 px-2 rounded text-[11px] font-medium transition-colors ${
                  inspectorTab === 'skills'
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-800'
                }`}
              >
                Навыки
              </button>
              <button
                type="button"
                onClick={() => setInspectorTab('subagents')}
                className={`flex-1 py-1 px-2 rounded text-[11px] font-medium transition-colors ${
                  inspectorTab === 'subagents'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-800'
                }`}
              >
                Права / Суб.
              </button>
              <button
                type="button"
                onClick={() => setInspectorTab('mesh')}
                className={`flex-1 py-1 px-2 rounded text-[11px] font-medium transition-colors ${
                  inspectorTab === 'mesh'
                    ? 'bg-cyan-600 text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-800'
                }`}
              >
                Worktree / Мост
              </button>
            </div>
          )}

          <div className="p-4 space-y-4 max-h-[820px] overflow-y-auto">
            {/* TAB 1: LIVE PLAN / CHECKLIST (TODOS) */}
            {inspectorTab === 'plan' && activeSession && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                    <ListTodo className="w-4 h-4 text-blue-500" />
                    Интерактивный план задачи
                  </span>
                  <div className="flex items-center gap-2 text-[11px] font-mono tabular-nums text-slate-500">
                    <span>
                      {todosDoneCount}/{activeSession.todos.length}
                    </span>
                    {activeSession.todos.length > 0 && (
                      <button
                        type="button"
                        onClick={() => void bridge.manageTodo(activeSession.id, { action: 'clear' })}
                        className="text-red-500 hover:underline font-sans"
                      >
                        Очистить
                      </button>
                    )}
                  </div>
                </div>

                {/* Progress bar */}
                {activeSession.todos.length > 0 && (
                  <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-emerald-500 transition-all"
                      style={{
                        width: `${Math.round((todosDoneCount / activeSession.todos.length) * 100)}%`,
                      }}
                    />
                  </div>
                )}

                <form onSubmit={(e) => void handleAddTodo(e)} className="flex gap-1.5">
                  <input
                    type="text"
                    value={newTodoTitle}
                    onChange={(e) => setNewTodoTitle(e.target.value)}
                    placeholder="Добавить пункт плана для агента..."
                    className="flex-1 min-w-0 px-2.5 py-1.5 text-xs rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                  />
                  <button
                    type="submit"
                    disabled={!newTodoTitle.trim()}
                    className="px-3 py-1.5 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium disabled:opacity-40"
                  >
                    Добавить
                  </button>
                </form>

                {activeSession.todos.length === 0 ? (
                  <div className="p-3 rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                    Переключитесь в режим <strong>Plan</strong> и отправьте цель — агент автоматически сформирует пошаговый чек-лист с инструментами.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-md overflow-hidden">
                    {activeSession.todos.map((item) => (
                      <div key={item.id} className="p-2.5 bg-white dark:bg-slate-950/60 flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => void bridge.manageTodo(activeSession.id, { action: 'toggle', todoId: item.id })}
                          className="flex items-start gap-2 text-left min-w-0 flex-1"
                        >
                          {item.status === 'done' ? (
                            <SquareCheck className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                          ) : (
                            <Square className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                          )}
                          <div className="min-w-0">
                            <div
                              className={`text-xs font-medium leading-snug ${
                                item.status === 'done'
                                  ? 'line-through text-slate-400'
                                  : 'text-slate-900 dark:text-slate-100'
                              }`}
                            >
                              {item.title}
                            </div>
                            {item.detail && (
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                                {item.detail}
                              </div>
                            )}
                          </div>
                        </button>
                        {item.status !== 'done' && (
                          <button
                            type="button"
                            disabled={runningTodoId === item.id}
                            onClick={() => void handleRunTodo(item.id)}
                            title="Выполнить этот шаг агентом"
                            className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:border-blue-500 disabled:opacity-40"
                          >
                            <Play className="w-3 h-3" />
                            {runningTodoId === item.id ? '…' : 'Шаг'}
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {/* Quick Checkpoints Preview inside Plan tab */}
                <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-900 dark:text-slate-100">
                    <span className="inline-flex items-center gap-1.5">
                      <History className="w-3.5 h-3.5 text-indigo-500" />
                      Чекпоинты отката ({activeSession.checkpoints.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCreateCheckpoint()}
                      className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                    >
                      + Снимок
                    </button>
                  </div>
                  {activeSession.checkpoints.length === 0 ? (
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Чекпоинты создаются автоматически перед запусками в Agent/Auto и перед применением Diff-патчей.
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {activeSession.checkpoints.slice(0, 4).map((cp) => (
                        <div
                          key={cp.id}
                          className="px-2.5 py-2 rounded border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">{cp.label}</div>
                            <div className="text-[10px] font-mono text-slate-500 tabular-nums">
                              {new Date(cp.createdAt).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })} · {cp.messageCount} сообщ. · {cp.merkleHash.slice(0, 8)}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleRewind(cp.id)}
                            className="shrink-0 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:border-amber-500 hover:text-amber-600 dark:hover:text-amber-400"
                          >
                            Откатить
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 2: UNIFIED DIFF REVIEW & REWIND */}
            {inspectorTab === 'diff' && activeSession && (
              <div className="space-y-4">
                {/* Create / Edit Real Diff Proposal */}
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 inline-flex items-center gap-1.5">
                    <FileDiff className="w-4 h-4 text-amber-500" />
                    Редактор патчей (Unified Diff)
                  </div>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={diffFilePath}
                      onChange={(e) => setDiffFilePath(e.target.value)}
                      placeholder="package.json или src/..."
                      className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-mono rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                    />
                    <button
                      type="button"
                      disabled={diffBusy}
                      onClick={() => void handleLoadDiffFile()}
                      className="px-2.5 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-blue-500 whitespace-nowrap"
                    >
                      Загрузить
                    </button>
                  </div>

                  {/* Real AI Patch Proposal inside Diff Tab */}
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={aiDiffInstruction}
                      onChange={(e) => setAiDiffInstruction(e.target.value)}
                      placeholder="Задача для AI-патча (или пусто для авто-ревью)..."
                      className="flex-1 min-w-0 px-2.5 py-1.5 text-xs rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                    />
                    <button
                      type="button"
                      disabled={aiDiffBusy || !diffFilePath.trim()}
                      onClick={() => void handleGenerateAiDiff()}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-cyan-600 hover:bg-cyan-700 text-white text-xs font-medium disabled:opacity-40 whitespace-nowrap"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      {aiDiffBusy ? 'Анализ…' : 'AI-патч'}
                    </button>
                  </div>

                  {diffOriginalLoaded !== null && (
                    <div className="space-y-2">
                      <input
                        type="text"
                        value={diffTitle}
                        onChange={(e) => setDiffTitle(e.target.value)}
                        placeholder="Описание патча..."
                        className="w-full px-2.5 py-1.5 text-xs rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                      />
                      <textarea
                        rows={6}
                        value={diffDraftContent}
                        onChange={(e) => setDiffDraftContent(e.target.value)}
                        className="w-full p-2.5 rounded-md bg-slate-950 border border-slate-800 font-mono text-[11px] text-slate-200 leading-relaxed"
                      />
                      <button
                        type="button"
                        disabled={diffBusy || diffDraftContent === diffOriginalLoaded}
                        onClick={() => void handleCreateDiffProposal()}
                        className="w-full py-1.5 rounded-md bg-amber-600 hover:bg-amber-700 text-white text-xs font-medium disabled:opacity-40"
                      >
                        Сформировать Unified Diff для ревью
                      </button>
                    </div>
                  )}
                </div>

                {/* Diff Proposals List */}
                <div className="space-y-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Патчи сессии ({activeSession.diffProposals.length})
                  </div>
                  {activeSession.diffProposals.length === 0 ? (
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Нет патчей. Выполните <span className="font-mono">/diff package.json</span> в чате или загрузите файл выше.
                    </div>
                  ) : (
                    activeSession.diffProposals.map((dp) => (
                      <div
                        key={dp.id}
                        className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/70 overflow-hidden"
                      >
                        <div className="px-3 py-2 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-xs">
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">{dp.title}</div>
                            <div className="font-mono text-[10px] text-slate-500 truncate">
                              {dp.filePath} · <span className="text-emerald-600 dark:text-emerald-400">+{dp.addedLines}</span>{' '}
                              <span className="text-red-500">-{dp.removedLines}</span> · {dp.status}
                            </div>
                          </div>
                        </div>

                        <div className="p-2.5 bg-slate-950 font-mono text-[10px] leading-relaxed max-h-40 overflow-y-auto">
                          {dp.unifiedDiff.split('\n').slice(0, 32).map((line, i) => (
                            <div
                              key={i}
                              className={
                                line.startsWith('+') && !line.startsWith('+++')
                                  ? 'text-emerald-400 bg-emerald-950/40 px-1'
                                  : line.startsWith('-') && !line.startsWith('---')
                                    ? 'text-red-400 bg-red-950/40 px-1'
                                    : 'text-slate-400 px-1'
                              }
                            >
                              {line || ' '}
                            </div>
                          ))}
                        </div>

                        {dp.status === 'pending' && (
                          <div className="p-2 grid grid-cols-2 gap-1.5 border-t border-slate-200 dark:border-slate-800">
                            <button
                              type="button"
                              onClick={() => void handleResolveDiff(dp.id, 'apply')}
                              className="py-1.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium inline-flex items-center justify-center gap-1"
                            >
                              <Check className="w-3.5 h-3.5" />
                              Применить на диск
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleResolveDiff(dp.id, 'reject')}
                              className="py-1.5 rounded border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-red-500 text-xs font-medium inline-flex items-center justify-center gap-1"
                            >
                              <X className="w-3.5 h-3.5" />
                              Отклонить
                            </button>
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>

                {/* Full Checkpoints & Rewind */}
                <div className="space-y-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Чекпоинты и откат состояния
                  </div>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={checkpointLabel}
                      onChange={(e) => setCheckpointLabel(e.target.value)}
                      placeholder="Метка снимка (необязательно)..."
                      className="flex-1 min-w-0 px-2.5 py-1.5 text-xs rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                    />
                    <button
                      type="button"
                      onClick={() => void handleCreateCheckpoint()}
                      className="px-3 py-1.5 rounded-md bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium whitespace-nowrap"
                    >
                      Сохранить
                    </button>
                  </div>
                  <div className="space-y-1.5">
                    {activeSession.checkpoints.map((cp) => (
                      <div
                        key={cp.id}
                        className="p-2.5 rounded border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">{cp.label}</div>
                          <div className="text-[10px] font-mono text-slate-500">
                            {new Date(cp.createdAt).toLocaleTimeString('ru-RU')} · {cp.messageCount} сообщ.
                            {cp.fileBackups?.length ? ` · бэкап: ${cp.fileBackups.length} файл.` : ''}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleRewind(cp.id)}
                          className="shrink-0 px-2.5 py-1 rounded bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-[11px] font-medium"
                        >
                          Откатить
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Recently Modified Workspace Files (Real Filesystem Scanner) */}
                <div className="space-y-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                      <Clock className="w-3.5 h-3.5 text-blue-500" />
                      Недавно изменённые файлы проекта
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleRefreshRecentFiles()}
                      disabled={recentLoading}
                      aria-label="Обновить список изменённых файлов"
                      className="p-1 rounded border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white"
                    >
                      <RefreshCw className={`w-3 h-3 ${recentLoading ? 'animate-spin' : ''}`} />
                    </button>
                  </div>
                  <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-md max-h-52 overflow-y-auto">
                    {recentFiles.length === 0 ? (
                      <div className="p-2.5 text-xs text-slate-500">
                        {recentLoading ? 'Сканирование рабочего пространства…' : 'Нет доступных файлов.'}
                      </div>
                    ) : (
                      recentFiles.map((rf) => (
                        <div
                          key={rf.path}
                          className="px-2.5 py-1.5 bg-white dark:bg-slate-950/50 flex items-center justify-between gap-2 text-[11px]"
                        >
                          <div className="min-w-0">
                            <div className="font-mono text-slate-800 dark:text-slate-200 truncate">{rf.path}</div>
                            <div className="font-mono text-[10px] text-slate-500 tabular-nums">
                              {(rf.bytes / 1024).toFixed(1)} КБ · {rf.blake3Prefix}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0 font-mono text-[10px]">
                            <button
                              type="button"
                              onClick={() => void handleAttachFile(rf.path)}
                              className="px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 text-blue-600 dark:text-blue-400 hover:border-blue-500"
                            >
                              +@
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleLoadDiffFile(rf.path)}
                              className="px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 text-amber-600 dark:text-amber-400 hover:border-amber-500"
                            >
                              Diff
                            </button>
                            {onOpenFileInIde && (
                              <button
                                type="button"
                                onClick={() => onOpenFileInIde(rf.path)}
                                className="px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 text-emerald-600 dark:text-emerald-400 hover:border-emerald-500"
                              >
                                IDE
                              </button>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 3: SESSION-PINNED SKILLS & MCP SERVERS */}
            {inspectorTab === 'skills' && activeSession && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                    <Layers className="w-4 h-4 text-indigo-500 shrink-0" />
                    Навыки и MCP
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-mono text-[11px] text-slate-500 tabular-nums whitespace-nowrap">
                      {activeSession.pinnedSkills.length} нав. · {activeSession.pinnedMcps.length} MCP
                    </span>
                    <button
                      type="button"
                      onClick={() => setConnectPanelOpen(true)}
                      className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 text-[10px] font-medium text-blue-600 dark:text-blue-400 hover:border-blue-500 whitespace-nowrap"
                    >
                      Кодер / Внешние MCP
                    </button>
                  </div>
                </div>

                <input
                  type="text"
                  value={skillsQuery}
                  onChange={(e) => setSkillsQuery(e.target.value)}
                  placeholder="Фильтр навыков и MCP-серверов..."
                  className="w-full px-2.5 py-1.5 text-xs rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                />

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    <span>Навыки агента ({filteredSkills.length})</span>
                    <span className="font-mono text-[10px]">инъекция SKILL.md в цикл</span>
                  </div>
                  <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-md max-h-56 overflow-y-auto">
                    {filteredSkills.map((sk) => {
                      const pinned = activeSession.pinnedSkills.includes(sk.id);
                      const inspecting = inspectingSkillId === sk.id;
                      return (
                        <div
                          key={sk.id}
                          className={`px-2.5 py-2 flex items-center justify-between gap-2 transition-colors ${
                            pinned
                              ? 'bg-indigo-50/70 dark:bg-indigo-950/35'
                              : 'bg-white dark:bg-slate-950/40 hover:bg-slate-50 dark:hover:bg-slate-900/50'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => void handleToggleSkill(sk.id)}
                            className="flex-1 min-w-0 flex items-center gap-2 text-left"
                          >
                            <CheckSquare className={`w-4 h-4 shrink-0 ${pinned ? 'text-indigo-600 dark:text-indigo-400' : 'text-slate-300 dark:text-slate-700'}`} />
                            <div className="min-w-0">
                              <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">{sk.title}</div>
                              <div className="text-[10px] font-mono text-slate-500 truncate">{sk.id} · {sk.category}</div>
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleInspectSkill(sk.id)}
                            className={`shrink-0 px-2 py-1 rounded text-[10px] font-mono border transition-colors ${
                              inspecting
                                ? 'border-indigo-500 bg-indigo-600 text-white'
                                : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-indigo-500'
                            }`}
                          >
                            SKILL.md
                          </button>
                        </div>
                      );
                    })}
                  </div>

                  {inspectingSkillId && (
                    <div className="p-2.5 rounded-md border border-indigo-400/50 bg-slate-50 dark:bg-slate-950 space-y-2">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-mono font-semibold text-indigo-600 dark:text-indigo-400 truncate">
                          {skillDocMeta?.dirRel || inspectingSkillId}/SKILL.md
                        </span>
                        <div className="flex items-center gap-2 shrink-0 font-mono text-[10px] text-slate-500 tabular-nums">
                          {skillDocMeta && <span>~{skillDocMeta.tokensEst} ток.</span>}
                          <button
                            type="button"
                            onClick={() => setInspectingSkillId(null)}
                            className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                            aria-label="Закрыть SKILL.md"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                      {skillDocLoading ? (
                        <div className="text-[11px] font-mono text-slate-500">Загрузка с диска…</div>
                      ) : (
                        <>
                          <textarea
                            rows={6}
                            value={skillDocContent}
                            onChange={(e) => setSkillDocContent(e.target.value)}
                            className="w-full p-2 rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 font-mono text-[11px] text-slate-900 dark:text-slate-100 leading-relaxed"
                          />
                          <button
                            type="button"
                            disabled={skillDocSaving || !skillDocContent.trim()}
                            onClick={() => void handleSaveSkillDoc()}
                            className="w-full py-1.5 rounded bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium disabled:opacity-40"
                          >
                            {skillDocSaving ? 'Сохранение…' : 'Сохранить SKILL.md на диск'}
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>

                <div className="space-y-1.5 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    <span>MCP-серверы сессии ({filteredMcps.length})</span>
                    <span className="font-mono text-[10px]">1-клик тест</span>
                  </div>
                  <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-md max-h-48 overflow-y-auto">
                    {filteredMcps.map((m) => {
                      const pinned = activeSession.pinnedMcps.includes(m.id);
                      const isTesting = testingMcpId === m.id;
                      return (
                        <div
                          key={m.id}
                          className={`px-2.5 py-2 flex items-center justify-between gap-2 transition-colors ${
                            pinned
                              ? 'bg-emerald-50/70 dark:bg-emerald-950/35'
                              : 'bg-white dark:bg-slate-950/40 hover:bg-slate-50 dark:hover:bg-slate-900/50'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => void handleToggleMcp(m.id)}
                            className="flex-1 min-w-0 flex items-center gap-2 text-left"
                          >
                            <CheckSquare className={`w-4 h-4 shrink-0 ${pinned ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-300 dark:text-slate-700'}`} />
                            <div className="min-w-0">
                              <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">{m.domainName}</div>
                              <div className="text-[10px] font-mono text-slate-500 truncate">{m.id} · {m.stack}</div>
                            </div>
                          </button>
                          <button
                            type="button"
                            disabled={isTesting}
                            onClick={() => void handleTestMcp(m.id)}
                            title={`Выполнить тестовый вызов ${m.tools[0] || m.id}`}
                            className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded text-[10px] font-mono border border-slate-200 dark:border-slate-700 text-emerald-700 dark:text-emerald-300 hover:border-emerald-500 disabled:opacity-40"
                          >
                            <Play className="w-2.5 h-2.5" />
                            {isTesting ? '…' : 'Тест'}
                          </button>
                        </div>
                      );
                    })}
                  </div>

                  {mcpTestResult && (
                    <div
                      className={`p-2.5 rounded-md border text-[11px] space-y-1 ${
                        mcpTestResult.ok
                          ? 'bg-emerald-950/20 border-emerald-500/40 text-slate-800 dark:text-slate-200'
                          : 'bg-red-950/20 border-red-500/40 text-red-700 dark:text-red-300'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 font-mono text-[10px]">
                        <span className="font-semibold truncate">
                          {mcpTestResult.serverId} → {mcpTestResult.tool}
                        </span>
                        <button
                          type="button"
                          onClick={() => setMcpTestResult(null)}
                          className="text-slate-400 hover:text-slate-200 shrink-0"
                          aria-label="Скрыть результат MCP теста"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                      <pre className="p-2 rounded bg-slate-950 text-emerald-300 font-mono text-[10px] max-h-32 overflow-y-auto whitespace-pre-wrap break-all">
                        {mcpTestResult.output}
                      </pre>
                    </div>
                  )}
                </div>

                {/* Per-Session System Rules (CLAUDE.md / .cursorrules) */}
                <div className="space-y-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                      <FileText className="w-3.5 h-3.5 text-blue-500" />
                      Правила сессии (System Rules / CLAUDE.md)
                    </span>
                    <span className="font-mono text-[10px] text-slate-500 tabular-nums">
                      ~{Math.ceil(rulesDraft.length / 3.8)} ток.
                    </span>
                  </div>
                  <textarea
                    rows={3}
                    value={rulesDraft}
                    onChange={(e) => setRulesDraft(e.target.value)}
                    placeholder="Например: Всегда пиши строгий TypeScript, проверяй BLAKE3 и не меняй существующие контракты API..."
                    className="w-full p-2 text-xs rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 leading-relaxed"
                  />
                  <button
                    type="button"
                    disabled={rulesSaving || rulesDraft === (activeSession.customRules ?? '')}
                    onClick={() => void handleSaveRules()}
                    className="w-full py-1.5 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium disabled:opacity-40"
                  >
                    {rulesSaving ? 'Сохраняю…' : 'Сохранить правила'}
                  </button>
                </div>

                {/* Persistent Custom Slash Macros Library */}
                <div className="space-y-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                      <Zap className="w-3.5 h-3.5 text-amber-500" />
                      Пользовательские /Макросы ({bridge.savedMacros.length})
                    </span>
                  </div>

                  <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-md max-h-40 overflow-y-auto">
                    {bridge.savedMacros.map((mac) => (
                      <div
                        key={mac.id}
                        className="px-2.5 py-1.5 bg-white dark:bg-slate-950/50 flex items-center justify-between gap-2"
                      >
                        <button
                          type="button"
                          onClick={() => void handleSend(mac.command)}
                          className="min-w-0 flex-1 text-left hover:text-blue-600 dark:hover:text-blue-400"
                        >
                          <div className="font-mono text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 truncate">
                            {mac.command}{' '}
                            <span className="font-sans font-normal text-slate-600 dark:text-slate-400">· {mac.title}</span>
                          </div>
                          <div className="text-[10px] text-slate-500 truncate">{mac.prompt}</div>
                        </button>
                        <button
                          type="button"
                          aria-label={`Удалить макрос ${mac.command}`}
                          onClick={() => void handleRemoveMacro(mac.id, mac.command)}
                          className="p-1 text-slate-400 hover:text-red-500 shrink-0"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>

                  <form onSubmit={(e) => void handleCreateMacro(e)} className="space-y-1.5">
                    <div className="grid grid-cols-2 gap-1.5">
                      <input
                        type="text"
                        value={macroCmd}
                        onChange={(e) => setMacroCmd(e.target.value)}
                        placeholder="/my-check"
                        className="px-2 py-1.5 text-xs font-mono rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                      />
                      <input
                        type="text"
                        value={macroTitle}
                        onChange={(e) => setMacroTitle(e.target.value)}
                        placeholder="Название"
                        className="px-2 py-1.5 text-xs rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                      />
                    </div>
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={macroPrompt}
                        onChange={(e) => setMacroPrompt(e.target.value)}
                        placeholder="Текст промпта или /команда при вызове..."
                        className="flex-1 min-w-0 px-2 py-1.5 text-xs rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                      />
                      <button
                        type="submit"
                        disabled={macroBusy || !macroCmd.trim() || !macroPrompt.trim()}
                        className="px-2.5 py-1.5 rounded-md bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium whitespace-nowrap disabled:opacity-40"
                      >
                        + Добавить
                      </button>
                    </div>
                  </form>
                </div>
              </div>
            )}

            {/* TAB 3B: ASYNCHRONOUS SUBAGENTS & GRANULAR PERMISSION MATRIX */}
            {inspectorTab === 'subagents' && activeSession && (
              <AgentSubagentsPermissionsPanel
                activeSession={activeSession}
                allSessions={bridge.sessions}
                onSelectSession={(sid) => setSelectedSessionId(sid)}
                onSpawnSubagent={handleSpawnSubagent}
                onMergeSubagent={handleMergeSubagent}
                onSavePermissionRules={handleSavePermissionRules}
              />
            )}

            {/* TAB 4: GIT WORKTREE ISOLATION + TASK SUB-ROUTER + P2P MULTI-AGENT HANDOFF */}
            {inspectorTab === 'mesh' && activeSession && (
              <div className="space-y-4">
                {/* 1. Git Worktree Isolator */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-900 dark:text-slate-100">
                    <span className="inline-flex items-center gap-1.5">
                      <GitFork className="w-3.5 h-3.5 text-emerald-500" />
                      Git Worktree Изоляция
                    </span>
                    <span className="font-mono text-[10px] text-slate-500">
                      {activeSession.worktreeSlug ? activeSession.worktreeSlug : 'основной корень'}
                    </span>
                  </div>

                  {activeSession.worktreeSlug ? (
                    <div className="p-2.5 rounded-md border border-emerald-500/40 bg-emerald-50/40 dark:bg-emerald-950/20 space-y-2">
                      <div className="text-[11px] font-mono text-emerald-700 dark:text-emerald-300 space-y-0.5">
                        <div>Ветка: {activeSession.worktreeBranch}</div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                          {activeSession.workspaceDir}
                        </div>
                      </div>
                      <div className="grid grid-cols-3 gap-1.5">
                        <button
                          type="button"
                          disabled={worktreeBusy}
                          onClick={() => void handleLoadWorktreeDiff()}
                          className="py-1.5 px-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:border-blue-500 disabled:opacity-40"
                        >
                          Diff
                        </button>
                        <button
                          type="button"
                          disabled={worktreeBusy}
                          onClick={() => void handleMergeWorktree()}
                          className="py-1.5 px-2 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-medium disabled:opacity-40"
                        >
                          Влить HEAD
                        </button>
                        <button
                          type="button"
                          disabled={worktreeBusy}
                          onClick={() => void handleRemoveWorktree()}
                          className="py-1.5 px-2 rounded border border-red-400/60 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 text-[11px] font-medium disabled:opacity-40"
                        >
                          Удалить
                        </button>
                      </div>
                      {worktreeStatusShort && (
                        <pre className="p-2 rounded bg-slate-950 text-amber-300 font-mono text-[10px] overflow-x-auto">
                          {worktreeStatusShort}
                        </pre>
                      )}
                      {worktreeDiffText !== null && (
                        <pre className="p-2 rounded bg-slate-950 text-emerald-300 font-mono text-[10px] max-h-40 overflow-y-auto whitespace-pre-wrap break-all">
                          {worktreeDiffText}
                        </pre>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          value={worktreeBranchInput}
                          onChange={(e) => setWorktreeBranchInput(e.target.value)}
                          placeholder="wt/agent-feature"
                          className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-mono rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                        />
                        <button
                          type="button"
                          disabled={worktreeBusy}
                          onClick={() => void handleCreateWorktree(false)}
                          className="px-3 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium whitespace-nowrap disabled:opacity-40"
                        >
                          {worktreeBusy ? '…' : 'Создать WT'}
                        </button>
                      </div>
                      {worktreeNeedsGitInit && (
                        <button
                          type="button"
                          disabled={worktreeBusy}
                          onClick={() => void handleCreateWorktree(true)}
                          className="w-full py-1.5 px-2.5 rounded-md border border-amber-500/60 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 text-[11px] font-medium hover:border-amber-500 disabled:opacity-40"
                        >
                          Инициализировать git-песочницу и создать Worktree
                        </button>
                      )}
                      <div className="text-[10px] text-slate-500 leading-relaxed">
                        Копирует файлы из <span className="font-mono">.worktreeinclude</span> и блокирует <span className="font-mono">.env*</span> / приватные ключи.
                      </div>
                    </div>
                  )}
                </div>

                {/* 2. Task Sub-Router & Spend Cap */}
                <div className="space-y-2.5 pt-3 border-t border-slate-200 dark:border-slate-800">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-900 dark:text-slate-100">
                    <span className="inline-flex items-center gap-1.5">
                      <Zap className="w-3.5 h-3.5 text-cyan-500" />
                      Task Sub-Router и Spend Cap ($)
                    </span>
                    <span className="font-mono text-[10px] tabular-nums text-slate-500">
                      потрачено ${(activeSession.metrics?.estimatedCostUsd ?? 0).toFixed(3)}
                    </span>
                  </div>

                  <label className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 cursor-pointer">
                    <div>
                      <div className="text-xs font-medium text-slate-900 dark:text-slate-100">Task-Aware Sub-Router</div>
                      <div className="text-[10px] text-slate-500">
                        Автовыбор маршрута (thinking / codeEdit / background / longContext)
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={activeSession.subRouterEnabled !== false}
                      disabled={budgetBusy}
                      onChange={() => void handleToggleSubRouter()}
                      className="rounded border-slate-300 text-cyan-600 focus:ring-cyan-500"
                    />
                  </label>

                  <form onSubmit={(e) => void handleSaveSpendCap(e)} className="flex items-center gap-1.5">
                    <div className="relative flex-1 min-w-0">
                      <span className="absolute left-2.5 top-1/2 -translate-y-1/2 font-mono text-xs text-slate-400">$</span>
                      <input
                        type="number"
                        step="0.25"
                        min="0"
                        value={spendCapDraft}
                        onChange={(e) => setSpendCapDraft(e.target.value)}
                        aria-label="Лимит бюджета Spend Cap в USD"
                        placeholder="0.00"
                        className="w-full pl-6 pr-2.5 py-1.5 text-xs font-mono tabular-nums rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={budgetBusy}
                      className="px-3 py-1.5 rounded-md bg-cyan-600 hover:bg-cyan-700 text-white text-xs font-medium whitespace-nowrap disabled:opacity-40"
                    >
                      Сохранить Cap
                    </button>
                  </form>
                  <div className="text-[10px] text-slate-500">
                    При превышении Spend Cap запрос принудительно уходит на локальный контур <span className="font-mono">omniroute/local-first</span>.
                  </div>
                </div>

                {/* 3. Two-Way P2P Multi-Agent Handoff */}
                <div className="space-y-2.5 pt-3 border-t border-slate-200 dark:border-slate-800">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-900 dark:text-slate-100">
                    <span className="inline-flex items-center gap-1.5">
                      <Share2 className="w-3.5 h-3.5 text-indigo-500" />
                      Two-Way P2P Мост (Handoff)
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleRefreshP2PChannels()}
                      disabled={p2pLoading}
                      aria-label="Обновить P2P каналы"
                      className="p-1 rounded border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white"
                    >
                      <RefreshCw className={`w-3 h-3 ${p2pLoading ? 'animate-spin' : ''}`} />
                    </button>
                  </div>

                  {bridge.sessions.filter((s) => s.id !== activeSession.id).length === 0 ? (
                    <div className="p-2.5 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-[11px] text-slate-500">
                      Создайте вторую сессию агента (кнопка «+» слева) для двустороннего P2P Handoff.
                    </div>
                  ) : (
                    <form onSubmit={(e) => void handleSendP2PHandoff(e)} className="space-y-2">
                      <div className="grid grid-cols-3 gap-1.5">
                        <select
                          aria-label="Целевая сессия P2P Handoff"
                          value={p2pTargetId}
                          onChange={(e) => setP2pTargetId(e.target.value)}
                          className="col-span-2 px-2 py-1.5 text-xs rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                        >
                          {bridge.sessions
                            .filter((s) => s.id !== activeSession.id)
                            .map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.title} ({s.coder})
                              </option>
                            ))}
                        </select>
                        <input
                          type="number"
                          min={1}
                          max={8}
                          value={p2pMaxHops}
                          onChange={(e) => setP2pMaxHops(Math.max(1, Math.min(8, Number(e.target.value) || 4)))}
                          title="maxHops (Loop Guard)"
                          aria-label="maxHops Loop Guard"
                          className="px-2 py-1.5 text-xs font-mono tabular-nums rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                        />
                      </div>

                      <textarea
                        rows={2}
                        value={p2pPrompt}
                        onChange={(e) => setP2pPrompt(e.target.value)}
                        placeholder="Передать подзадачу целевому агенту..."
                        className="w-full p-2 text-xs rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                      />

                      <div className="flex items-center justify-between gap-2">
                        <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={p2pAutoExec}
                            onChange={(e) => setP2pAutoExec(e.target.checked)}
                            className="rounded border-slate-300 text-indigo-600"
                          />
                          Авто-запуск на целевом агенте
                        </label>
                        <button
                          type="submit"
                          disabled={p2pBusy || !p2pPrompt.trim() || !p2pTargetId}
                          className="px-3 py-1.5 rounded-md bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium whitespace-nowrap disabled:opacity-40"
                        >
                          {p2pBusy ? 'Отправка…' : 'Отправить Handoff'}
                        </button>
                      </div>
                    </form>
                  )}

                  {/* P2P Channel History */}
                  <div className="space-y-1.5 max-h-48 overflow-y-auto">
                    {p2pChannels.length === 0 ? (
                      <div className="text-[11px] text-slate-500">История P2P-мостов пока пуста.</div>
                    ) : (
                      p2pChannels
                        .flatMap((ch) => ch.messages)
                        .slice(-6)
                        .reverse()
                        .map((msg) => (
                          <div
                            key={msg.id}
                            className={`p-2 rounded border text-[11px] space-y-1 ${
                              msg.loopBlocked
                                ? 'border-red-500/50 bg-red-50/40 dark:bg-red-950/20'
                                : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 font-mono text-[10px]">
                              <span className="truncate text-indigo-600 dark:text-indigo-400">
                                {msg.fromCoder} → {msg.toCoder}
                              </span>
                              <span className={msg.loopBlocked ? 'text-red-500 font-semibold' : 'text-slate-500'}>
                                hop {msg.hopIndex}/{msg.maxHops} · {msg.loopBlocked ? 'BLOCKED' : msg.status}
                              </span>
                            </div>
                            <div className="text-slate-800 dark:text-slate-200 line-clamp-2">{msg.prompt}</div>
                            {msg.replyExcerpt && (
                              <div className="text-[10px] font-mono text-emerald-700 dark:text-emerald-400 line-clamp-2">
                                ↳ {msg.replyExcerpt}
                              </div>
                            )}
                          </div>
                        ))
                    )}
                  </div>
                </div>

                {/* Competitive Best-of-N Multi-Agent Swarm Race */}
                <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
                    <span className="inline-flex items-center gap-1.5">
                      <Zap className="w-3.5 h-3.5 text-amber-500" />
                      Swarm Race (Best-of-N)
                    </span>
                    <span className="font-mono text-[10px] text-slate-500">параллельно 2–4 агента</span>
                  </div>

                  {bridge.sessions.length < 2 ? (
                    <div className="p-2.5 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-[11px] text-slate-500">
                      Для параллельной гонки агентов нужно минимум 2 сессии.
                    </div>
                  ) : (
                    <form onSubmit={(e) => void handleRunSwarmRace(e)} className="space-y-2">
                      <div className="flex flex-wrap gap-1">
                        {bridge.sessions.slice(0, 6).map((s, idx) => {
                          const effectiveSelected =
                            raceSessionIds.length > 0
                              ? raceSessionIds.includes(s.id)
                              : bridge.sessions.slice(0, 2).some((x) => x.id === s.id);
                          const shortTag = s.title.split('·')[0].trim().slice(0, 12);
                          return (
                            <button
                              key={s.id}
                              type="button"
                              title={s.title}
                              onClick={() => toggleRaceSessionId(s.id)}
                              className={`px-2 py-1 rounded border text-[10px] font-mono transition-colors ${
                                effectiveSelected
                                  ? 'bg-amber-600 border-amber-500 text-white'
                                  : 'bg-slate-50 dark:bg-slate-950 border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              {effectiveSelected ? '✓ ' : ''}{s.coder} #{idx + 1} · {shortTag}
                            </button>
                          );
                        })}
                      </div>

                      <textarea
                        rows={2}
                        value={racePrompt}
                        onChange={(e) => setRacePrompt(e.target.value)}
                        aria-label="Задача для конкурентной гонки агентов Swarm Race"
                        placeholder="Введите задачу для параллельного сравнения агентов..."
                        className="w-full p-2 text-xs rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                      />

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={raceIsolateWt}
                            onChange={(e) => setRaceIsolateWt(e.target.checked)}
                            className="rounded border-slate-300 text-emerald-600"
                          />
                          Изолировать в Worktrees
                        </label>
                        <button
                          type="submit"
                          disabled={raceBusy || !racePrompt.trim()}
                          className="px-3 py-1.5 rounded-md bg-amber-600 hover:bg-amber-700 text-white text-xs font-medium whitespace-nowrap disabled:opacity-40"
                        >
                          {raceBusy ? 'Гонка агентов…' : 'Запустить Swarm Race'}
                        </button>
                      </div>
                    </form>
                  )}

                  {raceResult && (
                    <div className="space-y-2">
                      <div className="p-2 rounded bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-500/40 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <span className="font-mono font-semibold text-emerald-800 dark:text-emerald-300">
                          Победитель: {raceResult.winnerCoder || '—'} · {raceResult.winnerScore}/100 (+{raceResult.marginVsRunnerUp})
                        </span>
                        {raceResult.winnerSessionId && (
                          <button
                            type="button"
                            disabled={racePromoting}
                            onClick={() => void handlePromoteSwarmWinner()}
                            className="px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-medium disabled:opacity-50"
                          >
                            {racePromoting ? 'Перенос…' : 'Перенести победителя в сессию'}
                          </button>
                        )}
                      </div>

                      <div className="space-y-1.5 max-h-56 overflow-y-auto">
                        {raceResult.contenders.map((c) => (
                          <div
                            key={c.sessionId}
                            className={`p-2 rounded border text-[11px] space-y-1 ${
                              c.isWinner
                                ? 'border-emerald-500/50 bg-emerald-50/30 dark:bg-emerald-950/20'
                                : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 font-mono text-[10px]">
                              <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                                #{c.rank} {c.coder} ({c.backendUsed})
                              </span>
                              <span className="shrink-0 tabular-nums text-emerald-600 dark:text-emerald-400 font-semibold">
                                {c.score}/100 · {c.latencyMs} мс
                              </span>
                            </div>
                            <div className="text-[10px] font-mono text-slate-500">{c.scoreBreakdown}</div>
                            <div className="text-slate-700 dark:text-slate-300 line-clamp-3 whitespace-pre-wrap">
                              {c.replyPreview || c.error || '—'}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Multi-Session Broadcast (1-to-Many) */}
                <AgentBroadcastPanel
                  sessions={bridge.sessions}
                  onNotify={notify}
                  onSelectSession={(sid) => setSelectedSessionId(sid)}
                  onSessionUpdated={async () => {
                    await bridge.refreshStatus();
                  }}
                />

                {/* Real Background Watchers & Autonomous Triggers */}
                <AgentWatchersPanel
                  sessions={bridge.sessions}
                  activeSessionId={activeSession?.id}
                  onNotify={notify}
                  onSessionUpdated={async () => {
                    await bridge.refreshStatus();
                  }}
                />
              </div>
            )}

            {/* TAB 5: HITL APPROVALS + OMNISWITCH ACCOUNTS + VRAM */}
            {inspectorTab === 'hitl' && (
              <div className="space-y-4">
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-900 dark:text-slate-100">
                    <span className="inline-flex items-center gap-1.5">
                      <ShieldAlert className="w-3.5 h-3.5 text-amber-500" />
                      Очередь HITL
                    </span>
                    <span className="font-mono text-[11px] text-slate-500">Live WS</span>
                  </div>

                  {pendingApprovals.length === 0 ? (
                    <div className="p-3 rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 flex items-start gap-2">
                      <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                      <span>Очередь подтверждений пуста. Опасные команды из PTY автоматически попадут сюда.</span>
                    </div>
                  ) : (
                    pendingApprovals.map((item) => (
                      <div
                        key={item.id}
                        className="p-3 rounded-md bg-amber-50/50 dark:bg-amber-950/20 border border-amber-300/70 dark:border-amber-800/60 space-y-2"
                      >
                        <div className="flex items-center justify-between text-[11px] font-mono text-amber-700 dark:text-amber-300">
                          <span className="truncate">{item.source}</span>
                          <span>{item.riskLevel}</span>
                        </div>
                        <div className="font-mono text-[11px] text-slate-900 dark:text-slate-100 break-all bg-white dark:bg-slate-950 px-2 py-1.5 rounded border border-slate-200 dark:border-slate-800">
                          {item.commandOrAction}
                        </div>
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            onClick={() => void bridge.decideHitl(item.id, 'approved')}
                            className="py-1.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium inline-flex items-center justify-center gap-1"
                          >
                            <Check className="w-3.5 h-3.5" />
                            Разрешить
                          </button>
                          <button
                            type="button"
                            onClick={() => void bridge.decideHitl(item.id, 'rejected')}
                            className="py-1.5 rounded bg-red-600 hover:bg-red-700 text-white text-xs font-medium inline-flex items-center justify-center gap-1"
                          >
                            <X className="w-3.5 h-3.5" />
                            Отклонить
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-900 dark:text-slate-100">
                    <span className="inline-flex items-center gap-1.5">
                      <Cpu className="w-3.5 h-3.5 text-blue-500" />
                      Аккаунты OmniSwitch
                    </span>
                    <span className="font-mono tabular-nums text-[11px] text-slate-500">
                      VRAM {state.vramUsedMb} МБ
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    {state.accounts.slice(0, 4).map((acc) => {
                      const isActive = acc.status === 'active';
                      return (
                        <button
                          key={acc.id}
                          type="button"
                          onClick={() => void handleActivateAccount(acc.id)}
                          className={`w-full px-3 py-2 rounded-md border text-left flex items-center justify-between gap-2 transition-colors ${
                            isActive
                              ? 'bg-blue-50 dark:bg-blue-950/40 border-blue-500 text-slate-900 dark:text-white'
                              : 'bg-slate-50 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-400 dark:hover:border-slate-600'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-medium truncate">{acc.label}</div>
                            <div className="text-[10px] font-mono text-slate-500 truncate">{acc.provider}</div>
                          </div>
                          <span className="text-[11px] font-mono tabular-nums shrink-0 text-emerald-600 dark:text-emerald-400">
                            {isActive ? 'Активен' : `5h: ${acc.quota5hPct}%`}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleVramPreempt()}
                    className="w-full py-2 px-3 rounded-md border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-amber-500 inline-flex items-center justify-center gap-1.5"
                  >
                    <PauseCircle className="w-3.5 h-3.5 text-amber-500" />
                    Освободить VRAM (Preempt)
                  </button>
                </div>
              </div>
            )}

            {/* TAB 5: DCG PTY CONSOLE + WORKSPACE CODE VIEWER */}
            {inspectorTab === 'pty' && (
              <div className="space-y-4">
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Терминал PTY (DCG Guard)
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {['rg blake3Hex', 'fd remote', 'gitleaks src', 'node -v', 'rm -rf /'].map((cmd) => (
                      <button
                        key={cmd}
                        type="button"
                        onClick={() => {
                          setPtyCmd(cmd);
                          void handleRunPty(cmd);
                        }}
                        className={`px-2 py-1 rounded text-[11px] font-mono border ${
                          cmd.startsWith('rm ')
                            ? 'border-red-400/60 text-red-600 dark:text-red-400'
                            : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-emerald-500'
                        }`}
                      >
                        $ {cmd}
                      </button>
                    ))}
                  </div>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void handleRunPty();
                    }}
                    className="flex gap-1.5"
                  >
                    <input
                      type="text"
                      value={ptyCmd}
                      onChange={(e) => setPtyCmd(e.target.value)}
                      placeholder="Команда PTY..."
                      className="flex-1 min-w-0 px-2.5 py-1.5 rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 font-mono text-xs text-slate-900 dark:text-slate-100"
                    />
                    <button
                      type="submit"
                      disabled={ptyBusy}
                      className="px-3 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium disabled:opacity-40"
                    >
                      Run
                    </button>
                  </form>
                  <div className="p-2.5 rounded-md bg-slate-950 border border-slate-800 font-mono text-[11px] space-y-2 max-h-48 overflow-y-auto text-slate-200">
                    {bridge.ptyLog.length === 0 ? (
                      <div className="text-slate-500">Выполните команду — вывод синхронизируется по WebSocket.</div>
                    ) : (
                      bridge.ptyLog.map((entry) => (
                        <div key={entry.id} className="space-y-0.5 pb-1.5 border-b border-slate-800/80 last:border-0">
                          <div className="flex items-center justify-between text-[10px] text-slate-400">
                            <span className="text-emerald-400">$ {entry.command}</span>
                            <span>{entry.allowed ? `${entry.durationMs ?? 0} мс` : entry.verdict}</span>
                          </div>
                          {entry.allowed ? (
                            <pre className="whitespace-pre-wrap break-all text-slate-200">
                              {entry.stdout || entry.stderr || '(ok)'}
                            </pre>
                          ) : (
                            <div className="text-red-400">{entry.reason}</div>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* File Peek Viewer with 1-click Attach @file and Open in Diff */}
                <div className="space-y-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Просмотр файла кода (bat)
                  </div>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void handlePeekFile();
                    }}
                    className="flex gap-1.5"
                  >
                    <input
                      type="text"
                      value={filePathInput}
                      onChange={(e) => setFilePathInput(e.target.value)}
                      placeholder="src/App.tsx"
                      className="flex-1 min-w-0 px-2.5 py-1.5 rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 font-mono text-xs text-slate-900 dark:text-slate-100"
                    />
                    <button
                      type="submit"
                      disabled={filePeekBusy}
                      className="px-3 py-1.5 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium"
                    >
                      Читать
                    </button>
                  </form>
                  <div className="flex flex-wrap gap-1">
                    {QUICK_FILES.map((qf) => (
                      <button
                        key={qf}
                        type="button"
                        onClick={() => void handlePeekFile(qf)}
                        className="px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 font-mono text-[10px] text-slate-600 dark:text-slate-300 hover:border-blue-500"
                      >
                        {qf}
                      </button>
                    ))}
                  </div>
                  {filePeekErr && <div className="text-xs text-red-500 font-mono">{filePeekErr}</div>}
                  {filePeekData && (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-slate-500">
                        <span className="truncate">{filePeekData.file} ({filePeekData.totalLines} стр.)</span>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => void handleAttachFile(filePeekData.file)}
                            className="text-blue-600 dark:text-blue-400 hover:underline"
                          >
                            +@файл
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleLoadDiffFile(filePeekData.file)}
                            className="text-amber-600 dark:text-amber-400 hover:underline"
                          >
                            В Diff
                          </button>
                          {onOpenFileInIde && (
                            <button
                              type="button"
                              onClick={() => onOpenFileInIde(filePeekData.file)}
                              className="text-emerald-600 dark:text-emerald-400 hover:underline"
                            >
                              В IDE
                            </button>
                          )}
                        </div>
                      </div>
                      <pre className="p-2.5 rounded-md bg-slate-950 border border-slate-800 font-mono text-[10px] leading-relaxed text-slate-200 max-h-56 overflow-auto whitespace-pre">
                        {filePeekData.numberedPreview}
                      </pre>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </aside>
        )}
      </div>
    </div>
  );
};
